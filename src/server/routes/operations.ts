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
  staffTasks,
  qrScans,
} from '../../db/schema.ts';
import { and, asc, desc, eq, gte, inArray, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm';
import { enforcePlanFeature, enforcePlanLimit } from '../planLimits.ts';
import {
  AuthedRequest,
  requireAnyPermission,
  requirePermission,
  requireRoles,
} from '../../middleware/auth.ts';
import { userHasAnyPermission, userHasPermission } from '../../lib/team-roles.ts';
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
import { allocateCombinedPayment } from '../../lib/orders-helpers.ts';
import {
  attributeRecentDeviceScansToCustomer,
  checkCustomerRestriction,
  extractClientDeviceId,
  recordCustomerDeviceTouch,
  recordCustomerQrScan,
} from '../customerAccess.ts';
import {
  createNotification,
  creditCustomerLoyalty,
  deductRecipeInventoryForOrder,
  recordAuditLog,
  triggerTableCleaningAutomation,
} from '../automation.ts';
import { emitOrderRoomEvent, emitTenantEvent } from '../realtime.ts';
import { getPlatformSettings } from '../platformSettingsStore.ts';
import { synthesizeSoundboxVoice } from '../tts.ts';
import {
  mapGatewayMethodToPaymentMethod,
  resolveActiveOnlineGateway,
} from '../../lib/payment-gateways.ts';
import {
  AUTO_ACCEPT_MAX_DELAY_SECONDS,
  AUTO_ACCEPT_MIN_DELAY_SECONDS,
  formatAcceptDelayLong,
  normalizeAutoAcceptConfig,
} from '../../lib/auto-accept.ts';
import {
  cancelAutoAcceptTimer,
  handleNewOrderAutoAccept,
  syncAutoAcceptForTenant,
} from '../autoAcceptService.ts';
import { extractRequestAuditMeta } from '../auditLog.ts';
import {
  clearOrderRiskAsPrepaid,
  evaluateIncomingOrderRisk,
  loadRiskAssessmentsForOrders,
  markOrderAutoAccepted,
  markOrderVerified,
  recordOrderRiskAssessment,
} from '../orderRiskService.ts';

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
  const [itemsRows, paymentRows, historyRows, tableRows, riskMap] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, orderIds)))
      .orderBy(asc(orderItems.id)),
    db.select().from(payments).where(and(eq(payments.tenantId, tenantId), inArray(payments.orderId, orderIds))),
    db
      .select()
      .from(orderStatusHistory)
      .where(and(eq(orderStatusHistory.tenantId, tenantId), inArray(orderStatusHistory.orderId, orderIds)))
      .orderBy(desc(orderStatusHistory.createdAt)),
    db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
    loadRiskAssessmentsForOrders(tenantId, orderIds),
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
      riskAssessment: riskMap.get(ord.id) || null,
    };
  });
}

async function placeValidatedOrder(params: {
  tenantId: number;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  payload: z.infer<typeof createOrderSchema>;
  reqMeta?: {
    deviceId?: string;
    ipAddress?: string;
    sessionKey?: string;
  };
}) {
  const { tenantId, payload, actorName, actorEmail, actorRole, reqMeta } = params;

  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!tenant) throw new Error('Restaurant tenant not found.');

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthlyOrderCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.tenantId, tenantId), gte(orders.createdAt, monthStart)));
  const orderLimitCheck = await enforcePlanLimit({
    tenantId,
    limitKey: 'maxOrdersPerMonth',
    currentCount: monthlyOrderCountRows[0]?.count ?? 0,
    resourceLabel: 'orders per month',
  });
  if (!orderLimitCheck.ok) {
    throw new Error(orderLimitCheck.error);
  }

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

  // Validate customer & loyalty redemption BEFORE coupon check so per-user limits & wallet cashback work reliably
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
      maxOrderInr: foundCoupon.maxOrderInr ?? null,
      maxDiscountInr: foundCoupon.maxDiscountInr,
      isActive: foundCoupon.isActive,
      usageLimit: foundCoupon.usageLimit,
      usageCount: foundCoupon.usageCount,
      perUserLimit: foundCoupon.perUserLimit ?? 0,
      rewardMode:
        foundCoupon.rewardMode === 'wallet_cashback' ? 'wallet_cashback' : 'direct_discount',
      expiresAt: foundCoupon.expiresAt,
    });
    if (!check.valid) {
      throw new Error(check.reason || 'Coupon cannot be applied.');
    }

    if (foundCoupon.rewardMode === 'wallet_cashback' && !customerRecord) {
      throw new Error(
        `Coupon "${codeUpper}" credits cashback to the customer wallet. Please select or enter a customer phone number first.`
      );
    }

    const perUserCap = Number(foundCoupon.perUserLimit || 0);
    if (perUserCap > 0) {
      const normalizedPhone = (customerRecord?.phone || payload.customerPhone || '').trim();
      const matchCond = customerRecord
        ? normalizedPhone
          ? or(eq(orders.customerId, customerRecord.id), eq(orders.customerPhone, normalizedPhone))
          : eq(orders.customerId, customerRecord.id)
        : normalizedPhone.length >= 6
        ? eq(orders.customerPhone, normalizedPhone)
        : null;

      if (matchCond) {
        const [usageRow] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(orders)
          .where(
            and(
              eq(orders.tenantId, tenantId),
              eq(orders.couponCode, codeUpper),
              ne(orders.status, 'cancelled'),
              matchCond
            )
          );
        const priorUses = Number(usageRow?.count || 0);
        if (priorUses >= perUserCap) {
          throw new Error(
            perUserCap === 1
              ? `Coupon "${codeUpper}" can only be used once per user.`
              : `Usage limit reached (${perUserCap}× per user) for coupon "${codeUpper}".`
          );
        }
      }
    }

    appliedCoupon = foundCoupon;
  }

  // Loyalty points are disabled platform-wide
  const loyaltyPointsUsed = 0;

  const totals = calculateOrderTotals({
    items: preparedLines.map((l) => ({
      unitPriceInr: l.basePriceInr,
      variantDeltaInr: l.variantDeltaInr,
      addonsTotalInr: l.addonsTotalInr,
      quantity: l.quantity,
    })),
    orderType: payload.orderType,
    taxRatePercent: tenant.taxRatePercent,
    taxInclusive: Boolean((tenant.socialLinksJson as Record<string, unknown> | undefined)?.taxInclusive),
    serviceChargePercent: tenant.serviceChargePercent,
    deliveryChargeInr: tenant.deliveryChargeInr,
    coupon: appliedCoupon
      ? {
          discountType: appliedCoupon.discountType as 'percentage' | 'fixed',
          discountValue: appliedCoupon.discountValue,
          minOrderInr: appliedCoupon.minOrderInr,
          maxOrderInr: appliedCoupon.maxOrderInr ?? null,
          maxDiscountInr: appliedCoupon.maxDiscountInr,
          isActive: appliedCoupon.isActive,
          usageLimit: appliedCoupon.usageLimit,
          usageCount: appliedCoupon.usageCount,
          perUserLimit: appliedCoupon.perUserLimit ?? 0,
          rewardMode:
            appliedCoupon.rewardMode === 'wallet_cashback' ? 'wallet_cashback' : 'direct_discount',
          expiresAt: appliedCoupon.expiresAt,
        }
      : null,
    loyaltyPointsToRedeem: loyaltyPointsUsed,
    loyaltyRedeemValueInr: tenant.loyaltyRedeemValueInr,
    manualDiscountInr: payload.manualDiscountInr || 0,
  });

  let paymentStatus: 'unpaid' | 'partial' | 'paid' = 'unpaid';
  if (payload.payment) {
    paymentStatus = payload.payment.amountInr >= totals.totalInr - 0.5 ? 'paid' : 'partial';
  }
  const isPrepaidOnline =
    paymentStatus === 'paid' && Boolean(payload.payment && payload.payment.method !== 'cash');
  const autoAcceptCfg = normalizeAutoAcceptConfig(tenant.socialLinksJson?.autoAcceptOrders);
  const sendPaidDirectToKitchen =
    isPrepaidOnline && Boolean(autoAcceptCfg.autoSendPaidToKitchen) && !payload.holdOrder;

  const riskResult = payload.holdOrder
    ? null
    : await evaluateIncomingOrderRisk({
        tenantId,
        orderType: payload.orderType,
        actorRole,
        totalInr: totals.totalInr,
        isPrepaidOnline,
        tableId: table?.id ?? null,
        customTableLabel: payload.customTableLabel || '',
        customZoneName: payload.customZoneName || '',
        deviceId: reqMeta?.deviceId || '',
        ipAddress: reqMeta?.ipAddress || '',
        sessionKey: reqMeta?.sessionKey || actorEmail || '',
      });

  const isFlaggedForVerification = riskResult?.verdict === 'flagged';
  const orderNumber = `ORD-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}${Math.floor(10 + Math.random() * 89)}`;
  const initialStatus = payload.holdOrder || isFlaggedForVerification
    ? 'held'
    : sendPaidDirectToKitchen
    ? 'accepted'
    : 'new';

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

  if (riskResult) {
    await recordOrderRiskAssessment({
      tenantId,
      orderId: createdOrder.id,
      risk: riskResult,
    });
    if (sendPaidDirectToKitchen) {
      await markOrderAutoAccepted(tenantId, createdOrder.id);
    }
  }

  await db.insert(orderStatusHistory).values({
    tenantId,
    orderId: createdOrder.id,
    fromStatus: '',
    toStatus: initialStatus,
    changedByName: isFlaggedForVerification
      ? 'Auto Filter'
      : sendPaidDirectToKitchen
      ? 'Online Payment'
      : actorName,
    note: isFlaggedForVerification
      ? `Held for verification: ${riskResult!.reasons.map((r) => r.label).join(', ')}`
      : sendPaidDirectToKitchen
      ? 'Sent directly to Kitchen — paid online in full'
      : payload.orderType === 'qr_table'
        ? `Placed via Table ${table?.tableNumber || ''} QR Menu`
        : `Order created (${payload.orderType.replace(/_/g, ' ')})`,
  });

  // Update coupon usage count atomically and credit wallet cashback when applicable
  if (appliedCoupon) {
    await db
      .update(coupons)
      .set({ usageCount: sql`${coupons.usageCount} + 1` })
      .where(eq(coupons.id, appliedCoupon.id));

    const cashbackAmount = roundInr(totals.couponCashbackInr || 0);
    if (appliedCoupon.rewardMode === 'wallet_cashback' && cashbackAmount > 0 && customerRecord) {
      const [freshCustomer] = await db
        .select({ walletBalanceInr: customers.walletBalanceInr })
        .from(customers)
        .where(and(eq(customers.id, customerRecord.id), eq(customers.tenantId, tenantId)));
      const nextWalletBalance = roundInr(
        Math.max(0, Number(freshCustomer?.walletBalanceInr || 0) + cashbackAmount)
      );
      await db
        .update(customers)
        .set({ walletBalanceInr: nextWalletBalance })
        .where(and(eq(customers.id, customerRecord.id), eq(customers.tenantId, tenantId)));
      await db.insert(customerWalletTransactions).values({
        tenantId,
        customerId: customerRecord.id,
        orderId: createdOrder.id,
        type: 'cashback',
        amountInr: cashbackAmount,
        balanceAfterInr: nextWalletBalance,
        description: `Cashback from coupon ${appliedCoupon.code} on ${orderNumber}`,
        performedByName: actorName,
      });
    }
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

  if (sendPaidDirectToKitchen) {
    await deductRecipeInventoryForOrder(tenantId, branch.id, createdOrder.id, 'Online Payment');
  }

  const [hydrated] = await hydrateOrders([createdOrder], tenantId);

  if (isFlaggedForVerification && riskResult) {
    const reasonSummary = riskResult.reasons.map((r) => r.label).join(', ');
    await Promise.all([
      createNotification({
        tenantId,
        branchId: branch.id,
        targetRole: 'manager',
        title: `Verification Needed: ${orderNumber} (Risk ${riskResult.riskScore})`,
        message: `${reasonSummary} — held from Kitchen until verified.`,
        type: 'order',
      }),
      createNotification({
        tenantId,
        branchId: branch.id,
        targetRole: 'waiter',
        title: `Check Table: ${orderNumber} (${reasonSummary})`,
        message: `${table ? `Table ${table.tableNumber} · ` : ''}${preparedLines.length} item(s) · ₹${totals.totalInr} — please verify guest before cooking.`,
        type: 'order',
      }),
    ]);
  } else if (sendPaidDirectToKitchen) {
    await Promise.all([
      createNotification({
        tenantId,
        branchId: branch.id,
        targetRole: 'kitchen',
        title: `Paid Order ${orderNumber} — Direct to Kitchen`,
        message: `${table ? `Table ${table.tableNumber} · ` : ''}${preparedLines.length} item(s) · ₹${totals.totalInr} (paid online) — ready to prepare.`,
        type: 'kitchen',
      }),
      createNotification({
        tenantId,
        branchId: branch.id,
        targetRole: 'manager',
        title: `Order ${orderNumber} Sent to Kitchen (Paid Online)`,
        message: `${table ? `Table ${table.tableNumber} · ` : ''}₹${totals.totalInr} paid online — bypassed pending approval.`,
        type: 'order',
      }),
    ]);
  } else if (!payload.holdOrder) {
    await createNotification({
      tenantId,
      branchId: branch.id,
      targetRole: 'manager',
      title: `New ${payload.orderType === 'qr_table' ? 'QR Table' : payload.orderType.replace(/_/g, ' ')} Order ${orderNumber}`,
      message: `${table ? `Table ${table.tableNumber} · ` : ''}${preparedLines.length} item(s) · ₹${totals.totalInr} — awaiting acceptance in Live Orders`,
      type: 'order',
    });
  }

  await recordAuditLog({
    tenantId,
    actorEmail,
    actorRole,
    action: isFlaggedForVerification
      ? 'ORDER_FLAGGED_VERIFICATION'
      : sendPaidDirectToKitchen
      ? 'ORDER_SENT_TO_KITCHEN_PAID'
      : 'ORDER_CREATED',
    entityType: 'order',
    entityId: createdOrder.id,
    details: isFlaggedForVerification && riskResult
      ? `${orderNumber} held for verification (${riskResult.reasons.map((r) => r.label).join(', ')}, score ${riskResult.riskScore})`
      : sendPaidDirectToKitchen
      ? `${orderNumber} sent directly to Kitchen (fully paid online, ₹${totals.totalInr})`
      : `${orderNumber} (${payload.orderType}) total ₹${totals.totalInr}`,
  });

  emitTenantEvent(tenantId, 'order:created', hydrated);
  if (!payload.holdOrder && !isFlaggedForVerification && !sendPaidDirectToKitchen) {
    void handleNewOrderAutoAccept({
      tenantId,
      orderId: createdOrder.id,
      createdAt: createdOrder.createdAt,
    });
  }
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
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        code: 'MAINTENANCE',
        error: platform.maintenanceMessage || 'Scheduled maintenance in progress. Please check back shortly.',
      });
    }
    if (!platform.featureFlagsJson.qrOrdering) {
      return res.status(503).json({
        code: 'MODULE_DISABLED',
        error: 'QR Table Ordering is temporarily disabled by the administrator.',
      });
    }

    const target = await resolveQrTarget(req.params.token);

    if (!target) {
      return res.status(404).json({ error: 'Invalid or expired QR code.' });
    }

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, target.tenantId));
    const [branch] = await db.select().from(branches).where(eq(branches.id, target.branchId));
    if (!tenant || !branch) {
      return res.status(404).json({ error: 'Restaurant location not found.' });
    }

    // Track real QR menu scan non-blockingly (skip explicit background refreshes)
    if (req.query.refresh !== '1') {
      const scanZoneName =
        target.kind === 'zone'
          ? target.zone?.name || ''
          : target.table?.zone || 'Main Hall';
      void db
        .insert(qrScans)
        .values({
          tenantId: tenant.id,
          branchId: branch.id,
          tableId: target.table?.id ?? null,
          zoneName: scanZoneName,
          scanKind: target.kind === 'zone' ? 'zone' : 'table',
          deviceId: extractClientDeviceId(req),
        })
        .catch(() => {});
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

    // Record every real QR scan asynchronously (non-blocking) with device, table, area & IP
    void recordCustomerQrScan({
      tenantId: tenant.id,
      branchId: branch.id,
      qrToken: req.params.token,
      qrMode: target.kind === 'zone' ? 'zone' : 'table',
      tableId: target.table?.id || null,
      tableLabel: target.table?.tableNumber || '',
      zoneName: target.zone?.name || target.table?.zone || '',
      req,
    });

    res.setHeader('Cache-Control', 'no-store');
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
        taxInclusive: Boolean((tenant.socialLinksJson as Record<string, unknown> | undefined)?.taxInclusive),
        serviceChargePercent: tenant.serviceChargePercent,
        serviceChargeLabel:
          String((tenant.socialLinksJson as Record<string, unknown> | undefined)?.serviceChargeLabel || '').trim() ||
          'Service Charge',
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
      onlineOrderingEnabled:
        platform.featureFlagsJson.onlineOrdering !== false && Boolean(tenant.onlineOrderingEnabled),
      onlinePayment: resolveActiveOnlineGateway(tenant.socialLinksJson),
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
    void attributeRecentDeviceScansToCustomer(target.tenantId, customerRecord.id, req);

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
    void attributeRecentDeviceScansToCustomer(target.tenantId, customerRecord.id, req);
    const restriction = await checkCustomerRestriction({
      tenantId: target.tenantId,
      customerId: customerRecord.id,
      userUid: googleUser.uid,
      email: googleUser.email,
      deviceId: extractClientDeviceId(req),
    });
    if (restriction.blocked) {
      return res.status(403).json({
        code: restriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
        error: restriction.message,
      });
    }
    void recordCustomerDeviceTouch(target.tenantId, customerRecord.id, req);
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
    void attributeRecentDeviceScansToCustomer(target.tenantId, customerRecord.id, req);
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
    void attributeRecentDeviceScansToCustomer(target.tenantId, customerRecord.id, req);
    const restriction = await checkCustomerRestriction({
      tenantId: target.tenantId,
      customerId: customerRecord.id,
      userUid: googleUser.uid,
      email: googleUser.email,
      deviceId: extractClientDeviceId(req),
    });
    if (restriction.blocked) {
      return res.status(403).json({
        code: restriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
        error: restriction.message,
      });
    }
    void recordCustomerDeviceTouch(target.tenantId, customerRecord.id, req);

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
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        code: 'MAINTENANCE',
        error: platform.maintenanceMessage || 'Scheduled maintenance in progress. Please check back shortly.',
      });
    }
    if (!platform.featureFlagsJson.qrOrdering) {
      return res.status(503).json({
        code: 'MODULE_DISABLED',
        error: 'QR Table Ordering is temporarily disabled by the administrator.',
      });
    }
    if (!platform.featureFlagsJson.onlineOrdering) {
      return res.status(503).json({
        code: 'MODULE_DISABLED',
        error: 'Online Ordering is temporarily disabled by the administrator.',
      });
    }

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

    const orderRestriction = await checkCustomerRestriction({
      tenantId: target.tenantId,
      userUid: googleUser.uid,
      email: googleUser.email,
      deviceId: extractClientDeviceId(req),
    });
    if (orderRestriction.blocked) {
      return res.status(403).json({
        code: orderRestriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
        error: orderRestriction.message,
      });
    }
    const existingOrderCustomer = await findOrCreateQrCustomer(target.tenantId, googleUser);
    void recordCustomerDeviceTouch(target.tenantId, existingOrderCustomer.id, req);

    const bodySchema = z.object({
      orderType: z.enum(['qr_table', 'takeaway', 'delivery']).default('qr_table'),
      tableNumber: z.string().trim().max(24).optional(),
      deliveryAddress: z.string().trim().max(300).optional(),
      couponCode: z.string().trim().max(40).optional(),
      notes: z.string().trim().max(400).optional(),
      useWalletBalance: z.boolean().optional().default(false),
      walletAmountInr: z.number().min(0).max(100000).optional(),
      paymentMode: z.enum(['pay_later', 'online']).optional().default('pay_later'),
      onlinePayment: z
        .object({
          provider: z.enum(['none', 'razorpay', 'pay0']).optional(),
          method: z.string().trim().max(40).optional(),
          referenceId: z.string().trim().max(80).optional(),
        })
        .optional(),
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
    void attributeRecentDeviceScansToCustomer(target.tenantId, customerRecord.id, req);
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

    const qrAuditMeta = extractRequestAuditMeta(req);
    let hydrated = await placeValidatedOrder({
      tenantId: target.tenantId,
      actorName: customerRecord.fullName,
      actorEmail: googleUser.email,
      actorRole: 'customer',
      reqMeta: {
        deviceId: extractClientDeviceId(req),
        ipAddress: qrAuditMeta.ipAddress || '',
        sessionKey: googleUser.uid || googleUser.email,
      },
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
          const [tenantSettingsRow] = await db
            .select({ socialLinksJson: tenants.socialLinksJson })
            .from(tenants)
            .where(eq(tenants.id, target.tenantId))
            .limit(1);
          const tenantOrderRules = normalizeAutoAcceptConfig(
            tenantSettingsRow?.socialLinksJson?.autoAcceptOrders
          );
          const sendPaidDirectToKitchen =
            nextPaymentStatus === 'paid' &&
            Boolean(tenantOrderRules.autoSendPaidToKitchen) &&
            (hydrated.status === 'new' || hydrated.status === 'held');
          const releaseFromHold =
            !sendPaidDirectToKitchen &&
            nextPaymentStatus === 'paid' &&
            hydrated.status === 'held' &&
            hydrated.riskAssessment?.verdict === 'flagged';
          const previousStatus = hydrated.status;

          const [updatedOrderRow] = await db
            .update(orders)
            .set({
              paymentStatus: nextPaymentStatus,
              ...(sendPaidDirectToKitchen
                ? { status: 'accepted' }
                : releaseFromHold
                ? { status: 'new' }
                : {}),
              updatedAt: new Date(),
            })
            .where(and(eq(orders.id, hydrated.id), eq(orders.tenantId, target.tenantId)))
            .returning();

          if (sendPaidDirectToKitchen && updatedOrderRow) {
            await clearOrderRiskAsPrepaid(target.tenantId, hydrated.id);
            await markOrderAutoAccepted(target.tenantId, hydrated.id);
            await db.insert(orderStatusHistory).values({
              tenantId: target.tenantId,
              orderId: hydrated.id,
              fromStatus: previousStatus,
              toStatus: 'accepted',
              changedByName: 'Online Payment',
              note: 'Sent directly to Kitchen — fully paid online via Customer Wallet',
            });
            await deductRecipeInventoryForOrder(
              target.tenantId,
              target.branchId,
              hydrated.id,
              'Online Payment'
            );
            await createNotification({
              tenantId: target.tenantId,
              branchId: target.branchId,
              targetRole: 'kitchen',
              title: `Paid Order ${hydrated.orderNumber} — Direct to Kitchen`,
              message: `${customerRecord.fullName} — fully paid via wallet (₹${debitAmount}), ready to prepare.`,
              type: 'kitchen',
            });
          } else if (releaseFromHold && updatedOrderRow) {
            await clearOrderRiskAsPrepaid(target.tenantId, hydrated.id);
            await db.insert(orderStatusHistory).values({
              tenantId: target.tenantId,
              orderId: hydrated.id,
              fromStatus: 'held',
              toStatus: 'new',
              changedByName: 'Online Payment',
              note: 'Released automatically — fully paid online via Customer Wallet',
            });
          }

          if (updatedOrderRow) {
            const [refreshed] = await hydrateOrders([updatedOrderRow], target.tenantId);
            if (refreshed) {
              hydrated = refreshed;
              emitTenantEvent(target.tenantId, 'order:updated', refreshed);
              emitOrderRoomEvent(refreshed.orderNumber, 'order:updated', refreshed);
            }
          }

          if (releaseFromHold && updatedOrderRow) {
            void handleNewOrderAutoAccept({
              tenantId: target.tenantId,
              orderId: updatedOrderRow.id,
              createdAt: updatedOrderRow.createdAt,
            });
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

    // Record online gateway payment using server-computed remaining balance (never trusts client amounts)
    let onlinePaidInr = 0;
    let onlinePaymentRef = '';
    const remainingAfterWalletInr = roundInr(Math.max(0, hydrated.totalInr - walletDeductedInr));

    if (parsed.data.paymentMode === 'online' && remainingAfterWalletInr > 0) {
      const [tenantSettingsForPay] = await db
        .select({ socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, target.tenantId))
        .limit(1);
      const activeGatewayMeta = resolveActiveOnlineGateway(tenantSettingsForPay?.socialLinksJson);
      const sanitizedRef = (parsed.data.onlinePayment?.referenceId || '')
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 64);
      const refNo = sanitizedRef || `ONL-${hydrated.orderNumber.slice(-7)}`;
      const ledgerMethod = mapGatewayMethodToPaymentMethod(parsed.data.onlinePayment?.method);
      const displayMethod = (parsed.data.onlinePayment?.method || '').trim() || ledgerMethod.toUpperCase();
      const recordedLabel = `Online (${activeGatewayMeta.label} · ${displayMethod})`;

      await db.insert(payments).values({
        tenantId: target.tenantId,
        branchId: target.branchId,
        orderId: hydrated.id,
        method: ledgerMethod,
        amountInr: remainingAfterWalletInr,
        referenceNo: refNo,
        status: 'completed',
        recordedByName: `${recordedLabel} [Preview]`,
      });

      onlinePaidInr = remainingAfterWalletInr;
      onlinePaymentRef = refNo;

      const tenantOrderRules = normalizeAutoAcceptConfig(
        tenantSettingsForPay?.socialLinksJson?.autoAcceptOrders
      );
      const sendPaidDirectToKitchen =
        Boolean(tenantOrderRules.autoSendPaidToKitchen) &&
        (hydrated.status === 'new' || hydrated.status === 'held');
      const releaseFromHold =
        !sendPaidDirectToKitchen &&
        hydrated.status === 'held' &&
        hydrated.riskAssessment?.verdict === 'flagged';
      const previousStatus = hydrated.status;

      const [updatedPaidOrder] = await db
        .update(orders)
        .set({
          paymentStatus: 'paid',
          ...(sendPaidDirectToKitchen
            ? { status: 'accepted' }
            : releaseFromHold
            ? { status: 'new' }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(orders.id, hydrated.id), eq(orders.tenantId, target.tenantId)))
        .returning();

      if (sendPaidDirectToKitchen && updatedPaidOrder) {
        await clearOrderRiskAsPrepaid(target.tenantId, hydrated.id);
        await markOrderAutoAccepted(target.tenantId, hydrated.id);
        await db.insert(orderStatusHistory).values({
          tenantId: target.tenantId,
          orderId: hydrated.id,
          fromStatus: previousStatus,
          toStatus: 'accepted',
          changedByName: 'Online Payment',
          note: `Sent directly to Kitchen — paid online via ${activeGatewayMeta.label} (${displayMethod}, Ref: ${refNo})`,
        });
        await deductRecipeInventoryForOrder(
          target.tenantId,
          target.branchId,
          hydrated.id,
          'Online Payment'
        );
        await createNotification({
          tenantId: target.tenantId,
          branchId: target.branchId,
          targetRole: 'kitchen',
          title: `Paid Order ${hydrated.orderNumber} — Direct to Kitchen`,
          message: `${customerRecord.fullName} — paid ₹${remainingAfterWalletInr} online (${activeGatewayMeta.label}), ready to prepare.`,
          type: 'kitchen',
        });
      } else if (releaseFromHold && updatedPaidOrder) {
        await clearOrderRiskAsPrepaid(target.tenantId, hydrated.id);
        await db.insert(orderStatusHistory).values({
          tenantId: target.tenantId,
          orderId: hydrated.id,
          fromStatus: 'held',
          toStatus: 'new',
          changedByName: 'Online Payment',
          note: `Released automatically — paid online via ${activeGatewayMeta.label} (${displayMethod}, Ref: ${refNo})`,
        });
      } else {
        await db.insert(orderStatusHistory).values({
          tenantId: target.tenantId,
          orderId: hydrated.id,
          fromStatus: previousStatus,
          toStatus: previousStatus,
          changedByName: 'Online Payment',
          note: `Paid ₹${remainingAfterWalletInr} online via ${activeGatewayMeta.label} (${displayMethod}, Ref: ${refNo}) [Preview]`,
        });
      }

      if (updatedPaidOrder) {
        const [refreshedPaid] = await hydrateOrders([updatedPaidOrder], target.tenantId);
        if (refreshedPaid) {
          hydrated = refreshedPaid;
          emitTenantEvent(target.tenantId, 'order:updated', refreshedPaid);
          emitOrderRoomEvent(refreshedPaid.orderNumber, 'order:updated', refreshedPaid);
        }
      }

      if (releaseFromHold && updatedPaidOrder) {
        void handleNewOrderAutoAccept({
          tenantId: target.tenantId,
          orderId: updatedPaidOrder.id,
          createdAt: updatedPaidOrder.createdAt,
        });
      }

      await creditCustomerLoyalty(
        target.tenantId,
        customerRecord.id,
        hydrated.id,
        hydrated.orderNumber,
        hydrated.totalInr
      );

      await recordAuditLog({
        tenantId: target.tenantId,
        actorEmail: googleUser.email,
        actorRole: 'customer',
        action: 'CUSTOMER_ONLINE_ORDER_PAYMENT',
        entityType: 'order',
        entityId: hydrated.id,
        details: `Recorded ₹${remainingAfterWalletInr} online payment (${activeGatewayMeta.label} · ${displayMethod}, Ref: ${refNo}) [Preview] for order ${hydrated.orderNumber}`,
      });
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
      onlinePaidInr,
      onlinePaymentRef,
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

// Guest Request Table Cleaning directly from QR Menu (notifies Waiter Service immediately)
operationsRouter.post('/qr/:token/clean-table', async (req, res) => {
  try {
    const target = await resolveQrTarget(req.params.token);
    if (!target) {
      return res.status(404).json({ error: 'Invalid or expired QR code.' });
    }

    const bodySchema = z.object({
      tableNumber: z.string().trim().max(24).optional(),
      note: z.string().trim().max(200).optional(),
    });
    const parsed = bodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid table cleaning request.' });
    }

    let resolvedTable: typeof diningTables.$inferSelect | null = null;
    let tableLabel = '';
    let zoneLabel = '';

    if (target.kind === 'table') {
      resolvedTable = target.table;
      const rawNum = target.table.tableNumber.trim();
      tableLabel = /^table\b/i.test(rawNum) ? rawNum : `Table ${rawNum}`;
      zoneLabel = target.table.zone || '';
    } else {
      const tableCheck = normalizeAreaTableNumberInput(parsed.data.tableNumber || '');
      if (!tableCheck.valid) {
        return res.status(400).json({
          error:
            tableCheck.error ||
            'Please enter your table number so our waiter knows which table to clean.',
        });
      }
      const matched = matchZoneTableByInput(tableCheck.tableNumber, target.zoneTables);
      if (matched) {
        resolvedTable = matched;
        const rawNum = matched.tableNumber.trim();
        tableLabel = /^table\b/i.test(rawNum) ? rawNum : `Table ${rawNum}`;
      } else {
        tableLabel = /^table\b/i.test(tableCheck.tableNumber)
          ? tableCheck.tableNumber
          : `Table ${tableCheck.tableNumber}`;
      }
      zoneLabel = target.zone.name || '';
    }

    const taskTitle = `Guest Cleaning Request · ${tableLabel}${zoneLabel ? ` (${zoneLabel})` : ''}`;
    const customNote = (parsed.data.note || '').trim();

    if (resolvedTable) {
      const existingOpen = await db
        .select()
        .from(staffTasks)
        .where(
          and(
            eq(staffTasks.tenantId, target.tenantId),
            eq(staffTasks.tableId, resolvedTable.id),
            eq(staffTasks.category, 'table_cleaning'),
            inArray(staffTasks.status, ['pending', 'in_progress'])
          )
        )
        .limit(1);

      if (existingOpen.length > 0) {
        return res.json({
          ok: true,
          alreadyRequested: true,
          tableLabel,
          task: existingOpen[0],
        });
      }

      if (resolvedTable.status === 'available') {
        const [updatedTable] = await db
          .update(diningTables)
          .set({ status: 'cleaning_required', currentGuests: 0 })
          .where(eq(diningTables.id, resolvedTable.id))
          .returning();
        if (updatedTable) {
          emitTenantEvent(target.tenantId, 'table:updated', updatedTable);
        }
      }
    } else {
      const existingOpenCustom = await db
        .select()
        .from(staffTasks)
        .where(
          and(
            eq(staffTasks.tenantId, target.tenantId),
            eq(staffTasks.branchId, target.branchId),
            eq(staffTasks.category, 'table_cleaning'),
            eq(staffTasks.title, taskTitle),
            inArray(staffTasks.status, ['pending', 'in_progress'])
          )
        )
        .limit(1);

      if (existingOpenCustom.length > 0) {
        return res.json({
          ok: true,
          alreadyRequested: true,
          tableLabel,
          task: existingOpenCustom[0],
        });
      }
    }

    const [createdTask] = await db
      .insert(staffTasks)
      .values({
        tenantId: target.tenantId,
        branchId: target.branchId,
        title: taskTitle,
        category: 'table_cleaning',
        tableId: resolvedTable?.id ?? null,
        assignedToUserId: null,
        assignedToName: 'Floor Waiter',
        priority: 'urgent',
        status: 'pending',
        checklistJson: [
          {
            label: customNote
              ? `Guest request: ${customNote}`
              : `Attend ${tableLabel} & clear used plates / spills`,
            done: false,
          },
          { label: 'Wipe & sanitize tabletop with food-safe cleaner', done: false },
          { label: 'Reset fresh napkins, cutlery & water glasses', done: false },
        ],
        dueAt: new Date(Date.now() + 8 * 60000),
      })
      .returning();

    await createNotification({
      tenantId: target.tenantId,
      branchId: target.branchId,
      targetRole: 'waiter',
      title: `Cleaning Request: ${tableLabel}`,
      message: customNote
        ? `Guest at ${tableLabel}${zoneLabel ? ` (${zoneLabel})` : ''} requested cleaning: ${customNote}`
        : `Guest at ${tableLabel}${zoneLabel ? ` (${zoneLabel})` : ''} tapped Clean Table from QR menu.`,
      type: 'cleaning',
    });

    emitTenantEvent(target.tenantId, 'task:created', createdTask);

    return res.status(201).json({
      ok: true,
      alreadyRequested: false,
      tableLabel,
      task: createdTask,
    });
  } catch (error) {
    console.error('QR clean table request failed:', error);
    return res.status(500).json({ error: 'Could not send cleaning request.' });
  }
});

// ---------- AUTHENTICATED RESTAURANT ORDERS, POS & KDS ----------

operationsRouter.get('/orders', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const includeActiveBeforeStart =
      req.query.includeActiveBeforeStart === '1' ||
      req.query.includeActiveBeforeStart === 'true';
    const rawLimit = req.query.limit ? Number(req.query.limit) : null;

    const baseConditions = [eq(orders.tenantId, tenantId)];
    if (branchId && Number.isFinite(branchId)) {
      baseConditions.push(eq(orders.branchId, branchId));
    }
    if (status && status !== 'all') {
      baseConditions.push(eq(orders.status, status));
    }

    const conditions = [...baseConditions];
    let startBuffer: Date | null = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      const start = new Date(`${startDate}T00:00:00.000Z`);
      if (!Number.isNaN(start.getTime())) {
        // Subtract 14h buffer to safely cover client local timezone offsets (client refines exact bounds)
        startBuffer = new Date(start.getTime() - 14 * 3600 * 1000);
        conditions.push(gte(orders.createdAt, startBuffer));
      }
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      const end = new Date(`${endDate}T23:59:59.999Z`);
      if (!Number.isNaN(end.getTime())) {
        conditions.push(lte(orders.createdAt, new Date(end.getTime() + 14 * 3600 * 1000)));
      }
    }

    const limit =
      rawLimit && Number.isFinite(rawLimit)
        ? Math.min(500, Math.max(1, Math.floor(rawLimit)))
        : startDate || endDate
        ? 400
        : 150;

    const orderRows = await db
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt))
      .limit(limit);

    let mergedRows = orderRows;
    const statusAllowsActive = !status || status === 'all' || (status !== 'completed' && status !== 'cancelled');
    if (includeActiveBeforeStart && startBuffer && statusAllowsActive) {
      const carryOverRows = await db
        .select()
        .from(orders)
        .where(
          and(
            ...baseConditions,
            lt(orders.createdAt, startBuffer),
            notInArray(orders.status, ['completed', 'cancelled'])
          )
        )
        .orderBy(desc(orders.createdAt))
        .limit(200);

      if (carryOverRows.length > 0) {
        const byId = new Map<number, (typeof orderRows)[number]>();
        for (const row of orderRows) byId.set(row.id, row);
        for (const row of carryOverRows) byId.set(row.id, row);
        mergedRows = Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      }
    }

    const hydrated = await hydrateOrders(mergedRows, tenantId);
    res.json(hydrated);
  } catch (error) {
    console.error('List orders failed:', error);
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

operationsRouter.post(
  '/orders',
  requireAnyPermission(['orders:place', 'orders:accept']),
  async (req: AuthedRequest, res) => {
  try {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order request.' });
    }
    const staffAuditMeta = extractRequestAuditMeta(req);
    const hydrated = await placeValidatedOrder({
      tenantId: req.auth!.tenantId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      reqMeta: {
        deviceId: extractClientDeviceId(req),
        ipAddress: staffAuditMeta.ipAddress || '',
        sessionKey: String(req.auth!.userId),
      },
      payload: parsed.data,
    });
    res.status(201).json(hydrated);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Could not create order.';
    res.status(400).json({ error: msg });
  }
});

// Configure Auto-Accept Orders & Accept Delay for the restaurant workspace
operationsRouter.patch(
  '/orders/auto-accept',
  requirePermission('orders:accept'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const autoFilterSchema = z
        .object({
          enabled: z.boolean().optional(),
          rateLimitEnabled: z.boolean().optional(),
          cooldownSeconds: z.number().int().min(30).max(900).optional(),
          maxOrdersPerCooldown: z.number().int().min(1).max(10).optional(),
          valueThresholdEnabled: z.boolean().optional(),
          maxOrderValueInr: z.number().int().min(100).max(100_000).optional(),
        })
        .optional();
      const schema = z.object({
        enabled: z.boolean(),
        delaySeconds: z
          .number()
          .int()
          .min(AUTO_ACCEPT_MIN_DELAY_SECONDS)
          .max(AUTO_ACCEPT_MAX_DELAY_SECONDS),
        autoSendPaidToKitchen: z.boolean().optional(),
        autoFilter: autoFilterSchema,
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            parsed.error.issues[0]?.message ||
            `Accept delay must be between ${AUTO_ACCEPT_MIN_DELAY_SECONDS} and ${AUTO_ACCEPT_MAX_DELAY_SECONDS} seconds.`,
        });
      }

      const [existingTenant] = await db
        .select({ socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant not found.' });
      }

      const prevAutoAccept = existingTenant.socialLinksJson?.autoAcceptOrders;
      const mergedAutoFilter = {
        ...(prevAutoAccept?.autoFilter || {}),
        ...(parsed.data.autoFilter || {}),
      };

      const nextConfig = normalizeAutoAcceptConfig({
        enabled: parsed.data.enabled,
        delaySeconds: parsed.data.delaySeconds,
        autoSendPaidToKitchen:
          parsed.data.autoSendPaidToKitchen !== undefined
            ? parsed.data.autoSendPaidToKitchen
            : prevAutoAccept?.autoSendPaidToKitchen,
        autoFilter: mergedAutoFilter,
        updatedAt: new Date().toISOString(),
        updatedByName: req.auth!.fullName,
      });

      const nextSocial = {
        ...(existingTenant.socialLinksJson || {}),
        autoAcceptOrders: nextConfig,
      };

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial })
        .where(eq(tenants.id, tenantId));

      await syncAutoAcceptForTenant(tenantId, nextConfig);

      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_RULES_UPDATED',
        entityType: 'tenant_settings',
        entityId: tenantId,
        req,
        meta: {
          enabled: nextConfig.enabled,
          delaySeconds: nextConfig.delaySeconds,
          autoSendPaidToKitchen: nextConfig.autoSendPaidToKitchen,
          autoFilterEnabled: nextConfig.autoFilter?.enabled,
        },
        details: `Order Rules updated · Auto-Accept ${nextConfig.enabled ? `ON (${formatAcceptDelayLong(nextConfig.delaySeconds)})` : 'OFF'} · Online-Paid Direct to Kitchen ${nextConfig.autoSendPaidToKitchen ? 'ON' : 'OFF'} · Auto Filter ${nextConfig.autoFilter?.enabled ? 'ON' : 'OFF'}`,
      });

      emitTenantEvent(tenantId, 'tenant:settings_updated', {
        autoAcceptOrders: nextConfig,
      });

      res.json({ autoAcceptOrders: nextConfig });
    } catch (error) {
      console.error('Update auto-accept settings failed:', error);
      res.status(500).json({ error: 'Failed to update auto-accept settings.' });
    }
  }
);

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

    if (existing.status === 'completed' || existing.status === 'cancelled') {
      return res.status(400).json({
        error:
          existing.status === 'completed'
            ? 'Completed orders are locked and cannot change status.'
            : 'Cancelled orders are locked and cannot change status.',
      });
    }

    const nextStatus = parsed.data.status;
    const actorRole = req.auth!.role;
    const actorPermissions = req.auth!.permissions;
    const denyTransition = (message: string) =>
      res.status(403).json({ error: message });

    if (nextStatus === 'accepted' && (existing.status === 'new' || existing.status === 'held')) {
      const allowedApprove =
        existing.status === 'held'
          ? userHasAnyPermission(actorRole, actorPermissions, ['orders:accept', 'waiter:serve'])
          : userHasPermission(actorRole, actorPermissions, 'orders:accept');
      if (!allowedApprove) {
        return denyTransition('You do not have permission to approve incoming orders.');
      }
    } else if (nextStatus === 'accepted' && (existing.status === 'preparing' || existing.status === 'ready')) {
      if (!userHasAnyPermission(actorRole, actorPermissions, ['kitchen:cook', 'orders:accept'])) {
        return denyTransition('You do not have permission to return this order to queue.');
      }
    } else if (nextStatus === 'preparing' || nextStatus === 'ready') {
      if (!userHasPermission(actorRole, actorPermissions, 'kitchen:cook')) {
        return denyTransition('You do not have kitchen cooking (KDS) permission.');
      }
    } else if (nextStatus === 'served') {
      if (!userHasPermission(actorRole, actorPermissions, 'waiter:serve')) {
        return denyTransition('You do not have permission to serve orders to tables.');
      }
    } else if (nextStatus === 'out_for_delivery') {
      if (!userHasAnyPermission(actorRole, actorPermissions, ['waiter:serve', 'orders:accept'])) {
        return denyTransition('You do not have permission to dispatch orders.');
      }
    } else if (nextStatus === 'completed') {
      if (
        !userHasAnyPermission(actorRole, actorPermissions, [
          'payments:collect',
          'orders:accept',
          'waiter:serve',
        ])
      ) {
        return denyTransition('You do not have permission to complete orders.');
      }
    } else if (nextStatus === 'cancelled') {
      if (!userHasPermission(actorRole, actorPermissions, 'orders:cancel')) {
        return denyTransition(
          'You do not have permission to reject or cancel orders.'
        );
      }
    } else if (nextStatus === 'held' || nextStatus === 'new') {
      if (!userHasAnyPermission(actorRole, actorPermissions, ['orders:place', 'orders:accept'])) {
        return denyTransition('You do not have permission to hold or update this order.');
      }
    }

    await db
      .update(orders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    if (nextStatus !== 'new') {
      cancelAutoAcceptTimer(orderId);
    }

    // Sync item kitchen statuses cleanly when moving through KDS stages
    const itemStatusMap: Record<string, string | undefined> = {
      accepted: existing.status === 'preparing' || existing.status === 'ready' ? 'queued' : undefined,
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
        .where(
          nextStatus === 'cancelled'
            ? and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId))
            : and(
                eq(orderItems.orderId, orderId),
                eq(orderItems.tenantId, tenantId),
                sql`${orderItems.kitchenStatus} <> 'cancelled'`
              )
        );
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

    if (nextStatus === 'accepted' && (existing.status === 'new' || existing.status === 'held')) {
      if (existing.status === 'held') {
        await markOrderVerified(tenantId, orderId, req.auth!.fullName);
      }
      await createNotification({
        tenantId,
        branchId: existing.branchId,
        targetRole: 'kitchen',
        title:
          existing.status === 'held'
            ? `Order ${existing.orderNumber} Verified — Sent to Kitchen`
            : `Order ${existing.orderNumber} Accepted — Sent to Kitchen`,
        message: `${existing.customerName} — ${
          existing.status === 'held'
            ? `verified by ${req.auth!.fullName}`
            : 'accepted from Live Orders'
        } and ready to prepare.`,
        type: 'kitchen',
      });
    }

    if (nextStatus === 'cancelled' && existing.status !== 'cancelled') {
      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_CANCELLED',
        entityType: 'order',
        entityId: orderId,
        amountInr: existing.totalInr,
        req,
        meta: {
          orderNumber: existing.orderNumber,
          fromStatus: existing.status,
          paymentStatus: existing.paymentStatus,
          totalInr: existing.totalInr,
          reason: parsed.data.note || '',
        },
        details: `Cancelled ${existing.orderNumber} (₹${existing.totalInr}, was ${existing.status}/${existing.paymentStatus})${parsed.data.note ? ` — ${parsed.data.note}` : ''}`,
      });
    }

    if (
      nextStatus === 'cancelled' &&
      (existing.status === 'new' ||
        existing.status === 'accepted' ||
        existing.status === 'preparing' ||
        existing.status === 'ready' ||
        existing.status === 'out_for_delivery')
    ) {
      const rejectedInLiveOrders = existing.status === 'new';
      const cancelledByWaiter =
        existing.status === 'ready' || existing.status === 'out_for_delivery';
      await createNotification({
        tenantId,
        branchId: existing.branchId,
        targetRole: 'all',
        title: rejectedInLiveOrders
          ? `Order ${existing.orderNumber} Rejected in Live Orders`
          : cancelledByWaiter
          ? `Order ${existing.orderNumber} Cancelled by Waiter`
          : `Order ${existing.orderNumber} Rejected by Kitchen`,
        message: parsed.data.note
          ? `${existing.customerName} — Reason: ${parsed.data.note}`
          : rejectedInLiveOrders
          ? `${existing.customerName} — order was rejected before kitchen preparation.`
          : cancelledByWaiter
          ? `${existing.customerName} — order was cancelled during pickup/table service.`
          : `${existing.customerName} — order was rejected from the kitchen display.`,
        type: cancelledByWaiter || rejectedInLiveOrders ? 'order' : 'kitchen',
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

    if (nextStatus === 'ready') {
      const activeDishSummary = (hydrated?.items || [])
        .filter((i) => i.kitchenStatus !== 'cancelled')
        .slice(0, 4)
        .map((i) => `${i.quantity}× ${i.itemName}${i.variantName ? ` (${i.variantName})` : ''}`)
        .join(', ');
      const tableText = hydrated?.tableNumber
        ? /^table\b/i.test(hydrated.tableNumber.trim())
          ? hydrated.tableNumber.trim()
          : `Table ${hydrated.tableNumber.trim()}`
        : hydrated?.orderType === 'delivery'
        ? 'Delivery'
        : hydrated?.orderType === 'takeaway'
        ? 'Takeaway'
        : hydrated?.customerName || 'Guest';

      const rawReadyNote = (parsed.data.note || '').trim();
      const chefReadyNote = rawReadyNote.replace(/^chef note:\s*/i, '').trim();
      const baseReadyMsg = activeDishSummary
        ? `${activeDishSummary} — ready at kitchen pass for immediate pickup.`
        : `${hydrated?.customerName || existing.customerName} — ready at kitchen pass for immediate pickup.`;

      await createNotification({
        tenantId,
        branchId: existing.branchId,
        targetRole: existing.orderType === 'delivery' ? 'delivery' : 'waiter',
        title: `Pickup Ready: ${tableText} (#${existing.orderNumber})`,
        message: chefReadyNote ? `${baseReadyMsg} · Chef Note: ${chefReadyNote}` : baseReadyMsg,
        type: 'kitchen',
      });
    }

    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(existing.orderNumber, 'order:updated', hydrated);

    res.json(hydrated);
  } catch (error) {
    console.error('Update order status failed:', error);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

// Save a chef handoff note (e.g. ingredient shortage / cooking adjustment) for waiter & manager visibility
operationsRouter.post('/orders/:orderId/kitchen-note', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.orderId);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }
    const schema = z.object({
      note: z.string().trim().min(1, 'Please enter a note.').max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid note.' });
    }
    if (
      !userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
        'kitchen:cook',
        'orders:accept',
        'waiter:serve',
      ])
    ) {
      return res.status(403).json({ error: 'You do not have permission to add kitchen notes.' });
    }

    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const cleanNote = parsed.data.note.replace(/^chef note:\s*/i, '').trim();
    if (!cleanNote) {
      return res.status(400).json({ error: 'Please enter a note.' });
    }

    await db.insert(orderStatusHistory).values({
      tenantId,
      orderId,
      fromStatus: existing.status,
      toStatus: existing.status,
      changedByName: req.auth!.fullName,
      note: `Chef Note: ${cleanNote}`,
    });

    await db
      .update(orders)
      .set({ updatedAt: new Date() })
      .where(eq(orders.id, orderId));

    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([updatedOrder], tenantId);

    if (existing.status === 'ready') {
      const tableText = hydrated?.tableNumber
        ? /^table\b/i.test(hydrated.tableNumber.trim())
          ? hydrated.tableNumber.trim()
          : `Table ${hydrated.tableNumber.trim()}`
        : hydrated?.customerName || 'Order';
      await createNotification({
        tenantId,
        branchId: existing.branchId,
        targetRole: existing.orderType === 'delivery' ? 'delivery' : 'waiter',
        title: `Chef Note: ${tableText} (#${existing.orderNumber})`,
        message: cleanNote,
        type: 'kitchen',
      });
    }

    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(existing.orderNumber, 'order:updated', hydrated);

    res.json(hydrated);
  } catch (error) {
    console.error('Add kitchen note failed:', error);
    res.status(500).json({ error: 'Failed to save kitchen note.' });
  }
});

// Batch-accept multiple incoming KDS orders into active cooking at once
operationsRouter.post(
  '/orders/kds/batch-accept',
  requirePermission('kitchen:cook'),
  async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      orderIds: z.array(z.number().int().positive()).min(1).max(50),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Select at least one valid order to accept.' });
    }

    const uniqueIds = Array.from(new Set(parsed.data.orderIds));
    const existingOrders = await db
      .select()
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, uniqueIds)));

    // Only orders already accepted from Live Orders can be started in Kitchen Display
    const eligible = existingOrders.filter((o) => o.status === 'accepted');
    if (eligible.length === 0) {
      return res
        .status(400)
        .json({ error: 'No accepted orders available to cook. Accept orders in Live Orders first.' });
    }

    const now = new Date();
    const eligibleIds = eligible.map((o) => o.id);

    await db
      .update(orders)
      .set({ status: 'preparing', updatedAt: now })
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, eligibleIds)));

    await db
      .update(orderItems)
      .set({ kitchenStatus: 'preparing' })
      .where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, eligibleIds)));

    await db.insert(orderStatusHistory).values(
      eligible.map((ord) => ({
        tenantId,
        orderId: ord.id,
        fromStatus: ord.status,
        toStatus: 'preparing',
        changedByName: req.auth!.fullName,
        note: eligible.length > 1 ? 'Accepted in kitchen batch' : 'Accepted by kitchen',
        createdAt: now,
      }))
    );

    for (const ord of eligible) {
      await deductRecipeInventoryForOrder(tenantId, ord.branchId, ord.id, req.auth!.fullName);
    }

    const updatedRows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, eligibleIds)));
    const hydratedList = await hydrateOrders(updatedRows, tenantId);

    for (const hydrated of hydratedList) {
      emitTenantEvent(tenantId, 'order:updated', hydrated);
      emitOrderRoomEvent(hydrated.orderNumber, 'order:updated', hydrated);
    }

    res.json({
      acceptedCount: hydratedList.length,
      orders: hydratedList,
    });
  } catch (error) {
    console.error('Batch accept KDS orders failed:', error);
    res.status(500).json({ error: 'Failed to accept selected orders.' });
  }
});

// Full Order Edit (customer info, table, type, priority, charges, notes, and items with server-side totals recalculation)
operationsRouter.patch('/orders/:id', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.id);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    const editItemSchema = z.object({
      id: z.number().int().positive().optional(),
      menuItemId: z.number().int().positive().nullable().optional(),
      itemName: z.string().trim().min(1).max(160),
      variantName: z.string().trim().max(120).optional().default(''),
      addonsJson: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(100),
            price: z.number().min(0).max(50000),
          })
        )
        .optional()
        .default([]),
      quantity: z.number().int().min(1).max(200),
      unitPriceInr: z.number().min(0).max(500000),
      specialInstructions: z.string().trim().max(250).optional().default(''),
      kitchenStatus: z
        .enum(['queued', 'preparing', 'ready', 'served', 'cancelled'])
        .optional(),
    });

    const editOrderSchema = z.object({
      customerName: z.string().trim().min(1).max(120).optional(),
      customerPhone: z.string().trim().max(40).optional(),
      orderType: z
        .enum(['dine_in', 'qr_table', 'takeaway', 'delivery', 'waiter', 'online'])
        .optional(),
      tableId: z.number().int().positive().nullable().optional(),
      priority: z.enum(['normal', 'high', 'vip']).optional(),
      status: z
        .enum([
          'new',
          'accepted',
          'preparing',
          'ready',
          'served',
          'out_for_delivery',
          'completed',
          'cancelled',
          'held',
        ])
        .optional(),
      deliveryAddress: z.string().trim().max(400).optional(),
      deliveryInstructions: z.string().trim().max(300).optional(),
      notes: z.string().trim().max(400).optional(),
      discountInr: z.number().min(0).max(500000).optional(),
      deliveryChargeInr: z.number().min(0).max(50000).optional(),
      serviceChargeInr: z.number().min(0).max(50000).optional(),
      items: z.array(editItemSchema).min(1).max(100).optional(),
    });

    const parsed = editOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid order update payload.',
      });
    }

    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const data = parsed.data;
    if (
      data.status === 'cancelled' &&
      existing.status !== 'cancelled' &&
      !userHasPermission(req.auth!.role, req.auth!.permissions, 'orders:cancel')
    ) {
      return res.status(403).json({
        error: 'You do not have permission to reject or cancel orders.',
      });
    }
    if (
      data.discountInr !== undefined &&
      Math.abs(data.discountInr - Number(existing.discountInr || 0)) > 0.01 &&
      !userHasPermission(req.auth!.role, req.auth!.permissions, 'payments:refund')
    ) {
      return res.status(403).json({
        error: 'You do not have permission to apply or modify bill discounts.',
      });
    }
    const nextTableId = data.tableId !== undefined ? data.tableId : existing.tableId;
    if (nextTableId !== null) {
      const [tableRow] = await db
        .select()
        .from(diningTables)
        .where(and(eq(diningTables.id, nextTableId), eq(diningTables.tenantId, tenantId)));
      if (!tableRow) {
        return res.status(400).json({ error: 'Selected table does not belong to your restaurant.' });
      }
    }

    const [tenantRow] = await db
      .select({ taxRatePercent: tenants.taxRatePercent, socialLinksJson: tenants.socialLinksJson })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const taxRate = Number(tenantRow?.taxRatePercent ?? 0);
    const taxInclusive = Boolean(
      (tenantRow?.socialLinksJson as Record<string, unknown> | undefined)?.taxInclusive
    );

    const existingItems = await db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));

    let effectiveItems = existingItems.map((i) => ({
      quantity: i.quantity,
      unitPriceInr: i.unitPriceInr,
      addonsJson: Array.isArray(i.addonsJson) ? i.addonsJson : [],
      kitchenStatus: i.kitchenStatus,
    }));

    if (data.items) {
      // Validate any referenced menuItemIds belong to this tenant
      const requestedMenuIds = Array.from(
        new Set(
          data.items
            .map((i) => i.menuItemId)
            .filter((id): id is number => typeof id === 'number' && id > 0)
        )
      );
      if (requestedMenuIds.length > 0) {
        const validMenuRows = await db
          .select({ id: menuItems.id })
          .from(menuItems)
          .where(and(eq(menuItems.tenantId, tenantId), inArray(menuItems.id, requestedMenuIds)));
        const validMenuSet = new Set(validMenuRows.map((m) => m.id));
        for (const reqId of requestedMenuIds) {
          if (!validMenuSet.has(reqId)) {
            return res.status(400).json({ error: 'One or more selected menu items are invalid.' });
          }
        }
      }

      const defaultItemKitchenStatus =
        (data.status || existing.status) === 'preparing'
          ? 'preparing'
          : (data.status || existing.status) === 'ready'
          ? 'ready'
          : (data.status || existing.status) === 'served' ||
              (data.status || existing.status) === 'completed'
          ? 'served'
          : (data.status || existing.status) === 'cancelled'
          ? 'cancelled'
          : 'queued';

      await db
        .delete(orderItems)
        .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));

      const itemsToInsert = data.items.map((item) => {
        const addonsUnit = (item.addonsJson || []).reduce((s, a) => s + a.price, 0);
        const lineTotalInr = roundInr((item.unitPriceInr + addonsUnit) * item.quantity);
        return {
          tenantId,
          orderId,
          menuItemId: item.menuItemId ?? null,
          itemName: item.itemName,
          variantName: item.variantName || '',
          addonsJson: item.addonsJson || [],
          quantity: item.quantity,
          unitPriceInr: roundInr(item.unitPriceInr),
          lineTotalInr,
          specialInstructions: item.specialInstructions || '',
          kitchenStatus: item.kitchenStatus || defaultItemKitchenStatus,
        };
      });

      await db.insert(orderItems).values(itemsToInsert);
      effectiveItems = itemsToInsert;
    }

    const subtotalInr = roundInr(
      effectiveItems
        .filter((i) => i.kitchenStatus !== 'cancelled')
        .reduce((sum, item) => {
          const addonsUnit = (item.addonsJson || []).reduce((aS, a) => aS + (Number(a.price) || 0), 0);
          return sum + (Number(item.unitPriceInr) + addonsUnit) * item.quantity;
        }, 0)
    );

    const nextDiscount = roundInr(
      Math.min(subtotalInr, data.discountInr !== undefined ? data.discountInr : existing.discountInr)
    );
    const nextDelivery = roundInr(
      data.deliveryChargeInr !== undefined ? data.deliveryChargeInr : existing.deliveryChargeInr
    );
    const nextService = roundInr(
      data.serviceChargeInr !== undefined ? data.serviceChargeInr : existing.serviceChargeInr
    );
    const taxable = roundInr(Math.max(0, subtotalInr - nextDiscount));
    const nextTax =
      taxRate <= 0
        ? 0
        : taxInclusive
        ? roundInr(taxable - taxable / (1 + taxRate / 100))
        : roundInr((taxable * taxRate) / 100);
    const nextTotal = taxInclusive
      ? roundInr(taxable + nextDelivery + nextService)
      : roundInr(taxable + nextTax + nextDelivery + nextService);

    const completedPayments = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, orderId),
          eq(payments.tenantId, tenantId),
          eq(payments.status, 'completed')
        )
      );
    const totalPaid = roundInr(completedPayments.reduce((s, p) => s + p.amountInr, 0));
    const nextPaymentStatus =
      existing.paymentStatus === 'refunded'
        ? 'refunded'
        : totalPaid >= nextTotal - 0.5 && nextTotal > 0
        ? 'paid'
        : totalPaid > 0
        ? 'partial'
        : 'unpaid';

    const nextStatus = data.status || existing.status;

    await db
      .update(orders)
      .set({
        customerName: data.customerName ?? existing.customerName,
        customerPhone: data.customerPhone !== undefined ? data.customerPhone : existing.customerPhone,
        orderType: data.orderType ?? existing.orderType,
        tableId: nextTableId,
        priority: data.priority ?? existing.priority,
        status: nextStatus,
        deliveryAddress:
          data.deliveryAddress !== undefined ? data.deliveryAddress : existing.deliveryAddress,
        deliveryInstructions:
          data.deliveryInstructions !== undefined
            ? data.deliveryInstructions
            : existing.deliveryInstructions,
        notes: data.notes !== undefined ? data.notes : existing.notes,
        subtotalInr,
        discountInr: nextDiscount,
        taxInr: nextTax,
        deliveryChargeInr: nextDelivery,
        serviceChargeInr: nextService,
        totalInr: nextTotal,
        paymentStatus: nextPaymentStatus,
        updatedAt: new Date(),
      })
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    // Sync table occupancy if table changed
    if (existing.tableId !== nextTableId) {
      if (existing.tableId) {
        const remainingOnOld = await db
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.tenantId, tenantId),
              eq(orders.tableId, existing.tableId),
              ne(orders.status, 'completed'),
              ne(orders.status, 'cancelled')
            )
          );
        if (remainingOnOld.length === 0) {
          await db
            .update(diningTables)
            .set({ status: 'available', currentGuests: 0 })
            .where(and(eq(diningTables.id, existing.tableId), eq(diningTables.tenantId, tenantId)));
        }
      }
      if (nextTableId && nextStatus !== 'completed' && nextStatus !== 'cancelled') {
        await db
          .update(diningTables)
          .set({ status: 'occupied' })
          .where(and(eq(diningTables.id, nextTableId), eq(diningTables.tenantId, tenantId)));
      }
      emitTenantEvent(tenantId, 'table:updated', { orderId, tableId: nextTableId });
    }

    await db.insert(orderStatusHistory).values({
      tenantId,
      orderId,
      fromStatus: existing.status,
      toStatus: nextStatus,
      changedByName: req.auth!.fullName,
      note: 'Order details updated',
    });

    const totalChanged = Math.abs(nextTotal - existing.totalInr) >= 0.5;
    const discountIncreased = nextDiscount > existing.discountInr + 0.5;
    const statusChanged = nextStatus !== existing.status;
    if (totalChanged || discountIncreased || statusChanged || existing.tableId !== nextTableId) {
      const parts: string[] = [];
      if (totalChanged) parts.push(`total ₹${existing.totalInr} → ₹${nextTotal}`);
      if (discountIncreased) parts.push(`discount ₹${existing.discountInr} → ₹${nextDiscount}`);
      if (statusChanged) parts.push(`status ${existing.status} → ${nextStatus}`);
      if (existing.tableId !== nextTableId) parts.push(`table ${existing.tableId ?? 'none'} → ${nextTableId ?? 'none'}`);
      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: discountIncreased ? 'ORDER_DISCOUNT_APPLIED' : 'ORDER_MODIFIED',
        entityType: 'order',
        entityId: orderId,
        amountInr: discountIncreased ? roundInr(nextDiscount - existing.discountInr) : roundInr(nextTotal - existing.totalInr),
        req,
        meta: {
          orderNumber: existing.orderNumber,
          beforeTotal: existing.totalInr,
          afterTotal: nextTotal,
          beforeDiscount: existing.discountInr,
          afterDiscount: nextDiscount,
          fromStatus: existing.status,
          toStatus: nextStatus,
        },
        details: `Edited ${existing.orderNumber}: ${parts.join(' · ')}`,
      });
    }

    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([updatedOrder], tenantId);

    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(existing.orderNumber, 'order:updated', hydrated);

    res.json(hydrated);
  } catch (error) {
    console.error('Edit order failed:', error);
    res.status(500).json({ error: 'Failed to update order.' });
  }
});

// Permanently Delete Order (Owner & Manager only, tenant-isolated)
operationsRouter.delete('/orders/:id', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    if (!userHasPermission(req.auth!.role, req.auth!.permissions, 'payments:refund')) {
      return res.status(403).json({
        error: 'You do not have permission to void or delete orders.',
      });
    }

    const orderId = Number(req.params.id);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }

    const [existing] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    if (!existing) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    await db
      .delete(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));

    // Release dining table if no other active orders remain on it
    if (existing.tableId) {
      const remainingOnTable = await db
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.tenantId, tenantId),
            eq(orders.tableId, existing.tableId),
            ne(orders.status, 'completed'),
            ne(orders.status, 'cancelled')
          )
        );
      if (remainingOnTable.length === 0) {
        await db
          .update(diningTables)
          .set({ status: 'available', currentGuests: 0 })
          .where(and(eq(diningTables.id, existing.tableId), eq(diningTables.tenantId, tenantId)));
        emitTenantEvent(tenantId, 'table:updated', { tableId: existing.tableId });
      }
    }

    await recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'ORDER_DELETED',
      entityType: 'order',
      entityId: orderId,
      amountInr: existing.totalInr,
      req,
      meta: {
        orderNumber: existing.orderNumber,
        status: existing.status,
        paymentStatus: existing.paymentStatus,
        totalInr: existing.totalInr,
        discountInr: existing.discountInr,
        customerName: existing.customerName,
      },
      details: `Deleted order ${existing.orderNumber} (₹${existing.totalInr}, ${existing.status}/${existing.paymentStatus})`,
    });

    cancelAutoAcceptTimer(orderId);
    emitTenantEvent(tenantId, 'order:updated', { id: orderId, deleted: true });

    res.json({ deleted: true, id: orderId, orderNumber: existing.orderNumber });
  } catch (error) {
    console.error('Delete order failed:', error);
    res.status(500).json({ error: 'Failed to delete order.' });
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

    const nextItemStatus = parsed.data.kitchenStatus;
    const itemAllowed =
      nextItemStatus === 'served'
        ? userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
            'waiter:serve',
            'orders:accept',
          ])
        : nextItemStatus === 'cancelled'
        ? userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
            'kitchen:cook',
            'orders:accept',
          ])
        : userHasPermission(req.auth!.role, req.auth!.permissions, 'kitchen:cook');

    if (!itemAllowed) {
      return res.status(403).json({
        error: 'You do not have permission to update this kitchen item status.',
      });
    }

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

        await db.insert(orderStatusHistory).values({
          tenantId,
          orderId,
          fromStatus: existingOrder.status,
          toStatus: autoStatus,
          changedByName: req.auth!.fullName,
          note:
            autoStatus === 'ready'
              ? 'All dishes marked done'
              : 'Updated from dish checklist',
        });

        if (autoStatus === 'preparing' || autoStatus === 'ready') {
          await deductRecipeInventoryForOrder(tenantId, existingOrder.branchId, orderId, req.auth!.fullName);
        }
      }
    }

    const [freshOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
    const [hydrated] = await hydrateOrders([freshOrder], tenantId);

    if (nextItemStatus === 'cancelled' && existingOrder) {
      const targetItem = allItems.find((i) => i.id === itemId);
      const itemAmount = targetItem ? roundInr((targetItem.unitPriceInr || 0) * (targetItem.quantity || 1)) : null;
      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: existingOrder.status,
        toStatus: freshOrder.status,
        changedByName: req.auth!.fullName,
        note: `Voided item ${targetItem ? `${targetItem.quantity}× ${targetItem.itemName}` : `#${itemId}`}${itemAmount ? ` (₹${itemAmount})` : ''}`,
      });
      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_ITEM_CANCELLED',
        entityType: 'order_item',
        entityId: `${orderId}:${itemId}`,
        amountInr: itemAmount,
        req,
        meta: {
          orderNumber: existingOrder.orderNumber,
          itemName: targetItem?.itemName || '',
          quantity: targetItem?.quantity || 0,
          unitPriceInr: targetItem?.unitPriceInr || 0,
          orderPaymentStatus: existingOrder.paymentStatus,
        },
        details: `Voided item ${targetItem ? `${targetItem.quantity}× ${targetItem.itemName}` : `#${itemId}`} from ${existingOrder.orderNumber}${itemAmount ? ` (₹${itemAmount})` : ''}`,
      });
    }

    if (existingOrder && freshOrder.status === 'ready' && existingOrder.status !== 'ready') {
      const activeDishSummary = (hydrated?.items || [])
        .filter((i) => i.kitchenStatus !== 'cancelled')
        .slice(0, 4)
        .map((i) => `${i.quantity}× ${i.itemName}${i.variantName ? ` (${i.variantName})` : ''}`)
        .join(', ');
      const tableText = hydrated?.tableNumber
        ? /^table\b/i.test(hydrated.tableNumber.trim())
          ? hydrated.tableNumber.trim()
          : `Table ${hydrated.tableNumber.trim()}`
        : hydrated?.customerName || 'Guest';

      await createNotification({
        tenantId,
        branchId: existingOrder.branchId,
        targetRole: existingOrder.orderType === 'delivery' ? 'delivery' : 'waiter',
        title: `Pickup Ready: ${tableText} (#${existingOrder.orderNumber})`,
        message: activeDishSummary
          ? `${activeDishSummary} — all kitchen items ready at pass for pickup.`
          : `All kitchen items are ready at pass.`,
        type: 'kitchen',
      });
    }

    emitTenantEvent(tenantId, 'order:updated', hydrated);
    emitOrderRoomEvent(freshOrder.orderNumber, 'order:updated', hydrated);
    res.json({
      ...hydrated,
      autoCompletedOrder: Boolean(
        existingOrder && freshOrder.status === 'ready' && existingOrder.status !== 'ready'
      ),
    });
  } catch (error) {
    console.error('Update order item failed:', error);
    res.status(500).json({ error: 'Failed to update item status.' });
  }
});

// Mark a single dish unavailable / out of stock ("86") on an order:
// - Removes only that item (keeps other available dishes cooking)
// - Optionally marks the menu item out_of_stock across QR & POS immediately
// - Recalculates subtotal, discount, tax, total, paymentStatus & refundDueInr
// - Auto-cancels order if zero active items remain, or auto-promotes to ready if remaining are all done
operationsRouter.post(
  '/orders/:orderId/items/:itemId/unavailable',
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const orderId = Number(req.params.orderId);
      const itemId = Number(req.params.itemId);
      if (!Number.isFinite(orderId) || orderId <= 0 || !Number.isFinite(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Invalid order or item ID.' });
      }

      if (
        !userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
          'kitchen:cook',
          'orders:accept',
          'waiter:serve',
        ])
      ) {
        return res.status(403).json({
          error: 'You do not have permission to mark items unavailable.',
        });
      }

      const schema = z.object({
        reason: z.string().trim().max(200).optional(),
        markMenuOutOfStock: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid request payload.' });
      }

      const reason = parsed.data.reason?.trim() || 'Out of stock';
      // Menu availability must ONLY be toggled manually from Menu Catalog, never automatically from KDS.
      const markMenuOutOfStock = false;

      const [existingOrder] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
      if (!existingOrder) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      if (existingOrder.status === 'completed' || existingOrder.status === 'cancelled') {
        return res.status(400).json({
          error: 'Cannot modify items on a completed or cancelled order.',
        });
      }

      const allItemsBefore = await db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));
      const targetItem = allItemsBefore.find((i) => i.id === itemId);
      if (!targetItem) {
        return res.status(404).json({ error: 'Order item not found.' });
      }
      if (targetItem.kitchenStatus === 'cancelled') {
        return res.status(400).json({ error: 'This item is already marked unavailable.' });
      }

      // 1. Mark only this item cancelled
      await db
        .update(orderItems)
        .set({ kitchenStatus: 'cancelled' })
        .where(
          and(
            eq(orderItems.id, itemId),
            eq(orderItems.orderId, orderId),
            eq(orderItems.tenantId, tenantId)
          )
        );

      // 2. Optionally 86 the dish on the menu so QR & POS block new orders immediately
      let markedMenuOutOfStock = false;
      if (markMenuOutOfStock && targetItem.menuItemId) {
        await db
          .update(menuItems)
          .set({ availabilityStatus: 'out_of_stock' })
          .where(
            and(eq(menuItems.id, targetItem.menuItemId), eq(menuItems.tenantId, tenantId))
          );
        markedMenuOutOfStock = true;
        emitTenantEvent(tenantId, 'menu:updated', {
          id: targetItem.menuItemId,
          availabilityStatus: 'out_of_stock',
        });
      }

      // 3. Recalculate bill accurately from remaining active items
      const [tenantRow] = await db
        .select({ taxRatePercent: tenants.taxRatePercent, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId));
      const taxRate = Number(tenantRow?.taxRatePercent ?? 0);
      const taxInclusive = Boolean(
        (tenantRow?.socialLinksJson as Record<string, unknown> | undefined)?.taxInclusive
      );

      const remainingActiveItems = allItemsBefore.filter(
        (i) => i.id !== itemId && i.kitchenStatus !== 'cancelled'
      );

      const calcLineTotal = (item: typeof targetItem) => {
        const addonsUnit = (Array.isArray(item.addonsJson) ? item.addonsJson : []).reduce(
          (sum, a) => sum + (Number((a as { price?: number }).price) || 0),
          0
        );
        return roundInr((Number(item.unitPriceInr) + addonsUnit) * item.quantity);
      };

      const removedAmountInr = calcLineTotal(targetItem);
      const nextSubtotal = roundInr(
        remainingActiveItems.reduce((sum, item) => sum + calcLineTotal(item), 0)
      );
      const nextDiscount = roundInr(Math.min(nextSubtotal, existingOrder.discountInr));
      const nextDelivery = remainingActiveItems.length === 0 ? 0 : roundInr(existingOrder.deliveryChargeInr);
      const nextService = remainingActiveItems.length === 0 ? 0 : roundInr(existingOrder.serviceChargeInr);
      const taxable = roundInr(Math.max(0, nextSubtotal - nextDiscount));
      const nextTax =
        remainingActiveItems.length === 0 || taxRate <= 0
          ? 0
          : taxInclusive
          ? roundInr(taxable - taxable / (1 + taxRate / 100))
          : roundInr((taxable * taxRate) / 100);
      const nextTotal =
        remainingActiveItems.length === 0
          ? 0
          : taxInclusive
          ? roundInr(taxable + nextDelivery + nextService)
          : roundInr(taxable + nextTax + nextDelivery + nextService);

      const completedPayments = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.orderId, orderId),
            eq(payments.tenantId, tenantId),
            eq(payments.status, 'completed')
          )
        );
      const totalPaid = roundInr(completedPayments.reduce((s, p) => s + p.amountInr, 0));
      const refundDueInr = Math.max(0, roundInr(totalPaid - nextTotal));
      const nextPaymentStatus =
        existingOrder.paymentStatus === 'refunded'
          ? 'refunded'
          : totalPaid >= nextTotal - 0.5 && nextTotal > 0
          ? 'paid'
          : totalPaid > 0
          ? 'partial'
          : 'unpaid';

      // 4. Smart parent status handling
      let nextOrderStatus = existingOrder.status;
      let orderAutoCancelled = false;
      let orderAutoReady = false;
      if (remainingActiveItems.length === 0) {
        nextOrderStatus = 'cancelled';
        orderAutoCancelled = true;
      } else if (
        (existingOrder.status === 'accepted' || existingOrder.status === 'preparing') &&
        remainingActiveItems.every((i) => i.kitchenStatus === 'ready' || i.kitchenStatus === 'served')
      ) {
        nextOrderStatus = 'ready';
        orderAutoReady = true;
      }

      await db
        .update(orders)
        .set({
          status: nextOrderStatus,
          subtotalInr: nextSubtotal,
          discountInr: nextDiscount,
          taxInr: nextTax,
          deliveryChargeInr: nextDelivery,
          serviceChargeInr: nextService,
          totalInr: nextTotal,
          paymentStatus: nextPaymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      if (orderAutoCancelled) {
        cancelAutoAcceptTimer(orderId);
      }
      if (orderAutoReady) {
        await deductRecipeInventoryForOrder(tenantId, existingOrder.branchId, orderId, req.auth!.fullName);
      }

      // 5. History entry + Audit log
      const historyParts = [
        `Item unavailable: ${targetItem.quantity}× ${targetItem.itemName} — ${reason} (₹${removedAmountInr} removed)`,
      ];
      if (refundDueInr > 0) {
        historyParts.push(`Refund due: ₹${refundDueInr}`);
      }
      if (markedMenuOutOfStock) {
        historyParts.push('Menu marked Out of Stock');
      }
      if (orderAutoCancelled) {
        historyParts.push('Order auto-cancelled (no items left)');
      } else if (orderAutoReady) {
        historyParts.push('Remaining items all ready — moved to Ready');
      }

      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: existingOrder.status,
        toStatus: nextOrderStatus,
        changedByName: req.auth!.fullName,
        note: historyParts.join(' · '),
      });

      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_ITEM_CANCELLED',
        entityType: 'order_item',
        entityId: `${orderId}:${itemId}`,
        amountInr: removedAmountInr,
        req,
        meta: {
          orderNumber: existingOrder.orderNumber,
          itemName: targetItem.itemName,
          quantity: targetItem.quantity,
          unitPriceInr: targetItem.unitPriceInr,
          reason,
          markedMenuOutOfStock,
          previousTotalInr: existingOrder.totalInr,
          newTotalInr: nextTotal,
          refundDueInr,
          orderAutoCancelled,
        },
        details: historyParts.join(' · '),
      });

      // 6. Real-time notification for Waiter, Cashier & Manager
      const [freshOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
      const [hydrated] = await hydrateOrders([freshOrder], tenantId);
      const tableText = hydrated?.tableNumber
        ? /^table\b/i.test(hydrated.tableNumber.trim())
          ? hydrated.tableNumber.trim()
          : `Table ${hydrated.tableNumber.trim()}`
        : hydrated?.customerName || 'Guest';

      const notifMsgParts = [
        `${targetItem.quantity}× ${targetItem.itemName} removed (${reason}).`,
        orderAutoCancelled
          ? 'No items left — entire order cancelled.'
          : `Updated bill: ₹${nextTotal}. Other dishes continue.`,
      ];
      if (refundDueInr > 0) {
        notifMsgParts.push(`Refund due: ₹${refundDueInr} (already paid ₹${totalPaid}).`);
      }

      await createNotification({
        tenantId,
        branchId: existingOrder.branchId,
        targetRole: 'all',
        title: `Item Unavailable: ${tableText} (#${existingOrder.orderNumber})`,
        message: notifMsgParts.join(' '),
        type: 'kitchen',
      });

      emitTenantEvent(tenantId, 'order:updated', hydrated);
      emitOrderRoomEvent(freshOrder.orderNumber, 'order:updated', hydrated);

      res.json({
        ...hydrated,
        removedAmountInr,
        refundDueInr,
        orderAutoCancelled,
        orderAutoReady,
        markedMenuOutOfStock,
      });
    } catch (error) {
      console.error('Mark order item unavailable failed:', error);
      res.status(500).json({ error: 'Failed to mark item unavailable.' });
    }
  }
);

// Restore / re-add a previously cancelled dish back to an active order:
// - Restores kitchenStatus to 'queued' (if order is accepted) or 'preparing'
// - Moves a 'ready' order back to 'preparing' so kitchen cooks the restored dish
// - Optionally marks the menu item back 'available' if it was 'out_of_stock'
// - Recalculates subtotal, discount, tax, total, and paymentStatus accurately
operationsRouter.post(
  '/orders/:orderId/items/:itemId/restore',
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const orderId = Number(req.params.orderId);
      const itemId = Number(req.params.itemId);
      if (!Number.isFinite(orderId) || orderId <= 0 || !Number.isFinite(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Invalid order or item ID.' });
      }

      if (
        !userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
          'kitchen:cook',
          'orders:accept',
          'waiter:serve',
        ])
      ) {
        return res.status(403).json({
          error: 'You do not have permission to restore cancelled items.',
        });
      }

      const schema = z.object({
        markMenuAvailable: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid request payload.' });
      }
      const markMenuAvailable = false;
      void parsed.data.markMenuAvailable;

      const [existingOrder] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
      if (!existingOrder) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      if (existingOrder.status === 'completed' || existingOrder.status === 'cancelled') {
        return res.status(400).json({
          error: 'Cannot restore items on a completed or cancelled order.',
        });
      }

      const allItemsBefore = await db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.orderId, orderId), eq(orderItems.tenantId, tenantId)));
      const targetItem = allItemsBefore.find((i) => i.id === itemId);
      if (!targetItem) {
        return res.status(404).json({ error: 'Order item not found.' });
      }
      if (targetItem.kitchenStatus !== 'cancelled') {
        return res.status(400).json({ error: 'This item is already active on the order.' });
      }

      const restoredItemStatus =
        existingOrder.status === 'new' || existingOrder.status === 'accepted'
          ? 'queued'
          : 'preparing';

      await db
        .update(orderItems)
        .set({ kitchenStatus: restoredItemStatus })
        .where(
          and(
            eq(orderItems.id, itemId),
            eq(orderItems.orderId, orderId),
            eq(orderItems.tenantId, tenantId)
          )
        );

      // Optionally mark the menu item available again if it was out_of_stock
      let markedMenuAvailable = false;
      if (markMenuAvailable && targetItem.menuItemId) {
        const [menuRow] = await db
          .select({ id: menuItems.id, availabilityStatus: menuItems.availabilityStatus })
          .from(menuItems)
          .where(and(eq(menuItems.id, targetItem.menuItemId), eq(menuItems.tenantId, tenantId)));
        if (menuRow && menuRow.availabilityStatus === 'out_of_stock') {
          await db
            .update(menuItems)
            .set({ availabilityStatus: 'available' })
            .where(and(eq(menuItems.id, targetItem.menuItemId), eq(menuItems.tenantId, tenantId)));
          markedMenuAvailable = true;
          emitTenantEvent(tenantId, 'menu:updated', {
            id: targetItem.menuItemId,
            availabilityStatus: 'available',
          });
        }
      }

      // Recalculate bill accurately from all active items including the restored dish
      const [tenantRow] = await db
        .select({ taxRatePercent: tenants.taxRatePercent, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId));
      const taxRate = Number(tenantRow?.taxRatePercent ?? 0);
      const taxInclusive = Boolean(
        (tenantRow?.socialLinksJson as Record<string, unknown> | undefined)?.taxInclusive
      );

      const calcLineTotal = (item: typeof targetItem) => {
        const addonsUnit = (Array.isArray(item.addonsJson) ? item.addonsJson : []).reduce(
          (sum, a) => sum + (Number((a as { price?: number }).price) || 0),
          0
        );
        return roundInr((Number(item.unitPriceInr) + addonsUnit) * item.quantity);
      };

      const activeItemsAfter = allItemsBefore.filter(
        (i) => i.id === itemId || i.kitchenStatus !== 'cancelled'
      );
      const restoredAmountInr = calcLineTotal(targetItem);
      const nextSubtotal = roundInr(
        activeItemsAfter.reduce((sum, item) => sum + calcLineTotal(item), 0)
      );
      const nextDiscount = roundInr(Math.min(nextSubtotal, existingOrder.discountInr));
      const nextDelivery = roundInr(existingOrder.deliveryChargeInr);
      const nextService = roundInr(existingOrder.serviceChargeInr);
      const taxable = roundInr(Math.max(0, nextSubtotal - nextDiscount));
      const nextTax =
        taxRate <= 0
          ? 0
          : taxInclusive
          ? roundInr(taxable - taxable / (1 + taxRate / 100))
          : roundInr((taxable * taxRate) / 100);
      const nextTotal = taxInclusive
        ? roundInr(taxable + nextDelivery + nextService)
        : roundInr(taxable + nextTax + nextDelivery + nextService);

      const completedPayments = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.orderId, orderId),
            eq(payments.tenantId, tenantId),
            eq(payments.status, 'completed')
          )
        );
      const totalPaid = roundInr(completedPayments.reduce((s, p) => s + p.amountInr, 0));
      const nextPaymentStatus =
        existingOrder.paymentStatus === 'refunded'
          ? 'refunded'
          : totalPaid >= nextTotal - 0.5 && nextTotal > 0
          ? 'paid'
          : totalPaid > 0
          ? 'partial'
          : 'unpaid';

      // If ticket was sitting at Ready pass, move it back to Preparing so kitchen cooks the restored dish
      let nextOrderStatus = existingOrder.status;
      let orderMovedToPrep = false;
      if (existingOrder.status === 'ready') {
        nextOrderStatus = 'preparing';
        orderMovedToPrep = true;
      }

      await db
        .update(orders)
        .set({
          status: nextOrderStatus,
          subtotalInr: nextSubtotal,
          discountInr: nextDiscount,
          taxInr: nextTax,
          deliveryChargeInr: nextDelivery,
          serviceChargeInr: nextService,
          totalInr: nextTotal,
          paymentStatus: nextPaymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));

      const historyParts = [
        `Item restored: ${targetItem.quantity}× ${targetItem.itemName} (+₹${restoredAmountInr} added back)`,
      ];
      if (markedMenuAvailable) {
        historyParts.push('Menu marked Available');
      }
      if (orderMovedToPrep) {
        historyParts.push('Order moved back to Preparing');
      }

      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: existingOrder.status,
        toStatus: nextOrderStatus,
        changedByName: req.auth!.fullName,
        note: historyParts.join(' · '),
      });

      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_ITEM_RESTORED',
        entityType: 'order_item',
        entityId: `${orderId}:${itemId}`,
        amountInr: restoredAmountInr,
        req,
        meta: {
          orderNumber: existingOrder.orderNumber,
          itemName: targetItem.itemName,
          quantity: targetItem.quantity,
          unitPriceInr: targetItem.unitPriceInr,
          markedMenuAvailable,
          orderMovedToPrep,
          previousTotalInr: existingOrder.totalInr,
          newTotalInr: nextTotal,
        },
        details: historyParts.join(' · '),
      });

      const [freshOrder] = await db.select().from(orders).where(eq(orders.id, orderId));
      const [hydrated] = await hydrateOrders([freshOrder], tenantId);
      const tableText = hydrated?.tableNumber
        ? /^table\b/i.test(hydrated.tableNumber.trim())
          ? hydrated.tableNumber.trim()
          : `Table ${hydrated.tableNumber.trim()}`
        : hydrated?.customerName || 'Guest';

      await createNotification({
        tenantId,
        branchId: existingOrder.branchId,
        targetRole: 'all',
        title: `Dish Restored: ${tableText} (#${existingOrder.orderNumber})`,
        message: `${targetItem.quantity}× ${targetItem.itemName} added back. Updated bill: ₹${nextTotal}.${orderMovedToPrep ? ' Ticket returned to Preparing.' : ''}`,
        type: 'kitchen',
      });

      emitTenantEvent(tenantId, 'order:updated', hydrated);
      emitOrderRoomEvent(freshOrder.orderNumber, 'order:updated', hydrated);

      res.json({
        ...hydrated,
        restoredAmountInr,
        markedMenuAvailable,
        orderMovedToPrep,
      });
    } catch (error) {
      console.error('Restore order item failed:', error);
      res.status(500).json({ error: 'Failed to restore item.' });
    }
  }
);


// Record Combined Payment across multiple open orders (e.g. same table / customer paying all bills together)
operationsRouter.post(
  '/orders/payments/combined',
  requirePermission('payments:collect'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        orderIds: z.array(z.number().int().positive()).min(1).max(30),
        method: z.enum(['cash', 'upi', 'card', 'wallet']),
        amountInr: z.number().positive(),
        referenceNo: z.string().trim().max(80).optional(),
        settleWithDiscount: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid combined payment payload.' });
      }

      const uniqueIds = Array.from(new Set(parsed.data.orderIds));
      const matchedOrders = await db
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, uniqueIds)));

      if (matchedOrders.length !== uniqueIds.length) {
        return res.status(404).json({ error: 'One or more selected orders were not found.' });
      }

      // Sort oldest-first so FIFO settlement clears earliest dishes first
      matchedOrders.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

      for (const ord of matchedOrders) {
        if (ord.status === 'new' || ord.status === 'held') {
          return res.status(400).json({
            error: `Accept order #${ord.orderNumber} before collecting combined payment.`,
          });
        }
        if (ord.status === 'cancelled') {
          return res.status(400).json({
            error: `Cannot collect payment on cancelled order #${ord.orderNumber}.`,
          });
        }
      }

      const existingPayments = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.tenantId, tenantId),
            inArray(payments.orderId, uniqueIds),
            eq(payments.status, 'completed')
          )
        );
      const paidByOrderId = new Map<number, number>();
      for (const p of existingPayments) {
        paidByOrderId.set(
          p.orderId,
          roundInr((paidByOrderId.get(p.orderId) || 0) + Math.max(0, Number(p.amountInr) || 0))
        );
      }

      const dueEntries = matchedOrders
        .map((ord) => ({
          order: ord,
          alreadyPaidInr: paidByOrderId.get(ord.id) || 0,
          balanceDueInr: roundInr(Math.max(0, ord.totalInr - (paidByOrderId.get(ord.id) || 0))),
        }))
        .filter((e) => e.balanceDueInr > 0.01);

      if (dueEntries.length === 0) {
        return res.status(400).json({ error: 'All selected orders are already fully paid.' });
      }

      const combinedDueInr = roundInr(dueEntries.reduce((s, e) => s + e.balanceDueInr, 0));
      const enteredAmountInr = roundInr(parsed.data.amountInr);
      if (enteredAmountInr > combinedDueInr + 0.5) {
        return res.status(400).json({
          error: `Amount (₹${enteredAmountInr}) exceeds combined balance due (₹${combinedDueInr}).`,
        });
      }

      const allocationResult = allocateCombinedPayment({
        orders: dueEntries.map((e) => ({ id: e.order.id, balanceDueInr: e.balanceDueInr })),
        enteredAmountInr,
        settleWithDiscount: Boolean(parsed.data.settleWithDiscount),
      });

      if (
        allocationResult.totalDiscountInr > 0.01 &&
        !userHasPermission(req.auth!.role, req.auth!.permissions, 'payments:refund')
      ) {
        return res.status(403).json({
          error: 'You do not have permission to apply settlement discounts.',
        });
      }

      const batchRef =
        parsed.data.referenceNo ||
        `GRP-${parsed.data.method.toUpperCase()}-${Date.now().toString().slice(-6)}`;
      const entryById = new Map(dueEntries.map((e) => [e.order.id, e]));
      const allOrderNumbers = dueEntries.map((e) => `#${e.order.orderNumber}`).join(', ');
      const cashByBranch = new Map<number, number>();
      const touchedIds: number[] = [];

      for (const alloc of allocationResult.allocations) {
        if (alloc.appliedAmountInr <= 0.01 && alloc.discountAdjustmentInr <= 0.01) continue;
        const entry = entryById.get(alloc.orderId);
        if (!entry) continue;
        const ord = entry.order;
        touchedIds.push(ord.id);

        if (alloc.appliedAmountInr > 0.01) {
          await db.insert(payments).values({
            tenantId,
            branchId: ord.branchId,
            orderId: ord.id,
            method: parsed.data.method,
            amountInr: alloc.appliedAmountInr,
            referenceNo: batchRef,
            status: 'completed',
            recordedByName: req.auth!.fullName,
          });
          if (parsed.data.method === 'cash') {
            cashByBranch.set(
              ord.branchId,
              roundInr((cashByBranch.get(ord.branchId) || 0) + alloc.appliedAmountInr)
            );
          }
        }

        const nextTotalInr = roundInr(Math.max(0, ord.totalInr - alloc.discountAdjustmentInr));
        const nextDiscountInr = roundInr(ord.discountInr + alloc.discountAdjustmentInr);
        const totalPaid = roundInr(entry.alreadyPaidInr + alloc.appliedAmountInr);
        const isFullyPaid = totalPaid >= nextTotalInr - 0.5;
        const nextPaymentStatus = isFullyPaid ? 'paid' : alloc.appliedAmountInr > 0 ? 'partial' : ord.paymentStatus;
        const becameFullyPaid = isFullyPaid && ord.paymentStatus !== 'paid';

        await db
          .update(orders)
          .set({
            discountInr: nextDiscountInr,
            totalInr: nextTotalInr,
            paymentStatus: nextPaymentStatus,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, ord.id));

        if (becameFullyPaid && ord.customerId) {
          await creditCustomerLoyalty(tenantId, ord.customerId, ord.id, ord.orderNumber, nextTotalInr);
        }

        const groupSuffix =
          dueEntries.length > 1
            ? ` (combined bill ${allOrderNumbers}, total ${parsed.data.method.toUpperCase()} ₹${enteredAmountInr})`
            : '';
        const paymentNote =
          alloc.discountAdjustmentInr > 0
            ? `Payment received via ${parsed.data.method.toUpperCase()} (₹${alloc.appliedAmountInr}) · ₹${alloc.discountAdjustmentInr} settlement discount applied${groupSuffix}`
            : `Payment received via ${parsed.data.method.toUpperCase()} (₹${alloc.appliedAmountInr})${groupSuffix}`;

        await db.insert(orderStatusHistory).values({
          tenantId,
          orderId: ord.id,
          fromStatus: ord.status,
          toStatus: ord.status,
          changedByName: req.auth!.fullName,
          note: paymentNote,
        });
      }

      // Record cash sales once per branch open shift
      for (const [branchId, branchCash] of cashByBranch.entries()) {
        if (branchCash <= 0.01) continue;
        const [openShift] = await db
          .select()
          .from(cashRegisterShifts)
          .where(
            and(
              eq(cashRegisterShifts.tenantId, tenantId),
              eq(cashRegisterShifts.branchId, branchId),
              eq(cashRegisterShifts.status, 'open')
            )
          );
        if (openShift) {
          const nextSales = roundInr(openShift.cashSalesInr + branchCash);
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

      await recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action:
          allocationResult.totalDiscountInr > 0
            ? 'COMBINED_PAYMENT_DISCOUNT_APPLIED'
            : 'COMBINED_PAYMENT_RECORDED',
        entityType: 'order',
        entityId: dueEntries[0].order.id,
        amountInr: enteredAmountInr,
        req,
        meta: {
          orderIds: touchedIds,
          orderNumbers: dueEntries.map((e) => e.order.orderNumber),
          method: parsed.data.method.toUpperCase(),
          batchRef,
          enteredAmountInr,
          totalDiscountInr: allocationResult.totalDiscountInr,
        },
        details: `Combined payment via ${parsed.data.method.toUpperCase()} (₹${enteredAmountInr}) across ${allOrderNumbers}${
          allocationResult.totalDiscountInr > 0
            ? ` · ₹${allocationResult.totalDiscountInr} counter discount`
            : ''
        }`,
      });

      const freshRows = await db
        .select()
        .from(orders)
        .where(and(eq(orders.tenantId, tenantId), inArray(orders.id, touchedIds)));
      const hydrated = await hydrateOrders(freshRows, tenantId);
      for (const ord of hydrated) {
        emitTenantEvent(tenantId, 'order:updated', ord);
        emitOrderRoomEvent(ord.orderNumber, 'order:updated', ord);
      }

      res.json({
        orders: hydrated,
        totalCollectedInr: allocationResult.totalAppliedInr,
        totalDiscountInr: allocationResult.totalDiscountInr,
        batchRef,
      });
    } catch (error) {
      console.error('Combined payment failed:', error);
      res.status(500).json({ error: 'Failed to record combined payment.' });
    }
  }
);

// Record Payment (supports Split, Partial, and Discounted Full Settlement without changing order status)
operationsRouter.post(
  '/orders/:id/payments',
  requirePermission('payments:collect'),
  async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const orderId = Number(req.params.id);
    const schema = z.object({
      method: z.enum(['cash', 'upi', 'card', 'wallet']),
      amountInr: z.number().positive(),
      referenceNo: z.string().trim().max(80).optional(),
      completeOrder: z.boolean().optional(),
      settleWithDiscount: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid payment payload.' });

    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.status === 'new' || order.status === 'held') {
      return res.status(400).json({ error: 'Accept the order before collecting payment.' });
    }
    if (order.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot collect payment on a cancelled order.' });
    }

    const existingCompletedPayments = await db
      .select()
      .from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.status, 'completed')));
    const alreadyPaidInr = roundInr(
      existingCompletedPayments.reduce((s, p) => s + Math.max(0, Number(p.amountInr) || 0), 0)
    );
    const currentBalanceDueInr = roundInr(Math.max(0, order.totalInr - alreadyPaidInr));
    const enteredAmountInr = roundInr(parsed.data.amountInr);

    if (currentBalanceDueInr <= 0.01) {
      return res.status(400).json({ error: 'This order is already fully paid.' });
    }
    if (enteredAmountInr > currentBalanceDueInr + 0.5) {
      return res.status(400).json({
        error: `Amount (₹${enteredAmountInr}) exceeds remaining balance due (₹${currentBalanceDueInr}).`,
      });
    }

    const shortfallInr = roundInr(Math.max(0, currentBalanceDueInr - enteredAmountInr));
    const discountAdjustmentInr =
      parsed.data.settleWithDiscount && shortfallInr > 0.01 ? shortfallInr : 0;
    if (
      discountAdjustmentInr > 0.01 &&
      !userHasPermission(req.auth!.role, req.auth!.permissions, 'payments:refund')
    ) {
      return res.status(403).json({
        error: 'You do not have permission to apply settlement discounts.',
      });
    }
    const nextTotalInr = roundInr(Math.max(0, order.totalInr - discountAdjustmentInr));
    const nextDiscountInr = roundInr(order.discountInr + discountAdjustmentInr);

    await db.insert(payments).values({
      tenantId,
      branchId: order.branchId,
      orderId,
      method: parsed.data.method,
      amountInr: enteredAmountInr,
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
        const nextSales = roundInr(openShift.cashSalesInr + enteredAmountInr);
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

    const totalPaid = roundInr(alreadyPaidInr + enteredAmountInr);
    const isFullyPaid = totalPaid >= nextTotalInr - 0.5;
    const nextPaymentStatus = isFullyPaid ? 'paid' : 'partial';
    const becameFullyPaid = isFullyPaid && order.paymentStatus !== 'paid';

    // Strictly preserve existing order.status — payment success never auto-completes the order
    await db
      .update(orders)
      .set({
        discountInr: nextDiscountInr,
        totalInr: nextTotalInr,
        paymentStatus: nextPaymentStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));

    if (becameFullyPaid && order.customerId) {
      await creditCustomerLoyalty(tenantId, order.customerId, orderId, order.orderNumber, nextTotalInr);
    }

    const paymentNote =
      discountAdjustmentInr > 0
        ? `Payment received via ${parsed.data.method.toUpperCase()} (₹${enteredAmountInr}) · ₹${discountAdjustmentInr} settlement discount applied (bill adjusted from ₹${order.totalInr} to ₹${nextTotalInr})`
        : `Payment received via ${parsed.data.method.toUpperCase()} (₹${enteredAmountInr})`;

    await db.insert(orderStatusHistory).values({
      tenantId,
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      changedByName: req.auth!.fullName,
      note: paymentNote,
    });

    await recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: discountAdjustmentInr > 0 ? 'PAYMENT_DISCOUNT_APPLIED' : 'PAYMENT_RECORDED',
      entityType: 'order',
      entityId: orderId,
      amountInr: discountAdjustmentInr > 0 ? discountAdjustmentInr : enteredAmountInr,
      req,
      meta: {
        orderNumber: order.orderNumber,
        method: parsed.data.method.toUpperCase(),
        enteredAmountInr,
        discountAdjustmentInr,
        beforeTotal: order.totalInr,
        afterTotal: nextTotalInr,
      },
      details: `${order.orderNumber} — ${paymentNote}`,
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

// Refund Order Payment (Requires payments:refund permission — Owner/Manager by default)
operationsRouter.post(
  '/orders/:id/refund',
  requirePermission('payments:refund'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const orderId = Number(req.params.id);
      if (!Number.isFinite(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Invalid order ID.' });
      }

      const refundPayloadSchema = z.object({
        reason: z.string().trim().max(240).optional(),
        refundMethod: z.enum(['wallet', 'cash', 'upi']).optional(),
        refundAmountInr: z.number().positive().optional(),
        referenceNo: z.string().trim().max(80).optional(),
      });
      const parsedBody = refundPayloadSchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'Invalid refund request payload.' });
      }

      const reason = parsedBody.data.reason || 'Authorized refund';
      const refundMethod: 'wallet' | 'cash' | 'upi' = parsedBody.data.refundMethod || 'cash';
      const refundReferenceNo =
        refundMethod === 'upi' ? (parsedBody.data.referenceNo || '').trim() : '';

      const [order] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId)));
      if (!order) return res.status(404).json({ error: 'Order not found.' });

      if (order.paymentStatus === 'refunded') {
        return res.status(400).json({ error: 'This order has already been refunded.' });
      }

      const completedPayments = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.orderId, orderId),
            eq(payments.tenantId, tenantId),
            eq(payments.status, 'completed')
          )
        );

      const totalPaidInr = roundInr(
        completedPayments.reduce((sum, p) => sum + Math.max(0, Number(p.amountInr) || 0), 0)
      );
      if (completedPayments.length === 0 || totalPaidInr <= 0) {
        return res.status(400).json({ error: 'No completed payment found to refund.' });
      }

      const requestedRefundInr =
        parsedBody.data.refundAmountInr !== undefined
          ? roundInr(parsedBody.data.refundAmountInr)
          : totalPaidInr;
      if (requestedRefundInr <= 0 || requestedRefundInr > totalPaidInr + 0.01) {
        return res.status(400).json({
          error: `Refund amount (₹${requestedRefundInr}) must be between ₹1 and ₹${totalPaidInr}.`,
        });
      }
      const actualRefundInr = roundInr(Math.min(totalPaidInr, requestedRefundInr));
      const retainedInr = roundInr(Math.max(0, totalPaidInr - actualRefundInr));

      // If refunding to Wallet, resolve customer record (by customerId or phone) BEFORE mutating payment rows
      let targetWalletCustomerId: number | null = null;
      if (refundMethod === 'wallet') {
        if (order.customerId) {
          const [cust] = await db
            .select({ id: customers.id })
            .from(customers)
            .where(and(eq(customers.id, order.customerId), eq(customers.tenantId, tenantId)));
          if (cust) targetWalletCustomerId = cust.id;
        }
        if (!targetWalletCustomerId && order.customerPhone && order.customerPhone.replace(/\D/g, '').length >= 7) {
          const cleanPhone = order.customerPhone.trim();
          const [matchedByPhone] = await db
            .select({ id: customers.id })
            .from(customers)
            .where(and(eq(customers.tenantId, tenantId), eq(customers.phone, cleanPhone)));
          if (matchedByPhone) {
            targetWalletCustomerId = matchedByPhone.id;
          } else {
            const [createdCustomer] = await db
              .insert(customers)
              .values({
                tenantId,
                fullName: order.customerName || 'Guest Customer',
                phone: cleanPhone,
                walletBalanceInr: 0,
              })
              .returning({ id: customers.id });
            targetWalletCustomerId = createdCustomer?.id ?? null;
          }
        }
        if (!targetWalletCustomerId) {
          return res.status(400).json({
            error: 'No customer profile or phone number is linked to this order for a Wallet refund. Please select Cash or UPI.',
          });
        }
      }

      await db
        .update(payments)
        .set({ status: 'refunded' })
        .where(
          and(
            eq(payments.orderId, orderId),
            eq(payments.tenantId, tenantId),
            eq(payments.status, 'completed')
          )
        );

      // Credit exact refunded amount to customer's wallet balance + ledger when refundMethod is 'wallet'
      let creditedWalletInr = 0;
      if (refundMethod === 'wallet' && targetWalletCustomerId) {
        const [creditedCustomer] = await db
          .update(customers)
          .set({
            walletBalanceInr: sql`ROUND((${customers.walletBalanceInr} + ${actualRefundInr})::numeric, 2)::double precision`,
          })
          .where(and(eq(customers.id, targetWalletCustomerId), eq(customers.tenantId, tenantId)))
          .returning();

        if (creditedCustomer) {
          creditedWalletInr = actualRefundInr;
          const balanceAfterInr = roundInr(
            Math.max(0, Number(creditedCustomer.walletBalanceInr || 0))
          );
          await db.insert(customerWalletTransactions).values({
            tenantId,
            customerId: targetWalletCustomerId,
            orderId,
            type: 'credit',
            amountInr: actualRefundInr,
            balanceAfterInr,
            description:
              retainedInr > 0
                ? `Refund ₹${actualRefundInr} of ₹${totalPaidInr} for order ${order.orderNumber} (₹${retainedInr} retained — ${reason})`
                : `Refund for order ${order.orderNumber} (${reason})`,
            performedByName: req.auth!.fullName,
          });
        }
      }

      await db
        .update(orders)
        .set({ paymentStatus: 'refunded', status: 'cancelled', updatedAt: new Date() })
        .where(eq(orders.id, orderId));

      // Release dining table if this was an active table order and no other active orders remain
      if (order.tableId) {
        const remainingOnTable = await db
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.tenantId, tenantId),
              eq(orders.tableId, order.tableId),
              ne(orders.status, 'completed'),
              ne(orders.status, 'cancelled')
            )
          );
        if (remainingOnTable.length === 0) {
          await db
            .update(diningTables)
            .set({ status: 'available', currentGuests: 0 })
            .where(and(eq(diningTables.id, order.tableId), eq(diningTables.tenantId, tenantId)));
          emitTenantEvent(tenantId, 'table:updated', { tableId: order.tableId });
        }
      }

      const methodLabel = refundMethod.toUpperCase();
      const refSuffix = refundReferenceNo ? ` (Ref: ${refundReferenceNo})` : '';
      const retainedSuffix = retainedInr > 0 ? ` · ₹${retainedInr} retained` : '';
      const amountLabel =
        retainedInr > 0 ? `₹${actualRefundInr} of ₹${totalPaidInr}` : `₹${actualRefundInr}`;
      const refundNote =
        creditedWalletInr > 0
          ? `Refunded ${amountLabel} to Customer WALLET${retainedSuffix}: ${reason}`
          : `Refunded ${amountLabel} via ${methodLabel}${refSuffix}${retainedSuffix}: ${reason}`;

      await db.insert(orderStatusHistory).values({
        tenantId,
        orderId,
        fromStatus: order.status,
        toStatus: 'cancelled',
        changedByName: req.auth!.fullName,
        note: refundNote,
      });

      await recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'ORDER_REFUNDED',
        entityType: 'order',
        entityId: orderId,
        amountInr: actualRefundInr,
        req,
        meta: {
          orderNumber: order.orderNumber,
          refundMethod: methodLabel,
          refundAmountInr: actualRefundInr,
          totalPaidInr,
          retainedInr,
          creditedWalletInr,
          reason,
          referenceNo: refundReferenceNo || '',
        },
        details: `${order.orderNumber} — ${refundNote}`,
      });

      const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId));
      const [hydrated] = await hydrateOrders([fresh], tenantId);
      emitTenantEvent(tenantId, 'order:updated', hydrated);
      emitOrderRoomEvent(fresh.orderNumber, 'order:updated', hydrated);
      res.json({
        ...hydrated,
        refundMethod,
        refundAmountInr: actualRefundInr,
        retainedInr,
        creditedWalletInr,
      });
    } catch (error) {
      console.error('Refund failed:', error);
      res.status(500).json({ error: 'Failed to process refund.' });
    }
  }
);

// Transfer Order Between Tables
operationsRouter.post('/orders/:id/transfer-table', async (req: AuthedRequest, res) => {
  try {
    if (
      !userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
        'tables:view',
        'tables:manage',
        'orders:accept',
        'waiter:serve',
      ])
    ) {
      return res.status(403).json({ error: 'You do not have permission to move orders between tables.' });
    }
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

    void recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'TABLE_TRANSFERRED',
      entityType: 'order',
      entityId: orderId,
      amountInr: order.totalInr,
      req,
      meta: {
        orderNumber: order.orderNumber,
        fromTableId: oldTableId ?? null,
        toTable: targetTable.tableNumber,
        totalInr: order.totalInr,
      },
      details: `Moved ${order.orderNumber} (₹${order.totalInr}) from table #${oldTableId ?? 'none'} to Table ${targetTable.tableNumber}`,
    });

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

operationsRouter.post('/table-zones', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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

operationsRouter.patch('/table-zones/:id', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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

operationsRouter.delete('/table-zones/:id', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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

operationsRouter.post('/tables', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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

    const tableFeatureCheck = await enforcePlanFeature(tenantId, 'tablesFloorPlan');
    if (!tableFeatureCheck.ok) {
      return res.status(tableFeatureCheck.status).json({ error: tableFeatureCheck.error });
    }
    const existingTableCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(diningTables)
      .where(eq(diningTables.tenantId, tenantId));
    const tableLimitCheck = await enforcePlanLimit({
      tenantId,
      limitKey: 'maxTables',
      currentCount: existingTableCountRows[0]?.count ?? 0,
      resourceLabel: 'dining tables',
    });
    if (!tableLimitCheck.ok) {
      return res.status(tableLimitCheck.status).json({ error: tableLimitCheck.error });
    }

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

operationsRouter.patch('/tables/:id', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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

operationsRouter.delete('/tables/:id', requirePermission('tables:manage'), async (req: AuthedRequest, res) => {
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
    if (
      !userHasAnyPermission(req.auth!.role, req.auth!.permissions, [
        'tables:view',
        'tables:manage',
        'tables:clean',
        'waiter:serve',
      ])
    ) {
      return res.status(403).json({ error: 'You do not have permission to update table status.' });
    }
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

    if (parsed.data.status === 'available') {
      const openTasks = await db
        .select()
        .from(staffTasks)
        .where(
          and(
            eq(staffTasks.tenantId, tenantId),
            eq(staffTasks.tableId, tableId),
            eq(staffTasks.category, 'table_cleaning'),
            inArray(staffTasks.status, ['pending', 'in_progress'])
          )
        );
      for (const t of openTasks) {
        const [closedTask] = await db
          .update(staffTasks)
          .set({
            status: 'completed',
            checklistJson: (t.checklistJson || []).map((c) => ({ ...c, done: true })),
            completedAt: new Date(),
          })
          .where(eq(staffTasks.id, t.id))
          .returning();
        if (closedTask) {
          emitTenantEvent(tenantId, 'task:updated', closedTask);
        }
      }
    }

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

operationsRouter.post(
  '/reservations',
  requireAnyPermission(['tables:view', 'tables:manage', 'orders:place', 'orders:accept', 'waiter:serve']),
  async (req: AuthedRequest, res) => {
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

operationsRouter.patch(
  '/reservations/:id/status',
  requireAnyPermission(['tables:view', 'tables:manage', 'orders:place', 'orders:accept', 'waiter:serve']),
  async (req: AuthedRequest, res) => {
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

// ---------- PHONEPE SOUNDBOX REAL HUMAN VOICE TTS ----------
operationsRouter.post('/tts/order-alert', async (req: AuthedRequest, res) => {
  try {
    if (!req.auth?.tenantId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const schema = z.object({
      text: z.string().trim().min(2).max(240),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid announcement text is required.' });
    }

    const { wavBuffer, mimeType, cached } = await synthesizeSoundboxVoice(parsed.data.text);
    res.setHeader('Content-Type', mimeType || 'audio/wav');
    res.setHeader('Content-Length', String(wavBuffer.length));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Soundbox-Cache', cached ? 'hit' : 'miss');
    return res.status(200).send(wavBuffer);
  } catch (error) {
    console.error('Soundbox TTS generation failed:', error);
    const msg = error instanceof Error ? error.message : 'Failed to generate voice alert.';
    return res.status(502).json({ error: msg });
  }
});

// ---------- POS HELPERS: COUPONS & CUSTOMER PHONE LOOKUP ----------

operationsRouter.get('/pos/coupons', async (req: AuthedRequest, res) => {
  try {
    if (!req.auth?.tenantId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const tenantId = req.auth.tenantId;
    const rawBranchId = req.query.branchId ? Number(req.query.branchId) : null;
    const branchId = rawBranchId && Number.isInteger(rawBranchId) && rawBranchId > 0 ? rawBranchId : null;

    const rows = await db
      .select({
        id: coupons.id,
        branchId: coupons.branchId,
        code: coupons.code,
        title: coupons.title,
        discountType: coupons.discountType,
        discountValue: coupons.discountValue,
        minOrderInr: coupons.minOrderInr,
        maxOrderInr: coupons.maxOrderInr,
        maxDiscountInr: coupons.maxDiscountInr,
        usageLimit: coupons.usageLimit,
        usageCount: coupons.usageCount,
        perUserLimit: coupons.perUserLimit,
        rewardMode: coupons.rewardMode,
        isActive: coupons.isActive,
        expiresAt: coupons.expiresAt,
      })
      .from(coupons)
      .where(and(eq(coupons.tenantId, tenantId), eq(coupons.isActive, true)))
      .orderBy(desc(coupons.createdAt));

    const todayStr = new Date().toISOString().slice(0, 10);
    const filtered = rows.filter((c) => {
      if (branchId && c.branchId && c.branchId !== branchId) return false;
      if (c.expiresAt && c.expiresAt < todayStr) return false;
      if (c.usageLimit > 0 && c.usageCount >= c.usageLimit) return false;
      return true;
    });

    return res.json(filtered);
  } catch (error) {
    console.error('POS coupons load failed:', error);
    return res.status(500).json({ error: 'Failed to load coupons.' });
  }
});

operationsRouter.post('/pos/coupons/validate', async (req: AuthedRequest, res) => {
  try {
    if (!req.auth?.tenantId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const tenantId = req.auth.tenantId;
    const schema = z.object({
      code: z.string().trim().min(1, 'Enter a coupon code.').max(40),
      subtotalInr: z.number().min(0),
      branchId: z.number().int().positive().nullable().optional(),
      customerId: z.number().int().positive().nullable().optional(),
      customerPhone: z.string().trim().max(30).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        valid: false,
        reason: parsed.error.issues[0]?.message || 'Enter a valid coupon code.',
      });
    }

    const codeUpper = parsed.data.code.toUpperCase();
    const [foundCoupon] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.tenantId, tenantId), eq(coupons.code, codeUpper)))
      .limit(1);

    if (!foundCoupon) {
      return res.json({
        valid: false,
        reason: `Coupon "${codeUpper}" not found.`,
      });
    }

    if (parsed.data.branchId && foundCoupon.branchId && foundCoupon.branchId !== parsed.data.branchId) {
      return res.json({
        valid: false,
        reason: `Coupon "${codeUpper}" is not valid for this branch.`,
      });
    }

    const check = calculateCouponDiscount(parsed.data.subtotalInr, {
      discountType: foundCoupon.discountType as 'percentage' | 'fixed',
      discountValue: foundCoupon.discountValue,
      minOrderInr: foundCoupon.minOrderInr,
      maxOrderInr: foundCoupon.maxOrderInr ?? null,
      maxDiscountInr: foundCoupon.maxDiscountInr,
      isActive: foundCoupon.isActive,
      usageLimit: foundCoupon.usageLimit,
      usageCount: foundCoupon.usageCount,
      perUserLimit: foundCoupon.perUserLimit ?? 0,
      rewardMode:
        foundCoupon.rewardMode === 'wallet_cashback' ? 'wallet_cashback' : 'direct_discount',
      expiresAt: foundCoupon.expiresAt,
    });

    if (!check.valid) {
      return res.json({
        valid: false,
        reason: check.reason || 'Coupon cannot be applied.',
      });
    }

    const hasCustomer =
      Boolean(parsed.data.customerId) ||
      Boolean(parsed.data.customerPhone && parsed.data.customerPhone.replace(/\D/g, '').length >= 6);

    if (foundCoupon.rewardMode === 'wallet_cashback' && !hasCustomer) {
      return res.json({
        valid: false,
        reason: `Coupon "${codeUpper}" gives wallet cashback. Add customer mobile number first.`,
      });
    }

    const perUserCap = Number(foundCoupon.perUserLimit || 0);
    if (perUserCap > 0 && hasCustomer) {
      const normalizedPhone = (parsed.data.customerPhone || '').trim();
      const matchCond = parsed.data.customerId
        ? normalizedPhone
          ? or(eq(orders.customerId, parsed.data.customerId), eq(orders.customerPhone, normalizedPhone))
          : eq(orders.customerId, parsed.data.customerId)
        : normalizedPhone.length >= 6
        ? eq(orders.customerPhone, normalizedPhone)
        : null;

      if (matchCond) {
        const [usageRow] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(orders)
          .where(
            and(
              eq(orders.tenantId, tenantId),
              eq(orders.couponCode, codeUpper),
              ne(orders.status, 'cancelled'),
              matchCond
            )
          );
        const priorUses = Number(usageRow?.count || 0);
        if (priorUses >= perUserCap) {
          return res.json({
            valid: false,
            reason:
              perUserCap === 1
                ? `Coupon "${codeUpper}" can only be used once per customer.`
                : `Usage limit reached (${perUserCap}× per customer) for "${codeUpper}".`,
          });
        }
      }
    }

    const rewardMode =
      foundCoupon.rewardMode === 'wallet_cashback' ? 'wallet_cashback' : 'direct_discount';
    return res.json({
      valid: true,
      discountInr: rewardMode === 'direct_discount' ? check.discountInr : 0,
      cashbackInr: rewardMode === 'wallet_cashback' ? check.discountInr : 0,
      rewardMode,
      coupon: {
        id: foundCoupon.id,
        branchId: foundCoupon.branchId,
        code: foundCoupon.code,
        title: foundCoupon.title,
        discountType: foundCoupon.discountType,
        discountValue: foundCoupon.discountValue,
        minOrderInr: foundCoupon.minOrderInr,
        maxOrderInr: foundCoupon.maxOrderInr,
        maxDiscountInr: foundCoupon.maxDiscountInr,
        usageLimit: foundCoupon.usageLimit,
        usageCount: foundCoupon.usageCount,
        perUserLimit: foundCoupon.perUserLimit,
        rewardMode: foundCoupon.rewardMode,
        isActive: foundCoupon.isActive,
        expiresAt: foundCoupon.expiresAt,
      },
    });
  } catch (error) {
    console.error('POS coupon validation failed:', error);
    return res.status(500).json({ valid: false, reason: 'Could not validate coupon right now.' });
  }
});

operationsRouter.get('/pos/customers/lookup', async (req: AuthedRequest, res) => {
  try {
    if (!req.auth?.tenantId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const tenantId = req.auth.tenantId;
    const rawPhone = String(req.query.phone || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 6) {
      return res.json({ found: false, customer: null });
    }

    const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

    // Match exact phone OR normalized digit suffix within tenant scope
    const rows = await db
      .select({
        id: customers.id,
        fullName: customers.fullName,
        phone: customers.phone,
        email: customers.email,
        walletBalanceInr: customers.walletBalanceInr,
        loyaltyPoints: customers.loyaltyPoints,
        totalSpentInr: customers.totalSpentInr,
        orderCount: customers.orderCount,
        membershipTier: customers.membershipTier,
        preferences: customers.preferences,
        birthday: customers.birthday,
        accessStatus: customers.accessStatus,
      })
      .from(customers)
      .where(
        and(
          eq(customers.tenantId, tenantId),
          or(
            eq(customers.phone, rawPhone),
            sql`right(regexp_replace(${customers.phone}, '[^0-9]', '', 'g'), ${last10.length}) = ${last10}`
          )
        )
      )
      .orderBy(desc(customers.orderCount), desc(customers.id))
      .limit(1);

    const match = rows[0];
    if (!match) {
      return res.json({ found: false, customer: null });
    }

    const [latestOrder] = await db
      .select({
        createdAt: orders.createdAt,
        totalInr: orders.totalInr,
      })
      .from(orders)
      .where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, match.id)))
      .orderBy(desc(orders.createdAt))
      .limit(1);

    return res.json({
      found: true,
      customer: {
        id: match.id,
        fullName: match.fullName,
        phone: match.phone,
        email: match.email,
        walletBalanceInr: roundInr(Number(match.walletBalanceInr || 0)),
        loyaltyPoints: Number(match.loyaltyPoints || 0),
        totalSpentInr: roundInr(Number(match.totalSpentInr || 0)),
        orderCount: Number(match.orderCount || 0),
        membershipTier: match.membershipTier || 'Bronze',
        preferences: match.preferences || '',
        birthday: match.birthday || '',
        accessStatus: match.accessStatus || 'active',
        lastOrderAt: latestOrder?.createdAt ? new Date(latestOrder.createdAt).toISOString() : null,
        lastOrderTotalInr: latestOrder?.totalInr != null ? roundInr(Number(latestOrder.totalInr)) : null,
      },
    });
  } catch (error) {
    console.error('POS customer lookup failed:', error);
    return res.status(500).json({ error: 'Failed to look up customer.' });
  }
});


