import { isValidIsoDate, isWithinDateBounds } from './date-range';
import { getOrderTargetPrepMins } from './kds-helpers';
import { roundInr } from './restaurant-engine';
import { userHasPermission } from './team-roles';
import type { OrderRecord } from '../types/restaurant';

export interface DateRangeBounds {
  start: Date | null;
  end: Date | null;
}

export type OrderStatusKey = OrderRecord['status'];
export type OrderStatusTab =
  | 'all'
  | 'new'
  | 'verification'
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

export function normalizePhoneMatchKey(phone: string | null | undefined): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

export function normalizeTableMatchKey(tableNumber: string | null | undefined): string {
  const cleaned = (tableNumber || '')
    .trim()
    .toLowerCase()
    .replace(/^table\s*[-#:]?\s*/i, '')
    .replace(/\s+/g, '');
  return cleaned;
}

const TABLE_LINKED_ORDER_TYPES = new Set(['dine_in', 'qr_table', 'waiter']);

/**
 * Finds other open unpaid/partially-paid orders belonging to the same table
 * or the same customer (customerId or last-10-digit phone number).
 * Returns orders sorted oldest-first (excluding targetOrder itself).
 */
export function findRelatedPayableOrders(
  targetOrder: OrderRecord | null | undefined,
  candidates: unknown
): OrderRecord[] {
  if (!targetOrder) return [];
  const safeList: OrderRecord[] = Array.isArray(candidates) ? (candidates as OrderRecord[]) : [];

  const targetCustomerId =
    typeof targetOrder.customerId === 'number' && targetOrder.customerId > 0
      ? targetOrder.customerId
      : null;
  const targetPhone = normalizePhoneMatchKey(targetOrder.customerPhone);
  const targetIsTableOrder = TABLE_LINKED_ORDER_TYPES.has(targetOrder.orderType);
  const targetTableId =
    targetIsTableOrder && typeof targetOrder.tableId === 'number' && targetOrder.tableId > 0
      ? targetOrder.tableId
      : null;
  const targetTableKey = targetIsTableOrder ? normalizeTableMatchKey(targetOrder.tableNumber) : '';

  // Walk-in anonymous guests with no table, no account, and no phone never match strangers
  if (!targetCustomerId && !targetPhone && !targetTableId && !targetTableKey) {
    return [];
  }

  return safeList
    .filter((ord) => {
      if (!ord || ord.id === targetOrder.id) return false;
      if (!canCollectOrderPayment(ord)) return false;

      if (targetCustomerId && ord.customerId === targetCustomerId) return true;
      if (targetPhone && normalizePhoneMatchKey(ord.customerPhone) === targetPhone) return true;

      if (TABLE_LINKED_ORDER_TYPES.has(ord.orderType)) {
        if (targetTableId && ord.tableId === targetTableId) return true;
        if (targetTableKey && normalizeTableMatchKey(ord.tableNumber) === targetTableKey) {
          return true;
        }
      }

      return false;
    })
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export interface CombinedPaymentAllocationItem {
  orderId: number;
  balanceDueInr: number;
  appliedAmountInr: number;
  discountAdjustmentInr: number;
  resultingPaymentStatus: 'paid' | 'partial' | 'unpaid';
}

/**
 * Allocates a single collected payment FIFO across multiple orders.
 * When settleWithDiscount is true, any remaining shortfall is recorded as counter discount
 * so every selected order settles cleanly as Paid (₹0 remaining due).
 */
export function allocateCombinedPayment(params: {
  orders: Array<{ id: number; balanceDueInr: number }>;
  enteredAmountInr: number;
  settleWithDiscount: boolean;
}): {
  totalDueInr: number;
  totalAppliedInr: number;
  totalDiscountInr: number;
  allocations: CombinedPaymentAllocationItem[];
} {
  const validOrders = params.orders.map((o) => ({
    id: o.id,
    due: roundInr(Math.max(0, Number(o.balanceDueInr) || 0)),
  }));
  const totalDueInr = roundInr(validOrders.reduce((s, o) => s + o.due, 0));
  let remainingCash = roundInr(Math.min(totalDueInr, Math.max(0, Number(params.enteredAmountInr) || 0)));

  const allocations: CombinedPaymentAllocationItem[] = validOrders.map((o) => {
    const applied = roundInr(Math.min(o.due, remainingCash));
    remainingCash = roundInr(Math.max(0, remainingCash - applied));
    const shortfall = roundInr(Math.max(0, o.due - applied));
    const discount = params.settleWithDiscount && shortfall > 0.01 ? shortfall : 0;
    const settled = applied + discount >= o.due - 0.01;
    const resultingPaymentStatus: 'paid' | 'partial' | 'unpaid' = settled
      ? 'paid'
      : applied > 0
      ? 'partial'
      : 'unpaid';

    return {
      orderId: o.id,
      balanceDueInr: o.due,
      appliedAmountInr: applied,
      discountAdjustmentInr: discount,
      resultingPaymentStatus,
    };
  });

  const totalAppliedInr = roundInr(allocations.reduce((s, a) => s + a.appliedAmountInr, 0));
  const totalDiscountInr = roundInr(allocations.reduce((s, a) => s + a.discountAdjustmentInr, 0));

  return {
    totalDueInr,
    totalAppliedInr,
    totalDiscountInr,
    allocations,
  };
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

export function canDeleteOrders(
  role: string | undefined | null,
  permissions?: string[] | null
): boolean {
  if (permissions !== undefined) {
    return userHasPermission(role, permissions, 'payments:refund');
  }
  const normalized = (role || '').trim().toLowerCase();
  return normalized === 'owner' || normalized === 'manager' || normalized === 'super_admin';
}

export function canRefundRole(
  role: string | undefined | null,
  permissions?: string[] | null
): boolean {
  if (permissions !== undefined) {
    return userHasPermission(role, permissions, 'payments:refund');
  }
  const normalized = (role || '').trim().toLowerCase();
  return ['owner', 'manager', 'cashier', 'accountant', 'super_admin'].includes(normalized);
}

export function canRefundOrder(
  order: Pick<OrderRecord, 'paymentStatus' | 'paidInr'> | null | undefined,
  role: string | undefined | null,
  permissions?: string[] | null
): boolean {
  if (!order || !canRefundRole(role, permissions)) return false;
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
  role: string | undefined | null,
  permissions?: string[] | null
): boolean {
  return Boolean(order && order.status === 'cancelled' && canRefundOrder(order, role, permissions));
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

export function isPendingVerificationOrder(
  ord: Pick<OrderRecord, 'status' | 'riskAssessment'> | null | undefined
): boolean {
  if (!ord) return false;
  return ord.status === 'held' && ord.riskAssessment?.verdict === 'flagged';
}

export function matchesStatusTab(status: OrderStatusKey, tab: OrderStatusTab): boolean {
  switch (tab) {
    case 'all':
      return true;
    case 'new':
      return status === 'new' || status === 'held';
    case 'verification':
      return status === 'held';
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

export function resolveLocalDateRangeBounds(
  startDate?: string | null,
  endDate?: string | null
): DateRangeBounds {
  const hasStart = isValidIsoDate(startDate);
  const hasEnd = isValidIsoDate(endDate);
  if (!hasStart && !hasEnd) {
    return { start: null, end: null };
  }
  let startIso = hasStart ? startDate! : endDate!;
  let endIso = hasEnd ? endDate! : startDate!;
  if (startIso > endIso) {
    [startIso, endIso] = [endIso, startIso];
  }
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  return {
    start: new Date(sy, sm - 1, sd, 0, 0, 0, 0),
    end: new Date(ey, em - 1, ed, 23, 59, 59, 999),
  };
}

export function isCarriedOverActiveOrder(
  ord: Pick<OrderRecord, 'createdAt' | 'status'> | null | undefined,
  dayStart: Date | null | undefined
): boolean {
  if (!ord || !dayStart) return false;
  if (TERMINAL_ORDER_STATUSES.has(ord.status)) return false;
  const created = new Date(ord.createdAt);
  if (Number.isNaN(created.getTime())) return false;
  return created < dayStart;
}

export function filterOrdersForDateView(
  orders: unknown,
  options: {
    start: Date | null;
    end: Date | null;
    includeCarryOverActive?: boolean;
  }
): OrderRecord[] {
  const safeList: OrderRecord[] = Array.isArray(orders) ? (orders as OrderRecord[]) : [];
  if (!options.start && !options.end) {
    return safeList;
  }
  return safeList.filter((ord) => {
    if (!ord) return false;
    if (isWithinDateBounds(ord.createdAt, options.start, options.end)) {
      return true;
    }
    if (options.includeCarryOverActive && isCarriedOverActiveOrder(ord, options.start)) {
      return true;
    }
    return false;
  });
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
    if (criteria.statusTab === 'verification') {
      if (!isPendingVerificationOrder(ord)) return false;
    } else if (criteria.statusTab === 'new') {
      if (isPendingVerificationOrder(ord) || !matchesStatusTab(ord.status, 'new')) return false;
    } else if (!matchesStatusTab(ord.status, criteria.statusTab)) {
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

export function splitPendingVerificationOrders(orders: unknown): {
  pendingVerification: OrderRecord[];
  restOrders: OrderRecord[];
} {
  const safeList: OrderRecord[] = Array.isArray(orders) ? (orders as OrderRecord[]) : [];
  const pendingVerification: OrderRecord[] = [];
  const restOrders: OrderRecord[] = [];
  for (const ord of safeList) {
    if (!ord) continue;
    if (isPendingVerificationOrder(ord)) {
      pendingVerification.push(ord);
    } else {
      restOrders.push(ord);
    }
  }
  return { pendingVerification, restOrders };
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
    verification: 0,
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
    if (isPendingVerificationOrder(ord)) {
      statusTabCounts.verification++;
    } else if (ord.status === 'new' || ord.status === 'held') {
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

export interface CancelledItemDetail {
  itemId: number;
  itemName: string;
  quantity: number;
  reason: string;
  removedAmountInr: number;
  markedMenuOutOfStock: boolean;
  changedByName: string;
  createdAt: string;
  hasHistoryMatch: boolean;
}

export interface ParsedCancelledItemHistory {
  quantity: number;
  itemName: string;
  reason: string;
  removedAmountInr: number | null;
  markedMenuOutOfStock: boolean;
  changedByName: string;
  createdAt: string;
}

export interface OrderPartialCancellationSummary {
  cancelledCount: number;
  totalQtyRemoved: number;
  removedAmountInr: number;
  refundDueInr: number;
  hasMenuOutOfStock: boolean;
  details: CancelledItemDetail[];
}

/**
 * Parses a structured orderStatusHistory note generated when a dish is cancelled/marked unavailable
 * from the kitchen (e.g. `Item unavailable: 1× Biryani — Out of stock (₹465 removed) · Menu marked Out of Stock`).
 */
export function parseCancelledItemHistoryNote(
  entry: Pick<OrderRecord['statusHistory'][number], 'note' | 'changedByName' | 'createdAt'> | null | undefined
): ParsedCancelledItemHistory | null {
  if (!entry) return null;
  const raw = (entry.note || '').trim();
  if (!raw) return null;

  const segments = raw.split(/\s*·\s*/);
  const head = segments[0] || '';
  const unavailMatch = head.match(
    /^Item unavailable:\s*(\d+)\s*[×x]\s*(.+?)\s*[—–-]\s*(.+?)(?:\s*\(\s*₹\s*([\d,.]+)\s*removed\s*\))?$/i
  );
  if (unavailMatch) {
    const qty = Math.max(1, Number(unavailMatch[1]) || 1);
    const name = unavailMatch[2].trim();
    const reason = unavailMatch[3].trim() || 'Out of stock';
    const parsedAmt = unavailMatch[4] ? Number(unavailMatch[4].replace(/,/g, '')) : Number.NaN;
    const markedMenuOutOfStock = segments.some((s) => /menu marked out of stock/i.test(s));
    return {
      quantity: qty,
      itemName: name,
      reason,
      removedAmountInr: Number.isFinite(parsedAmt) ? roundInr(parsedAmt) : null,
      markedMenuOutOfStock,
      changedByName: (entry.changedByName || '').trim() || 'Kitchen',
      createdAt: entry.createdAt || '',
    };
  }

  const voidMatch = head.match(
    /^Voided item\s*(\d+)\s*[×x]\s*(.+?)(?:\s*\(\s*₹\s*([\d,.]+)\s*\))?$/i
  );
  if (voidMatch) {
    const qty = Math.max(1, Number(voidMatch[1]) || 1);
    const name = voidMatch[2].trim();
    const parsedAmt = voidMatch[3] ? Number(voidMatch[3].replace(/,/g, '')) : Number.NaN;
    return {
      quantity: qty,
      itemName: name,
      reason: 'Cancelled from kitchen',
      removedAmountInr: Number.isFinite(parsedAmt) ? roundInr(parsedAmt) : null,
      markedMenuOutOfStock: false,
      changedByName: (entry.changedByName || '').trim() || 'Kitchen',
      createdAt: entry.createdAt || '',
    };
  }

  return null;
}

function normalizeDishMatchKey(name: string, qty: number): string {
  return `${Math.max(1, Number(qty) || 1)}::${(name || '').trim().toLowerCase()}`;
}

/**
 * Maps every cancelled item ID on an order to its kitchen cancellation metadata
 * (reason, actor name, timestamp, removed amount, and whether the menu item was marked 86'd).
 */
export function getCancelledItemDetailsMap(
  order: Pick<OrderRecord, 'items' | 'statusHistory'> | null | undefined
): Map<number, CancelledItemDetail> {
  const result = new Map<number, CancelledItemDetail>();
  if (!order || !Array.isArray(order.items)) return result;

  const cancelledItems = order.items
    .filter((i) => i.kitchenStatus === 'cancelled')
    .slice()
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  if (cancelledItems.length === 0) return result;

  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const parsedEntries: ParsedCancelledItemHistory[] = [];
  for (const h of history) {
    const parsed = parseCancelledItemHistoryNote(h);
    if (parsed) parsedEntries.push(parsed);
  }

  const usedIndices = new Set<number>();

  // Pass 1: exact qty + name match (consuming each history row at most once)
  for (const item of cancelledItems) {
    const targetKey = normalizeDishMatchKey(item.itemName, item.quantity);
    const matchIdx = parsedEntries.findIndex(
      (p, idx) => !usedIndices.has(idx) && normalizeDishMatchKey(p.itemName, p.quantity) === targetKey
    );
    if (matchIdx >= 0) {
      usedIndices.add(matchIdx);
      const match = parsedEntries[matchIdx];
      result.set(item.id, {
        itemId: item.id,
        itemName: item.itemName,
        quantity: item.quantity,
        reason: match.reason,
        removedAmountInr: match.removedAmountInr ?? roundInr(Number(item.lineTotalInr) || 0),
        markedMenuOutOfStock: match.markedMenuOutOfStock,
        changedByName: match.changedByName,
        createdAt: match.createdAt,
        hasHistoryMatch: true,
      });
    }
  }

  // Pass 2: name-only fallback match for remaining items
  for (const item of cancelledItems) {
    if (result.has(item.id)) continue;
    const normName = (item.itemName || '').trim().toLowerCase();
    const matchIdx = parsedEntries.findIndex(
      (p, idx) => !usedIndices.has(idx) && p.itemName.trim().toLowerCase() === normName
    );
    if (matchIdx >= 0) {
      usedIndices.add(matchIdx);
      const match = parsedEntries[matchIdx];
      result.set(item.id, {
        itemId: item.id,
        itemName: item.itemName,
        quantity: item.quantity,
        reason: match.reason,
        removedAmountInr: match.removedAmountInr ?? roundInr(Number(item.lineTotalInr) || 0),
        markedMenuOutOfStock: match.markedMenuOutOfStock,
        changedByName: match.changedByName,
        createdAt: match.createdAt,
        hasHistoryMatch: true,
      });
      continue;
    }

    // Fallback when no history entry matches (e.g. legacy cancelled row)
    result.set(item.id, {
      itemId: item.id,
      itemName: item.itemName,
      quantity: item.quantity,
      reason: 'Unavailable',
      removedAmountInr: roundInr(Number(item.lineTotalInr) || 0),
      markedMenuOutOfStock: false,
      changedByName: 'Kitchen',
      createdAt: '',
      hasHistoryMatch: false,
    });
  }

  return result;
}

export function getOrderPartialCancellationSummary(
  order: Pick<OrderRecord, 'items' | 'statusHistory' | 'paidInr' | 'totalInr' | 'paymentStatus'> | null | undefined
): OrderPartialCancellationSummary {
  if (!order || !Array.isArray(order.items)) {
    return {
      cancelledCount: 0,
      totalQtyRemoved: 0,
      removedAmountInr: 0,
      refundDueInr: 0,
      hasMenuOutOfStock: false,
      details: [],
    };
  }
  const detailsMap = getCancelledItemDetailsMap(order);
  const details = Array.from(detailsMap.values());
  const totalQtyRemoved = details.reduce((s, d) => s + Math.max(1, Number(d.quantity) || 1), 0);
  const removedAmountInr = roundInr(details.reduce((s, d) => s + (Number(d.removedAmountInr) || 0), 0));
  const rawOverpaid =
    order.paymentStatus !== 'refunded'
      ? Math.max(0, roundInr((Number(order.paidInr) || 0) - (Number(order.totalInr) || 0)))
      : 0;
  const refundDueInr = rawOverpaid > 0.5 ? rawOverpaid : 0;
  const hasMenuOutOfStock = details.some((d) => d.markedMenuOutOfStock);

  return {
    cancelledCount: details.length,
    totalQtyRemoved,
    removedAmountInr,
    refundDueInr,
    hasMenuOutOfStock,
    details,
  };
}

export const DEFAULT_ORDER_DELIVERY_BASE_MINS = 30;
export const OVERDUE_UNPAID_MULTIPLIER = 2;

export interface OverdueUnpaidOrderInfo {
  isOverdueUnpaid: boolean;
  baseMins: number;
  thresholdMins: number;
  elapsedMins: number;
}

export function getOverdueUnpaidOrderInfo(
  order: Pick<OrderRecord, 'status' | 'paymentStatus' | 'balanceDueInr' | 'totalInr' | 'createdAt' | 'items'>,
  options?: {
    nowMs?: number;
    menuPrepTimeMap?: Map<number, number>;
    nonCookedItemIds?: Set<number>;
    defaultBaseMins?: number;
    multiplier?: number;
  }
): OverdueUnpaidOrderInfo {
  const defaultBase = Math.max(1, Math.round(options?.defaultBaseMins ?? DEFAULT_ORDER_DELIVERY_BASE_MINS));
  const multiplier = Math.max(1, Number(options?.multiplier ?? OVERDUE_UNPAID_MULTIPLIER) || OVERDUE_UNPAID_MULTIPLIER);
  const targetPrepMins = getOrderTargetPrepMins(order, options?.menuPrepTimeMap, options?.nonCookedItemIds);
  const baseMins = Math.max(defaultBase, targetPrepMins);
  const thresholdMins = Math.round(baseMins * multiplier);

  const createdMs = new Date(order.createdAt).getTime();
  const nowMs = options?.nowMs ?? Date.now();
  const elapsedMins = Number.isFinite(createdMs) ? Math.floor(Math.max(0, nowMs - createdMs) / 60_000) : 0;

  const isTerminal = order.status === 'completed' || order.status === 'cancelled';
  const dueAmount = Number(order.balanceDueInr > 0 ? order.balanceDueInr : order.totalInr) || 0;
  const isUnpaidOrPartial =
    (order.paymentStatus === 'unpaid' || order.paymentStatus === 'partial') && dueAmount > 0.01;

  return {
    isOverdueUnpaid: !isTerminal && isUnpaidOrPartial && elapsedMins > thresholdMins,
    baseMins,
    thresholdMins,
    elapsedMins,
  };
}

export function formatElapsedDurationCompact(mins: number): string {
  const safe = Math.max(0, Math.floor(mins));
  if (safe < 60) return `${safe}m`;
  const days = Math.floor(safe / 1440);
  const hours = Math.floor((safe % 1440) / 60);
  const remMins = safe % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}


