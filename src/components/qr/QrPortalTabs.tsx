import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Star,
  RotateCcw,
  ShoppingBag,
  Wallet,
  Tag,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Pencil,
  MessageSquareWarning,
  ShieldCheck,
  LogOut,
  UtensilsCrossed,
  Sparkles,
  Mail,
  Phone,
  Check,
  ChefHat,
  BellRing,
  MapPin,
  XCircle,
} from 'lucide-react';
import { formatInr } from '../../lib/restaurant-engine';
import {
  GoogleMark,
  type QrAccountModalView,
  type QrCustomerHistoryResponse,
} from './QrCustomerModals';
import type { CouponRecord, MenuItem, OrderRecord } from '../../types/restaurant';

const TRACKING_STEPS = [
  { key: 'placed', label: 'Placed' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Cooking' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
];

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatClockTime(tsMs: number): string {
  try {
    return new Date(tsMs).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getOrderStatusStyle(status: string): string {
  switch (status) {
    case 'completed':
    case 'served':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60';
    case 'ready':
    case 'out_for_delivery':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60';
    case 'preparing':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900/60';
    case 'accepted':
    case 'confirmed':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-900/60';
    case 'new':
      return 'bg-amber-50/90 text-amber-800 border-amber-200/90 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50';
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';
  }
}

function getPaymentBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'paid':
      return {
        label: 'Paid',
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200/90 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      };
    case 'partial':
      return {
        label: 'Partially Paid',
        className:
          'bg-amber-50 text-amber-800 border-amber-200/90 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        className:
          'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
      };
    default:
      return {
        label: 'Pay at Table',
        className:
          'bg-orange-50/80 text-orange-800 border-orange-200/80 dark:bg-orange-950/35 dark:text-orange-300 dark:border-orange-900/50',
      };
  }
}

function getOrderStepIndex(status: string): number {
  switch (status) {
    case 'new':
      return 0;
    case 'accepted':
    case 'confirmed':
      return 1;
    case 'preparing':
      return 2;
    case 'ready':
    case 'out_for_delivery':
      return 3;
    case 'served':
    case 'completed':
      return 4;
    default:
      return 0;
  }
}

function formatOrderStatusLabel(status: string): string {
  switch (status) {
    case 'new':
      return 'New';
    case 'accepted':
    case 'confirmed':
      return 'Accepted';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'out_for_delivery':
      return 'On the way';
    case 'served':
      return 'Served';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status.replace(/_/g, ' ');
  }
}

function computeOrderEta(
  order: OrderRecord,
  menuById: Map<number, MenuItem>,
  nowMs: number
): {
  headline: string;
  subline: string;
  badgeText: string | null;
  maxPrepMins: number;
  icon: 'clock' | 'chef' | 'ready' | 'served';
} {
  const rawStatus = String(order.status || '');
  let maxPrepMins = 0;
  for (const line of order.items || []) {
    if (line.kitchenStatus === 'cancelled') continue;
    if (line.menuItemId) {
      const m = menuById.get(line.menuItemId);
      const prep = Number(m?.prepTimeMins || 0);
      if (Number.isFinite(prep) && prep > maxPrepMins) {
        maxPrepMins = prep;
      }
    }
  }

  if (rawStatus === 'served' || rawStatus === 'completed') {
    return {
      headline: 'Served at Table',
      subline: 'Enjoy your meal! Let us know if you need anything.',
      badgeText: 'Done',
      maxPrepMins,
      icon: 'served',
    };
  }

  if (rawStatus === 'ready' || rawStatus === 'out_for_delivery') {
    return {
      headline: 'Ready to Serve!',
      subline: 'Your dishes are ready and coming to your table now.',
      badgeText: 'Now',
      maxPrepMins,
      icon: 'ready',
    };
  }

  // Anchor ETA to when the kitchen accepted/started preparing, otherwise order creation time
  let anchorMs = new Date(order.createdAt).getTime();
  if (Number.isNaN(anchorMs)) anchorMs = nowMs;
  if (order.statusHistory && order.statusHistory.length > 0) {
    const startEntry = order.statusHistory.find((h) =>
      ['accepted', 'confirmed', 'preparing'].includes(h.toStatus)
    );
    if (startEntry) {
      const ts = new Date(startEntry.createdAt).getTime();
      if (!Number.isNaN(ts)) anchorMs = ts;
    }
  }

  const stageLabel =
    rawStatus === 'preparing'
      ? 'Chefs are cooking your order'
      : rawStatus === 'accepted' || rawStatus === 'confirmed'
        ? 'Kitchen accepted your order'
        : 'Waiting for kitchen confirmation';

  if (maxPrepMins <= 0) {
    return {
      headline:
        rawStatus === 'preparing'
          ? 'Preparing Now'
          : rawStatus === 'accepted' || rawStatus === 'confirmed'
            ? 'Order Accepted'
            : 'Sent to Kitchen',
      subline: stageLabel,
      badgeText: null,
      maxPrepMins: 0,
      icon: rawStatus === 'preparing' ? 'chef' : 'clock',
    };
  }

  const etaAtMs = anchorMs + maxPrepMins * 60_000;
  const remainingMins = Math.ceil((etaAtMs - nowMs) / 60_000);
  const clockStr = formatClockTime(etaAtMs);

  if (remainingMins <= 0) {
    return {
      headline: 'Finishing Up Soon',
      subline: `Est. ${maxPrepMins} min prep · ${stageLabel}`,
      badgeText: 'Soon',
      maxPrepMins,
      icon: 'chef',
    };
  }

  return {
    headline: `Ready in ~${remainingMins} min`,
    subline: `${clockStr ? `Est. by ${clockStr} · ` : ''}${stageLabel}`,
    badgeText: `~${remainingMins}m`,
    maxPrepMins,
    icon: rawStatus === 'preparing' ? 'chef' : 'clock',
  };
}

function canCustomerCancelOrder(order: OrderRecord): boolean {
  const rawStatus = String(order.status || '');
  if (!['new', 'accepted', 'confirmed', 'held'].includes(rawStatus)) {
    return false;
  }
  const hasStartedItem = (order.items || []).some((line) =>
    ['preparing', 'ready', 'picked_up', 'served'].includes(String(line.kitchenStatus || ''))
  );
  return !hasStartedItem;
}

function canCustomerCancelItem(order: OrderRecord, line: OrderRecord['items'][number]): boolean {
  if (!line?.id) return false;
  const rawStatus = String(order.status || '');
  if (!['new', 'accepted', 'confirmed', 'held'].includes(rawStatus)) {
    return false;
  }
  const itemStatus = String(line.kitchenStatus || '');
  if (itemStatus === 'cancelled') return false;
  return !['preparing', 'ready', 'picked_up', 'served'].includes(itemStatus);
}

function formatCouponHeadline(coupon: CouponRecord): string {
  const isCashback = coupon.rewardMode === 'wallet_cashback';
  const base =
    coupon.discountType === 'percentage'
      ? `${coupon.discountValue}% ${isCashback ? 'Cashback' : 'OFF'}`
      : `${formatInr(coupon.discountValue)} ${isCashback ? 'Cashback' : 'OFF'}`;
  return base;
}

export function QrOrdersTab({
  accent,
  accentText,
  activeOrder,
  isGoogleSignedIn,
  googleSigningIn,
  googleAuthError,
  onGoogleSignIn,
  historyLoading,
  orders,
  menuItems = [],
  onReorder,
  onCancelOrder,
  onCancelOrderItem,
  onBrowseMenu,
  rating,
  onRatingChange,
  feedbackComment,
  onFeedbackCommentChange,
  ratedOrderNumbers,
  onSubmitFeedback,
}: {
  accent: string;
  accentText: string;
  activeOrder: OrderRecord | null;
  isGoogleSignedIn: boolean;
  googleSigningIn: boolean;
  googleAuthError: string;
  onGoogleSignIn: () => void;
  historyLoading: boolean;
  orders: OrderRecord[];
  menuItems?: MenuItem[];
  onReorder: (order: OrderRecord) => void;
  onCancelOrder?: (order: OrderRecord) => Promise<void>;
  onCancelOrderItem?: (order: OrderRecord, item: OrderRecord['items'][number]) => Promise<void>;
  onBrowseMenu: () => void;
  rating: number;
  onRatingChange: (n: number) => void;
  feedbackComment: string;
  onFeedbackCommentChange: (v: string) => void;
  ratedOrderNumbers: string[];
  onSubmitFeedback: (order: OrderRecord, e: React.FormEvent) => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [cancelTarget, setCancelTarget] = useState<
    | { kind: 'order'; order: OrderRecord }
    | { kind: 'item'; order: OrderRecord; item: OrderRecord['items'][number] }
    | null
  >(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!cancelTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !cancelSubmitting) {
        setCancelTarget(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelTarget, cancelSubmitting]);

  async function handleConfirmCancelModal() {
    if (!cancelTarget || cancelSubmitting) return;
    setCancelSubmitting(true);
    try {
      if (cancelTarget.kind === 'order' && onCancelOrder) {
        await onCancelOrder(cancelTarget.order);
      } else if (cancelTarget.kind === 'item' && onCancelOrderItem) {
        await onCancelOrderItem(cancelTarget.order, cancelTarget.item);
      }
      setCancelTarget(null);
    } finally {
      setCancelSubmitting(false);
    }
  }

  const menuById = new Map<number, MenuItem>();
  for (const m of menuItems) {
    menuById.set(m.id, m);
  }

  // Merge activeOrder + fetched orders cleanly, deduplicating strictly by orderNumber
  const mergedByNumber = new Map<string, OrderRecord>();
  for (const order of orders) {
    if (order?.orderNumber) {
      mergedByNumber.set(order.orderNumber, order);
    }
  }
  if (activeOrder?.orderNumber && !mergedByNumber.has(activeOrder.orderNumber)) {
    mergedByNumber.set(activeOrder.orderNumber, activeOrder);
  }
  const allUniqueOrders = Array.from(mergedByNumber.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const liveOrders = allUniqueOrders.filter(
    (o) => o.status !== 'completed' && o.status !== 'cancelled'
  );
  const pastOrders = allUniqueOrders.filter(
    (o) => o.status === 'completed' || o.status === 'cancelled'
  );

  return (
    <div className="space-y-4">
      {liveOrders.length > 0 && (
        <section aria-label="Live orders" className="space-y-3.5">
          <div className="flex items-center px-1">
            <h2 className="font-display text-[15px] font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <span>
                {liveOrders.length === 1
                  ? 'Active Order'
                  : `Active Orders (${liveOrders.length})`}
              </span>
            </h2>
          </div>

          {liveOrders.map((order) => {
            const rawStatus = String(order.status || '');
            const stepIdx = getOrderStepIndex(rawStatus);
            const eta = computeOrderEta(order, menuById, nowMs);
            const payBadge = getPaymentBadge(order.paymentStatus);
            const isRated = ratedOrderNumbers.includes(order.orderNumber);
            const canRate = ['ready', 'served'].includes(rawStatus) && !isRated;
            const canCancel = Boolean(onCancelOrder) && canCustomerCancelOrder(order);
            const activeItemCount = (order.items || []).filter(
              (l) => l.kitchenStatus !== 'cancelled'
            ).length;

            return (
              <article
                key={order.orderNumber}
                className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.16)] overflow-hidden"
              >
                {/* Top ETA Hero Strip */}
                <div
                  className="px-4 py-3.5 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-3"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${accent}16 0%, ${accent}06 100%)`,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ring-1 ring-white/60 dark:ring-white/10"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      {eta.icon === 'ready' ? (
                        <BellRing className="w-[18px] h-[18px]" strokeWidth={2.2} />
                      ) : eta.icon === 'served' ? (
                        <UtensilsCrossed className="w-[18px] h-[18px]" strokeWidth={2.2} />
                      ) : eta.icon === 'chef' ? (
                        <ChefHat className="w-[18px] h-[18px]" strokeWidth={2.2} />
                      ) : (
                        <Clock className="w-[18px] h-[18px]" strokeWidth={2.2} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[15px] font-extrabold text-stone-900 dark:text-stone-100 tracking-tight leading-tight">
                        {eta.headline}
                      </div>
                      <p className="text-[11.5px] font-medium text-stone-600 dark:text-stone-400 leading-snug mt-0.5">
                        {eta.subline}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${getOrderStatusStyle(
                      rawStatus
                    )}`}
                  >
                    {formatOrderStatusLabel(rawStatus)}
                  </span>
                </div>

                {/* Body */}
                <div className="p-4 space-y-4">
                  {/* Connected Circular Step Tracker (line spans exact center of first to last circle: 10% to 90%) */}
                  <div className="relative">
                    <div className="absolute top-[11px] left-[10%] right-[10%] h-[2px] bg-stone-200 dark:bg-stone-800 rounded-full" />
                    <div
                      className="absolute top-[11px] left-[10%] h-[2px] rounded-full transition-all duration-500"
                      style={{
                        backgroundColor: accent,
                        width: `${(stepIdx / (TRACKING_STEPS.length - 1)) * 80}%`,
                      }}
                    />
                    <div className="relative grid grid-cols-5">
                      {TRACKING_STEPS.map((step, idx) => {
                        const completed = idx < stepIdx;
                        const current = idx === stepIdx;
                        return (
                          <div key={step.key} className="flex flex-col items-center gap-1.5">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                completed || current
                                  ? 'shadow-xs'
                                  : 'bg-white dark:bg-[#171D24] border-2 border-stone-200 dark:border-stone-700'
                              }`}
                              style={
                                completed || current
                                  ? {
                                      backgroundColor: accent,
                                      color: accentText,
                                      boxShadow: current ? `0 0 0 4px ${accent}22` : undefined,
                                    }
                                  : undefined
                              }
                            >
                              {completed ? (
                                <Check className="w-3.5 h-3.5" strokeWidth={3} />
                              ) : current ? (
                                <span className="w-2 h-2 rounded-full bg-current" />
                              ) : null}
                            </span>
                            <span
                              className={`text-[10.5px] leading-none text-center ${
                                current
                                  ? 'font-extrabold text-stone-900 dark:text-stone-100'
                                  : completed
                                    ? 'font-bold text-stone-700 dark:text-stone-300'
                                    : 'font-medium text-stone-400 dark:text-stone-500'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Meta Row: Order #, Table/Zone & Payment Pill */}
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div className="min-w-0">
                      <span className="font-extrabold text-stone-900 dark:text-stone-100 tabular-nums tracking-tight">
                        #{order.orderNumber}
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 flex-wrap">
                        {(order.tableNumber || order.tableZone) && (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-stone-700 dark:text-stone-300">
                            <MapPin className="w-3 h-3 shrink-0" style={{ color: accent }} />
                            <span>
                              {[
                                order.tableNumber ? `Table ${order.tableNumber}` : '',
                                order.tableZone || '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                        )}
                        <span>•</span>
                        <span>{formatDateTime(order.createdAt)}</span>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 ${payBadge.className}`}
                    >
                      {payBadge.label}
                    </span>
                  </div>

                  {/* Structured Items List */}
                  {order.items && order.items.length > 0 && (
                    <div className="rounded-2xl bg-stone-50/90 dark:bg-stone-900/55 border border-stone-100 dark:border-stone-800/90 divide-y divide-stone-200/60 dark:divide-stone-800 px-3">
                      {order.items.map((line, i) => {
                        const addons = Array.isArray(line.addonsJson) ? line.addonsJson : [];
                        const isItemCancelled = line.kitchenStatus === 'cancelled';
                        const canCancelThisItem =
                          Boolean(onCancelOrderItem) && canCustomerCancelItem(order, line);

                        return (
                          <div
                            key={`${line.id || line.menuItemId || i}-${i}`}
                            className={`py-2.5 flex items-start justify-between gap-3 ${
                              isItemCancelled ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <span
                                className={`min-w-[26px] h-5 px-1.5 rounded-md text-[11px] font-extrabold tabular-nums inline-flex items-center justify-center shrink-0 mt-0.5 ${
                                  isItemCancelled
                                    ? 'bg-stone-200 dark:bg-stone-800 text-stone-500 line-through'
                                    : ''
                                }`}
                                style={
                                  isItemCancelled
                                    ? undefined
                                    : { backgroundColor: `${accent}16`, color: accent }
                                }
                              >
                                {line.quantity}×
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`text-[12.5px] font-bold leading-snug ${
                                      isItemCancelled
                                        ? 'line-through text-stone-500 dark:text-stone-400'
                                        : 'text-stone-900 dark:text-stone-100'
                                    }`}
                                  >
                                    {line.itemName}
                                  </span>
                                  {isItemCancelled && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[9.5px] font-bold uppercase tracking-wide">
                                      Cancelled
                                    </span>
                                  )}
                                </div>
                                {(line.variantName || addons.length > 0) && (
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                                    {[
                                      line.variantName,
                                      ...addons.map((a) => `+ ${a.name}`),
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                                {line.specialInstructions && (
                                  <div className="text-[10.5px] italic text-amber-800 dark:text-amber-300 mt-0.5">
                                    “{line.specialInstructions}”
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0 mt-0.5">
                              <span
                                className={`text-[12.5px] font-bold tabular-nums ${
                                  isItemCancelled
                                    ? 'line-through text-stone-400 dark:text-stone-500'
                                    : 'text-stone-900 dark:text-stone-100'
                                }`}
                              >
                                {formatInr(line.lineTotalInr)}
                              </span>
                              {canCancelThisItem && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCancelTarget({ kind: 'item', order, item: line })
                                  }
                                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border border-rose-200/90 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 text-[10px] font-bold hover:bg-rose-100/80 active:scale-95 transition-all touch-manipulation"
                                >
                                  <XCircle className="w-2.5 h-2.5" />
                                  <span>Cancel</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Footer Summary + Balanced Action Row */}
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                        Order Total
                      </span>
                      <span className="text-[17px] font-extrabold text-stone-900 dark:text-stone-100 tabular-nums">
                        {formatInr(order.totalInr)}
                      </span>
                    </div>

                    {(canCancel || activeItemCount > 0) && (
                      <div
                        className={`grid gap-2.5 ${
                          canCancel && activeItemCount > 0 ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget({ kind: 'order', order })}
                            className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 hover:bg-rose-100/70 text-rose-700 dark:text-rose-300 text-[12.5px] font-bold transition-all active:scale-[0.98] touch-manipulation"
                          >
                            <XCircle className="w-4 h-4 shrink-0" />
                            <span>Cancel Order</span>
                          </button>
                        )}
                        {activeItemCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onReorder(order)}
                            className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl border text-[12.5px] font-bold transition-all active:scale-[0.98] touch-manipulation"
                            style={{
                              borderColor: `${accent}66`,
                              color: accent,
                              backgroundColor: `${accent}0E`,
                            }}
                          >
                            <RotateCcw className="w-4 h-4 shrink-0" />
                            <span>Reorder</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Rating prompt when Ready / Served */}
                  {canRate && (
                    <form
                      onSubmit={(e) => onSubmitFeedback(order, e)}
                      className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5"
                    >
                      <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        How was your meal?
                      </div>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            aria-label={`Rate ${n} stars`}
                            onClick={() => onRatingChange(n)}
                            className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center transition-colors touch-manipulation"
                            style={
                              n <= rating
                                ? {
                                    backgroundColor: `${accent}1A`,
                                    borderColor: `${accent}55`,
                                    color: accent,
                                  }
                                : undefined
                            }
                          >
                            <Star
                              className={`w-4 h-4 ${
                                n <= rating ? 'fill-current' : 'text-stone-400'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          value={feedbackComment}
                          onChange={(e) => onFeedbackCommentChange(e.target.value)}
                          placeholder="Quick note (optional)"
                          className="flex-1 h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-9 px-3.5 rounded-xl text-xs font-bold shrink-0 transition-all hover:brightness-105"
                          style={{ backgroundColor: accent, color: accentText }}
                        >
                          Rate
                        </button>
                      </div>
                    </form>
                  )}

                  {isRated && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-2 border-t border-stone-100 dark:border-stone-800">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Thanks for rating this order.</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {!isGoogleSignedIn ? (
        <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-6 text-center space-y-4 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)]">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: `${accent}18`, color: accent }}
          >
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Track Your Orders
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-xs mx-auto leading-relaxed">
              Sign in with Google to view past orders, live prep time, and reorder favorites in one tap.
            </p>
          </div>
          {googleAuthError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {googleAuthError}
            </p>
          )}
          <button
            type="button"
            disabled={googleSigningIn}
            onClick={onGoogleSignIn}
            className="inline-flex items-center justify-center gap-2.5 h-11 px-5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-bold text-stone-900 dark:text-stone-100 transition-colors shadow-xs disabled:opacity-60"
          >
            <GoogleMark className="w-4 h-4" />
            <span>{googleSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>
        </section>
      ) : historyLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 rounded-3xl bg-white dark:bg-[#171D24] border border-stone-200/80 dark:border-stone-800 animate-pulse"
            />
          ))}
        </div>
      ) : allUniqueOrders.length === 0 ? (
        <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-6 text-center space-y-3 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)]">
          <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-stone-100 dark:bg-stone-800 text-stone-400">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              No Orders Yet
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Explore the menu and place your first table order.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseMenu}
            className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl text-xs font-bold transition-all hover:brightness-105"
            style={{ backgroundColor: accent, color: accentText }}
          >
            <UtensilsCrossed className="w-3.5 h-3.5" />
            <span>Browse Menu</span>
          </button>
        </section>
      ) : pastOrders.length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-display text-[15px] font-extrabold text-stone-900 dark:text-stone-100 px-1">
            Past Orders ({pastOrders.length})
          </h2>
          {pastOrders.map((order) => {
            const payBadge = getPaymentBadge(order.paymentStatus);
            return (
              <article
                key={order.id || order.orderNumber}
                className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-4 shadow-[0_4px_18px_-10px_rgba(15,23,42,0.09)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-stone-900 dark:text-stone-100 tabular-nums tracking-tight">
                        #{order.orderNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 ${payBadge.className}`}
                      >
                        {payBadge.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      {formatDateTime(order.createdAt)}
                      {order.tableNumber ? ` · Table ${order.tableNumber}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${getOrderStatusStyle(
                      order.status
                    )}`}
                  >
                    {formatOrderStatusLabel(order.status)}
                  </span>
                </div>

                <div className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-2">
                  {(order.items || [])
                    .map((l) => `${l.quantity}× ${l.itemName}`)
                    .join(', ') || 'Restaurant order'}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-stone-100 dark:border-stone-800 gap-3">
                  <div className="leading-tight min-w-0">
                    <div className="text-[10px] font-semibold text-stone-400 dark:text-stone-500 uppercase tracking-wider">
                      Total
                    </div>
                    <span className="text-[15px] font-extrabold text-stone-900 dark:text-stone-100 tabular-nums">
                      {formatInr(order.totalInr)}
                    </span>
                  </div>

                  {order.items &&
                    order.items.some((l) => l.kitchenStatus !== 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => onReorder(order)}
                        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border text-xs font-bold transition-colors hover:brightness-95 active:scale-95 touch-manipulation shrink-0"
                        style={{
                          borderColor: `${accent}66`,
                          color: accent,
                          backgroundColor: `${accent}0D`,
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reorder</span>
                      </button>
                    )}
                </div>
              </article>
            );
          })}
        </section>
      ) : null}

      {/* Centered Cancel Confirmation Popup Modal (Whole Order OR Single Dish) */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/55 backdrop-blur-[2px]"
          onClick={() => {
            if (!cancelSubmitting) setCancelTarget(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#171D24] border border-stone-200/80 dark:border-stone-800 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.45)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200/80 dark:border-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <XCircle className="w-6 h-6" strokeWidth={2.2} />
              </div>
              <h3
                id="cancel-confirm-title"
                className="font-display text-lg font-extrabold text-stone-900 dark:text-stone-100 leading-tight"
              >
                {cancelTarget.kind === 'order' ? 'Cancel Entire Order?' : 'Cancel This Dish?'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                {cancelTarget.kind === 'order'
                  ? `Order #${cancelTarget.order.orderNumber} will be cancelled before cooking starts.`
                  : 'This dish will be removed and your bill & kitchen ticket will update automatically.'}
              </p>
            </div>

            {cancelTarget.kind === 'item' ? (
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/65 border border-stone-200/70 dark:border-stone-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    {cancelTarget.item.quantity}× {cancelTarget.item.itemName}
                  </div>
                  {cancelTarget.item.variantName && (
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {cancelTarget.item.variantName}
                    </div>
                  )}
                </div>
                <span className="text-xs font-extrabold text-stone-900 dark:text-stone-100 tabular-nums shrink-0">
                  {formatInr(cancelTarget.item.lineTotalInr)}
                </span>
              </div>
            ) : (
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/65 border border-stone-200/70 dark:border-stone-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  {(cancelTarget.order.items || []).filter(
                    (l) => l.kitchenStatus !== 'cancelled'
                  ).length}{' '}
                  active dish(es)
                </span>
                <span className="text-sm font-extrabold text-stone-900 dark:text-stone-100 tabular-nums">
                  {formatInr(cancelTarget.order.totalInr)}
                </span>
              </div>
            )}

            {cancelTarget.kind === 'item' &&
              (cancelTarget.order.items || []).filter((l) => l.kitchenStatus !== 'cancelled')
                .length === 1 && (
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-900/50 rounded-xl px-3 py-2 text-center">
                  This is the last dish — confirming will cancel the entire order.
                </p>
              )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelTarget(null)}
                className="h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 disabled:opacity-50 touch-manipulation"
              >
                {cancelTarget.kind === 'order' ? 'Keep Order' : 'Keep Dish'}
              </button>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={handleConfirmCancelModal}
                className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs disabled:opacity-60 touch-manipulation"
              >
                {cancelSubmitting ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function QrRewardsTab({
  accent,
  accentText,
  walletBalanceInr,
  loyaltyPointsPer100Inr,
  isGoogleSignedIn,
  googleSigningIn,
  onGoogleSignIn,
  coupons,
  appliedCouponCode,
  onApplyCoupon,
  historyData,
}: {
  accent: string;
  accentText: string;
  walletBalanceInr: number;
  loyaltyPointsPer100Inr: number;
  isGoogleSignedIn: boolean;
  googleSigningIn: boolean;
  onGoogleSignIn: () => void;
  coupons: CouponRecord[];
  appliedCouponCode: string;
  onApplyCoupon: (code: string) => void;
  historyData?: QrCustomerHistoryResponse;
}) {
  const walletTxns = historyData?.walletTransactions || [];
  const activeCoupons = coupons.filter((c) => c.isActive);

  return (
    <div className="space-y-4">
      <section
        className="rounded-3xl p-5 shadow-[0_12px_28px_-14px_rgba(15,23,42,0.3)] relative overflow-hidden"
        style={{ backgroundColor: accent, color: accentText }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider opacity-85 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" />
              <span>Wallet Balance</span>
            </div>
            <div className="font-mono-num text-3xl font-extrabold mt-1 tracking-tight">
              {formatInr(walletBalanceInr)}
            </div>
            {loyaltyPointsPer100Inr > 0 && (
              <div className="text-xs opacity-90 mt-1.5">
                Earn {loyaltyPointsPer100Inr} pts on every ₹100 spent
              </div>
            )}
          </div>
          <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        {!isGoogleSignedIn && (
          <div className="mt-4 pt-4 border-t border-white/20 flex items-center justify-between gap-3">
            <span className="text-xs opacity-90">
              Sign in to unlock cashback &amp; wallet credits
            </span>
            <button
              type="button"
              disabled={googleSigningIn}
              onClick={onGoogleSignIn}
              className="h-9 px-3.5 rounded-xl bg-white text-stone-900 text-xs font-bold shrink-0 inline-flex items-center gap-1.5 shadow-xs disabled:opacity-60"
            >
              <GoogleMark className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <Tag className="w-4 h-4" style={{ color: accent }} />
            <span>Offers &amp; Coupons</span>
          </h2>
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
            {activeCoupons.length} available
          </span>
        </div>

        {activeCoupons.length === 0 ? (
          <div className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-6 text-center text-xs text-stone-500 dark:text-stone-400">
            No active offers right now. Check back soon for rewards and cashback deals.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeCoupons.map((coupon) => {
              const isApplied =
                appliedCouponCode.trim().toUpperCase() === coupon.code.toUpperCase();
              return (
                <article
                  key={coupon.id}
                  className="bg-white dark:bg-[#171D24] rounded-2xl border border-stone-200/80 dark:border-stone-800 p-4 flex items-center justify-between gap-3 shadow-[0_4px_16px_-10px_rgba(15,23,42,0.08)]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="font-mono-num text-sm font-extrabold"
                        style={{ color: accent }}
                      >
                        {formatCouponHeadline(coupon)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 font-mono-num text-[11px] font-bold text-stone-700 dark:text-stone-300 border border-dashed border-stone-300 dark:border-stone-700">
                        {coupon.code}
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 leading-snug">
                      {coupon.minOrderInr > 0
                        ? `Min order ${formatInr(coupon.minOrderInr)}`
                        : 'Valid on any order'}
                      {coupon.maxDiscountInr > 0
                        ? ` · Up to ${formatInr(coupon.maxDiscountInr)}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onApplyCoupon(coupon.code)}
                    className="h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 inline-flex items-center gap-1 transition-all"
                    style={
                      isApplied
                        ? {
                            backgroundColor: accent,
                            borderColor: accent,
                            color: accentText,
                          }
                        : {
                            borderColor: `${accent}66`,
                            color: accent,
                            backgroundColor: `${accent}0D`,
                          }
                    }
                  >
                    {isApplied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Applied</span>
                      </>
                    ) : (
                      <span>Apply</span>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {isGoogleSignedIn && walletTxns.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 px-1">
            Recent Wallet Activity
          </h2>
          <div className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden">
            {walletTxns.slice(0, 8).map((tx) => {
              const isCredit = tx.type !== 'debit';
              return (
                <div
                  key={tx.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isCredit
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                          : 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {tx.description || tx.type}
                      </div>
                      <div className="text-[10.5px] text-stone-500 dark:text-stone-400">
                        {formatDateTime(tx.createdAt)}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono-num text-xs font-bold shrink-0 ${
                      isCredit
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {isCredit ? '+' : '-'}
                    {formatInr(tx.amountInr)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

export function QrProfileTab({
  accent,
  accentText,
  isGoogleSignedIn,
  googleSigningIn,
  googleAuthError,
  onGoogleSignIn,
  onSignOut,
  customerName,
  customerEmail,
  customerPhone,
  customerAvatar,
  totalOrders,
  totalSpentInr,
  onOpenAccountView,
  isAreaQr,
  effectiveTableNumber,
  areaCleanPromptOpen,
  areaCleanTableDraft,
  onAreaCleanTableDraftChange,
  onCancelAreaCleanPrompt,
  cleaningSubmitting,
  alreadyCleaned,
  onRequestCleanTable,
}: {
  accent: string;
  accentText: string;
  isGoogleSignedIn: boolean;
  googleSigningIn: boolean;
  googleAuthError: string;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAvatar: string;
  totalOrders: number;
  totalSpentInr: number;
  onOpenAccountView: (view: QrAccountModalView) => void;
  isAreaQr: boolean;
  effectiveTableNumber: string;
  areaCleanPromptOpen: boolean;
  areaCleanTableDraft: string;
  onAreaCleanTableDraftChange: (v: string) => void;
  onCancelAreaCleanPrompt: () => void;
  cleaningSubmitting: boolean;
  alreadyCleaned: boolean;
  onRequestCleanTable: (explicitTableNumber?: string) => void;
}) {
  return (
    <div className="space-y-4">
      {!isGoogleSignedIn ? (
        <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-6 text-center space-y-4 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)]">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-xl font-bold"
            style={{ backgroundColor: `${accent}18`, color: accent }}
          >
            <GoogleMark className="w-7 h-7" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
              Your Guest Account
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-xs mx-auto leading-relaxed">
              Sign in with Google to save your order history, earn wallet rewards, and checkout faster.
            </p>
          </div>
          {googleAuthError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {googleAuthError}
            </p>
          )}
          <button
            type="button"
            disabled={googleSigningIn}
            onClick={onGoogleSignIn}
            className="w-full h-12 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-bold text-stone-900 dark:text-stone-100 inline-flex items-center justify-center gap-2.5 transition-colors shadow-xs disabled:opacity-60"
          >
            <GoogleMark className="w-4 h-4" />
            <span>{googleSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>
        </section>
      ) : (
        <>
          <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-5 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.08)] space-y-4">
            <div className="flex items-center gap-3.5">
              {customerAvatar ? (
                <img
                  src={customerAvatar}
                  alt={customerName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div
                  className="w-14 h-14 rounded-2xl font-display font-bold text-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  {(customerName || 'G').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                  {customerName || 'Guest'}
                </h2>
                {customerEmail && (
                  <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{customerEmail}</span>
                  </div>
                )}
                {customerPhone && (
                  <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono-num">{customerPhone}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-stone-100 dark:border-stone-800">
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/70 px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Total Orders
                </div>
                <div className="font-mono-num text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {totalOrders}
                </div>
              </div>
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900/70 px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Total Spent
                </div>
                <div className="font-mono-num text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {formatInr(totalSpentInr)}
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-[0_4px_18px_-10px_rgba(15,23,42,0.08)]">
            <button
              type="button"
              onClick={() => onOpenAccountView('edit')}
              className="w-full px-4 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-stone-800 dark:text-stone-100">
                <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-600 dark:text-stone-300">
                  <Pencil className="w-4 h-4" />
                </span>
                <span>Edit Profile</span>
              </span>
              <ChevronRight className="w-4 h-4 text-stone-400" />
            </button>

            <button
              type="button"
              onClick={() => onOpenAccountView('complaints')}
              className="w-full px-4 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-stone-800 dark:text-stone-100">
                <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-600 dark:text-stone-300">
                  <MessageSquareWarning className="w-4 h-4" />
                </span>
                <span>Report an Issue</span>
              </span>
              <ChevronRight className="w-4 h-4 text-stone-400" />
            </button>

            <button
              type="button"
              onClick={() => onOpenAccountView('privacy')}
              className="w-full px-4 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-stone-800 dark:text-stone-100">
                <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-600 dark:text-stone-300">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <span>Privacy &amp; Account</span>
              </span>
              <ChevronRight className="w-4 h-4 text-stone-400" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full px-4 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-rose-50/70 dark:hover:bg-rose-950/25 transition-colors"
            >
              <span className="flex items-center gap-3 text-sm font-semibold text-rose-600 dark:text-rose-400">
                <span className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <LogOut className="w-4 h-4" />
                </span>
                <span>Sign Out</span>
              </span>
              <ChevronRight className="w-4 h-4 text-rose-300 dark:text-rose-700" />
            </button>
          </section>
        </>
      )}

      {/* Subtle Table Cleaning Request Card */}
      <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-4 shadow-[0_4px_18px_-10px_rgba(15,23,42,0.08)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Need Table Cleaning?
            </div>
            <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {effectiveTableNumber
                ? `Notify a waiter for Table ${effectiveTableNumber}`
                : 'Send a quick request to our floor staff'}
            </div>
          </div>
          {alreadyCleaned ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>Sent</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={cleaningSubmitting}
              onClick={() => void onRequestCleanTable()}
              className="h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 transition-colors disabled:opacity-60"
              style={{
                borderColor: `${accent}66`,
                color: accent,
                backgroundColor: `${accent}0D`,
              }}
            >
              {cleaningSubmitting ? 'Sending...' : 'Request'}
            </button>
          )}
        </div>

        {areaCleanPromptOpen && isAreaQr && !alreadyCleaned && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onRequestCleanTable(areaCleanTableDraft);
            }}
            className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800"
          >
            <input
              value={areaCleanTableDraft}
              onChange={(e) => onAreaCleanTableDraftChange(e.target.value)}
              placeholder="Table no. (e.g. T4)"
              className="flex-1 h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100"
            />
            <button
              type="submit"
              disabled={cleaningSubmitting}
              className="h-10 px-3.5 rounded-xl text-xs font-bold shrink-0"
              style={{ backgroundColor: accent, color: accentText }}
            >
              Send
            </button>
            <button
              type="button"
              onClick={onCancelAreaCleanPrompt}
              className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300"
            >
              Cancel
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
