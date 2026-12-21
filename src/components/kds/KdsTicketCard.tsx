import React from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  MessageSquareText,
  MoreVertical,
  Printer,
  RotateCcw,
  Snowflake,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  formatDurationClock,
  getCookingTimerState,
  getOrderPrepStartMs,
  getOrderReadyStartMs,
} from '../../lib/kds-helpers';
import type { OrderRecord } from '../../types/restaurant';

interface KdsTicketCardProps {
  ticket: OrderRecord;
  stage: 'incoming' | 'preparing' | 'ready';
  nowMs: number;
  targetPrepMins: number;
  nonCookedItemIds?: Set<number>;
  selected?: boolean;
  busy?: boolean;
  showStageHeader?: boolean;
  onToggleSelect?: (orderId: number) => void;
  onAccept?: (orderId: number) => void;
  onReject?: (ticket: OrderRecord) => void;
  onMarkReady?: (orderId: number) => void;
  onStepBackToPrep?: (orderId: number) => void;
  onRelease?: (orderId: number) => void;
  onPrint?: (ticket: OrderRecord, stage: 'incoming' | 'preparing' | 'ready') => void;
}

export function KdsTicketCard({
  ticket,
  stage,
  nowMs,
  targetPrepMins,
  nonCookedItemIds,
  selected = false,
  busy = false,
  showStageHeader = false,
  onToggleSelect,
  onAccept,
  onReject,
  onMarkReady,
  onStepBackToPrep,
  onRelease,
  onPrint,
}: KdsTicketCardProps) {
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const moreMenuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!moreMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMoreMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreMenuOpen]);

  const rawItems = Array.isArray(ticket.items) ? ticket.items : [];
  const activeItems = rawItems.filter((i) => i.kitchenStatus !== 'cancelled');
  const totalQty = activeItems.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);

  const rawTable = (ticket.tableNumber || '').trim();
  const tableLabel = rawTable
    ? /^table\b/i.test(rawTable)
      ? rawTable
      : `Table ${rawTable}`
    : null;

  const createdMs = new Date(ticket.createdAt).getTime();
  const waitSeconds = Math.max(
    0,
    Math.floor((nowMs - (Number.isFinite(createdMs) ? createdMs : nowMs)) / 1000)
  );

  const prepTimer =
    stage === 'preparing'
      ? getCookingTimerState(getOrderPrepStartMs(ticket), nowMs, targetPrepMins)
      : null;

  const passWaitSeconds =
    stage === 'ready'
      ? Math.max(0, Math.floor((nowMs - getOrderReadyStartMs(ticket)) / 1000))
      : 0;

  const isOverdue = prepTimer?.urgency === 'overdue';
  const isDueSoon = prepTimer?.urgency === 'due_soon';

  const cardSurfaceClasses = selected
    ? 'border-amber-500 ring-2 ring-amber-500/15 bg-white dark:bg-[#181F26] border-l-[3px] border-l-amber-600'
    : isOverdue
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-l-[3px] border-l-red-500'
    : isDueSoon
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-l-[3px] border-l-amber-500'
    : stage === 'ready'
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-l-[3px] border-l-emerald-500'
    : stage === 'incoming'
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-l-[3px] border-l-amber-400'
    : 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-l-[3px] border-l-stone-300 dark:border-l-stone-700';

  const headerTintClasses = isOverdue
    ? 'bg-red-50/40 dark:bg-red-950/15 border-b border-stone-100 dark:border-stone-800'
    : isDueSoon
    ? 'bg-amber-50/35 dark:bg-amber-950/15 border-b border-stone-100 dark:border-stone-800'
    : stage === 'ready'
    ? 'bg-emerald-50/35 dark:bg-emerald-950/15 border-b border-stone-100 dark:border-stone-800'
    : 'bg-stone-50/45 dark:bg-stone-900/25 border-b border-stone-100 dark:border-stone-800';

  const stageLabel =
    stage === 'incoming'
      ? 'Queue'
      : stage === 'preparing'
      ? 'Preparing'
      : 'Ready at Pass';

  return (
    <article
      data-testid={`kds-ticket-${ticket.id}`}
      className={`relative h-full rounded-xl border transition-colors flex flex-col ${cardSurfaceClasses}`}
    >
      {/* Clean Kitchen Header: Stage + Table + Order # + Dish Count + Live Timer */}
      <div className={`px-4 py-3 rounded-t-xl flex items-start justify-between gap-3 ${headerTintClasses}`}>
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {stage === 'incoming' && onToggleSelect && (
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-label={`Select order ${ticket.orderNumber} for batch start`}
              onClick={() => onToggleSelect(ticket.id)}
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                selected
                  ? 'bg-amber-700 border-amber-700 text-white'
                  : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 hover:border-amber-600'
              }`}
            >
              {selected && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
            </button>
          )}

          <div className="min-w-0 flex-1">
            {showStageHeader && (
              <div
                className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 flex items-center gap-1.5 flex-wrap ${
                  stage === 'ready'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : stage === 'incoming'
                    ? 'text-amber-700 dark:text-amber-400'
                    : isOverdue
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                <span className="whitespace-nowrap">{stageLabel}</span>
                {ticket.priority !== 'normal' && (
                  <span className="text-red-700 dark:text-red-400 whitespace-nowrap">
                    / {ticket.priority === 'vip' ? 'VIP Priority' : 'Rush'}
                  </span>
                )}
              </div>
            )}

            <div
              data-testid={tableLabel ? `kds-table-${ticket.id}` : undefined}
              className="text-[14px] font-bold text-stone-950 dark:text-stone-50 leading-tight"
            >
              {tableLabel ||
                (ticket.orderType === 'takeaway'
                  ? 'Takeaway'
                  : ticket.orderType === 'delivery'
                  ? 'Delivery'
                  : ticket.orderType === 'qr_table'
                  ? 'QR Order'
                  : 'Dine-In')}
            </div>

            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-mono-num text-[13px] font-bold text-stone-700 dark:text-stone-200">
                #{ticket.orderNumber}
              </span>
              {!showStageHeader && ticket.priority !== 'normal' && (
                <span className="text-[11px] font-bold uppercase tracking-wide text-red-700 dark:text-red-400 shrink-0">
                  {ticket.priority === 'vip' ? 'VIP' : 'Rush'}
                </span>
              )}
            </div>

            <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 font-mono-num">
              {totalQty} {totalQty === 1 ? 'dish' : 'dishes'}
            </div>
          </div>
        </div>

        {/* Live Stage Timer Block + Print KOT Button */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {stage === 'incoming' && (
            <div className="text-right">
              <div className="inline-flex items-center gap-1 font-mono-num text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {formatDurationClock(waitSeconds)}
              </div>
              <div className="text-[10px] font-medium text-stone-500 dark:text-stone-400 font-mono-num mt-0.5">
                Queued · Est. {targetPrepMins}m
              </div>
            </div>
          )}

          {stage === 'preparing' && prepTimer && (
            <div className="text-right" data-testid={`kds-timer-${ticket.id}`}>
              <div
                className={`inline-flex items-center gap-1 font-mono-num text-sm font-bold tabular-nums ${
                  isOverdue
                    ? 'text-red-700 dark:text-red-400'
                    : isDueSoon
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {isOverdue ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                {prepTimer.formattedClock}
              </div>
              <div
                className={`text-[10px] font-semibold mt-0.5 ${
                  isOverdue
                    ? 'text-red-700 dark:text-red-400'
                    : isDueSoon
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {isOverdue
                  ? `Overdue +${prepTimer.overdueMinutes}m`
                  : isDueSoon
                  ? `Due soon · ${prepTimer.targetMinutes}m`
                  : `On track · ${prepTimer.targetMinutes}m`}
              </div>
            </div>
          )}

          {stage === 'ready' && (
            <div className="text-right">
              <div className="inline-flex items-center gap-1 font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {formatDurationClock(passWaitSeconds)}
              </div>
              <div className="text-[10px] font-semibold text-emerald-700/90 dark:text-emerald-400/90 mt-0.5">
                Ready at pass
              </div>
            </div>
          )}

          {(onPrint || (stage === 'incoming' && onReject)) && (
            <div className="flex items-center justify-end gap-1.5">
              {onPrint && (
                <button
                  type="button"
                  onClick={() => onPrint(ticket, stage)}
                  data-testid={`kds-print-btn-${ticket.id}`}
                  aria-label={`Print kitchen ticket for ${ticket.orderNumber}`}
                  title="Print kitchen ticket (includes customer & seating info)"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-semibold shadow-2xs transition-colors"
                >
                  <Printer className="w-3 h-3" />
                  <span>Print</span>
                </button>
              )}

              {stage === 'incoming' && onReject && (
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setMoreMenuOpen((open) => !open)}
                    data-testid={`kds-more-btn-${ticket.id}`}
                    aria-haspopup="menu"
                    aria-expanded={moreMenuOpen}
                    aria-label={`More actions for order ${ticket.orderNumber}`}
                    title="More options"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 disabled:opacity-50 shadow-2xs transition-colors"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>

                  {moreMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Ticket options"
                      data-testid={`kds-more-menu-${ticket.id}`}
                      className="absolute right-0 top-full mt-1.5 z-30 w-44 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E262E] shadow-lg py-1"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        data-testid={`kds-reject-menuitem-${ticket.id}`}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onReject(ticket);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5 shrink-0" />
                        <span>Reject Order...</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Crisp 3px Live Cooking Progress Track (Preparing Stage Only) */}
      {stage === 'preparing' && prepTimer && (
        <div className="h-[3px] w-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
          <div
            style={{ width: `${Math.max(4, prepTimer.percent)}%` }}
            className={`h-full transition-all duration-500 ${
              isOverdue
                ? 'bg-red-600'
                : isDueSoon
                ? 'bg-amber-600'
                : 'bg-emerald-600'
            }`}
          />
        </div>
      )}

      {/* Ticket-Level Kitchen Note */}
      {(ticket.notes || ticket.deliveryInstructions) && (
        <div className="mx-3.5 mt-3 px-2.5 py-1.5 rounded-lg bg-amber-50/50 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/45 flex items-start gap-2 text-[11.5px] text-amber-900 dark:text-amber-200">
          <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600/80 dark:text-amber-400" />
          <span className="leading-snug font-medium break-words">
            {ticket.notes || ticket.deliveryInstructions}
          </span>
        </div>
      )}

      {/* Clean High-Contrast Dish List (Fast Chef Scanning, Zero Visual Noise) */}
      <div className="px-4 py-2.5 flex-1">
        {activeItems.length === 0 ? (
          <div className="py-5 text-center text-xs text-stone-400 dark:text-stone-500 flex items-center justify-center gap-1.5">
            <UtensilsCrossed className="w-3.5 h-3.5" />
            <span>No active dishes on ticket</span>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800/80">
            {activeItems.map((item) => {
              const isNonCooked = Boolean(item.menuItemId && nonCookedItemIds?.has(item.menuItemId));
              return (
              <li
                key={item.id}
                data-non-cooked={isNonCooked ? 'true' : undefined}
                className="py-2.5 first:pt-1 last:pb-1 flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-baseline gap-2.5 text-stone-900 dark:text-stone-100">
                    <span
                      className={`font-mono-num text-[14px] font-bold shrink-0 tabular-nums min-w-[24px] ${
                        isNonCooked
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.quantity}×
                    </span>
                    <span className="text-[15px] font-semibold leading-snug break-words">
                      {item.itemName}
                    </span>
                  </div>

                  {isNonCooked && (
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 mt-0.5 pl-8">
                      <Snowflake className="w-3 h-3 shrink-0" />
                      <span>No cooking · Direct serve</span>
                    </div>
                  )}

                  {item.variantName && (
                    <div className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5 pl-8">
                      Portion: {item.variantName}
                    </div>
                  )}

                  {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                    <div className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5 pl-8">
                      + {item.addonsJson.map((a) => a.name).join(', ')}
                    </div>
                  )}

                  {item.specialInstructions && (
                    <div className="mt-1.5 ml-8 px-2 py-1 rounded-md bg-red-50/80 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/50 text-xs font-semibold text-red-700 dark:text-red-300">
                      Mod: {item.specialInstructions}
                    </div>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Primary Tactile Action Footer */}
      <div className="px-3.5 pb-3.5 pt-2.5 rounded-b-xl border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/40 dark:bg-stone-900/25">
        {stage === 'incoming' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept?.(ticket.id)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Flame className="w-3.5 h-3.5" />
            Start Cooking
          </button>
        )}

        {stage === 'preparing' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onMarkReady?.(ticket.id)}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5" />
            Order Ready
          </button>
        )}

        {stage === 'ready' && (
          <div className="flex items-center gap-2">
            {onStepBackToPrep && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onStepBackToPrep(ticket.id)}
                title="Send back to Preparing"
                className="min-h-[42px] px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onRelease?.(ticket.id)}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Release Order
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
