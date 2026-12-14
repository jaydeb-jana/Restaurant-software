import { db } from '../db/index.ts';
import {
  orders,
  orderItems,
  recipes,
  inventoryItems,
  stockMovements,
  diningTables,
  users,
  staffTasks,
  notifications,
  customers,
  loyaltyTransactions,
  tenants,
  auditLogs,
} from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';
import {
  calculateLoyaltyPointsEarned,
  determineMembershipTier,
  roundInr,
} from '../lib/restaurant-engine.ts';
import { emitTenantEvent } from './realtime.ts';

export async function recordAuditLog(params: {
  tenantId: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      tenantId: params.tenantId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      details: params.details || '',
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function createNotification(params: {
  tenantId: number;
  branchId?: number | null;
  targetRole: string;
  title: string;
  message: string;
  type: string;
}) {
  const [notif] = await db
    .insert(notifications)
    .values({
      tenantId: params.tenantId,
      branchId: params.branchId ?? null,
      targetRole: params.targetRole,
      title: params.title,
      message: params.message,
      type: params.type,
      isRead: false,
    })
    .returning();

  emitTenantEvent(params.tenantId, 'notification:created', notif);
  return notif;
}

/**
 * Idempotently deducts recipe ingredients for a given order once.
 * Logs every deduction in stock_movements and fires low-stock alerts automatically.
 */
export async function deductRecipeInventoryForOrder(
  tenantId: number,
  branchId: number,
  orderId: number,
  actorName: string
): Promise<{ deductedCount: number }> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

  if (!order || order.inventoryDeducted) {
    return { deductedCount: 0 };
  }

  const lines = await db
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));

  const tenantRecipes = await db
    .select()
    .from(recipes)
    .where(eq(recipes.tenantId, tenantId));

  let deductedCount = 0;

  for (const line of lines) {
    if (!line.menuItemId || line.kitchenStatus === 'cancelled') continue;
    const itemRecipes = tenantRecipes.filter((r) => r.menuItemId === line.menuItemId);

    for (const rec of itemRecipes) {
      const [inv] = await db
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.id, rec.inventoryItemId),
            eq(inventoryItems.tenantId, tenantId)
          )
        );
      if (!inv) continue;

      const qtyUsed = roundInr(rec.quantityRequired * line.quantity);
      const nextStock = roundInr(Math.max(0, inv.currentStock - qtyUsed));

      await db
        .update(inventoryItems)
        .set({ currentStock: nextStock, updatedAt: new Date() })
        .where(eq(inventoryItems.id, inv.id));

      await db.insert(stockMovements).values({
        tenantId,
        branchId: inv.branchId,
        inventoryItemId: inv.id,
        type: 'order_deduction',
        quantityDelta: -qtyUsed,
        unitCostInr: inv.unitCostInr,
        referenceNote: `Auto-deducted for ${order.orderNumber} (${line.quantity}x ${line.itemName})`,
        performedByName: actorName,
      });

      deductedCount++;

      if (nextStock <= inv.minThreshold) {
        await createNotification({
          tenantId,
          branchId: inv.branchId,
          targetRole: 'owner',
          title: `Low Stock Alert: ${inv.name}`,
          message: `Current stock is ${nextStock} ${inv.unit} (threshold: ${inv.minThreshold} ${inv.unit}) after ${order.orderNumber}.`,
          type: 'inventory',
        });
      }
    }
  }

  await db
    .update(orders)
    .set({ inventoryDeducted: true, updatedAt: new Date() })
    .where(eq(orders.id, orderId));

  if (deductedCount > 0) {
    emitTenantEvent(tenantId, 'inventory:updated', { branchId, orderId });
  }

  return { deductedCount };
}

/**
 * Automates the Table Cleaning Workflow:
 * 1. Marks table as cleaning_required
 * 2. Finds assigned housekeeping/cleaning staff (including multi-role staff)
 * 3. Creates a structured cleaning checklist task
 * 4. Sends real-time notification + Socket.IO events
 */
export async function triggerTableCleaningAutomation(
  tenantId: number,
  branchId: number,
  tableId: number,
  reasonNote: string
) {
  const [table] = await db
    .select()
    .from(diningTables)
    .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));

  if (!table) return null;

  const [updatedTable] = await db
    .update(diningTables)
    .set({ status: 'cleaning_required', currentGuests: 0 })
    .where(eq(diningTables.id, table.id))
    .returning();

  // Check if an active table cleaning task already exists for this table
  const existingTasks = await db
    .select()
    .from(staffTasks)
    .where(
      and(
        eq(staffTasks.tenantId, tenantId),
        eq(staffTasks.tableId, table.id),
        eq(staffTasks.category, 'table_cleaning')
      )
    );

  const hasOpenTask = existingTasks.some(
    (t) => t.status === 'pending' || t.status === 'in_progress'
  );

  let task = existingTasks.find((t) => t.status === 'pending' || t.status === 'in_progress') || null;

  if (!hasOpenTask) {
    const staffList = await db
      .select()
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.status, 'active')));

    const cleaner =
      staffList.find(
        (u) =>
          u.branchId === branchId &&
          (u.role === 'cleaner' || (u.responsibilitiesJson || []).includes('cleaner'))
      ) ||
      staffList.find(
        (u) => u.role === 'cleaner' || (u.responsibilitiesJson || []).includes('cleaner')
      );

    const [createdTask] = await db
      .insert(staffTasks)
      .values({
        tenantId,
        branchId,
        title: `Sanitize & Reset Table ${table.tableNumber} (${table.zone})`,
        category: 'table_cleaning',
        tableId: table.id,
        assignedToUserId: cleaner?.id ?? null,
        assignedToName: cleaner?.fullName || 'Housekeeping Team',
        priority: 'urgent',
        status: 'pending',
        checklistJson: [
          { label: 'Clear plates, glassware & table linen', done: false },
          { label: 'Sanitize tabletop & chairs with food-safe disinfectant', done: false },
          { label: 'Place fresh cutlery, napkins & QR ordering standee', done: false },
        ],
        dueAt: new Date(Date.now() + 12 * 60000),
      })
      .returning();

    task = createdTask;

    await createNotification({
      tenantId,
      branchId,
      targetRole: 'cleaner',
      title: `Cleaning Required: Table ${table.tableNumber}`,
      message: `${reasonNote}. Assigned to ${createdTask.assignedToName}.`,
      type: 'cleaning',
    });

    emitTenantEvent(tenantId, 'task:created', createdTask);
  }

  emitTenantEvent(tenantId, 'table:updated', updatedTable);
  return { table: updatedTable, task };
}

/**
 * Credits loyalty points once per completed/paid order and recalculates customer membership tier.
 */
export async function creditCustomerLoyalty(
  tenantId: number,
  customerId: number | null,
  orderId: number,
  orderNumber: string,
  paidAmountInr: number
) {
  if (!customerId || paidAmountInr <= 0) return null;

  const existingTx = await db
    .select()
    .from(loyaltyTransactions)
    .where(
      and(
        eq(loyaltyTransactions.tenantId, tenantId),
        eq(loyaltyTransactions.orderId, orderId),
        eq(loyaltyTransactions.type, 'earned')
      )
    );

  if (existingTx.length > 0) return null;

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)));

  if (!tenant || !customer) return null;

  const earnedPoints = calculateLoyaltyPointsEarned(
    paidAmountInr,
    tenant.loyaltyPointsPer100Inr
  );
  const newSpent = roundInr(customer.totalSpentInr + paidAmountInr);
  const newTier = determineMembershipTier(newSpent);

  const [updatedCustomer] = await db
    .update(customers)
    .set({
      loyaltyPoints: customer.loyaltyPoints + earnedPoints,
      totalSpentInr: newSpent,
      orderCount: customer.orderCount + 1,
      membershipTier: newTier,
    })
    .where(eq(customers.id, customer.id))
    .returning();

  if (earnedPoints > 0) {
    await db.insert(loyaltyTransactions).values({
      tenantId,
      customerId: customer.id,
      orderId,
      type: 'earned',
      points: earnedPoints,
      description: `Earned ${earnedPoints} pts on order ${orderNumber}`,
    });
  }

  return updatedCustomer;
}
