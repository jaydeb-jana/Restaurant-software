import { Router, Request } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { db } from '../../db/index.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  tenants,
  branches,
  diningZones,
  diningTables,
  menuCategories,
  menuItems,
  orders,
  orderItems,
  orderStatusHistory,
  payments,
  coupons,
  customers,
  reservations,
  loyaltyTransactions,
  cashRegisterShifts,
  customerFeedback,
  customerComplaints,
  customerWalletTransactions,
} from '../../db/schema.ts';
import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { AuthedRequest, requireRoles } from '../../middleware/auth.ts';
import {
  calculateCouponDiscount,
  calculateOrderTotals,
  hasReservationOverlap,
  isDuplicateTableNumber,
  normalizeStrictTableNumber,
  roundInr,
} from '../../lib/restaurant-engine.ts';
import {
  CUSTOMER_COMPLAINT_CATEGORIES,
  canConfirmAccountDeletion,
  computeQrWalletCheckoutSplit,
  isValidCustomerAvatarUrl,
  normalizeCustomerNameInput,
  normalizeCustomerPhoneInput,
} from '../../lib/qr-customer-auth.ts';
import {
  generateZoneQrToken,
  matchZoneTableByInput,
  normalizeAreaTableNumberInput,
} from '../../lib/qr-area-helpers.ts';
import { normalizeTableShapeSpec } from '../../lib/table-geometry.ts';
import {
  createNotification,
  creditCustomerLoyalty,
  deductRecipeInventoryForOrder,
  recordAuditLog,
  triggerTableCleaningAutomation,
} from '../automation.ts';
import { emitOrderRoomEvent, emitTenantEvent } from '../realtime.ts';

export const operationsRouter = Router();

const createOrderSchema = z.object({
  branchId: z.number().int().positive(),
  orderType: z.enum(['dine_in', 'qr_table', 'takeaway', 'delivery', 'waiter', 'online']),
  tableId: z.number().int().positive().nullable().optional(),
  customTableLabel: z.string().trim().max(24).optional(),
  customZoneName: z.string().trim().max(60).optional(),
  customerId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().min(1).max(120).optional(),
  customerPhone: z.string().trim().max(30).optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
  deliveryInstructions: z.string().trim().max(250).optional(),
  priority: z.enum(['normal', 'high', 'vip']).optional(),
  couponCode: z.string().trim().max(40).optional(),
  loyaltyPointsToRedeem: z.number().int().min(0).optional(),
  manualDiscountInr: z.number().min(0).optional(),
  notes: z.string().trim().max(400).optional(),
  holdOrder: z.boolean().optional(),
  payment: z
    .object({
      method: z.enum(['cash', 'upi', 'card', 'wallet']),
      amountInr: z.number().positive(),
      referenceNo: z.string().trim().max(80).optional(),
    })
    .optional(),
  items: z
    .array(
      z.object({
        menuItemId: z.number().int().positive(),
        variantName: z.string().trim().max(100).optional(),
        addonNames: z.array(z.string()).optional(),
        quantity: z.number().int().min(1).max(99),
        specialInstructions: z.string().trim().max(200).optional(),
      })
    )
    .min(1),
});

async function hydrateOrders(orderRows: Array<typeof orders.$inferSelect>, tenantId: number) {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);
  const [itemsRows, paymentRows, historyRows, tableRows] = await Promise.all([
    db.select().from(orderItems).where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, orderIds))),
    db.select().from(payments).where(and(eq(payments.tenantId, tenantId), inArray(payments.orderId, orderIds))),
    db
      .select()
      .from(orderStatusHistory)
      .where(and(eq(orderStatusHistory.tenantId, tenantId), inArray(orderStatusHistory.orderId, orderIds)))
      .orderBy(desc(orderStatusHistory.createdAt)),
    db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
  ]);

  const tableMap = new Map(tableRows.map((t) => [t.id, t]));

  return orderRows.map((ord) => {
    const items = itemsRows.filter((i) => i.orderId === ord.id);
    const ordPayments = paymentRows.filter((p) => p.orderId === ord.id);
    const history = historyRows.filter((h) => h.orderId === ord.id);
    const paidInr = roundInr(
      ordPayments
        .filter((p) => p.status === 'completed')
        .reduce((acc, p) => acc + p.amountInr, 0)
    );
    return {
      ...ord,
      tableNumber: ord.tableId
        ? tableMap.get(ord.tableId)?.tableNumber || ord.customTableLabel || null
        : ord.customTableLabel || null,
      tableZone: ord.tableId
        ? tableMap.get(ord.tableId)?.zone || ord.customZoneName || null
        : ord.customZoneName || null,
      items,
      payments: ordPayments,
      paidInr,
      balanceDueInr: roundInr(Math.max(0, ord.totalInr - paidInr)),
      statusHistory: history,
    };
  });
}

async function placeValidatedOrder(params: {
  tenantId: number;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payload: z.infer<typeof createOrderSchema>;
}) {
  const { tenantId, payload, actorName, actorEmail, actorRole } = params;

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!tenant) throw new Error('Restaurant tenant not found.');

  const [branch] = await db
    .select()
    .from(branches)
    .where(and(eq(branches.id, payload.branchId), eq(branches.tenantId, tenantId)));
  if (!branch) throw new Error('Selected branch does not belong to this restaurant.');

  // Validate table if provided
  let table: typeof diningTables.$inferSelect | undefined;
  if (payload.tableId) {
    const [foundTable] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, payload.tableId), eq(diningTables.tenantId, tenantId)));
    if (!foundTable) throw new Error('Selected table is invalid.');
    table = foundTable;
  }

  // Server-side validation of menu items, live availability, branch prices, variants, addons
  const menuItemIds = [...new Set(payload.items.map((i) => i.menuItemId))];
  const dbItems = await db
    .select()
    .from(menuItems)
    .where(and(eq(menuItems.tenantId, tenantId), inArray(menuItems.id, menuItemIds)));

  const itemMap = new Map(dbItems.map((m) => [m.id, m]));
  const preparedLines: Array<{
    menuItemId: number;
    itemName: string;
    variantName: string;
    variantDeltaInr: number;
    addonsJson: Array<{ name: string; price: number }>;
    addonsTotalInr: number;
    quantity: number;
    basePriceInr: number;
    unitPriceInr: number;
    lineTotalInr: number;
    specialInstructions: string;
  }> = [];

  for (const reqItem of payload.items) {
    const dbItem = itemMap.get(reqItem.menuItemId);
    if (!dbItem) {
      throw new Error(`Menu item #${reqItem.menuItemId} was not found.`);
    }
    if (dbItem.availabilityStatus !== 'available') {
      throw new Error(`"${dbItem.name}" is currently ${dbItem.availabilityStatus.replace(/_/g, ' ')} and cannot be ordered.`);
    }

    const branchOverride = dbItem.branchPricesJson?.[String(branch.id)];
    const basePriceInr = typeof branchOverride === 'number' ? branchOverride : dbItem.priceInr;

    const matchedVariant = reqItem.variantName
      ? (dbItem.variantsJson || []).find((v) => v.name === reqItem.variantName)
      : (dbItem.variantsJson || [])[0];
    const variantDeltaInr = matchedVariant?.priceDelta || 0;

    const regularVariantBase = Math.max(1, roundInr(basePriceInr + variantDeltaInr));
    let effectiveVariantBase = regularVariantBase;
    if (matchedVariant) {
      if (
        typeof matchedVariant.offerPrice === 'number' &&
        Number.isFinite(matchedVariant.offerPrice) &&
        matchedVariant.offerPrice > 0 &&
        roundInr(matchedVariant.offerPrice) < regularVariantBase
      ) {
        effectiveVariantBase = roundInr(matchedVariant.offerPrice);
      }
    } else if (
      typeof dbItem.offerPriceInr === 'number' &&
      Number.isFinite(dbItem.offerPriceInr) &&
      dbItem.offerPriceInr > 0 &&
      roundInr(dbItem.offerPriceInr) < regularVariantBase
    ) {
      effectiveVariantBase = roundInr(dbItem.offerPriceInr);
    }

    const uniqueAddonNames = [...new Set(reqItem.addonNames || [])];
    const matchedAddons = uniqueAddonNames
      .map((name) => (dbItem.addonsJson || []).find((a) => a.name === name))
      .filter((a): a is { name: string; price: number } => Boolean(a))
      .map((a) => ({
        name: a.name,
        price: Number.isFinite(a.price) && a.price > 0 ? roundInr(a.price) : 0,
      }));
    const addonsTotalInr = roundInr(matchedAddons.reduce((s, a) => s + a.price, 0));

    const unitPriceInr = roundInr(effectiveVariantBase + addonsTotalInr);
    const lineTotalInr = roundInr(unitPriceInr * reqItem.quantity);

    preparedLines.push({
      menuItemId: dbItem.id,
      itemName: dbItem.name,
      variantName: matchedVariant?.name || '',
      variantDeltaInr: 0,
      addonsJson: matchedAddons,
      addonsTotalInr,
      quantity: reqItem.quantity,
      basePriceInr: effectiveVariantBase,
      unitPriceInr,
      lineTotalInr,
      specialInstructions: reqItem.specialInstructions || '',
    });
  }

  // Validate coupon if provided
  let appliedCoupon: typeof coupons.$inferSelect | null = null;
  if (payload.couponCode && payload.couponCode.trim()) {
    const codeUpper = payload.couponCode.trim().toUpperCase();
    const [foundCoupon] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.tenantId, tenantId), eq(coupons.code, codeUpper)));
    if (!foundCoupon) {
      throw new Error(`Coupon code "${codeUpper}" is not valid.`);
    }
    if (foundCoupon.branchId && foundCoupon.branchId !== branch.id) {
      throw new Error(`Coupon "${codeUpper}" is not valid for ${branch.name}.`);
    }
    const rawSub = preparedLines.reduce((s, l) => s + l.lineTotalInr, 0);
    const check = calculateCouponDiscount(rawSub, {
      discountType: foundCoupon.discountType as 'percentage' | 'fixed',
      discountValue: foundCoupon.discountValue,
      minOrderInr: foundCoupon.minOrderInr,
      maxDiscountInr: foundCoupon.maxDiscountInr,
      isActive: foundCoupon.isActive,
      usageLimit: foundCoupon.usageLimit,
      usageCount: foundCoupon.usageCount,
      expiresAt: foundCoupon.expiresAt,
    });
    if (!check.valid) {
      throw new Error(check.reason || 'Coupon cannot be applied.');
    }
    appliedCoupon = foundCoupon;
  }

  // Validate customer & loyalty redemption
  let customerRecord: typeof customers.$inferSelect | null = null;
  if (payload.customerId) {
    const [foundCust] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, payload.customerId), eq(customers.tenantId, tenantId)));
    customerRecord = foundCust || null;
  } else if (payload.customerPhone && payload.customerPhone.trim().length >= 6) {
    const [existingByPhone] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.phone, payload.customerPhone.trim())));
    if (existingByPhone) {
      customerRecord = existingByPhone;
    } else if (payload.customerName && payload.customerName !== 'Walk-in Guest') {
      const [newCust] = await db
        .insert(customers)
        .values({
          tenantId,
          fullName: payload.customerName,
          phone: payload.customerPhone.trim(),
          loyaltyPoints: 0,
          membershipTier: 'Bronze',
        })
        .returning();
      customerRecord = newCust;
    }
  }

  const requestedLoyaltyPts = payload.loyaltyPointsToRedeem || 0;
  const loyaltyPointsUsed =
    customerRecord && requestedLoyaltyPts > 0
      ? Math.min(requestedLoyaltyPts, customerRecord.loyaltyPoints)
      : 0;

  const totals = calculateOrderTotals({
    items: preparedLines.map((l) => ({
      unitPriceInr: l.basePriceInr,
      variantDeltaInr: l.variantDeltaInr,
      addonsTotalInr: l.addonsTotalInr,
      quantity: l.quantity,
    })),
    orderType: payload.orderType,
    taxRatePercent: tenant.taxRatePercent,
    serviceChargePercent: tenant.serviceChargePercent,
    deliveryChargeInr: tenant.deliveryChargeInr,
    coupon: appliedCoupon
      ? {
          discountType: appliedCoupon.discountType as 'percentage' | 'fixed',
          discountValue: appliedCoupon.discountValue,
          minOrderInr: appliedCoupon.minOrderInr,
          maxDiscountInr: appliedCoupon.maxDiscountInr,
          isActive: appliedCoupon.isActive,
          usageLimit: appliedCoupon.usageLimit,
          usageCount: appliedCoupon.usageCount,
          expiresAt: appliedCoupon.expiresAt,
        }
      : null,
    loyaltyPointsToRedeem: loyaltyPointsUsed,
    loyaltyRedeemValueInr: tenant.loyaltyRedeemValueInr,
    manualDiscountInr: payload.manualDiscountInr || 0,
  });

  const orderNumber = `ORD-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}${Math.floor(10 + Math.random() * 89)}`;
  const initialStatus = payload.holdOrder ? 'held' : 'new';

  let paymentStatus: 'unpaid' | 'partial' | 'paid' = 'unpaid';
  if (payload.payment) {
    paymentStatus = payload.payment.amountInr >= totals.totalInr - 0.5 ? 'paid' : 'partial';
  }

  const [createdOrder] = await db
    .insert(orders)
    .values({
      tenantId,
      branchId: branch.id,
      orderNumber,
      orderType: payload.orderType,
      tableId: table?.id ?? null,
      customTableLabel: payload.customTableLabel || '',
      customZoneName: payload.customZoneName || '',
      customerId: customerRecord?.id ?? null,
      customerName: payload.customerName || customerRecord?.fullName || 'Walk-in Guest',
      customerPhone: payload.customerPhone || customerRecord?.phone || '',
      deliveryAddress: payload.deliveryAddress || '',
      deliveryInstructions: payload.deliveryInstructions || '',
      status: initialStatus,
      priority: payload.priority || 'normal',
      subtotalInr: totals.subtotalInr,
      discountInr: totals.totalDiscountInr,
      couponCode: appliedCoupon?.code || '',
      loyaltyPointsUsed,
      taxInr: totals.taxInr,
      serviceChargeInr: totals.serviceChargeInr,
      deliveryChargeInr: totals.deliveryChargeInr,
      totalInr: totals.totalInr,
      paymentStatus,
      notes: payload.notes || '',
      inventoryDeducted: false,
    })
    .returning();

  await db.insert(orderItems).values(
    preparedLines.map((l) => ({
      tenantId,
      orderId: createdOrder.id,
      menuItemId: l.menuItemId,
      itemName: l.itemName,
      variantName: l.variantName,
      addonsJson: l.addonsJson,
      quantity: l.quantity,
      unitPriceInr: l.unitPriceInr,
      lineTotalInr: l.lineTotalInr,
      specialInstructions: l.specialInstructions,
      kitchenStatus: payload.holdOrder ? 'queued' : 'queued',
    }))
  );

  await db.insert(orderStatusHistory).values({
    tenantId,
    orderId: createdOrder.id,
    fromStatus: '',
    toStatus: initialStatus,
    changedByName: actorName,
    note:
      payload.orderType === 'qr_table'
        ? `Placed via Table ${table?.tableNumber || ''} QR Menu`
        : `Order created (${payload.orderType.replace(/_/g, ' ')})`,
  });

  // Update coupon usage count
  if (appliedCoupon) {
    await db
      .update(coupons)
      .set({ usageCount: appliedCoupon.usageCount + 1 })
      .where(eq(coupons.id, appliedCoupon.id));
  }

  // Deduct redeemed loyalty points
  if (customerRecord && loyaltyPointsUsed > 0) {
    await db
      .update(customers)
      .set({ loyaltyPoints: Math.max(0, customerRecord.loyaltyPoints - loyaltyPointsUsed) })
      .where(eq(customers.id, customerRecord.id));
    await db.insert(loyaltyTransactions).values({
      tenantId,
      customerId: customerRecord.id,
      orderId: createdOrder.id,
      type: 'redeemed',
      points: -loyaltyPointsUsed,
      description: `Redeemed ${loyaltyPointsUsed} pts on ${orderNumber}`,
    });
  }

  // Mark table occupied
  if (table && !payload.holdOrder) {
    const [updatedTable] = await db
      .update(diningTables)
      .set({ status: 'occupied', currentGuests: Math.max(1, table.currentGuests || 2) })
      .where(eq(diningTables.id, table.id))
      .returning();
    emitTenantEvent(tenantId, 'table:updated', updatedTable);
  }

  // Record immediate payment if provided
  if (payload.payment) {
    await db.insert(payments).values({
      tenantId,
      branchId: branch.id,
      orderId: createdOrder.id,
      method: payload.payment.method,
      amountInr: roundInr(payload.payment.amountInr),
      referenceNo: payload.payment.referenceNo || `${payload.payment.method.toUpperCase()}-${Date.now().toString().slice(-6)}`,
      status: 'completed',
      recordedByName: actorName,
    });

    if (payload.payment.method === 'cash') {
      const [openShift] = await db
        .select()
        .from(cashRegisterShifts)
        .where(
          and(
            eq(cashRegisterShifts.tenantId, tenantId),
            eq(cashRegisterShifts.branchId, branch.id),
            eq(cashRegisterShifts.status, 'open')
          )
        );
      if (openShift) {
        const nextCashSales = roundInr(openShift.cashSalesInr + payload.payment.amountInr);
        await db
          .update(cashRegisterShifts)
          .set({
            cashSalesInr: nextCashSales,
            expectedBalanceInr: roundInr(
              openShift.openingBalanceInr + nextCashSales + openShift.cashInInr - openShift.cashOutInr
            ),
          })
          .where(eq(cashRegisterShifts.id, openShift.id));
      }
    }

    if (paymentStatus === 'paid' && customerRecord) {
      await creditCustomerLoyalty(tenantId, customerRecord.id, createdOrder.id, orderNumber, totals.totalInr);
    }
  }

  const [hydrated] = await hydrateOrders([createdOrder], tenantId);

  if (!payload.holdOrder) {
    await createNotification({
      tenantId,
      branchId: branch.id,
      targetRole: 'kitchen',
      title: `New ${payload.orderType === 'qr_table' ? 'QR Table' : payload.orderType.replace(/_/g, ' ')} Order ${orderNumber}`,
      message: `${table ? `Table ${table.tableNumber} · ` : ''}${preparedLines.length} item(s) · ₹${totals.totalInr}`,
      type: 'order',
    });
  }

  await recordAuditLog({
    tenantId,
    actorEmail,
    actorRole,
    action: 'ORDER_CREATED',
    entityType: 'order',
    entityId: createdOrder.id,
    details: `${orderNumber} (${payload.orderType}) total ₹${totals.totalInr}`,
  });

  emitTenantEvent(tenantId, 'order:created', hydrated);
  return hydrated;
}

// ---------- PUBLIC / CUSTOMER QR ORDERING ENDPOINTS ----------

async function ensureUniqueZoneQrToken(tenantId: number, zoneName: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = generateZoneQrToken(tenantId, zoneName);
    const [existingZone, existingTable] = await Promise.all([
      db
        .select({ id: diningZones.id })
        .from(diningZones)
        .where(eq(diningZones.qrToken, candidate))
        .limit(1),
      db
        .select({ id: diningTables.id })
        .from(diningTables)
        .where(eq(diningTables.qrToken, candidate))
        .limit(1),
    ]);
    if (!existingZone.length && !existingTable.length) {
      return candidate;
    }
  }
  return generateZoneQrToken(tenantId, zoneName, `${Date.now().toString(36).slice(-4)}`);
}

type ResolvedQrTarget =
  | {
      kind: 'table';
      tenantId: number;
      branchId: number;
      table: typeof diningTables.$inferSelect;
      zone: null;
      zoneTables: Array<typeof diningTables.$inferSelect>;
    }
  | {
      kind: 'zone';
      tenantId: number;
      branchId: number;
      table: null;
      zone: typeof diningZones.$inferSelect;
      zoneTables: Array<typeof diningTables.$inferSelect>;
    };

async function resolveQrTarget(rawToken: string): Promise<ResolvedQrTarget | null> {
  const token = (rawToken || '').trim();
  if (!token) return null;

  const [table] = await db
    .select()
    .from(diningTables)
    .where(eq(diningTables.qrToken, token))
    .limit(1);

  if (table) {
    return {
      kind: 'table',
      tenantId: table.tenantId,
      branchId: table.branchId,
      table,
      zone: null,
      zoneTables: [],
    };
  }

  const [zone] = await db
    .select()
    .from(diningZones)
    .where(eq(diningZones.qrToken, token))
    .limit(1);

  if (!zone) {
    return null;
  }

  const branchTables = await db
    .select()
    .from(diningTables)
    .where(and(eq(diningTables.tenantId, zone.tenantId), eq(diningTables.branchId, zone.branchId)));

  const normalizedZone = zone.name.trim().toLowerCase();
  const zoneTables = branchTables.filter(
    (t) => t.zone.trim().toLowerCase() === normalizedZone
  );

  return {
    kind: 'zone',
    tenantId: zone.tenantId,
    branchId: zone.branchId,
    table: null,
    zone,
    zoneTables,
  };
}

/**
 * Resolves either a Table/Zone QR token OR a public website slug (`site:<slug>`)
 * to its tenant & default branch so guests have identical live Wallet & Account
 * access across both Digital QR Menus and 6-page Restaurant Websites.
 */
async function resolveCustomerTenantTarget(
  rawToken: string
): Promise<{ tenantId: number; branchId: number | null } | null> {
  const token = (rawToken || '').trim();
  if (!token) return null;

  if (token.startsWith('site:')) {
    const slug = token.slice(5).trim().toLowerCase();
    if (!slug) return null;
    const [tenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);
    if (!tenant) return null;
    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(eq(branches.tenantId, tenant.id))
      .limit(1);
    return { tenantId: tenant.id, branchId: branch?.id ?? null };
  }

  const qrTarget = await resolveQrTarget(token);
  if (!qrTarget) return null;
  return { tenantId: qrTarget.tenantId, branchId: qrTarget.branchId };
}

// Validate Table QR or Area/Zone QR Token server-side and return restaurant, branch, target & live menu
operationsRouter.get('/qr/:token', async (req, res) => {
  try {
    const target = await resolveQrTarget(req.params.token);

    if (!target) {
      return res.status(404).json({ error: 'Invalid or expired QR code.' });
    }

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, target.tenantId));
    const [branch] = await db.select().from(branches).where(eq(branches.id, target.branchId));
    if (!tenant || !branch) {
      return res.status(404).json({ error: 'Restaurant location not found.' });
    }

    const [categories, items, activeCoupons] = await Promise.all([
      db
        .select()
        .from(menuCategories)
        .where(and(eq(menuCategories.tenantId, tenant.id), eq(menuCategories.isActive, true)))
        .orderBy(menuCategories.sortOrder),
      db
        .select()
        .from(menuItems)
        .where(eq(menuItems.tenantId, tenant.id))
        .orderBy(menuItems.sortOrder),
      db
        .select()
        .from(coupons)
        .where(and(eq(coupons.tenantId, tenant.id), eq(coupons.isActive, true))),
    ]);

    const activeCategoryIds = new Set(categories.map((c) => c.id));
    const visibleItems = items
      .filter((i) => i.availabilityStatus !== 'hidden' && activeCategoryIds.has(i.categoryId))
      .map((item) => {
        const override = item.branchPricesJson?.[String(branch.id)];
        return {
          ...item,
          effectivePriceInr: typeof override === 'number' ? override : item.priceInr,
        };
      });

    res.json({
      qrMode: target.kind,
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        tagline: tenant.tagline,
        description: tenant.description,
        logoUrl: tenant.logoUrl,
        coverImageUrl: tenant.coverImageUrl,
        brandColor: tenant.brandColor,
        phone: tenant.phone,
        address: tenant.address,
        businessHours: tenant.businessHours,
        taxRatePercent: tenant.taxRatePercent,
        serviceChargePercent: tenant.serviceChargePercent,
        deliveryChargeInr: tenant.deliveryChargeInr,
        loyaltyPointsPer100Inr: tenant.loyaltyPointsPer100Inr,
      },
      branch,
      table: target.table,
      zone: target.zone
        ? {
            id: target.zone.id,
            name: target.zone.name,
            description: target.zone.description,
            qrToken: target.zone.qrToken,
          }
        : null,
      zoneTables: target.zoneTables.map((t) => ({
        id: t.id,
        tableNumber: t.tableNumber,
        capacity: t.capacity,
        status: t.status,
      })),
      categories,
      menuItems: visibleItems,
      coupons: activeCoupons.filter((c) => !c.branchId || c.branchId === branch.id),
    });
  } catch (error) {
    console.error('QR lookup failed:', error);
    res.status(500).json({ error: 'Unable to load digital menu for this QR code.' });
  }
});

interface VerifiedGoogleCustomer {
  uid: string;
  email: string;
  fullName: string;
  picture: string;
}

async function verifyQrGoogleCustomer(req: Request): Promise<VerifiedGoogleCustomer | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.startsWith('ros_')) {
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!decoded.uid || !email) {
      return null;
    }
    const fullName =
      (decoded.name && decoded.name.trim()) ||
      email.split('@')[0].replace(/[._-]+/g, ' ').trim() ||
      'Guest';
    return {
      uid: decoded.uid,
      email,
      fullName,
      picture: typeof decoded.picture === 'string' ? decoded.picture : '',
    };
  } catch {
    return null;
  }
}

async function findOrCreateQrCustomer(tenantId: number, googleUser: VerifiedGoogleCustomer) {
  const [existing] = await db
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.tenantId, tenantId),
        or(eq(customers.userUid, googleUser.uid), eq(customers.email, googleUser.email))
      )
    );

  if (existing) {
    const needsUpdate =
      existing.userUid !== googleUser.uid ||
      existing.email.toLowerCase() !== googleUser.email ||
      (!existing.fullName && googleUser.fullName);
    if (needsUpdate) {
      const [updated] = await db
        .update(customers)
        .set({
          userUid: googleUser.uid,
          email: googleUser.email,
          fullName: existing.fullName || googleUser.fullName,
        })
        .where(eq(customers.id, existing.id))
        .returning();
      return updated;
    }
    return existing;
  }

  const [created] = await db
    .insert(customers)
    .values({
      tenantId,
      userUid: googleUser.uid,
      fullName: googleUser.fullName,
      email: googleUser.email,
      phone: '',
      loyaltyPoints: 0,
      membershipTier: 'Bronze',
      totalSpentInr: 0,
      orderCount: 0,
    })
    .returning();
  return created;
}

// Retrieve returning Google customer's saved profile, active live order, and full order history
operationsRouter.get('/qr/:token/customer-history', async (req, res) => {
  try {
    const target = await resolveCustomerTenantTarget(req.params.token);

    if (!target) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({ error: 'Please sign in with Google to view your saved orders.' });
    }

    const customerRecord = await findOrCreateQrCustomer(target.tenantId, googleUser);

    const [customerOrders, complaintRows, walletRows] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, target.tenantId), eq(orders.customerId, customerRecord.id)))
        .orderBy(desc(orders.createdAt))
        .limit(50),
      db
        .select()
        .from(customerComplaints)
        .where(
          and(
            eq(customerComplaints.tenantId, target.tenantId),
            eq(customerComplaints.customerId, customerRecord.id)
          )
        )
        .orderBy(desc(customerComplaints.createdAt))
        .limit(30),
      db
        .select()
        .from(customerWalletTransactions)
        .where(
          and(
            eq(customerWalletTransactions.tenantId, target.tenantId),
            eq(customerWalletTransactions.customerId, customerRecord.id)
          )
        )
        .orderBy(desc(customerWalletTransactions.createdAt))
        .limit(30),
    ]);

    const hydratedOrders = await hydrateOrders(customerOrders, target.tenantId);

    const validOrders = hydratedOrders.filter(
      (o) => o.status !== 'cancelled' && o.status !== 'held'
    );
    const totalOrders = validOrders.length;
    const totalSpentInr = roundInr(validOrders.reduce((acc, o) => acc + o.totalInr, 0));
    const activeStatuses = new Set(['new', 'accepted', 'preparing', 'ready', 'served']);
    const activeOrder = hydratedOrders.find((o) => activeStatuses.has(o.status)) || null;

    res.json({
      customer: {
        id: customerRecord.id,
        fullName: customerRecord.fullName,
        email: customerRecord.email,
        phone: customerRecord.phone || '',
        avatarUrl: customerRecord.avatarUrl || googleUser.picture,
        hasCustomAvatar: Boolean(customerRecord.avatarUrl),
        walletBalanceInr: roundInr(Number(customerRecord.walletBalanceInr || 0)),
        totalOrders,
        totalSpentInr,
        createdAt: customerRecord.createdAt,
      },
      activeOrder,
      orders: hydratedOrders,
      complaints: complaintRows,
      walletTransactions: walletRows,
    });
  } catch (error) {
    console.error('QR customer history lookup failed:', error);
    res.status(500).json({ error: 'Unable to load your saved dining history.' });
  }
});

// Update verified Google customer's editable profile fields (name, mobile number, profile photo — email stays locked)
operationsRouter.patch('/qr/:token/customer-profile', async (req, res) => {
  try {
    const target = await resolveCustomerTenantTarget(req.params.token);

    if (!target) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({ error: 'Please sign in with Google to update your account.' });
    }

    if (req.body && typeof req.body === 'object' && 'email' in req.body) {
      return res.status(400).json({ error: 'Google email address cannot be modified.' });
    }

    const schema = z.object({
      fullName: z.string().max(120).optional(),
      phone: z.string().max(30).optional(),
      avatarUrl: z.string().max(310_000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile update payload.' });
    }

    const customerRecord = await findOrCreateQrCustomer(target.tenantId, googleUser);
    const updates: Partial<typeof customers.$inferInsert> = {};

    if (typeof parsed.data.fullName === 'string') {
      const nameCheck = normalizeCustomerNameInput(parsed.data.fullName);
      if (!nameCheck.valid) {
        return res.status(400).json({ error: nameCheck.error || 'Invalid name.' });
      }
      updates.fullName = nameCheck.name;
    }

    if (typeof parsed.data.phone === 'string') {
      const phoneCheck = normalizeCustomerPhoneInput(parsed.data.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error || 'Please enter a valid WhatsApp number.' });
      }
      updates.phone = phoneCheck.phone;
    }

    if (typeof parsed.data.avatarUrl === 'string') {
      const trimmedAvatar = parsed.data.avatarUrl.trim();
      if (!isValidCustomerAvatarUrl(trimmedAvatar)) {
        return res
          .status(400)
          .json({ error: 'Invalid profile photo. Please upload a JPG, PNG, or WEBP image.' });
      }
      updates.avatarUrl = trimmedAvatar;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No profile changes provided.' });
    }

    const [updated] = await db
      .update(customers)
      .set(updates)
      .where(and(eq(customers.id, customerRecord.id), eq(customers.tenantId, target.tenantId)))
      .returning();

    res.json({
      customer: {
        id: updated.id,
        fullName: updated.fullName,
        email: updated.email,
        phone: updated.phone || '',
        avatarUrl: updated.avatarUrl || googleUser.picture,
        hasCustomAvatar: Boolean(updated.avatarUrl),
      },
    });
  } catch (error) {
    console.error('QR customer profile update failed:', error);
    res.status(500).json({ error: 'Unable to save profile changes right now.' });
  }
});

// List verified Google customer's submitted complaints for this restaurant
operationsRouter.get('/qr/:token/complaints', async (req, res) => {
  try {
    const target = await resolveCustomerTenantTarget(req.params.token);
    if (!target) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({ error: 'Please sign in with Google to view your complaints.' });
    }

    const customerRecord = await findOrCreateQrCustomer(target.tenantId, googleUser);
    const rows = await db
      .select()
      .from(customerComplaints)
      .where(
        and(
          eq(customerComplaints.tenantId, target.tenantId),
          eq(customerComplaints.customerId, customerRecord.id)
        )
      )
      .orderBy(desc(customerComplaints.createdAt))
      .limit(30);

    res.json({ complaints: rows });
  } catch (error) {
    console.error('QR complaints fetch failed:', error);
    res.status(500).json({ error: 'Unable to load complaints right now.' });
  }
});

// Submit a verified Google customer complaint linked to this restaurant (and optional past order)
operationsRouter.post('/qr/:token/complaints', async (req, res) => {
  try {
    const target = await resolveCustomerTenantTarget(req.params.token);
    if (!target) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({ error: 'Please sign in with Google to submit a complaint.' });
    }

    const schema = z.object({
      category: z.enum(CUSTOMER_COMPLAINT_CATEGORIES),
      subject: z.string().trim().min(3).max(140),
      description: z.string().trim().min(5).max(1000),
      orderId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Please complete all complaint fields.' });
    }

    const customerRecord = await findOrCreateQrCustomer(target.tenantId, googleUser);

    let verifiedOrderId: number | null = null;
    let linkedOrderNumber = '';
    if (parsed.data.orderId) {
      const [ord] = await db
        .select({ id: orders.id, orderNumber: orders.orderNumber })
        .from(orders)
        .where(
          and(
            eq(orders.id, parsed.data.orderId),
            eq(orders.tenantId, target.tenantId),
            eq(orders.customerId, customerRecord.id)
          )
        );
      if (!ord) {
        return res.status(400).json({ error: 'Selected order does not belong to your account.' });
      }
      verifiedOrderId = ord.id;
      linkedOrderNumber = ord.orderNumber;
    }

    if (!target.branchId) {
      return res.status(400).json({ error: 'Restaurant location is not configured yet.' });
    }

    const [created] = await db
      .insert(customerComplaints)
      .values({
        tenantId: target.tenantId,
        branchId: target.branchId,
        customerId: customerRecord.id,
        orderId: verifiedOrderId,
        customerName: customerRecord.fullName,
        customerEmail: customerRecord.email,
        customerPhone: customerRecord.phone || '',
        category: parsed.data.category,
        subject: parsed.data.subject,
        description: parsed.data.description,
        status: 'open',
      })
      .returning();

    await createNotification({
      tenantId: target.tenantId,
      branchId: target.branchId,
      targetRole: 'manager',
      title: `Guest Complaint: ${parsed.data.category}`,
      message: `${customerRecord.fullName}${linkedOrderNumber ? ` (${linkedOrderNumber})` : ''} — ${parsed.data.subject}`,
      type: 'system',
    });

    await recordAuditLog({
      tenantId: target.tenantId,
      actorEmail: googleUser.email,
      actorRole: 'customer',
      action: 'CUSTOMER_COMPLAINT_CREATED',
      entityType: 'customer_complaint',
      entityId: created.id,
      details: `${parsed.data.category}: ${parsed.data.subject}`,
    });

    res.status(201).json({ complaint: created });
  } catch (error) {
    console.error('QR complaint submit failed:', error);
    res.status(500).json({ error: 'Unable to submit complaint right now.' });
  }
});

// Permanently delete verified Google customer's saved profile & personal data after full permission
operationsRouter.delete('/qr/:token/customer-account', async (req, res) => {
  try {
    const target = await resolveCustomerTenantTarget(req.params.token);
    if (!target) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({ error: 'Please sign in with Google to delete your account.' });
    }

    const schema = z.object({
      understandDataLoss: z.boolean(),
      grantPermission: z.boolean(),
      confirmText: z.string(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !canConfirmAccountDeletion(parsed.data)) {
      return res.status(400).json({
        error: 'Full permission checkboxes and typing DELETE are required to permanently delete your account.',
      });
    }

    const [customerRecord] = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.tenantId, target.tenantId),
          or(eq(customers.userUid, googleUser.uid), eq(customers.email, googleUser.email))
        )
      );

    if (customerRecord) {
      // Anonymize personal contact details on past financial orders before removing customer row
      await db
        .update(orders)
        .set({
          customerId: null,
          customerName: 'Deleted Guest',
          customerPhone: '',
          updatedAt: new Date(),
        })
        .where(and(eq(orders.tenantId, target.tenantId), eq(orders.customerId, customerRecord.id)));

      await db
        .delete(customers)
        .where(and(eq(customers.id, customerRecord.id), eq(customers.tenantId, target.tenantId)));

      await recordAuditLog({
        tenantId: target.tenantId,
        actorEmail: googleUser.email,
        actorRole: 'customer',
        action: 'CUSTOMER_ACCOUNT_DELETED',
        entityType: 'customer',
        entityId: customerRecord.id,
        details: 'Customer permanently deleted their QR dining account with full confirmation.',
      });
    }

    res.json({ deleted: true });
  } catch (error) {
    console.error('QR customer account deletion failed:', error);
    res.status(500).json({ error: 'Unable to delete your account right now.' });
  }
});

// Place an order strictly validated against the Table QR or Area QR token & verified Google customer
operationsRouter.post('/qr/:token/order', async (req: AuthedRequest, res) => {
  try {
    const target = await resolveQrTarget(req.params.token);

    if (!target) {
      return res.status(404).json({ error: 'Invalid QR code.' });
    }

    const googleUser = await verifyQrGoogleCustomer(req);
    if (!googleUser) {
      return res.status(401).json({
        error: 'Please sign in with Google to confirm your table order.',
      });
    }

    const bodySchema = z.object({
      orderType: z.enum(['qr_table', 'takeaway', 'delivery']).default('qr_table'),
      tableNumber: z.string().trim().max(24).optional(),
      deliveryAddress: z.string().trim().max(300).optional(),
      couponCode: z.string().trim().max(40).optional(),
      notes: z.string().trim().max(400).optional(),
      useWalletBalance: z.boolean().optional().default(false),
      walletAmountInr: z.number().min(0).max(100000).optional(),
      items: createOrderSchema.shape.items,
    });

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
    }

    let resolvedTableId: number | null = null;
    let customTableLabel = '';
    let customZoneName = '';

    if (parsed.data.orderType === 'qr_table') {
      if (target.kind === 'table') {
        resolvedTableId = target.table.id;
      } else {
        // Area QR requires the guest to provide their table number
        const tableCheck = normalizeAreaTableNumberInput(parsed.data.tableNumber || '');
        if (!tableCheck.valid) {
          return res.status(400).json({
            error: tableCheck.error || 'Please enter your table number to confirm your order.',
          });
        }
        const matchedTable = matchZoneTableByInput(tableCheck.tableNumber, target.zoneTables);
        if (matchedTable) {
          resolvedTableId = matchedTable.id;
          customZoneName = target.zone.name;
        } else {
          resolvedTableId = null;
          customTableLabel = tableCheck.tableNumber;
          customZoneName = target.zone.name;
        }
      }
    }

    const customerRecord = await findOrCreateQrCustomer(target.tenantId, googleUser);
    const currentWalletInr = roundInr(Math.max(0, Number(customerRecord.walletBalanceInr || 0)));

    if (
      parsed.data.useWalletBalance &&
      typeof parsed.data.walletAmountInr === 'number' &&
      parsed.data.walletAmountInr > currentWalletInr + 0.001
    ) {
      return res.status(400).json({
        error: `Insufficient wallet balance. Available balance is ₹${currentWalletInr}.`,
      });
    }

    let hydrated = await placeValidatedOrder({
      tenantId: target.tenantId,
      actorName: customerRecord.fullName,
      actorEmail: googleUser.email,
      actorRole: 'customer',
      payload: {
        branchId: target.branchId,
        orderType: parsed.data.orderType,
        tableId: resolvedTableId,
        customTableLabel,
        customZoneName,
        customerId: customerRecord.id,
        customerName: customerRecord.fullName,
        customerPhone: customerRecord.phone || '',
        deliveryAddress: parsed.data.deliveryAddress,
        couponCode: parsed.data.couponCode,
        notes: parsed.data.notes,
        items: parsed.data.items,
      },
    });

    // Atomically deduct customer wallet balance if requested & available
    let walletDeductedInr = 0;
    let walletBalanceAfterInr = currentWalletInr;

    if (parsed.data.useWalletBalance && currentWalletInr > 0 && hydrated.totalInr > 0) {
      const clampedRequested =
        typeof parsed.data.walletAmountInr === 'number' && parsed.data.walletAmountInr > 0
          ? Math.min(parsed.data.walletAmountInr, hydrated.totalInr)
          : undefined;
      const walletSplit = computeQrWalletCheckoutSplit({
        orderTotalInr: hydrated.totalInr,
        walletBalanceInr: currentWalletInr,
        useWallet: true,
        requestedAmountRaw: clampedRequested,
      });

      if (walletSplit.valid && walletSplit.appliedWalletInr > 0) {
        const debitAmount = walletSplit.appliedWalletInr;
        const [debitedCustomer] = await db
          .update(customers)
          .set({
            walletBalanceInr: sql`GREATEST(0, ROUND((${customers.walletBalanceInr} - ${debitAmount})::numeric, 2))::double precision`,
          })
          .where(
            and(
              eq(customers.id, customerRecord.id),
              eq(customers.tenantId, target.tenantId),
              gte(customers.walletBalanceInr, debitAmount - 0.001)
            )
          )
          .returning();

        if (debitedCustomer) {
          walletDeductedInr = debitAmount;
          walletBalanceAfterInr = roundInr(
            Math.max(0, Number(debitedCustomer.walletBalanceInr || 0))
          );

          await db.insert(customerWalletTransactions).values({
            tenantId: target.tenantId,
            customerId: customerRecord.id,
            orderId: hydrated.id,
            type: 'debit',
            amountInr: debitAmount,
            balanceAfterInr: walletBalanceAfterInr,
            description: `Used toward order ${hydrated.orderNumber}`,
            performedByName: customerRecord.fullName,
          });

          await db.insert(payments).values({
            tenantId: target.tenantId,
            branchId: target.branchId,
            orderId: hydrated.id,
            method: 'wallet',
            amountInr: debitAmount,
            referenceNo: `WAL-${hydrated.orderNumber.slice(-7)}`,
            status: 'completed',
            recordedByName: 'Customer Wallet',
          });

          const nextPaymentStatus =
            debitAmount >= hydrated.totalInr - 0.01 ? 'paid' : 'partial';
          const [updatedOrderRow] = await db
            .update(orders)
            .set({
              paymentStatus: nextPaymentStatus,
              updatedAt: new Date(),
            })
            .where(and(eq(orders.id, hydrated.id), eq(orders.tenantId, target.tenantId)))
            .returning();

          if (updatedOrderRow) {
            const [refreshed] = await hydrateOrders([updatedOrderRow], target.tenantId);
            if (refreshed) {
              hydrated = refreshed;
              emitTenantEvent(target.tenantId, 'order:updated', refreshed);
            }
          }

          emitTenantEvent(target.tenantId, 'customer:wallet_updated', {
            customerId: customerRecord.id,
            walletBalanceInr: walletBalanceAfterInr,
          });

          await recordAuditLog({
            tenantId: target.tenantId,
            actorEmail: googleUser.email,
            actorRole: 'customer',
            action: 'CUSTOMER_WALLET_ORDER_DEBIT',
            entityType: 'customer',
            entityId: customerRecord.id,
            details: `Deducted ₹${debitAmount} from wallet for order ${hydrated.orderNumber} (remaining balance ₹${walletBalanceAfterInr})`,
          });
        }
      }
    }

    // Keep CRM customer order count & spend updated immediately for returning guests
    const currentOrders = await db
      .select({ totalInr: orders.totalInr, status: orders.status })
      .from(orders)
      .where(and(eq(orders.tenantId, target.tenantId), eq(orders.customerId, customerRecord.id)));
    const validOrders = currentOrders.filter(
      (o) => o.status !== 'cancelled' && o.status !== 'held'
    );
    await db
      .update(customers)
      .set({
        orderCount: validOrders.length,
        totalSpentInr: roundInr(validOrders.reduce((acc, o) => acc + o.totalInr, 0)),
      })
      .where(eq(customers.id, customerRecord.id));

    res.status(201).json({
      ...hydrated,
      walletDeductedInr,
      walletBalanceAfterInr,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to place QR order.';
    res.status(400).json({ error: msg });
  }
});

// Track a live order by orderNumber
operationsRouter.get('/qr/order/:orderNumber', async (req, res) => {
  try {
    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, req.params.orderNumber));
    if (!ord) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const [hydrated] = await hydrateOrders([ord], ord.tenantId);
    res.json(hydrated);
  } catch (error) {
    console.error('Order tracking lookup failed:', error);
    res.status(500).json({ error: 'Failed to load order status.' });
  }
});

// Submit Customer Feedback from QR Menu
operationsRouter.post('/qr/feedback', async (req, res) => {
  try {
    const schema = z.object({
      orderNumber: z.string().min(3),
      customerName: z.string().trim().min(1),
      rating: z.number().int().min(1).max(5),
      foodRating: z.number().int().min(1).max(5).default(5),
      serviceRating: z.number().int().min(1).max(5).default(5),
      comment: z.string().trim().max(500).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid feedback payload.' });
    }
    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, parsed.data.orderNumber));
    if (!ord) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const [fb] = await db
      .insert(customerFeedback)
      .values({
        tenantId: ord.tenantId,
        branchId: ord.branchId,
        orderId: ord.id,
        customerName: parsed.data.customerName,
        rating: parsed.data.rating,
        foodRating: parsed.data.foodRating,
        serviceRating: parsed.data.serviceRating,
        comment: parsed.data.comment,
      })
      .returning();
    res.status(201).json(fb);
  } catch (error) {
    console.error('Feedback error:', error);
    res.status(500).json({ error: 'Failed to save feedback.' });
  }
});

// ---------- AUTHENTICATED RESTAURANT ORDERS, POS & KDS ----------

operationsRouter.get('/orders', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const status = typeof req.query.status === 'string' ? req.query.status : null;

    const conditions = [eq(orders.tenantId, tenantId)];
    if (branchId && Number.isFinite(branchId)) {
      conditions.push(eq(orders.branchId, branchId));
    }
    if (status && status !== 'all') {
      conditions.push(eq(orders.status, status));
    }

    const orderRows = await db
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt))
      .limit(120);

    const hydrated = await hydrateOrders(orderRows, tenantId);
    res.json(hydrated);
  } catch (error) {
    console.error('List orders failed:', error);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

operationsRouter.post('/orders', async (req: AuthedRequest, res) => {
  try {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order request.' });
    }
    const hydrated = await placeValidatedOrder({
      tenantId: req.auth!.tenantId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      payload: parsed.data,
    });
    res.status(201).json(hydrated);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Could not create order.';
    res.status(400).json({ error: msg });
  }
});

// Update Order Status (KDS, Waiter, Delivery, POS Completion + Auto Inventory & Cleaning Trigger!)
operationsRouter.patch('/orders/:id/status', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.id);
    const schema = z.object({
      status: z.enum([
        'new',
        'accepted',
        'preparing',
        'ready',
        'served',
        'out_for_delivery',
        'completed',
        'cancelled',
        'held',
      ]),
      note: z.string().trim().max(250).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid status transition.' });
    }

    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const nextStatus = parsed.data.status;
    await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    // Sync item kitchen statuses cleanly when moving through KDS stages
    const itemStatusMap: Record<string, string | undefined> = {
      preparing: 'preparing',
      ready: 'ready',
      served: 'served',
      completed: 'served',
      cancelled: 'cancelled',
    };
    if (itemStatusMap[nextStatus]) {
      await db
        .update(orderItems)
        .set({ kitchenStatus: itemStatusMap[nextStatus]! })
        .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));
    }

    await db.insert(orderStatusHistory).values({
      tenantId,
      orderId,
      fromStatus: existing.status,
      toStatus: nextStatus,
      changedByName: req.auth!.fullName,
      note: parsed.data.note || '',
    });

    // Workflow Automation Triggers
    if (nextStatus === 'preparing' || nextStatus === 'completed') {
      await deductRecipeInventoryForOrder(tenantId, existing.branchId, orderId, req.auth!.fullName);
    }

    if (nextStatus === 'ready') {
      await createNotification({
        tenantId,
        branchId: existing.branchId,
        targetRole: existing.orderType === 'delivery' ? 'delivery' : 'waiter',
        title: `Order ${existing.orderNumber} Ready to Serve`,
        message: `${existing.customerName} — ready at kitchen pass for immediate pickup.`,
        type: 'kitchen',
      });
    }

    if (nextStatus === 'completed' && existing.tableId) {
      await triggerTableCleaningAutomation(
        tenantId,
        existing.branchId,
        existing.tableId,
        `Order ${existing.orderNumber} completed and guest checked out`
      );
    }

    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([updatedOrder], tenantId);

    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(existing.orderNumber, 'order:updated', hydrated);

    res.json(hydrated);
  } catch (error) {
    console.error('Update order status failed:', error);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

// Item-level KDS status update
operationsRouter.patch('/orders/:orderId/items/:itemId', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.orderId);
    const itemId = Number(req.params.itemId);
    const schema = z.object({
      kitchenStatus: z.enum(['queued', 'preparing', 'ready', 'served', 'cancelled']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid item status.' });

    await db
      .update(orderItems)
      .set({ kitchenStatus: parsed.data.kitchenStatus })
      .where(
        and(
          eq(orderItems.id, itemId),
          eq(orderItems.orderId, orderId),
          eq(orderItems.tenantId, tenantId)
        )
      );

    // Check if all active items are ready or served and auto-promote order status
    const allItems = await db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));

    const activeItems = allItems.filter((i) => i.kitchenStatus !== 'cancelled');
    const [existingOrder] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    if (existingOrder && activeItems.length > 0) {
      let autoStatus: string | null = null;
      if (activeItems.every((i) => i.kitchenStatus === 'served')) {
        autoStatus = 'served';
      } else if (activeItems.every((i) => i.kitchenStatus === 'ready' || i.kitchenStatus === 'served')) {
        autoStatus = 'ready';
      } else if (activeItems.some((i) => i.kitchenStatus === 'preparing')) {
        autoStatus = 'preparing';
      }

      if (autoStatus && autoStatus !== existingOrder.status && existingOrder.status !== 'completed') {
        await db
          .update(orders)
          .set({ status: autoStatus, updatedAt: new Date() })
          .where(eq(orders.id, orderId));

        if (autoStatus === 'preparing') {
          await deductRecipeInventoryForOrder(tenantId, existingOrder.branchId, orderId, req.auth!.fullName);
        }
        if (autoStatus === 'ready') {
          await createNotification({
            tenantId,
            branchId: existingOrder.branchId,
            targetRole: 'waiter',
            title: `Order ${existingOrder.orderNumber} Ready`,
            message: `All kitchen items are ready at pass.`,
            type: 'kitchen',
          });
        }
      }
    }

    const [freshOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([freshOrder], tenantId);
    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(freshOrder.orderNumber, 'order:updated', hydrated);
    res.json(hydrated);
  } catch (error) {
    console.error('Update order item failed:', error);
    res.status(500).json({ error: 'Failed to update item status.' });
  }
});

// Record Payment (supports Split & Partial Payments, auto-completes order + loyalty + cleaning trigger)
operationsRouter.post('/orders/:id/payments', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.id);
    const schema = z.object({
      method: z.enum(['cash', 'upi', 'card', 'wallet']),
      amountInr: z.number().positive(),
      referenceNo: z.string().trim().max(80).optional(),
      completeOrder: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid payment payload.' });

    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    await db.insert(payments).values({
      tenantId,
      branchId: order.branchId,
      orderId,
      method: parsed.data.method,
      amountInr: roundInr(parsed.data.amountInr),
      referenceNo:
        parsed.data.referenceNo ||
        `${parsed.data.method.toUpperCase()}-${Date.now().toString().slice(-6)}`,
      status: 'completed',
      recordedByName: req.auth!.fullName,
    });

    if (parsed.data.method === 'cash') {
      const [openShift] = await db
        .select()
        .from(cashRegisterShifts)
        .where(
          and(
            eq(cashRegisterShifts.tenantId, tenantId),
            eq(cashRegisterShifts.branchId, order.branchId),
            eq(cashRegisterShifts.status, 'open')
          )
        );
      if (openShift) {
        const nextSales = roundInr(openShift.cashSalesInr + parsed.data.amountInr);
        await db
          .update(cashRegisterShifts)
          .set({
            cashSalesInr: nextSales,
            expectedBalanceInr: roundInr(
              openShift.openingBalanceInr + nextSales + openShift.cashInInr - openShift.cashOutInr
            ),
          })
          .where(eq(cashRegisterShifts.id, openShift.id));
      }
    }

    const allPayments = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.status, 'completed')));
    const totalPaid = roundInr(allPayments.reduce((s, p) => s + p.amountInr, 0));
    const isFullyPaid = totalPaid >= order.totalInr - 0.5;
    const nextPaymentStatus = isFullyPaid ? 'paid' : 'partial';
    const shouldComplete = isFullyPaid && parsed.data.completeOrder;

    await db
      .update(orders)
      .set({
        paymentStatus: nextPaymentStatus,
        status: shouldComplete ? 'completed' : order.status,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));

    if (shouldComplete) {
      await deductRecipeInventoryForOrder(tenantId, order.branchId, orderId, req.auth!.fullName);
      await creditCustomerLoyalty(tenantId, order.customerId, orderId, order.orderNumber, order.totalInr);
      if (order.tableId) {
        await triggerTableCleaningAutomation(
          tenantId,
          order.branchId,
          order.tableId,
          `Payment settled for ${order.orderNumber}`
        );
      }
      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: order.status,
        toStatus: 'completed',
        changedByName: req.auth!.fullName,
        note: `Settled via ${parsed.data.method.toUpperCase()} (₹${parsed.data.amountInr})`,
      });
    }

    await recordAuditLog({
      tenantId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'PAYMENT_RECORDED',
      entityType: 'order',
      entityId: orderId,
      details: `₹${parsed.data.amountInr} via ${parsed.data.method} on ${order.orderNumber}`,
    });

    const [freshOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([freshOrder], tenantId);
    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(freshOrder.orderNumber, 'order:updated', hydrated);
    res.json(hydrated);
  } catch (error) {
    console.error('Payment failed:', error);
    res.status(500).json({ error: 'Failed to record payment.' });
  }
});

// Refund Order Payment (Requires Owner/Manager/Cashier/Accountant)
operationsRouter.post(
  '/orders/:id/refund',
  requireRoles(['manager', 'cashier', 'accountant']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const orderId = Number(req.params.id);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : 'Authorized refund';

      const [order] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
      if (!order) return res.status(404).json({ error: 'Order not found.' });

      await db
        .update(payments)
        .set({ status: 'refunded' })
        .where(and(eq(payments.orderId, orderId), eq(payments.tenantId, tenantId)));

      await db
        .update(orders)
        .set({ paymentStatus: 'refunded', status: 'cancelled', updatedAt: new Date() })
        .where(eq(orders.id, orderId));

      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: order.status,
        toStatus: 'cancelled',
        changedByName: req.auth!.fullName,
        note: `Refunded: ${reason}`,
      });

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_REFUNDED',
        entityType: 'order',
        entityId: orderId,
        details: `${order.orderNumber} refunded (₹${order.totalInr}) — ${reason}`,
      });

      const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId));
      const [hydrated] = await hydrateOrders([fresh], tenantId);
      emitTenantEvent(tenantId, 'order:updated', hydrated);
      res.json(hydrated);
    } catch (error) {
      console.error('Refund failed:', error);
      res.status(500).json({ error: 'Failed to process refund.' });
    }
  }
);

// Transfer Order Between Tables
operationsRouter.post('/orders/:id/transfer-table', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.id);
    const targetTableId = Number(req.body?.targetTableId);

    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
    const [targetTable] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, targetTableId), eq(diningTables.tenantId, tenantId)));

    if (!order || !targetTable) {
      return res.status(404).json({ error: 'Order or target table not found.' });
    }

    const oldTableId = order.tableId;
    await db
      .update(orders)
      .set({ tableId: targetTable.id, updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    const [updatedTarget] = await db
      .update(diningTables)
      .set({ status: 'occupied', currentGuests: Math.max(2, targetTable.currentGuests) })
      .where(eq(diningTables.id, targetTable.id))
      .returning();
    emitTenantEvent(tenantId, 'table:updated', updatedTarget);

    if (oldTableId && oldTableId !== targetTable.id) {
      await triggerTableCleaningAutomation(
        tenantId,
        order.branchId,
        oldTableId,
        `Guests transferred to Table ${targetTable.tableNumber}`
      );
    }

    const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([fresh], tenantId);
    emitTenantEvent(tenantId, 'order:updated', hydrated);
    res.json(hydrated);
  } catch (error) {
    console.error('Table transfer failed:', error);
    res.status(500).json({ error: 'Failed to transfer table.' });
  }
});

// ---------- DINING AREAS / ROOMS & TABLES ----------

operationsRouter.get('/table-zones', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchIdParam = req.query.branchId ? Number(req.query.branchId) : null;
    const branchFilter =
      branchIdParam && Number.isFinite(branchIdParam) && branchIdParam > 0 ? branchIdParam : null;

    const zoneConditions = [eq(diningZones.tenantId, tenantId)];
    const tableConditions = [eq(diningTables.tenantId, tenantId)];
    if (branchFilter) {
      zoneConditions.push(eq(diningZones.branchId, branchFilter));
      tableConditions.push(eq(diningTables.branchId, branchFilter));
    }

    let existingZones = await db
      .select()
      .from(diningZones)
      .where(and(...zoneConditions))
      .orderBy(diningZones.sortOrder, diningZones.id);

    const existingTables = await db
      .select({ branchId: diningTables.branchId, zone: diningTables.zone })
      .from(diningTables)
      .where(and(...tableConditions));

    // Seamlessly backfill any legacy table zone strings into dining_zones
    const knownKeys = new Set(
      existingZones.map((z) => `${z.branchId}::${z.name.trim().toLowerCase()}`)
    );
    const missingToInsert: Array<{
      tenantId: number;
      branchId: number;
      name: string;
      description: string;
      qrToken: string;
      sortOrder: number;
    }> = [];

    for (const tbl of existingTables) {
      const cleanName = (tbl.zone || '').trim();
      if (!cleanName) continue;
      const key = `${tbl.branchId}::${cleanName.toLowerCase()}`;
      if (!knownKeys.has(key)) {
        knownKeys.add(key);
        const qrToken = await ensureUniqueZoneQrToken(tenantId, cleanName);
        missingToInsert.push({
          tenantId,
          branchId: tbl.branchId,
          name: cleanName,
          description: '',
          qrToken,
          sortOrder: existingZones.length + missingToInsert.length,
        });
      }
    }

    if (missingToInsert.length > 0) {
      const inserted = await db.insert(diningZones).values(missingToInsert).returning();
      existingZones = [...existingZones, ...inserted];
    }

    // Ensure every existing dining zone has a permanent unique QR token
    for (let i = 0; i < existingZones.length; i += 1) {
      const zRow = existingZones[i];
      if (!zRow.qrToken || !zRow.qrToken.trim()) {
        const freshToken = await ensureUniqueZoneQrToken(tenantId, zRow.name);
        const [updatedZone] = await db
          .update(diningZones)
          .set({ qrToken: freshToken })
          .where(and(eq(diningZones.id, zRow.id), eq(diningZones.tenantId, tenantId)))
          .returning();
        if (updatedZone) {
          existingZones[i] = updatedZone;
        }
      }
    }

    res.json(existingZones);
  } catch (error) {
    console.error('Get table zones failed:', error);
    res.status(500).json({ error: 'Failed to load rooms and areas.' });
  }
});

operationsRouter.post('/table-zones', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      branchId: z.number().int().positive(),
      name: z.string().trim().min(1, 'Area or room name is required').max(50),
      description: z.string().trim().max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid area details.' });
    }

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, parsed.data.branchId), eq(branches.tenantId, tenantId)));
    if (!branch) return res.status(400).json({ error: 'Selected branch not found.' });

    const existing = await db
      .select()
      .from(diningZones)
      .where(and(eq(diningZones.tenantId, tenantId), eq(diningZones.branchId, parsed.data.branchId)));

    if (existing.some((z) => z.name.trim().toLowerCase() === parsed.data.name.toLowerCase())) {
      return res.status(409).json({ error: `An area named "${parsed.data.name}" already exists.` });
    }

    const qrToken = await ensureUniqueZoneQrToken(tenantId, parsed.data.name);

    const [created] = await db
      .insert(diningZones)
      .values({
        tenantId,
        branchId: parsed.data.branchId,
        name: parsed.data.name,
        description: parsed.data.description || '',
        qrToken,
        sortOrder: existing.length,
      })
      .returning();

    emitTenantEvent(tenantId, 'table:updated', { zoneCreated: created.id });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create table zone failed:', error);
    res.status(500).json({ error: 'Failed to create area or room.' });
  }
});

// Generate scannable QR Code PNG data URL for an entire Dining Area / Zone
operationsRouter.get('/table-zones/:id/qr', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const zoneId = Number(req.params.id);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      return res.status(400).json({ error: 'Invalid area ID.' });
    }

    const [zone] = await db
      .select()
      .from(diningZones)
      .where(and(eq(diningZones.id, zoneId), eq(diningZones.tenantId, tenantId)));

    if (!zone) {
      return res.status(404).json({ error: 'Area or room not found.' });
    }

    let qrToken = (zone.qrToken || '').trim();
    if (!qrToken) {
      qrToken = await ensureUniqueZoneQrToken(tenantId, zone.name);
      await db
        .update(diningZones)
        .set({ qrToken })
        .where(and(eq(diningZones.id, zone.id), eq(diningZones.tenantId, tenantId)));
    }

    const branchTables = await db
      .select({ id: diningTables.id, zone: diningTables.zone })
      .from(diningTables)
      .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.branchId, zone.branchId)));
    const tableCount = branchTables.filter(
      (t) => t.zone.trim().toLowerCase() === zone.name.trim().toLowerCase()
    ).length;

    const origin =
      (typeof req.query.origin === 'string' && req.query.origin.startsWith('http')
        ? req.query.origin
        : process.env.APP_URL) || `${req.protocol}://${req.get('host')}`;
    const menuUrl = `${origin.replace(/\/$/, '')}/qr/${qrToken}`;

    const dataUrl = await QRCode.toDataURL(menuUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    });

    res.json({
      zoneId: zone.id,
      zoneName: zone.name,
      description: zone.description,
      qrToken,
      menuUrl,
      dataUrl,
      tableCount,
    });
  } catch (error) {
    console.error('Zone QR generation failed:', error);
    res.status(500).json({ error: 'Failed to generate Area QR code.' });
  }
});

operationsRouter.patch('/table-zones/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const zoneId = Number(req.params.id);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      return res.status(400).json({ error: 'Invalid area ID.' });
    }

    const schema = z.object({
      name: z.string().trim().min(1, 'Area or room name is required').max(50).optional(),
      description: z.string().trim().max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid area update.' });
    }

    const [existing] = await db
      .select()
      .from(diningZones)
      .where(and(eq(diningZones.id, zoneId), eq(diningZones.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Area or room not found.' });

    const nextName = parsed.data.name ?? existing.name;
    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const siblings = await db
        .select()
        .from(diningZones)
        .where(and(eq(diningZones.tenantId, tenantId), eq(diningZones.branchId, existing.branchId)));
      if (siblings.some((z) => z.id !== zoneId && z.name.trim().toLowerCase() === nextName.toLowerCase())) {
        return res.status(409).json({ error: `An area named "${nextName}" already exists.` });
      }
    }

    const [updated] = await db
      .update(diningZones)
      .set({
        name: nextName,
        description: parsed.data.description !== undefined ? parsed.data.description : existing.description,
      })
      .where(and(eq(diningZones.id, zoneId), eq(diningZones.tenantId, tenantId)))
      .returning();

    if (nextName !== existing.name) {
      await db
        .update(diningTables)
        .set({ zone: nextName })
        .where(
          and(
            eq(diningTables.tenantId, tenantId),
            eq(diningTables.branchId, existing.branchId),
            eq(diningTables.zone, existing.name)
          )
        );
    }

    emitTenantEvent(tenantId, 'table:updated', { zoneUpdated: updated.id });
    res.json(updated);
  } catch (error) {
    console.error('Update table zone failed:', error);
    res.status(500).json({ error: 'Failed to update area or room.' });
  }
});

operationsRouter.delete('/table-zones/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const zoneId = Number(req.params.id);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      return res.status(400).json({ error: 'Invalid area ID.' });
    }

    const [existing] = await db
      .select()
      .from(diningZones)
      .where(and(eq(diningZones.id, zoneId), eq(diningZones.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Area or room not found.' });

    const deletedTables = await db
      .delete(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, tenantId),
          eq(diningTables.branchId, existing.branchId),
          eq(diningTables.zone, existing.name)
        )
      )
      .returning({ id: diningTables.id });

    await db
      .delete(diningZones)
      .where(and(eq(diningZones.id, zoneId), eq(diningZones.tenantId, tenantId)));

    emitTenantEvent(tenantId, 'table:updated', {
      deletedZoneId: zoneId,
      deletedTablesCount: deletedTables.length,
    });
    res.json({ ok: true, id: zoneId, deletedTablesCount: deletedTables.length });
  } catch (error) {
    console.error('Delete table zone failed:', error);
    res.status(500).json({ error: 'Failed to delete area or room.' });
  }
});

operationsRouter.get('/tables', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const conditions = [eq(diningTables.tenantId, tenantId)];
    if (branchId && Number.isFinite(branchId)) {
      conditions.push(eq(diningTables.branchId, branchId));
    }
    const rows = await db
      .select()
      .from(diningTables)
      .where(and(...conditions))
      .orderBy(diningTables.zone, diningTables.tableNumber);
    res.json(rows);
  } catch (error) {
    console.error('Get tables failed:', error);
    res.status(500).json({ error: 'Failed to fetch tables.' });
  }
});

operationsRouter.post('/tables', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      branchId: z.number().int().positive(),
      tableNumber: z.string().trim().min(1, 'Table number is required').max(40),
      zone: z.string().trim().min(1, 'Location / room / area is required').max(50),
      capacity: z.number().int().min(1, 'Enter at least 1 seat').max(50),
      shape: z.string().trim().max(24).optional().default('rectangle'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid table details.' });
    }
    const normalizedShape = normalizeTableShapeSpec(parsed.data.shape);
    if (!normalizedShape) {
      return res.status(400).json({ error: 'Invalid table shape or seating sides.' });
    }

    const [branch] = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, parsed.data.branchId), eq(branches.tenantId, tenantId)));
    if (!branch) return res.status(400).json({ error: 'Selected branch not found.' });

    const cleanTableNumber = normalizeStrictTableNumber(parsed.data.tableNumber);
    if (!cleanTableNumber) {
      return res.status(400).json({ error: 'Table number must contain numbers only (1 to 9999).' });
    }

    const existingBranchTables = await db
      .select({ id: diningTables.id, tableNumber: diningTables.tableNumber })
      .from(diningTables)
      .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.branchId, parsed.data.branchId)));

    if (isDuplicateTableNumber(existingBranchTables, cleanTableNumber)) {
      return res.status(409).json({
        error: `Table number "${cleanTableNumber}" already exists in this branch. Please enter a different number.`,
      });
    }

    // Ensure the room/area exists in dining_zones
    const existingZones = await db
      .select()
      .from(diningZones)
      .where(and(eq(diningZones.tenantId, tenantId), eq(diningZones.branchId, parsed.data.branchId)));
    const matchedZone = existingZones.find(
      (z) => z.name.trim().toLowerCase() === parsed.data.zone.toLowerCase()
    );
    const finalZoneName = matchedZone ? matchedZone.name : parsed.data.zone;

    if (!matchedZone) {
      const zoneQrToken = await ensureUniqueZoneQrToken(tenantId, finalZoneName);
      await db.insert(diningZones).values({
        tenantId,
        branchId: parsed.data.branchId,
        name: finalZoneName,
        description: '',
        qrToken: zoneQrToken,
        sortOrder: existingZones.length,
      });
    }

    const tokenSlug = cleanTableNumber.slice(0, 8) || 'TBL';
    const qrToken = `QR-${tenantId}-${parsed.data.branchId}-T${tokenSlug}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const [created] = await db
      .insert(diningTables)
      .values({
        tenantId,
        branchId: parsed.data.branchId,
        tableNumber: cleanTableNumber,
        zone: finalZoneName,
        capacity: parsed.data.capacity,
        shape: normalizedShape,
        status: 'available',
        qrToken,
      })
      .returning();

    emitTenantEvent(tenantId, 'table:updated', created);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create table failed:', error);
    res.status(500).json({ error: 'Failed to create table.' });
  }
});

operationsRouter.patch('/tables/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const tableId = Number(req.params.id);
    if (!Number.isInteger(tableId) || tableId <= 0) {
      return res.status(400).json({ error: 'Invalid table ID.' });
    }

    const schema = z.object({
      tableNumber: z.string().trim().min(1, 'Table number is required').max(40).optional(),
      zone: z.string().trim().min(1, 'Location / room / area is required').max(50).optional(),
      capacity: z.number().int().min(1, 'Enter at least 1 seat').max(50).optional(),
      shape: z.string().trim().max(24).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid table details.' });
    }
    let normalizedShape: string | undefined;
    if (parsed.data.shape !== undefined) {
      const checked = normalizeTableShapeSpec(parsed.data.shape);
      if (!checked) {
        return res.status(400).json({ error: 'Invalid table shape or seating sides.' });
      }
      normalizedShape = checked;
    }

    const [existing] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Table not found.' });

    let nextNumber = existing.tableNumber;
    if (parsed.data.tableNumber !== undefined) {
      const normalized = normalizeStrictTableNumber(parsed.data.tableNumber);
      if (!normalized) {
        return res.status(400).json({ error: 'Table number must contain numbers only (1 to 9999).' });
      }
      nextNumber = normalized;

      const siblings = await db
        .select({ id: diningTables.id, tableNumber: diningTables.tableNumber })
        .from(diningTables)
        .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.branchId, existing.branchId)));
      if (isDuplicateTableNumber(siblings, nextNumber, tableId)) {
        return res.status(409).json({
          error: `Table number "${nextNumber}" already exists in this branch. Please enter a different number.`,
        });
      }
    }

    let nextZone = existing.zone;
    if (parsed.data.zone) {
      const existingZones = await db
        .select()
        .from(diningZones)
        .where(and(eq(diningZones.tenantId, tenantId), eq(diningZones.branchId, existing.branchId)));
      const matchedZone = existingZones.find(
        (z) => z.name.trim().toLowerCase() === parsed.data.zone!.toLowerCase()
      );
      nextZone = matchedZone ? matchedZone.name : parsed.data.zone;
      if (!matchedZone) {
        const zoneQrToken = await ensureUniqueZoneQrToken(tenantId, nextZone);
        await db.insert(diningZones).values({
          tenantId,
          branchId: existing.branchId,
          name: nextZone,
          description: '',
          qrToken: zoneQrToken,
          sortOrder: existingZones.length,
        });
      }
    }

    const [updated] = await db
      .update(diningTables)
      .set({
        tableNumber: nextNumber,
        zone: nextZone,
        capacity: parsed.data.capacity ?? existing.capacity,
        shape: normalizedShape ?? existing.shape,
      })
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)))
      .returning();

    emitTenantEvent(tenantId, 'table:updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Edit table failed:', error);
    res.status(500).json({ error: 'Failed to update table.' });
  }
});

operationsRouter.delete('/tables/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const tableId = Number(req.params.id);
    if (!Number.isInteger(tableId) || tableId <= 0) {
      return res.status(400).json({ error: 'Invalid table ID.' });
    }

    const [deleted] = await db
      .delete(diningTables)
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)))
      .returning({ id: diningTables.id });

    if (!deleted) return res.status(404).json({ error: 'Table not found.' });

    emitTenantEvent(tenantId, 'table:updated', { deletedTableId: tableId });
    res.json({ ok: true, id: tableId });
  } catch (error) {
    console.error('Delete table failed:', error);
    res.status(500).json({ error: 'Failed to delete table.' });
  }
});

operationsRouter.patch('/tables/:id/status', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const tableId = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['available', 'occupied', 'reserved', 'cleaning_required']),
      currentGuests: z.number().int().min(0).max(30).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid table status.' });

    const [existing] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Table not found.' });

    if (parsed.data.status === 'cleaning_required') {
      const result = await triggerTableCleaningAutomation(
        tenantId,
        existing.branchId,
        existing.id,
        `Manual cleaning requested by ${req.auth!.fullName}`
      );
      return res.json(result?.table || existing);
    }

    const [updated] = await db
      .update(diningTables)
      .set({
        status: parsed.data.status,
        currentGuests:
          parsed.data.currentGuests !== undefined
            ? parsed.data.currentGuests
            : parsed.data.status === 'available'
            ? 0
            : existing.currentGuests,
      })
      .where(eq(diningTables.id, tableId))
      .returning();

    emitTenantEvent(tenantId, 'table:updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Update table status failed:', error);
    res.status(500).json({ error: 'Failed to update table.' });
  }
});

// Generate real QR Code PNG data URL for a table
operationsRouter.get('/tables/:id/qr', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const tableId = Number(req.params.id);
    const [table] = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, tableId), eq(diningTables.tenantId, tenantId)));

    if (!table) return res.status(404).json({ error: 'Table not found.' });

    const origin =
      (typeof req.query.origin === 'string' && req.query.origin.startsWith('http')
        ? req.query.origin
        : process.env.APP_URL) || `${req.protocol}://${req.get('host')}`;
    const menuUrl = `${origin.replace(/\/$/, '')}/qr/${table.qrToken}`;

    const dataUrl = await QRCode.toDataURL(menuUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    });

    res.json({
      tableId: table.id,
      tableNumber: table.tableNumber,
      qrToken: table.qrToken,
      menuUrl,
      dataUrl,
    });
  } catch (error) {
    console.error('QR generation failed:', error);
    res.status(500).json({ error: 'Failed to generate QR code.' });
  }
});

// ---------- RESERVATIONS & WAITLIST (Double-Booking Prevention) ----------

operationsRouter.get('/reservations', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const conditions = [eq(reservations.tenantId, tenantId)];
    if (branchId && Number.isFinite(branchId)) {
      conditions.push(eq(reservations.branchId, branchId));
    }
    const rows = await db
      .select()
      .from(reservations)
      .where(and(...conditions))
      .orderBy(reservations.reservationDate, reservations.startTime);
    res.json(rows);
  } catch (error) {
    console.error('Get reservations failed:', error);
    res.status(500).json({ error: 'Failed to fetch reservations.' });
  }
});

operationsRouter.post('/reservations', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      branchId: z.number().int().positive(),
      tableId: z.number().int().positive().nullable().optional(),
      customerName: z.string().trim().min(1, 'Guest name is required').max(120),
      customerPhone: z.string().trim().min(6, 'Phone number is required').max(30),
      customerEmail: z.string().trim().max(120).optional(),
      guestCount: z.number().int().min(1).max(30),
      reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
      startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM time format'),
      durationMins: z.number().int().min(30).max(240).default(90),
      status: z.enum(['confirmed', 'waitlist']).default('confirmed'),
      specialRequests: z.string().trim().max(300).optional(),
      estimatedWaitMins: z.number().int().min(0).max(180).default(0),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reservation details.' });
    }

    if (parsed.data.tableId && parsed.data.status === 'confirmed') {
      const existing = await db
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.tenantId, tenantId),
            eq(reservations.branchId, parsed.data.branchId),
            eq(reservations.reservationDate, parsed.data.reservationDate)
          )
        );

      const conflict = hasReservationOverlap(existing, {
        tableId: parsed.data.tableId,
        reservationDate: parsed.data.reservationDate,
        startTime: parsed.data.startTime,
        durationMins: parsed.data.durationMins,
      });

      if (conflict) {
        return res.status(409).json({
          error:
            'Double-booking blocked: This table already has an overlapping reservation during that time slot. Select another table or add to waitlist.',
        });
      }
    }

    const [created] = await db
      .insert(reservations)
      .values({
        tenantId,
        branchId: parsed.data.branchId,
        tableId: parsed.data.tableId ?? null,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: parsed.data.customerEmail || '',
        guestCount: parsed.data.guestCount,
        reservationDate: parsed.data.reservationDate,
        startTime: parsed.data.startTime,
        durationMins: parsed.data.durationMins,
        status: parsed.data.status,
        specialRequests: parsed.data.specialRequests || '',
        estimatedWaitMins: parsed.data.estimatedWaitMins,
      })
      .returning();

    if (created.tableId && created.status === 'confirmed') {
      const [tbl] = await db
        .select()
        .from(diningTables)
        .where(eq(diningTables.id, created.tableId));
      if (tbl && tbl.status === 'available') {
        const [updatedTable] = await db
          .update(diningTables)
          .set({ status: 'reserved' })
          .where(eq(diningTables.id, tbl.id))
          .returning();
        emitTenantEvent(tenantId, 'table:updated', updatedTable);
      }
    }

    await createNotification({
      tenantId,
      branchId: created.branchId,
      targetRole: 'owner',
      title: created.status === 'waitlist' ? 'New Waitlist Guest' : 'New Table Reservation',
      message: `${created.customerName} (${created.guestCount} guests) for ${created.reservationDate} at ${created.startTime}`,
      type: 'reservation',
    });

    emitTenantEvent(tenantId, 'reservation:updated', created);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create reservation failed:', error);
    res.status(500).json({ error: 'Failed to create reservation.' });
  }
});

operationsRouter.patch('/reservations/:id/status', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['confirmed', 'seated', 'waitlist', 'completed', 'cancelled', 'no_show']),
      tableId: z.number().int().positive().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });

    const [existing] = await db
      .select()
      .from(reservations)
      .where(and(eq(reservations.id, id), eq(reservations.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Reservation not found.' });

    const nextTableId = parsed.data.tableId !== undefined ? parsed.data.tableId : existing.tableId;

    const [updated] = await db
      .update(reservations)
      .set({ status: parsed.data.status, tableId: nextTableId })
      .where(eq(reservations.id, id))
      .returning();

    if (nextTableId) {
      if (parsed.data.status === 'seated') {
        const [t] = await db
          .update(diningTables)
          .set({ status: 'occupied', currentGuests: existing.guestCount })
          .where(eq(diningTables.id, nextTableId))
          .returning();
        if (t) emitTenantEvent(tenantId, 'table:updated', t);
      } else if (parsed.data.status === 'cancelled' || parsed.data.status === 'no_show') {
        const [t] = await db
          .update(diningTables)
          .set({ status: 'available', currentGuests: 0 })
          .where(and(eq(diningTables.id, nextTableId), eq(diningTables.status, 'reserved')))
          .returning();
        if (t) emitTenantEvent(tenantId, 'table:updated', t);
      }
    }

    emitTenantEvent(tenantId, 'reservation:updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Update reservation failed:', error);
    res.status(500).json({ error: 'Failed to update reservation.' });
  }
});
