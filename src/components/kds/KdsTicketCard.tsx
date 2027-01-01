import React from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Flame,
  MessageSquareText,
  MoreVertical,
  PauseCircle,
  Printer,
  RotateCcw,
  Snowflake,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  formatDurationClock,
  getCookingTimerState,
  getLatestKitchenNote,
  getOrderKitchenStartMs,
  getOrderReadyStartMs,
  type KdsTableAddonMeta,
} from '../../lib/kds-helpers';
import { getCancelledItemDetailsMap } from '../../lib/orders-helpers';
import { getActiveGuestAwayState } from '../../lib/waiter-helpers';
import type { OrderRecord } from '../../types/restaurant';

function formatShortTime(iso: string): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return '';
    return dt.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface KdsTicketCardProps {
  ticket: OrderRecord;
  stage: 'incoming' | 'preparing' | 'ready';
  nowMs: number;
  targetPrepMins: number;
  addonMeta?: KdsTableAddonMeta | null;
  nonCookedItemIds?: Set<number>;
  selected?: boolean;
  busy?: boolean;
  busyItemIds?: Set<number>;
  showStageHeader?: boolean;
  onToggleSelect?: (orderId: number) => void;
  onToggleItemReady?: (
    orderId: number,
    itemId: number,
    nextStatus: 'queued' | 'preparing' | 'ready'
  ) => void;
  onMarkItemUnavailable?: (ticket: OrderRecord, item: OrderRecord['items'][number]) => void;
  onRestoreItem?: (ticket: OrderRecord, item: OrderRecord['items'][number]) => void;
  onAccept?: (orderId: number) => void;
  onReturnToQueue?: (orderId: number) => void;
  onReject?: (ticket: OrderRecord) => void;
  onMarkReady?: (orderId: number) => void;
  onKitchenNote?: (ticket: OrderRecord) => void;
  onStepBackToPrep?: (orderId: number) => void;
  onRelease?: (orderId: number) => void;
  onResumeCooking?: (orderId: number) => void;
  onPrint?: (ticket: OrderRecord, stage: 'incoming' | 'preparing' | 'ready') => void;
}

export function KdsTicketCard({
  ticket,
  stage,
  nowMs,
  targetPrepMins,
  addonMeta,
  nonCookedItemIds,
  selected = false,
  busy = false,
  busyItemIds,
  showStageHeader = false,
  onToggleSelect,
  onToggleItemReady,
  onMarkItemUnavailable,
  onRestoreItem,
  onAccept,
  onReturnToQueue,
  onReject,
  onMarkReady,
  onKitchenNote,
  onStepBackToPrep,
  onRelease,
  onResumeCooking,
  onPrint,
}: KdsTicketCardProps) {
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [manageMode, setManageMode] = React.useState(false);
  const moreMenuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (stage === 'ready') {
      setManageMode(false);
    }
  }, [stage]);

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
  const activeItems = rawItems
    .filter((i) => i.kitchenStatus !== 'cancelled')
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  const cancelledItems = rawItems
    .filter((i) => i.kitchenStatus === 'cancelled')
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  const cancelledItemsCount = cancelledItems.length;
  const cancelledDetailsMap = getCancelledItemDetailsMap(ticket);
  const totalQty = activeItems.reduce((sum, i) => sum + Math.max(1, Number(i.quantity) || 1), 0);
  const readyOnlyCount = activeItems.filter((i) => i.kitchenStatus === 'ready').length;
  const pickedUpItemsCount = activeItems.filter((i) => i.kitchenStatus === 'picked_up').length;
  const servedItemsCount = activeItems.filter((i) => i.kitchenStatus === 'served').length;
  const readyItemsCount = readyOnlyCount + pickedUpItemsCount + servedItemsCount;
  const remainingToReadyCount = Math.max(0, activeItems.length - readyItemsCount);
  // Dishes can only be marked Ready one-by-one AFTER cooking has started (preparing stage)
  const showDishChecklist = stage === 'preparing' && Boolean(onToggleItemReady);

  const rawTable = (ticket.tableNumber || '').trim();
  const tableLabel = rawTable
    ? /^table\b/i.test(rawTable)
      ? rawTable
      : `Table ${rawTable}`
    : null;

  // Continuous kitchen clock starting when the order was accepted into kitchen (never resets on Start Cooking, Ready, or Back)
  const kitchenStartMs = getOrderKitchenStartMs(ticket);
  const totalOrderTimer = getCookingTimerState(kitchenStartMs, nowMs, targetPrepMins);
  const activeTimer = stage === 'ready' ? null : totalOrderTimer;

  const passWaitSeconds =
    stage === 'ready'
      ? Math.max(0, Math.floor((nowMs - getOrderReadyStartMs(ticket)) / 1000))
      : 0;

  const isOverdue = activeTimer?.urgency === 'overdue';
  const isDueSoon = activeTimer?.urgency === 'due_soon';

  const cardSurfaceClasses = selected
    ? 'border-amber-500 ring-2 ring-amber-500/15 bg-white dark:bg-[#181F26] border-t-[3px] border-t-amber-600'
    : isOverdue
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-t-[3px] border-t-red-500'
    : isDueSoon
    ? 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-t-[3px] border-t-amber-500'
    : 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] border-t-[3px] border-t-emerald-500';

  const chefNote = getLatestKitchenNote(ticket);
  const guestAway = getActiveGuestAwayState(ticket, nowMs);
  const isCookingPaused = Boolean(guestAway?.pauseCooking && remainingToReadyCount > 0);

  const canManageDishRemoval =
    Boolean(onMarkItemUnavailable) &&
    (stage === 'incoming' || stage === 'preparing') &&
    activeItems.some(
      (i) =>
        !(
          showDishChecklist &&
          (i.kitchenStatus === 'ready' ||
            i.kitchenStatus === 'picked_up' ||
            i.kitchenStatus === 'served')
        )
    );

  const hasMoreMenuActions =
    canManageDishRemoval ||
    (stage === 'incoming' && Boolean(onReject)) ||
    (stage === 'preparing' && (Boolean(onKitchenNote) || Boolean(onReturnToQueue) || Boolean(onReject))) ||
    (stage === 'ready' && (Boolean(onKitchenNote) || Boolean(onStepBackToPrep) || Boolean(onReject)));

  const headerTintClasses = 'border-b border-stone-100 dark:border-stone-800/80';

  const stageLabel =
    stage === 'incoming'
      ? 'Queue'
      : stage === 'preparing'
      ? 'Preparing'
      : 'Ready';

  const channelOrTable =
    tableLabel ||
    (ticket.orderType === 'takeaway'
      ? 'Takeaway'
      : ticket.orderType === 'delivery'
      ? 'Delivery'
      : ticket.orderType === 'qr_table'
      ? 'QR Order'
      : 'Dine-In');

  return (
    <article
      data-testid={`kds-ticket-${ticket.id}`}
      className={`relative h-full rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_14px_rgba(0,0,0,0.05)] transition-shadow flex flex-col ${cardSurfaceClasses}`}
    >
      {/* Ultra-Clean Ticket Header */}
      <div className={`px-4 pt-3.5 pb-3 flex flex-col gap-2 ${headerTintClasses}`}>
        {/* Top Meta Row: Stage Pill + Priority + Timer + Print/More */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {stage === 'incoming' && onToggleSelect && (
              <button
                type="button"
                role="checkbox"
                aria-checked={selected}
                aria-label={`Select order ${ticket.orderNumber} for batch start`}
                onClick={() => onToggleSelect(ticket.id)}
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                  selected
                    ? 'bg-amber-700 border-amber-700 text-white'
                    : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 hover:border-amber-600'
                }`}
              >
                {selected && <Check className="w-3 h-3 stroke-[3]" />}
              </button>
            )}

            {showStageHeader && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap ${
                  stage === 'ready'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : isOverdue
                    ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                    : isDueSoon
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    stage === 'ready'
                      ? 'bg-emerald-500'
                      : isOverdue
                      ? 'bg-red-500'
                      : isDueSoon
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                />
                {stageLabel}
              </span>
            )}

            {ticket.priority !== 'normal' && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-950/50 text-[10px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400 whitespace-nowrap">
                {ticket.priority === 'vip' ? 'VIP' : 'Rush'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              data-testid={`kds-timer-${ticket.id}`}
              title={
                stage === 'ready'
                  ? `Total order time (ready ${formatDurationClock(passWaitSeconds)} ago)`
                  : isOverdue
                  ? `Overdue +${totalOrderTimer.overdueMinutes}m (Est. ${totalOrderTimer.targetMinutes}m)`
                  : isDueSoon
                  ? `Due soon · Est. ${totalOrderTimer.targetMinutes}m`
                  : `On track · Est. ${totalOrderTimer.targetMinutes}m`
              }
              className={`inline-flex items-center gap-1 font-mono-num text-xs font-semibold tabular-nums ${
                stage === 'ready'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isOverdue
                  ? 'text-red-600 dark:text-red-400'
                  : isDueSoon
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isOverdue ? (
                <AlertTriangle className="w-3 h-3" />
              ) : (
                <Clock className="w-3 h-3" />
              )}
              {totalOrderTimer.formattedClock}
            </span>

            {onPrint && (
              <button
                type="button"
                onClick={() => onPrint(ticket, stage)}
                data-testid={`kds-print-btn-${ticket.id}`}
                aria-label={`Print kitchen ticket for ${ticket.orderNumber}`}
                title="Print kitchen ticket"
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-stone-200/80 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
            )}

            {hasMoreMenuActions && (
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
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-stone-200/80 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>

                {moreMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Ticket options"
                    data-testid={`kds-more-menu-${ticket.id}`}
                    className="absolute right-0 top-full mt-1.5 z-30 w-auto min-w-[186px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E262E] shadow-xl ring-1 ring-black/5 dark:ring-white/5 py-1.5"
                  >
                    {canManageDishRemoval && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        data-testid={`kds-manage-dishes-menuitem-${ticket.id}`}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setManageMode((prev) => !prev);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-amber-50/70 dark:hover:bg-amber-950/35 flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                        <span>{manageMode ? 'Done Removing' : 'Mark Dish Unavailable'}</span>
                      </button>
                    )}

                    {(stage === 'preparing' || stage === 'ready') && onKitchenNote && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        data-testid={`kds-note-menuitem-${ticket.id}`}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onKitchenNote(ticket);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MessageSquareText className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        <span>{chefNote ? 'Edit Chef Note' : 'Add Chef Note'}</span>
                      </button>
                    )}

                    {stage === 'preparing' && onReturnToQueue && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        data-testid={`kds-return-queue-menuitem-${ticket.id}`}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onReturnToQueue(ticket.id);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0 text-stone-500" />
                        <span>Return to Queue</span>
                      </button>
                    )}

                    {stage === 'ready' && onStepBackToPrep && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        data-testid={`kds-back-prep-menuitem-${ticket.id}`}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onStepBackToPrep(ticket.id);
                        }}
                        className="w-full px-3 py-2 text-left text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0 text-stone-500" />
                        <span>Send Back to Prep</span>
                      </button>
                    )}

                    {onReject && (
                      <>
                        <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          data-testid={`kds-reject-menuitem-${ticket.id}`}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onReject(ticket);
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" />
                          <span>{stage === 'ready' ? 'Void / Reject' : 'Reject Order'}</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Title Row: Table/Channel + ADD-ON Badge + Order Number · Item Count */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-testid={tableLabel ? `kds-table-${ticket.id}` : undefined}
              className="text-[15px] font-semibold tracking-tight text-stone-900 dark:text-stone-50 leading-snug break-words"
            >
              {channelOrTable}
            </div>
            {addonMeta?.isAddon && (
              <span
                data-testid={`kds-addon-badge-${ticket.id}`}
                title={`Add-on order for ${addonMeta.tableLabel} — customer already has an earlier active order`}
                className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-sky-200 dark:border-sky-800/80 bg-sky-50 dark:bg-sky-950/60 text-[10px] font-bold uppercase tracking-[0.04em] text-sky-700 dark:text-sky-300 whitespace-nowrap"
              >
                {addonMeta.sequence > 2 ? `ADD-ON #${addonMeta.sequence - 1}` : 'ADD-ON'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-stone-400 dark:text-stone-500 font-mono-num mt-0.5">
            <span className="break-all">#{ticket.orderNumber}</span>
            <span className="whitespace-nowrap inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
              <span>{totalQty} {totalQty === 1 ? 'item' : 'items'}</span>
            </span>
            {activeTimer && (
              <span
                className={`whitespace-nowrap inline-flex items-center gap-1.5 ${
                  isOverdue
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : isDueSoon
                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                    : 'text-emerald-700 dark:text-emerald-400 font-medium'
                }`}
              >
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                <span>
                  {isOverdue
                    ? `Est. ${activeTimer.targetMinutes}m (+${activeTimer.overdueMinutes}m late)`
                    : `Est. ${activeTimer.targetMinutes}m`}
                </span>
              </span>
            )}
            {stage === 'ready' && (
              <span className="whitespace-nowrap inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                <span>At pass {formatDurationClock(passWaitSeconds)}</span>
              </span>
            )}
            {showDishChecklist && (activeItems.length >= 2 || servedItemsCount > 0) && (
              <span
                data-testid={`kds-ready-progress-${ticket.id}`}
                className={`whitespace-nowrap inline-flex items-center gap-1.5 font-medium ${
                  readyItemsCount > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-stone-400 dark:text-stone-500'
                }`}
              >
                <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                <span>
                  {servedItemsCount > 0
                    ? readyOnlyCount > 0
                      ? `${servedItemsCount} served · ${readyOnlyCount} ready`
                      : `${servedItemsCount}/${activeItems.length} served`
                    : `${readyItemsCount}/${activeItems.length} ready`}
                </span>
              </span>
            )}
            {cancelledItemsCount > 0 && (
              <span className="whitespace-nowrap inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 border border-red-200/80 dark:border-red-900/50 text-[10px] font-sans font-semibold text-red-700 dark:text-red-300">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-red-500" />
                {cancelledItemsCount} unavailable
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Guest Temporarily Away Notice (Keep warm / Cooking Paused) */}
      {guestAway && (
        isCookingPaused ? (
          <div
            data-testid={`kds-guest-away-${ticket.id}`}
            className="px-4 py-2 bg-orange-50 dark:bg-orange-950/50 border-b border-orange-200 dark:border-orange-800/70 flex items-center justify-between gap-2 text-[11px] text-orange-950 dark:text-orange-100"
          >
            <div className="flex items-start gap-1.5 min-w-0">
              <PauseCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-orange-600 dark:text-orange-400" />
              <div className="min-w-0 leading-snug">
                <span className="font-bold">Cooking paused · Guest Away:</span>{' '}
                <span>{guestAway.reason}</span>
              </div>
            </div>
            {onResumeCooking && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onResumeCooking(ticket.id)}
                data-testid={`kds-resume-cooking-btn-${ticket.id}`}
                className="shrink-0 px-2 py-1 rounded-md bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-[10.5px] font-semibold whitespace-nowrap cursor-pointer"
              >
                Resume
              </button>
            )}
          </div>
        ) : (
          <div
            data-testid={`kds-guest-away-${ticket.id}`}
            className="px-4 py-1.5 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-200/80 dark:border-amber-800/60 flex items-center gap-1.5 text-[11px] text-amber-900 dark:text-amber-200"
          >
            <Clock className="w-3 h-3 shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="leading-snug">
              <strong className="font-semibold">Guest Away:</strong> {guestAway.reason} — keep warm
            </span>
          </div>
        )
      )}

      {/* Intentional Dish Removal Mode Bar (Shown ONLY when Chef taps More -> Mark Dish Unavailable) */}
      {manageMode && canManageDishRemoval && (
        <div
          data-testid={`kds-manage-bar-${ticket.id}`}
          className="px-4 py-2 bg-amber-50 dark:bg-amber-950/45 border-b border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span className="font-medium leading-snug">
            Tap <strong className="font-bold">Remove</strong> beside an unavailable dish
          </span>
          <button
            type="button"
            onClick={() => setManageMode(false)}
            data-testid={`kds-manage-done-btn-${ticket.id}`}
            className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Crisp 3px Live Progress Track (Queue & Preparing Stages) */}
      {activeTimer && (
        <div className="h-[3px] w-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
          <div
            style={{ width: `${Math.max(4, activeTimer.percent)}%` }}
            className={`h-full transition-all duration-500 ${
              isOverdue
                ? 'bg-red-500'
                : isDueSoon
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
          />
        </div>
      )}

      {/* Subtle Editorial Kitchen Note */}
      {(ticket.notes || ticket.deliveryInstructions) && (
        <div className="mx-4 mt-3 pl-2.5 border-l-2 border-amber-400/90 dark:border-amber-600/80 text-[11.5px] text-stone-600 dark:text-stone-300 leading-snug break-words">
          <span className="font-semibold text-amber-800 dark:text-amber-300 mr-1">Note:</span>
          {ticket.notes || ticket.deliveryInstructions}
        </div>
      )}

      {/* Chef Handoff Note (e.g. ingredient shortage / cooking adjustment) */}
      {chefNote && (
        <div
          data-testid={`kds-chef-note-${ticket.id}`}
          className="mx-4 mt-2.5 px-2.5 py-2 rounded-lg bg-sky-50 dark:bg-sky-950/45 border border-sky-200 dark:border-sky-800/70 text-xs text-sky-900 dark:text-sky-200 leading-snug break-words flex items-start gap-2"
        >
          <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
          <div className="min-w-0 flex-1">
            <span className="font-bold mr-1">Chef Note:</span>
            <span>{chefNote}</span>
          </div>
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
              const isItemServed = item.kitchenStatus === 'served';
              const isItemPickedUp = item.kitchenStatus === 'picked_up';
              const isItemAtPass = item.kitchenStatus === 'ready';
              const isItemReady = showDishChecklist && (isItemAtPass || isItemPickedUp || isItemServed);
              const isItemBusy = Boolean(busyItemIds?.has(item.id));

              const rowBody = (
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-start gap-2.5 text-stone-900 dark:text-stone-100">
                    {showDishChecklist && (
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-[22px] h-[22px] rounded-md border flex items-center justify-center shrink-0 transition-all duration-150 ${
                          isItemServed
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : isItemPickedUp
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : isItemAtPass
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 group-hover:border-emerald-600'
                        }`}
                      >
                        {isItemServed || isItemPickedUp ? (
                          <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                        ) : isItemAtPass ? (
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        ) : null}
                      </span>
                    )}

                    <span
                      className={`font-mono-num text-[14px] font-bold shrink-0 tabular-nums min-w-[24px] leading-snug ${
                        isItemReady
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isNonCooked
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.quantity}×
                    </span>
                    <span
                      className={`flex-1 min-w-0 text-[15px] font-semibold leading-snug break-words ${
                        isItemReady ? 'line-through text-stone-400 dark:text-stone-500' : ''
                      }`}
                    >
                      {item.itemName}
                    </span>

                    {showDishChecklist && isItemServed && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100/90 dark:bg-emerald-950/70 text-[10px] font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                        Served
                      </span>
                    )}
                    {showDishChecklist && isItemPickedUp && !isItemServed && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100/90 dark:bg-sky-950/70 text-[10px] font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300 whitespace-nowrap">
                        Picked Up
                      </span>
                    )}
                    {showDishChecklist && isItemAtPass && !isItemServed && !isItemPickedUp && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/90 dark:border-emerald-800/70 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                        At pass · Sent
                      </span>
                    )}
                    {showDishChecklist && !isItemAtPass && !isItemServed && !manageMode && (
                      <span
                        className={`shrink-0 inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold transition-colors whitespace-nowrap ${
                          isCookingPaused
                            ? 'border-orange-200 dark:border-orange-800/70 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                            : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 text-stone-500 dark:text-stone-400 group-hover:border-emerald-500 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/50'
                        }`}
                      >
                        {isCookingPaused ? 'Paused' : 'Ready'}
                      </span>
                    )}
                  </div>

                  {isNonCooked && (
                    <div
                      className={`inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 mt-0.5 ${
                        showDishChecklist ? 'pl-[66px]' : 'pl-8'
                      }`}
                    >
                      <Snowflake className="w-3 h-3 shrink-0" />
                      <span>No cooking · Direct serve</span>
                    </div>
                  )}

                  {item.variantName && (
                    <div
                      className={`text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5 break-words ${
                        showDishChecklist ? 'pl-[66px]' : 'pl-8'
                      }`}
                    >
                      Portion: {item.variantName}
                    </div>
                  )}

                  {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                    <div
                      data-testid={`kds-item-addons-${item.id}`}
                      className={`mt-1.5 flex flex-wrap gap-1.5 ${
                        showDishChecklist ? 'pl-[66px]' : 'pl-8'
                      }`}
                    >
                      {item.addonsJson.map((addon, idx) => (
                        <span
                          key={`${addon.name}-${idx}`}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11.5px] font-bold leading-snug break-words bg-amber-50 dark:bg-amber-950/60 border-amber-300/90 dark:border-amber-700/80 text-amber-900 dark:text-amber-200 ${
                            isItemReady ? 'opacity-70 line-through' : ''
                          }`}
                        >
                          <span aria-hidden="true" className="text-amber-600 dark:text-amber-400 font-black">
                            +
                          </span>
                          <span>{addon.name}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {item.specialInstructions && (
                    <div
                      className={`mt-1.5 px-2 py-1 rounded-md bg-red-50/80 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/50 text-xs font-semibold text-red-700 dark:text-red-300 break-words ${
                        showDishChecklist ? 'ml-[66px]' : 'ml-8'
                      }`}
                    >
                      Mod: {item.specialInstructions}
                    </div>
                  )}
                </div>
              );

              const showUnavailBtn =
                manageMode &&
                Boolean(onMarkItemUnavailable) &&
                (stage === 'incoming' || stage === 'preparing') &&
                !isItemReady;

              return (
                <li
                  key={item.id}
                  data-non-cooked={isNonCooked ? 'true' : undefined}
                  className={`py-2.5 first:pt-1 last:pb-1 flex items-center gap-2 transition-opacity duration-150 ${
                    isItemServed ? 'opacity-65' : isItemAtPass && showDishChecklist ? 'opacity-85' : ''
                  }`}
                >
                  {showDishChecklist && !manageMode && !isItemServed ? (
                    <button
                      type="button"
                      disabled={busy || isItemBusy || (isCookingPaused && !isItemAtPass)}
                      aria-pressed={isItemAtPass}
                      aria-label={
                        isItemAtPass
                          ? `Undo ${item.itemName} ready`
                          : isCookingPaused
                          ? `${item.itemName} paused while guest is away`
                          : `Mark ${item.itemName} ready for waiter`
                      }
                      title={
                        isItemAtPass
                          ? 'Tap to move back to cooking'
                          : isCookingPaused
                          ? 'Cooking paused until guest returns'
                          : 'Tap when this dish is ready to serve'
                      }
                      data-testid={`kds-item-check-${item.id}`}
                      onClick={() =>
                        onToggleItemReady?.(
                          ticket.id,
                          item.id,
                          isItemAtPass ? 'preparing' : 'ready'
                        )
                      }
                      className="group min-w-0 flex-1 text-left flex items-start gap-2.5 rounded-lg -mx-1.5 px-1.5 py-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 active:scale-[0.99] transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      {rowBody}
                    </button>
                  ) : (
                    <div
                      data-testid={showDishChecklist && isItemServed ? `kds-item-served-${item.id}` : undefined}
                      className="min-w-0 flex-1 -mx-1.5 px-1.5 py-1"
                    >
                      {rowBody}
                    </div>
                  )}

                  {showUnavailBtn && (
                    <button
                      type="button"
                      disabled={busy}
                      data-testid={`kds-item-unavail-btn-${item.id}`}
                      aria-label={`Mark ${item.itemName} out of stock`}
                      onClick={() => {
                        setManageMode(false);
                        onMarkItemUnavailable?.(ticket, item);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950 text-red-700 dark:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Remove</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Cancelled / Unavailable Items — Refined Professional Record with Safe 1-Tap Restore */}
        {cancelledItems.length > 0 && (
          <div
            data-testid={`kds-cancelled-section-${ticket.id}`}
            className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
                <Ban className="w-3 h-3 shrink-0 text-red-500 dark:text-red-400" />
                <span>Cancelled · {cancelledItems.length}</span>
              </div>
            </div>
            <ul className="space-y-1.5">
              {cancelledItems.map((item) => {
                const detail = cancelledDetailsMap.get(item.id);
                const cancelledAtText = detail?.createdAt ? formatShortTime(detail.createdAt) : '';
                return (
                  <li
                    key={item.id}
                    data-testid={`kds-cancelled-item-${item.id}`}
                    className="rounded-lg bg-stone-50/95 dark:bg-stone-900/55 border border-stone-200/80 dark:border-stone-800 border-l-[3px] border-l-red-400 dark:border-l-red-500 px-3 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2">
                        <span className="font-mono-num text-[13px] font-bold shrink-0 tabular-nums text-stone-400 dark:text-stone-500 line-through leading-snug">
                          {item.quantity}×
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-stone-500 dark:text-stone-400 line-through decoration-stone-400 dark:decoration-stone-500 leading-snug break-words">
                            {item.itemName}
                          </div>
                          {item.variantName && (
                            <div className="text-[11px] text-stone-400 dark:text-stone-500 line-through">
                              Portion: {item.variantName}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/60 border border-red-200/80 dark:border-red-900/60 text-[9.5px] font-bold uppercase tracking-wide text-red-700 dark:text-red-300 whitespace-nowrap shrink-0">
                        {detail?.markedMenuOutOfStock ? 'Out of Stock' : 'Cancelled'}
                      </span>
                    </div>

                    <div className="pl-6 text-[11.5px] leading-snug text-stone-700 dark:text-stone-200 break-words">
                      <span className="font-semibold text-stone-500 dark:text-stone-400">
                        Reason:
                      </span>{' '}
                      <span>{detail?.reason || 'Unavailable'}</span>
                    </div>

                    <div className="pt-2 mt-1 border-t border-stone-200/75 dark:border-stone-800/80 flex items-center justify-between gap-2">
                      <div className="min-w-0 text-[10.5px] text-stone-400 dark:text-stone-500 truncate">
                        {detail?.changedByName || 'Kitchen'}
                        {cancelledAtText ? ` · ${cancelledAtText}` : ''}
                      </div>

                      {onRestoreItem && (
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`kds-restore-item-btn-${item.id}`}
                          onClick={() => onRestoreItem(ticket, item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-stone-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Primary Tactile Action Footer */}
      <div className="px-4 pb-3.5 pt-3 rounded-b-xl border-t border-stone-100 dark:border-stone-800/80">
        {stage === 'incoming' && (
          <button
            type="button"
            disabled={busy || isCookingPaused}
            onClick={() => onAccept?.(ticket.id)}
            className="w-full h-10 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
          >
            {isCookingPaused ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                Paused — Guest Away
              </>
            ) : (
              <>
                <Flame className="w-3.5 h-3.5" />
                Start Cooking All
              </>
            )}
          </button>
        )}

        {stage === 'preparing' && (
          <div className="space-y-2">
            {readyItemsCount > 0 && remainingToReadyCount > 0 && (
              <div
                data-testid={`kds-partial-status-${ticket.id}`}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-900/50 text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
              >
                <span>
                  {servedItemsCount > 0
                    ? `${servedItemsCount} served${readyOnlyCount > 0 ? `, ${readyOnlyCount} at pass` : ''}`
                    : `${readyOnlyCount} sent to waiter`}
                </span>
                <span className={isCookingPaused ? 'text-orange-700 dark:text-orange-300 font-semibold' : 'text-stone-500 dark:text-stone-400'}>
                  {remainingToReadyCount} {isCookingPaused ? 'paused' : 'cooking'}
                </span>
              </div>
            )}
            <button
              type="button"
              disabled={busy || isCookingPaused}
              onClick={() => onMarkReady?.(ticket.id)}
              className="w-full h-10 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
            >
              {isCookingPaused ? (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  Paused — Guest Away
                </>
              ) : (
                <>
                  <BellRing className="w-3.5 h-3.5" />
                  {readyItemsCount > 0 && remainingToReadyCount > 0
                    ? `Finish All Remaining (${remainingToReadyCount})`
                    : 'All Dishes Ready'}
                </>
              )}
            </button>
          </div>
        )}

        {stage === 'ready' && (
          <div className="flex items-center gap-2">
            {onStepBackToPrep && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onStepBackToPrep(ticket.id)}
                title="Send back to Preparing"
                className="h-10 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-50 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onRelease?.(ticket.id)}
              className="flex-1 h-10 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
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
