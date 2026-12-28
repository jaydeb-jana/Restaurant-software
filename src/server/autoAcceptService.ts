import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  diningTables,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  tenants,
} from '../db/schema.ts';
import {
  formatAcceptDelayLong,
  normalizeAutoAcceptConfig,
  type AutoAcceptOrdersConfig,
} from '../lib/auto-accept.ts';
import { roundInr } from '../lib/restaurant-engine.ts';
import { createNotification, recordAuditLog } from './automation.ts';
import {
  isOrderFlaggedForVerification,
  loadRiskAssessmentsForOrders,
  markOrderAutoAccepted,
} from './orderRiskService.ts';
import { emitOrderRoomEvent, emitTenantEvent } from './realtime.ts';

interface ScheduledEntry {
  tenantId: number;
  timer: NodeJS.Timeout;
}

const scheduledTimers = new Map<number, ScheduledEntry>();
let bootTimer: NodeJS.Timeout | null = null;

// Node's setTimeout max signed 32-bit int delay (~24.8 days)
const MAX_TIMEOUT_MS = 2_147_483_647;

export function cancelAutoAcceptTimer(orderId: number): void {
  const existing = scheduledTimers.get(orderId);
  if (existing) {
    clearTimeout(existing.timer);
    scheduledTimers.delete(orderId);
  }
}

export function cancelTenantAutoAcceptTimers(tenantId: number): void {
  for (const [orderId, entry] of scheduledTimers.entries()) {
    if (entry.tenantId === tenantId) {
      clearTimeout(entry.timer);
      scheduledTimers.delete(orderId);
    }
  }
}

async function hydrateSingleOrder(orderRow: typeof orders.$inferSelect, tenantId: number) {
  const [itemsRows, paymentRows, historyRows, tableRows] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.tenantId, tenantId), eq(orderItems.orderId, orderRow.id))),
    db
      .select()
      .from(payments)
      .where(and(eq(payments.tenantId, tenantId), eq(payments.orderId, orderRow.id))),
    db
      .select()
      .from(orderStatusHistory)
      .where(
        and(eq(orderStatusHistory.tenantId, tenantId), eq(orderStatusHistory.orderId, orderRow.id))
      )
      .orderBy(desc(orderStatusHistory.createdAt)),
    orderRow.tableId
      ? db
          .select()
          .from(diningTables)
          .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.id, orderRow.tableId)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const table = tableRows[0];
  const paidInr = roundInr(
    paymentRows
      .filter((p) => p.status === 'completed')
      .reduce((acc, p) => acc + p.amountInr, 0)
  );

  const riskMap = await loadRiskAssessmentsForOrders(tenantId, [orderRow.id]);

  return {
    ...orderRow,
    tableNumber: table?.tableNumber || orderRow.customTableLabel || null,
    tableZone: table?.zone || orderRow.customZoneName || null,
    items: itemsRows,
    payments: paymentRows,
    paidInr,
    balanceDueInr: roundInr(Math.max(0, orderRow.totalInr - paidInr)),
    statusHistory: historyRows,
    riskAssessment: riskMap.get(orderRow.id) || null,
  };
}

export async function getTenantAutoAcceptConfig(
  tenantId: number
): Promise<AutoAcceptOrdersConfig> {
  const [row] = await db
    .select({ socialLinksJson: tenants.socialLinksJson })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return normalizeAutoAcceptConfig(row?.socialLinksJson?.autoAcceptOrders);
}

/**
 * Atomically transitions an order from 'new' -> 'accepted' if and only if
 * it has not already been accepted, rejected, or cancelled manually.
 */
async function autoAcceptOrderAtomically(
  tenantId: number,
  orderId: number,
  delaySeconds: number
): Promise<boolean> {
  cancelAutoAcceptTimer(orderId);

  // Defense-in-depth: never auto-accept an order flagged by Auto Filter
  const flagged = await isOrderFlaggedForVerification(tenantId, orderId);
  if (flagged) {
    return false;
  }

  const [updatedOrder] = await db
    .update(orders)
    .set({ status: 'accepted', updatedAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId), eq(orders.status, 'new')))
    .returning();

  if (!updatedOrder) {
    return false;
  }

  await markOrderAutoAccepted(tenantId, orderId);

  const note =
    delaySeconds === 0
      ? 'Auto-accepted immediately (Auto-Accept enabled)'
      : `Auto-accepted after ${formatAcceptDelayLong(delaySeconds)} accept delay`;

  await db.insert(orderStatusHistory).values({
    tenantId,
    orderId,
    fromStatus: 'new',
    toStatus: 'accepted',
    changedByName: 'Auto-Accept',
    note,
  });

  await createNotification({
    tenantId,
    branchId: updatedOrder.branchId,
    targetRole: 'kitchen',
    title: `Order ${updatedOrder.orderNumber} Auto-Accepted — Sent to Kitchen`,
    message: `${updatedOrder.customerName} — ${note}.`,
    type: 'kitchen',
  });

  void recordAuditLog({
    tenantId,
    actorEmail: 'auto-accept@system',
    actorRole: 'system',
    actorName: 'Auto-Accept',
    action: 'ORDER_AUTO_ACCEPTED',
    entityType: 'order',
    entityId: orderId,
    amountInr: updatedOrder.totalInr,
    details: `${updatedOrder.orderNumber} — ${note}`,
    meta: {
      orderNumber: updatedOrder.orderNumber,
      delaySeconds,
    },
  });

  const hydrated = await hydrateSingleOrder(updatedOrder, tenantId);
  emitTenantEvent(tenantId, 'order:updated', hydrated);
  emitOrderRoomEvent(updatedOrder.orderNumber, 'order:updated', hydrated);
  return true;
}

async function executeScheduledAutoAccept(tenantId: number, orderId: number): Promise<void> {
  scheduledTimers.delete(orderId);
  try {
    // Re-read latest config so toggling off or extending delay while waiting always takes effect
    const latestConfig = await getTenantAutoAcceptConfig(tenantId);
    if (!latestConfig.enabled) {
      return;
    }

    const [orderRow] = await db
      .select({ id: orders.id, status: orders.status, createdAt: orders.createdAt })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)))
      .limit(1);

    if (!orderRow || orderRow.status !== 'new') {
      return;
    }

    const deadlineMs = new Date(orderRow.createdAt).getTime() + latestConfig.delaySeconds * 1000;
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs > 250) {
      scheduleTimerForOrder(tenantId, orderId, remainingMs);
      return;
    }

    await autoAcceptOrderAtomically(tenantId, orderId, latestConfig.delaySeconds);
  } catch (error) {
    console.error(`Auto-accept execution failed for order #${orderId}:`, error);
  }
}

function scheduleTimerForOrder(tenantId: number, orderId: number, delayMs: number): void {
  cancelAutoAcceptTimer(orderId);
  const safeDelayMs = Math.min(MAX_TIMEOUT_MS, Math.max(50, Math.round(delayMs)));
  const timer = setTimeout(() => {
    void executeScheduledAutoAccept(tenantId, orderId);
  }, safeDelayMs);
  timer.unref?.();
  scheduledTimers.set(orderId, { tenantId, timer });
}

export function scheduleAutoAcceptForOrder(params: {
  tenantId: number;
  orderId: number;
  createdAt: Date | string;
  config: AutoAcceptOrdersConfig;
}): void {
  if (!params.config.enabled) {
    cancelAutoAcceptTimer(params.orderId);
    return;
  }
  const createdMs = new Date(params.createdAt).getTime();
  const baseMs = Number.isFinite(createdMs) ? createdMs : Date.now();
  const remainingMs = baseMs + params.config.delaySeconds * 1000 - Date.now();
  if (remainingMs <= 0) {
    // Yield briefly so the order:created socket event finishes delivering first
    scheduleTimerForOrder(params.tenantId, params.orderId, 150);
    return;
  }
  scheduleTimerForOrder(params.tenantId, params.orderId, remainingMs);
}

export async function handleNewOrderAutoAccept(params: {
  tenantId: number;
  orderId: number;
  createdAt: Date | string;
}): Promise<void> {
  try {
    const config = await getTenantAutoAcceptConfig(params.tenantId);
    if (!config.enabled) return;
    // Never schedule auto-accept for an order flagged by Auto Filter
    const flagged = await isOrderFlaggedForVerification(params.tenantId, params.orderId);
    if (flagged) {
      cancelAutoAcceptTimer(params.orderId);
      return;
    }
    scheduleAutoAcceptForOrder({
      tenantId: params.tenantId,
      orderId: params.orderId,
      createdAt: params.createdAt,
      config,
    });
  } catch (error) {
    console.error(`Auto-accept scheduling failed for order #${params.orderId}:`, error);
  }
}

/**
 * Re-syncs all pending 'new' orders for a tenant immediately when Auto-Accept
 * settings are toggled or the Accept Delay is changed.
 */
export async function syncAutoAcceptForTenant(
  tenantId: number,
  config: AutoAcceptOrdersConfig
): Promise<void> {
  cancelTenantAutoAcceptTimers(tenantId);
  if (!config.enabled) {
    return;
  }

  const pendingOrders = await db
    .select({ id: orders.id, createdAt: orders.createdAt })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), eq(orders.status, 'new')));

  for (const ord of pendingOrders) {
    const flagged = await isOrderFlaggedForVerification(tenantId, ord.id);
    if (flagged) {
      cancelAutoAcceptTimer(ord.id);
      continue;
    }
    scheduleAutoAcceptForOrder({
      tenantId,
      orderId: ord.id,
      createdAt: ord.createdAt,
      config,
    });
  }
}

/**
 * Restores auto-accept timers on server restart for tenants that have Auto-Accept enabled.
 */
export async function restoreAutoAcceptTimers(): Promise<void> {
  const enabledTenants = await db
    .select({
      id: tenants.id,
      socialLinksJson: tenants.socialLinksJson,
    })
    .from(tenants)
    .where(sql`(${tenants.socialLinksJson}->'autoAcceptOrders'->>'enabled')::boolean = true`);

  if (enabledTenants.length === 0) return;

  for (const tenant of enabledTenants) {
    const config = normalizeAutoAcceptConfig(tenant.socialLinksJson?.autoAcceptOrders);
    if (!config.enabled) continue;
    await syncAutoAcceptForTenant(tenant.id, config);
  }
}

export function startAutoAcceptScheduler(): void {
  if (bootTimer) return;
  bootTimer = setTimeout(() => {
    bootTimer = null;
    void restoreAutoAcceptTimers().catch((err) => {
      console.error('Initial auto-accept timer restore failed:', err);
    });
  }, 6_000);
  bootTimer.unref?.();
}
