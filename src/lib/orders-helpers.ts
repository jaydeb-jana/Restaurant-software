import { isWithinDateBounds } from './date-range';
import { roundInr } from './restaurant-engine';
import type { OrderRecord } from '../types/restaurant';

export interface DateRangeBounds {
  start: Date | null;
  end: Date | null;
}

export type OrderStatusKey = OrderRecord['status'];
export type OrderStatusTab =
  | 'all'
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export const ORDER_STATUS_META: Record<
  OrderStatusKey,
  {
    label: string;
    textClass: string;
    badgeClass: string;
    selectClass: string;
    dotClass: string;
  }
> = {
  new: {
    label: 'New',
    textClass: 'text-amber-700 dark:text-amber-400',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    selectClass: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/90 dark:border-amber-800/70 text-amber-800 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  accepted: {
    label: 'Accepted',
    textClass: 'text-amber-700 dark:text-amber-400',
    badgeClass: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70',
    selectClass: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/90 dark:border-amber-800/70 text-amber-800 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  preparing: {
    label: 'Preparing',
    textClass: 'text-orange-700 dark:text-orange-400',
    badgeClass: 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800/70',
    selectClass: 'bg-orange-50/70 dark:bg-orange-950/30 border-orange-200/90 dark:border-orange-800/70 text-orange-800 dark:text-orange-300',
    dotClass: 'bg-orange-500',
  },
  ready: {
    label: 'Ready',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
    selectClass: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/90 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  served: {
    label: 'Served',
    textClass: 'text-sky-700 dark:text-sky-400',
    badgeClass: 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/70',
    selectClass: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/90 dark:border-sky-800/70 text-sky-800 dark:text-sky-300',
    dotClass: 'bg-sky-500',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    badgeClass: 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
    selectClass: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/90 dark:border-indigo-800/70 text-indigo-800 dark:text-indigo-300',
    dotClass: 'bg-indigo-500',
  },
  completed: {
    label: 'Completed',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300 border-emerald-200/90 dark:border-emerald-800/70',
    selectClass: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200/90 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  cancelled: {
    label: 'Cancelled',
    textClass: 'text-red-700 dark:text-red-400',
    badgeClass: 'bg-red-50/85 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200/90 dark:border-red-900/70',
    selectClass: 'bg-red-50/70 dark:bg-red-950/30 border-red-200/90 dark:border-red-900/70 text-red-700 dark:text-red-300',
    dotClass: 'bg-red-500',
  },
  held: {
    label: 'On Hold',
    textClass: 'text-stone-600 dark:text-stone-400',
    badgeClass: 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700',
    selectClass: 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300',
    dotClass: 'bg-stone-400',
  },
};

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatusKey> = new Set([
  'completed',
  'cancelled',
]);

export function isOrderStatusLocked(status: OrderStatusKey | string | undefined | null): boolean {
  return status === 'completed' || status === 'cancelled';
}

export function canPrintOrderInvoice(status: OrderStatusKey | string | undefined | null): boolean {
  return status === 'completed' || status === 'served';
}

export const UNACCEPTED_PAYMENT_BLOCKED_STATUSES: ReadonlySet<OrderStatusKey> = new Set([
  'new',
  'held',
  'cancelled',
]);

export function canCollectOrderPayment(
  order:
    | Pick<OrderRecord, 'status' | 'paymentStatus' | 'balanceDueInr'>
    | null
    | undefined
): boolean {
  if (!order) return false;
  if (UNACCEPTED_PAYMENT_BLOCKED_STATUSES.has(order.status)) return false;
  if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') return false;
  return Number(order.balanceDueInr) > 0;
}

export function getInvoicePayableQrAmount(
  order:
    | Pick<OrderRecord, 'status' | 'paymentStatus' | 'totalInr' | 'balanceDueInr'>
    | null
    | undefined
): number {
  if (!order || order.status !== 'served') return 0;
  if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') return 0;
  const rawDue =
    Number(order.balanceDueInr) > 0 ? Number(order.balanceDueInr) : Number(order.totalInr);
  return roundInr(Math.max(0, Number.isFinite(rawDue) ? rawDue : 0));
}

export const ACTIONABLE_ORDER_STATUS_OPTIONS: Array<{ value: OrderStatusKey; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready', label: 'Ready' },
  { value: 'served', label: 'Served' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const ORDER_TYPE_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Order Types' },
  { value: 'dine_in', label: 'Dine-In' },
  { value: 'qr_table', label: 'QR Table' },
  { value: 'takeaway', label: 'Takeaway' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'waiter', label: 'Waiter' },
  { value: 'online', label: 'Online' },
];

export const PAYMENT_STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Payments' },
  { value: 'paid', label: 'Paid' },
  { value: 'partial', label: 'Partly Paid' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'refunded', label: 'Refunded' },
];

export function formatPaymentStatusLabel(status: string | undefined | null): string {
  switch ((status || '').trim().toLowerCase()) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partly Paid';
    case 'unpaid':
      return 'Unpaid';
    case 'refunded':
      return 'Refunded';
    default:
      return status ? status.replace(/_/g, ' ') : 'Unpaid';
  }
}

export const ACTIVE_ORDER_STATUSES: ReadonlySet<OrderStatusKey> = new Set([
  'new',
  'accepted',
  'preparing',
  'ready',
  'served',
  'out_for_delivery',
  'held',
]);

export function canDeleteOrders(role: string | undefined | null): boolean {
  const normalized = (role || '').trim().toLowerCase();
  return normalized === 'owner' || normalized === 'manager' || normalized === 'super_admin';
}

export function canRefundRole(role: string | undefined | null): boolean {
  const normalized = (role || '').trim().toLowerCase();
  return ['owner', 'manager', 'cashier', 'accountant', 'super_admin'].includes(normalized);
}

export function canRefundOrder(
  order: Pick<OrderRecord, 'paymentStatus' | 'paidInr'> | null | undefined,
  role: string | undefined | null
): boolean {
  if (!order || !canRefundRole(role)) return false;
  if (order.paymentStatus === 'refunded') return false;
  return (
    (order.paymentStatus === 'paid' || order.paymentStatus === 'partial') &&
    Number(order.paidInr || 0) > 0
  );
}

export type RefundMethod = 'wallet' | 'cash' | 'upi';

export const REFUND_METHOD_OPTIONS: Array<{ value: RefundMethod; label: string }> = [
  { value: 'wallet', label: 'Wallet' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
];

export function canRefundToWallet(
  order: Pick<OrderRecord, 'customerId' | 'customerPhone'> | null | undefined
): boolean {
  if (!order) return false;
  if (typeof order.customerId === 'number' && order.customerId > 0) return true;
  const digits = (order.customerPhone || '').replace(/\D/g, '');
  return digits.length >= 7;
}

export function resolveDefaultRefundMethod(
  order: Pick<OrderRecord, 'customerId' | 'customerPhone' | 'payments'> | null | undefined
): RefundMethod {
  if (!order) return 'cash';
  const completed = Array.isArray(order.payments)
    ? order.payments.filter((p) => p.status === 'completed')
    : [];
  const latest = completed.length > 0 ? completed[completed.length - 1] : null;
  if (latest?.method === 'wallet' && canRefundToWallet(order)) return 'wallet';
  if (latest?.method === 'upi') return 'upi';
  return 'cash';
}

export function shouldShowInlineRefundButton(
  order: Pick<OrderRecord, 'status' | 'paymentStatus' | 'paidInr'> | null | undefined,
  role: string | undefined | null
): boolean {
  return Boolean(order && order.status === 'cancelled' && canRefundOrder(order, role));
}

export function computeRefundBreakdown(params: {
  paidInr: number;
  enteredRefundInr: number;
}): {
  valid: boolean;
  error: string | null;
  refundAmountInr: number;
  retainedAmountInr: number;
} {
  const maxPaid = roundInr(Math.max(0, Number(params.paidInr) || 0));
  const entered = Number(params.enteredRefundInr);
  if (!Number.isFinite(entered) || entered <= 0) {
    return {
      valid: false,
      error: 'Enter a valid refund amount greater than ₹0.',
      refundAmountInr: 0,
      retainedAmountInr: maxPaid,
    };
  }
  const rounded = roundInr(entered);
  if (rounded > maxPaid + 0.01) {
    return {
      valid: false,
      error: `Refund amount cannot exceed paid amount (₹${maxPaid}).`,
      refundAmountInr: rounded,
      retainedAmountInr: 0,
    };
  }
  const safeRefund = roundInr(Math.min(maxPaid, rounded));
  const retainedAmountInr = roundInr(Math.max(0, maxPaid - safeRefund));
  return {
    valid: true,
    error: null,
    refundAmountInr: safeRefund,
    retainedAmountInr,
  };
}

export function computePaymentSettlement(params: {
  balanceDueInr: number;
  enteredAmountInr: number;
  settleWithDiscount: boolean;
}): {
  valid: boolean;
  error: string | null;
  payableInr: number;
  discountAdjustmentInr: number;
  remainingBalanceInr: number;
  resultingPaymentStatus: 'paid' | 'partial';
} {
  const due = roundInr(Math.max(0, Number(params.balanceDueInr) || 0));
  const entered = Number(params.enteredAmountInr);
  if (!Number.isFinite(entered) || entered <= 0) {
    return {
      valid: false,
      error: 'Enter a valid amount greater than ₹0.',
      payableInr: 0,
      discountAdjustmentInr: 0,
      remainingBalanceInr: due,
      resultingPaymentStatus: 'partial',
    };
  }
  const rounded = roundInr(entered);
  if (rounded > due + 0.01) {
    return {
      valid: false,
      error: `Amount cannot exceed balance due (₹${due}).`,
      payableInr: rounded,
      discountAdjustmentInr: 0,
      remainingBalanceInr: 0,
      resultingPaymentStatus: 'paid',
    };
  }
  const payableInr = roundInr(Math.min(due, rounded));
  const shortfall = roundInr(Math.max(0, due - payableInr));
  if (shortfall <= 0.01) {
    return {
      valid: true,
      error: null,
      payableInr,
      discountAdjustmentInr: 0,
      remainingBalanceInr: 0,
      resultingPaymentStatus: 'paid',
    };
  }
  if (params.settleWithDiscount) {
    return {
      valid: true,
      error: null,
      payableInr,
      discountAdjustmentInr: shortfall,
      remainingBalanceInr: 0,
      resultingPaymentStatus: 'paid',
    };
  }
  return {
    valid: true,
    error: null,
    payableInr,
    discountAdjustmentInr: 0,
    remainingBalanceInr: shortfall,
    resultingPaymentStatus: 'partial',
  };
}

export function getOrderWalletRefundAmount(
  order: Pick<OrderRecord, 'payments'> | null | undefined
): number {
  if (!order || !Array.isArray(order.payments)) return 0;
  return roundInr(
    order.payments
      .filter((p) => p.status === 'completed' && p.method === 'wallet')
      .reduce((sum, p) => sum + Math.max(0, Number(p.amountInr) || 0), 0)
  );
}

export function formatOrderTypeDisplay(orderType: string): string {
  switch (orderType) {
    case 'dine_in':
      return 'Dine-In';
    case 'qr_table':
      return 'QR Table';
    case 'takeaway':
      return 'Takeaway';
    case 'delivery':
      return 'Delivery';
    case 'waiter':
      return 'Waiter';
    case 'online':
      return 'Online';
    default:
      return orderType.replace(/_/g, ' ');
  }
}

export interface EditableOrderItemLine {
  quantity: number;
  unitPriceInr: number;
  addonsJson?: Array<{ name: string; price: number }>;
  kitchenStatus?: string;
}

export interface ComputedOrderTotals {
  subtotalInr: number;
  discountInr: number;
  taxableAmountInr: number;
  taxInr: number;
  deliveryChargeInr: number;
  serviceChargeInr: number;
  totalInr: number;
  balanceDueInr: number;
}

export function computeEditedOrderTotals(params: {
  items: EditableOrderItemLine[];
  discountInr: number;
  deliveryChargeInr: number;
  serviceChargeInr: number;
  taxRatePercent: number;
  taxInclusive?: boolean;
  paidInr?: number;
}): ComputedOrderTotals {
  const activeItems = (Array.isArray(params.items) ? params.items : []).filter(
    (item) => item.kitchenStatus !== 'cancelled' && item.quantity > 0
  );

  const subtotalInr = roundInr(
    activeItems.reduce((sum, item) => {
      const addonsUnit = Array.isArray(item.addonsJson)
        ? item.addonsJson.reduce((aSum, a) => aSum + Math.max(0, Number(a.price) || 0), 0)
        : 0;
      const lineTotal = Math.max(0, Number(item.unitPriceInr) || 0) * item.quantity + addonsUnit * item.quantity;
      return sum + lineTotal;
    }, 0)
  );

  const safeDiscount = roundInr(Math.min(subtotalInr, Math.max(0, Number(params.discountInr) || 0)));
  const taxableAmountInr = roundInr(Math.max(0, subtotalInr - safeDiscount));
  const safeTaxRate = Math.max(0, Math.min(40, Number(params.taxRatePercent) || 0));
  const isTaxInclusive = Boolean(params.taxInclusive);
  const taxInr =
    safeTaxRate <= 0
      ? 0
      : isTaxInclusive
      ? roundInr(taxableAmountInr - taxableAmountInr / (1 + safeTaxRate / 100))
      : roundInr((taxableAmountInr * safeTaxRate) / 100);
  const deliveryChargeInr = roundInr(Math.max(0, Number(params.deliveryChargeInr) || 0));
  const serviceChargeInr = roundInr(Math.max(0, Number(params.serviceChargeInr) || 0));
  const totalInr = isTaxInclusive
    ? roundInr(taxableAmountInr + deliveryChargeInr + serviceChargeInr)
    : roundInr(taxableAmountInr + taxInr + deliveryChargeInr + serviceChargeInr);
  const safePaid = roundInr(Math.max(0, Number(params.paidInr) || 0));
  const balanceDueInr = roundInr(Math.max(0, totalInr - safePaid));

  return {
    subtotalInr,
    discountInr: safeDiscount,
    taxableAmountInr,
    taxInr,
    deliveryChargeInr,
    serviceChargeInr,
    totalInr,
    balanceDueInr,
  };
}

export interface OrderFilterCriteria {
  statusTab: OrderStatusTab;
  orderType: string;
  paymentStatus: string;
  searchQuery: string;
  dateBounds?: DateRangeBounds | null;
}

export function matchesStatusTab(status: OrderStatusKey, tab: OrderStatusTab): boolean {
  switch (tab) {
    case 'all':
      return true;
    case 'new':
      return status === 'new' || status === 'held';
    case 'accepted':
      return status === 'accepted';
    case 'preparing':
      return status === 'preparing';
    case 'ready':
      return status === 'ready' || status === 'served' || status === 'out_for_delivery';
    case 'completed':
      return status === 'completed';
    case 'cancelled':
      return status === 'cancelled';
    default:
      return true;
  }
}

export function filterAndSearchOrders(
  orders: unknown,
  criteria: OrderFilterCriteria
): OrderRecord[] {
  const safeList: OrderRecord[] = Array.isArray(orders) ? (orders as OrderRecord[]) : [];
  const q = criteria.searchQuery.trim().toLowerCase();

  return safeList.filter((ord) => {
    if (!ord) return false;
    if (
      criteria.dateBounds &&
      !isWithinDateBounds(ord.createdAt, criteria.dateBounds.start, criteria.dateBounds.end)
    ) {
      return false;
    }
    if (!matchesStatusTab(ord.status, criteria.statusTab)) {
      return false;
    }
    if (criteria.orderType && criteria.orderType !== 'all' && ord.orderType !== criteria.orderType) {
      return false;
    }
    if (
      criteria.paymentStatus &&
      criteria.paymentStatus !== 'all' &&
      ord.paymentStatus !== criteria.paymentStatus
    ) {
      return false;
    }
    if (q) {
      const itemsText = Array.isArray(ord.items)
        ? ord.items.map((i) => i.itemName).join(' ')
        : '';
      const haystack = [
        ord.orderNumber,
        ord.customerName,
        ord.customerPhone,
        ord.tableNumber || '',
        ord.notes || '',
        itemsText,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function splitIncomingNewOrders(orders: unknown): {
  incomingNew: OrderRecord[];
  restOrders: OrderRecord[];
} {
  const safeList: OrderRecord[] = Array.isArray(orders) ? (orders as OrderRecord[]) : [];
  const incomingNew: OrderRecord[] = [];
  const restOrders: OrderRecord[] = [];
  for (const ord of safeList) {
    if (!ord) continue;
    if (ord.status === 'new') {
      incomingNew.push(ord);
    } else {
      restOrders.push(ord);
    }
  }
  return { incomingNew, restOrders };
}

export interface OrdersSummaryMetrics {
  totalOrders: number;
  grossRevenueInr: number;
  activeCount: number;
  unpaidBalanceInr: number;
  completedCount: number;
  cancelledCount: number;
  statusTabCounts: Record<OrderStatusTab, number>;
}

export function computeOrdersSummaryMetrics(orders: unknown): OrdersSummaryMetrics {
  const safeList: OrderRecord[] = Array.isArray(orders) ? (orders as OrderRecord[]) : [];
  let grossRevenueInr = 0;
  let activeCount = 0;
  let unpaidBalanceInr = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  const statusTabCounts: Record<OrderStatusTab, number> = {
    all: safeList.length,
    new: 0,
    accepted: 0,
    preparing: 0,
    ready: 0,
    completed: 0,
    cancelled: 0,
  };

  for (const ord of safeList) {
    if (!ord) continue;
    if (ACTIVE_ORDER_STATUSES.has(ord.status)) {
      activeCount++;
    }
    if (ord.status === 'new' || ord.status === 'held') {
      statusTabCounts.new++;
    }
    if (ord.status === 'accepted') {
      statusTabCounts.accepted++;
    }
    if (ord.status === 'preparing') {
      statusTabCounts.preparing++;
    }
    if (ord.status === 'ready' || ord.status === 'served' || ord.status === 'out_for_delivery') {
      statusTabCounts.ready++;
    }
    if (ord.status === 'completed') {
      completedCount++;
      statusTabCounts.completed++;
    }
    if (ord.status === 'cancelled') {
      cancelledCount++;
      statusTabCounts.cancelled++;
    }
    if (ord.status !== 'cancelled') {
      grossRevenueInr += Number(ord.totalInr) || 0;
      if (ord.paymentStatus !== 'paid' && ord.paymentStatus !== 'refunded') {
        unpaidBalanceInr += Math.max(0, Number(ord.balanceDueInr) || 0);
      }
    }
  }

  return {
    totalOrders: safeList.length,
    grossRevenueInr: roundInr(grossRevenueInr),
    activeCount,
    unpaidBalanceInr: roundInr(unpaidBalanceInr),
    completedCount,
    cancelledCount,
    statusTabCounts,
  };
}
