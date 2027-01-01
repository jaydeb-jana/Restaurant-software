import React from 'react';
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
} from 'lucide-react';
import { formatInr } from '../../lib/restaurant-engine';
import {
  GoogleMark,
  type QrAccountModalView,
  type QrCustomerHistoryResponse,
} from './QrCustomerModals';
import type { CouponRecord, OrderRecord } from '../../types/restaurant';

const ORDER_STEPS = [
  { key: 'new', label: 'Placed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
  { key: 'completed', label: 'Done' },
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

function getOrderStatusStyle(status: string): string {
  switch (status) {
    case 'completed':
    case 'served':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/60';
    case 'ready':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60';
    case 'preparing':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900/60';
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';
  }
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
  onReorder,
  onBrowseMenu,
  rating,
  onRatingChange,
  feedbackComment,
  onFeedbackCommentChange,
  feedbackSent,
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
  onReorder: (order: OrderRecord) => void;
  onBrowseMenu: () => void;
  rating: number;
  onRatingChange: (n: number) => void;
  feedbackComment: string;
  onFeedbackCommentChange: (v: string) => void;
  feedbackSent: boolean;
  onSubmitFeedback: (e: React.FormEvent) => void;
}) {
  const activeStepIdx = activeOrder
    ? Math.max(
        0,
        ORDER_STEPS.findIndex(
          (s) =>
            s.key ===
            (activeOrder.status === 'out_for_delivery' ? 'ready' : activeOrder.status)
        )
      )
    : -1;

  const canRate =
    activeOrder &&
    ['ready', 'served', 'completed'].includes(activeOrder.status) &&
    !feedbackSent;

  return (
    <div className="space-y-4">
      {activeOrder && (
        <section
          aria-label="Live order status"
          className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-4 sm:p-5 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.1)] space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live Order</span>
              </div>
              <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 mt-0.5 font-mono-num">
                #{activeOrder.orderNumber}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {activeOrder.tableNumber ? `Table ${activeOrder.tableNumber} · ` : ''}
                {formatDateTime(activeOrder.createdAt)}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono-num text-base font-bold text-stone-900 dark:text-stone-100">
                {formatInr(activeOrder.totalInr)}
              </div>
              <span
                className={`inline-block mt-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold capitalize ${getOrderStatusStyle(
                  activeOrder.status
                )}`}
              >
                {activeOrder.status.replace(/_/g, ' ')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1 pt-1">
            {ORDER_STEPS.map((step, idx) => {
              const done = idx <= activeStepIdx;
              return (
                <div key={step.key} className="text-center space-y-1.5">
                  <div
                    className="h-1.5 rounded-full transition-colors"
                    style={{
                      backgroundColor: done ? accent : 'rgba(120,113,108,0.18)',
                    }}
                  />
                  <div
                    className={`text-[10.5px] font-semibold ${
                      done
                        ? 'text-stone-900 dark:text-stone-100'
                        : 'text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {step.label}
                  </div>
                </div>
              );
            })}
          </div>

          {activeOrder.items && activeOrder.items.length > 0 && (
            <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
              {activeOrder.items.map((line, i) => (
                <div
                  key={`${line.menuItemId || i}-${i}`}
                  className="flex items-center justify-between gap-2 text-xs text-stone-700 dark:text-stone-300"
                >
                  <span className="truncate">
                    <span className="font-mono-num font-bold">{line.quantity}×</span>{' '}
                    {line.itemName}
                    {line.variantName ? ` (${line.variantName})` : ''}
                  </span>
                  <span className="font-mono-num font-semibold shrink-0">
                    {formatInr(line.lineTotalInr)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {canRate && (
            <form
              onSubmit={onSubmitFeedback}
              className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-3"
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
                    className="w-10 h-10 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center transition-colors"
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
              <input
                value={feedbackComment}
                onChange={(e) => onFeedbackCommentChange(e.target.value)}
                placeholder="Share a quick note (optional)"
                className="w-full h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-xl text-xs font-bold transition-all hover:brightness-105"
                style={{ backgroundColor: accent, color: accentText }}
              >
                Submit Rating
              </button>
            </form>
          )}

          {feedbackSent && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-2 border-t border-stone-100 dark:border-stone-800">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Thanks for rating your dining experience.</span>
            </div>
          )}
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
              Sign in with Google to view past orders, live kitchen status, and reorder favorites in one tap.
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
              className="h-28 rounded-3xl bg-white dark:bg-[#171D24] border border-stone-200/80 dark:border-stone-800 animate-pulse"
            />
          ))}
        </div>
      ) : orders.length === 0 ? (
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
      ) : (
        <section className="space-y-3">
          <h2 className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 px-1">
            Order History ({orders.length})
          </h2>
          {orders.map((order) => (
            <article
              key={order.id}
              className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-4 shadow-[0_4px_18px_-10px_rgba(15,23,42,0.08)] space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100">
                    #{order.orderNumber}
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    {formatDateTime(order.createdAt)}
                    {order.tableNumber ? ` · Table ${order.tableNumber}` : ''}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold capitalize shrink-0 ${getOrderStatusStyle(
                    order.status
                  )}`}
                >
                  {order.status.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-2">
                {(order.items || [])
                  .map((l) => `${l.quantity}× ${l.itemName}`)
                  .join(', ') || 'Restaurant order'}
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-stone-100 dark:border-stone-800">
                <span className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100">
                  {formatInr(order.totalInr)}
                </span>
                {order.items && order.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onReorder(order)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-bold transition-colors hover:brightness-95"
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
          ))}
        </section>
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
