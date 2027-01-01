import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Eye,
  Trash2,
  Wallet,
  X,
  RefreshCw,
  AlertTriangle,
  Printer,
  Volume2,
  VolumeX,
  CheckCircle2,
  XCircle,
  Lock,
  Banknote,
  Ban,
  Smartphone,
  RotateCcw,
  SlidersHorizontal,
  Plus,
  UserCheck,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { formatInr } from '../lib/restaurant-engine';
import {
  formatDateRangeLabel,
  formatLocalDateIso,
  resolvePresetDateRange,
  type DashboardDateRange,
} from '../lib/date-range';
import {
  ACTIONABLE_ORDER_STATUS_OPTIONS,
  ORDER_STATUS_META,
  PAYMENT_STATUS_FILTER_OPTIONS,
  REFUND_METHOD_OPTIONS,
  canCollectOrderPayment,
  canDeleteOrders,
  canPrintOrderInvoice,
  canRefundRole,
  canRefundToWallet,
  computeOrdersSummaryMetrics,
  computeRefundBreakdown,
  filterAndSearchOrders,
  filterOrdersForDateView,
  findRelatedPayableOrders,
  formatOrderTypeDisplay,
  formatPaymentStatusLabel,
  getCancelledItemDetailsMap,
  getInvoicePayableQrAmount,
  getOrderPartialCancellationSummary,
  getOverdueUnpaidOrderInfo,
  formatElapsedDurationCompact,
  isCarriedOverActiveOrder,
  isOrderStatusLocked,
  resolveDefaultRefundMethod,
  resolveLocalDateRangeBounds,
  shouldShowInlineRefundButton,
  splitIncomingNewOrders,
  splitPendingVerificationOrders,
  type OrderStatusKey,
  type OrderStatusTab,
  type RefundMethod,
} from '../lib/orders-helpers';
import { isValidUpiId } from '../lib/upi-qr';
import {
  claimOrderAnnouncement,
  getOrdersAudioPreference,
  isOrderAudioUnlocked,
  markOrdersAlreadySeen,
  playNewOrderChime,
  primeOrderAudio,
  setOrdersAudioPreference,
  stopOrderVoiceAlert,
  subscribeOrderAudioUnlock,
} from '../lib/order-sound';
import { DashboardDateFilter } from '../components/dashboard/DashboardDateFilter';
import { CustomSelect, type CustomSelectOption } from '../components/ui/CustomSelect';
import { EmptyState, ModalDialog } from '../components/ui/Primitives';
import { SkeletonTable } from '../components/ui/Skeletons';
import { OrderDetailsModal } from '../components/orders/OrderDetailsModal';
import { CollectPaymentModal } from '../components/orders/CollectPaymentModal';
import { OrderPrintReceipt } from '../components/orders/OrderPrintReceipt';
import { KdsPrintTicket } from '../components/kds/KdsPrintTicket';
import { IncomingNewOrdersQueue } from '../components/orders/IncomingNewOrdersQueue';
import { PendingVerificationQueue } from '../components/orders/PendingVerificationQueue';
import { AutoAcceptModal } from '../components/orders/AutoAcceptModal';
import {
  formatAcceptDelayShort,
  normalizeAutoAcceptConfig,
  type AutoAcceptOrdersConfig,
  type AutoFilterConfig,
} from '../lib/auto-accept';
import { userHasPermission } from '../lib/team-roles';
import type { Branch, MenuItem, OrderRecord, Tenant } from '../types/restaurant';

interface OrdersViewProps {
  tenant?: Tenant;
  branches: Branch[];
  userRole: string;
  userPermissions?: string[] | null;
}

const STATUS_TABS: Array<{ key: OrderStatusTab; label: string }> = [
  { key: 'all', label: 'All Orders' },
  { key: 'new', label: 'New' },
  { key: 'verification', label: 'Pending Verification' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

function formatFullTimestamp(iso: string): string {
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

function getOrderPlacedByEmployee(ord: OrderRecord): string | null {
  const history = ord.statusHistory || [];
  const created =
    history.find((h) => !h.fromStatus || h.fromStatus === '') ||
    (history.length > 0 ? history[history.length - 1] : null);
  const name = (created?.changedByName || '').trim();
  if (!name) return null;
  const note = (created?.note || '').toLowerCase();
  if (
    note.includes('qr menu') ||
    /^(auto[- ]?accept|auto filter|online payment|system|guest|customer|walk-in)/i.test(name)
  ) {
    return null;
  }
  return name;
}

function getOrderPriorityBadge(priority?: string): {
  label: string;
  className: string;
  dot: string;
} {
  const p = (priority || 'normal').toLowerCase();
  if (p === 'vip') {
    return {
      label: 'VIP',
      className:
        'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300',
      dot: 'bg-rose-500',
    };
  }
  if (p === 'high') {
    return {
      label: 'High Priority',
      className:
        'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300',
      dot: 'bg-amber-500',
    };
  }
  return {
    label: 'Normal',
    className:
      'bg-stone-100 dark:bg-stone-800/90 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300',
    dot: 'bg-stone-400',
  };
}

function getLatestPayment(ord: OrderRecord) {
  if (!Array.isArray(ord.payments) || ord.payments.length === 0) return null;
  const completed = ord.payments.filter((p) => p.status === 'completed');
  if (completed.length > 0) return completed[completed.length - 1];
  return ord.payments[ord.payments.length - 1];
}

function formatTableLabel(tableNumber: string): string {
  const cleaned = tableNumber.trim();
  return /^table\b/i.test(cleaned) ? cleaned : `Table ${cleaned}`;
}

function getGuestInitials(name: string | undefined | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'WG';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getRowAccentBorder(status: OrderStatusKey): string {
  switch (status) {
    case 'completed':
      return 'border-l-[3px] border-l-emerald-500';
    case 'cancelled':
      return 'border-l-[3px] border-l-red-300 dark:border-l-red-900/80';
    case 'ready':
      return 'border-l-[3px] border-l-emerald-400';
    case 'served':
      return 'border-l-[3px] border-l-sky-500';
    case 'preparing':
      return 'border-l-[3px] border-l-orange-500';
    default:
      return 'border-l-[3px] border-l-amber-500';
  }
}

export function OrdersView({ tenant, userRole, userPermissions }: OrdersViewProps) {
  const navigate = useNavigate();
  const { tab: routeTab } = useParams<{ tab?: string }>();
  const qc = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();

  const [todayKey, setTodayKey] = useState<string>(() => formatLocalDateIso(new Date()));
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    resolvePresetDateRange('today')
  );

  // Automatic 12:00 AM midnight rollover: reset Today view cleanly for the new day
  // while keeping all open (non-completed, non-cancelled) orders visible.
  useEffect(() => {
    let timerId: number | null = null;
    const syncDay = () => {
      const nextKey = formatLocalDateIso(new Date());
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        200
      );
      const delayMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      timerId = window.setTimeout(() => {
        syncDay();
        scheduleNextMidnight();
      }, delayMs);
    };
    scheduleNextMidnight();
    window.addEventListener('focus', syncDay);
    document.addEventListener('visibilitychange', syncDay);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('focus', syncDay);
      document.removeEventListener('visibilitychange', syncDay);
    };
  }, []);

  useEffect(() => {
    setDateRange((prev) => {
      if (prev.preset !== 'today') return prev;
      if (prev.startDate === todayKey && prev.endDate === todayKey) return prev;
      return resolvePresetDateRange('today');
    });
  }, [todayKey]);
  const statusTab: OrderStatusTab = STATUS_TABS.some((t) => t.key === routeTab)
    ? (routeTab as OrderStatusTab)
    : 'all';

  function setStatusTab(next: OrderStatusTab) {
    if (next === statusTab) return;
    navigate(next === 'all' ? '/orders' : `/orders/${next}`);
  }
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showOnlyOverdueUnpaid, setShowOnlyOverdueUnpaid] = useState(false);
  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now());
  const [audioEnabled, setAudioEnabled] = useState<boolean>(() => getOrdersAudioPreference());
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isOrderAudioUnlocked());
  const [testingAudio, setTestingAudio] = useState(false);

  // Active modals & print target
  const [detailsOrder, setDetailsOrder] = useState<OrderRecord | null>(null);
  const [payingOrder, setPayingOrder] = useState<OrderRecord | null>(null);
  const [payingSingleOrderOnly, setPayingSingleOrderOnly] = useState(false);
  const [rejectingOrder, setRejectingOrder] = useState<OrderRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [refundingOrder, setRefundingOrder] = useState<OrderRecord | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<OrderRecord | null>(null);
  const [printingOrder, setPrintingOrder] = useState<OrderRecord | null>(null);
  const [printingKitchenTicket, setPrintingKitchenTicket] = useState<OrderRecord | null>(null);
  const [busyIncomingOrderId, setBusyIncomingOrderId] = useState<number | null>(null);
  const [autoAcceptModalOpen, setAutoAcceptModalOpen] = useState(false);

  // Refund modal form state
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('cash');
  const [refundAmountDraft, setRefundAmountDraft] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundReferenceNo, setRefundReferenceNo] = useState('');

  // Track seen order IDs so live incoming orders chime automatically
  const seenOrderIdsRef = useRef<Set<number> | null>(null);

  const canPlaceOrders = userHasPermission(userRole, userPermissions, 'orders:place');
  const canAcceptOrders = userHasPermission(userRole, userPermissions, 'orders:accept');
  const canCancelOrders = userHasPermission(userRole, userPermissions, 'orders:cancel');
  const canCollectPayment = userHasPermission(userRole, userPermissions, 'payments:collect');
  const canDelete = canDeleteOrders(userRole, userPermissions);
  const canRefund = canRefundRole(userRole, userPermissions);
  const canConfigureAutoAccept = canAcceptOrders;
  const autoAcceptConfig = useMemo(
    () => normalizeAutoAcceptConfig(tenant?.socialLinksJson?.autoAcceptOrders),
    [tenant?.socialLinksJson?.autoAcceptOrders]
  );

  // Build server query string matching dateRange + branch.
  // For "Today", also pull open (not completed / not cancelled) carry-over orders from before midnight.
  const ordersQueryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set('limit', '300');
    if (activeBranchId) params.set('branchId', String(activeBranchId));
    if (dateRange.preset !== 'all_time') {
      if (dateRange.startDate) params.set('startDate', dateRange.startDate);
      if (dateRange.endDate) params.set('endDate', dateRange.endDate);
      if (dateRange.preset === 'today') {
        params.set('includeActiveBeforeStart', '1');
      }
    }
    return params.toString();
  }, [activeBranchId, dateRange]);

  const dateBounds = useMemo(
    () =>
      dateRange.preset === 'all_time'
        ? { start: null, end: null }
        : resolveLocalDateRangeBounds(dateRange.startDate, dateRange.endDate),
    [dateRange]
  );

  const {
    data: ordersData,
    isLoading,
    refetch,
  } = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, ordersQueryString],
    queryFn: async () => {
      const res = await apiFetch<OrderRecord[]>(`/api/orders?${ordersQueryString}`);
      return Array.isArray(res) ? res : [];
    },
    refetchInterval: () => (useAppStore.getState().socketConnected ? false : 20_000),
  });

  const allOrders = useMemo(
    () =>
      filterOrdersForDateView(ordersData, {
        start: dateBounds.start,
        end: dateBounds.end,
        includeCarryOverActive: dateRange.preset === 'today',
      }),
    [ordersData, dateBounds, dateRange.preset]
  );

  // Refresh clock once per minute so overdue unpaid alerts stay accurate live
  useEffect(() => {
    const id = window.setInterval(() => setClockNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Reuse cached menu prep times (shared query key with KDS) for accurate 2x time overdue alerts
  const { data: menuCatalogData } = useQuery<{ items: MenuItem[] }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
    staleTime: 60_000,
    enabled: Boolean(activeTenantId),
  });

  const { menuPrepTimeMap, nonCookedItemIds } = useMemo(() => {
    const map = new Map<number, number>();
    const nonCooked = new Set<number>();
    for (const item of menuCatalogData?.items || []) {
      if (!item.id) continue;
      if (item.requiresCooking === false) {
        nonCooked.add(item.id);
      } else if (item.prepTimeMins > 0) {
        map.set(item.id, item.prepTimeMins);
      }
    }
    return { menuPrepTimeMap: map, nonCookedItemIds: nonCooked };
  }, [menuCatalogData]);

  const overdueUnpaidSummary = useMemo(() => {
    const ids = new Set<number>();
    let oldestElapsedMins = 0;
    let totalDueInr = 0;
    let maxThresholdMins = 60;
    let baseMinsForDisplay = 30;
    for (const ord of allOrders) {
      const info = getOverdueUnpaidOrderInfo(ord, {
        nowMs: clockNowMs,
        menuPrepTimeMap,
        nonCookedItemIds,
      });
      if (info.isOverdueUnpaid) {
        ids.add(ord.id);
        totalDueInr += Math.max(0, Number(ord.balanceDueInr > 0 ? ord.balanceDueInr : ord.totalInr) || 0);
        if (info.elapsedMins > oldestElapsedMins) oldestElapsedMins = info.elapsedMins;
        if (info.thresholdMins > maxThresholdMins) {
          maxThresholdMins = info.thresholdMins;
          baseMinsForDisplay = info.baseMins;
        }
      }
    }
    return {
      count: ids.size,
      ids,
      oldestElapsedMins,
      totalDueInr: Math.round(totalDueInr * 100) / 100,
      thresholdMins: maxThresholdMins,
      baseMins: baseMinsForDisplay,
    };
  }, [allOrders, clockNowMs, menuPrepTimeMap, nonCookedItemIds]);

  useEffect(() => {
    if (showOnlyOverdueUnpaid && overdueUnpaidSummary.count === 0) {
      setShowOnlyOverdueUnpaid(false);
    }
  }, [showOnlyOverdueUnpaid, overdueUnpaidSummary.count]);

  const payingRelatedOrders = useMemo(
    () =>
      payingOrder && !payingSingleOrderOnly
        ? findRelatedPayableOrders(payingOrder, allOrders)
        : [],
    [payingOrder, payingSingleOrderOnly, allOrders]
  );

  const detailsRelatedOrders = useMemo(
    () => (detailsOrder ? findRelatedPayableOrders(detailsOrder, allOrders) : []),
    [detailsOrder, allOrders]
  );

  const detailsCombinedDueInr = useMemo(() => {
    if (!detailsOrder) return 0;
    return detailsRelatedOrders.reduce(
      (sum, r) => sum + Math.max(0, Number(r.balanceDueInr) || 0),
      Math.max(0, Number(detailsOrder.balanceDueInr) || 0)
    );
  }, [detailsOrder, detailsRelatedOrders]);

  // Track browser audio unlock state so mobile Chrome shows a 1-tap arming prompt only if locked
  useEffect(() => {
    return subscribeOrderAudioUnlock(setAudioUnlocked);
  }, []);

  // Clear temporary printingOrder once the browser print dialog finishes
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintingOrder(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  // Reset local seen-set whenever the user changes date range or branch filter
  useEffect(() => {
    seenOrderIdsRef.current = null;
  }, [ordersQueryString]);

  // Polling fallback: plays PhonePe Soundbox chime + real human voice if an order arrived while Socket.IO was reconnecting
  useEffect(() => {
    if (isLoading) return;
    if (seenOrderIdsRef.current === null) {
      const initialIds = allOrders.map((o) => o.id);
      seenOrderIdsRef.current = new Set(initialIds);
      markOrdersAlreadySeen(initialIds);
      return;
    }
    const unseenLocally = allOrders.filter((o) => !seenOrderIdsRef.current!.has(o.id));
    for (const o of allOrders) {
      seenOrderIdsRef.current.add(o.id);
    }
    if (unseenLocally.length === 0 || dateRange.preset !== 'today') return;

    const unclaimed = unseenLocally.filter(
      (o) => o.status !== 'held' && claimOrderAnnouncement(o.id)
    );
    if (unclaimed.length === 0) return;

    const latest = unclaimed[0];
    addToast({
      type: 'info',
      title: `New order received: #${latest.orderNumber}`,
      description: `${latest.customerName || 'Walk-in Guest'} · ${formatInr(latest.totalInr)}`,
    });

    if (audioEnabled) {
      void playNewOrderChime({
        orderId: latest.id,
        amountInr: latest.totalInr,
        tableNumber: latest.tableNumber,
        orderType: latest.orderType,
        customerName: latest.customerName,
        orderCount: unclaimed.length,
      });
    }
  }, [allOrders, isLoading, audioEnabled, dateRange.preset, addToast]);

  const summary = useMemo(() => computeOrdersSummaryMetrics(allOrders), [allOrders]);

  const visibleOrders = useMemo(() => {
    const filtered = filterAndSearchOrders(allOrders, {
      statusTab,
      orderType: 'all',
      paymentStatus: paymentFilter,
      searchQuery,
    });
    if (!showOnlyOverdueUnpaid) return filtered;
    return filtered.filter((ord) => overdueUnpaidSummary.ids.has(ord.id));
  }, [allOrders, statusTab, paymentFilter, searchQuery, showOnlyOverdueUnpaid, overdueUnpaidSummary.ids]);

  const { incomingNew: incomingNewOrders } = useMemo(
    () => splitIncomingNewOrders(allOrders),
    [allOrders]
  );

  const { pendingVerification: pendingVerificationOrders } = useMemo(
    () => splitPendingVerificationOrders(allOrders),
    [allOrders]
  );

  const regularVisibleOrders = useMemo(
    () =>
      splitPendingVerificationOrders(splitIncomingNewOrders(visibleOrders).restOrders).restOrders,
    [visibleOrders]
  );

  const hasSecondaryFilters =
    paymentFilter !== 'all' || searchQuery.trim().length > 0 || showOnlyOverdueUnpaid;

  const statusOptions: CustomSelectOption[] = useMemo(
    () =>
      ACTIONABLE_ORDER_STATUS_OPTIONS.filter((o) =>
        o.value === 'cancelled' ? canCancelOrders : canAcceptOrders
      ).map((o) => ({ value: o.value, label: o.label })),
    [canAcceptOrders, canCancelOrders]
  );

  const invalidateAllOrderViews = () => {
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['kds-orders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['tables'] });
  };

  // 1. Quick inline status change (also handles Accept & Reject of incoming orders)
  const statusMutation = useMutation({
    mutationFn: ({
      orderId,
      status,
      note,
    }: {
      orderId: number;
      status: OrderStatusKey;
      note?: string;
    }) => {
      setBusyIncomingOrderId(orderId);
      const bodyPayload: Record<string, unknown> = { status };
      if (note) bodyPayload.note = note;
      return apiFetch<OrderRecord>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(bodyPayload),
      });
    },
    onSuccess: (updated, vars) => {
      invalidateAllOrderViews();
      if (detailsOrder?.id === updated.id) setDetailsOrder(updated);
      if (rejectingOrder?.id === updated.id) {
        setRejectingOrder(null);
        setRejectReason('');
      }
      const movedToHistory =
        dateRange.preset === 'today' &&
        (vars.status === 'completed' || vars.status === 'cancelled') &&
        Boolean(dateBounds.start && new Date(updated.createdAt) < dateBounds.start);
      addToast({
        type: vars.status === 'cancelled' ? 'info' : 'success',
        title:
          vars.status === 'accepted'
            ? `#${updated.orderNumber} accepted`
            : vars.status === 'cancelled' && vars.note
            ? `#${updated.orderNumber} rejected`
            : `#${updated.orderNumber} updated`,
        description: movedToHistory
          ? `Status changed to ${ORDER_STATUS_META[updated.status]?.label || updated.status}. Saved in past history — view anytime via Yesterday or Date Filter.`
          : vars.status === 'accepted'
          ? 'Sent to kitchen queue for preparation.'
          : `Status changed to ${ORDER_STATUS_META[updated.status]?.label || updated.status}.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Status update failed', description: err.message });
    },
    onSettled: () => {
      setBusyIncomingOrderId(null);
    },
  });

  // 1b. Accept all pending incoming orders at once
  const acceptAllMutation = useMutation({
    mutationFn: async (ordersToAccept: OrderRecord[]) => {
      await Promise.all(
        ordersToAccept.map((o) =>
          apiFetch<OrderRecord>(`/api/orders/${o.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'accepted' }),
          })
        )
      );
      return ordersToAccept.length;
    },
    onSuccess: (count) => {
      invalidateAllOrderViews();
      addToast({
        type: 'success',
        title: `Accepted ${count} incoming orders`,
        description: 'All pending orders have been sent to the kitchen.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Accept all failed', description: err.message });
    },
  });

  // 1c. Save Auto-Accept Orders & Accept Delay settings
  const autoAcceptMutation = useMutation({
    mutationFn: (payload: {
      enabled: boolean;
      delaySeconds: number;
      autoSendPaidToKitchen?: boolean;
      autoFilter?: AutoFilterConfig;
    }) =>
      apiFetch<{ autoAcceptOrders: AutoAcceptOrdersConfig }>('/api/orders/auto-accept', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      const saved = normalizeAutoAcceptConfig(res.autoAcceptOrders);
      qc.setQueriesData({ queryKey: ['bootstrap'] }, (prev: unknown) => {
        if (!prev || typeof prev !== 'object') return prev;
        const data = prev as { tenant?: Tenant };
        if (!data.tenant) return prev;
        return {
          ...data,
          tenant: {
            ...data.tenant,
            socialLinksJson: {
              ...(data.tenant.socialLinksJson || {}),
              autoAcceptOrders: saved,
            },
          },
        };
      });
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      setAutoAcceptModalOpen(false);
      addToast({
        type: 'success',
        title: 'Order Rules saved',
        description: `Paid → Kitchen ${saved.autoSendPaidToKitchen !== false ? 'ON' : 'OFF'} · Auto Accept ${saved.enabled ? formatAcceptDelayShort(saved.delaySeconds) : 'OFF'} · Auto Filter ${saved.autoFilter?.enabled ? 'ON' : 'OFF'}.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not save Auto Accept', description: err.message });
    },
  });

  // 2. Record payment (Cash or UPI, supports reduced full settlement with discount)
  const paymentMutation = useMutation({
    mutationFn: ({
      orderId,
      method,
      amountInr,
      referenceNo,
      completeOrder,
      settleWithDiscount,
    }: {
      orderId: number;
      method: 'cash' | 'upi';
      amountInr: number;
      referenceNo?: string;
      completeOrder: boolean;
      settleWithDiscount?: boolean;
    }) =>
      apiFetch<OrderRecord>(`/api/orders/${orderId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          method,
          amountInr,
          referenceNo,
          completeOrder,
          settleWithDiscount,
        }),
      }),
    onSuccess: (updated, vars) => {
      invalidateAllOrderViews();
      setPayingOrder(null);
      setPayingSingleOrderOnly(false);
      if (detailsOrder?.id === updated.id) setDetailsOrder(updated);
      addToast({
        type: 'success',
        title: `Payment recorded for #${updated.orderNumber}`,
        description: vars.settleWithDiscount
          ? `Collected ${formatInr(vars.amountInr)} with counter discount · Payment status is now ${formatPaymentStatusLabel(updated.paymentStatus)}.`
          : `Collected ${formatInr(vars.amountInr)} · Payment status is now ${formatPaymentStatusLabel(updated.paymentStatus)}.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Payment failed', description: err.message });
    },
  });

  // 2b. Record combined payment across multiple open bills (same table / customer)
  const combinedPaymentMutation = useMutation({
    mutationFn: ({
      orderIds,
      method,
      amountInr,
      referenceNo,
      settleWithDiscount,
    }: {
      orderIds: number[];
      method: 'cash' | 'upi';
      amountInr: number;
      referenceNo?: string;
      settleWithDiscount?: boolean;
    }) =>
      apiFetch<{
        orders: OrderRecord[];
        totalCollectedInr: number;
        totalDiscountInr: number;
        batchRef: string;
      }>('/api/orders/payments/combined', {
        method: 'POST',
        body: JSON.stringify({
          orderIds,
          method,
          amountInr,
          referenceNo,
          settleWithDiscount,
        }),
      }),
    onSuccess: (res, vars) => {
      invalidateAllOrderViews();
      setPayingOrder(null);
      setPayingSingleOrderOnly(false);
      if (detailsOrder) {
        const updatedDetails = res.orders.find((o) => o.id === detailsOrder.id);
        if (updatedDetails) setDetailsOrder(updatedDetails);
      }
      const orderNums = res.orders.map((o) => `#${o.orderNumber}`).join(', ');
      addToast({
        type: 'success',
        title: `Combined payment recorded · ${res.orders.length} bills`,
        description:
          res.totalDiscountInr > 0
            ? `Collected ${formatInr(res.totalCollectedInr)} via ${vars.method.toUpperCase()} (${formatInr(res.totalDiscountInr)} discount) for ${orderNums}.`
            : `Collected ${formatInr(res.totalCollectedInr)} via ${vars.method.toUpperCase()} for ${orderNums}.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Combined payment failed', description: err.message });
    },
  });

  // 3. Save Restaurant UPI ID for dynamic QR generation
  const saveUpiMutation = useMutation({
    mutationFn: (upiId: string) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ upiId }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({
        type: 'success',
        title: 'Restaurant UPI ID saved',
        description: 'Dynamic UPI QR codes are now active.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not save UPI ID', description: err.message });
    },
  });

  // 4. Refund order (supports Wallet, Cash, and UPI refund methods + custom refund amount)
  const refundMutation = useMutation({
    mutationFn: ({
      orderId,
      refundMethod: method,
      refundAmountInr,
      reason,
      referenceNo,
    }: {
      orderId: number;
      refundMethod: RefundMethod;
      refundAmountInr: number;
      reason: string;
      referenceNo?: string;
    }) =>
      apiFetch<
        OrderRecord & {
          refundMethod?: RefundMethod;
          refundAmountInr?: number;
          retainedInr?: number;
          creditedWalletInr?: number;
        }
      >(`/api/orders/${orderId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ refundMethod: method, refundAmountInr, reason, referenceNo }),
      }),
    onSuccess: (updated, vars) => {
      invalidateAllOrderViews();
      qc.invalidateQueries({ queryKey: ['customers'] });
      const refundedAmount =
        typeof updated.refundAmountInr === 'number'
          ? updated.refundAmountInr
          : vars.refundAmountInr;
      const retainedAmount = typeof updated.retainedInr === 'number' ? updated.retainedInr : 0;
      const retainedNote = retainedAmount > 0 ? ` (${formatInr(retainedAmount)} retained)` : '';
      setRefundingOrder(null);
      setRefundAmountDraft('');
      setRefundReason('');
      setRefundReferenceNo('');
      if (detailsOrder?.id === updated.id) setDetailsOrder(updated);
      addToast({
        type: 'info',
        title: `#${updated.orderNumber} refunded & closed`,
        description:
          vars.refundMethod === 'wallet'
            ? `${formatInr(refundedAmount)} credited to customer wallet${retainedNote}.`
            : vars.refundMethod === 'upi'
            ? `Refunded ${formatInr(refundedAmount)} via UPI${retainedNote}.`
            : `Refunded ${formatInr(refundedAmount)} via Cash${retainedNote}.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Refund failed', description: err.message });
    },
  });

  // 5. Permanently delete order
  const deleteMutation = useMutation({
    mutationFn: (orderId: number) =>
      apiFetch<{ deleted: boolean; id: number; orderNumber: string }>(`/api/orders/${orderId}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      invalidateAllOrderViews();
      if (detailsOrder?.id === res.id) setDetailsOrder(null);
      setDeletingOrder(null);
      addToast({
        type: 'success',
        title: `#${res.orderNumber} deleted`,
        description: 'Order permanently removed and dining table freed if applicable.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Delete failed', description: err.message });
    },
  });

  // 6. Restore a previously cancelled dish from Order Details
  const restoreItemMutation = useMutation({
    mutationFn: ({ orderId, itemId }: { orderId: number; itemId: number }) =>
      apiFetch<OrderRecord & { orderMovedToPrep?: boolean }>(
        `/api/orders/${orderId}/items/${itemId}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({ markMenuAvailable: false }),
        }
      ),
    onSuccess: (updated, vars) => {
      invalidateAllOrderViews();
      if (detailsOrder?.id === updated.id) setDetailsOrder(updated);
      const restoredDish = (updated.items || []).find((i) => i.id === vars.itemId);
      addToast({
        type: 'success',
        title: restoredDish
          ? `Restored ${restoredDish.quantity}× ${restoredDish.itemName}`
          : 'Dish restored',
        description: `Updated bill: ${formatInr(updated.totalInr)}.${
          updated.orderMovedToPrep ? ' Order moved back to Preparing.' : ''
        }`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Restore failed', description: err.message });
    },
  });

  function handlePrintOrder(ord: OrderRecord) {
    if (!canPrintOrderInvoice(ord.status)) return;
    if (
      ord.status === 'served' &&
      getInvoicePayableQrAmount(ord) > 0 &&
      tenant?.socialLinksJson?.manualBillingUseUpiQr !== false &&
      !isValidUpiId(tenant?.socialLinksJson?.upiId)
    ) {
      addToast({
        type: 'info',
        title: 'UPI ID not set — printing without QR',
        description:
          'Save your restaurant UPI ID in Settings → Billing & ordering so Served bills print with a payment QR code.',
      });
    }
    setPrintingKitchenTicket(null);
    setPrintingOrder(ord);
    setTimeout(() => {
      window.print();
    }, 60);
  }

  function deriveKdsStageFromStatus(
    status: OrderRecord['status']
  ): 'incoming' | 'preparing' | 'ready' {
    if (status === 'preparing') return 'preparing';
    if (
      status === 'ready' ||
      status === 'served' ||
      status === 'out_for_delivery' ||
      status === 'completed'
    ) {
      return 'ready';
    }
    return 'incoming';
  }

  function handlePrintKitchenSlip(ord: OrderRecord) {
    if (ord.status === 'cancelled') return;
    // Purely local/client-side copy of the KDS ticket — never notifies or alters Kitchen Display
    setPrintingOrder(null);
    setPrintingKitchenTicket(ord);
    setTimeout(() => {
      window.print();
    }, 60);
  }

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintingKitchenTicket(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  async function handleTestAudioAlert() {
    if (testingAudio) return;
    setTestingAudio(true);
    try {
      await primeOrderAudio();
      const result = await playNewOrderChime({
        amountInr: 450,
        tableNumber: '1',
        orderType: 'qr_table',
        customerName: 'Rahul Sharma',
      });
      addToast({
        type: result.played ? 'success' : 'info',
        title: result.played ? 'Soundbox voice alert played' : 'Audio blocked by browser',
        description: result.played
          ? result.voiceSource === 'gemini_tts'
            ? 'Real human Soundbox voice will announce customer name, table & amount.'
            : 'Incoming orders will announce customer name, table & amount in English.'
          : 'Tap anywhere on the screen to allow browser audio playback.',
      });
    } finally {
      setTestingAudio(false);
    }
  }

  function toggleAudioAlerts() {
    const next = !audioEnabled;
    setAudioEnabled(next);
    setOrdersAudioPreference(next);
    if (!next) {
      stopOrderVoiceAlert();
    } else {
      void primeOrderAudio();
    }
    addToast({
      type: 'info',
      title: next ? 'Soundbox voice alerts enabled' : 'Soundbox voice alerts muted',
    });
  }

  function openRefundModal(ord: OrderRecord) {
    setRefundingOrder(ord);
    setRefundMethod(resolveDefaultRefundMethod(ord));
    setRefundAmountDraft(String(ord.paidInr || 0));
    setRefundReason('');
    setRefundReferenceNo('');
  }

  function handleRefundSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!refundingOrder) return;
    const entered = refundAmountDraft.trim() === '' ? Number.NaN : Number(refundAmountDraft);
    const breakdown = computeRefundBreakdown({
      paidInr: refundingOrder.paidInr,
      enteredRefundInr: entered,
    });
    if (!breakdown.valid) return;
    refundMutation.mutate({
      orderId: refundingOrder.id,
      refundMethod,
      refundAmountInr: breakdown.refundAmountInr,
      reason: refundReason.trim() || 'Manager authorized refund',
      referenceNo: refundMethod === 'upi' ? refundReferenceNo.trim() || undefined : undefined,
    });
  }

  const periodLabel = formatDateRangeLabel(dateRange);

  return (
    <>
      <div className="space-y-4 sm:space-y-5 no-print">
        {/* Clean Operational Header */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-4 border-b border-stone-200/80 dark:border-stone-800">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
              Customer Orders
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Manage live orders with instant audio alerts, inline status &amp; payment collection,
              and receipt printing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(canPlaceOrders || canAcceptOrders) && (
              <button
                type="button"
                onClick={() => navigate('/new-order')}
                data-testid="orders-new-order-btn"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(120,53,15,0.28)]"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>New Order</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => refetch()}
              data-testid="orders-refresh-btn"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-stone-400" />
              <span>Refresh</span>
            </button>

            <div className="inline-flex items-center h-9 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <button
                type="button"
                onClick={toggleAudioAlerts}
                aria-label={audioEnabled ? 'Mute live order alerts' : 'Unmute live order alerts'}
                title={audioEnabled ? 'Live audio alerts ON' : 'Live audio alerts MUTED'}
                data-testid="orders-audio-toggle-btn"
                className="h-full px-2.5 text-amber-700 dark:text-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/40 border-r border-stone-200/80 dark:border-stone-700 transition-colors"
              >
                {audioEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 opacity-60" />
                )}
              </button>
              <button
                type="button"
                onClick={handleTestAudioAlert}
                disabled={testingAudio}
                data-testid="orders-test-audio-btn"
                className="h-full px-3 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap disabled:opacity-70"
              >
                {testingAudio
                  ? 'Playing Voice...'
                  : audioEnabled && !audioUnlocked
                  ? 'Activate Soundbox'
                  : 'Test Audio Alert'}
              </button>
            </div>

            {canConfigureAutoAccept && (
              <button
                type="button"
                onClick={() => setAutoAcceptModalOpen(true)}
                data-testid="orders-auto-accept-btn"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold transition-all whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" />
                <span>Order Rules</span>
                {autoAcceptConfig.enabled && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                    aria-label="Auto Accept active"
                  />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Minimal Unified KPI Strip */}
        <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="px-4 sm:px-5 py-3.5 min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 break-words leading-snug">
              Orders ({periodLabel})
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[22px] leading-tight font-semibold tracking-tight font-mono-num text-stone-900 dark:text-stone-100">
                {summary.totalOrders}
              </span>
              <span className="text-[11px] text-stone-400 dark:text-stone-500 leading-snug">
                {summary.completedCount} done · {summary.cancelledCount} cancelled
              </span>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3.5 min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 break-words leading-snug">
              Order Value
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[22px] leading-tight font-semibold tracking-tight font-mono-num text-stone-900 dark:text-stone-100 break-words">
                {formatInr(summary.grossRevenueInr)}
              </span>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3.5 min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 break-words leading-snug">
              Active In Progress
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`text-[22px] leading-tight font-semibold tracking-tight font-mono-num ${
                  summary.activeCount > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-900 dark:text-stone-100'
                }`}
              >
                {summary.activeCount}
              </span>
              <span className="text-[11px] text-stone-400 dark:text-stone-500 leading-snug">
                {summary.statusTabCounts.new} new · {summary.statusTabCounts.preparing} cooking
              </span>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3.5 min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 break-words leading-snug">
              Pending Collection
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span
                className={`text-[22px] leading-tight font-semibold tracking-tight font-mono-num break-words ${
                  summary.unpaidBalanceInr > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatInr(summary.unpaidBalanceInr)}
              </span>
            </div>
          </div>
        </div>

        {/* Pending Verification Queue (Auto Filter Flagged Orders — Blocked from Kitchen) */}
        {!isLoading &&
          pendingVerificationOrders.length > 0 &&
          (statusTab === 'verification' || statusTab === 'all') && (
            <PendingVerificationQueue
              orders={pendingVerificationOrders}
              busyOrderId={busyIncomingOrderId}
              canApprove={canAcceptOrders}
              canReject={canCancelOrders}
              onApprove={(ord) => statusMutation.mutate({ orderId: ord.id, status: 'accepted', note: 'Verified & sent to kitchen' })}
              onReject={(ord) => {
                setRejectingOrder(ord);
                setRejectReason('');
              }}
              onViewDetails={(ord) => setDetailsOrder(ord)}
            />
          )}

        {/* Dedicated Top Incoming New Orders Queue (Always Separate at Top with Accept / Reject) */}
        {!isLoading && incomingNewOrders.length > 0 && statusTab !== 'verification' && (
          <IncomingNewOrdersQueue
            orders={incomingNewOrders}
            busyOrderId={busyIncomingOrderId}
            acceptingAll={acceptAllMutation.isPending}
            autoAcceptConfig={autoAcceptConfig}
            canAccept={canAcceptOrders}
            canReject={canCancelOrders}
            onAccept={(ord) => statusMutation.mutate({ orderId: ord.id, status: 'accepted' })}
            onReject={(ord) => {
              setRejectingOrder(ord);
              setRejectReason('');
            }}
            onAcceptAll={(ordersToAccept) => acceptAllMutation.mutate(ordersToAccept)}
            onViewDetails={(ord) => setDetailsOrder(ord)}
            onOpenAutoAcceptSettings={canConfigureAutoAccept ? () => setAutoAcceptModalOpen(true) : undefined}
          />
        )}

        {/* Overdue Unpaid Orders Alert Banner (Shown when unpaid orders exceed 2x delivery/prep time, e.g., > 60 min for 30 min time) */}
        {!isLoading && overdueUnpaidSummary.count > 0 && (
          <div
            data-testid="overdue-unpaid-banner"
            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border border-red-200/90 dark:border-red-900/70 bg-red-50/75 dark:bg-red-950/30 text-xs text-red-900 dark:text-red-200"
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5 sm:mt-0" />
              <span className="leading-snug">
                <strong className="font-semibold">
                  {overdueUnpaidSummary.count} unpaid order{overdueUnpaidSummary.count === 1 ? '' : 's'}
                </strong>{' '}
                — time is over (more than{' '}
                <strong className="font-mono-num font-semibold">{overdueUnpaidSummary.thresholdMins} min</strong>, 2×{' '}
                {overdueUnpaidSummary.baseMins} min) and payment is pending
                <span className="text-red-800/80 dark:text-red-300/80 font-mono-num">
                  {' '}· {formatInr(overdueUnpaidSummary.totalDueInr)} due · oldest{' '}
                  {formatElapsedDurationCompact(overdueUnpaidSummary.oldestElapsedMins)}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (showOnlyOverdueUnpaid) {
                  setShowOnlyOverdueUnpaid(false);
                } else {
                  setStatusTab('all');
                  setPaymentFilter('all');
                  setShowOnlyOverdueUnpaid(true);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#181F26] border border-red-200/90 dark:border-red-800/70 font-semibold text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-950/60 transition-colors whitespace-nowrap shrink-0"
            >
              {showOnlyOverdueUnpaid ? 'Show All Orders' : 'View Overdue'}
            </button>
          </div>
        )}

        {/* Search + Date Range + Payment Filter Control Card + Underline Status Tabs */}
        <div className="space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search order ID, customer, phone, or dish..."
                  aria-label="Search orders"
                  data-testid="orders-search-input"
                  className="w-full h-9 pl-9 pr-8 rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs sm:text-[13px] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <CustomSelect
                size="sm"
                value={paymentFilter}
                onChange={setPaymentFilter}
                options={PAYMENT_STATUS_FILTER_OPTIONS}
                ariaLabel="Filter by payment status"
                testId="orders-payment-filter"
                className="w-full sm:w-[152px] shrink-0"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <DashboardDateFilter value={dateRange} onChange={setDateRange} />
              {hasSecondaryFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentFilter('all');
                    setSearchQuery('');
                  }}
                  className="h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Minimal Underline Status Tabs */}
          <div
            className="border-b border-stone-200/90 dark:border-stone-800 overflow-x-auto no-scrollbar -mx-1 px-1"
            role="tablist"
            aria-label="Filter orders by status"
          >
            <div className="flex items-center gap-1 min-w-max">
              {STATUS_TABS.map((tab) => {
                const active = statusTab === tab.key;
                const count = summary.statusTabCounts[tab.key] || 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`orders-tab-${tab.key}`}
                    onClick={() => setStatusTab(tab.key)}
                    className={`relative h-10 px-3 text-xs whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                      active
                        ? 'font-semibold text-stone-900 dark:text-stone-100'
                        : 'font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {count > 0 && (
                      <span
                        className={
                          tab.key === 'verification'
                            ? 'inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-red-600 text-white text-[10.5px] font-semibold font-mono-num'
                            : `text-[11px] font-mono-num ${
                                active
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : 'text-stone-400 dark:text-stone-500'
                              }`
                        }
                      >
                        {count}
                      </span>
                    )}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-amber-700 dark:bg-amber-500"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Orders Content (Non-New Orders Below; New Orders Live Separately at Top) */}
        {isLoading ? (
          <SkeletonTable rows={6} />
        ) : (statusTab === 'new' && incomingNewOrders.length > 0) ||
          (statusTab === 'verification' && pendingVerificationOrders.length > 0) ? null : regularVisibleOrders.length === 0 ? (
          (incomingNewOrders.length > 0 || pendingVerificationOrders.length > 0) &&
          statusTab === 'all' &&
          !hasSecondaryFilters ? null : (
            <section className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              <EmptyState
                title={
                  statusTab === 'verification'
                    ? 'No orders awaiting verification'
                    : statusTab === 'new'
                    ? 'No new orders awaiting approval'
                    : allOrders.length === 0
                    ? `No orders found for ${periodLabel}`
                    : 'No orders match your current filters'
                }
                description={
                  statusTab === 'verification'
                    ? 'Guest orders held by Rate Limit or Order Amount Threshold appear here instead of going to the Kitchen.'
                    : statusTab === 'new'
                    ? 'Any new incoming order will automatically appear at the top with Accept and Reject controls.'
                    : allOrders.length === 0
                    ? 'Orders placed from Table QR menus or your storefront appear here immediately with an audio chime. Switch the date filter to view past orders.'
                    : 'Try another status tab, date range, or clear your search query.'
                }
                action={
                  allOrders.length === 0 ? (
                    dateRange.preset !== 'all_time' ? (
                      <button
                        type="button"
                        onClick={() => setDateRange(resolvePresetDateRange('all_time'))}
                        className="px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                      >
                        View All Time
                      </button>
                    ) : undefined
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusTab('all');
                        setPaymentFilter('all');
                        setSearchQuery('');
                        setShowOnlyOverdueUnpaid(false);
                      }}
                      className="px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      Clear All Filters
                    </button>
                  )
                }
              />
            </section>
          )
        ) : (
          <>
            {/* Desktop 7-Column Live Operational Table */}
            <section className="hidden lg:block bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-100 dark:border-stone-800 text-[10.5px] font-medium uppercase tracking-[0.05em] text-stone-400 dark:text-stone-500 bg-stone-50/40 dark:bg-stone-900/25">
                      <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">Order ID</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Customer &amp; Type</th>
                      <th className="py-2.5 px-2">Ordered Items</th>
                      <th className="py-2.5 px-2 text-right">Total</th>
                      <th className="py-2.5 px-2">Payment</th>
                      <th className="py-2.5 px-2 w-[124px]">Status</th>
                      <th className="py-2.5 pl-1.5 pr-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
                    {regularVisibleOrders.map((ord) => {
                      const latestPay = getLatestPayment(ord);
                      const statusLocked = isOrderStatusLocked(ord.status);
                      const isCancelledOrder = ord.status === 'cancelled';
                      const canPay = canCollectPayment && canCollectOrderPayment(ord);
                      const showInlineRefund = shouldShowInlineRefundButton(ord, userRole, userPermissions);
                      const statusMeta = ORDER_STATUS_META[ord.status];
                      const cancelSummary = getOrderPartialCancellationSummary(ord);
                      const cancelDetailsMap = getCancelledItemDetailsMap(ord);
                      const isPartiallyCancelled =
                        !isCancelledOrder && cancelSummary.cancelledCount > 0;

                      return (
                        <tr
                          key={ord.id}
                          data-testid={`order-row-${ord.orderNumber}`}
                          className={`${getRowAccentBorder(ord.status)} transition-colors ${
                            isCancelledOrder
                              ? 'bg-stone-50/40 dark:bg-stone-900/20 hover:bg-stone-50/80 dark:hover:bg-stone-900/35'
                              : 'hover:bg-stone-50/60 dark:hover:bg-stone-900/35'
                          }`}
                        >
                          {/* 1. ORDER ID */}
                          <td className="py-3.5 pl-4 pr-2 align-top whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailsOrder(ord)}
                              className={`text-[12.5px] font-semibold font-mono-num transition-colors text-left hover:text-amber-700 dark:hover:text-amber-400 ${
                                isCancelledOrder
                                  ? 'text-stone-500 dark:text-stone-400'
                                  : 'text-stone-900 dark:text-stone-100'
                              }`}
                            >
                              #{ord.orderNumber}
                            </button>
                            <div className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500 mt-0.5">
                              {formatFullTimestamp(ord.createdAt)}
                            </div>
                            {dateRange.preset === 'today' &&
                              isCarriedOverActiveOrder(ord, dateBounds.start) && (
                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200/90 dark:border-amber-800/60 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                  From prev. day
                                </div>
                              )}
                            {ord.riskAssessment?.autoAccepted && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                                Auto-Accepted · Clean
                              </div>
                            )}
                            {(() => {
                              const placedBy = getOrderPlacedByEmployee(ord);
                              const prio = getOrderPriorityBadge(ord.priority);
                              if (!placedBy && ord.priority === 'normal') return null;
                              return (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                  {placedBy && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 text-[10px] font-semibold text-sky-800 dark:text-sky-300 max-w-[160px] truncate">
                                      <UserCheck className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">By {placedBy}</span>
                                    </span>
                                  )}
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${prio.className}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${prio.dot}`} aria-hidden="true" />
                                    {prio.label}
                                  </span>
                                </div>
                              );
                            })()}
                          </td>

                          {/* 2. CUSTOMER & TYPE */}
                          <td className="py-3.5 px-2 align-top max-w-[180px]">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                aria-hidden="true"
                                className={`hidden xl:flex w-7 h-7 rounded-full items-center justify-center text-[10.5px] font-semibold shrink-0 mt-0.5 ${
                                  isCancelledOrder
                                    ? 'bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500'
                                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                                }`}
                              >
                                {getGuestInitials(ord.customerName)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[13px] text-stone-900 dark:text-stone-100 break-words leading-snug">
                                  {ord.customerName || 'Walk-in Guest'}
                                </div>
                                {ord.customerPhone && (
                                  <div className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500 mt-0.5 break-all">
                                    {ord.customerPhone}
                                  </div>
                                )}
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-stone-100/90 dark:bg-stone-800/80 text-[10.5px] font-medium text-stone-600 dark:text-stone-300">
                                    {formatOrderTypeDisplay(ord.orderType)}
                                  </span>
                                  {ord.tableNumber && (
                                    <span className="text-[10.5px] font-medium text-stone-500 dark:text-stone-400 break-words">
                                      {formatTableLabel(ord.tableNumber)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 3. ORDERED ITEMS (Clear Partial Kitchen Cancellation Details) */}
                          <td className="py-3.5 px-2 align-top min-w-[200px] max-w-[290px]">
                            {isPartiallyCancelled && (
                              <div
                                data-testid={`desktop-partial-cancel-banner-${ord.orderNumber}`}
                                className="mb-1.5 px-2 py-1 rounded-md bg-red-50 dark:bg-red-950/35 border border-red-200/80 dark:border-red-900/50 text-[10.5px] font-semibold text-red-700 dark:text-red-300 flex items-center gap-1 leading-snug"
                              >
                                <Ban className="w-3 h-3 shrink-0" />
                                <span>
                                  Partial Cancel · {cancelSummary.cancelledCount}{' '}
                                  {cancelSummary.cancelledCount === 1 ? 'item' : 'items'} removed (
                                  -{formatInr(cancelSummary.removedAmountInr)})
                                </span>
                              </div>
                            )}
                            <div className="space-y-1.5">
                              {(ord.items || []).map((item) => {
                                const isItemOnlyCancelled =
                                  !isCancelledOrder && item.kitchenStatus === 'cancelled';
                                const isCancelledItem =
                                  isCancelledOrder || item.kitchenStatus === 'cancelled';
                                const cancelDetail = isCancelledItem
                                  ? cancelDetailsMap.get(item.id)
                                  : undefined;
                                const cancelTime = cancelDetail?.createdAt
                                  ? formatShortTime(cancelDetail.createdAt)
                                  : '';
                                return (
                                  <div
                                    key={item.id}
                                    data-testid={
                                      isItemOnlyCancelled
                                        ? `desktop-cancelled-item-${item.id}`
                                        : undefined
                                    }
                                    className={`leading-snug ${
                                      isItemOnlyCancelled
                                        ? 'rounded-md bg-red-50/65 dark:bg-red-950/25 border-l-2 border-red-400 dark:border-red-700 pl-2 pr-2 py-1.5'
                                        : isCancelledItem
                                        ? 'opacity-55'
                                        : ''
                                    }`}
                                  >
                                    <div className="flex items-baseline gap-1.5 text-[12.5px]">
                                      <span
                                        className={`font-semibold font-mono-num shrink-0 min-w-[20px] ${
                                          isCancelledItem
                                            ? 'text-red-500 dark:text-red-400 line-through'
                                            : 'text-stone-400 dark:text-stone-500'
                                        }`}
                                      >
                                        {item.quantity}×
                                      </span>
                                      <span
                                        className={`font-medium min-w-0 flex-1 ${
                                          isCancelledItem
                                            ? 'text-stone-500 dark:text-stone-400 line-through decoration-red-400/80'
                                            : 'text-stone-800 dark:text-stone-100'
                                        }`}
                                      >
                                        {item.itemName}
                                        {item.variantName && (
                                          <span className="font-normal text-xs text-stone-400 dark:text-stone-500">
                                            {' '}
                                            ({item.variantName})
                                          </span>
                                        )}
                                      </span>
                                      {isItemOnlyCancelled && (
                                        <span className="text-[10.5px] font-mono-num text-red-500 dark:text-red-400 line-through shrink-0">
                                          {formatInr(item.lineTotalInr)}
                                        </span>
                                      )}
                                    </div>
                                    {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                                      <div
                                        className={`pl-6 mt-0.5 text-[11px] text-stone-400 dark:text-stone-500 ${
                                          isCancelledItem ? 'line-through' : ''
                                        }`}
                                      >
                                        {item.addonsJson
                                          .map((a) => `+ ${a.name} (${formatInr(a.price)})`)
                                          .join(', ')}
                                      </div>
                                    )}
                                    {item.specialInstructions && (
                                      <div className="pl-6 mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                                        Note: {item.specialInstructions}
                                      </div>
                                    )}
                                    {isItemOnlyCancelled && cancelDetail && (
                                      <div className="pl-6 mt-1 space-y-0.5 text-[10.5px] text-red-800 dark:text-red-300">
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800/70 text-[9.5px] font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
                                            Cancelled by Kitchen
                                          </span>
                                          {cancelDetail.markedMenuOutOfStock && (
                                            <span className="text-[9.5px] font-semibold text-red-600 dark:text-red-400">
                                              · Menu Out of Stock
                                            </span>
                                          )}
                                        </div>
                                        <div>
                                          <span className="font-semibold">Reason:</span>{' '}
                                          <span>{cancelDetail.reason}</span>
                                        </div>
                                        <div className="text-[10px] text-red-700/75 dark:text-red-400/75">
                                          by {cancelDetail.changedByName}
                                          {cancelTime ? ` · ${cancelTime}` : ''} · Not billed
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {(!ord.items || ord.items.length === 0) && (
                                <span className="text-xs text-stone-400">No items</span>
                              )}
                            </div>
                          </td>

                          {/* 4. TOTAL */}
                          <td className="py-3.5 px-2 align-top text-right whitespace-nowrap">
                            <div
                              className={`text-[13px] font-semibold font-mono-num tabular-nums ${
                                isCancelledOrder
                                  ? 'text-stone-400 dark:text-stone-500'
                                  : 'text-stone-900 dark:text-stone-100'
                              }`}
                            >
                              {formatInr(ord.totalInr)}
                            </div>
                            {ord.discountInr > 0 && (
                              <div className="text-[10.5px] font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
                                -{formatInr(ord.discountInr)} disc
                              </div>
                            )}
                            {isPartiallyCancelled && cancelSummary.refundDueInr > 0 && (
                              <div className="text-[10.5px] font-mono-num font-bold text-red-600 dark:text-red-400 mt-0.5">
                                Refund {formatInr(cancelSummary.refundDueInr)}
                              </div>
                            )}
                          </td>

                          {/* 5. PAYMENT (Clean Dot Status + Subtle Metadata) */}
                          <td className="py-3.5 px-2 align-top whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium capitalize ${
                                  ord.paymentStatus === 'paid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : ord.paymentStatus === 'refunded'
                                    ? 'text-stone-500 dark:text-stone-400'
                                    : ord.paymentStatus === 'partial'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    ord.paymentStatus === 'paid'
                                      ? 'bg-emerald-500'
                                      : ord.paymentStatus === 'refunded'
                                      ? 'bg-stone-400'
                                      : ord.paymentStatus === 'partial'
                                      ? 'bg-amber-500'
                                      : 'bg-red-500'
                                  }`}
                                />
                                {formatPaymentStatusLabel(ord.paymentStatus)}
                              </span>
                              <span className="text-[10.5px] font-medium uppercase tracking-wide text-stone-400 dark:text-stone-500">
                                {latestPay ? latestPay.method : 'Pay Later'}
                              </span>
                            </div>

                            {latestPay?.referenceNo && latestPay.method !== 'cash' && (
                              <div className="mt-0.5 text-[10.5px] font-mono-num text-stone-400 dark:text-stone-500 break-all max-w-[165px]">
                                UTR: {latestPay.referenceNo}
                              </div>
                            )}

                            {canPay &&
                              (() => {
                                const rel = findRelatedPayableOrders(ord, allOrders);
                                const combinedTotal =
                                  rel.length > 0
                                    ? rel.reduce((s, r) => s + Math.max(0, Number(r.balanceDueInr) || 0), Math.max(0, Number(ord.balanceDueInr) || 0))
                                    : ord.balanceDueInr;
                                return (
                                  <div className="mt-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPayingSingleOrderOnly(false);
                                        setPayingOrder(ord);
                                      }}
                                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-medium transition-colors"
                                    >
                                      <Wallet className="w-3 h-3" />
                                      <span>
                                        {rel.length > 0
                                          ? `Pay All (${rel.length + 1}) · ${formatInr(combinedTotal)}`
                                          : `Collect ${formatInr(ord.balanceDueInr)}`}
                                      </span>
                                    </button>
                                  </div>
                                );
                              })()}

                            {showInlineRefund && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => openRefundModal(ord)}
                                  data-testid={`desktop-cancelled-refund-btn-${ord.orderNumber}`}
                                  className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-medium transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                  <span>Refund ({formatInr(ord.paidInr)})</span>
                                </button>
                              </div>
                            )}
                          </td>

                          {/* 6. STATUS (Locked Badge for Completed/Cancelled; Tinted Select for Active Orders) */}
                          <td className="py-3.5 px-1.5 align-top min-w-[132px]">
                            {statusLocked || statusOptions.length === 0 ? (
                              <div
                                data-testid={`order-status-locked-${ord.orderNumber}`}
                                title={
                                  ord.status === 'completed'
                                    ? 'Order completed — status locked'
                                    : ord.status === 'cancelled'
                                    ? 'Order cancelled — status locked'
                                    : 'Read-only status'
                                }
                                className={`inline-flex items-center justify-between gap-1.5 w-full px-2 py-1.5 rounded-lg border text-[11.5px] font-semibold select-none ${
                                  statusMeta?.badgeClass || ''
                                }`}
                              >
                                <span className="inline-flex items-center gap-1 min-w-0">
                                  {ord.status === 'completed' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  ) : ord.status === 'cancelled' ? (
                                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  ) : null}
                                  <span className="leading-tight break-words">{statusMeta?.label || ord.status}</span>
                                </span>
                                {statusLocked && <Lock className="w-3 h-3 opacity-60 shrink-0" aria-hidden="true" />}
                              </div>
                            ) : (
                              <CustomSelect
                                size="sm"
                                value={ord.status}
                                disabled={statusMutation.isPending}
                                onChange={(val) =>
                                  statusMutation.mutate({
                                    orderId: ord.id,
                                    status: val as OrderStatusKey,
                                  })
                                }
                                options={statusOptions}
                                ariaLabel={`Change status for ${ord.orderNumber}`}
                                testId={`order-status-select-${ord.orderNumber}`}
                                triggerClassName={`font-semibold ${statusMeta?.selectClass || ''}`}
                              />
                            )}
                          </td>

                          {/* 7. ACTIONS (Clear Minimal Icon Actions) */}
                          <td className="py-3.5 pl-1.5 pr-4 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canPrintOrderInvoice(ord.status) && (
                                <button
                                  type="button"
                                  onClick={() => handlePrintOrder(ord)}
                                  aria-label={`Print receipt for ${ord.orderNumber}`}
                                  data-testid={`desktop-print-btn-${ord.orderNumber}`}
                                  title="Print thermal receipt"
                                  className="p-1.5 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-stone-50/90 dark:bg-stone-800/70 text-stone-700 hover:text-stone-950 dark:text-stone-200 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                                >
                                  <Printer className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPrintingOrder(null);
                                  setDetailsOrder(ord);
                                }}
                                aria-label={`View details for ${ord.orderNumber}`}
                                data-testid={`desktop-details-btn-${ord.orderNumber}`}
                                title="View full details, refund & timeline"
                                className="p-1.5 rounded-lg border border-stone-200/90 dark:border-stone-700 bg-stone-50/90 dark:bg-stone-800/70 text-stone-700 hover:text-stone-950 dark:text-stone-200 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingOrder(ord)}
                                  aria-label={`Delete ${ord.orderNumber}`}
                                  title="Delete order permanently"
                                  className="p-1.5 rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/35 text-red-600 hover:text-red-700 dark:text-red-400 hover:bg-red-100/80 dark:hover:bg-red-950/60 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Mobile & Tablet Distinct Separated Order Cards (Clean Breathing Space Between Every Order) */}
            <div className="lg:hidden space-y-3" data-testid="mobile-orders-list">
              {regularVisibleOrders.map((ord) => {
                const latestPay = getLatestPayment(ord);
                const statusLocked = isOrderStatusLocked(ord.status);
                const isCancelledOrder = ord.status === 'cancelled';
                const canPay = canCollectPayment && canCollectOrderPayment(ord);
                const showInlineRefund = shouldShowInlineRefundButton(ord, userRole, userPermissions);
                const statusMeta = ORDER_STATUS_META[ord.status];
                const cancelSummary = getOrderPartialCancellationSummary(ord);
                const cancelDetailsMap = getCancelledItemDetailsMap(ord);
                const isPartiallyCancelled =
                  !isCancelledOrder && cancelSummary.cancelledCount > 0;

                return (
                  <article
                    key={ord.id}
                    data-testid={`order-card-${ord.orderNumber}`}
                    className={`rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.04)] space-y-3.5 border border-stone-200/90 dark:border-stone-800 ${getRowAccentBorder(
                      ord.status
                    )} ${
                      isCancelledOrder
                        ? 'bg-stone-50/70 dark:bg-stone-900/40'
                        : 'bg-white dark:bg-[#181F26]'
                    }`}
                  >
                    {/* Top Header: Order # + Amount */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setDetailsOrder(ord)}
                          className="text-[13px] font-bold font-mono-num text-stone-900 dark:text-stone-100 text-left"
                        >
                          #{ord.orderNumber}
                        </button>
                        <div className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400 mt-0.5">
                          {formatFullTimestamp(ord.createdAt)}
                        </div>
                        {dateRange.preset === 'today' &&
                          isCarriedOverActiveOrder(ord, dateBounds.start) && (
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200/90 dark:border-amber-800/60 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                              From prev. day
                            </div>
                          )}
                        {(() => {
                          const placedBy = getOrderPlacedByEmployee(ord);
                          const prio = getOrderPriorityBadge(ord.priority);
                          if (!placedBy && ord.priority === 'normal') return null;
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {placedBy && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 text-[10px] font-semibold text-sky-800 dark:text-sky-300">
                                  <UserCheck className="w-2.5 h-2.5 shrink-0" />
                                  <span>By {placedBy}</span>
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${prio.className}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${prio.dot}`} aria-hidden="true" />
                                {prio.label}
                              </span>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-lg font-bold font-mono-num leading-tight ${
                            isCancelledOrder
                              ? 'text-stone-400 dark:text-stone-500'
                              : 'text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {formatInr(ord.totalInr)}
                        </div>
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mt-0.5">
                          {latestPay ? latestPay.method : 'Pay Later'} ·{' '}
                          <span
                            className={
                              ord.paymentStatus === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : ord.paymentStatus === 'refunded'
                                ? 'text-stone-500'
                                : ord.paymentStatus === 'partial'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                            }
                          >
                            {formatPaymentStatusLabel(ord.paymentStatus)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Guest & Service Row */}
                    <div className="flex flex-wrap items-start justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 break-words leading-snug">
                          {ord.customerName || 'Walk-in Guest'}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/60 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                            {formatOrderTypeDisplay(ord.orderType)}
                          </span>
                          {ord.tableNumber && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/60 text-[10px] font-semibold text-rose-700 dark:text-rose-300 break-words">
                              {formatTableLabel(ord.tableNumber)}
                            </span>
                          )}
                          {ord.customerPhone && (
                            <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400 break-all">
                              {ord.customerPhone}
                            </span>
                          )}
                        </div>
                      </div>
                      {latestPay?.referenceNo && latestPay.method !== 'cash' && (
                        <div className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 text-[10px] font-mono-num font-semibold text-amber-900 dark:text-amber-200 break-all">
                          UTR: {latestPay.referenceNo}
                        </div>
                      )}
                    </div>

                    {/* Partial Kitchen Cancellation Summary Strip */}
                    {isPartiallyCancelled && (
                      <div
                        data-testid={`mobile-partial-cancel-banner-${ord.orderNumber}`}
                        className="px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/90 dark:border-stone-800 border-l-[3px] border-l-red-400 dark:border-l-red-500 flex items-start gap-2 text-xs text-stone-800 dark:text-stone-200"
                      >
                        <Ban className="w-3.5 h-3.5 text-red-500 dark:text-red-400 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1 leading-snug">
                          <div className="font-semibold text-stone-900 dark:text-stone-100">
                            {cancelSummary.cancelledCount}{' '}
                            {cancelSummary.cancelledCount === 1 ? 'dish' : 'dishes'} cancelled by Kitchen
                          </div>
                          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                            {formatInr(cancelSummary.removedAmountInr)} excluded from bill
                            {cancelSummary.refundDueInr > 0
                              ? ` · Refund due ${formatInr(cancelSummary.refundDueInr)}`
                              : ''}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Clear, Bold, Easy-to-Read Dishes Box (Active First, Cancelled Cleanly Below) */}
                    <div className="rounded-xl overflow-hidden bg-stone-50/90 dark:bg-stone-900/60 border border-stone-200/75 dark:border-stone-800">
                      {(() => {
                        const rawCardItems = ord.items || [];
                        const activeCardItems = isCancelledOrder
                          ? rawCardItems
                          : rawCardItems.filter((i) => i.kitchenStatus !== 'cancelled');
                        const cancelledCardItems = isCancelledOrder
                          ? []
                          : rawCardItems.filter((i) => i.kitchenStatus === 'cancelled');

                        return (
                          <>
                            {activeCardItems.length > 0 && (
                              <div className="px-3.5 py-2.5 divide-y divide-stone-200/60 dark:divide-stone-800/70">
                                {activeCardItems.map((item) => (
                                  <div
                                    key={item.id}
                                    className={`py-2 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-3 ${
                                      isCancelledOrder ? 'opacity-60' : ''
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-start gap-2">
                                        <span
                                          className={`inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-md text-xs font-bold font-mono-num shrink-0 border ${
                                            isCancelledOrder
                                              ? 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400'
                                              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
                                          }`}
                                        >
                                          {item.quantity}×
                                        </span>
                                        <span
                                          className={`text-[14px] font-semibold leading-snug break-words pt-0.5 ${
                                            isCancelledOrder
                                              ? 'text-stone-500 dark:text-stone-400 line-through'
                                              : 'text-stone-900 dark:text-stone-100'
                                          }`}
                                        >
                                          {item.itemName}
                                          {item.variantName && (
                                            <span className="font-normal text-xs text-stone-500 dark:text-stone-400">
                                              {' '}
                                              ({item.variantName})
                                            </span>
                                          )}
                                        </span>
                                      </div>
                                      {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                                        <div
                                          className={`pl-8 mt-0.5 text-xs text-stone-500 dark:text-stone-400 ${
                                            isCancelledOrder ? 'line-through' : ''
                                          }`}
                                        >
                                          {item.addonsJson
                                            .map((a) => `+ ${a.name} (${formatInr(a.price)})`)
                                            .join(', ')}
                                        </div>
                                      )}
                                      {item.specialInstructions && (
                                        <div className="pl-8 mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                                          Note: {item.specialInstructions}
                                        </div>
                                      )}
                                    </div>
                                    <span className="text-xs font-semibold font-mono-num text-stone-600 dark:text-stone-400 shrink-0 pt-0.5">
                                      {formatInr(item.lineTotalInr)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {cancelledCardItems.length > 0 && (
                              <div className="border-t border-stone-200/80 dark:border-stone-800 bg-stone-100/65 dark:bg-stone-950/45 px-3 py-2.5 space-y-2">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
                                  <Ban className="w-3 h-3 text-red-500 dark:text-red-400 shrink-0" />
                                  <span>Cancelled · {cancelledCardItems.length}</span>
                                </div>
                                {cancelledCardItems.map((item) => {
                                  const cancelDetail = cancelDetailsMap.get(item.id);
                                  const cancelTime = cancelDetail?.createdAt
                                    ? formatShortTime(cancelDetail.createdAt)
                                    : '';
                                  return (
                                    <div
                                      key={item.id}
                                      data-testid={`mobile-cancelled-item-${item.id}`}
                                      className="rounded-lg bg-white dark:bg-[#181F26] border border-stone-200/85 dark:border-stone-800 border-l-[3px] border-l-red-400 dark:border-l-red-500 px-3 py-2 space-y-1.5"
                                    >
                                      <div className="flex items-start justify-between gap-2.5">
                                        <div className="min-w-0 flex items-start gap-2">
                                          <span className="font-mono-num text-xs font-bold shrink-0 text-stone-400 dark:text-stone-500 line-through pt-0.5">
                                            {item.quantity}×
                                          </span>
                                          <div className="min-w-0">
                                            <div className="text-[13.5px] font-semibold text-stone-500 dark:text-stone-400 line-through decoration-stone-400 dark:decoration-stone-500 leading-snug break-words">
                                              {item.itemName}
                                            </div>
                                            {item.variantName && (
                                              <div className="text-[11px] text-stone-400 dark:text-stone-500 line-through">
                                                {item.variantName}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                          <div className="text-xs font-semibold font-mono-num text-stone-400 dark:text-stone-500 line-through">
                                            {formatInr(item.lineTotalInr)}
                                          </div>
                                          <div className="text-[9.5px] font-semibold text-red-600 dark:text-red-400">
                                            Not billed
                                          </div>
                                        </div>
                                      </div>

                                      {cancelDetail && (
                                        <div className="pt-1.5 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2 text-[11px]">
                                          <div className="min-w-0 text-stone-600 dark:text-stone-300 leading-snug">
                                            <span className="font-semibold text-stone-500 dark:text-stone-400">
                                              Reason:
                                            </span>{' '}
                                            <span>{cancelDetail.reason}</span>
                                            <span className="text-stone-400 dark:text-stone-500">
                                              {' '}
                                              · {cancelDetail.changedByName}
                                              {cancelTime ? ` · ${cancelTime}` : ''}
                                            </span>
                                          </div>
                                          {!isOrderStatusLocked(ord.status) && (
                                            <button
                                              type="button"
                                              disabled={restoreItemMutation.isPending}
                                              data-testid={`mobile-restore-item-btn-${item.id}`}
                                              onClick={() =>
                                                restoreItemMutation.mutate({
                                                  orderId: ord.id,
                                                  itemId: item.id,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold shrink-0 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                            >
                                              <RotateCcw className="w-3 h-3" />
                                              <span>Restore</span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    {/* Visible Outside Refund Banner ONLY for Cancelled Paid Orders */}
                    {showInlineRefund && (
                      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-900/60">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 leading-tight">
                            Paid order cancelled
                          </div>
                          <div className="text-[10.5px] text-amber-800/80 dark:text-amber-300/80 leading-snug break-words">
                            {formatInr(ord.paidInr)} received · refund pending
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openRefundModal(ord)}
                          data-testid={`mobile-cancelled-refund-btn-${ord.orderNumber}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shadow-2xs shrink-0 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>Refund ({formatInr(ord.paidInr)})</span>
                        </button>
                      </div>
                    )}

                    {/* Footer Controls: Locked Badge or Status Select + Print / View / Pay / Delete */}
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <div className="flex-1 min-w-0">
                        {statusLocked || statusOptions.length === 0 ? (
                          <div
                            data-testid={`mobile-status-locked-${ord.orderNumber}`}
                            className={`inline-flex items-center justify-between gap-1.5 w-full px-2.5 py-2 rounded-lg border text-xs font-semibold select-none ${
                              statusMeta?.badgeClass || ''
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {ord.status === 'completed' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : ord.status === 'cancelled' ? (
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                              ) : null}
                              <span className="leading-tight break-words">{statusMeta?.label || ord.status}</span>
                            </span>
                            {statusLocked && <Lock className="w-3 h-3 opacity-60 shrink-0" aria-hidden="true" />}
                          </div>
                        ) : (
                          <CustomSelect
                            size="sm"
                            value={ord.status}
                            disabled={statusMutation.isPending}
                            onChange={(val) =>
                              statusMutation.mutate({
                                orderId: ord.id,
                                status: val as OrderStatusKey,
                              })
                            }
                            options={statusOptions}
                            ariaLabel={`Change status for ${ord.orderNumber}`}
                            triggerClassName={`font-semibold ${statusMeta?.selectClass || ''}`}
                          />
                        )}
                      </div>

                      {canPrintOrderInvoice(ord.status) && (
                        <button
                          type="button"
                          onClick={() => handlePrintOrder(ord)}
                          aria-label={`Print receipt for ${ord.orderNumber}`}
                          data-testid={`mobile-print-btn-${ord.orderNumber}`}
                          className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 shrink-0"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPrintingOrder(null);
                          setDetailsOrder(ord);
                        }}
                        aria-label={`View details for ${ord.orderNumber}`}
                        data-testid={`mobile-details-btn-${ord.orderNumber}`}
                        className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 shrink-0"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canPay &&
                        (() => {
                          const rel = findRelatedPayableOrders(ord, allOrders);
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setPayingSingleOrderOnly(false);
                                setPayingOrder(ord);
                              }}
                              aria-label={`Collect payment for ${ord.orderNumber}`}
                              data-testid={`mobile-pay-btn-${ord.orderNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>{rel.length > 0 ? `Pay All (${rel.length + 1})` : 'Pay'}</span>
                            </button>
                          );
                        })()}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeletingOrder(ord)}
                          aria-label={`Delete ${ord.orderNumber}`}
                          className="p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* Order Details / Invoice Modal */}
        <OrderDetailsModal
          order={detailsOrder}
          tenant={tenant}
          canDelete={canDelete}
          canRefund={canRefund}
          canCollectPayment={canCollectPayment}
          relatedOrdersCount={detailsRelatedOrders.length}
          combinedDueInr={detailsCombinedDueInr}
          onClose={() => setDetailsOrder(null)}
          onCollectPayment={(ord) => {
            setPayingSingleOrderOnly(true);
            setPayingOrder(ord);
          }}
          onPayAll={(ord) => {
            setPayingSingleOrderOnly(false);
            setPayingOrder(ord);
          }}
          onRefund={(ord) => openRefundModal(ord)}
          onDelete={(ord) => setDeletingOrder(ord)}
          onPrintBill={(ord) => handlePrintOrder(ord)}
          onPrintKitchenSlip={(ord) => handlePrintKitchenSlip(ord)}
          onRestoreItem={(ord, item) =>
            restoreItemMutation.mutate({ orderId: ord.id, itemId: item.id })
          }
          restoringItemId={
            restoreItemMutation.isPending
              ? restoreItemMutation.variables?.itemId ?? null
              : null
          }
        />

        {/* Collect Payment Modal (Single or One-Tap Combined Bills for same Table/Customer) */}
        <CollectPaymentModal
          order={payingOrder}
          relatedOrders={payingRelatedOrders}
          tenant={tenant}
          submitting={paymentMutation.isPending || combinedPaymentMutation.isPending}
          savingUpiId={saveUpiMutation.isPending}
          canApplyDiscount={canRefund}
          onClose={() => {
            setPayingOrder(null);
            setPayingSingleOrderOnly(false);
          }}
          onSaveUpiId={async (upiId) => {
            await saveUpiMutation.mutateAsync(upiId);
          }}
          onConfirmPayment={(payload) => paymentMutation.mutate(payload)}
          onConfirmCombinedPayment={(payload) => combinedPaymentMutation.mutate(payload)}
        />

        {/* Reject Incoming Order Confirmation Modal */}
        <ModalDialog
          open={Boolean(rejectingOrder)}
          onClose={() => {
            setRejectingOrder(null);
            setRejectReason('');
          }}
          title={rejectingOrder ? `Reject #${rejectingOrder.orderNumber}?` : 'Reject Order'}
          subtitle={
            rejectingOrder
              ? `${rejectingOrder.customerName || 'Walk-in Guest'} · ${formatInr(
                  rejectingOrder.totalInr
                )}`
              : undefined
          }
          maxWidth="max-w-md"
        >
          {rejectingOrder && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                statusMutation.mutate({
                  orderId: rejectingOrder.id,
                  status: 'cancelled',
                  note: rejectReason.trim() || 'Rejected by restaurant',
                });
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <span className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Quick Reason (Optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['Item Unavailable', 'Kitchen Busy', 'Duplicate Order', 'Customer Request'].map(
                    (label) => {
                      const selected = rejectReason === label;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setRejectReason(selected ? '' : label)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            selected
                              ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Rejection Note (Optional)
                </span>
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Guest left table or dish sold out"
                  data-testid="reject-order-reason-input"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-red-600"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRejectingOrder(null);
                    setRejectReason('');
                  }}
                  disabled={statusMutation.isPending}
                  className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusMutation.isPending}
                  data-testid="confirm-reject-order-btn"
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {statusMutation.isPending ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </form>
          )}
        </ModalDialog>

        {/* Refund Confirmation Modal (Wallet, Cash, or UPI + Editable Partial/Closed Refund Amount) */}
        <ModalDialog
          open={Boolean(refundingOrder)}
          onClose={() => setRefundingOrder(null)}
          title={refundingOrder ? `Refund #${refundingOrder.orderNumber}` : 'Refund Order'}
          subtitle="Enter the refund amount, choose method, and close the refund."
          maxWidth="max-w-md"
        >
          {refundingOrder && (() => {
            const walletAllowed = canRefundToWallet(refundingOrder);
            const completedMethods = Array.from(
              new Set(
                (refundingOrder.payments || [])
                  .filter((p) => p.status === 'completed')
                  .map((p) => p.method.toUpperCase())
              )
            );
            const parsedRefundAmount =
              refundAmountDraft.trim() === '' ? Number.NaN : Number(refundAmountDraft);
            const refundBreakdown = computeRefundBreakdown({
              paidInr: refundingOrder.paidInr,
              enteredRefundInr: parsedRefundAmount,
            });
            const effectiveRefundInr = refundBreakdown.valid
              ? refundBreakdown.refundAmountInr
              : refundingOrder.paidInr;
            const isPartialClose =
              refundBreakdown.valid && refundBreakdown.retainedAmountInr > 0.01;
            const methodLabel =
              refundMethod === 'wallet' ? 'Wallet' : refundMethod === 'upi' ? 'UPI' : 'Cash';
            return (
              <form onSubmit={handleRefundSubmit} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <div>
                      <span className="font-medium">Paid Received</span>
                      {completedMethods.length > 0 && (
                        <span className="ml-1.5 text-[11px] text-amber-800/80 dark:text-amber-300/80">
                          via <strong>{completedMethods.join(' + ')}</strong>
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-bold font-mono-num">
                      {formatInr(refundingOrder.paidInr)}
                    </span>
                  </div>

                  {/* Editable Refund Amount Input */}
                  <div className="space-y-1.5 pt-2 border-t border-amber-200/80 dark:border-amber-900/60">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="refund-amount-input"
                        className="text-xs font-semibold text-amber-950 dark:text-amber-100"
                      >
                        Refund Amount (₹)
                      </label>
                      {isPartialClose && (
                        <button
                          type="button"
                          onClick={() => setRefundAmountDraft(String(refundingOrder.paidInr))}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:underline"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Full {formatInr(refundingOrder.paidInr)}</span>
                        </button>
                      )}
                    </div>

                    <div className="relative flex items-center">
                      <span className="absolute left-3 text-base font-bold font-mono-num text-amber-800/70 dark:text-amber-300/70 pointer-events-none">
                        ₹
                      </span>
                      <input
                        id="refund-amount-input"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        max={refundingOrder.paidInr}
                        value={refundAmountDraft}
                        onChange={(e) => setRefundAmountDraft(e.target.value)}
                        data-testid="refund-amount-input"
                        className={`w-full pl-8 pr-3 py-2 rounded-lg border bg-white dark:bg-[#181F26] text-base font-extrabold font-mono-num focus:outline-none ${
                          !refundBreakdown.valid
                            ? 'border-red-400 dark:border-red-700 text-red-700 dark:text-red-400 focus:border-red-500'
                            : 'border-amber-300 dark:border-amber-800 text-stone-900 dark:text-stone-100 focus:border-amber-600'
                        }`}
                      />
                    </div>

                    {!refundBreakdown.valid && refundBreakdown.error ? (
                      <p
                        data-testid="refund-amount-error"
                        className="text-[11px] font-medium text-red-600 dark:text-red-400"
                      >
                        {refundBreakdown.error}
                      </p>
                    ) : isPartialClose ? (
                      <p
                        data-testid="refund-retained-note"
                        className="text-[11px] font-medium text-amber-900 dark:text-amber-200"
                      >
                        Refunding <strong>{formatInr(refundBreakdown.refundAmountInr)}</strong> of{' '}
                        <strong>{formatInr(refundingOrder.paidInr)}</strong> ·{' '}
                        <strong>{formatInr(refundBreakdown.retainedAmountInr)}</strong> retained —
                        refund will be closed &amp; recorded.
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                        You can enter a lower refund amount (e.g. deduction) and close the refund
                        with full audit history.
                      </p>
                    )}
                  </div>
                </div>

                {/* Refund Method Selector: Wallet | Cash | UPI */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Refund Method
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Refund method"
                    className="grid grid-cols-3 gap-2"
                  >
                    {REFUND_METHOD_OPTIONS.map((opt) => {
                      const active = refundMethod === opt.value;
                      const disabled = opt.value === 'wallet' && !walletAllowed;
                      const Icon =
                        opt.value === 'wallet'
                          ? Wallet
                          : opt.value === 'cash'
                          ? Banknote
                          : Smartphone;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={disabled}
                          data-testid={`refund-method-${opt.value}`}
                          onClick={() => {
                            if (!disabled) setRefundMethod(opt.value);
                          }}
                          className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition-all ${
                            disabled
                              ? 'border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/50 text-stone-400 dark:text-stone-600 cursor-not-allowed'
                              : active
                              ? opt.value === 'wallet'
                                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-600/20 shadow-2xs'
                                : 'border-amber-700 bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200 ring-1 ring-amber-700/20 shadow-2xs'
                              : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Contextual Refund Method Hint */}
                  {refundMethod === 'wallet' ? (
                    <div className="px-3 py-2 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-900/60 text-[11.5px] text-emerald-800 dark:text-emerald-300">
                      <strong>{formatInr(effectiveRefundInr)}</strong> will be credited instantly to{' '}
                      <strong>{refundingOrder.customerName || 'the guest'}&apos;s wallet</strong>.
                    </div>
                  ) : refundMethod === 'cash' ? (
                    <div className="px-3 py-2 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 text-[11.5px] text-stone-600 dark:text-stone-400">
                      Return <strong>{formatInr(effectiveRefundInr)}</strong> in cash to the guest
                      and confirm below.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="px-3 py-2 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 text-[11.5px] text-stone-600 dark:text-stone-400">
                        Transfer <strong>{formatInr(effectiveRefundInr)}</strong> to the guest&apos;s
                        UPI ID and optionally note the UTR below.
                      </div>
                      <input
                        type="text"
                        value={refundReferenceNo}
                        onChange={(e) => setRefundReferenceNo(e.target.value)}
                        placeholder="Refund UPI UTR / Reference (Optional)"
                        data-testid="refund-upi-ref-input"
                        className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
                      />
                    </div>
                  )}

                  {!walletAllowed && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Wallet refund requires a linked customer account or phone number.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Quick Reason (Optional)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['Customer Request', 'Food Quality Issue', 'Wrong Order', 'Duplicate Payment'].map(
                      (reason) => {
                        const selected = refundReason === reason;
                        return (
                          <button
                            key={reason}
                            type="button"
                            onClick={() => setRefundReason(selected ? '' : reason)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                              selected
                                ? 'border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                                : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                            }`}
                          >
                            {reason}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                <label className="block">
                  <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Refund Reason
                  </span>
                  <input
                    type="text"
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="e.g. Guest cancelled or returned item"
                    data-testid="refund-reason-input"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
                  />
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRefundingOrder(null)}
                    className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={refundMutation.isPending || !refundBreakdown.valid}
                    data-testid="confirm-refund-btn"
                    className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {refundMutation.isPending
                      ? 'Processing...'
                      : `Confirm ${methodLabel} Refund (${formatInr(effectiveRefundInr)})`}
                  </button>
                </div>
              </form>
            );
          })()}
        </ModalDialog>

        {/* Permanent Delete Confirmation Modal */}
        <ModalDialog
          open={Boolean(deletingOrder)}
          onClose={() => setDeletingOrder(null)}
          title="Delete Order Permanently?"
          subtitle={
            deletingOrder
              ? `#${deletingOrder.orderNumber} · ${deletingOrder.customerName || 'Walk-in Guest'}`
              : undefined
          }
          maxWidth="max-w-md"
        >
          {deletingOrder && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  This permanently removes <strong>#{deletingOrder.orderNumber}</strong> (
                  {formatInr(deletingOrder.totalInr)}) along with its line items, payment records,
                  and timeline. If no other active orders are on its dining table, the table will be
                  freed automatically. This cannot be undone.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingOrder(null)}
                  disabled={deleteMutation.isPending}
                  className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteMutation.isPending}
                  data-testid="confirm-delete-order-btn"
                  onClick={() => deleteMutation.mutate(deletingOrder.id)}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          )}
        </ModalDialog>

        {/* Auto Accept Orders & Accept Delay Settings Modal */}
        <AutoAcceptModal
          open={autoAcceptModalOpen}
          onClose={() => setAutoAcceptModalOpen(false)}
          config={autoAcceptConfig}
          canEdit={canConfigureAutoAccept}
          saving={autoAcceptMutation.isPending}
          onSave={(next) => autoAcceptMutation.mutate(next)}
        />
      </div>

      {/* Dedicated Print-Only Container: exact KDS Kitchen Slip (when requested) OR Customer Bill */}
      {printingKitchenTicket ? (
        <KdsPrintTicket
          ticket={printingKitchenTicket}
          stage={deriveKdsStageFromStatus(printingKitchenTicket.status)}
          tenant={tenant}
        />
      ) : (
        <OrderPrintReceipt
          order={
            printingOrder && canPrintOrderInvoice(printingOrder.status)
              ? printingOrder
              : detailsOrder && canPrintOrderInvoice(detailsOrder.status)
              ? detailsOrder
              : null
          }
          tenant={tenant}
        />
      )}
    </>
  );
}
