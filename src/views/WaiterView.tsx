import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  MoreVertical,
  Navigation,
  RefreshCw,
  Search,
  Sparkles,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatDurationClock } from '../lib/kds-helpers';
import {
  claimWaiterReadyAnnouncement,
  clearWaiterReadyOrderSeen,
  getWaiterAudioPreference,
  isOrderAudioUnlocked,
  markWaiterReadyOrdersSeen,
  playWaiterCleaningVoiceAlert,
  playWaiterReadyVoiceAlert,
  primeOrderAudio,
  setWaiterAudioPreference,
  stopOrderVoiceAlert,
  subscribeOrderAudioUnlock,
} from '../lib/order-sound';
import {
  formatWaiterOrderLocation,
  getWaiterPassWaitSeconds,
  getWaiterPickupInfo,
  mergeWaiterCleaningQueue,
  partitionWaiterOrders,
  type WaiterCleaningEntry,
} from '../lib/waiter-helpers';
import { useAppStore } from '../store/useAppStore';
import { ModalDialog, PageHeader, SkeletonBlock } from '../components/ui/Primitives';
import type {
  Branch,
  DiningTable,
  OrderRecord,
  StaffMember,
  StaffTask,
  Tenant,
} from '../types/restaurant';

type WaiterFilterTab = 'active' | 'ready' | 'transit' | 'cleaning';

const QUICK_WAITER_CANCEL_REASONS = [
  'Guest cancelled order',
  'Table left / no-show',
  'Wrong order / remaking',
  'Dish unavailable',
];

interface StaffWorkspacePayload {
  staff: StaffMember[];
  tasks: StaffTask[];
}

interface WaiterViewProps {
  tenant?: Tenant;
  branches?: Branch[];
}

export function WaiterView({ branches = [] }: WaiterViewProps = {}) {
  const navigate = useNavigate();
  const { tab: routeTab } = useParams<{ tab?: string }>();
  const queryClient = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const effectiveBranchId = activeBranchId || branches[0]?.id || 1;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const activeTab: WaiterFilterTab =
    routeTab === 'ready' || routeTab === 'transit' || routeTab === 'cleaning'
      ? routeTab
      : 'active';

  function setActiveTab(next: WaiterFilterTab) {
    if (next === activeTab) return;
    navigate(next === 'active' ? '/waiter' : `/waiter/${next}`);
  }
  const [searchQuery, setSearchQuery] = useState('');

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => getWaiterAudioPreference());
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isOrderAudioUnlocked());
  const [testingVoice, setTestingVoice] = useState(false);

  const [busyOrderIds, setBusyOrderIds] = useState<Set<number>>(new Set());
  const [busyCleaningKeys, setBusyCleaningKeys] = useState<Set<string>>(new Set());
  const [requestCleaningModalOpen, setRequestCleaningModalOpen] = useState(false);
  const [requestingTableId, setRequestingTableId] = useState<number | null>(null);

  const [openMenuOrderId, setOpenMenuOrderId] = useState<number | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState(QUICK_WAITER_CANCEL_REASONS[0]);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (openMenuOrderId === null) return;
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-waiter-more-menu]')) {
        setOpenMenuOrderId(null);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenuOrderId(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuOrderId]);

  useEffect(() => {
    return subscribeOrderAudioUnlock(setAudioUnlocked);
  }, []);

  const {
    data: ordersList = [],
    isLoading: ordersLoading,
    refetch: refetchOrders,
  } = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, activeBranchId],
    queryFn: () =>
      apiFetch(`/api/orders${activeBranchId ? `?branchId=${activeBranchId}` : ''}`),
    refetchInterval: () => (useAppStore.getState().socketConnected ? false : 20_000),
  });

  const {
    data: tablesList = [],
    isLoading: tablesLoading,
    refetch: refetchTables,
  } = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId, effectiveBranchId],
    queryFn: () => apiFetch(`/api/tables?branchId=${effectiveBranchId}`),
    refetchInterval: () => (useAppStore.getState().socketConnected ? false : 20_000),
  });

  const {
    data: staffData,
    isLoading: staffLoading,
    refetch: refetchStaff,
  } = useQuery<StaffWorkspacePayload>({
    queryKey: ['staff-workspace', activeTenantId, effectiveBranchId],
    queryFn: () => apiFetch(`/api/staff?branchId=${effectiveBranchId}`),
    refetchInterval: () => (useAppStore.getState().socketConnected ? false : 20_000),
  });

  const isLoading = ordersLoading || tablesLoading || staffLoading;

  const { readyForPickup, pickedUpOrders, inKitchenCount } = useMemo(
    () => partitionWaiterOrders(ordersList),
    [ordersList]
  );

  const activeDeliveryQueue = useMemo(() => {
    if (activeTab === 'ready') return readyForPickup;
    if (activeTab === 'transit') return pickedUpOrders;
    return [...pickedUpOrders, ...readyForPickup];
  }, [activeTab, pickedUpOrders, readyForPickup]);

  const cleaningQueue = useMemo(
    () => mergeWaiterCleaningQueue(tablesList, staffData?.tasks || []),
    [tablesList, staffData?.tasks]
  );

  // Real-time audio & toast notification whenever Kitchen marks an order Ready for pickup
  const prevReadyIdsRef = useRef<Set<number> | null>(null);
  const prevCleaningKeysRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    prevReadyIdsRef.current = null;
    prevCleaningKeysRef.current = null;
  }, [activeTenantId, effectiveBranchId]);

  useEffect(() => {
    if (ordersLoading) return;
    const currentIds = new Set(readyForPickup.map((o) => o.id));

    if (prevReadyIdsRef.current === null) {
      markWaiterReadyOrdersSeen(readyForPickup.map((o) => o.id));
      prevReadyIdsRef.current = currentIds;
      return;
    }

    // If a ticket was stepped back to Preparing from Ready, allow it to re-announce if marked Ready again
    for (const oldId of prevReadyIdsRef.current) {
      if (!currentIds.has(oldId)) {
        clearWaiterReadyOrderSeen(oldId);
      }
    }

    const newlyReady = readyForPickup.filter(
      (o) => !prevReadyIdsRef.current?.has(o.id) && claimWaiterReadyAnnouncement(o.id)
    );
    prevReadyIdsRef.current = currentIds;

    if (newlyReady.length > 0) {
      const first = newlyReady[0];
      const loc = formatWaiterOrderLocation(first);
      addToast({
        type: 'success',
        title:
          newlyReady.length === 1
            ? `Order Ready: ${loc.primaryLabel}`
            : `${newlyReady.length} Orders Ready at Kitchen Pass`,
        description:
          newlyReady.length === 1
            ? `#${first.orderNumber} ready to pick up and serve.`
            : 'Check Ready Pickup queue to deliver dishes.',
      });

      if (voiceEnabled) {
        void playWaiterReadyVoiceAlert(
          newlyReady.map((o) => ({
            orderId: o.id,
            tableNumber: o.tableNumber,
            orderType: o.orderType,
            items: o.items,
          }))
        );
      }
    }
  }, [readyForPickup, ordersLoading, voiceEnabled, addToast]);

  useEffect(() => {
    if (tablesLoading || staffLoading) return;
    const currentKeys = new Set(cleaningQueue.map((c) => c.key));

    if (prevCleaningKeysRef.current === null) {
      prevCleaningKeysRef.current = currentKeys;
      return;
    }

    const newlyRequested = cleaningQueue.filter((c) => !prevCleaningKeysRef.current?.has(c.key));
    prevCleaningKeysRef.current = currentKeys;

    if (newlyRequested.length > 0) {
      const first = newlyRequested[0];
      addToast({
        type: 'info',
        title: `Cleaning Request: ${first.tableLabel}`,
        description: first.zoneLabel
          ? `${first.zoneLabel} needs table sanitization.`
          : 'Table awaiting cleaning & reset.',
      });

      if (voiceEnabled && readyForPickup.length === 0) {
        void playWaiterCleaningVoiceAlert(first.table?.tableNumber || first.tableLabel);
      }
    }
  }, [cleaningQueue, tablesLoading, staffLoading, voiceEnabled, readyForPickup.length, addToast]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredReadyOrders = useMemo(() => {
    if (!normalizedQuery) return activeDeliveryQueue;
    return activeDeliveryQueue.filter((ord) => {
      const loc = formatWaiterOrderLocation(ord);
      const dishNames = (ord.items || []).map((i) => i.itemName).join(' ').toLowerCase();
      return (
        loc.primaryLabel.toLowerCase().includes(normalizedQuery) ||
        loc.secondaryLabel.toLowerCase().includes(normalizedQuery) ||
        ord.orderNumber.toLowerCase().includes(normalizedQuery) ||
        (ord.customerName || '').toLowerCase().includes(normalizedQuery) ||
        dishNames.includes(normalizedQuery)
      );
    });
  }, [activeDeliveryQueue, normalizedQuery]);

  const filteredCleaningQueue = useMemo(() => {
    if (!normalizedQuery) return cleaningQueue;
    return cleaningQueue.filter(
      (entry) =>
        entry.tableLabel.toLowerCase().includes(normalizedQuery) ||
        entry.zoneLabel.toLowerCase().includes(normalizedQuery) ||
        entry.title.toLowerCase().includes(normalizedQuery)
    );
  }, [cleaningQueue, normalizedQuery]);

  function toggleVoiceAlerts() {
    setVoiceEnabled((prev) => {
      const next = !prev;
      setWaiterAudioPreference(next);
      if (!next) {
        stopOrderVoiceAlert();
      } else {
        void primeOrderAudio();
      }
      addToast({
        type: 'info',
        title: next ? 'Waiter voice alerts enabled' : 'Waiter voice alerts muted',
      });
      return next;
    });
  }

  async function handleTestVoice() {
    if (testingVoice) return;
    setTestingVoice(true);
    try {
      await primeOrderAudio();
      const result = await playWaiterReadyVoiceAlert({
        tableNumber: 'T1',
        orderType: 'qr_table',
        items: [
          { itemName: 'Old Delhi Butter Chicken', variantName: 'Half', quantity: 2 },
          { itemName: 'Butter Garlic Naan', quantity: 1 },
        ],
      });
      addToast({
        type: result.played ? 'success' : 'info',
        title: result.played ? 'Waiter voice alert played' : 'Audio blocked by browser',
        description: result.played
          ? 'Waiters will hear table pickup and cleaning alerts automatically.'
          : 'Tap anywhere on the screen to enable browser audio playback.',
      });
    } finally {
      setTestingVoice(false);
    }
  }

  function refreshAll() {
    void refetchOrders();
    void refetchTables();
    void refetchStaff();
  }

  function invalidateWorkspace() {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['tables'] });
    queryClient.invalidateQueries({ queryKey: ['staff-workspace'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }

  async function handlePickUpOrder(order: OrderRecord) {
    if (order.status !== 'ready' || busyOrderIds.has(order.id)) return;
    setBusyOrderIds((prev) => new Set(prev).add(order.id));
    const loc = formatWaiterOrderLocation(order);

    try {
      await apiFetch(`/api/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'out_for_delivery',
          note: `Picked up from kitchen pass — taking to ${loc.primaryLabel}`,
        }),
      });
      invalidateWorkspace();
      addToast({
        type: 'info',
        title: `Picked Up: ${loc.primaryLabel}`,
        description: `#${order.orderNumber} picked up — taking to ${loc.primaryLabel}. Tap Mark Delivered once served.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not mark order picked up',
      });
    } finally {
      setBusyOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(order.id);
        return next;
      });
    }
  }

  async function handleMarkDelivered(order: OrderRecord) {
    if (order.status !== 'out_for_delivery' || busyOrderIds.has(order.id)) return;
    setBusyOrderIds((prev) => new Set(prev).add(order.id));
    const loc = formatWaiterOrderLocation(order);

    try {
      await apiFetch(`/api/orders/${order.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'served',
          note: `Delivered to ${loc.primaryLabel}`,
        }),
      });
      invalidateWorkspace();
      addToast({
        type: 'success',
        title: `Delivered: ${loc.primaryLabel}`,
        description: `#${order.orderNumber} marked delivered to table.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not mark order delivered',
      });
    } finally {
      setBusyOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(order.id);
        return next;
      });
    }
  }

  async function handleConfirmCancelOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!cancellingOrder || cancelSubmitting) return;
    setCancelSubmitting(true);
    const targetOrder = cancellingOrder;
    const loc = formatWaiterOrderLocation(targetOrder);
    const trimmedNote = cancelReason.trim() || 'Cancelled by waiter';

    try {
      await apiFetch(`/api/orders/${targetOrder.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'cancelled',
          note: trimmedNote,
        }),
      });
      invalidateWorkspace();
      setCancellingOrder(null);
      addToast({
        type: 'info',
        title: `Order Cancelled: ${loc.primaryLabel}`,
        description: `#${targetOrder.orderNumber} — ${trimmedNote}`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not cancel order',
      });
    } finally {
      setCancelSubmitting(false);
    }
  }

  async function handleToggleChecklistStep(entry: WaiterCleaningEntry, stepIndex: number) {
    if (!entry.task || busyCleaningKeys.has(entry.key)) return;
    const nextChecklist = entry.checklist.map((step, idx) =>
      idx === stepIndex ? { ...step, done: !step.done } : step
    );
    setBusyCleaningKeys((prev) => new Set(prev).add(entry.key));
    try {
      await apiFetch(`/api/staff/tasks/${entry.task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'in_progress',
          checklistJson: nextChecklist,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['staff-workspace'] });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not update checklist',
      });
    } finally {
      setBusyCleaningKeys((prev) => {
        const next = new Set(prev);
        next.delete(entry.key);
        return next;
      });
    }
  }

  async function handleMarkTableClean(entry: WaiterCleaningEntry) {
    if (busyCleaningKeys.has(entry.key)) return;
    setBusyCleaningKeys((prev) => new Set(prev).add(entry.key));

    try {
      if (entry.task) {
        await apiFetch(`/api/staff/tasks/${entry.task.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'completed' }),
        });
      }
      if (entry.table && entry.table.status === 'cleaning_required') {
        await apiFetch(`/api/tables/${entry.table.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'available', currentGuests: 0 }),
        });
      }
      invalidateWorkspace();
      addToast({
        type: 'success',
        title: `${entry.tableLabel} is clean & available`,
        description: 'Table has been unlocked for seating new guests.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not complete cleaning request',
      });
    } finally {
      setBusyCleaningKeys((prev) => {
        const next = new Set(prev);
        next.delete(entry.key);
        return next;
      });
    }
  }

  async function handleTriggerTableCleaning(tableId: number, tableLabel?: string) {
    if (requestingTableId !== null) return;
    setRequestingTableId(tableId);
    try {
      await apiFetch(`/api/tables/${tableId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cleaning_required' }),
      });
      invalidateWorkspace();
      setRequestCleaningModalOpen(false);
      addToast({
        type: 'info',
        title: `Cleaning requested${tableLabel ? `: ${tableLabel}` : ''}`,
        description: 'Added to floor cleaning queue.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to request table cleaning',
      });
    } finally {
      setRequestingTableId(null);
    }
  }

  const showReadySection =
    activeTab === 'active' || activeTab === 'ready' || activeTab === 'transit';
  const showCleaningSection = activeTab === 'active' || activeTab === 'cleaning';

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Waiter Service"
        description="Pick up food from the kitchen pass, mark deliveries to tables, and handle cleaning requests."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              data-testid="waiter-refresh-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>

            <div className="inline-flex items-center rounded-lg border border-amber-300/90 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 overflow-hidden">
              <button
                type="button"
                onClick={toggleVoiceAlerts}
                aria-pressed={voiceEnabled}
                aria-label={voiceEnabled ? 'Mute waiter voice alerts' : 'Enable waiter voice alerts'}
                title={voiceEnabled ? 'Waiter pickup voice alerts ON' : 'Waiter pickup voice alerts MUTED'}
                data-testid="waiter-audio-toggle-btn"
                className="px-2.5 py-2 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 border-r border-amber-200 dark:border-amber-800/80 transition-colors"
              >
                {voiceEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 opacity-60" />
                )}
              </button>
              <button
                type="button"
                onClick={handleTestVoice}
                disabled={testingVoice}
                data-testid="waiter-test-voice-btn"
                className="px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap disabled:opacity-70"
              >
                {testingVoice
                  ? 'Playing Voice...'
                  : voiceEnabled && !audioUnlocked
                  ? 'Activate Voice'
                  : 'Test Voice'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRequestCleaningModalOpen(true)}
              data-testid="waiter-request-cleaning-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Request Cleaning</span>
            </button>
          </div>
        }
      />

      {/* 4-Cell Single-Surface KPI Summary */}
      <section
        aria-label="Waiter floor summary"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-stone-200 dark:divide-stone-800 overflow-hidden"
      >
        <div className="p-3.5 sm:px-5 sm:py-3.5 border-r lg:border-r-0 border-stone-200 dark:border-stone-800">
          <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Pickup Requests
          </div>
          <div
            data-testid="waiter-kpi-pickup-requests"
            className={`mt-1 text-xl font-bold font-mono-num tabular-nums ${
              readyForPickup.length > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-stone-950 dark:text-stone-50'
            }`}
          >
            {readyForPickup.length}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            Ready at kitchen pass
          </div>
        </div>

        <div className="p-3.5 sm:px-5 sm:py-3.5">
          <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Pickups in Progress
          </div>
          <div
            data-testid="waiter-kpi-pickups-transit"
            className={`mt-1 text-xl font-bold font-mono-num tabular-nums ${
              pickedUpOrders.length > 0
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-stone-950 dark:text-stone-50'
            }`}
          >
            {pickedUpOrders.length}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            Taking to tables now
          </div>
        </div>

        <div className="p-3.5 sm:px-5 sm:py-3.5 border-r lg:border-r-0 border-stone-200 dark:border-stone-800">
          <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Cleaning Requests
          </div>
          <div
            data-testid="waiter-kpi-cleaning-requests"
            className={`mt-1 text-xl font-bold font-mono-num tabular-nums ${
              cleaningQueue.length > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-stone-950 dark:text-stone-50'
            }`}
          >
            {cleaningQueue.length}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            Tables awaiting sanitization
          </div>
        </div>

        <div className="p-3.5 sm:px-5 sm:py-3.5">
          <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
            Cooking in Kitchen
          </div>
          <div
            data-testid="waiter-kpi-cooking"
            className="mt-1 text-xl font-bold font-mono-num tabular-nums text-stone-950 dark:text-stone-50"
          >
            {inKitchenCount}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            Queued &amp; preparing orders
          </div>
        </div>
      </section>

      {/* Search & Segmented View Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div
          className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 w-full sm:w-auto"
          role="tablist"
          aria-label="Waiter service views"
        >
          {(
            [
              {
                key: 'active',
                label: `All Active (${readyForPickup.length + pickedUpOrders.length + cleaningQueue.length})`,
              },
              { key: 'ready', label: `Pickup Requests (${readyForPickup.length})` },
              { key: 'transit', label: `Taking to Table (${pickedUpOrders.length})` },
              { key: 'cleaning', label: `Cleaning (${cleaningQueue.length})` },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`waiter-tab-${tab.key}`}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-2 sm:py-1.5 rounded-md text-xs font-semibold text-center transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-white dark:bg-[#181F26] text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search table, #ORD, guest or dish..."
            aria-label="Search waiter tasks"
            className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <SkeletonBlock rows={6} />
      ) : (
        <div className="space-y-6">
          {/* SECTION 1: READY AT KITCHEN PASS & IN-TRANSIT PICKUPS */}
          {showReadySection && (
            <section data-testid="waiter-ready-section" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    {activeTab === 'ready'
                      ? 'Pickup Requests'
                      : activeTab === 'transit'
                      ? 'Taking to Table'
                      : 'Pickup & Table Delivery'}
                  </span>
                  <span className="font-mono-num text-xs font-semibold text-stone-500 dark:text-stone-400 tabular-nums">
                    ({filteredReadyOrders.length})
                  </span>
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400 hidden sm:inline">
                  First pick up from pass, then mark delivered at table
                </span>
              </div>

              {filteredReadyOrders.length === 0 ? (
                <div className="py-10 px-6 text-center rounded-xl border border-dashed border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]">
                  <UtensilsCrossed className="w-7 h-7 text-stone-400 dark:text-stone-500 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                    {activeTab === 'transit'
                      ? 'No orders currently being taken to tables'
                      : activeTab === 'ready'
                      ? 'No pickup requests waiting at the pass'
                      : 'No food waiting for pickup or delivery'}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    {activeTab === 'transit'
                      ? 'Orders you pick up from the kitchen pass will appear here until served.'
                      : 'When the kitchen marks an order ready, pick it up here first and then mark it delivered at the table.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                  {filteredReadyOrders.map((order) => {
                    const activeItems = (order.items || []).filter(
                      (i) => i.kitchenStatus !== 'cancelled'
                    );
                    const totalDishes = activeItems.reduce(
                      (sum, i) => sum + Math.max(1, Number(i.quantity) || 1),
                      0
                    );
                    const isInTransit = order.status === 'out_for_delivery';
                    const pickupInfo = isInTransit ? getWaiterPickupInfo(order) : null;
                    const waitSeconds = isInTransit && pickupInfo
                      ? Math.max(0, Math.floor((nowMs - pickupInfo.pickedUpAtMs) / 1000))
                      : getWaiterPassWaitSeconds(order, nowMs);
                    const isUrgentWait = !isInTransit && waitSeconds >= 240;
                    const loc = formatWaiterOrderLocation(order);
                    const isBusy = busyOrderIds.has(order.id);

                    return (
                      <article
                        key={order.id}
                        data-testid={`waiter-ready-card-${order.id}`}
                        className={`relative rounded-xl border flex flex-col bg-white dark:bg-[#181F26] ${
                          isInTransit
                            ? 'border-sky-300 dark:border-sky-800'
                            : isUrgentWait
                            ? 'border-amber-300 dark:border-amber-800'
                            : 'border-emerald-300/90 dark:border-emerald-800/80'
                        }`}
                      >
                        <div
                          className={`px-4 py-3 rounded-t-xl flex items-start justify-between gap-3 border-b ${
                            isInTransit
                              ? 'bg-sky-50/75 dark:bg-sky-950/25 border-sky-200/80 dark:border-sky-900/50'
                              : isUrgentWait
                              ? 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-900/50'
                              : 'bg-emerald-50/65 dark:bg-emerald-950/20 border-emerald-200/75 dark:border-emerald-900/45'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-[10px] font-bold tracking-wider uppercase mb-0.5 flex items-center gap-1.5 ${
                                isInTransit
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : isUrgentWait
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              <span>
                                {isInTransit ? 'Taking to Table' : 'Ready for Pickup'}
                              </span>
                              {order.priority !== 'normal' && (
                                <span className="text-red-700 dark:text-red-400">
                                  · {order.priority === 'vip' ? 'VIP' : 'Rush'}
                                </span>
                              )}
                            </div>

                            <div className="text-[16px] font-bold text-stone-950 dark:text-stone-50 leading-tight truncate">
                              {loc.primaryLabel}
                            </div>

                            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-xs text-stone-600 dark:text-stone-400">
                              <span className="font-mono-num font-semibold text-stone-700 dark:text-stone-300">
                                #{order.orderNumber}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{loc.secondaryLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num tabular-nums">
                                {totalDishes} {totalDishes === 1 ? 'dish' : 'dishes'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <div className="text-right">
                              <div
                                className={`inline-flex items-center gap-1 font-mono-num text-sm font-bold tabular-nums ${
                                  isInTransit
                                    ? 'text-sky-700 dark:text-sky-400'
                                    : isUrgentWait
                                    ? 'text-amber-800 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                <Clock className="w-3.5 h-3.5" />
                                {formatDurationClock(waitSeconds)}
                              </div>
                              <div className="text-[10px] font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                                {isInTransit
                                  ? pickupInfo?.pickedUpByName
                                    ? `By ${pickupInfo.pickedUpByName}`
                                    : 'Taking to table'
                                  : isUrgentWait
                                  ? 'Pickup overdue'
                                  : 'At kitchen pass'}
                              </div>
                            </div>

                            <div data-waiter-more-menu className="relative">
                              <button
                                type="button"
                                disabled={isBusy || cancelSubmitting}
                                onClick={() =>
                                  setOpenMenuOrderId((curr) => (curr === order.id ? null : order.id))
                                }
                                data-testid={`waiter-more-btn-${order.id}`}
                                aria-haspopup="menu"
                                aria-expanded={openMenuOrderId === order.id}
                                aria-label={`More actions for order ${order.orderNumber}`}
                                title="More options"
                                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 disabled:opacity-50 shadow-2xs transition-colors"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>

                              {openMenuOrderId === order.id && (
                                <div
                                  role="menu"
                                  aria-label="Waiter order options"
                                  data-testid={`waiter-more-menu-${order.id}`}
                                  className="absolute right-0 top-full mt-1.5 z-30 w-48 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E262E] shadow-lg py-1"
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    disabled={isBusy}
                                    data-testid={`waiter-reject-menuitem-${order.id}`}
                                    onClick={() => {
                                      setOpenMenuOrderId(null);
                                      setCancellingOrder(order);
                                      setCancelReason(QUICK_WAITER_CANCEL_REASONS[0]);
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 transition-colors whitespace-nowrap"
                                  >
                                    <X className="w-3.5 h-3.5 shrink-0" />
                                    <span>Cancel / Reject Order...</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="p-3.5 flex-1">
                          <ul className="space-y-2">
                            {activeItems.map((item) => (
                              <li
                                key={item.id}
                                className="px-3 py-2 rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 flex items-start gap-2.5"
                              >
                                <span
                                  className={`font-mono-num text-sm font-extrabold px-2 py-0.5 rounded shrink-0 tabular-nums ${
                                    isInTransit
                                      ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-900 dark:text-sky-300'
                                      : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300'
                                  }`}
                                >
                                  {item.quantity}×
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-snug break-words">
                                    {item.itemName}
                                  </div>
                                  {item.variantName && (
                                    <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                                      Portion: {item.variantName}
                                    </div>
                                  )}
                                  {item.specialInstructions && (
                                    <div className="text-xs font-medium text-amber-800 dark:text-amber-300 mt-0.5">
                                      Note: {item.specialInstructions}
                                    </div>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/60 dark:bg-stone-900/35">
                          {isInTransit ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMarkDelivered(order)}
                              data-testid={`waiter-mark-delivered-${order.id}`}
                              className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>{isBusy ? 'Marking Delivered...' : 'Mark Delivered'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePickUpOrder(order)}
                              data-testid={`waiter-pickup-btn-${order.id}`}
                              className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <Navigation className="w-4 h-4" />
                              <span>{isBusy ? 'Picking Up...' : 'Pick Up Order'}</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SECTION 2: TABLE CLEANING REQUESTS */}
          {showCleaningSection && (
            <section data-testid="waiter-cleaning-section" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <span>Cleaning Requests</span>
                  <span className="font-mono-num text-xs font-semibold text-stone-500 dark:text-stone-400 tabular-nums">
                    ({filteredCleaningQueue.length})
                  </span>
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400 hidden sm:inline">
                  Complete checklist or mark clean to reopen tables
                </span>
              </div>

              {filteredCleaningQueue.length === 0 ? (
                <div className="py-10 px-6 text-center rounded-xl border border-dashed border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]">
                  <Sparkles className="w-7 h-7 text-stone-400 dark:text-stone-500 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                    All dining tables are clean
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Cleaning requests appear automatically after guest checkout or when requested manually.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
                  {filteredCleaningQueue.map((entry) => {
                    const isBusy = busyCleaningKeys.has(entry.key);
                    const elapsedSec = Math.max(
                      0,
                      Math.floor(
                        (nowMs - (new Date(entry.createdAt).getTime() || nowMs)) / 1000
                      )
                    );

                    return (
                      <article
                        key={entry.key}
                        data-testid={`waiter-cleaning-card-${entry.key}`}
                        className="rounded-xl border border-amber-300/90 dark:border-amber-800/80 bg-white dark:bg-[#181F26] overflow-hidden flex flex-col"
                      >
                        <div className="px-4 py-3 border-b border-amber-200/75 dark:border-amber-900/45 bg-amber-50/65 dark:bg-amber-950/20 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-0.5">
                              Cleaning Required · {entry.priority === 'urgent' ? 'Urgent' : entry.priority}
                            </div>
                            <div className="text-[16px] font-bold text-stone-950 dark:text-stone-50 leading-tight truncate">
                              {entry.tableLabel}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap text-xs text-stone-600 dark:text-stone-400">
                              {entry.zoneLabel && (
                                <>
                                  <span>{entry.zoneLabel}</span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span className="truncate">{entry.assignedToName}</span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="inline-flex items-center gap-1 font-mono-num text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                              <Clock className="w-3.5 h-3.5" />
                              {formatDurationClock(elapsedSec)}
                            </div>
                            <div className="text-[10px] font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                              Waiting clean
                            </div>
                          </div>
                        </div>

                        {entry.checklist.length > 0 && (
                          <div className="p-3.5 flex-1">
                            <ul className="space-y-2">
                              {entry.checklist.map((step, idx) => {
                                const interactive = Boolean(entry.task);
                                return (
                                  <li key={idx}>
                                    <button
                                      type="button"
                                      disabled={isBusy || !interactive}
                                      onClick={() => handleToggleChecklistStep(entry, idx)}
                                      aria-pressed={step.done}
                                      className={`w-full min-h-[42px] px-3 py-2 rounded-lg border text-left flex items-center gap-2.5 text-xs transition-colors ${
                                        step.done
                                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-900/50 text-stone-500 dark:text-stone-400 line-through'
                                          : 'bg-stone-50/70 dark:bg-stone-900/40 border-stone-200/80 dark:border-stone-800 text-stone-800 dark:text-stone-200 hover:border-amber-400'
                                      }`}
                                    >
                                      <span
                                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                          step.done
                                            ? 'bg-emerald-600 border-emerald-600 text-white'
                                            : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                                        }`}
                                      >
                                        {step.done && <Check className="w-3 h-3 stroke-[2.5]" />}
                                      </span>
                                      <span className="font-medium leading-snug">{step.label}</span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 bg-stone-50/60 dark:bg-stone-900/35">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkTableClean(entry)}
                            data-testid={`waiter-mark-clean-${entry.key}`}
                            className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <CheckCheck className="w-4 h-4" />
                            <span>{isBusy ? 'Updating...' : 'Mark Clean & Available'}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Request Table Cleaning Modal */}
      <ModalDialog
        open={requestCleaningModalOpen}
        onClose={() => requestingTableId === null && setRequestCleaningModalOpen(false)}
        title="Request Table Cleaning"
        subtitle="Select a dining table to mark it for sanitization and add it to the cleaning queue."
        maxWidth="max-w-lg"
      >
        <div data-testid="waiter-request-cleaning-modal" className="space-y-3">
          {tablesList.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-500 dark:text-stone-400">
              No dining tables configured in this branch yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {tablesList.map((table) => {
                const isDirty = table.status === 'cleaning_required';
                const isBusy = requestingTableId === table.id;
                const displayTable = /^table\b/i.test(table.tableNumber.trim())
                  ? table.tableNumber.trim()
                  : `Table ${table.tableNumber.trim()}`;

                return (
                  <button
                    key={table.id}
                    type="button"
                    disabled={isDirty || requestingTableId !== null}
                    onClick={() => handleTriggerTableCleaning(table.id, displayTable)}
                    data-testid={`waiter-pick-table-clean-${table.id}`}
                    className={`min-h-[60px] p-3 rounded-xl border text-left transition-colors flex flex-col justify-between ${
                      isDirty
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 opacity-70 cursor-not-allowed'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:border-amber-600 hover:bg-amber-50/40 dark:hover:bg-stone-800'
                    }`}
                  >
                    <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                      {displayTable}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 truncate">
                      {isBusy
                        ? 'Requesting...'
                        : isDirty
                        ? 'Cleaning Pending'
                        : `${table.zone} · ${table.status}`}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Hidden Cancel / Reject Confirmation Modal */}
      <ModalDialog
        open={Boolean(cancellingOrder)}
        onClose={() => !cancelSubmitting && setCancellingOrder(null)}
        title="Cancel / Reject Order"
        subtitle={
          cancellingOrder
            ? `#${cancellingOrder.orderNumber} · ${formatWaiterOrderLocation(cancellingOrder).primaryLabel}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {cancellingOrder && (
          <form onSubmit={handleConfirmCancelOrder} className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-stone-600 dark:text-stone-400">
                Quick reason
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_WAITER_CANCEL_REASONS.map((reason) => {
                  const active = cancelReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setCancelReason(reason)}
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
                htmlFor="waiter-cancel-note"
                className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1"
              >
                Reason / Note for staff
              </label>
              <input
                id="waiter-cancel-note"
                type="text"
                maxLength={200}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Enter reason for cancelling this order..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancellingOrder(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Keep Order
              </button>
              <button
                type="submit"
                disabled={cancelSubmitting}
                data-testid="waiter-confirm-cancel-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <X className="w-3.5 h-3.5" />
                <span>{cancelSubmitting ? 'Cancelling...' : 'Cancel Order'}</span>
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
