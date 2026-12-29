import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIONABLE_ORDER_STATUS_OPTIONS,
  PAYMENT_STATUS_FILTER_OPTIONS,
  allocateCombinedPayment,
  canCollectOrderPayment,
  canDeleteOrders,
  canPrintOrderInvoice,
  canRefundOrder,
  canRefundRole,
  canRefundToWallet,
  computeEditedOrderTotals,
  computeOrdersSummaryMetrics,
  computePaymentSettlement,
  computeRefundBreakdown,
  filterAndSearchOrders,
  filterOrdersForDateView,
  findRelatedPayableOrders,
  formatElapsedDurationCompact,
  formatPaymentStatusLabel,
  getCancelledItemDetailsMap,
  getInvoicePayableQrAmount,
  getOrderPartialCancellationSummary,
  getOrderWalletRefundAmount,
  getOverdueUnpaidOrderInfo,
  isCarriedOverActiveOrder,
  isOrderStatusLocked,
  parseCancelledItemHistoryNote,
  resolveDefaultRefundMethod,
  resolveLocalDateRangeBounds,
  shouldShowInlineRefundButton,
  splitIncomingNewOrders,
} from './orders-helpers';
import type { OrderRecord } from '../types/restaurant';

function makeOrder(overrides: Partial<OrderRecord>): OrderRecord {
  return {
    id: 1,
    tenantId: 1,
    branchId: 1,
    orderNumber: 'ORD-3001',
    orderType: 'dine_in',
    tableId: 1,
    tableNumber: 'T-01',
    tableZone: 'Main',
    customerId: null,
    customerName: 'Arjun Sen',
    customerPhone: '9830012345',
    deliveryAddress: '',
    deliveryInstructions: '',
    status: 'preparing',
    priority: 'normal',
    subtotalInr: 500,
    discountInr: 0,
    couponCode: '',
    loyaltyPointsUsed: 0,
    taxInr: 25,
    serviceChargeInr: 0,
    deliveryChargeInr: 0,
    totalInr: 525,
    paymentStatus: 'unpaid',
    paidInr: 0,
    balanceDueInr: 525,
    notes: '',
    inventoryDeducted: false,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    items: [
      {
        id: 10,
        orderId: 1,
        menuItemId: 100,
        itemName: 'Mutton Dum Biryani',
        variantName: 'Full',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 500,
        lineTotalInr: 500,
        specialInstructions: '',
        kitchenStatus: 'preparing',
      },
    ],
    payments: [],
    statusHistory: [],
    ...overrides,
  };
}

test('computeEditedOrderTotals accurately calculates subtotal, discount, GST, charges, and balance', () => {
  const result = computeEditedOrderTotals({
    items: [
      { quantity: 2, unitPriceInr: 300, addonsJson: [{ name: 'Extra Cheese', price: 40 }] },
      { quantity: 1, unitPriceInr: 120 },
    ],
    discountInr: 50,
    deliveryChargeInr: 40,
    serviceChargeInr: 0,
    taxRatePercent: 5,
    paidInr: 300,
  });

  // 2*(300+40) + 120 = 800 subtotal; 800 - 50 = 750 taxable; 5% GST = 37.5; + 40 delivery = 827.5
  assert.equal(result.subtotalInr, 800);
  assert.equal(result.discountInr, 50);
  assert.equal(result.taxInr, 37.5);
  assert.equal(result.totalInr, 827.5);
  assert.equal(result.balanceDueInr, 527.5);

  const inclusive = computeEditedOrderTotals({
    items: [{ quantity: 1, unitPriceInr: 420 }],
    discountInr: 0,
    deliveryChargeInr: 0,
    serviceChargeInr: 0,
    taxRatePercent: 5,
    taxInclusive: true,
    paidInr: 0,
  });
  assert.equal(inclusive.taxInr, 20);
  assert.equal(inclusive.totalInr, 420);
});

test('filterAndSearchOrders filters cleanly by status tab, order type, payment status, and dish/customer query', () => {
  const list = [
    makeOrder({ id: 1, orderNumber: 'ORD-101', status: 'preparing', orderType: 'dine_in', paymentStatus: 'unpaid' }),
    makeOrder({ id: 2, orderNumber: 'ORD-102', status: 'completed', orderType: 'delivery', paymentStatus: 'paid', customerName: 'Priya Das' }),
    makeOrder({ id: 3, orderNumber: 'ORD-103', status: 'cancelled', orderType: 'takeaway', paymentStatus: 'refunded' }),
  ];

  assert.deepEqual(
    filterAndSearchOrders(list, { statusTab: 'preparing', orderType: 'all', paymentStatus: 'all', searchQuery: '' }).map((o) => o.id),
    [1]
  );
  assert.deepEqual(
    filterAndSearchOrders(list, { statusTab: 'completed', orderType: 'delivery', paymentStatus: 'paid', searchQuery: 'priya' }).map((o) => o.id),
    [2]
  );
  assert.deepEqual(
    filterAndSearchOrders(list, { statusTab: 'all', orderType: 'all', paymentStatus: 'all', searchQuery: 'biryani' }).map((o) => o.id),
    [1, 2, 3]
  );
  assert.deepEqual(
    filterAndSearchOrders(null, { statusTab: 'all', orderType: 'all', paymentStatus: 'all', searchQuery: '' }),
    []
  );
});

test('computeOrdersSummaryMetrics excludes cancelled orders from revenue and unpaid totals', () => {
  const summary = computeOrdersSummaryMetrics([
    makeOrder({ id: 1, status: 'completed', totalInr: 800, paymentStatus: 'paid', balanceDueInr: 0 }),
    makeOrder({ id: 2, status: 'preparing', totalInr: 450, paymentStatus: 'unpaid', balanceDueInr: 450 }),
    makeOrder({ id: 3, status: 'cancelled', totalInr: 999, paymentStatus: 'unpaid', balanceDueInr: 999 }),
  ]);

  assert.equal(summary.totalOrders, 3);
  assert.equal(summary.grossRevenueInr, 1250);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.unpaidBalanceInr, 450);
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.cancelledCount, 1);
});

test('canDeleteOrders restricts permanent deletion to owner, manager, and super_admin', () => {
  assert.equal(canDeleteOrders('owner'), true);
  assert.equal(canDeleteOrders('manager'), true);
  assert.equal(canDeleteOrders('super_admin'), true);
  assert.equal(canDeleteOrders('cashier'), false);
  assert.equal(canDeleteOrders('waiter'), false);
  assert.equal(canDeleteOrders('chef'), false);
});

test('ACTIONABLE_ORDER_STATUS_OPTIONS excludes out_for_delivery and held', () => {
  const values = ACTIONABLE_ORDER_STATUS_OPTIONS.map((o) => o.value);
  assert.equal(values.includes('out_for_delivery'), false);
  assert.equal(values.includes('held'), false);
  assert.deepEqual(values, ['new', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled']);
});

test('splitIncomingNewOrders separates new orders cleanly from all other statuses', () => {
  const list = [
    makeOrder({ id: 10, status: 'new' }),
    makeOrder({ id: 11, status: 'served' }),
    makeOrder({ id: 12, status: 'new' }),
    makeOrder({ id: 13, status: 'completed' }),
  ];

  const { incomingNew, restOrders } = splitIncomingNewOrders(list);
  assert.deepEqual(incomingNew.map((o) => o.id), [10, 12]);
  assert.deepEqual(restOrders.map((o) => o.id), [11, 13]);
  assert.deepEqual(splitIncomingNewOrders(null), { incomingNew: [], restOrders: [] });
});

test('isOrderStatusLocked locks completed and cancelled orders while allowing active transitions', () => {
  assert.equal(isOrderStatusLocked('completed'), true);
  assert.equal(isOrderStatusLocked('cancelled'), true);
  assert.equal(isOrderStatusLocked('new'), false);
  assert.equal(isOrderStatusLocked('accepted'), false);
  assert.equal(isOrderStatusLocked('preparing'), false);
  assert.equal(isOrderStatusLocked('ready'), false);
  assert.equal(isOrderStatusLocked('served'), false);
});

test('canPrintOrderInvoice allows invoice printing for served and completed orders only', () => {
  assert.equal(canPrintOrderInvoice('served'), true);
  assert.equal(canPrintOrderInvoice('completed'), true);
  assert.equal(canPrintOrderInvoice('new'), false);
  assert.equal(canPrintOrderInvoice('accepted'), false);
  assert.equal(canPrintOrderInvoice('preparing'), false);
  assert.equal(canPrintOrderInvoice('ready'), false);
  assert.equal(canPrintOrderInvoice('cancelled'), false);
});

test('getInvoicePayableQrAmount includes payable amount strictly on unpaid/partial served orders and excludes completed or already paid orders', () => {
  const servedUnpaid = makeOrder({
    status: 'served',
    paymentStatus: 'unpaid',
    totalInr: 418,
    balanceDueInr: 418,
  });
  const servedPartial = makeOrder({
    status: 'served',
    paymentStatus: 'partial',
    totalInr: 500,
    paidInr: 200,
    balanceDueInr: 300,
  });
  const servedUnpaidZeroDueFallback = makeOrder({
    status: 'served',
    paymentStatus: 'unpaid',
    totalInr: 418,
    balanceDueInr: 0,
  });
  const servedAlreadyPaid = makeOrder({
    status: 'served',
    paymentStatus: 'paid',
    totalInr: 418,
    paidInr: 418,
    balanceDueInr: 0,
  });
  const completedUnpaid = makeOrder({
    status: 'completed',
    paymentStatus: 'unpaid',
    totalInr: 418,
    balanceDueInr: 418,
  });
  const completedPaid = makeOrder({
    status: 'completed',
    paymentStatus: 'paid',
    totalInr: 418,
    paidInr: 418,
    balanceDueInr: 0,
  });

  assert.equal(getInvoicePayableQrAmount(servedUnpaid), 418);
  assert.equal(getInvoicePayableQrAmount(servedPartial), 300);
  assert.equal(getInvoicePayableQrAmount(servedUnpaidZeroDueFallback), 418);
  assert.equal(getInvoicePayableQrAmount(servedAlreadyPaid), 0);
  assert.equal(getInvoicePayableQrAmount(completedUnpaid), 0);
  assert.equal(getInvoicePayableQrAmount(completedPaid), 0);
  assert.equal(getInvoicePayableQrAmount(null), 0);
});

test('canRefundOrder permits refunding paid or partial orders even after completed, while blocking unpaid, already refunded, and unauthorized roles', () => {
  const paidCompleted = makeOrder({ status: 'completed', paymentStatus: 'paid', paidInr: 462 });
  const paidAccepted = makeOrder({ status: 'accepted', paymentStatus: 'paid', paidInr: 380 });
  const partialServed = makeOrder({ status: 'served', paymentStatus: 'partial', paidInr: 200 });
  const unpaidAccepted = makeOrder({ status: 'accepted', paymentStatus: 'unpaid', paidInr: 0 });
  const alreadyRefunded = makeOrder({ status: 'cancelled', paymentStatus: 'refunded', paidInr: 0 });

  assert.equal(canRefundOrder(paidCompleted, 'owner'), true);
  assert.equal(canRefundOrder(paidCompleted, 'manager'), true);
  assert.equal(canRefundOrder(paidCompleted, 'cashier'), true);
  assert.equal(canRefundOrder(paidCompleted, 'accountant'), true);
  assert.equal(canRefundOrder(paidAccepted, 'owner'), true);
  assert.equal(canRefundOrder(partialServed, 'owner'), true);

  assert.equal(canRefundOrder(paidCompleted, 'waiter'), false);
  assert.equal(canRefundOrder(paidCompleted, 'chef'), false);
  assert.equal(canRefundOrder(unpaidAccepted, 'owner'), false);
  assert.equal(canRefundOrder(alreadyRefunded, 'owner'), false);
});

test('getOrderWalletRefundAmount sums only completed wallet payments', () => {
  const ord = makeOrder({
    payments: [
      { id: 1, orderId: 1, method: 'wallet', amountInr: 150, referenceNo: 'WAL-1', status: 'completed', recordedByName: 'Wallet', createdAt: '2026-12-15T00:00:00Z' },
      { id: 2, orderId: 1, method: 'cash', amountInr: 312, referenceNo: '', status: 'completed', recordedByName: 'Cashier', createdAt: '2026-12-15T00:00:00Z' },
      { id: 3, orderId: 1, method: 'wallet', amountInr: 50, referenceNo: 'WAL-2', status: 'refunded', recordedByName: 'Wallet', createdAt: '2026-12-15T00:00:00Z' },
    ],
  });
  assert.equal(getOrderWalletRefundAmount(ord), 150);
  assert.equal(getOrderWalletRefundAmount(null), 0);
});

test('canRefundToWallet requires customerId or valid customerPhone', () => {
  assert.equal(canRefundToWallet({ customerId: 5, customerPhone: '' }), true);
  assert.equal(canRefundToWallet({ customerId: null, customerPhone: '7872490719' }), true);
  assert.equal(canRefundToWallet({ customerId: null, customerPhone: '' }), false);
  assert.equal(canRefundToWallet({ customerId: null, customerPhone: '123' }), false);
  assert.equal(canRefundToWallet(null), false);
});

test('resolveDefaultRefundMethod selects matching method with safe fallback', () => {
  const walletOrder = makeOrder({
    customerId: 7,
    payments: [{ id: 1, orderId: 1, method: 'wallet', amountInr: 300, referenceNo: '', status: 'completed', recordedByName: 'Wallet', createdAt: '2026-12-15T00:00:00Z' }],
  });
  const upiOrder = makeOrder({
    payments: [{ id: 2, orderId: 1, method: 'upi', amountInr: 300, referenceNo: 'UTR1', status: 'completed', recordedByName: 'Cashier', createdAt: '2026-12-15T00:00:00Z' }],
  });
  const cashOrder = makeOrder({
    payments: [{ id: 3, orderId: 1, method: 'cash', amountInr: 300, referenceNo: '', status: 'completed', recordedByName: 'Cashier', createdAt: '2026-12-15T00:00:00Z' }],
  });
  const anonWalletOrder = makeOrder({
    customerId: null,
    customerPhone: '',
    payments: [{ id: 4, orderId: 1, method: 'wallet', amountInr: 300, referenceNo: '', status: 'completed', recordedByName: 'Wallet', createdAt: '2026-12-15T00:00:00Z' }],
  });

  assert.equal(resolveDefaultRefundMethod(walletOrder), 'wallet');
  assert.equal(resolveDefaultRefundMethod(upiOrder), 'upi');
  assert.equal(resolveDefaultRefundMethod(cashOrder), 'cash');
  assert.equal(resolveDefaultRefundMethod(anonWalletOrder), 'cash');
});

test('shouldShowInlineRefundButton shows outside Refund CTA strictly for cancelled orders that have paid amount', () => {
  const cancelledPaid = makeOrder({ status: 'cancelled', paymentStatus: 'paid', paidInr: 242 });
  const cancelledPartial = makeOrder({ status: 'cancelled', paymentStatus: 'partial', paidInr: 100 });
  const cancelledUnpaid = makeOrder({ status: 'cancelled', paymentStatus: 'unpaid', paidInr: 0 });
  const cancelledRefunded = makeOrder({ status: 'cancelled', paymentStatus: 'refunded', paidInr: 0 });
  const completedPaid = makeOrder({ status: 'completed', paymentStatus: 'paid', paidInr: 319 });

  assert.equal(shouldShowInlineRefundButton(cancelledPaid, 'owner'), true);
  assert.equal(shouldShowInlineRefundButton(cancelledPartial, 'cashier'), true);
  assert.equal(shouldShowInlineRefundButton(cancelledPaid, 'waiter'), false);
  assert.equal(shouldShowInlineRefundButton(cancelledUnpaid, 'owner'), false);
  assert.equal(shouldShowInlineRefundButton(cancelledRefunded, 'owner'), false);
  assert.equal(shouldShowInlineRefundButton(completedPaid, 'owner'), false);
});

test('computeRefundBreakdown validates partial/reduced refunds and computes retained amount accurately', () => {
  const partial = computeRefundBreakdown({ paidInr: 100, enteredRefundInr: 90 });
  assert.equal(partial.valid, true);
  assert.equal(partial.refundAmountInr, 90);
  assert.equal(partial.retainedAmountInr, 10);

  const full = computeRefundBreakdown({ paidInr: 242, enteredRefundInr: 242 });
  assert.equal(full.valid, true);
  assert.equal(full.refundAmountInr, 242);
  assert.equal(full.retainedAmountInr, 0);

  assert.equal(computeRefundBreakdown({ paidInr: 100, enteredRefundInr: 120 }).valid, false);
  assert.equal(computeRefundBreakdown({ paidInr: 100, enteredRefundInr: 0 }).valid, false);
});

test('computePaymentSettlement supports discounted full settlement (e.g. ₹950 on ₹1000 bill) and partial payments', () => {
  const discountedFull = computePaymentSettlement({
    balanceDueInr: 1000,
    enteredAmountInr: 950,
    settleWithDiscount: true,
  });
  assert.equal(discountedFull.valid, true);
  assert.equal(discountedFull.payableInr, 950);
  assert.equal(discountedFull.discountAdjustmentInr, 50);
  assert.equal(discountedFull.remainingBalanceInr, 0);
  assert.equal(discountedFull.resultingPaymentStatus, 'paid');

  const partial = computePaymentSettlement({
    balanceDueInr: 1000,
    enteredAmountInr: 950,
    settleWithDiscount: false,
  });
  assert.equal(partial.valid, true);
  assert.equal(partial.payableInr, 950);
  assert.equal(partial.discountAdjustmentInr, 0);
  assert.equal(partial.remainingBalanceInr, 50);
  assert.equal(partial.resultingPaymentStatus, 'partial');

  assert.equal(
    computePaymentSettlement({ balanceDueInr: 1000, enteredAmountInr: 1100, settleWithDiscount: true }).valid,
    false
  );
  assert.equal(
    computePaymentSettlement({ balanceDueInr: 1000, enteredAmountInr: 0, settleWithDiscount: true }).valid,
    false
  );
});

test('formatPaymentStatusLabel and PAYMENT_STATUS_FILTER_OPTIONS display clear Partly Paid label', () => {
  assert.equal(formatPaymentStatusLabel('paid'), 'Paid');
  assert.equal(formatPaymentStatusLabel('partial'), 'Partly Paid');
  assert.equal(formatPaymentStatusLabel('unpaid'), 'Unpaid');
  assert.equal(formatPaymentStatusLabel('refunded'), 'Refunded');

  const partialOpt = PAYMENT_STATUS_FILTER_OPTIONS.find((o) => o.value === 'partial');
  assert.equal(partialOpt?.label, 'Partly Paid');
});

test('canCollectOrderPayment blocks new, held, and cancelled orders while allowing accepted and active stages', () => {
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'new', paymentStatus: 'unpaid', balanceDueInr: 423.5 })),
    false
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'held', paymentStatus: 'unpaid', balanceDueInr: 423.5 })),
    false
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'cancelled', paymentStatus: 'unpaid', balanceDueInr: 423.5 })),
    false
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'accepted', paymentStatus: 'unpaid', balanceDueInr: 423.5 })),
    true
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'preparing', paymentStatus: 'partial', balanceDueInr: 120 })),
    true
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'served', paymentStatus: 'unpaid', balanceDueInr: 423.5 })),
    true
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'accepted', paymentStatus: 'paid', balanceDueInr: 0 })),
    false
  );
  assert.equal(
    canCollectOrderPayment(makeOrder({ status: 'served', paymentStatus: 'refunded', balanceDueInr: 423.5 })),
    false
  );
});

test('parseCancelledItemHistoryNote and getCancelledItemDetailsMap extract exact reason, actor, 86 flag, and handle duplicate dishes', () => {
  const parsed = parseCancelledItemHistoryNote({
    note: 'Item unavailable: 1× Hyderabadi Chicken Dum Biryani — Ingredient finished (₹465 removed) · Refund due: ₹200 · Menu marked Out of Stock',
    changedByName: 'Chef Arjun',
    createdAt: '2026-12-25T06:20:00.000Z',
  });
  assert.ok(parsed);
  assert.equal(parsed.quantity, 1);
  assert.equal(parsed.itemName, 'Hyderabadi Chicken Dum Biryani');
  assert.equal(parsed.reason, 'Ingredient finished');
  assert.equal(parsed.removedAmountInr, 465);
  assert.equal(parsed.markedMenuOutOfStock, true);
  assert.equal(parsed.changedByName, 'Chef Arjun');

  const order = makeOrder({
    status: 'ready',
    totalInr: 834.75,
    paidInr: 1000,
    paymentStatus: 'paid',
    items: [
      {
        id: 10,
        orderId: 1,
        menuItemId: 1,
        itemName: 'Hyderabadi Chicken Dum Biryani',
        variantName: 'Solo Handi',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 465,
        lineTotalInr: 465,
        specialInstructions: '',
        kitchenStatus: 'cancelled',
      },
      {
        id: 11,
        orderId: 1,
        menuItemId: 2,
        itemName: 'Ghee Roast Masala Dosa',
        variantName: 'Classic',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 245,
        lineTotalInr: 245,
        specialInstructions: '',
        kitchenStatus: 'ready',
      },
      {
        id: 12,
        orderId: 1,
        menuItemId: 1,
        itemName: 'Hyderabadi Chicken Dum Biryani',
        variantName: 'Solo Handi',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 465,
        lineTotalInr: 465,
        specialInstructions: '',
        kitchenStatus: 'cancelled',
      },
    ],
    statusHistory: [
      {
        id: 2,
        fromStatus: 'preparing',
        toStatus: 'ready',
        changedByName: 'Chef Meera',
        note: 'Item unavailable: 1× Hyderabadi Chicken Dum Biryani — Equipment issue (₹465 removed)',
        createdAt: '2026-12-25T06:22:00.000Z',
      },
      {
        id: 1,
        fromStatus: 'preparing',
        toStatus: 'preparing',
        changedByName: 'Chef Arjun',
        note: 'Item unavailable: 1× Hyderabadi Chicken Dum Biryani — Out of stock (₹465 removed) · Menu marked Out of Stock',
        createdAt: '2026-12-25T06:20:00.000Z',
      },
    ],
  });

  const detailsMap = getCancelledItemDetailsMap(order);
  assert.equal(detailsMap.size, 2);
  assert.equal(detailsMap.get(10)?.reason, 'Equipment issue');
  assert.equal(detailsMap.get(10)?.changedByName, 'Chef Meera');
  assert.equal(detailsMap.get(12)?.reason, 'Out of stock');
  assert.equal(detailsMap.get(12)?.markedMenuOutOfStock, true);

  const summary = getOrderPartialCancellationSummary(order);
  assert.equal(summary.cancelledCount, 2);
  assert.equal(summary.totalQtyRemoved, 2);
  assert.equal(summary.removedAmountInr, 930);
  assert.equal(summary.refundDueInr, 165.25);
  assert.equal(summary.hasMenuOutOfStock, true);
});

test('order delete and refund helpers enforce payments:refund when permissions are supplied', () => {
  const paidCancelled = makeOrder({
    status: 'cancelled',
    paymentStatus: 'paid',
    paidInr: 500,
    totalInr: 500,
  });

  // Backwards-compatible role-only mode (no permissions argument)
  assert.equal(canDeleteOrders('manager'), true);
  assert.equal(canDeleteOrders('cashier'), false);
  assert.equal(canRefundRole('cashier'), true);

  // Permission-aware mode (matches backend enforcement 1:1)
  assert.equal(canRefundRole('cashier', []), false);
  assert.equal(canDeleteOrders('cashier', []), false);
  assert.equal(canRefundOrder(paidCancelled, 'cashier', []), false);
  assert.equal(shouldShowInlineRefundButton(paidCancelled, 'cashier', []), false);

  // Cashier explicitly granted payments:refund
  const elevatedCashier = ['__custom__', 'payments:collect', 'payments:refund'];
  assert.equal(canRefundRole('cashier', elevatedCashier), true);
  assert.equal(canDeleteOrders('cashier', elevatedCashier), true);
  assert.equal(canRefundOrder(paidCancelled, 'cashier', elevatedCashier), true);
  assert.equal(shouldShowInlineRefundButton(paidCancelled, 'cashier', elevatedCashier), true);

  // Manager with payments:refund revoked
  const restrictedManager = ['__custom__', 'orders:accept', 'payments:collect'];
  assert.equal(canRefundRole('manager', restrictedManager), false);
  assert.equal(canDeleteOrders('manager', restrictedManager), false);
  assert.equal(shouldShowInlineRefundButton(paidCancelled, 'manager', restrictedManager), false);

  // Owner always retains access regardless of stored permissions
  assert.equal(canRefundRole('owner', ['__custom__']), true);
  assert.equal(canDeleteOrders('owner', ['__custom__']), true);
});

test('midnight rollover keeps incomplete/non-cancelled orders visible on Today while resetting completed and cancelled into history', () => {
  const prevOpenLateNight = makeOrder({
    id: 101,
    orderNumber: 'ORD-1150PM',
    status: 'served',
    paymentStatus: 'unpaid',
    createdAt: new Date(2026, 11, 27, 23, 50, 0).toISOString(),
  });
  const prevCompleted = makeOrder({
    id: 102,
    orderNumber: 'ORD-1115PM-DONE',
    status: 'completed',
    paymentStatus: 'paid',
    createdAt: new Date(2026, 11, 27, 23, 15, 0).toISOString(),
  });
  const prevCancelled = makeOrder({
    id: 103,
    orderNumber: 'ORD-1040PM-CANCEL',
    status: 'cancelled',
    paymentStatus: 'unpaid',
    createdAt: new Date(2026, 11, 27, 22, 40, 0).toISOString(),
  });
  const twoDaysAgoHeld = makeOrder({
    id: 104,
    orderNumber: 'ORD-OLD-OPEN',
    status: 'preparing',
    paymentStatus: 'partial',
    createdAt: new Date(2026, 11, 25, 20, 0, 0).toISOString(),
  });
  const todayCompleted = makeOrder({
    id: 105,
    orderNumber: 'ORD-1215AM-DONE',
    status: 'completed',
    paymentStatus: 'paid',
    createdAt: new Date(2026, 11, 28, 0, 15, 0).toISOString(),
  });

  const all = [prevOpenLateNight, prevCompleted, prevCancelled, twoDaysAgoHeld, todayCompleted];
  const todayBounds = resolveLocalDateRangeBounds('2026-12-28', '2026-12-28');
  const todayView = filterOrdersForDateView(all, {
    start: todayBounds.start,
    end: todayBounds.end,
    includeCarryOverActive: true,
  });

  assert.deepEqual(
    todayView.map((o) => o.id),
    [101, 104, 105]
  );
  assert.equal(isCarriedOverActiveOrder(prevOpenLateNight, todayBounds.start), true);
  assert.equal(isCarriedOverActiveOrder(twoDaysAgoHeld, todayBounds.start), true);
  assert.equal(isCarriedOverActiveOrder(prevCompleted, todayBounds.start), false);
  assert.equal(isCarriedOverActiveOrder(prevCancelled, todayBounds.start), false);
  assert.equal(isCarriedOverActiveOrder(todayCompleted, todayBounds.start), false);

  // Yesterday history filter strictly shows Dec 27 orders (never deletes or leaks Dec 28/25)
  const yesterdayBounds = resolveLocalDateRangeBounds('2026-12-27', '2026-12-27');
  const yesterdayView = filterOrdersForDateView(all, {
    start: yesterdayBounds.start,
    end: yesterdayBounds.end,
    includeCarryOverActive: false,
  });
  assert.deepEqual(
    yesterdayView.map((o) => o.id),
    [101, 102, 103]
  );

  // All Time filter returns every order preserved in database
  const allTimeView = filterOrdersForDateView(all, {
    start: null,
    end: null,
    includeCarryOverActive: false,
  });
  assert.equal(allTimeView.length, 5);
});

test('findRelatedPayableOrders groups same-table and same-customer unpaid bills without mixing strangers or walk-ins', () => {
  const chowmein = makeOrder({
    id: 1,
    orderNumber: 'ORD-101',
    orderType: 'dine_in',
    tableId: 5,
    tableNumber: 'Table 5',
    customerPhone: '',
    status: 'served',
    paymentStatus: 'unpaid',
    totalInr: 220,
    balanceDueInr: 220,
    createdAt: '2026-12-27T18:20:00.000Z',
  });
  const biryani = makeOrder({
    id: 2,
    orderNumber: 'ORD-102',
    orderType: 'qr_table',
    tableId: 5,
    tableNumber: '5',
    customerPhone: '+91 9876543210',
    status: 'accepted',
    paymentStatus: 'unpaid',
    totalInr: 350,
    balanceDueInr: 350,
    createdAt: '2026-12-27T18:30:00.000Z',
  });
  const alreadyPaidSameTable = makeOrder({
    id: 3,
    orderNumber: 'ORD-103',
    orderType: 'dine_in',
    tableId: 5,
    tableNumber: '5',
    status: 'served',
    paymentStatus: 'paid',
    balanceDueInr: 0,
  });
  const takeawaySamePhone = makeOrder({
    id: 4,
    orderNumber: 'ORD-104',
    orderType: 'takeaway',
    tableId: null,
    tableNumber: '',
    customerPhone: '9876543210',
    status: 'ready',
    paymentStatus: 'unpaid',
    totalInr: 180,
    balanceDueInr: 180,
    createdAt: '2026-12-27T18:40:00.000Z',
  });
  const otherTable = makeOrder({
    id: 5,
    orderNumber: 'ORD-105',
    orderType: 'dine_in',
    tableId: 9,
    tableNumber: 'Table 9',
    customerPhone: '9000011111',
    status: 'served',
    paymentStatus: 'unpaid',
    totalInr: 400,
    balanceDueInr: 400,
  });
  const anonWalkInA = makeOrder({
    id: 6,
    orderNumber: 'ORD-106',
    orderType: 'takeaway',
    tableId: null,
    tableNumber: '',
    customerId: null,
    customerPhone: '',
    status: 'ready',
    paymentStatus: 'unpaid',
    totalInr: 100,
    balanceDueInr: 100,
  });
  const anonWalkInB = makeOrder({
    id: 7,
    orderNumber: 'ORD-107',
    orderType: 'takeaway',
    tableId: null,
    tableNumber: '',
    customerId: null,
    customerPhone: '',
    status: 'ready',
    paymentStatus: 'unpaid',
    totalInr: 150,
    balanceDueInr: 150,
  });

  const pool = [chowmein, biryani, alreadyPaidSameTable, takeawaySamePhone, otherTable, anonWalkInA, anonWalkInB];

  // Clicking Pay on Chowmein finds Biryani (same table)
  assert.deepEqual(findRelatedPayableOrders(chowmein, pool).map((o) => o.id), [2]);
  // Clicking Pay on Biryani finds both Chowmein (same table) and Takeaway (same phone)
  assert.deepEqual(findRelatedPayableOrders(biryani, pool).map((o) => o.id), [1, 4]);
  // Anonymous walk-ins NEVER mix together
  assert.deepEqual(findRelatedPayableOrders(anonWalkInA, pool), []);
});

test('allocateCombinedPayment settles multiple orders FIFO with exact full, partial, and discounted splits', () => {
  const full = allocateCombinedPayment({
    orders: [
      { id: 1, balanceDueInr: 220 },
      { id: 2, balanceDueInr: 350 },
    ],
    enteredAmountInr: 570,
    settleWithDiscount: false,
  });
  assert.equal(full.totalDueInr, 570);
  assert.equal(full.totalAppliedInr, 570);
  assert.equal(full.totalDiscountInr, 0);
  assert.equal(full.allocations[0].resultingPaymentStatus, 'paid');
  assert.equal(full.allocations[1].resultingPaymentStatus, 'paid');

  const discounted = allocateCombinedPayment({
    orders: [
      { id: 1, balanceDueInr: 220 },
      { id: 2, balanceDueInr: 350 },
    ],
    enteredAmountInr: 550,
    settleWithDiscount: true,
  });
  assert.equal(discounted.totalAppliedInr, 550);
  assert.equal(discounted.totalDiscountInr, 20);
  assert.equal(discounted.allocations[0].appliedAmountInr, 220);
  assert.equal(discounted.allocations[0].resultingPaymentStatus, 'paid');
  assert.equal(discounted.allocations[1].appliedAmountInr, 330);
  assert.equal(discounted.allocations[1].discountAdjustmentInr, 20);
  assert.equal(discounted.allocations[1].resultingPaymentStatus, 'paid');

  const partial = allocateCombinedPayment({
    orders: [
      { id: 1, balanceDueInr: 220 },
      { id: 2, balanceDueInr: 350 },
    ],
    enteredAmountInr: 300,
    settleWithDiscount: false,
  });
  assert.equal(partial.totalAppliedInr, 300);
  assert.equal(partial.totalDiscountInr, 0);
  assert.equal(partial.allocations[0].resultingPaymentStatus, 'paid');
  assert.equal(partial.allocations[1].appliedAmountInr, 80);
  assert.equal(partial.allocations[1].resultingPaymentStatus, 'partial');
});

test('getOverdueUnpaidOrderInfo flags unpaid active orders exceeding 2x delivery/prep time (30 min -> 60 min)', () => {
  const now = new Date('2026-12-28T10:00:00.000Z').getTime();

  const at60Mins = makeOrder({
    status: 'served',
    paymentStatus: 'unpaid',
    balanceDueInr: 450,
    totalInr: 450,
    createdAt: new Date(now - 60 * 60_000).toISOString(),
  });
  const at61Mins = makeOrder({
    status: 'served',
    paymentStatus: 'unpaid',
    balanceDueInr: 450,
    totalInr: 450,
    createdAt: new Date(now - 61 * 60_000).toISOString(),
  });
  const paidOverdue = makeOrder({
    status: 'served',
    paymentStatus: 'paid',
    balanceDueInr: 0,
    paidInr: 450,
    totalInr: 450,
    createdAt: new Date(now - 120 * 60_000).toISOString(),
  });
  const completedUnpaid = makeOrder({
    status: 'completed',
    paymentStatus: 'unpaid',
    balanceDueInr: 450,
    totalInr: 450,
    createdAt: new Date(now - 120 * 60_000).toISOString(),
  });
  const slowDishAt75Mins = makeOrder({
    status: 'preparing',
    paymentStatus: 'partial',
    balanceDueInr: 200,
    totalInr: 500,
    createdAt: new Date(now - 75 * 60_000).toISOString(),
    items: [
      {
        id: 1,
        orderId: 1,
        menuItemId: 99,
        itemName: 'Slow Roast Lamb',
        variantName: '',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 500,
        lineTotalInr: 500,
        specialInstructions: '',
        kitchenStatus: 'preparing',
      },
    ],
  });

  const info60 = getOverdueUnpaidOrderInfo(at60Mins, { nowMs: now });
  assert.equal(info60.thresholdMins, 60);
  assert.equal(info60.isOverdueUnpaid, false);

  const info61 = getOverdueUnpaidOrderInfo(at61Mins, { nowMs: now });
  assert.equal(info61.isOverdueUnpaid, true);
  assert.equal(info61.elapsedMins, 61);

  assert.equal(getOverdueUnpaidOrderInfo(paidOverdue, { nowMs: now }).isOverdueUnpaid, false);
  assert.equal(getOverdueUnpaidOrderInfo(completedUnpaid, { nowMs: now }).isOverdueUnpaid, false);

  const prepMap = new Map<number, number>([[99, 40]]);
  const slowInfo = getOverdueUnpaidOrderInfo(slowDishAt75Mins, { nowMs: now, menuPrepTimeMap: prepMap });
  assert.equal(slowInfo.baseMins, 40);
  assert.equal(slowInfo.thresholdMins, 80);
  assert.equal(slowInfo.isOverdueUnpaid, false);

  assert.equal(formatElapsedDurationCompact(45), '45m');
  assert.equal(formatElapsedDurationCompact(65), '1h 5m');
  assert.equal(formatElapsedDurationCompact(1500), '1d 1h');
});


