import { BellRing, Check, CheckCheck, Clock, Eye, X } from 'lucide-react';
import { formatInr } from '../../lib/restaurant-engine';
import { formatOrderTypeDisplay, formatPaymentStatusLabel } from '../../lib/orders-helpers';
import type { OrderRecord } from '../../types/restaurant';

interface IncomingNewOrdersQueueProps {
  orders: OrderRecord[];
  busyOrderId: number | null;
  acceptingAll: boolean;
  onAccept: (order: OrderRecord) => void;
  onReject: (order: OrderRecord) => void;
  onAcceptAll: (orders: OrderRecord[]) => void;
  onViewDetails: (order: OrderRecord) => void;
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
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m ago` : `${hrs}h ago`;
}

export function IncomingNewOrdersQueue({
  orders,
  busyOrderId,
  acceptingAll,
  onAccept,
  onReject,
  onAcceptAll,
  onViewDetails,
}: IncomingNewOrdersQueueProps) {
  if (!orders || orders.length === 0) return null;

  return (
    <section
      data-testid="incoming-new-orders-section"
      aria-label="New orders awaiting approval"
      className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-white dark:bg-[#181F26] border-l-[3px] border-l-amber-500 p-4 space-y-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
    >
      {/* Queue Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-stone-100 dark:border-stone-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 shrink-0">
            <BellRing className="w-4 h-4" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
            </span>
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                Incoming New Orders
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-[11px] font-semibold font-mono-num">
                {orders.length} Pending
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Accept to send immediately to kitchen or reject to cancel
            </p>
          </div>
        </div>

        {orders.length > 1 && (
          <button
            type="button"
            disabled={acceptingAll || busyOrderId !== null}
            onClick={() => onAcceptAll(orders)}
            data-testid="accept-all-new-orders-btn"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{acceptingAll ? 'Accepting...' : `Accept All (${orders.length})`}</span>
          </button>
        )}
      </div>

      {/* Incoming Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {orders.map((ord) => {
          const isBusy = busyOrderId === ord.id || acceptingAll;
          return (
            <article
              key={ord.id}
              data-testid={`incoming-order-card-${ord.orderNumber}`}
              className="bg-stone-50/40 dark:bg-[#141A21] border border-stone-200/85 dark:border-stone-800 rounded-xl p-3.5 flex flex-col justify-between gap-3 hover:border-stone-300/90 dark:hover:border-stone-700 transition-colors"
            >
              <div className="space-y-2.5">
                {/* Top Row: Order # + Wait Time + Total */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onViewDetails(ord)}
                        className="text-[12.5px] font-semibold font-mono-num text-stone-900 dark:text-stone-100 hover:text-amber-700 dark:hover:text-amber-400 text-left"
                      >
                        #{ord.orderNumber}
                      </button>
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200/60 dark:border-amber-800/50 px-1.5 py-0.5 rounded-md">
                        <Clock className="w-2.5 h-2.5" />
                        {formatWaitAgo(ord.createdAt)}
                      </span>
                    </div>

                    <div className="mt-1.5 text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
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
                    <div
                      className={`text-[10px] font-semibold uppercase tracking-wide mt-0.5 ${
                        ord.paymentStatus === 'paid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ord.paymentStatus === 'partial'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatPaymentStatusLabel(ord.paymentStatus)}
                    </div>
                  </div>
                </div>

                {/* Clear Dish List */}
                <div className="rounded-lg bg-white dark:bg-[#181F26] border border-stone-200/70 dark:border-stone-800 px-3 py-2 divide-y divide-stone-100 dark:divide-stone-800/70">
                  {(ord.items || []).map((item) => (
                    <div
                      key={item.id}
                      className="py-1.5 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xs font-semibold font-mono-num text-amber-700 dark:text-amber-400 shrink-0">
                            {item.quantity}×
                          </span>
                          <span className="text-[13px] font-medium text-stone-800 dark:text-stone-100 leading-snug break-words">
                            {item.itemName}
                            {item.variantName && (
                              <span className="font-normal text-xs text-stone-500 dark:text-stone-400">
                                {' '}
                                ({item.variantName})
                              </span>
                            )}
                          </span>
                        </div>
                        {item.specialInstructions && (
                          <div className="pl-5 mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                            Note: {item.specialInstructions}
                          </div>
                        )}
                      </div>
                      <span className="text-xs font-medium font-mono-num text-stone-500 dark:text-stone-400 shrink-0 pt-0.5">
                        {formatInr(item.lineTotalInr)}
                      </span>
                    </div>
                  ))}
                </div>

                {ord.notes && (
                  <div className="text-[11.5px] text-stone-600 dark:text-stone-300 bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-900/50 rounded-lg px-2.5 py-1.5">
                    <span className="font-semibold text-amber-800 dark:text-amber-300">Note:</span> {ord.notes}
                  </div>
                )}
              </div>

              {/* Clean Accept / Reject Actions */}
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAccept(ord)}
                  data-testid={`accept-order-btn-${ord.orderNumber}`}
                  className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50 text-white text-xs font-semibold transition-all shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busyOrderId === ord.id ? 'Updating...' : 'Accept Order'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onReject(ord)}
                  data-testid={`reject-order-btn-${ord.orderNumber}`}
                  className="h-9 inline-flex items-center justify-center gap-1 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-900/70 disabled:opacity-50 text-red-600 dark:text-red-400 text-xs font-semibold transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewDetails(ord)}
                  aria-label={`View details for ${ord.orderNumber}`}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 shrink-0 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
