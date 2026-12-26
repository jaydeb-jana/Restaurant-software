import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Crown,
  Eye,
  IndianRupee,
  Lock,
  MessageSquareWarning,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Tag,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr } from '../lib/restaurant-engine';
import { CustomSelect } from '../components/ui/CustomSelect';
import {
  buildPerUserActivityCounts,
  filterOwnerComplaints,
  filterUsersByDateAndDining,
  isSafeCustomerAvatarUrl,
  matchesSelectedCustomer,
  summarizeCustomerDirectory,
  type ComplaintStatusValue,
  type CustomerDirectorySummary,
  type OwnerComplaintItem,
} from '../lib/customer-directory';
import { useAppStore } from '../store/useAppStore';
import {
  EmptyState,
  ModalDialog,
  PageHeader,
} from '../components/ui/Primitives';
import { SkeletonTable } from '../components/ui/Skeletons';
import {
  CUSTOMER_RANK_OPTIONS,
  normalizeCustomerRank,
  type CustomerRankId,
} from '../lib/customer-ranking';
import {
  ComplaintControlModal,
  CustomerAccessBadge,
  CustomerAccessControlModal,
  CustomerRankBadge,
  CustomerRankingModal,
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
  const navigate = useNavigate();
  const { tab: routeTab } = useParams<{ tab?: string }>();
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();

  const tab: OwnerDirectoryTab =
    routeTab === 'complaints' ||
    routeTab === 'feedback' ||
    routeTab === 'coupons'
      ? routeTab
      : routeTab === 'wallet' || routeTab === 'wallet_history'
      ? 'wallet_history'
      : 'users';

  function setTab(next: OwnerDirectoryTab) {
    if (next === tab) return;
    if (next === 'users') {
      navigate('/crm');
    } else if (next === 'wallet_history') {
      navigate('/crm/wallet');
    } else {
      navigate(`/crm/${next}`);
    }
  }

  // Users Registration & Dining Time-Period Filters
  const [userSearch, setUserSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<'all' | CustomerRankId>('all');
  // Complaints filters
  const [complaintSearch, setComplaintSearch] = useState('');
  const [complaintStatusFilter, setComplaintStatusFilter] = useState<'all' | ComplaintStatusValue>(
    'all'
  );

  // Wallet History & Feedback filters
  const [walletSearch, setWalletSearch] = useState('');
  const [walletFlowFilter, setWalletFlowFilter] = useState<'all' | 'credits' | 'debits'>('all');
  const [feedbackSearch, setFeedbackSearch] = useState('');

  // Dedicated focused modals (strictly single-purpose!)
  const [detailsCustomer, setDetailsCustomer] = useState<CustomerRecord | null>(null);
  const [rankCustomer, setRankCustomer] = useState<CustomerRecord | null>(null);
  const [balanceCustomer, setBalanceCustomer] = useState<CustomerRecord | null>(null);
  const [activityCustomer, setActivityCustomer] = useState<CustomerRecord | null>(null);
  const [accessModalState, setAccessModalState] = useState<{
    customer: CustomerRecord;
    mode: 'block' | 'suspend';
  } | null>(null);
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
  const [cMaxCap, setCMaxCap] = useState('250');
  const [cUsageMode, setCUsageMode] = useState<'once' | 'multiple'>('once');
  const [cPerUserCount, setCPerUserCount] = useState('');
  const [cRewardMode, setCRewardMode] = useState<'direct_discount' | 'wallet_cashback'>('direct_discount');
  const [cExp, setCExp] = useState('2027-06-30');
  const [couponError, setCouponError] = useState('');
  const [creatingCoupon, setCreatingCoupon] = useState(false);

  const { data, isLoading } = useQuery<CrmResponse>({
    queryKey: ['crm', activeTenantId],
    queryFn: () => apiFetch('/api/crm'),
  });

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    if (creatingCoupon) return;
    setCouponError('');

    const cleanCode = cCode.trim().replace(/\s+/g, '').toUpperCase();
    const cleanTitle = cTitle.trim();
    const numericVal = Number(cVal);
    const parsedMin = cMin.trim() === '' ? 0 : Number(cMin);
    const parsedMaxCap = cMaxCap.trim() === '' ? 0 : Number(cMaxCap);

    if (cleanCode.length < 2) {
      setCouponError('Please enter a coupon code (at least 2 characters).');
      return;
    }
    if (cleanTitle.length < 2) {
      setCouponError('Please enter a campaign title (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      setCouponError('Discount value must be greater than 0.');
      return;
    }
    if (cType === 'percentage' && numericVal > 100) {
      setCouponError('Percentage discount cannot exceed 100%.');
      return;
    }
    if (!Number.isFinite(parsedMin) || parsedMin < 0) {
      setCouponError('Min Order (₹) cannot be negative.');
      return;
    }
    if (cType === 'percentage' && (!Number.isFinite(parsedMaxCap) || parsedMaxCap < 0)) {
      setCouponError('Max Cap (₹) cannot be negative.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cExp)) {
      setCouponError('Please pick a valid expiry date.');
      return;
    }

    const perUserLimit =
      cUsageMode === 'once'
        ? 1
        : cPerUserCount.trim() === ''
        ? 0
        : Math.max(2, Math.floor(Number(cPerUserCount) || 2));

    setCreatingCoupon(true);
    try {
      const created = await apiFetch<CouponRecord>('/api/crm/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: cleanCode,
          title: cleanTitle,
          discountType: cType,
          discountValue: numericVal,
          minOrderInr: parsedMin,
          maxOrderInr: null,
          maxDiscountInr: cType === 'percentage' ? parsedMaxCap : 0,
          perUserLimit,
          rewardMode: cRewardMode,
          expiresAt: cExp,
        }),
      });
      queryClient.setQueryData<CrmResponse>(['crm', activeTenantId], (prev) =>
        prev
          ? {
              ...prev,
              coupons: [created, ...prev.coupons.filter((x) => x.id !== created.id)],
            }
          : prev
      );
      queryClient.invalidateQueries({ queryKey: ['crm'] });
      setCouponModal(false);
      setCCode('');
      setCTitle('');
      setCPerUserCount('');
      setCUsageMode('once');
      setCRewardMode('direct_discount');
      setCouponError('');
      setTab('coupons');
      addToast({ type: 'success', title: `Coupon ${created.code} published` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create coupon.';
      setCouponError(msg);
      addToast({ type: 'error', title: msg });
    } finally {
      setCreatingCoupon(false);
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

  const openComplaintsCount = useMemo(
    () => complaints.filter((c) => c.status !== 'resolved').length,
    [complaints]
  );

  const rankCounts = useMemo(() => {
    const counts: Record<CustomerRankId, number> = { vip: 0, premium: 0, good: 0, regular: 0 };
    for (const c of customers) {
      counts[normalizeCustomerRank(c.membershipTier)] += 1;
    }
    return counts;
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const base = filterUsersByDateAndDining(customers, {
      target: 'registered',
      period: 'all',
      search: userSearch,
    });
    if (rankFilter === 'all') return base;
    return base.filter((c) => normalizeCustomerRank(c.membershipTier) === rankFilter);
  }, [customers, userSearch, rankFilter]);

  const scopedComplaints = complaints;

  const filteredComplaints = useMemo(
    () =>
      filterOwnerComplaints(scopedComplaints, {
        status: complaintStatusFilter,
        search: complaintSearch,
      }),
    [scopedComplaints, complaintStatusFilter, complaintSearch]
  );

  const filteredWalletTransactions = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    return walletTransactions.filter((tx) => {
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
  }, [walletTransactions, walletSearch, walletFlowFilter]);

  const filteredFeedback = useMemo(() => {
    const q = feedbackSearch.trim().toLowerCase();
    return feedback.filter((fb) => {
      if (!q) return true;
      return (
        fb.customerName.toLowerCase().includes(q) ||
        (fb.customerPhone || '').toLowerCase().includes(q) ||
        (fb.orderNumber || '').toLowerCase().includes(q) ||
        (fb.comment || '').toLowerCase().includes(q)
      );
    });
  }, [feedback, feedbackSearch]);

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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users & Wallets"
        description="Manage customer wallets, inspect read-only user details, resolve complaints, and audit wallet history."
        actions={
          <button
            type="button"
            onClick={() => setCouponModal(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap shadow-xs transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Coupon
          </button>
        }
      />

      {/* Unified Minimal KPI Metric Strip */}
      <section
        data-testid="crm-users-kpi-strip"
        aria-label="Users and wallet metrics"
        className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] grid grid-cols-2 lg:grid-cols-4 overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]"
      >
        <div className="px-5 py-5 border-b lg:border-b-0 border-r border-stone-100 dark:border-stone-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
              Users Added
            </span>
            <span className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <div
            data-testid="kpi-total-users"
            className="font-mono-num tabular-nums text-[28px] leading-tight font-bold tracking-tight text-stone-900 dark:text-stone-100 mt-2"
          >
            {summary.totalUsers}
          </div>
          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span>{summary.verifiedGoogleUsers} verified Google</span>
          </div>
        </div>

        <div className="px-5 py-5 border-b lg:border-b-0 lg:border-r border-stone-100 dark:border-stone-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
              Total Wallet Balance
            </span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-900/50 flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </span>
          </div>
          <div
            data-testid="kpi-total-wallet"
            className="font-mono-num tabular-nums text-[28px] leading-tight font-bold tracking-tight text-amber-800 dark:text-amber-400 mt-2"
          >
            {formatInr(summary.totalWalletBalanceInr)}
          </div>
          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5">
            {summary.usersWithWalletBalance} active{' '}
            {summary.usersWithWalletBalance === 1 ? 'wallet' : 'wallets'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTab('complaints')}
          className="px-5 py-5 text-left border-r border-stone-100 dark:border-stone-800 hover:bg-stone-50/80 dark:hover:bg-stone-900/40 transition-colors group cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-300 transition-colors">
              Open Complaints
            </span>
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                openComplaintsCount > 0
                  ? 'bg-red-50 dark:bg-red-950/50 border border-red-200/70 dark:border-red-900/50'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/40'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  openComplaintsCount > 0
                    ? 'bg-red-500 animate-pulse'
                    : 'bg-emerald-500'
                }`}
              />
            </span>
          </div>
          <div
            data-testid="kpi-open-complaints"
            className={`font-mono-num tabular-nums text-[28px] leading-tight font-bold tracking-tight mt-2 ${
              openComplaintsCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-stone-900 dark:text-stone-100'
            }`}
          >
            {openComplaintsCount}
          </div>
          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5">
            {complaints.length} total filed
          </div>
        </button>

        <div className="px-5 py-5 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
              Lifetime Spend
            </span>
            <span className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 flex items-center justify-center shrink-0">
              <IndianRupee className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="font-mono-num tabular-nums text-[28px] leading-tight font-bold tracking-tight text-stone-900 dark:text-stone-100 mt-2">
            {formatInr(summary.totalLifetimeSpendInr)}
          </div>
          <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5">
            {summary.totalOrders} total orders
          </div>
        </div>
      </section>

      {/* Clean Minimal Underline Tab Bar */}
      <nav
        aria-label="Users and operations sections"
        data-testid="crm-section-nav"
        className="border-b border-stone-200/90 dark:border-stone-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1"
      >
        {tabItems.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`crm-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`relative h-11 px-3.5 inline-flex items-center gap-2 text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'font-semibold text-stone-900 dark:text-stone-100'
                  : 'font-medium text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <span
                className={
                  active ? 'text-amber-700 dark:text-amber-400' : 'text-stone-400 dark:text-stone-500'
                }
              >
                {t.icon}
              </span>
              <span>{t.label}</span>
              {t.alertCount && t.alertCount > 0 ? (
                <span
                  aria-label={`${t.alertCount} open`}
                  className="w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400 shrink-0"
                />
              ) : null}
              <span
                className={`font-mono-num tabular-nums text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                  active
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-900/60 font-semibold'
                    : 'bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 font-medium'
                }`}
              >
                {t.count}
              </span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-amber-700 dark:bg-amber-500"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Main Tab Panel Content */}
      {isLoading || !data ? (
        <SkeletonTable rows={6} />
      ) : tab === 'users' ? (
        <section className="space-y-3.5">
          {/* Minimal Inline User Search & Rank Filter Bar */}
          <div className="space-y-2.5">
            <div
              data-testid="users-search-bar"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="relative flex-1 max-w-md min-w-0">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search users by name, WhatsApp, or email"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name, WhatsApp, email..."
                  className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                />
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {(userSearch.trim() || rankFilter !== 'all') && (
                  <button
                    type="button"
                    data-testid="user-search-clear"
                    onClick={() => {
                      setUserSearch('');
                      setRankFilter('all');
                    }}
                    className="h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}
                {customers.length > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-stone-500">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Read-only details</span>
                  </span>
                )}
              </div>
            </div>

            {customers.length > 0 && (
              <div
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                role="tablist"
                aria-label="Filter users by ranking"
              >
                <button
                  type="button"
                  onClick={() => setRankFilter('all')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    rankFilter === 'all'
                      ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                      : 'bg-white dark:bg-[#181F26] text-stone-600 dark:text-stone-400 border-stone-200/90 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  All ({customers.length})
                </button>
                {CUSTOMER_RANK_OPTIONS.map((opt) => {
                  const active = rankFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`rank-filter-${opt.id}`}
                      onClick={() => setRankFilter(opt.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                        active
                          ? opt.activeCardClass + ' text-stone-900 dark:text-stone-100'
                          : 'bg-white dark:bg-[#181F26] text-stone-600 dark:text-stone-400 border-stone-200/90 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                      }`}
                    >
                      {opt.shortLabel} ({rankCounts[opt.id]})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-col items-center text-center max-w-sm mx-auto">
                <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60 flex items-center justify-center text-stone-400 dark:text-stone-500 mb-3.5">
                  <Users className="w-5 h-5" />
                </div>
                <EmptyState
                  title="No users found"
                  description={
                    customers.length === 0
                      ? 'Users appear automatically when customers sign in via your QR menu or place orders.'
                      : 'Try clearing your search to view all users.'
                  }
                />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
              <div className="px-5 py-3 border-b border-stone-100 dark:border-stone-800/80 bg-stone-50/40 dark:bg-stone-900/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                <span>
                  Showing <strong className="font-semibold text-stone-800 dark:text-stone-200">{filteredCustomers.length}</strong> of{' '}
                  {customers.length} registered {customers.length === 1 ? 'user' : 'users'}
                </span>
                <span className="inline-flex items-center gap-1.5 text-stone-400 dark:text-stone-500">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Details are read-only · Only balance & rank can be updated</span>
                </span>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 text-[11px] uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
                      <th className="py-3 px-5 font-semibold">User</th>
                      <th className="py-3 px-4 font-semibold">Joined & Rank</th>
                      <th className="py-3 px-4 font-semibold text-right">Orders</th>
                      <th className="py-3 px-4 font-semibold text-right">Spend</th>
                      <th className="py-3 px-4 font-semibold text-right">Balance</th>
                      <th className="py-3 px-5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm">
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
                                  className="w-9 h-9 rounded-full object-cover ring-2 ring-stone-200/80 dark:ring-stone-700 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-stone-800 to-stone-950 dark:from-amber-600 dark:to-amber-800 text-white font-display font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                                  {(c.fullName || 'U').charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 flex-wrap">
                                  <span className="truncate">{c.fullName}</span>
                                  {c.isGoogleVerified && (
                                    <CheckCircle2
                                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                                      aria-label="Google Verified"
                                    />
                                  )}
                                  <CustomerAccessBadge customer={c} compact />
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
                              Joined {formatShortDate(c.createdAt)}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <CustomerRankBadge membershipTier={c.membershipTier} compact showRegular />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num tabular-nums text-stone-700 dark:text-stone-300">
                            {c.orderCount}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono-num tabular-nums font-medium text-stone-900 dark:text-stone-100">
                            {formatInr(c.totalSpentInr)}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span
                              data-testid={`crm-user-wallet-${c.id}`}
                              className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50/90 dark:bg-amber-950/45 border border-amber-200/70 dark:border-amber-900/50 font-mono-num tabular-nums text-xs font-bold text-amber-800 dark:text-amber-300"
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
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-stone-200/80 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-stone-400" />
                                <span>Details</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`view-customer-activity-${c.id}`}
                                onClick={() => setActivityCustomer(c)}
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-transparent hover:border-stone-200/80 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Activity className="w-3.5 h-3.5 text-amber-700/80 dark:text-amber-400" />
                                <span>Activity</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`rank-customer-${c.id}`}
                                onClick={() => setRankCustomer(c)}
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-stone-200/80 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-amber-50/70 dark:hover:bg-amber-950/30 hover:border-amber-300 dark:hover:border-amber-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>Rank</span>
                              </button>
                              <button
                                type="button"
                                data-testid={`update-customer-balance-${c.id}`}
                                onClick={() => setBalanceCustomer(c)}
                                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shadow-xs cursor-pointer"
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
                            <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{c.fullName}</span>
                              {c.isGoogleVerified && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              )}
                              <CustomerRankBadge membershipTier={c.membershipTier} compact />
                              <CustomerAccessBadge customer={c} compact />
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
                          onClick={() => setRankCustomer(c)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100"
                        >
                          <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Set Rank</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBalanceCustomer(c)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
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
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              />
            </div>
          </div>

          {filteredComplaints.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-col items-center text-center max-w-sm mx-auto">
                <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60 flex items-center justify-center text-stone-400 dark:text-stone-500 mb-3.5">
                  <MessageSquareWarning className="w-5 h-5" />
                </div>
                <EmptyState
                  title="No complaints in this view"
                  description="When customers submit a complaint from their QR account, it appears here immediately so you can manage and resolve it."
                />
              </div>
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
                        <div className="mt-2.5 px-3 py-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-xs text-emerald-800 dark:text-emerald-300">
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
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              />
            </div>
          </div>

          {filteredWalletTransactions.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-col items-center text-center max-w-sm mx-auto">
                <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60 flex items-center justify-center text-stone-400 dark:text-stone-500 mb-3.5">
                  <Wallet className="w-5 h-5" />
                </div>
                <EmptyState
                  title="No wallet transactions yet"
                  description="Every balance credit, cashback, refund, or deduction will be recorded here automatically."
                />
              </div>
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
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
            <div className="flex flex-col items-center text-center max-w-sm mx-auto">
              <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60 flex items-center justify-center text-stone-400 dark:text-stone-500 mb-3.5">
                <Tag className="w-5 h-5" />
              </div>
              <EmptyState
                title="No promotional coupons yet"
                description="Create your first festive or first-order discount coupon to boost repeat dining."
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {coupons.map((c) => {
              const isWallet = c.rewardMode === 'wallet_cashback';
              const perUser = Number(c.perUserLimit || 0);
              return (
                <div
                  key={c.id}
                  className="bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-800 hover:border-amber-300/80 dark:hover:border-amber-800/70 hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-sm font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5" />
                        {c.code}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          c.isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-900/50'
                            : 'bg-stone-100 dark:bg-stone-800/70 text-stone-500 dark:text-stone-400 border-stone-200/70 dark:border-stone-700/60'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            c.isActive ? 'bg-emerald-500' : 'bg-stone-400'
                          }`}
                        />
                        {c.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="text-sm font-semibold mt-3 text-stone-900 dark:text-stone-100">
                      {c.title}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 space-y-1">
                      <div>
                        {c.discountType === 'percentage'
                          ? `${c.discountValue}%${
                              c.maxDiscountInr > 0 ? ` up to ${formatInr(c.maxDiscountInr)}` : ''
                            }`
                          : `${formatInr(c.discountValue)} off`}{' '}
                        ·{' '}
                        <span
                          className={
                            isWallet
                              ? 'font-medium text-sky-700 dark:text-sky-400'
                              : 'font-medium text-stone-700 dark:text-stone-300'
                          }
                        >
                          {isWallet ? 'Wallet Cashback' : 'Direct Discount'}
                        </span>
                      </div>
                      <div>
                        <span className="font-mono-num">Min {formatInr(c.minOrderInr)}</span>
                        {' · '}
                        {perUser === 1
                          ? 'Once per user'
                          : perUser > 1
                          ? `${perUser}× per user`
                          : 'Multiple uses'}
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-dashed border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs">
                    <span className="font-mono-num text-stone-500">
                      Used {c.usageCount}/{c.usageLimit} · Exp {c.expiresAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleCoupon(c.id)}
                      className="font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {c.isActive ? 'Pause' : 'Activate'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <section data-testid="owner-feedback-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Showing {filteredFeedback.length}{' '}
              {filteredFeedback.length === 1 ? 'review' : 'reviews'}
            </div>
            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search feedback"
                value={feedbackSearch}
                onChange={(e) => setFeedbackSearch(e.target.value)}
                placeholder="Search user, order #, comment..."
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
              />
            </div>
          </div>

          {filteredFeedback.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 px-6 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
              <div className="flex flex-col items-center text-center max-w-sm mx-auto">
                <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/60 dark:border-stone-700/60 flex items-center justify-center text-stone-400 dark:text-stone-500 mb-3.5">
                  <Star className="w-5 h-5" />
                </div>
                <EmptyState
                  title="No dining reviews found"
                  description="Verified customer ratings submitted after orders will appear here."
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFeedback.map((fb) => (
                <div
                  key={fb.id}
                  data-testid={`owner-feedback-card-${fb.id}`}
                  className="bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-800 hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)] rounded-2xl p-5 space-y-3 transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openCustomerActivityByRecord(fb)}
                        className="font-semibold text-sm text-amber-800 dark:text-amber-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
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
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 font-mono-num text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">
                      <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                      {fb.rating}.0 / 5
                    </span>
                  </div>
                  {fb.comment && (
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                      {fb.comment}
                    </p>
                  )}
                  <div className="text-xs text-stone-500 dark:text-stone-400 pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
                    <span>Food {fb.foodRating}/5 · Service {fb.serviceRating}/5</span>
                    <span className="font-mono-num text-stone-400 dark:text-stone-500">
                      {new Date(fb.createdAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 1. Dedicated View Details Only Modal (Read-Only User Details + Access Controls) */}
      <UserDetailsOnlyModal
        customer={detailsCustomer}
        onClose={() => setDetailsCustomer(null)}
        onOpenAccessModal={(cust, mode) => setAccessModalState({ customer: cust, mode })}
        onAccessUpdated={(upd) =>
          setDetailsCustomer((cur) => (cur && cur.id === upd.id ? { ...cur, ...upd } : cur))
        }
      />

      {/* 1a. Block / Temporary Suspend Access Control Modal */}
      <CustomerAccessControlModal
        customer={accessModalState?.customer || null}
        initialMode={accessModalState?.mode || 'block'}
        onClose={() => setAccessModalState(null)}
        onUpdated={(upd) =>
          setDetailsCustomer((cur) => (cur && cur.id === upd.id ? { ...cur, ...upd } : cur))
        }
      />

      {/* 1b. Dedicated Customer Ranking Modal (VIP above Premium, Good, Regular) */}
      <CustomerRankingModal
        customer={rankCustomer}
        onClose={() => setRankCustomer(null)}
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
        onClose={() => {
          setCouponModal(false);
          setCouponError('');
        }}
        title="Create Promotional Coupon"
      >
        <form onSubmit={handleCreateCoupon} noValidate className="space-y-3.5">
          {couponError && (
            <div
              role="alert"
              data-testid="coupon-form-error"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-800 dark:text-red-300"
            >
              {couponError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="c-code"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                Coupon Code
              </label>
              <input
                id="c-code"
                required
                value={cCode}
                onChange={(e) => setCCode(e.target.value.toUpperCase())}
                placeholder="DIWALI20"
                className="w-full h-10 px-3 font-mono-num text-sm rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
              />
            </div>
            <div>
              <label
                htmlFor="c-type"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                Discount Type
              </label>
              <CustomSelect
                id="c-type"
                ariaLabel="Discount Type"
                value={cType}
                onChange={(val) => setCType(val as typeof cType)}
                options={[
                  { value: 'percentage', label: 'Percentage (%)' },
                  { value: 'fixed', label: 'Fixed Amount (₹)' },
                ]}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="c-title"
              className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
            >
              Campaign Title
            </label>
            <input
              id="c-title"
              required
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="20% Off Festive Family Dining"
              className="w-full h-10 px-3 text-sm rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
            />
          </div>

          {/* Discount Value, Optional Max Cap (for %) & Min Order */}
          <div className={`grid gap-2.5 ${cType === 'percentage' ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <div>
              <label
                htmlFor="c-val"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                {cType === 'percentage' ? 'Discount (%)' : 'Discount (₹)'}
              </label>
              <input
                id="c-val"
                type="number"
                required
                min={1}
                max={cType === 'percentage' ? 100 : undefined}
                value={cVal}
                onChange={(e) => setCVal(e.target.value)}
                placeholder={cType === 'percentage' ? '15' : '100'}
                className="w-full h-10 px-2.5 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
              />
            </div>
            {cType === 'percentage' && (
              <div>
                <label
                  htmlFor="c-max-cap"
                  className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
                >
                  Max Cap (₹)
                </label>
                <input
                  id="c-max-cap"
                  type="number"
                  min={0}
                  value={cMaxCap}
                  onChange={(e) => setCMaxCap(e.target.value)}
                  placeholder="No cap"
                  className="w-full h-10 px-2.5 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
                />
              </div>
            )}
            <div>
              <label
                htmlFor="c-min"
                className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
              >
                Min Order (₹)
              </label>
              <input
                id="c-min"
                type="number"
                required
                min={0}
                value={cMin}
                onChange={(e) => setCMin(e.target.value)}
                placeholder="500"
                className="w-full h-10 px-2.5 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
              />
            </div>
          </div>

          {/* Minimal Hairline Rules Card: Reward & Usage */}
          <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 divide-y divide-stone-200/70 dark:divide-stone-800">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  Reward
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 leading-tight">
                  {cRewardMode === 'wallet_cashback' ? 'Added to wallet' : 'Off the bill'}
                </div>
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-stone-200/70 dark:bg-stone-800 shrink-0">
                <button
                  type="button"
                  data-testid="coupon-reward-direct"
                  onClick={() => setCRewardMode('direct_discount')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                    cRewardMode === 'direct_discount'
                      ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  Direct
                </button>
                <button
                  type="button"
                  data-testid="coupon-reward-wallet"
                  onClick={() => setCRewardMode('wallet_cashback')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                    cRewardMode === 'wallet_cashback'
                      ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  Wallet
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    Usage
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 leading-tight">
                    {cUsageMode === 'once' ? 'Once per user' : 'Repeat uses'}
                  </div>
                </div>
                <div className="inline-flex p-0.5 rounded-lg bg-stone-200/70 dark:bg-stone-800 shrink-0">
                  <button
                    type="button"
                    data-testid="coupon-usage-once"
                    onClick={() => setCUsageMode('once')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                      cUsageMode === 'once'
                        ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    Once
                  </button>
                  <button
                    type="button"
                    data-testid="coupon-usage-multiple"
                    onClick={() => setCUsageMode('multiple')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                      cUsageMode === 'multiple'
                        ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    Multiple
                  </button>
                </div>
              </div>
              {cUsageMode === 'multiple' && (
                <input
                  id="c-per-user-count"
                  type="number"
                  min={2}
                  max={1000}
                  value={cPerUserCount}
                  onChange={(e) => setCPerUserCount(e.target.value)}
                  placeholder="Max uses per user (blank = unlimited)"
                  aria-label="Max uses per user"
                  className="w-full h-9 px-3 text-xs font-mono-num rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                />
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="c-exp"
              className="block text-[11px] font-medium text-stone-500 dark:text-stone-400 mb-1"
            >
              Expiry Date
            </label>
            <input
              id="c-exp"
              type="date"
              required
              value={cExp}
              onChange={(e) => setCExp(e.target.value)}
              className="w-full h-10 px-3 text-sm rounded-lg border border-stone-200 dark:border-stone-700/90 bg-white dark:bg-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={creatingCoupon}
            data-testid="publish-coupon-submit"
            className="w-full h-11 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 disabled:cursor-not-allowed active:scale-[0.99] text-white text-sm font-semibold transition-all mt-1"
          >
            {creatingCoupon ? 'Publishing...' : 'Publish Coupon'}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
