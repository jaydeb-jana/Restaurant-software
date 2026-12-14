import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Eye,
  IndianRupee,
  Lock,
  MessageSquareWarning,
  Plus,
  Receipt,
  Search,
  SlidersHorizontal,
  Star,
  Tag,
  User as UserIcon,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr } from '../lib/restaurant-engine';
import {
  buildPerUserActivityCounts,
  filterOwnerComplaints,
  filterUsersByDateAndDining,
  isSafeCustomerAvatarUrl,
  matchesSelectedCustomer,
  summarizeCustomerDirectory,
  toIstDateKey,
  type ComplaintStatusValue,
  type CustomerDirectorySummary,
  type OwnerComplaintItem,
  type UserDateRangePeriod,
  type UserFilterTarget,
} from '../lib/customer-directory';
import { useAppStore } from '../store/useAppStore';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
  SkeletonBlock,
} from '../components/ui/Primitives';
import {
  ComplaintControlModal,
  UpdateWalletBalanceModal,
  UserActivityModal,
  UserDetailsOnlyModal,
  type CrmFeedbackSummary,
  type CrmOrderSummary,
  type CrmWalletTxSummary,
} from '../components/crm/CustomerModals';
import type { CouponRecord, CustomerRecord } from '../types/restaurant';

interface CrmResponse {
  summary?: CustomerDirectorySummary;
  customers: CustomerRecord[];
  complaints?: Array<OwnerComplaintItem & { orderNumber?: string }>;
  orders?: CrmOrderSummary[];
  walletTransactions?: CrmWalletTxSummary[];
  coupons: CouponRecord[];
  loyaltyTransactions: Array<{
    id: number;
    customerId: number;
    type: string;
    points: number;
    description: string;
    createdAt: string;
  }>;
  feedback: CrmFeedbackSummary[];
}

type OwnerDirectoryTab =
  | 'users'
  | 'complaints'
  | 'orders'
  | 'wallet_history'
  | 'feedback'
  | 'coupons';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function getComplaintStatusLabel(status: string): { label: string; className: string } {
  if (status === 'resolved') {
    return { label: 'Resolved', className: 'text-emerald-700 dark:text-emerald-400' };
  }
  if (status === 'in_progress') {
    return { label: 'In Progress', className: 'text-amber-700 dark:text-amber-400' };
  }
  return { label: 'Open', className: 'text-red-700 dark:text-red-400' };
}

export function CrmLoyaltyView() {
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();

  const [tab, setTab] = useState<OwnerDirectoryTab>('users');

  // Users Registration & Dining Time-Period Filters
  const [userSearch, setUserSearch] = useState('');
  const [userFilterTarget, setUserFilterTarget] = useState<UserFilterTarget>('registered');
  const [userDatePeriod, setUserDatePeriod] = useState<UserDateRangePeriod>('all');
  const [userDateFrom, setUserDateFrom] = useState('');
  const [userDateTo, setUserDateTo] = useState('');

  // Complaints filters
  const [complaintSearch, setComplaintSearch] = useState('');
  const [complaintStatusFilter, setComplaintStatusFilter] = useState<'all' | ComplaintStatusValue>(
    'all'
  );

  // Orders, Wallet History & Feedback filters
  const [orderSearch, setOrderSearch] = useState('');
  const [walletSearch, setWalletSearch] = useState('');
  const [walletFlowFilter, setWalletFlowFilter] = useState<'all' | 'credits' | 'debits'>('all');
  const [feedbackSearch, setFeedbackSearch] = useState('');

  // Shared Per-User Filter across Complaints, Orders, Wallet History, and Feedback
  const [selectedUserId, setSelectedUserId] = useState<number | 'all'>('all');

  // Dedicated focused modals (strictly single-purpose!)
  const [detailsCustomer, setDetailsCustomer] = useState<CustomerRecord | null>(null);
  const [balanceCustomer, setBalanceCustomer] = useState<CustomerRecord | null>(null);
  const [activityCustomer, setActivityCustomer] = useState<CustomerRecord | null>(null);
  const [activeComplaint, setActiveComplaint] = useState<
    (OwnerComplaintItem & { orderNumber?: string }) | null
  >(null);

  // Coupon creation modal
  const [couponModal, setCouponModal] = useState(false);
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cType, setCType] = useState<'percentage' | 'fixed'>('percentage');
  const [cVal, setCVal] = useState('15');
  const [cMin, setCMin] = useState('500');
  const [cMax, setCMax] = useState('250');
  const [cExp, setCExp] = useState('2027-06-30');

  const { data, isLoading } = useQuery<CrmResponse>({
    queryKey: ['crm', activeTenantId],
    queryFn: () => apiFetch('/api/crm'),
  });

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/crm/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: cCode,
          title: cTitle,
          discountType: cType,
          discountValue: Number(cVal),
          minOrderInr: Number(cMin),
          maxDiscountInr: Number(cMax),
          expiresAt: cExp,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['crm'] });
      setCouponModal(false);
      setCCode('');
      setCTitle('');
      addToast({ type: 'success', title: `Promo coupon ${cCode.toUpperCase()} activated` });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to create coupon',
      });
    }
  }

  async function handleToggleCoupon(id: number) {
    await apiFetch(`/api/crm/coupons/${id}/toggle`, { method: 'PATCH' });
    queryClient.invalidateQueries({ queryKey: ['crm'] });
    addToast({ type: 'info', title: 'Coupon status updated' });
  }

  const customers = data?.customers || [];
  const complaints = data?.complaints || [];
  const orders = data?.orders || [];
  const walletTransactions = data?.walletTransactions || [];
  const coupons = data?.coupons || [];
  const feedback = data?.feedback || [];

  const summary = useMemo(
    () => data?.summary || summarizeCustomerDirectory(customers),
    [data?.summary, customers]
  );

  const selectedCustomer = useMemo(
    () =>
      selectedUserId === 'all' ? null : customers.find((c) => c.id === selectedUserId) || null,
    [customers, selectedUserId]
  );

  const selectedCustomerCounts = useMemo(
    () =>
      selectedCustomer
        ? buildPerUserActivityCounts({
            customer: selectedCustomer,
            orders,
            complaints,
            walletTransactions,
            feedback,
          })
        : null,
    [selectedCustomer, orders, complaints, walletTransactions, feedback]
  );

  const openComplaintsCount = useMemo(
    () => complaints.filter((c) => c.status !== 'resolved').length,
    [complaints]
  );

  const todayIstKey = useMemo(() => toIstDateKey(new Date()), []);

  const filteredCustomers = useMemo(
    () =>
      filterUsersByDateAndDining(customers, {
        target: userFilterTarget,
        period: userDatePeriod,
        dateFrom: userDateFrom,
        dateTo: userDateTo,
        search: userSearch,
      }),
    [customers, userFilterTarget, userDatePeriod, userDateFrom, userDateTo, userSearch]
  );

  const hasActiveUserFilter =
    userFilterTarget !== 'registered' ||
    userDatePeriod !== 'all' ||
    Boolean(userSearch.trim()) ||
    Boolean(userDateFrom) ||
    Boolean(userDateTo);

  function resetUserFilters() {
    setUserFilterTarget('registered');
    setUserDatePeriod('all');
    setUserDateFrom('');
    setUserDateTo('');
    setUserSearch('');
  }

  const scopedComplaints = useMemo(
    () => complaints.filter((c) => matchesSelectedCustomer(c, selectedCustomer)),
    [complaints, selectedCustomer]
  );

  const filteredComplaints = useMemo(
    () =>
      filterOwnerComplaints(scopedComplaints, {
        status: complaintStatusFilter,
        search: complaintSearch,
      }),
    [scopedComplaints, complaintStatusFilter, complaintSearch]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (!matchesSelectedCustomer(o, selectedCustomer)) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.items.some((line) => line.itemName.toLowerCase().includes(q))
      );
    });
  }, [orders, selectedCustomer, orderSearch]);

  const filteredWalletTransactions = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return walletTransactions.filter((tx) => {
      if (!matchesSelectedCustomer(tx, selectedCustomer)) return false;
      if (walletFlowFilter === 'credits' && tx.type === 'debit') return false;
      if (walletFlowFilter === 'debits' && tx.type !== 'debit') return false;
      if (!q) return true;
      return (
        tx.customerName.toLowerCase().includes(q) ||
        tx.customerPhone.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.performedByName.toLowerCase().includes(q)
      );
    });
  }, [walletTransactions, selectedCustomer, walletSearch, walletFlowFilter]);

  const filteredFeedback = useMemo(() => {
    const q = feedbackSearch.trim().toLowerCase();
    return feedback.filter((fb) => {
      if (!matchesSelectedCustomer(fb, selectedCustomer)) return false;
      if (!q) return true;
      return (
        fb.customerName.toLowerCase().includes(q) ||
        (fb.customerPhone || '').toLowerCase().includes(q) ||
        (fb.orderNumber || '').toLowerCase().includes(q) ||
        (fb.comment || '').toLowerCase().includes(q)
      );
    });
  }, [feedback, selectedCustomer, feedbackSearch]);

  function openCustomerActivityByRecord(record: {
    customerId?: number | null;
    customerName?: string | null;
    customerPhone?: string | null;
  }) {
    const found = customers.find((c) => matchesSelectedCustomer(record, c));
    if (found) {
      setActivityCustomer(found);
    }
  }

  const tabItems: Array<{
    id: OwnerDirectoryTab;
    label: string;
    count: number;
    alertCount?: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'users',
      label: 'Users',
      count: customers.length,
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'complaints',
      label: 'Complaints',
      count: complaints.length,
      alertCount: openComplaintsCount,
      icon: <MessageSquareWarning className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'orders',
      label: 'Orders',
      count: orders.length,
      icon: <Receipt className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'wallet_history',
      label: 'Wallet History',
      count: walletTransactions.length,
      icon: <Wallet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'feedback',
      label: 'Feedback',
      count: feedback.length,
      icon: <Star className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'coupons',
      label: 'Coupons',
      count: coupons.length,
      icon: <Tag className="w-4 h-4 shrink-0" />,
    },
  ];

  const isActivityTab =
    tab === 'complaints' || tab === 'orders' || tab === 'wallet_history' || tab === 'feedback';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users & Wallets"
        description="Manage customer wallets, inspect read-only user details, resolve complaints, and audit orders and wallet history."
        actions={
          <button
            type="button"
            onClick={() => setCouponModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Coupon
          </button>
        }
      />

      {/* Unified Single-Elevation KPI Metric Bar (Clean Hairline Dividers, Zero Clutter) */}
      <section
        data-testid="crm-users-kpi-strip"
        aria-label="Users and wallet metrics"
        className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b lg:border-b-0 border-r border-stone-200/80 dark:border-stone-800">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Users Added
          </div>
          <div
            data-testid="kpi-total-users"
            className="font-mono-num tabular-nums text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1"
          >
            {summary.totalUsers}
          </div>
          <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {summary.verifiedGoogleUsers} verified Google
          </div>
        </div>

        <div className="p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-stone-200/80 dark:border-stone-800">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Total Wallet Balance
          </div>
          <div
            data-testid="kpi-total-wallet"
            className="font-mono-num tabular-nums text-2xl font-bold text-amber-800 dark:text-amber-400 mt-1"
          >
            {formatInr(summary.totalWalletBalanceInr)}
          </div>
          <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {summary.usersWithWalletBalance} active{' '}
            {summary.usersWithWalletBalance === 1 ? 'wallet' : 'wallets'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTab('complaints')}
          className="p-4 sm:p-5 text-left border-r border-stone-200/80 dark:border-stone-800 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
        >
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Open Complaints
          </div>
          <div
            data-testid="kpi-open-complaints"
            className={`font-mono-num tabular-nums text-2xl font-bold mt-1 ${
              openComplaintsCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {openComplaintsCount}
          </div>
          <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {complaints.length} total filed
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('orders')}
          className="p-4 sm:p-5 text-left hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
        >
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Lifetime Spend
          </div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1">
            {formatInr(summary.totalLifetimeSpendInr)}
          </div>
          <div className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            {summary.totalOrders} total orders
          </div>
        </button>
      </section>

      {/* Compact Warm Segmented Section Switcher (Clearly Distinct from White KPI Card Above, Zero Cutoff) */}
      <nav
        aria-label="Users and operations sections"
        data-testid="crm-section-nav"
        className="rounded-2xl bg-[#EFECE6] dark:bg-stone-900/90 p-1.5 border border-stone-200/80 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1"
      >
        {tabItems.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`crm-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`h-10 px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-all ${
                active
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-stone-700 dark:text-stone-300 hover:bg-white/75 dark:hover:bg-stone-800/80 hover:text-stone-950 dark:hover:text-stone-100'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  className={
                    active ? 'text-amber-100' : 'text-stone-500 dark:text-stone-400'
                  }
                >
                  {t.icon}
                </span>
                <span className="truncate">{t.label}</span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0">
                {t.alertCount && t.alertCount > 0 ? (
                  <span
                    aria-label={`${t.alertCount} open`}
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-amber-200' : 'bg-red-600 dark:bg-red-400'
                    }`}
                  />
                ) : null}
                <span
                  className={`font-mono-num tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white/80 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {t.count}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Shared Per-User Filter Bar across Complaints, Orders, Wallet History, and Feedback */}
      {isActivityTab && customers.length > 0 && (
        <div
          data-testid="activity-user-filter-bar"
          className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
            <label
              htmlFor="crm-activity-user-select"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300 shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Filter by User:</span>
            </label>
            <select
              id="crm-activity-user-select"
              data-testid="activity-user-filter"
              value={selectedUserId === 'all' ? 'all' : String(selectedUserId)}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedUserId(val === 'all' ? 'all' : Number(val));
              }}
              className="h-9 px-3 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 sm:min-w-[220px]"
            >
              <option value="all">All Users ({customers.length})</option>
              {customers.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.fullName}
                  {c.phone ? ` (${c.phone})` : ''}
                </option>
              ))}
            </select>
          </div>

          {selectedCustomer && selectedCustomerCounts ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-stone-500 dark:text-stone-400">
                <strong className="text-stone-900 dark:text-stone-100">
                  {selectedCustomer.fullName}:
                </strong>{' '}
                {selectedCustomerCounts.orders} orders · {selectedCustomerCounts.complaints}{' '}
                complaints · {selectedCustomerCounts.walletTransactions} wallet ·{' '}
                {selectedCustomerCounts.feedback} feedback
              </span>
              <button
                type="button"
                onClick={() => setActivityCustomer(selectedCustomer)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-900 dark:bg-amber-700 text-white font-semibold"
              >
                <Activity className="w-3 h-3" />
                <span>Full Activity</span>
              </button>
              <button
                type="button"
                data-testid="clear-user-activity-filter"
                onClick={() => setSelectedUserId('all')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-stone-900 font-medium"
              >
                <X className="w-3 h-3" />
                <span>All Users</span>
              </button>
            </div>
          ) : (
            <div className="text-xs text-stone-500 dark:text-stone-400">
              Showing records for all users · Pick a user or tap any name to inspect their history
            </div>
          )}
        </div>
      )}

      {/* Main Tab Panel Content */}
      {isLoading || !data ? (
        <SkeletonBlock rows={5} />
      ) : tab === 'users' ? (
        <section className="space-y-4">
          {/* Flexible Registration & Dining Date-Range Filter Bar */}
          <div
            data-testid="users-date-dining-filter-bar"
            className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-col lg:flex-row lg:items-end gap-3">
              {/* 1. Filter By: Registered vs Dined / Ordered */}
              <div className="space-y-1 shrink-0">
                <span className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  Filter By
                </span>
                <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFECE6] dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
                  <button
                    type="button"
                    data-testid="user-filter-target-registered"
                    onClick={() => setUserFilterTarget('registered')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      userFilterTarget === 'registered'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-stone-800'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>Registered</span>
                  </button>
                  <button
                    type="button"
                    data-testid="user-filter-target-dined"
                    onClick={() => setUserFilterTarget('dined')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      userFilterTarget === 'dined'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-stone-800'
                    }`}
                  >
                    <Utensils className="w-3.5 h-3.5 shrink-0" />
                    <span>Dined / Ordered</span>
                  </button>
                </div>
              </div>

              {/* 2. Time Period Selector */}
              <div className="space-y-1 sm:min-w-[210px]">
                <label
                  htmlFor="user-filter-period-select"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 dark:text-stone-400"
                >
                  <Calendar className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                  <span>Time Period</span>
                </label>
                <select
                  id="user-filter-period-select"
                  data-testid="user-filter-period-select"
                  value={userDatePeriod}
                  onChange={(e) => {
                    const nextPeriod = e.target.value as UserDateRangePeriod;
                    setUserDatePeriod(nextPeriod);
                    if (nextPeriod !== 'custom') {
                      setUserDateFrom('');
                      setUserDateTo('');
                    }
                  }}
                  className="w-full h-10 px-3 text-xs font-semibold rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                >
                  <option value="all">
                    {userFilterTarget === 'dined' ? 'All Time (Ever Dined)' : 'All Time'}
                  </option>
                  <option value="today">Today</option>
                  <option value="last_7_days">Last 7 Days</option>
                  <option value="last_1_month">Last 1 Month</option>
                  <option value="last_3_months">Last 3 Months</option>
                  <option value="last_6_months">Last 6 Months</option>
                  <option value="last_1_year">Last 1 Year</option>
                  <option value="custom">Custom Date Range (From – To)</option>
                </select>
              </div>

              {/* 3. Search + Reset */}
              <div className="flex items-end gap-2 flex-1 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Search users by name, WhatsApp, or email"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, WhatsApp, email..."
                    className="w-full h-10 pl-8 pr-3 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900"
                  />
                </div>
                {hasActiveUserFilter && (
                  <button
                    type="button"
                    data-testid="user-filter-reset"
                    onClick={resetUserFilters}
                    className="h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>

            {/* Expandable Custom Date Range Pickers (Any From Date -> To Date) */}
            {userDatePeriod === 'custom' && (
              <div
                data-testid="user-custom-date-range-panel"
                className="pt-3 border-t border-stone-100 dark:border-stone-800 grid grid-cols-2 sm:flex sm:items-end gap-2.5"
              >
                <div className="space-y-1 sm:w-44">
                  <label
                    htmlFor="user-filter-date-from"
                    className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400"
                  >
                    From Date
                  </label>
                  <input
                    id="user-filter-date-from"
                    data-testid="user-filter-date-from"
                    type="date"
                    value={userDateFrom}
                    max={userDateTo || todayIstKey}
                    onChange={(e) => setUserDateFrom(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div className="space-y-1 sm:w-44">
                  <label
                    htmlFor="user-filter-date-to"
                    className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400"
                  >
                    To Date
                  </label>
                  <input
                    id="user-filter-date-to"
                    data-testid="user-filter-date-to"
                    type="date"
                    value={userDateTo}
                    min={userDateFrom || undefined}
                    max={todayIstKey}
                    onChange={(e) => setUserDateTo(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 text-[11px] text-stone-500 dark:text-stone-400 sm:pb-2">
                  Filtering users who{' '}
                  <strong className="text-stone-800 dark:text-stone-200">
                    {userFilterTarget === 'dined' ? 'dined / ordered' : 'registered'}
                  </strong>{' '}
                  between these dates
                </div>
              </div>
            )}
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
              <EmptyState
                title="No users found"
                description={
                  customers.length === 0
                    ? 'Users appear automatically when customers sign in via your QR menu or place orders.'
                    : 'Try clearing your search or switching the filter.'
                }
              />
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden">
              <div className="px-4 sm:px-5 py-2.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span>
                  Showing <strong className="text-stone-800 dark:text-stone-200">{filteredCustomers.length}</strong> of{' '}
                  {customers.length} registered {customers.length === 1 ? 'user' : 'users'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Details are read-only · Only balance can be updated</span>
                </span>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200/80 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400">
                      <th className="py-3 px-5 font-medium">User</th>
                      <th className="py-3 px-4 font-medium">Joined & Tier</th>
                      <th className="py-3 px-4 font-medium text-right">Orders</th>
                      <th className="py-3 px-4 font-medium text-right">Spend</th>
                      <th className="py-3 px-4 font-medium text-right">Balance</th>
                      <th className="py-3 px-5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
                    {filteredCustomers.map((c) => {
                      const safeAvatar = isSafeCustomerAvatarUrl(c.avatarUrl) ? c.avatarUrl : '';
                      return (
                        <tr
                          key={c.id}
                          data-testid={`crm-user-row-${c.id}`}
                          className="hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              {safeAvatar ? (
                                <img
                                  src={safeAvatar}
                                  alt={c.fullName}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                                  {(c.fullName || 'U').charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                                  <span className="truncate">{c.fullName}</span>
                                  {c.isGoogleVerified && (
                                    <CheckCircle2
                                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                                      aria-label="Google Verified"
                                    />
                                  )}
                                </div>
                                <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                                  {c.phone || 'No WhatsApp'}
                                  {c.email ? ` · ${c.email}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-semibold text-stone-800 dark:text-stone-200">
                              {c.membershipTier} · {c.loyaltyPoints} pts
                            </div>
                            <div className="text-stone-500 dark:text-stone-400">
                              Joined {formatShortDate(c.createdAt)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num tabular-nums">
                            {c.orderCount}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num tabular-nums font-medium">
                            {formatInr(c.totalSpentInr)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span
                              data-testid={`crm-user-wallet-${c.id}`}
                              className="font-mono-num tabular-nums font-bold text-amber-800 dark:text-amber-400"
                            >
                              {formatInr(c.walletBalanceInr || 0)}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                data-testid={`view-customer-details-${c.id}`}
                                onClick={() => setDetailsCustomer(c)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Details</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`view-customer-activity-${c.id}`}
                                onClick={() => setActivityCustomer(c)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors whitespace-nowrap"
                              >
                                <Activity className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                                <span>Activity</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`update-customer-balance-${c.id}`}
                                onClick={() => setBalanceCustomer(c)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                              >
                                <IndianRupee className="w-3 h-3" />
                                <span>Update Balance</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked List (Clean, Unboxed Metadata, Spacious Touch Targets) */}
              <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
                {filteredCustomers.map((c) => {
                  const safeAvatar = isSafeCustomerAvatarUrl(c.avatarUrl) ? c.avatarUrl : '';
                  const uCounts = buildPerUserActivityCounts({
                    customer: c,
                    orders,
                    complaints,
                    walletTransactions,
                    feedback,
                  });
                  return (
                    <div
                      key={c.id}
                      data-testid={`crm-user-card-${c.id}`}
                      className="p-4 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {safeAvatar ? (
                            <img
                              src={safeAvatar}
                              alt={c.fullName}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                              {(c.fullName || 'U').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                              <span className="truncate">{c.fullName}</span>
                              {c.isGoogleVerified && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              )}
                            </div>
                            <div className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                              {c.phone || 'No WhatsApp'}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[11px] text-stone-500">Balance</div>
                          <div className="font-mono-num tabular-nums text-base font-bold text-amber-800 dark:text-amber-400">
                            {formatInr(c.walletBalanceInr || 0)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 flex-wrap">
                        <span>{uCounts.orders || c.orderCount} orders</span>
                        <span aria-hidden="true">·</span>
                        <span>{uCounts.complaints} complaints</span>
                        <span aria-hidden="true">·</span>
                        <span>{uCounts.feedback} feedback</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num tabular-nums">
                          {formatInr(c.totalSpentInr)} spent
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setDetailsCustomer(c)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivityCustomer(c)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100"
                        >
                          <Activity className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                          <span>User Activity</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBalanceCustomer(c)}
                          className="col-span-2 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Update Balance</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      ) : tab === 'complaints' ? (
        /* DIRECT COMPLAINTS CONTROL CENTER */
        <section data-testid="owner-complaints-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 rounded-lg w-fit overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: `All (${scopedComplaints.length})` },
                  {
                    id: 'open',
                    label: `Open (${scopedComplaints.filter((c) => c.status === 'open').length})`,
                  },
                  {
                    id: 'in_progress',
                    label: `In Progress (${
                      scopedComplaints.filter((c) => c.status === 'in_progress').length
                    })`,
                  },
                  {
                    id: 'resolved',
                    label: `Resolved (${scopedComplaints.filter((c) => c.status === 'resolved').length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setComplaintStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    complaintStatusFilter === f.id
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search complaints"
                value={complaintSearch}
                onChange={(e) => setComplaintSearch(e.target.value)}
                placeholder="Search customer, subject, category..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26]"
              />
            </div>
          </div>

          {filteredComplaints.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
              <EmptyState
                title="No complaints in this view"
                description="When customers submit a complaint from their QR account, it appears here immediately so you can manage and resolve it."
              />
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] divide-y divide-stone-100 dark:divide-stone-800">
              {filteredComplaints.map((cmp) => {
                const statusMeta = getComplaintStatusLabel(cmp.status);
                return (
                  <article
                    key={cmp.id}
                    data-testid={`owner-complaint-row-${cmp.id}`}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-stone-50/50 dark:hover:bg-stone-900/30 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-bold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                          ·
                        </span>
                        <span className="font-semibold text-stone-700 dark:text-stone-300">
                          {cmp.category}
                        </span>
                        {cmp.orderNumber && (
                          <>
                            <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                              ·
                            </span>
                            <span className="font-mono-num text-stone-500">{cmp.orderNumber}</span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                          ·
                        </span>
                        <span className="text-stone-400">{formatDateTime(cmp.createdAt)}</span>
                      </div>

                      <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100">
                        {cmp.subject}
                      </h3>

                      <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                        {cmp.description}
                      </p>

                      <div className="text-xs text-stone-500 dark:text-stone-400 pt-0.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCustomerActivityByRecord(cmp)}
                          className="font-semibold text-amber-800 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                        >
                          <UserIcon className="w-3 h-3 shrink-0" />
                          <span>{cmp.customerName}</span>
                        </button>
                        {cmp.customerPhone ? <span>· {cmp.customerPhone}</span> : null}
                        {cmp.customerEmail ? <span>· {cmp.customerEmail}</span> : null}
                      </div>

                      {cmp.resolutionNote && (
                        <div className="mt-2 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs text-emerald-800 dark:text-emerald-400">
                          <span className="font-semibold">Owner Reply:</span> {cmp.resolutionNote}
                        </div>
                      )}
                    </div>

                    {/* Direct Control Action: Resolving happens inside Manage & Reply */}
                    <div className="flex items-center lg:items-end shrink-0">
                      <button
                        type="button"
                        data-testid={`manage-complaint-btn-${cmp.id}`}
                        onClick={() => setActiveComplaint(cmp)}
                        className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Manage & Reply</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : tab === 'orders' ? (
        /* ALL CUSTOMER ORDERS HISTORY */
        <section data-testid="owner-orders-history-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Showing {filteredOrders.length} recent{' '}
              {filteredOrders.length === 1 ? 'order' : 'orders'}{' '}
              {selectedCustomer ? `for ${selectedCustomer.fullName}` : 'across all users'}
            </div>
            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search orders"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order #, user, dish..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26]"
              />
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
              <EmptyState
                title="No orders found"
                description="Orders placed via QR menu or POS will appear here with full dish and customer history."
              />
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] divide-y divide-stone-100 dark:divide-stone-800">
              {filteredOrders.map((order) => (
                <div
                  key={order.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100 inline-flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                        ·
                      </span>
                      <span className="capitalize font-semibold text-amber-700 dark:text-amber-400">
                        {order.status.replace(/_/g, ' ')}
                      </span>
                      {(order.tableLabel || order.zoneName) && (
                        <>
                          <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                            ·
                          </span>
                          <span className="text-stone-600 dark:text-stone-300">
                            {[
                              order.tableLabel
                                ? /^table\b/i.test(order.tableLabel.trim())
                                  ? order.tableLabel.trim()
                                  : `Table ${order.tableLabel.trim()}`
                                : '',
                              order.zoneName,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                        ·
                      </span>
                      <span className="text-stone-400">{formatDateTime(order.createdAt)}</span>
                    </div>

                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCustomerActivityByRecord(order)}
                        className="text-amber-800 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                      >
                        <UserIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{order.customerName}</span>
                      </button>
                      {order.customerPhone ? (
                        <span className="font-normal text-xs text-stone-500">
                          · {order.customerPhone}
                        </span>
                      ) : null}
                    </div>

                    {order.items.length > 0 && (
                      <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                        {order.items
                          .map(
                            (line) =>
                              `${line.quantity}× ${line.itemName}${
                                line.variantName ? ` (${line.variantName})` : ''
                              }`
                          )
                          .join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1">
                    <div className="font-mono-num tabular-nums text-base font-bold text-stone-900 dark:text-stone-100">
                      {formatInr(order.totalInr)}
                    </div>
                    <div className="text-[11px] capitalize text-stone-500 dark:text-stone-400">
                      Payment: {order.paymentStatus}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : tab === 'wallet_history' ? (
        /* ALL WALLET HISTORY LEDGER */
        <section data-testid="owner-wallet-history-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 rounded-lg w-fit">
              {(
                [
                  { id: 'all', label: 'All Transactions' },
                  { id: 'credits', label: 'Credits (+₹)' },
                  { id: 'debits', label: 'Debits (−₹)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setWalletFlowFilter(f.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    walletFlowFilter === f.id
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search wallet history"
                value={walletSearch}
                onChange={(e) => setWalletSearch(e.target.value)}
                placeholder="Search user, note, staff..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26]"
              />
            </div>
          </div>

          {filteredWalletTransactions.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
              <EmptyState
                title="No wallet transactions yet"
                description="Every balance credit, cashback, refund, or deduction will be recorded here automatically."
              />
            </div>
          ) : (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] divide-y divide-stone-100 dark:divide-stone-800">
              {filteredWalletTransactions.map((tx) => {
                const isDebit = tx.type === 'debit';
                return (
                  <div
                    key={tx.id}
                    data-testid={`wallet-ledger-row-${tx.id}`}
                    className="p-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isDebit
                            ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isDebit ? (
                          <ArrowUpRight className="w-4 h-4" />
                        ) : (
                          <ArrowDownLeft className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          <button
                            type="button"
                            onClick={() => openCustomerActivityByRecord(tx)}
                            className="text-amber-800 dark:text-amber-400 hover:underline"
                          >
                            {tx.customerName}
                          </button>
                          <span className="font-normal text-xs text-stone-500 ml-1.5">
                            · {tx.description}
                          </span>
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                          <span className="capitalize font-medium">{tx.type}</span> · By{' '}
                          {tx.performedByName} · {formatDateTime(tx.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono-num tabular-nums text-sm font-bold ${
                          isDebit
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isDebit ? '−' : '+'}
                        {formatInr(tx.amountInr)}
                      </div>
                      <div className="font-mono-num tabular-nums text-[11px] text-stone-500 dark:text-stone-400">
                        Bal {formatInr(tx.balanceAfterInr)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : tab === 'coupons' ? (
        coupons.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
            <EmptyState
              title="No promotional coupons yet"
              description="Create your first festive or first-order discount coupon to boost repeat dining."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {coupons.map((c) => (
              <div
                key={c.id}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-base font-bold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1.5">
                      <Tag className="w-4 h-4" />
                      {c.code}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        c.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-400'
                      }`}
                    >
                      {c.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="text-sm font-medium mt-1.5">{c.title}</div>
                  <div className="text-xs text-stone-500 mt-1">
                    {c.discountType === 'percentage'
                      ? `${c.discountValue}% off (up to ${formatInr(c.maxDiscountInr)})`
                      : `${formatInr(c.discountValue)} flat off`}{' '}
                    · Min {formatInr(c.minOrderInr)}
                  </div>
                </div>
                <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs">
                  <span className="font-mono-num text-stone-500">
                    Used {c.usageCount}/{c.usageLimit} · Exp {c.expiresAt}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleCoupon(c.id)}
                    className="font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    {c.isActive ? 'Pause' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <section data-testid="owner-feedback-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Showing {filteredFeedback.length}{' '}
              {filteredFeedback.length === 1 ? 'review' : 'reviews'}{' '}
              {selectedCustomer ? `from ${selectedCustomer.fullName}` : 'across all users'}
            </div>
            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search feedback"
                value={feedbackSearch}
                onChange={(e) => setFeedbackSearch(e.target.value)}
                placeholder="Search user, order #, comment..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26]"
              />
            </div>
          </div>

          {filteredFeedback.length === 0 ? (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8">
              <EmptyState
                title="No dining reviews found"
                description={
                  selectedCustomer
                    ? `${selectedCustomer.fullName} has not submitted any feedback yet.`
                    : 'Verified customer ratings submitted after orders will appear here.'
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFeedback.map((fb) => (
                <div
                  key={fb.id}
                  data-testid={`owner-feedback-card-${fb.id}`}
                  className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openCustomerActivityByRecord(fb)}
                        className="font-semibold text-sm text-amber-800 dark:text-amber-400 hover:underline inline-flex items-center gap-1.5"
                      >
                        <UserIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{fb.customerName}</span>
                      </button>
                      {(fb.customerPhone || fb.orderNumber) && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {[fb.customerPhone, fb.orderNumber].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-600 shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      {fb.rating}.0 / 5
                    </span>
                  </div>
                  {fb.comment && (
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                      {fb.comment}
                    </p>
                  )}
                  <div className="text-xs text-stone-400 pt-1 border-t border-stone-100 dark:border-stone-800">
                    Food {fb.foodRating}/5 · Service {fb.serviceRating}/5 ·{' '}
                    {new Date(fb.createdAt).toLocaleDateString('en-IN')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 1. Dedicated View Details Only Modal (Read-Only User Details, Nothing Else) */}
      <UserDetailsOnlyModal
        customer={detailsCustomer}
        onClose={() => setDetailsCustomer(null)}
      />

      {/* 2. Dedicated Update Balance Only Modal (Wallet Balance Adjustment, No New Balance preview) */}
      <UpdateWalletBalanceModal
        customer={balanceCustomer}
        onClose={() => setBalanceCustomer(null)}
      />

      {/* 3. Direct Complaint Control & Reply Modal */}
      <ComplaintControlModal
        complaint={activeComplaint}
        onClose={() => setActiveComplaint(null)}
      />

      {/* 4. Dedicated Per-User Activity Modal (Orders, Complaints, Wallet, Feedback for 1 User) */}
      <UserActivityModal
        customer={activityCustomer}
        orders={orders}
        complaints={complaints}
        walletTransactions={walletTransactions}
        feedback={feedback}
        onManageComplaint={(cmp) => setActiveComplaint(cmp)}
        onClose={() => setActivityCustomer(null)}
      />

      {/* Promotional Coupon Modal */}
      <ModalDialog
        open={couponModal}
        onClose={() => setCouponModal(false)}
        title="Create Promotional Coupon"
      >
        <form onSubmit={handleCreateCoupon} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-code" className="block text-xs font-medium mb-1">
                Coupon Code
              </label>
              <input
                id="c-code"
                required
                value={cCode}
                onChange={(e) => setCCode(e.target.value.toUpperCase())}
                placeholder="DIWALI20"
                className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>
            <div>
              <label htmlFor="c-type" className="block text-xs font-medium mb-1">
                Discount Type
              </label>
              <select
                id="c-type"
                value={cType}
                onChange={(e) => setCType(e.target.value as typeof cType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed INR (₹)</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="c-title" className="block text-xs font-medium mb-1">
              Campaign Title
            </label>
            <input
              id="c-title"
              required
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="20% Off Festive Family Dining"
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="c-val" className="block text-xs font-medium mb-1">
                Value
              </label>
              <input
                id="c-val"
                type="number"
                required
                value={cVal}
                onChange={(e) => setCVal(e.target.value)}
                className="w-full px-2.5 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>
            <div>
              <label htmlFor="c-min" className="block text-xs font-medium mb-1">
                Min Order (₹)
              </label>
              <input
                id="c-min"
                type="number"
                required
                value={cMin}
                onChange={(e) => setCMin(e.target.value)}
                className="w-full px-2.5 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>
            <div>
              <label htmlFor="c-max" className="block text-xs font-medium mb-1">
                Max Cap (₹)
              </label>
              <input
                id="c-max"
                type="number"
                required
                value={cMax}
                onChange={(e) => setCMax(e.target.value)}
                className="w-full px-2.5 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>
          </div>
          <div>
            <label htmlFor="c-exp" className="block text-xs font-medium mb-1">
              Expiry Date
            </label>
            <input
              id="c-exp"
              type="date"
              required
              value={cExp}
              onChange={(e) => setCExp(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
          >
            Publish Coupon
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
