import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BellRing,
  CheckCheck,
  ChefHat,
  Maximize2,
  MessageSquareText,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  computeKdsTelemetry,
  computeTableAddonMeta,
  getCookingTimerState,
  getLatestKitchenNote,
  getOrderKitchenStartMs,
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
} from '../components/ui/Primitives';
import { SkeletonCardGrid } from '../components/ui/Skeletons';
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
  const itemToggleSeqRef = useRef(0);
  const pendingItemToggleRef = useRef<
    Map<
      number,
      {
        orderId: number;
        status: 'queued' | 'preparing' | 'ready';
        seq: number;
      }
    >
  >(new Map());
  const [batchAccepting, setBatchAccepting] = useState(false);
  const [printingTicket, setPrintingTicket] = useState<OrderRecord | null>(null);
  const [printingStage, setPrintingStage] = useState<KdsStageKey>('incoming');

  // Reject confirmation modal state
  const [rejectingTicket, setRejectingTicket] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState(QUICK_REJECT_REASONS[0]);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  // Move back from Ready -> Preparing confirmation modal state
  const [steppingBackTicket, setSteppingBackTicket] = useState<OrderRecord | null>(null);
  const [stepBackSubmitting, setStepBackSubmitting] = useState(false);

  // Order Ready (with optional chef handoff note) & Edit Chef Note modal state
  const [noteModalTicket, setNoteModalTicket] = useState<OrderRecord | null>(null);
  const [noteModalMode, setNoteModalMode] = useState<'mark_ready' | 'edit_note'>('mark_ready');
  const [chefNoteText, setChefNoteText] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  // Single-item Out of Stock / Unavailable ("86") modal state
  const [unavailTarget, setUnavailTarget] = useState<{
    ticket: OrderRecord;
    item: OrderRecord['items'][number];
  } | null>(null);
  const [unavailReason, setUnavailReason] = useState('Out of stock');
  const [markMenuOutOfStock, setMarkMenuOutOfStock] = useState(true);
  const [unavailSubmitting, setUnavailSubmitting] = useState(false);

  // Restore previously cancelled dish modal state
  const [restoreTarget, setRestoreTarget] = useState<{
    ticket: OrderRecord;
    item: OrderRecord['items'][number];
  } | null>(null);
  const [restoreMenuAvailable, setRestoreMenuAvailable] = useState(true);
  const [restoreSubmitting, setRestoreSubmitting] = useState(false);

  // Dish-level Ready / Undo confirmation popup (prevents accidental taps on checkboxes)
  const [dishConfirmTarget, setDishConfirmTarget] = useState<{
    ticket: OrderRecord;
    item: OrderRecord['items'][number];
    nextStatus: 'queued' | 'preparing' | 'ready';
  } | null>(null);
  const [dishConfirmSubmitting, setDishConfirmSubmitting] = useState(false);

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
      } else if (
        e.key === 'Escape' &&
        isFullscreenOverlay &&
        !rejectingTicket &&
        !dishConfirmTarget &&
        !steppingBackTicket &&
        !noteModalTicket &&
        !unavailTarget &&
        !restoreTarget
      ) {
        setIsFullscreenOverlay(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenOverlay, rejectingTicket, steppingBackTicket, noteModalTicket, unavailTarget, restoreTarget]);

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

  // Detect add-on orders placed for tables that already have an earlier active/seated order
  const tableAddonMap = useMemo(
    () => computeTableAddonMeta(ordersList),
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
        if (stage === 'ready') return false;
        const startMs = getOrderKitchenStartMs(order);
        if (!Number.isFinite(startMs)) return false;
        const timer = getCookingTimerState(
          startMs,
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
    // Discard any pending optimistic dish toggles for this order so a stage change always wins
    for (const [pendingItemId, entry] of pendingItemToggleRef.current.entries()) {
      if (entry.orderId === orderId) {
        pendingItemToggleRef.current.delete(pendingItemId);
      }
    }
    setOrderBusy(orderId, true);
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(note ? { status, note } : { status }),
      });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      if (status === 'accepted') {
        addToast({ type: 'info', title: 'Order moved back to queue' });
      } else if (status === 'preparing') {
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
      return true;
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not update order',
      });
      return false;
    } finally {
      setOrderBusy(orderId, false);
    }
  }

  function requestToggleItemReady(
    orderId: number,
    itemId: number,
    nextStatus: 'queued' | 'preparing' | 'ready'
  ) {
    const ordersQueryKey = ['orders', activeTenantId, activeBranchId] as const;
    const currentOrders = queryClient.getQueryData<OrderRecord[]>(ordersQueryKey) || [];
    const ticket =
      currentOrders.find((o) => o.id === orderId) ||
      preparing.find((o) => o.id === orderId);
    const item = ticket?.items?.find((i) => i.id === itemId);
    if (!ticket || !item) return;
    if (item.kitchenStatus === 'served' || item.kitchenStatus === 'picked_up') return;
    setDishConfirmTarget({ ticket, item, nextStatus });
  }

  async function handleConfirmDishToggle() {
    if (!dishConfirmTarget || dishConfirmSubmitting) return;
    const { ticket, item, nextStatus } = dishConfirmTarget;
    setDishConfirmSubmitting(true);
    try {
      await handleToggleItemReady(ticket.id, item.id, nextStatus);
      setDishConfirmTarget(null);
    } finally {
      setDishConfirmSubmitting(false);
    }
  }

  async function handleResumeCooking(orderId: number) {
    if (busyOrderIds.has(orderId)) return;
    setBusyOrderIds((prev) => new Set(prev).add(orderId));
    try {
      await apiFetch(`/api/orders/${orderId}/guest-back`, { method: 'POST' });
      queryClient.invalidateQueries({ queryKey: ['orders', activeTenantId, activeBranchId] });
      addToast({ type: 'success', title: 'Cooking resumed' });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not resume cooking',
      });
    } finally {
      setBusyOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  }

  async function handleToggleItemReady(
    orderId: number,
    itemId: number,
    nextStatus: 'queued' | 'preparing' | 'ready'
  ) {
    const ordersQueryKey = ['orders', activeTenantId, activeBranchId] as const;
    const seq = ++itemToggleSeqRef.current;

    // Capture current status before flipping so we can roll back instantly on failure
    const currentOrders = queryClient.getQueryData<OrderRecord[]>(ordersQueryKey) || [];
    const targetOrder = currentOrders.find((o) => o.id === orderId);
    const targetItem = targetOrder?.items?.find((i) => i.id === itemId);
    const prevStatus = targetItem?.kitchenStatus ?? (nextStatus === 'ready' ? 'queued' : 'ready');

    pendingItemToggleRef.current.set(itemId, {
      orderId,
      status: nextStatus,
      seq,
    });

    // 1. Instant optimistic UI flip (0ms, Instagram-style)
    queryClient.setQueryData<OrderRecord[]>(ordersQueryKey, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map((order) => {
        if (order.id !== orderId) return order;
        return {
          ...order,
          items: order.items.map((item) =>
            item.id === itemId ? { ...item, kitchenStatus: nextStatus } : item
          ),
        };
      });
    });

    // 2. Send request in background; rollback & resync if anything fails
    try {
      const res = await apiFetch<
        OrderRecord & { autoCompletedOrder?: boolean; partialReady?: boolean }
      >(`/api/orders/${orderId}/items/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ kitchenStatus: nextStatus }),
      });

      const currentPending = pendingItemToggleRef.current.get(itemId);
      if (currentPending?.seq === seq) {
        pendingItemToggleRef.current.delete(itemId);
      }

      // Check if any item on this same order still has a newer in-flight toggle
      const hasPendingSibling = Array.from(pendingItemToggleRef.current.values()).some(
        (entry) => entry.orderId === orderId
      );

      if (res && typeof res === 'object' && 'id' in res && Array.isArray(res.items)) {
        const { autoCompletedOrder, partialReady, ...serverOrder } = res;
        queryClient.setQueryData<OrderRecord[]>(ordersQueryKey, (old) => {
          if (!Array.isArray(old)) return old;
          return old.map((order) => {
            if (order.id !== orderId) return order;
            if (!hasPendingSibling) {
              return serverOrder;
            }
            // Merge server order while keeping concurrent optimistic item toggles intact
            return {
              ...serverOrder,
              status: order.status === 'accepted' ? serverOrder.status : order.status,
              items: serverOrder.items.map((item) => {
                const pending = pendingItemToggleRef.current.get(item.id);
                return pending ? { ...item, kitchenStatus: pending.status } : item;
              }),
            };
          });
        });

        if (autoCompletedOrder && !hasPendingSibling) {
          queryClient.invalidateQueries({ queryKey: ['inventory'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          addToast({
            type: 'success',
            title: 'All dishes ready — ticket moved to Ready',
          });
        } else if (partialReady && targetItem) {
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
          addToast({
            type: 'success',
            title: `${targetItem.quantity}× ${targetItem.itemName} ready`,
            description: 'Sent to Waiter pass while remaining dishes keep cooking.',
          });
        }
      } else if (!hasPendingSibling) {
        await queryClient.invalidateQueries({ queryKey: ordersQueryKey });
      }
    } catch (err: unknown) {
      // Only revert if no newer tap replaced this item's state
      const currentPending = pendingItemToggleRef.current.get(itemId);
      if (currentPending?.seq === seq) {
        pendingItemToggleRef.current.delete(itemId);
        queryClient.setQueryData<OrderRecord[]>(ordersQueryKey, (old) => {
          if (!Array.isArray(old)) return old;
          return old.map((order) => {
            if (order.id !== orderId) return order;
            return {
              ...order,
              items: order.items.map((item) =>
                item.id === itemId ? { ...item, kitchenStatus: prevStatus } : item
              ),
            };
          });
        });
        void queryClient.invalidateQueries({ queryKey: ordersQueryKey });
      }
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not save dish status — reverted',
      });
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

  async function handleConfirmStepBack() {
    if (!steppingBackTicket || stepBackSubmitting) return;
    setStepBackSubmitting(true);
    try {
      await advanceOrder(
        steppingBackTicket.id,
        'preparing',
        'Returned to prep from pass'
      );
      setSteppingBackTicket(null);
    } finally {
      setStepBackSubmitting(false);
    }
  }

  function openReadyNoteModal(ticket: OrderRecord, mode: 'mark_ready' | 'edit_note') {
    setNoteModalMode(mode);
    setNoteModalTicket(ticket);
    setChefNoteText(getLatestKitchenNote(ticket) || '');
  }

  async function handleSubmitChefNoteModal(e: React.FormEvent) {
    e.preventDefault();
    if (!noteModalTicket || noteSubmitting) return;
    const trimmed = chefNoteText.trim();
    if (noteModalMode === 'edit_note' && !trimmed) {
      addToast({ type: 'error', title: 'Please write a short note first.' });
      return;
    }

    setNoteSubmitting(true);
    try {
      if (noteModalMode === 'mark_ready') {
        const activeItems = (noteModalTicket.items || []).filter(
          (i) => i.kitchenStatus !== 'cancelled'
        );
        const alreadyDoneItems = activeItems.filter(
          (i) =>
            i.kitchenStatus === 'ready' ||
            i.kitchenStatus === 'picked_up' ||
            i.kitchenStatus === 'served'
        );
        const remainingItems = activeItems.filter(
          (i) =>
            i.kitchenStatus !== 'ready' &&
            i.kitchenStatus !== 'picked_up' &&
            i.kitchenStatus !== 'served'
        );

        if (alreadyDoneItems.length > 0 && remainingItems.length > 0) {
          // Only mark remaining unready dishes so already-ready/served dishes aren't re-notified or reset
          setOrderBusy(noteModalTicket.id, true);
          try {
            if (trimmed) {
              await apiFetch(`/api/orders/${noteModalTicket.id}/kitchen-note`, {
                method: 'POST',
                body: JSON.stringify({ note: trimmed }),
              });
            }
            const res = await apiFetch<OrderRecord & { updatedCount?: number }>(
              `/api/orders/${noteModalTicket.id}/items/batch-status`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  itemIds: remainingItems.map((i) => i.id),
                  kitchenStatus: 'ready',
                }),
              }
            );
            await queryClient.invalidateQueries({ queryKey: ['orders'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
            const count = res?.updatedCount || remainingItems.length;
            addToast({
              type: 'success',
              title: `${count} remaining ${count === 1 ? 'dish' : 'dishes'} ready — order complete`,
              description: 'Waiter notified for remaining items at pass.',
            });
          } finally {
            setOrderBusy(noteModalTicket.id, false);
          }
        } else {
          const ok = await advanceOrder(
            noteModalTicket.id,
            'ready',
            trimmed ? `Chef Note: ${trimmed}` : undefined
          );
          if (!ok) return;
        }
      } else {
        await apiFetch(`/api/orders/${noteModalTicket.id}/kitchen-note`, {
          method: 'POST',
          body: JSON.stringify({ note: trimmed }),
        });
        await queryClient.invalidateQueries({ queryKey: ['orders'] });
        addToast({
          type: 'success',
          title: 'Chef note saved & shared with staff',
        });
      }
      setNoteModalTicket(null);
      setChefNoteText('');
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not save chef note',
      });
    } finally {
      setNoteSubmitting(false);
    }
  }

  function openItemUnavailableModal(
    ticket: OrderRecord,
    item: OrderRecord['items'][number]
  ) {
    setUnavailTarget({ ticket, item });
    setUnavailReason('Out of stock');
    setMarkMenuOutOfStock(false);
  }

  async function handleConfirmItemUnavailable(e: React.FormEvent) {
    e.preventDefault();
    if (!unavailTarget || unavailSubmitting) return;
    setUnavailSubmitting(true);
    try {
      const { ticket, item } = unavailTarget;
      const res = await apiFetch<{
        removedAmountInr?: number;
        refundDueInr?: number;
        orderAutoCancelled?: boolean;
        orderAutoReady?: boolean;
      }>(`/api/orders/${ticket.id}/items/${item.id}/unavailable`, {
        method: 'POST',
        body: JSON.stringify({
          reason: unavailReason.trim() || 'Out of stock',
          markMenuOutOfStock: false,
        }),
      });

      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      const descParts: string[] = [];
      if (res?.orderAutoCancelled) descParts.push('No items left — order cancelled.');
      else if (res?.orderAutoReady) descParts.push('Remaining items are all ready — moved to Ready.');
      else descParts.push('Removed from this order only. Menu stock unchanged.');
      if (res?.refundDueInr && res.refundDueInr > 0) {
        descParts.push(`Refund due: ₹${res.refundDueInr}.`);
      }

      addToast({
        type: 'info',
        title: `Removed ${item.quantity}× ${item.itemName}`,
        description: descParts.join(' '),
      });
      setUnavailTarget(null);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not remove unavailable item',
      });
    } finally {
      setUnavailSubmitting(false);
    }
  }

  function openRestoreItemModal(
    ticket: OrderRecord,
    item: OrderRecord['items'][number]
  ) {
    setRestoreTarget({ ticket, item });
    setRestoreMenuAvailable(false);
  }

  async function handleConfirmRestoreItem(e: React.FormEvent) {
    e.preventDefault();
    if (!restoreTarget || restoreSubmitting) return;
    setRestoreSubmitting(true);
    try {
      const { ticket, item } = restoreTarget;
      const res = await apiFetch<{
        orderMovedToPrep?: boolean;
      }>(`/api/orders/${ticket.id}/items/${item.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({
          markMenuAvailable: false,
        }),
      });

      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      const descParts: string[] = ['Dish added back to ticket and bill updated.'];
      if (res?.orderMovedToPrep) descParts.push('Moved back to Preparing.');

      addToast({
        type: 'success',
        title: `Restored ${item.quantity}× ${item.itemName}`,
        description: descParts.join(' '),
      });
      setRestoreTarget(null);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not restore dish',
      });
    } finally {
      setRestoreSubmitting(false);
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
        <div className="px-4 sm:px-5 py-3.5 border-r border-stone-100 dark:border-stone-800">
          <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400">
            Active Tickets
          </div>
          <div className="mt-1 text-[22px] leading-tight font-semibold tracking-tight font-mono-num tabular-nums text-stone-900 dark:text-stone-100">
            {telemetry.activeTickets}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-400 dark:text-stone-500 font-mono-num">
            <span className="whitespace-nowrap">{incoming.length} queue</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{preparing.length} prep</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{ready.length} pass</span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:border-r border-stone-100 dark:border-stone-800">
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

        <div className="col-span-2 sm:col-span-1 px-4 sm:px-5 py-3.5 border-t sm:border-t-0 border-stone-100 dark:border-stone-800">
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
            placeholder="Search table, #ORD or dish..."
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
        <SkeletonCardGrid count={6} variant="ticket" columnsClass="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" />
      ) : (
        <section data-testid="kds-expo-grid" className="space-y-3">
          {activeSelectedIds.length > 0 && (
            <div
              data-testid="kds-batch-bar"
              className="px-3.5 py-2.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/85 dark:border-amber-900/50 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-100 leading-snug">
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
                  addonMeta={tableAddonMap.get(ticket.id) || null}
                  nonCookedItemIds={nonCookedItemIds}
                  selected={stage === 'incoming' && activeSelectedIds.includes(ticket.id)}
                  busy={batchAccepting || busyOrderIds.has(ticket.id)}
                  onToggleSelect={stage === 'incoming' ? toggleSelect : undefined}
                  onToggleItemReady={stage === 'preparing' ? requestToggleItemReady : undefined}
                  onMarkItemUnavailable={
                    stage === 'incoming' || stage === 'preparing'
                      ? openItemUnavailableModal
                      : undefined
                  }
                  onRestoreItem={openRestoreItemModal}
                  onAccept={
                    stage === 'incoming'
                      ? (id) => advanceOrder(id, 'preparing')
                      : undefined
                  }
                  onReturnToQueue={
                    stage === 'preparing'
                      ? (id) => advanceOrder(id, 'accepted', 'Returned to queue by kitchen')
                      : undefined
                  }
                  onReject={(t) => {
                    setRejectingTicket(t);
                    setRejectReason(QUICK_REJECT_REASONS[0]);
                  }}
                  onMarkReady={
                    stage === 'preparing'
                      ? (id) => {
                          const found = preparing.find((o) => o.id === id);
                          if (found) openReadyNoteModal(found, 'mark_ready');
                        }
                      : undefined
                  }
                  onKitchenNote={
                    stage === 'preparing' || stage === 'ready'
                      ? (t) => openReadyNoteModal(t, 'edit_note')
                      : undefined
                  }
                  onStepBackToPrep={
                    stage === 'ready'
                      ? (id) => {
                          const found = ready.find((o) => o.id === id);
                          if (found) setSteppingBackTicket(found);
                        }
                      : undefined
                  }
                  onRelease={
                    stage === 'ready'
                      ? (id) => advanceOrder(id, 'served')
                      : undefined
                  }
                  onResumeCooking={handleResumeCooking}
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

      {/* Move Ready Order Back to Preparing Confirmation Modal */}
      <ModalDialog
        open={Boolean(steppingBackTicket)}
        onClose={() => !stepBackSubmitting && setSteppingBackTicket(null)}
        title="Move Back to Preparing?"
        subtitle={
          steppingBackTicket
            ? `${
                steppingBackTicket.tableNumber
                  ? /^table\b/i.test(steppingBackTicket.tableNumber.trim())
                    ? steppingBackTicket.tableNumber.trim()
                    : `Table ${steppingBackTicket.tableNumber.trim()}`
                  : 'Order'
              } · #${steppingBackTicket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {steppingBackTicket && (
          <div data-testid="kds-back-confirm-modal" className="space-y-4">
            <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              This order is already marked <span className="font-semibold text-emerald-700 dark:text-emerald-400">Ready</span>. Are you sure you want to move it back to <span className="font-semibold text-stone-900 dark:text-stone-100">Preparing</span>?
            </p>
            <div className="px-3 py-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
              The order timer will keep running and will not reset.
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={stepBackSubmitting}
                onClick={() => setSteppingBackTicket(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={stepBackSubmitting}
                data-testid="kds-confirm-back-btn"
                onClick={() => void handleConfirmStepBack()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {stepBackSubmitting ? 'Moving Back...' : 'Yes, Move Back'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Order Ready / Chef Handoff Note Modal */}
      <ModalDialog
        open={Boolean(noteModalTicket)}
        onClose={() => !noteSubmitting && setNoteModalTicket(null)}
        title={
          noteModalMode === 'mark_ready'
            ? (() => {
                const active = (noteModalTicket?.items || []).filter(
                  (i) => i.kitchenStatus !== 'cancelled'
                );
                const done = active.filter(
                  (i) =>
                    i.kitchenStatus === 'ready' ||
                    i.kitchenStatus === 'picked_up' ||
                    i.kitchenStatus === 'served'
                );
                const rem = active.length - done.length;
                return done.length > 0 && rem > 0
                  ? 'Finish Remaining Dishes'
                  : 'Mark All Dishes Ready';
              })()
            : 'Chef Note'
        }
        subtitle={
          noteModalTicket
            ? `${
                noteModalTicket.tableNumber
                  ? /^table\b/i.test(noteModalTicket.tableNumber.trim())
                    ? noteModalTicket.tableNumber.trim()
                    : `Table ${noteModalTicket.tableNumber.trim()}`
                  : 'Order'
              } · #${noteModalTicket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {noteModalTicket && (() => {
          const activeItems = (noteModalTicket.items || []).filter(
            (i) => i.kitchenStatus !== 'cancelled'
          );
          const alreadyDoneItems = activeItems.filter(
            (i) =>
              i.kitchenStatus === 'ready' ||
              i.kitchenStatus === 'picked_up' ||
              i.kitchenStatus === 'served'
          );
          const remainingItems = activeItems.filter(
            (i) =>
              i.kitchenStatus !== 'ready' &&
              i.kitchenStatus !== 'picked_up' &&
              i.kitchenStatus !== 'served'
          );
          const isPartialFinish = alreadyDoneItems.length > 0 && remainingItems.length > 0;
          const activeQty = activeItems.reduce(
            (sum, i) => sum + Math.max(1, Number(i.quantity) || 1),
            0
          );
          const remainingQty = remainingItems.reduce(
            (sum, i) => sum + Math.max(1, Number(i.quantity) || 1),
            0
          );

          return (
            <form onSubmit={handleSubmitChefNoteModal} className="space-y-4">
              {noteModalMode === 'mark_ready' && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        {isPartialFinish
                          ? `${remainingQty} remaining ${remainingQty === 1 ? 'dish' : 'dishes'} will be sent to waiter`
                          : `${activeQty} ${activeQty === 1 ? 'dish' : 'dishes'} ready for pickup`}
                      </div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        {isPartialFinish
                          ? `${alreadyDoneItems.length} already at pass / served · Waiter notified for remaining`
                          : 'Waiter will be notified immediately'}
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-lg bg-emerald-600/15 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                      <BellRing className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    </div>
                  </div>
                  {isPartialFinish && (
                    <div className="pt-1.5 border-t border-emerald-200/70 dark:border-emerald-800/60 space-y-1 text-[11px]">
                      <div className="text-stone-700 dark:text-stone-200">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                          Ready now:
                        </span>{' '}
                        {remainingItems.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}
                      </div>
                      <div className="text-stone-500 dark:text-stone-400">
                        <span className="font-semibold">Already sent:</span>{' '}
                        {alreadyDoneItems.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="kds-chef-note-input"
                    className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    <span>Chef Note</span>
                    {noteModalMode === 'mark_ready' && (
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-[10px] font-medium text-stone-500 dark:text-stone-400">
                        Optional
                      </span>
                    )}
                  </label>
                  <span className="text-[11px] font-mono-num tabular-nums text-stone-400 dark:text-stone-500">
                    {chefNoteText.length}/300
                  </span>
                </div>

                <textarea
                  id="kds-chef-note-input"
                  data-testid="kds-chef-note-input"
                  rows={3}
                  maxLength={300}
                  value={chefNoteText}
                  onChange={(e) => setChefNoteText(e.target.value)}
                  placeholder="e.g. Tomatoes finished so added less..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-200/90 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/70 focus:bg-white dark:focus:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 transition-colors resize-none"
                />

                <p className="flex items-start gap-1.5 pt-0.5 text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                  <MessageSquareText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-400" />
                  <span>
                    {noteModalMode === 'mark_ready'
                      ? 'Leave blank to skip, or add a note for Waiter & Manager.'
                      : 'Shared on the Ready ticket and pickup notification.'}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  disabled={noteSubmitting}
                  onClick={() => setNoteModalTicket(null)}
                  className="h-11 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={noteSubmitting}
                  data-testid="kds-chef-note-submit-btn"
                  className="flex-1 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm shadow-emerald-600/25 ring-2 ring-emerald-600/15 transition-all cursor-pointer"
                >
                  {noteModalMode === 'mark_ready' ? (
                    <>
                      <BellRing className="w-4 h-4" />
                      {noteSubmitting
                        ? 'Marking Ready...'
                        : isPartialFinish
                        ? `Mark ${remainingItems.length} Remaining Ready`
                        : 'Mark All Ready'}
                    </>
                  ) : (
                    <>
                      <MessageSquareText className="w-4 h-4" />
                      {noteSubmitting ? 'Saving Note...' : 'Save Note'}
                    </>
                  )}
                </button>
              </div>
            </form>
          );
        })()}
      </ModalDialog>

      {/* Single-Item Out of Stock / Unavailable ("86") Modal */}
      <ModalDialog
        open={Boolean(unavailTarget)}
        onClose={() => !unavailSubmitting && setUnavailTarget(null)}
        title="Mark Dish Unavailable"
        subtitle={
          unavailTarget
            ? `${
                unavailTarget.ticket.tableNumber
                  ? /^table\b/i.test(unavailTarget.ticket.tableNumber.trim())
                    ? unavailTarget.ticket.tableNumber.trim()
                    : `Table ${unavailTarget.ticket.tableNumber.trim()}`
                  : 'Order'
              } · #${unavailTarget.ticket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {unavailTarget && (() => {
          const { ticket, item } = unavailTarget;
          const remainingCount = (ticket.items || []).filter(
            (i) => i.id !== item.id && i.kitchenStatus !== 'cancelled'
          ).length;
          const itemLineTotal = Math.max(0, Number(item.lineTotalInr) || 0);
          const isLastItem = remainingCount === 0;
          const approxNewSubtotal = Math.max(0, Number(ticket.subtotalInr) - itemLineTotal);
          const approxRatio =
            Number(ticket.subtotalInr) > 0
              ? approxNewSubtotal / Number(ticket.subtotalInr)
              : 0;
          const approxNewTotal = isLastItem
            ? 0
            : Math.max(0, Math.round(Number(ticket.totalInr) * approxRatio * 100) / 100);
          const paidSoFar = Math.max(0, Number(ticket.paidInr) || 0);
          const approxRefundDue = Math.max(0, Math.round((paidSoFar - approxNewTotal) * 100) / 100);

          const quickReasons = ['Out of stock', 'Ingredient finished', 'Equipment issue'];

          return (
            <form onSubmit={handleConfirmItemUnavailable} className="space-y-4">
              <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 break-words">
                    <span className="text-amber-700 dark:text-amber-400 font-mono-num mr-1.5">
                      {item.quantity}×
                    </span>
                    {item.itemName}
                  </div>
                  {item.variantName && (
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      {item.variantName}
                    </div>
                  )}
                </div>
                <span className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 shrink-0">
                  ₹{itemLineTotal.toFixed(0)}
                </span>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Reason
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {quickReasons.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setUnavailReason(r)}
                      className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer ${
                        unavailReason === r
                          ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  maxLength={200}
                  value={unavailReason}
                  onChange={(e) => setUnavailReason(e.target.value)}
                  placeholder="Enter short reason..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 text-[11.5px] text-stone-600 dark:text-stone-300 leading-snug">
                This removes the dish from <strong className="font-semibold text-stone-800 dark:text-stone-100">this order only</strong>. Menu availability will <strong className="font-semibold text-stone-800 dark:text-stone-100">not change</strong> unless updated in Menu Catalog.
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 space-y-1 text-xs text-amber-900 dark:text-amber-200">
                <div className="font-semibold">
                  {isLastItem
                    ? 'Last dish on ticket — the entire order will be cancelled.'
                    : `${remainingCount} other ${remainingCount === 1 ? 'dish' : 'dishes'} will stay active & keep cooking.`}
                </div>
                <div className="text-[11.5px] font-mono-num">
                  Bill updates automatically (est. ₹{Number(ticket.totalInr).toFixed(0)} → ₹{approxNewTotal.toFixed(0)})
                </div>
                {approxRefundDue > 0.5 && (
                  <div className="text-[11.5px] font-bold text-red-700 dark:text-red-400">
                    Already paid ₹{paidSoFar.toFixed(0)} — ~₹{approxRefundDue.toFixed(0)} refund due for Manager/Cashier.
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  disabled={unavailSubmitting}
                  onClick={() => setUnavailTarget(null)}
                  className="h-10 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer shrink-0"
                >
                  Keep Dish
                </button>
                <button
                  type="submit"
                  disabled={unavailSubmitting}
                  data-testid="kds-confirm-unavail-btn"
                  className="flex-1 h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  {unavailSubmitting
                    ? 'Removing...'
                    : isLastItem
                    ? 'Remove & Cancel Order'
                    : 'Remove Dish'}
                </button>
              </div>
            </form>
          );
        })()}
      </ModalDialog>

      {/* Restore Cancelled Dish Modal */}
      <ModalDialog
        open={Boolean(restoreTarget)}
        onClose={() => !restoreSubmitting && setRestoreTarget(null)}
        title="Restore Dish to Order"
        subtitle={
          restoreTarget
            ? `${
                restoreTarget.ticket.tableNumber
                  ? /^table\b/i.test(restoreTarget.ticket.tableNumber.trim())
                    ? restoreTarget.ticket.tableNumber.trim()
                    : `Table ${restoreTarget.ticket.tableNumber.trim()}`
                  : 'Order'
              } · #${restoreTarget.ticket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {restoreTarget && (() => {
          const { ticket, item } = restoreTarget;
          const itemLineTotal = Math.max(0, Number(item.lineTotalInr) || 0);
          const isReadyTicket = ticket.status === 'ready';

          return (
            <form onSubmit={handleConfirmRestoreItem} className="space-y-4">
              <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 break-words">
                    <span className="text-emerald-700 dark:text-emerald-400 font-mono-num mr-1.5">
                      {item.quantity}×
                    </span>
                    {item.itemName}
                  </div>
                  {item.variantName && (
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      {item.variantName}
                    </div>
                  )}
                </div>
                <span className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 shrink-0">
                  +₹{itemLineTotal.toFixed(0)}
                </span>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 text-[11.5px] text-stone-600 dark:text-stone-300 leading-snug">
                This restores the dish to <strong className="font-semibold text-stone-800 dark:text-stone-100">this order only</strong>. Menu stock status stays unchanged.
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 space-y-1 text-xs text-emerald-900 dark:text-emerald-200">
                <div className="font-semibold">
                  This dish will be added back to the active ticket and bill recalculated automatically.
                </div>
                {isReadyTicket && (
                  <div className="text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300">
                    Since this order is at the Ready pass, it will move back to Preparing for cooking.
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  disabled={restoreSubmitting}
                  onClick={() => setRestoreTarget(null)}
                  className="h-10 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={restoreSubmitting}
                  data-testid="kds-confirm-restore-btn"
                  className="flex-1 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  {restoreSubmitting ? 'Restoring...' : 'Restore Dish'}
                </button>
              </div>
            </form>
          );
        })()}
      </ModalDialog>

      {/* Confirm Single Dish Ready / Undo Popup (Prevents Accidental Checkbox Taps) */}
      <ModalDialog
        open={Boolean(dishConfirmTarget)}
        onClose={() => !dishConfirmSubmitting && setDishConfirmTarget(null)}
        title={
          dishConfirmTarget?.nextStatus === 'ready'
            ? 'Mark Dish Ready?'
            : 'Move Dish Back to Cooking?'
        }
        subtitle={
          dishConfirmTarget
            ? `${
                dishConfirmTarget.ticket.tableNumber
                  ? /^table\b/i.test(dishConfirmTarget.ticket.tableNumber.trim())
                    ? dishConfirmTarget.ticket.tableNumber.trim()
                    : `Table ${dishConfirmTarget.ticket.tableNumber.trim()}`
                  : 'Order'
              } · #${dishConfirmTarget.ticket.orderNumber}`
            : undefined
        }
        maxWidth="max-w-sm"
      >
        {dishConfirmTarget && (() => {
          const { ticket, item, nextStatus } = dishConfirmTarget;
          const isMarkingReady = nextStatus === 'ready';
          const activeItems = (ticket.items || []).filter((i) => i.kitchenStatus !== 'cancelled');
          const otherUnreadyCount = activeItems.filter(
            (i) =>
              i.id !== item.id &&
              i.kitchenStatus !== 'ready' &&
              i.kitchenStatus !== 'picked_up' &&
              i.kitchenStatus !== 'served'
          ).length;

          return (
            <div
              data-testid="kds-dish-confirm-modal"
              className="space-y-4"
            >
              <div className="px-3.5 py-3 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 space-y-1">
                <div className="text-[15px] font-semibold text-stone-900 dark:text-stone-100 leading-snug break-words">
                  <span
                    className={`font-mono-num mr-1.5 ${
                      isMarkingReady
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.quantity}×
                  </span>
                  {item.itemName}
                </div>
                {item.variantName && (
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Portion: {item.variantName}
                  </div>
                )}
                {item.specialInstructions && (
                  <div className="text-xs font-medium text-red-700 dark:text-red-300">
                    Mod: {item.specialInstructions}
                  </div>
                )}
              </div>

              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs leading-snug ${
                  isMarkingReady
                    ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-50/75 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                }`}
              >
                {isMarkingReady ? (
                  otherUnreadyCount > 0 ? (
                    <span>
                      Only this dish will be sent to the <strong className="font-semibold">Waiter pass</strong>. The remaining{' '}
                      <strong className="font-semibold">
                        {otherUnreadyCount} {otherUnreadyCount === 1 ? 'dish' : 'dishes'}
                      </strong>{' '}
                      will keep cooking.
                    </span>
                  ) : (
                    <span>
                      This is the last cooking dish — confirming will mark the <strong className="font-semibold">entire order Ready</strong> for Waiter pickup.
                    </span>
                  )
                ) : (
                  <span>
                    This dish will return to <strong className="font-semibold">Cooking</strong> and its Waiter pickup alert will be cleared until marked ready again.
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  disabled={dishConfirmSubmitting}
                  onClick={() => setDishConfirmTarget(null)}
                  data-testid="kds-dish-confirm-cancel-btn"
                  className="h-10 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer shrink-0"
                >
                  {isMarkingReady ? 'Cancel' : 'Keep Ready'}
                </button>
                <button
                  type="button"
                  disabled={dishConfirmSubmitting}
                  onClick={() => void handleConfirmDishToggle()}
                  data-testid="kds-dish-confirm-submit-btn"
                  className={`flex-1 h-10 px-4 rounded-xl disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    isMarkingReady
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-xs'
                      : 'bg-amber-700 hover:bg-amber-800 shadow-xs'
                  }`}
                >
                  {isMarkingReady ? (
                    <>
                      <BellRing className="w-4 h-4" />
                      {dishConfirmSubmitting ? 'Sending...' : 'Yes, Mark Ready'}
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      {dishConfirmSubmitting ? 'Updating...' : 'Yes, Move Back'}
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })()}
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
