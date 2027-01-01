import {
  Printer,
  Wallet,
  RotateCcw,
  Trash2,
  MapPin,
  Phone,
  Clock,
  Receipt,
  CreditCard,
  StickyNote,
  CheckCircle2,
  Ban,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Mail,
  Smartphone,
  Calendar,
  Award,
  Sparkles,
  ChefHat,
  Layers,
} from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import { deriveOrderTaxMeta, formatInr } from '../../lib/restaurant-engine';
import {
  ORDER_STATUS_META,
  canCollectOrderPayment,
  canPrintOrderInvoice,
  formatOrderTypeDisplay,
  formatPaymentStatusLabel,
  getCancelledItemDetailsMap,
  getOrderPartialCancellationSummary,
} from '../../lib/orders-helpers';
import type { OrderRecord, Tenant } from '../../types/restaurant';

interface OrderDetailsModalProps {
  order: OrderRecord | null;
  tenant?: Tenant;
  canDelete: boolean;
  canRefund: boolean;
  canCollectPayment?: boolean;
  relatedOrdersCount?: number;
  combinedDueInr?: number;
  onClose: () => void;
  onCollectPayment: (order: OrderRecord) => void;
  onPayAll?: (order: OrderRecord) => void;
  onRefund: (order: OrderRecord) => void;
  onDelete: (order: OrderRecord) => void;
  onPrintBill?: (order: OrderRecord) => void;
  onPrintKitchenSlip?: (order: OrderRecord) => void;
  onRestoreItem?: (order: OrderRecord, item: OrderRecord['items'][number]) => void;
  restoringItemId?: number | null;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatMonthYear(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function getGuestInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'G';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getPhoneDigitCount(phone: string): number {
  return (phone || '').replace(/\D/g, '').length;
}

export function OrderDetailsModal({
  order,
  tenant,
  canDelete,
  canRefund,
  canCollectPayment = true,
  relatedOrdersCount = 0,
  combinedDueInr,
  onClose,
  onCollectPayment,
  onPayAll,
  onRefund,
  onDelete,
  onPrintBill,
  onPrintKitchenSlip,
  onRestoreItem,
  restoringItemId = null,
}: OrderDetailsModalProps) {
  if (!order) return null;

  const statusMeta = ORDER_STATUS_META[order.status] || {
    label: order.status,
    textClass: 'text-stone-700 dark:text-stone-300',
  };

  const isPaid = order.paymentStatus === 'paid';
  const isRefunded = order.paymentStatus === 'refunded';
  const showCollectPayment = canCollectPayment && canCollectOrderPayment(order);
  const awaitingAcceptanceForPayment =
    (order.status === 'new' || order.status === 'held') &&
    !isPaid &&
    !isRefunded &&
    order.balanceDueInr > 0;
  const showRefund =
    canRefund &&
    !isRefunded &&
    (order.paymentStatus === 'paid' || order.paymentStatus === 'partial') &&
    order.paidInr > 0;

  const refundHistoryEntry = isRefunded
    ? [...(order.statusHistory || [])].reverse().find((h) => /^Refunded\b/i.test(h.note || ''))
    : undefined;

  const cancelSummary = getOrderPartialCancellationSummary(order);
  const cancelDetailsMap = getCancelledItemDetailsMap(order);
  const isPartiallyCancelled =
    order.status !== 'cancelled' && cancelSummary.cancelledCount > 0;

  return (
    <ModalDialog
      open={Boolean(order)}
      onClose={onClose}
      title={`Order ${order.orderNumber}`}
      subtitle={`${formatOrderTypeDisplay(order.orderType)}${
        order.tableNumber ? ` · Table ${order.tableNumber}` : ''
      } · Placed ${formatDateTime(order.createdAt)}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Top Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Status
            </div>
            <div className={`mt-1 text-sm font-semibold ${statusMeta.textClass}`}>
              {statusMeta.label}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Payment
            </div>
            <div
              className={`mt-1 text-sm font-semibold capitalize ${
                isPaid
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isRefunded
                  ? 'text-stone-500 dark:text-stone-400'
                  : order.paymentStatus === 'partial'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {formatPaymentStatusLabel(order.paymentStatus)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Grand Total
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100">
              {formatInr(order.totalInr)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Balance Due
            </div>
            <div
              className={`mt-1 text-sm font-bold font-mono-num ${
                order.balanceDueInr > 0 && !isRefunded && order.status !== 'cancelled'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isRefunded || order.status === 'cancelled'
                ? formatInr(0)
                : formatInr(order.balanceDueInr)}
            </div>
          </div>
        </div>

        {/* Refund Settlement Record Callout */}
        {isRefunded && refundHistoryEntry?.note && (
          <div
            data-testid="details-refund-summary"
            className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-amber-50/85 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-900/60 text-xs text-amber-950 dark:text-amber-200"
          >
            <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold">Refund Closed</div>
              <div className="text-amber-900/90 dark:text-amber-200/90 break-words">
                {refundHistoryEntry.note}
              </div>
              <div className="text-[11px] text-amber-800/75 dark:text-amber-300/75">
                {refundHistoryEntry.changedByName} · {formatDateTime(refundHistoryEntry.createdAt)}
              </div>
            </div>
          </div>
        )}

        {/* Partial Kitchen Cancellation Summary Callout */}
        {isPartiallyCancelled && (
          <div
            data-testid="details-partial-cancel-summary"
            className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-red-50/85 dark:bg-red-950/30 border border-red-200/90 dark:border-red-900/60 text-xs text-red-950 dark:text-red-200"
          >
            <Ban className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-bold">
                Partial Order Cancellation · {cancelSummary.cancelledCount}{' '}
                {cancelSummary.cancelledCount === 1 ? 'dish' : 'dishes'} cancelled by Kitchen
              </div>
              <ul className="space-y-0.5 text-red-900/90 dark:text-red-200/90">
                {cancelSummary.details.map((d) => (
                  <li key={d.itemId} className="break-words">
                    <span className="font-semibold">
                      {d.quantity}× {d.itemName}
                    </span>{' '}
                    ({formatInr(d.removedAmountInr)} removed) — {d.reason}
                    {d.markedMenuOutOfStock ? ' · Menu marked Out of Stock' : ''}
                    <span className="text-[11px] text-red-700/80 dark:text-red-300/80">
                      {' '}
                      · by {d.changedByName}
                      {d.createdAt ? ` · ${formatDateTime(d.createdAt)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              {cancelSummary.refundDueInr > 0 && (
                <div className="pt-0.5 font-bold text-red-700 dark:text-red-300">
                  Refund Due (Overpaid): {formatInr(cancelSummary.refundDueInr)}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Customer & Logistics Details */}
        {(() => {
          const profile = order.customerProfile || null;
          const risk = order.riskAssessment || null;
          const displayName = order.customerName || profile?.fullName || 'Walk-in Guest';
          const displayPhone = order.customerPhone || profile?.phone || '';
          const phoneDigits = getPhoneDigitCount(displayPhone);
          const hasValidPhone = phoneDigits >= 10;
          const totalOrders = profile?.totalOrders ?? 0;
          const paidOrders = profile?.paidOrders ?? 0;
          const completedOrders = profile?.completedOrders ?? 0;
          const cancelledOrders = profile?.cancelledOrders ?? 0;
          const isRestricted =
            profile?.accessStatus === 'blocked' || profile?.accessStatus === 'suspended';
          const isFlagged = risk?.verdict === 'flagged';
          const highCancelRate = cancelledOrders >= 3 && cancelledOrders > completedOrders;

          const trustBadge = isRestricted
            ? {
                label: profile?.accessStatus === 'blocked' ? 'Blocked Guest' : 'Suspended Guest',
                tone: 'border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
                Icon: ShieldAlert,
              }
            : isFlagged || highCancelRate
            ? {
                label: isFlagged ? 'Needs Check' : 'High Cancellations',
                tone: 'border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
                Icon: ShieldAlert,
              }
            : completedOrders >= 3 || paidOrders >= 3
            ? {
                label: 'Verified Regular',
                tone: 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
                Icon: ShieldCheck,
              }
            : profile?.hasAccount || paidOrders >= 1
            ? {
                label: profile?.hasAccount ? 'Verified Account' : 'Verified Guest',
                tone: 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300',
                Icon: UserCheck,
              }
            : totalOrders >= 2
            ? {
                label: 'Returning Guest',
                tone: 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300',
                Icon: Sparkles,
              }
            : {
                label: 'New Guest',
                tone: 'border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300',
                Icon: UserCheck,
              };

          const TrustIcon = trustBadge.Icon;
          const trustClues: Array<{ key: string; icon: typeof Mail; label: string }> = [];
          if (profile?.hasAccount) {
            trustClues.push({ key: 'account', icon: UserCheck, label: 'Signed-in account' });
          }
          if (profile?.membershipTier && profile.membershipTier !== 'Bronze') {
            trustClues.push({
              key: 'tier',
              icon: Award,
              label: `${profile.membershipTier} tier`,
            });
          }
          if (profile?.memberSince) {
            trustClues.push({
              key: 'since',
              icon: Calendar,
              label: `Member since ${formatMonthYear(profile.memberSince)}`,
            });
          }
          if (profile && profile.loyaltyPoints > 0) {
            trustClues.push({
              key: 'pts',
              icon: Sparkles,
              label: `${profile.loyaltyPoints} pts`,
            });
          }
          if (profile && profile.walletBalanceInr > 0) {
            trustClues.push({
              key: 'wallet',
              icon: Wallet,
              label: `Wallet ${formatInr(profile.walletBalanceInr)}`,
            });
          }
          const deviceLabel = profile?.lastDeviceName || risk?.deviceId || '';
          if (deviceLabel) {
            trustClues.push({
              key: 'device',
              icon: Smartphone,
              label: deviceLabel.length > 26 ? `${deviceLabel.slice(0, 26)}…` : deviceLabel,
            });
          }

          return (
            <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-4 text-sm">
              <div
                data-testid="details-guest-card"
                className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-900/40 p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                    Guest Details
                  </span>
                  <span
                    data-testid="details-guest-trust-badge"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold whitespace-nowrap ${trustBadge.tone}`}
                  >
                    <TrustIcon className="w-3 h-3 shrink-0" />
                    <span>{trustBadge.label}</span>
                  </span>
                </div>

                {/* Identity Header */}
                <div className="flex items-start gap-3">
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={displayName}
                      className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-center shrink-0">
                      {getGuestInitials(displayName)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold text-stone-900 dark:text-stone-100 leading-tight truncate">
                      {displayName}
                      {order.priority !== 'normal' && (
                        <span className="ml-1.5 text-[11px] font-semibold uppercase text-amber-700 dark:text-amber-400">
                          · {order.priority}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-400">
                      {displayPhone ? (
                        <a
                          href={`tel:${displayPhone}`}
                          className="inline-flex items-center gap-1 font-mono-num hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
                        >
                          <Phone className="w-3 h-3 shrink-0 text-stone-400" />
                          <span>{displayPhone}</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-stone-400 dark:text-stone-500">
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>No phone saved</span>
                        </span>
                      )}

                      {hasValidPhone ? (
                        <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                          Valid 10+ digit no.
                        </span>
                      ) : displayPhone ? (
                        <span className="text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                          Short number
                        </span>
                      ) : null}
                    </div>

                    {profile?.email && (
                      <a
                        href={`mailto:${profile.email}`}
                        className="flex items-center gap-1 text-[11.5px] text-stone-500 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 truncate transition-colors"
                      >
                        <Mail className="w-3 h-3 shrink-0 text-stone-400" />
                        <span className="truncate">{profile.email}</span>
                      </a>
                    )}

                    {order.tableNumber && (
                      <div className="text-[11.5px] text-stone-500 dark:text-stone-400">
                        Table {order.tableNumber}
                        {order.tableZone ? ` (${order.tableZone})` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {/* Genuine History Metrics */}
                {profile && (
                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-stone-100 dark:border-stone-800">
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
                        Orders
                      </div>
                      <div className="mt-0.5 text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100">
                        {totalOrders}
                      </div>
                      {totalOrders <= 1 && (
                        <div className="text-[10px] text-stone-400 dark:text-stone-500">
                          First visit
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
                        Paid
                      </div>
                      <div className="mt-0.5 text-sm font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                        {paidOrders}
                      </div>
                      {cancelledOrders > 0 ? (
                        <div className="text-[10px] font-medium text-red-600 dark:text-red-400">
                          {cancelledOrders} cancelled
                        </div>
                      ) : (
                        <div className="text-[10px] text-stone-400 dark:text-stone-500">
                          0 cancelled
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
                        Spent
                      </div>
                      <div className="mt-0.5 text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 truncate">
                        {formatInr(profile.totalSpentInr)}
                      </div>
                      <div className="text-[10px] text-stone-400 dark:text-stone-500">
                        {profile.membershipTier}
                      </div>
                    </div>
                  </div>
                )}

                {/* Real Trust Clues */}
                {trustClues.length > 0 && (
                  <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500 dark:text-stone-400">
                    {trustClues.map((clue) => {
                      const Icon = clue.icon;
                      return (
                        <span key={clue.key} className="inline-flex items-center gap-1 min-w-0">
                          <Icon className="w-3 h-3 shrink-0 text-stone-400 dark:text-stone-500" />
                          <span className="truncate">{clue.label}</span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Restriction or Risk Alert */}
                {(isRestricted || isFlagged) && (
                  <div className="rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/35 px-2.5 py-2 text-[11px] text-red-800 dark:text-red-300 space-y-0.5">
                    {isRestricted && (
                      <div>
                        <span className="font-semibold capitalize">
                          Account {profile?.accessStatus}
                        </span>
                        {profile?.restrictionReason ? ` — ${profile.restrictionReason}` : ''}
                      </div>
                    )}
                    {isFlagged && risk?.reasons && risk.reasons.length > 0 && (
                      <div>
                        <span className="font-semibold">Flagged:</span>{' '}
                        {risk.reasons.map((r) => r.label).join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 p-3.5 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                  Notes &amp; Delivery
                </div>
                {order.deliveryAddress ? (
                  <div className="flex items-start gap-1.5 text-xs text-stone-700 dark:text-stone-300">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-400" />
                    <span>{order.deliveryAddress}</span>
                  </div>
                ) : (
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {tenant?.name ? `${tenant.name} · ` : ''}
                    {formatOrderTypeDisplay(order.orderType)} service
                  </div>
                )}
                {order.deliveryInstructions && (
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Delivery note: {order.deliveryInstructions}
                  </div>
                )}
                {order.notes && (
                  <div className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 rounded-lg px-2.5 py-1.5">
                    <StickyNote className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{order.notes}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Itemized Bill Table */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5" />
              <span>Ordered Items ({order.items?.length || 0})</span>
            </h4>
            {tenant?.gstin && (
              <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                GSTIN: {tenant.gstin}
              </span>
            )}
          </div>
          <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {(order.items || []).map((item) => {
                const cancelled = item.kitchenStatus === 'cancelled';
                const cancelDetail = cancelled ? cancelDetailsMap.get(item.id) : undefined;
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 flex items-start justify-between gap-3 ${
                      cancelled
                        ? 'bg-red-50/60 dark:bg-red-950/20 border-l-2 border-l-red-400 dark:border-l-red-700'
                        : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-xs font-bold font-mono-num ${
                            cancelled
                              ? 'text-red-500 dark:text-red-400 line-through'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {item.quantity}x
                        </span>
                        <span
                          className={`text-sm font-medium ${
                            cancelled
                              ? 'text-stone-500 dark:text-stone-400 line-through decoration-red-400/80'
                              : 'text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {item.itemName}
                        </span>
                        {item.variantName && (
                          <span
                            className={`text-xs text-stone-500 dark:text-stone-400 ${
                              cancelled ? 'line-through' : ''
                            }`}
                          >
                            ({item.variantName})
                          </span>
                        )}
                      </div>
                      {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                        <div
                          className={`mt-0.5 pl-6 text-xs text-stone-500 dark:text-stone-400 ${
                            cancelled ? 'line-through' : ''
                          }`}
                        >
                          + {item.addonsJson.map((a) => `${a.name} (${formatInr(a.price)})`).join(', ')}
                        </div>
                      )}
                      {item.specialInstructions && (
                        <div className="mt-1 pl-6 text-xs text-amber-700 dark:text-amber-400">
                          Note: {item.specialInstructions}
                        </div>
                      )}
                      {cancelled && cancelDetail && (
                        <div className="mt-1.5 pl-6 space-y-0.5 text-xs text-red-800 dark:text-red-300">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800/70 text-[10px] font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
                              Cancelled by Kitchen
                            </span>
                            {cancelDetail.markedMenuOutOfStock && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/80 dark:bg-stone-900 border border-red-200/80 dark:border-red-800/60 text-[10px] font-semibold text-red-700 dark:text-red-300">
                                Menu Out of Stock
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="font-semibold">Reason:</span>{' '}
                            <span>{cancelDetail.reason}</span>
                          </div>
                          <div className="text-[11px] text-red-700/75 dark:text-red-400/75">
                            by {cancelDetail.changedByName}
                            {cancelDetail.createdAt
                              ? ` · ${formatDateTime(cancelDetail.createdAt)}`
                              : ''}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-semibold font-mono-num ${
                          cancelled
                            ? 'text-red-500 dark:text-red-400 line-through'
                            : 'text-stone-900 dark:text-stone-100'
                        }`}
                      >
                        {formatInr(item.lineTotalInr)}
                      </div>
                      <div
                        className={`text-[11px] ${
                          cancelled
                            ? 'font-semibold text-red-600 dark:text-red-400'
                            : 'capitalize text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {cancelled ? 'Not billed' : item.kitchenStatus}
                      </div>
                      {cancelled &&
                        onRestoreItem &&
                        order.status !== 'completed' &&
                        order.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={restoringItemId === item.id}
                            data-testid={`details-restore-item-btn-${item.id}`}
                            onClick={() => onRestoreItem(order, item)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{restoringItemId === item.id ? 'Restoring...' : 'Restore'}</span>
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Totals Breakdown */}
            <div className="bg-stone-50/80 dark:bg-stone-900/50 border-t border-stone-200 dark:border-stone-800 px-4 py-3 space-y-1.5 text-xs">
              {isPartiallyCancelled && (
                <div className="flex justify-between text-red-700 dark:text-red-400">
                  <span>Cancelled Items (Excluded from Subtotal)</span>
                  <span className="font-mono-num font-medium line-through">
                    {formatInr(cancelSummary.removedAmountInr)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>Subtotal</span>
                <span className="font-mono-num font-medium">{formatInr(order.subtotalInr)}</span>
              </div>
              {order.discountInr > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>
                    Discount{order.couponCode ? ` (${order.couponCode})` : ''}
                  </span>
                  <span className="font-mono-num font-medium">-{formatInr(order.discountInr)}</span>
                </div>
              )}
              {(() => {
                const taxMeta = deriveOrderTaxMeta(order, tenant?.socialLinksJson?.taxInclusive);
                return (
                  <div className="flex justify-between text-stone-600 dark:text-stone-400">
                    <span>
                      {taxMeta.isInclusive
                        ? `Includes GST / Tax${taxMeta.effectiveRatePercent > 0 ? ` (${taxMeta.effectiveRatePercent}%)` : ''}`
                        : `GST / Tax${taxMeta.effectiveRatePercent > 0 ? ` (${taxMeta.effectiveRatePercent}%)` : ''}`}
                    </span>
                    <span className="font-mono-num font-medium">
                      {taxMeta.isInclusive || order.taxInr <= 0
                        ? formatInr(order.taxInr)
                        : `+${formatInr(order.taxInr)}`}
                    </span>
                  </div>
                );
              })()}
              {order.deliveryChargeInr > 0 && (
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>Delivery Charge</span>
                  <span className="font-mono-num font-medium">
                    {formatInr(order.deliveryChargeInr)}
                  </span>
                </div>
              )}
              {order.serviceChargeInr > 0 && (
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>{tenant?.socialLinksJson?.serviceChargeLabel?.trim() || 'Service Charge'}</span>
                  <span className="font-mono-num font-medium">
                    {formatInr(order.serviceChargeInr)}
                  </span>
                </div>
              )}
              <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-700 flex justify-between text-sm font-bold text-stone-900 dark:text-stone-100">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatInr(order.totalInr)}</span>
              </div>
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>Paid So Far</span>
                <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatInr(order.paidInr)}
                </span>
              </div>
              {order.paidInr > order.totalInr + 0.5 && order.paymentStatus !== 'refunded' && (
                <div className="flex justify-between text-red-700 dark:text-red-400 font-bold pt-1 border-t border-red-200/70 dark:border-red-900/50">
                  <span>Refund Due (Overpaid)</span>
                  <span className="font-mono-num">
                    {formatInr(order.paidInr - order.totalInr)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Payments Recorded */}
        {Array.isArray(order.payments) && order.payments.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-2 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>Payments ({order.payments.length})</span>
            </h4>
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-100 dark:divide-stone-800">
              {order.payments.map((p) => (
                <div
                  key={p.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 dark:text-stone-100 uppercase">
                      {p.method}
                      <span className="ml-2 font-normal text-stone-500 dark:text-stone-400 normal-case">
                        Ref: {p.referenceNo || '—'}
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                      {p.recordedByName} · {formatDateTime(p.createdAt)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold font-mono-num text-stone-900 dark:text-stone-100">
                      {formatInr(p.amountInr)}
                    </div>
                    <div
                      className={`text-[11px] capitalize ${
                        p.status === 'refunded'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {p.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Status Audit Timeline */}
        {Array.isArray(order.statusHistory) && order.statusHistory.length > 0 && (
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Order Activity Timeline</span>
            </h4>
            <div className="space-y-2 border-l border-stone-200 dark:border-stone-800 ml-2 pl-4">
              {order.statusHistory.map((h) => (
                <div key={h.id} className="relative text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 absolute -left-[23px] top-0.5 bg-white dark:bg-[#181F26]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-stone-900 dark:text-stone-100 capitalize">
                      {h.toStatus.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-stone-400 dark:text-stone-500">
                      {formatDateTime(h.createdAt)}
                    </span>
                  </div>
                  <div className="text-stone-500 dark:text-stone-400">
                    {h.changedByName}
                    {h.note ? ` — ${h.note}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Bar */}
        <div className="sticky -bottom-6 -mx-6 px-5 sm:px-6 py-3.5 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-sm border-t border-stone-200 dark:border-stone-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 no-print">
          <div className="flex flex-wrap items-center gap-2">
            {onPrintKitchenSlip && order.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => onPrintKitchenSlip(order)}
                data-testid="details-kitchen-slip-btn"
                title="Print / save Kitchen Slip (KOT) — does not affect Kitchen Display"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/35 hover:bg-amber-100/80 dark:hover:bg-amber-950/60 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ChefHat className="w-3.5 h-3.5 shrink-0" />
                <span>Kitchen Slip</span>
              </button>
            )}
            {canPrintOrderInvoice(order.status) && (
              <button
                type="button"
                onClick={() => (onPrintBill ? onPrintBill(order) : window.print())}
                data-testid="details-print-bill-btn"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Print Bill</span>
              </button>
            )}
            {showRefund && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRefund(order);
                }}
                data-testid="details-refund-btn"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/45 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Refund ({formatInr(order.paidInr)})</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(order);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-900 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Delete</span>
              </button>
            )}
          </div>

          {showCollectPayment ? (
            <div className="flex items-center gap-2 sm:justify-end">
              {relatedOrdersCount > 0 && onPayAll && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPayAll(order);
                  }}
                  data-testid="details-pay-all-btn"
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-lg border border-amber-600/50 dark:border-amber-500/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-amber-900 dark:text-amber-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Pay All ({relatedOrdersCount + 1})
                    {typeof combinedDueInr === 'number' && combinedDueInr > 0
                      ? ` · ${formatInr(combinedDueInr)}`
                      : ''}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCollectPayment(order);
                }}
                data-testid="details-collect-payment-btn"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Collect {formatInr(order.balanceDueInr)}</span>
              </button>
            </div>
          ) : awaitingAcceptanceForPayment ? (
            <span
              data-testid="details-payment-locked-hint"
              className="text-xs font-medium text-amber-800 dark:text-amber-300"
            >
              Accept order before collecting payment
            </span>
          ) : null}
        </div>
      </div>
    </ModalDialog>
  );
}
