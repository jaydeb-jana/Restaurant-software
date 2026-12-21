import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCheck,
  ChefHat,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  computeKdsTelemetry,
  getCookingTimerState,
  getOrderPrepStartMs,
  getOrderTargetPrepMins,
  matchesKdsSearchAndDish,
  partitionKdsOrders,
} from '../lib/kds-helpers';
import {
  claimKdsOrderAnnouncement,
  getKdsAudioPreference,
  isOrderAudioUnlocked,
  markKdsOrdersAlreadySeen,
  playKdsOrderVoiceAlert,
  primeOrderAudio,
  setKdsAudioPreference,
  stopOrderVoiceAlert,
  subscribeOrderAudioUnlock,
} from '../lib/order-sound';
import { KdsTicketCard } from '../components/kds/KdsTicketCard';
import { KdsPrintTicket } from '../components/kds/KdsPrintTicket';
import { useAppStore } from '../store/useAppStore';
import {
  ModalDialog,
  PageHeader,
  SkeletonBlock,
} from '../components/ui/Primitives';
import type { MenuItem, OrderRecord, Tenant } from '../types/restaurant';

type KdsStageKey = 'incoming' | 'preparing' | 'ready';

const QUICK_REJECT_REASONS = [
  'Item out of stock',
  'Kitchen overloaded',
  'Ingredient unavailable',
  'Cannot prepare right now',
];

interface KdsViewProps {
  tenant?: Tenant;
}

export function KdsView({ tenant }: KdsViewProps = {}) {
  const queryClient = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Tick every 1 second so live cooking timers update smoothly
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [chimeEnabled, setChimeEnabled] = useState<boolean>(() => getKdsAudioPreference());
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isOrderAudioUnlocked());
  const [testingVoice, setTestingVoice] = useState(false);
  const [isFullscreenOverlay, setIsFullscreenOverlay] = useState(false);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busyOrderIds, setBusyOrderIds] = useState<Set<number>>(new Set());
  const [batchAccepting, setBatchAccepting] = useState(false);
  const [printingTicket, setPrintingTicket] = useState<OrderRecord | null>(null);
  const [printingStage, setPrintingStage] = useState<KdsStageKey>('incoming');

  // Reject confirmation modal state
  const [rejectingTicket, setRejectingTicket] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState(QUICK_REJECT_REASONS[0]);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return subscribeOrderAudioUnlock(setAudioUnlocked);
  }, []);

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintingTicket(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  // Keyboard shortcut: "/" focuses KDS search, "Escape" exits fullscreen overlay
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && isFullscreenOverlay && !rejectingTicket) {
        setIsFullscreenOverlay(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenOverlay, rejectingTicket]);

  // Sync browser native fullscreen exits (e.g. pressing Esc)
  useEffect(() => {
    function onFullscreenChange() {
      if (!document.fullscreenElement) {
        setIsFullscreenOverlay(false);
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const {
    data: ordersList = [],
    isLoading,
    refetch: refetchKdsOrders,
  } = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, activeBranchId],
    queryFn: () =>
      apiFetch(`/api/orders${activeBranchId ? `?branchId=${activeBranchId}` : ''}`),
    refetchInterval: () => (useAppStore.getState().socketConnected ? false : 20_000),
  });

  // Load menu prep times silently so each order gets its exact target cooking timer
  const { data: menuData, refetch: refetchKdsMenu } = useQuery<{ items: MenuItem[] }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
    staleTime: 60_000,
  });

  const { menuPrepTimeMap, nonCookedItemIds } = useMemo(() => {
    const map = new Map<number, number>();
    const nonCooked = new Set<number>();
    for (const item of menuData?.items || []) {
      if (!item.id) continue;
      if (item.requiresCooking === false) {
        nonCooked.add(item.id);
      } else if (item.prepTimeMins > 0) {
        map.set(item.id, item.prepTimeMins);
      }
    }
    return { menuPrepTimeMap: map, nonCookedItemIds: nonCooked };
  }, [menuData]);

  // Strictly partitions accepted -> incoming, preparing -> preparing, ready -> ready.
  // Unaccepted 'new' orders NEVER enter KDS.
  const { incoming, preparing, ready } = useMemo(
    () => partitionKdsOrders(ordersList),
    [ordersList]
  );

  // Announce newly accepted orders with chime + spoken dish names & quantities when arriving for cooking
  const prevIncomingIdsRef = useRef<Set<number> | null>(null);
  useEffect(() => {
    prevIncomingIdsRef.current = null;
  }, [activeTenantId, activeBranchId]);

  useEffect(() => {
    if (isLoading) return;
    const currentSet = new Set(incoming.map((o) => o.id));
    if (prevIncomingIdsRef.current === null) {
      markKdsOrdersAlreadySeen(incoming.map((o) => o.id));
      prevIncomingIdsRef.current = currentSet;
      return;
    }

    const newlyAccepted = incoming.filter(
      (o) => !prevIncomingIdsRef.current?.has(o.id) && claimKdsOrderAnnouncement(o.id)
    );
    prevIncomingIdsRef.current = currentSet;

    if (newlyAccepted.length > 0 && chimeEnabled) {
      void playKdsOrderVoiceAlert(
        newlyAccepted.map((o) => ({
          orderId: o.id,
          tableNumber: o.tableNumber,
          orderType: o.orderType,
          items: o.items,
        }))
      ).then((res) => {
        if (res.audioLocked) {
          addToast({
            type: 'info',
            title: 'New accepted kitchen order',
            description: 'Tap anywhere or press Activate Voice to hear dish alerts.',
          });
        }
      });
    }
  }, [incoming, isLoading, chimeEnabled, addToast]);

  const telemetry = useMemo(
    () => computeKdsTelemetry(incoming, preparing, ready, nowMs, menuPrepTimeMap, nonCookedItemIds),
    [incoming, preparing, ready, nowMs, menuPrepTimeMap, nonCookedItemIds]
  );

  const matchesActiveFilters = useMemo(() => {
    return (order: OrderRecord, stage: KdsStageKey) => {
      if (!matchesKdsSearchAndDish(order, searchQuery, null)) return false;
      if (overdueOnly) {
        if (stage !== 'preparing') return false;
        const timer = getCookingTimerState(
          getOrderPrepStartMs(order),
          nowMs,
          getOrderTargetPrepMins(order, menuPrepTimeMap, nonCookedItemIds)
        );
        if (timer.urgency !== 'overdue') return false;
      }
      return true;
    };
  }, [searchQuery, overdueOnly, nowMs, menuPrepTimeMap, nonCookedItemIds]);

  const filteredIncoming = useMemo(
    () => incoming.filter((o) => matchesActiveFilters(o, 'incoming')),
    [incoming, matchesActiveFilters]
  );
  const filteredPreparing = useMemo(
    () => preparing.filter((o) => matchesActiveFilters(o, 'preparing')),
    [preparing, matchesActiveFilters]
  );
  const filteredReady = useMemo(
    () => ready.filter((o) => matchesActiveFilters(o, 'ready')),
    [ready, matchesActiveFilters]
  );

  // Unified ticket stream for Kitchen Display grid (Newest Queue at top -> Preparing -> Ready)
  const expoGridTickets = useMemo(() => {
    const items: Array<{ ticket: OrderRecord; stage: KdsStageKey }> = [
      ...filteredIncoming.map((ticket) => ({ ticket, stage: 'incoming' as const })),
      ...filteredPreparing.map((ticket) => ({ ticket, stage: 'preparing' as const })),
      ...filteredReady.map((ticket) => ({ ticket, stage: 'ready' as const })),
    ];
    return items;
  }, [filteredIncoming, filteredPreparing, filteredReady]);

  // Keep selectedIds synced with currently visible incoming tickets
  const visibleIncomingIdSet = useMemo(
    () => new Set(filteredIncoming.map((o) => o.id)),
    [filteredIncoming]
  );
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIncomingIdSet.has(id)),
    [selectedIds, visibleIncomingIdSet]
  );

  async function handleTestKdsVoice() {
    if (testingVoice) return;
    setTestingVoice(true);
    try {
      await primeOrderAudio();
      const result = await playKdsOrderVoiceAlert({
        tableNumber: 'T1',
        orderType: 'qr_table',
        items: [
          { itemName: 'Old Delhi Butter Chicken', variantName: 'Half', quantity: 2 },
          { itemName: 'Butter Garlic Naan', quantity: 1 },
        ],
      });
      addToast({
        type: result.played ? 'success' : 'info',
        title: result.played ? 'Kitchen voice alert played' : 'Audio blocked by browser',
        description: result.played
          ? 'Accepted orders will announce the table and each dish with quantity.'
          : 'Tap anywhere on the screen to enable kitchen voice playback.',
      });
    } finally {
      setTestingVoice(false);
    }
  }

  function toggleChime() {
    setChimeEnabled((prev) => {
      const next = !prev;
      setKdsAudioPreference(next);
      if (!next) {
        stopOrderVoiceAlert();
      } else {
        void primeOrderAudio();
      }
      addToast({
        type: 'info',
        title: next ? 'Kitchen voice alerts enabled' : 'Kitchen voice alerts muted',
      });
      return next;
    });
  }

  function toggleFullscreen() {
    if (isFullscreenOverlay) {
      setIsFullscreenOverlay(false);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      return;
    }
    setIsFullscreenOverlay(true);
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {
        // Frame may block native Fullscreen API; full-viewport overlay remains active
      });
    }
  }

  function toggleSelect(orderId: number) {
    setSelectedIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  }

  function setOrderBusy(orderId: number, isBusy: boolean) {
    setBusyOrderIds((prev) => {
      const next = new Set(prev);
      if (isBusy) next.add(orderId);
      else next.delete(orderId);
      return next;
    });
  }

  async function advanceOrder(orderId: number, status: string, note?: string) {
    setOrderBusy(orderId, true);
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(note ? { status, note } : { status }),
      });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (status === 'preparing') {
        setSelectedIds((prev) => prev.filter((id) => id !== orderId));
        addToast({ type: 'success', title: 'Cooking started — live timer running' });
      } else if (status === 'ready') {
        addToast({ type: 'success', title: 'Order marked ready for pickup' });
      } else if (status === 'served') {
        addToast({ type: 'success', title: 'Order released from kitchen pass' });
      } else if (status === 'cancelled') {
        setSelectedIds((prev) => prev.filter((id) => id !== orderId));
        addToast({ type: 'info', title: 'Order rejected & removed from queue' });
      }
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not update order',
      });
    } finally {
      setOrderBusy(orderId, false);
    }
  }

  async function handleBatchAccept(orderIds: number[]) {
    if (orderIds.length === 0 || batchAccepting) return;
    setBatchAccepting(true);
    try {
      const res = await apiFetch<{ acceptedCount: number }>('/api/orders/kds/batch-accept', {
        method: 'POST',
        body: JSON.stringify({ orderIds }),
      });
      setSelectedIds([]);
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({
        type: 'success',
        title: `Started cooking ${res.acceptedCount} ${res.acceptedCount === 1 ? 'order' : 'orders'} — timers running`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Batch accept failed',
      });
    } finally {
      setBatchAccepting(false);
    }
  }

  async function handleConfirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectingTicket || rejectSubmitting) return;
    setRejectSubmitting(true);
    try {
      await advanceOrder(
        rejectingTicket.id,
        'cancelled',
        rejectReason.trim() || 'Rejected by kitchen'
      );
      setRejectingTicket(null);
      setRejectReason(QUICK_REJECT_REASONS[0]);
    } finally {
      setRejectSubmitting(false);
    }
  }

  function handlePrintTicket(ticket: OrderRecord, stage: KdsStageKey) {
    setPrintingTicket(ticket);
    setPrintingStage(stage);
    setTimeout(() => {
      window.print();
    }, 60);
  }

  function clearAllFilters() {
    setOverdueOnly(false);
    setSearchQuery('');
  }

  const hasActiveFilter =
    overdueOnly ||
    searchQuery.trim().length > 0;

  const wrapperClassName = isFullscreenOverlay
    ? 'fixed inset-0 z-50 overflow-y-auto bg-[#FBF9F6] dark:bg-[#0F1419] p-4 sm:p-6 space-y-4 no-print'
    : 'space-y-4 sm:space-y-5 no-print';

  return (
    <>
      <div className={wrapperClassName}>
      <PageHeader
        title="Kitchen Display"
        description="Coordinate accepted orders, track live cooking timers, and mark dishes ready."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Manual KDS Refresh */}
            <button
              type="button"
              onClick={() => {
                void refetchKdsOrders();
                void refetchKdsMenu();
              }}
              data-testid="kds-refresh-btn"
              title="Refresh kitchen tickets"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-stone-400" />
              <span>Refresh</span>
            </button>

            {/* Kitchen Dish Voice Alert Soundbox */}
            <div className="inline-flex items-center h-9 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <button
                type="button"
                onClick={toggleChime}
                aria-pressed={chimeEnabled}
                aria-label={chimeEnabled ? 'Mute kitchen voice alerts' : 'Enable kitchen voice alerts'}
                title={chimeEnabled ? 'Kitchen dish voice alerts ON' : 'Kitchen dish voice alerts MUTED'}
                data-testid="kds-audio-toggle-btn"
                className="h-full px-2.5 text-amber-700 dark:text-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/40 border-r border-stone-200/80 dark:border-stone-700 transition-colors"
              >
                {chimeEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 opacity-60" />
                )}
              </button>
              <button
                type="button"
                onClick={handleTestKdsVoice}
                disabled={testingVoice}
                data-testid="kds-test-voice-btn"
                className="h-full px-3 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap disabled:opacity-70"
              >
                {testingVoice
                  ? 'Playing Voice...'
                  : chimeEnabled && !audioUnlocked
                  ? 'Activate Voice'
                  : 'Test Voice'}
              </button>
            </div>

            {/* Kitchen Fullscreen Monitor Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreenOverlay ? 'Exit kitchen monitor fullscreen' : 'Open kitchen monitor fullscreen'}
              className="h-9 px-3 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            >
              {isFullscreenOverlay ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-stone-500" />
                  <span className="hidden sm:inline">Exit Full</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-stone-500" />
                  <span className="hidden sm:inline">Fullscreen</span>
                </>
              )}
            </button>
          </div>
        }
      />

      {/* Minimal Live Kitchen Telemetry Strip */}
      <section
        aria-label="Kitchen performance summary"
        className="grid grid-cols-2 sm:grid-cols-3 bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
      >
        <div className="px-5 py-3.5 border-r border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
            Active Tickets
          </div>
          <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-stone-900 dark:text-stone-100">
            {telemetry.activeTickets}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500 font-mono-num">
            {incoming.length} queue · {preparing.length} prep · {ready.length} pass
          </div>
        </div>

        <div className="px-5 py-3.5 sm:border-r border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
            Pending Dishes
          </div>
          <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-amber-700 dark:text-amber-400">
            {telemetry.pendingDishesCount}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
            Unplated portions on line
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 px-5 py-3.5 border-t sm:border-t-0 border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
            Urgent / Overdue
          </div>
          <div
            className={`mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums ${
              telemetry.overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : telemetry.dueSoonCount > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {telemetry.overdueCount}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
            {telemetry.overdueCount > 0
              ? `${telemetry.dueSoonCount} due soon · Click filter below`
              : telemetry.dueSoonCount > 0
              ? `${telemetry.dueSoonCount} due soon`
              : 'All prep timers on pace'}
          </div>
        </div>
      </section>

      {/* Search & Overdue Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {/* Search Order # / Dish */}
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search table, #ORD or dish... (/)"
            aria-label="Search active kitchen tickets"
            className="w-full h-9 pl-9 pr-8 text-xs rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search query"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {(telemetry.overdueCount > 0 || overdueOnly || hasActiveFilter) && (
          <div className="flex items-center gap-2 shrink-0">
            {(telemetry.overdueCount > 0 || overdueOnly) && (
              <button
                type="button"
                onClick={() => setOverdueOnly((v) => !v)}
                aria-pressed={overdueOnly}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  overdueOnly
                    ? 'border-red-700 bg-red-700 text-white'
                    : 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/50'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Overdue ({telemetry.overdueCount})</span>
              </button>
            )}

            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-2.5 py-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content Area: Single Unified Kitchen Ticket Grid */}
      {isLoading ? (
        <SkeletonBlock rows={6} />
      ) : (
        <section data-testid="kds-expo-grid" className="space-y-3">
          {activeSelectedIds.length > 0 && (
            <div
              data-testid="kds-batch-bar"
              className="px-3.5 py-2.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/85 dark:border-amber-900/50 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                  {activeSelectedIds.length}{' '}
                  {activeSelectedIds.length === 1 ? 'ticket' : 'tickets'} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              </div>

              <button
                type="button"
                disabled={batchAccepting}
                onClick={() => handleBatchAccept(activeSelectedIds)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {batchAccepting
                  ? 'Starting...'
                  : `Start Selected (${activeSelectedIds.length})`}
              </button>
            </div>
          )}

          {expoGridTickets.length === 0 ? (
            <div className="py-14 px-6 text-center rounded-2xl border border-dashed border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]">
              <ChefHat className="w-8 h-8 text-stone-400 dark:text-stone-500 mx-auto mb-2.5" />
              <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                {hasActiveFilter ? 'No active tickets match your filters' : 'Kitchen pass and line are clear'}
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-md mx-auto">
                {hasActiveFilter
                  ? 'Clear your channel or search filter to view all kitchen tickets.'
                  : 'Orders appear here only after being accepted from Live Orders.'}
              </p>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-4 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 items-stretch">
              {expoGridTickets.map(({ ticket, stage }) => (
                <KdsTicketCard
                  key={ticket.id}
                  ticket={ticket}
                  stage={stage}
                  showStageHeader
                  nowMs={nowMs}
                  targetPrepMins={getOrderTargetPrepMins(ticket, menuPrepTimeMap, nonCookedItemIds)}
                  nonCookedItemIds={nonCookedItemIds}
                  selected={stage === 'incoming' && activeSelectedIds.includes(ticket.id)}
                  busy={batchAccepting || busyOrderIds.has(ticket.id)}
                  onToggleSelect={stage === 'incoming' ? toggleSelect : undefined}
                  onAccept={
                    stage === 'incoming'
                      ? (id) => advanceOrder(id, 'preparing')
                      : undefined
                  }
                  onReject={
                    stage === 'incoming'
                      ? (t) => {
                          setRejectingTicket(t);
                          setRejectReason(QUICK_REJECT_REASONS[0]);
                        }
                      : undefined
                  }
                  onMarkReady={
                    stage === 'preparing'
                      ? (id) => advanceOrder(id, 'ready')
                      : undefined
                  }
                  onStepBackToPrep={
                    stage === 'ready'
                      ? (id) => advanceOrder(id, 'preparing', 'Returned to prep from pass')
                      : undefined
                  }
                  onRelease={
                    stage === 'ready'
                      ? (id) => advanceOrder(id, 'served')
                      : undefined
                  }
                  onPrint={handlePrintTicket}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Reject Order Confirmation Modal */}
      <ModalDialog
        open={Boolean(rejectingTicket)}
        onClose={() => !rejectSubmitting && setRejectingTicket(null)}
        title="Reject Kitchen Order"
        subtitle={
          rejectingTicket
            ? `#${rejectingTicket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {rejectingTicket && (
          <form onSubmit={handleConfirmReject} className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-stone-600 dark:text-stone-400">
                Quick reason
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_REJECT_REASONS.map((reason) => {
                  const active = rejectReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRejectReason(reason)}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                        active
                          ? 'border-red-600 bg-red-50/70 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="kds-reject-note"
                className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1"
              >
                Reason / Note for staff
              </label>
              <input
                id="kds-reject-note"
                type="text"
                maxLength={200}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter reason for rejecting this order..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={rejectSubmitting}
                onClick={() => setRejectingTicket(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rejectSubmitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <X className="w-3.5 h-3.5" />
                {rejectSubmitting ? 'Rejecting...' : 'Reject Order'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
      </div>

      {/* Print-Only Kitchen Order Ticket (Includes Customer & Seating Location Details) */}
      <KdsPrintTicket
        ticket={printingTicket}
        stage={printingStage}
        tenant={tenant}
      />
    </>
  );
}
