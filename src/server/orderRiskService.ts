import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orderRiskAssessments, orders, tenants } from '../db/schema.ts';
import {
  evaluateOrderRiskSignals,
  normalizeAutoFilterConfig,
  type AutoFilterConfig,
  type OrderRiskAssessment,
  type OrderRiskReason,
} from '../lib/auto-accept.ts';

let ensureTablesPromise: Promise<void> | null = null;

/**
 * Ensures the order_risk_assessments table and indexes exist without requiring manual migration.
 */
export async function ensureOrderRiskTables(): Promise<void> {
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS order_risk_assessments (
          id SERIAL PRIMARY KEY,
          tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          risk_score INTEGER NOT NULL DEFAULT 0,
          verdict TEXT NOT NULL DEFAULT 'clean',
          reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          device_id TEXT NOT NULL DEFAULT '',
          ip_address TEXT NOT NULL DEFAULT '',
          session_key TEXT NOT NULL DEFAULT '',
          phone_normalized TEXT NOT NULL DEFAULT '',
          table_key TEXT NOT NULL DEFAULT '',
          auto_accepted BOOLEAN NOT NULL DEFAULT FALSE,
          verified_at TIMESTAMP,
          verified_by_name TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_order_risk_assessments_order
        ON order_risk_assessments (order_id)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_order_risk_assessments_recent
        ON order_risk_assessments (tenant_id, created_at)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS idx_order_risk_assessments_table
        ON order_risk_assessments (tenant_id, table_key, created_at)
      `);
    })().catch((err) => {
      ensureTablesPromise = null;
      throw err;
    });
  }
  return ensureTablesPromise;
}

export function buildTableRiskKey(params: {
  tableId?: number | null;
  customTableLabel?: string | null;
  customZoneName?: string | null;
}): string {
  if (params.tableId) return `tbl:${params.tableId}`;
  const label = (params.customTableLabel || '').trim().toLowerCase();
  if (!label) return '';
  const zone = (params.customZoneName || '').trim().toLowerCase();
  return zone ? `lbl:${zone}:${label}` : `lbl:${label}`;
}

export async function getTenantAutoFilterConfig(tenantId: number): Promise<AutoFilterConfig> {
  const [row] = await db
    .select({ socialLinksJson: tenants.socialLinksJson })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  return normalizeAutoFilterConfig(row?.socialLinksJson?.autoAcceptOrders?.autoFilter);
}

export interface OrderRiskMetaContext {
  deviceId: string;
  ipAddress: string;
  sessionKey: string;
  phoneNormalized: string;
  tableKey: string;
  verdict: 'clean' | 'flagged';
  riskScore: number;
  reasons: OrderRiskReason[];
}

export async function evaluateIncomingOrderRisk(params: {
  tenantId: number;
  orderType: string;
  actorRole: string;
  totalInr: number;
  isPrepaidOnline?: boolean;
  tableId?: number | null;
  customTableLabel?: string | null;
  customZoneName?: string | null;
  deviceId?: string | null;
  ipAddress?: string | null;
  sessionKey?: string | null;
}): Promise<OrderRiskMetaContext> {
  const deviceId = (params.deviceId || '').trim().slice(0, 64);
  const ipAddress = (params.ipAddress || '').trim().slice(0, 80);
  const sessionKey = (params.sessionKey || '').trim().slice(0, 120);
  const tableKey = buildTableRiskKey({
    tableId: params.tableId,
    customTableLabel: params.customTableLabel,
    customZoneName: params.customZoneName,
  });

  const cleanResult: OrderRiskMetaContext = {
    deviceId,
    ipAddress,
    sessionKey,
    phoneNormalized: '',
    tableKey,
    verdict: 'clean',
    riskScore: 0,
    reasons: [],
  };

  // Prepaid online-paid orders carry zero risk — skip Auto Filter checks completely.
  if (params.isPrepaidOnline) {
    return cleanResult;
  }

  try {
    await ensureOrderRiskTables();
    const cfg = await getTenantAutoFilterConfig(params.tenantId);

    if (!cfg.enabled) {
      return cleanResult;
    }

    // Staff orders (POS / Waiter) always bypass guest Auto Filter checks.
    const isGuestOrder =
      params.orderType === 'qr_table' ||
      params.orderType === 'online' ||
      params.actorRole === 'customer';
    if (!isGuestOrder) {
      return cleanResult;
    }

    let sameTable = 0;
    let sameIp = 0;
    let sameDeviceOrSession = 0;

    if (cfg.rateLimitEnabled) {
      const cutoffDate = new Date(Date.now() - cfg.cooldownSeconds * 1000);
      const recentAssessments = await db
        .select({
          deviceId: orderRiskAssessments.deviceId,
          ipAddress: orderRiskAssessments.ipAddress,
          sessionKey: orderRiskAssessments.sessionKey,
          tableKey: orderRiskAssessments.tableKey,
        })
        .from(orderRiskAssessments)
        .innerJoin(orders, eq(orders.id, orderRiskAssessments.orderId))
        .where(
          and(
            eq(orderRiskAssessments.tenantId, params.tenantId),
            gte(orderRiskAssessments.createdAt, cutoffDate),
            ne(orders.status, 'cancelled')
          )
        )
        .orderBy(desc(orderRiskAssessments.createdAt))
        .limit(250);

      for (const row of recentAssessments) {
        if (tableKey && row.tableKey === tableKey) sameTable++;
        if (ipAddress && ipAddress !== 'unknown' && row.ipAddress === ipAddress) sameIp++;
        if (
          (deviceId && row.deviceId === deviceId) ||
          (sessionKey && row.sessionKey === sessionKey)
        ) {
          sameDeviceOrSession++;
        }
      }
    }

    const evaluated = evaluateOrderRiskSignals({
      config: cfg,
      orderType: params.orderType,
      actorRole: params.actorRole,
      totalInr: params.totalInr,
      isPrepaidOnline: params.isPrepaidOnline,
      recentCooldownMatchCount: {
        sameTable,
        sameIp,
        sameDeviceOrSession,
      },
    });

    return {
      ...cleanResult,
      verdict: evaluated.verdict,
      riskScore: evaluated.riskScore,
      reasons: evaluated.reasons,
    };
  } catch (error) {
    console.warn('evaluateIncomingOrderRisk fallback to clean:', error);
    return cleanResult;
  }
}

export async function recordOrderRiskAssessment(params: {
  tenantId: number;
  orderId: number;
  risk: OrderRiskMetaContext;
}): Promise<void> {
  try {
    await ensureOrderRiskTables();
    await db
      .insert(orderRiskAssessments)
      .values({
        tenantId: params.tenantId,
        orderId: params.orderId,
        riskScore: params.risk.riskScore,
        verdict: params.risk.verdict,
        reasonsJson: params.risk.reasons,
        deviceId: params.risk.deviceId,
        ipAddress: params.risk.ipAddress,
        sessionKey: params.risk.sessionKey,
        phoneNormalized: params.risk.phoneNormalized,
        tableKey: params.risk.tableKey,
      })
      .onConflictDoNothing({ target: orderRiskAssessments.orderId });
  } catch (error) {
    console.warn('recordOrderRiskAssessment skipped:', error);
  }
}

export async function markOrderAutoAccepted(tenantId: number, orderId: number): Promise<void> {
  try {
    await ensureOrderRiskTables();
    await db
      .update(orderRiskAssessments)
      .set({ autoAccepted: true })
      .where(
        and(eq(orderRiskAssessments.tenantId, tenantId), eq(orderRiskAssessments.orderId, orderId))
      );
  } catch (error) {
    console.warn('markOrderAutoAccepted skipped:', error);
  }
}

export async function markOrderVerified(
  tenantId: number,
  orderId: number,
  verifiedByName: string
): Promise<void> {
  try {
    await ensureOrderRiskTables();
    await db
      .update(orderRiskAssessments)
      .set({ verifiedAt: new Date(), verifiedByName })
      .where(
        and(eq(orderRiskAssessments.tenantId, tenantId), eq(orderRiskAssessments.orderId, orderId))
      );
  } catch (error) {
    console.warn('markOrderVerified skipped:', error);
  }
}

export async function clearOrderRiskAsPrepaid(
  tenantId: number,
  orderId: number
): Promise<void> {
  try {
    await ensureOrderRiskTables();
    await db
      .update(orderRiskAssessments)
      .set({
        verdict: 'clean',
        riskScore: 0,
        reasonsJson: [],
        verifiedAt: new Date(),
        verifiedByName: 'Online Payment',
      })
      .where(
        and(eq(orderRiskAssessments.tenantId, tenantId), eq(orderRiskAssessments.orderId, orderId))
      );
  } catch (error) {
    console.warn('clearOrderRiskAsPrepaid skipped:', error);
  }
}

export async function isOrderFlaggedForVerification(
  tenantId: number,
  orderId: number
): Promise<boolean> {
  try {
    await ensureOrderRiskTables();
    const [row] = await db
      .select({ verdict: orderRiskAssessments.verdict })
      .from(orderRiskAssessments)
      .where(
        and(eq(orderRiskAssessments.tenantId, tenantId), eq(orderRiskAssessments.orderId, orderId))
      )
      .limit(1);
    return row?.verdict === 'flagged';
  } catch {
    return false;
  }
}

export async function loadRiskAssessmentsForOrders(
  tenantId: number,
  orderIds: number[]
): Promise<Map<number, OrderRiskAssessment>> {
  const result = new Map<number, OrderRiskAssessment>();
  if (orderIds.length === 0) return result;
  try {
    await ensureOrderRiskTables();
    const rows = await db
      .select()
      .from(orderRiskAssessments)
      .where(
        and(
          eq(orderRiskAssessments.tenantId, tenantId),
          inArray(orderRiskAssessments.orderId, orderIds)
        )
      );

    for (const row of rows) {
      result.set(row.orderId, {
        verdict: row.verdict === 'flagged' ? 'flagged' : 'clean',
        riskScore: row.riskScore,
        reasons: Array.isArray(row.reasonsJson)
          ? (row.reasonsJson as OrderRiskReason[])
          : [],
        deviceId: row.deviceId || undefined,
        ipAddress: row.ipAddress || undefined,
        tableKey: row.tableKey || undefined,
        autoAccepted: row.autoAccepted,
        verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
        verifiedByName: row.verifiedByName || undefined,
      });
    }
  } catch (error) {
    console.warn('loadRiskAssessmentsForOrders skipped:', error);
  }
  return result;
}
