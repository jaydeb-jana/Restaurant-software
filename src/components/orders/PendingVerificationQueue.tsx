import { AlertOctagon, Check, Clock, Eye, ShieldAlert, X } from 'lucide-react';
import { formatInr } from '../../lib/restaurant-engine';
import { formatOrderTypeDisplay, formatPaymentStatusLabel } from '../../lib/orders-helpers';
import type { OrderRecord } from '../../types/restaurant';

interface PendingVerificationQueueProps {
  orders: OrderRecord[];
  busyOrderId: number | null;
  canApprove?: boolean;
  canReject?: boolean;
  onApprove: (order: OrderRecord) => void;
  onReject: (order: OrderRecord) => void;
  onViewDetails?: (order: OrderRecord) => void;
  compact?: boolean;
}

function formatTableLabel(tableNumber: string): string {
  const cleaned = tableNumber.trim();
  return /^table\b/i.test(cleaned) ? cleaned : `Table ${cleaned}`;
}

function formatWaitAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return 'Just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function PendingVerificationQueue({
  orders,
  busyOrderId,
  canApprove = true,
  canReject = true,
  onApprove,
  onReject,
  onViewDetails,
  compact = false,
}: PendingVerificationQueueProps) {
  if (!orders || orders.length === 0) return null;

  return (
    <section
      data-testid="pending-verification-section"
      aria-label="Flagged orders awaiting verification"
      className="rounded-xl border border-red-200/90 dark:border-red-900/60 bg-white dark:bg-[#181F26] border-l-[3px] border-l-red-600 p-4 space-y-3.5 shadow-[0_1px_3px_rgba(220,38,38,0.06)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-red-100/80 dark:border-red-950/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/70 text-red-600 dark:text-red-400 shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                Pending Verification
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-semibold font-mono-num">
                <AlertOctagon className="w-3 h-3" />
                {orders.length} Held
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Blocked from Kitchen (KOT) by Auto Filter — verify guest before sending to chef
            </p>
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      <div
        className={`grid grid-cols-1 ${
          compact ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'
        } gap-3`}
      >
        {orders.map((ord) => {
          const isBusy = busyOrderId === ord.id;
          const risk = ord.riskAssessment;
          const reasons = risk?.reasons || [];

          return (
            <article
              key={ord.id}
              data-testid={`verification-order-card-${ord.orderNumber}`}
              className="bg-red-50/25 dark:bg-[#1A1416] border border-red-200/80 dark:border-red-900/50 rounded-xl p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                {/* Top Row */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[12.5px] font-semibold font-mono-num text-stone-900 dark:text-stone-100">
                        #{ord.orderNumber}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-700 dark:text-red-300 bg-red-100/80 dark:bg-red-950/70 border border-red-200/80 dark:border-red-800/60 px-1.5 py-0.5 rounded-md font-mono-num">
                        Risk {risk?.riskScore ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-stone-500 dark:text-stone-400">
                        <Clock className="w-2.5 h-2.5" />
                        {formatWaitAgo(ord.createdAt)}
                      </span>
                    </div>

                    <div className="mt-1.5 text-sm font-semibold text-stone-900 dark:text-stone-100 break-words leading-snug">
                      {ord.customerName || 'Walk-in Guest'}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium uppercase tracking-wide">
                      <span className="text-stone-600 dark:text-stone-300">
                        {formatOrderTypeDisplay(ord.orderType)}
                      </span>
                      {ord.tableNumber && (
                        <>
                          <span className="text-stone-300 dark:text-stone-700">·</span>
                          <span className="text-amber-700 dark:text-amber-400">
                            {formatTableLabel(ord.tableNumber)}
                          </span>
                        </>
                      )}
                      {ord.customerPhone && (
                        <>
                          <span className="text-stone-300 dark:text-stone-700">·</span>
                          <span className="font-mono-num font-normal normal-case text-stone-400 dark:text-stone-500">
                            {ord.customerPhone}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[15px] font-semibold font-mono-num text-stone-900 dark:text-stone-100 leading-tight">
                      {formatInr(ord.totalInr)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide mt-0.5 text-red-600 dark:text-red-400">
                      {formatPaymentStatusLabel(ord.paymentStatus)}
                    </div>
                  </div>
                </div>

                {/* Red Flag Reason Badges & Explanations */}
                {reasons.length > 0 && (
                  <div className="rounded-lg bg-red-50/90 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 p-2.5 space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {reasons.map((r, idx) => (
                        <span
                          key={`${r.code}-${idx}`}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-red-600 text-white text-[10.5px] font-semibold"
                        >
                          {r.label}
                        </span>
                      ))}
                    </div>
                    <ul className="space-y-0.5">
                      {reasons.map((r, idx) => (
                        <li
                          key={`d-${r.code}-${idx}`}
                          className="text-[11px] text-red-800 dark:text-red-200 leading-snug"
                        >
                          • {r.detail}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Items List */}
                <div className="rounded-lg bg-white dark:bg-[#181F26] border border-stone-200/70 dark:border-stone-800 px-3 py-2 divide-y divide-stone-100 dark:divide-stone-800/70">
                  {(ord.items || []).map((item) => (
                    <div
                      key={item.id}
                      className="py-1 first:pt-0 last:pb-0 flex items-start justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-stone-800 dark:text-stone-100 leading-snug">
                        <span className="font-mono-num font-semibold text-amber-700 dark:text-amber-400 mr-1.5">
                          {item.quantity}×
                        </span>
                        {item.itemName}
                        {item.variantName ? ` (${item.variantName})` : ''}
                      </span>
                      <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400 shrink-0">
                        {formatInr(item.lineTotalInr)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-0.5">
                {canApprove && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onApprove(ord)}
                    data-testid={`verify-approve-btn-${ord.orderNumber}`}
                    className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Updating...' : 'Verify & Send'}</span>
                  </button>
                )}
                {canReject && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onReject(ord)}
                    data-testid={`verify-reject-btn-${ord.orderNumber}`}
                    className="h-9 inline-flex items-center justify-center gap-1 px-3 rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-stone-900 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50 text-red-600 dark:text-red-400 text-xs font-semibold transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                )}
                {onViewDetails && (
                  <button
                    type="button"
                    onClick={() => onViewDetails(ord)}
                    aria-label={`View details for ${ord.orderNumber}`}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
