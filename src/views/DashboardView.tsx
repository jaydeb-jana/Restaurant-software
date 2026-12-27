import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Plus,
  ArrowUpRight,
  Users,
  ShoppingBag,
  ClipboardList,
  ChefHat,
  BellRing,
  Grid2x2,
  UtensilsCrossed,
  Blocks,
  Shield,
  TrendingUp,
  Wallet,
  CreditCard,
  Banknote,
  Smartphone,
  Star,
  Clock,
  Receipt,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr } from '../lib/restaurant-engine';
import { formatPaymentStatusLabel } from '../lib/orders-helpers';
import { canAccessRoute, getRoleMeta } from '../lib/team-roles';
import {
  buildDashboardQueryParams,
  formatDateRangeLabel,
  resolvePresetDateRange,
  type DashboardDateRange,
} from '../lib/date-range';
import { useAppStore } from '../store/useAppStore';
import { DashboardDateFilter } from '../components/dashboard/DashboardDateFilter';
import {
  DataPanel,
  PageHeader,
  EmptyState,
} from '../components/ui/Primitives';
import { SkeletonDashboard } from '../components/ui/Skeletons';
import type { OrderRecord } from '../types/restaurant';

interface DashboardResponse {
  kpis: {
    todayRevenueInr: number;
    periodRevenueInr: number;
    totalExpensesInr: number;
    netOperatingMarginInr: number;
    todayOrdersCount: number;
    totalOrdersCount: number;
    activeOrdersCount: number;
    pendingKitchenCount: number;
    completedOrdersCount: number;
    cancelledOrdersCount: number;
    avgOrderValueInr: number;
    totalTablesCount: number;
    occupiedTablesCount: number;
    cleaningTablesCount: number;
    occupancyRatePercent: number;
    lowStockCount: number;
    pendingTasksCount: number;
    upcomingReservationsCount: number;
    repeatCustomerPercent: number;
    totalCustomersCount?: number;
    totalCustomerWalletInr?: number;
    avgRating: number;
  };
  salesTrend: Array<{ date: string; revenueInr: number; orders: number }>;
  paymentBreakdown: Array<{ method: string; amountInr: number }>;
  orderTypeBreakdown: Array<{ type: string; count: number; revenueInr: number }>;
  popularItems: Array<{ name: string; quantity: number; revenueInr: number }>;
  branchPerformance: Array<{
    branchId: number;
    branchName: string;
    city: string;
    orders: number;
    revenueInr: number;
    occupancyPercent: number;
  }>;
  recentOrders: OrderRecord[];
}

function getPaymentBarColor(method: string): { bar: string; icon: typeof Smartphone } {
  const m = method.toUpperCase();
  if (m.includes('UPI')) return { bar: 'bg-emerald-600 dark:bg-emerald-500', icon: Smartphone };
  if (m.includes('CARD')) return { bar: 'bg-indigo-600 dark:bg-indigo-500', icon: CreditCard };
  if (m.includes('CASH')) return { bar: 'bg-amber-600 dark:bg-amber-500', icon: Banknote };
  if (m.includes('WALLET')) return { bar: 'bg-violet-600 dark:bg-violet-500', icon: Wallet };
  return { bar: 'bg-stone-600 dark:bg-stone-400', icon: Receipt };
}

function getOrderStatusPill(status: string): string {
  const s = status.toLowerCase();
  if (s === 'completed' || s === 'served' || s === 'paid') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900/70';
  }
  if (s === 'cancelled' || s === 'rejected') {
    return 'bg-red-50 text-red-700 border-red-200/80 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/70';
  }
  if (s === 'preparing' || s === 'pending' || s === 'accepted' || s === 'ready') {
    return 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/70';
  }
  return 'bg-stone-100 text-stone-700 border-stone-200/80 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';
}

function getPaymentStatusPill(status: string): string {
  const s = status.toLowerCase();
  if (s === 'paid') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (s === 'refunded') {
    return 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300';
  }
  return 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
}

function formatCompactYAxis(value: number): string {
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k`;
  return `₹${value}`;
}

function formatShortChartDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function DashboardView({
  userRole = 'owner',
  userPermissions,
  userName,
}: {
  userRole?: string;
  userPermissions?: string[] | null;
  userName?: string;
}) {
  const navigate = useNavigate();
  const { activeTenantId, activeBranchId } = useAppStore();
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    resolvePresetDateRange('today')
  );
  const [chartStyle, setChartStyle] = useState<'auto' | 'area' | 'bar'>('auto');

  const rangeLabel = formatDateRangeLabel(dateRange);
  const isTodaySelected = dateRange.preset === 'today';

  const roleMeta = getRoleMeta(userRole);
  const canOpenPos = canAccessRoute(userRole, '/pos', userPermissions);
  const canOpenOrders = canAccessRoute(userRole, '/orders', userPermissions);
  const canOpenCrm = canAccessRoute(userRole, '/crm', userPermissions);
  const canOpenMenu = canAccessRoute(userRole, '/menu', userPermissions);

  const quickActions = [
    { to: '/pos', label: 'POS Billing', icon: ShoppingBag },
    { to: '/orders', label: 'Live Orders', icon: ClipboardList },
    { to: '/kds', label: 'Kitchen Display', icon: ChefHat },
    { to: '/waiter', label: 'Waiter Service', icon: BellRing },
    { to: '/tables', label: 'Tables & Areas', icon: Grid2x2 },
    { to: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
    { to: '/crm', label: 'Users & Wallets', icon: Users },
    { to: '/integrations', label: 'Integrations', icon: Blocks },
    { to: '/settings/team', label: 'Team & Roles', icon: Shield },
  ].filter((item) => canAccessRoute(userRole, item.to, userPermissions));

  const { data, isLoading, error } = useQuery<DashboardResponse>({
    queryKey: [
      'dashboard',
      activeTenantId,
      activeBranchId,
      dateRange.preset,
      dateRange.startDate,
      dateRange.endDate,
    ],
    queryFn: () => {
      const params = buildDashboardQueryParams(dateRange, activeBranchId);
      return apiFetch(`/api/dashboard?${params.toString()}`);
    },
  });

  const paymentTotalInr = useMemo(() => {
    if (!data?.paymentBreakdown?.length) return 0;
    return data.paymentBreakdown.reduce((sum, p) => sum + (Number(p.amountInr) || 0), 0);
  }, [data?.paymentBreakdown]);

  const maxDishRevenue = useMemo(() => {
    if (!data?.popularItems?.length) return 1;
    return Math.max(1, ...data.popularItems.map((i) => Number(i.revenueInr) || 0));
  }, [data?.popularItems]);

  const trendSummary = useMemo(() => {
    const rows = data?.salesTrend || [];
    if (!rows.length) return { total: 0, peak: 0, avg: 0, orders: 0 };
    const total = rows.reduce((s, r) => s + (Number(r.revenueInr) || 0), 0);
    return {
      total,
      peak: Math.max(...rows.map((r) => Number(r.revenueInr) || 0)),
      avg: Math.round(total / rows.length),
      orders: rows.reduce((s, r) => s + (Number(r.orders) || 0), 0),
    };
  }, [data?.salesTrend]);

  const effectiveChartMode: 'area' | 'bar' =
    chartStyle === 'auto'
      ? (data?.salesTrend?.length || 0) <= 3
        ? 'bar'
        : 'area'
      : chartStyle;

  const orderWord = (count: number) => (count === 1 ? 'order' : 'orders');

  return (
    <div className="space-y-5 sm:space-y-6 pb-4">
      <PageHeader
        title="Operations Overview"
        description={
          userName
            ? `Welcome back, ${userName.split(' ')[0]} · Live revenue, floor occupancy, kitchen flow, and top dishes.`
            : 'Real-time revenue, live dining room occupancy, kitchen throughput, and top-selling dishes.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <DashboardDateFilter value={dateRange} onChange={setDateRange} />
            {canOpenPos && (
              <button
                type="button"
                onClick={() => navigate('/pos')}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shadow-sm transition-all active:scale-[0.98] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New POS Order</span>
              </button>
            )}
          </div>
        }
      />

      {/* Role Workspace Quick-Access Bar */}
      {quickActions.length > 0 && (
        <div
          data-testid="dashboard-role-quick-actions"
          className="rounded-2xl border border-stone-200/80 dark:border-stone-800/90 bg-white dark:bg-[#181F26] px-3.5 sm:px-4 py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
        >
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
            >
              <Shield className="w-3 h-3 shrink-0" />
              <span>{roleMeta.label}</span>
            </span>
            <span className="text-[11.5px] font-medium text-stone-500 dark:text-stone-400">
              Quick Access
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:flex-wrap pb-0.5 lg:pb-0">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-stone-200/80 dark:border-stone-700/80 bg-stone-50/70 dark:bg-stone-900/50 hover:border-amber-600/50 hover:bg-amber-50/70 dark:hover:bg-amber-950/30 hover:text-amber-800 dark:hover:text-amber-300 text-xs font-medium text-stone-700 dark:text-stone-200 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
                >
                  <Icon className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          Unable to load operational metrics. Please refresh or check database connectivity.
        </div>
      )}

      {isLoading || !data ? (
        <SkeletonDashboard />
      ) : (
        <>
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
            {/* Revenue Card */}
            <div className="relative overflow-hidden rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-white dark:bg-[#181F26] p-4 sm:p-5 shadow-[0_1px_3px_rgba(28,25,23,0.04)] hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400 truncate">
                    {isTodaySelected ? "Today's Revenue" : `Revenue (${rangeLabel})`}
                  </div>
                  <div className="mt-2 font-mono-num text-2xl sm:text-[26px] font-bold tracking-tight text-emerald-700 dark:text-emerald-400 leading-none">
                    {formatInr(isTodaySelected ? data.kpis.todayRevenueInr : data.kpis.periodRevenueInr)}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4.5 h-4.5" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 text-[11.5px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {isTodaySelected
                  ? `AOV ${formatInr(data.kpis.avgOrderValueInr)} · ${data.kpis.totalOrdersCount} ${orderWord(data.kpis.totalOrdersCount)}`
                  : `Today: ${formatInr(data.kpis.todayRevenueInr)} · AOV ${formatInr(data.kpis.avgOrderValueInr)}`}
              </div>
            </div>

            {/* Active Orders Card */}
            <div className="relative overflow-hidden rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5 shadow-[0_1px_3px_rgba(28,25,23,0.04)] hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400 truncate">
                    Active Orders &amp; Kitchen
                  </div>
                  <div
                    className={`mt-2 font-mono-num text-2xl sm:text-[26px] font-bold tracking-tight leading-none ${
                      data.kpis.pendingKitchenCount > 4
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                  >
                    {data.kpis.activeOrdersCount}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ChefHat className="w-4.5 h-4.5" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 text-[11.5px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.kpis.pendingKitchenCount} kitchen · {data.kpis.completedOrdersCount} done · {data.kpis.cancelledOrdersCount} cancelled
              </div>
            </div>

            {/* Occupancy Card */}
            <div className="relative overflow-hidden rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5 shadow-[0_1px_3px_rgba(28,25,23,0.04)] hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400 truncate">
                    Floor Occupancy
                  </div>
                  <div className="mt-2 font-mono-num text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100 leading-none">
                    {data.kpis.occupancyRatePercent}%
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Grid2x2 className="w-4.5 h-4.5" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-600 dark:bg-sky-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, data.kpis.occupancyRatePercent))}%` }}
                  />
                </div>
                <div className="text-[11.5px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                  {data.kpis.occupiedTablesCount}/{data.kpis.totalTablesCount} occupied · {data.kpis.cleaningTablesCount} cleaning
                </div>
              </div>
            </div>

            {/* AOV Card */}
            <div className="relative overflow-hidden rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5 shadow-[0_1px_3px_rgba(28,25,23,0.04)] hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400 truncate">
                    Average Order Value
                  </div>
                  <div className="mt-2 font-mono-num text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100 leading-none">
                    {formatInr(data.kpis.avgOrderValueInr)}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200/80 dark:border-violet-800/60 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Receipt className="w-4.5 h-4.5" />
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 text-[11.5px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {isTodaySelected
                  ? `${data.kpis.todayOrdersCount} ${orderWord(data.kpis.todayOrdersCount)} today`
                  : `${data.kpis.totalOrdersCount} ${orderWord(data.kpis.totalOrdersCount)} in ${rangeLabel}`}
              </div>
            </div>
          </div>

          {/* Registered Users & Wallets Banner */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800/90 bg-white dark:bg-[#181F26] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  <span className="font-mono-num">{data.kpis.totalCustomersCount ?? 0}</span>{' '}
                  Registered {(data.kpis.totalCustomersCount ?? 0) === 1 ? 'User' : 'Users'}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>
                    Wallet balance:{' '}
                    <strong className="font-mono-num text-amber-800 dark:text-amber-400">
                      {formatInr(data.kpis.totalCustomerWalletInr ?? 0)}
                    </strong>
                  </span>
                  <span className="text-stone-300 dark:text-stone-700">•</span>
                  <span>
                    Repeat guests{' '}
                    <strong className="font-mono-num text-stone-700 dark:text-stone-300">
                      {data.kpis.repeatCustomerPercent}%
                    </strong>
                  </span>
                </div>
              </div>
            </div>
            {canOpenCrm && (
              <button
                type="button"
                onClick={() => navigate('/crm')}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-amber-600/60 hover:bg-amber-50/50 dark:hover:bg-amber-950/20 hover:text-amber-800 dark:hover:text-amber-300 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap transition-all shrink-0"
              >
                <span>View Users &amp; Wallets</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Analytics Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
            <DataPanel
              title="Revenue Trend"
              subtitle={
                isTodaySelected
                  ? 'Recorded order revenue for today'
                  : `Recorded order revenue · ${rangeLabel}`
              }
              className="xl:col-span-8"
              action={
                data.salesTrend.length > 0 ? (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200/80 dark:border-stone-700/80 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setChartStyle('bar')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        effectiveChartMode === 'bar'
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      Bars
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartStyle('area')}
                      className={`px-2.5 py-1 rounded-md transition-all ${
                        effectiveChartMode === 'area'
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                      }`}
                    >
                      Area
                    </button>
                  </div>
                ) : undefined
              }
            >
              {data.salesTrend.length === 0 ? (
                <EmptyState
                  title="No orders recorded in this window"
                  description="Create an order via POS or Customer QR Menu to see live revenue trends."
                />
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl bg-stone-50/90 dark:bg-stone-900/50 border border-stone-100 dark:border-stone-800 px-3 py-2">
                      <div className="text-[10.5px] font-medium text-stone-500">Total</div>
                      <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                        {formatInr(trendSummary.total)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-stone-50/90 dark:bg-stone-900/50 border border-stone-100 dark:border-stone-800 px-3 py-2">
                      <div className="text-[10.5px] font-medium text-stone-500">Average</div>
                      <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                        {formatInr(trendSummary.avg)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200/60 dark:border-amber-900/50 px-3 py-2">
                      <div className="text-[10.5px] font-medium text-amber-700/80 dark:text-amber-400/80">Peak</div>
                      <div className="font-mono-num text-sm font-bold text-amber-800 dark:text-amber-300 mt-0.5 truncate">
                        {formatInr(trendSummary.peak)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-stone-50/90 dark:bg-stone-900/50 border border-stone-100 dark:border-stone-800 px-3 py-2">
                      <div className="text-[10.5px] font-medium text-stone-500">Orders</div>
                      <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                        {trendSummary.orders}
                      </div>
                    </div>
                  </div>

                  <div className="h-60 sm:h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {effectiveChartMode === 'bar' ? (
                        <BarChart
                          data={data.salesTrend}
                          margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                          barCategoryGap={data.salesTrend.length <= 3 ? '12%' : '24%'}
                        >
                          <defs>
                            <linearGradient id="dashboardBarGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#D97706" stopOpacity={1} />
                              <stop offset="100%" stopColor="#B45309" stopOpacity={0.85} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,113,108,0.14)" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatShortChartDate}
                            tick={{ fontSize: 11, fill: '#78716C', fontWeight: 500 }}
                            axisLine={false}
                            tickLine={false}
                            padding={{ left: 20, right: 20 }}
                            dy={6}
                          />
                          <YAxis
                            tickFormatter={formatCompactYAxis}
                            tick={{ fontSize: 11, fill: '#78716C' }}
                            axisLine={false}
                            tickLine={false}
                            width={56}
                          />
                          <Tooltip
                            shared
                            trigger="hover"
                            isAnimationActive={false}
                            cursor={{ fill: 'rgba(180,83,9,0.08)', radius: 8 }}
                            content={({ active, payload, label }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload as { revenueInr: number; orders: number };
                              return (
                                <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141A21] px-3.5 py-2.5 shadow-lg text-xs space-y-1">
                                  <div className="font-semibold text-stone-500 dark:text-stone-400">
                                    {formatShortChartDate(String(label))}
                                  </div>
                                  <div className="font-bold font-mono-num text-sm text-stone-900 dark:text-stone-100">
                                    {formatInr(Number(row.revenueInr) || 0)}
                                  </div>
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                                    {row.orders} {orderWord(row.orders)}
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Bar
                            dataKey="revenueInr"
                            fill="url(#dashboardBarGrad)"
                            radius={[10, 10, 2, 2]}
                            maxBarSize={data.salesTrend.length <= 3 ? 110 : 56}
                          />
                        </BarChart>
                      ) : (
                        <AreaChart data={data.salesTrend} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                          <defs>
                            <linearGradient id="dashboardRevGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#B45309" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#B45309" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,113,108,0.14)" vertical={false} />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatShortChartDate}
                            tick={{ fontSize: 11, fill: '#78716C', fontWeight: 500 }}
                            axisLine={false}
                            tickLine={false}
                            padding={{ left: 16, right: 16 }}
                            dy={6}
                          />
                          <YAxis
                            tickFormatter={formatCompactYAxis}
                            tick={{ fontSize: 11, fill: '#78716C' }}
                            axisLine={false}
                            tickLine={false}
                            width={56}
                          />
                          <Tooltip
                            shared
                            trigger="hover"
                            isAnimationActive={false}
                            cursor={{ stroke: '#B45309', strokeWidth: 1, strokeDasharray: '4 4' }}
                            content={({ active, payload, label }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload as { revenueInr: number; orders: number };
                              return (
                                <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#141A21] px-3.5 py-2.5 shadow-lg text-xs space-y-1">
                                  <div className="font-semibold text-stone-500 dark:text-stone-400">
                                    {formatShortChartDate(String(label))}
                                  </div>
                                  <div className="font-bold font-mono-num text-sm text-stone-900 dark:text-stone-100">
                                    {formatInr(Number(row.revenueInr) || 0)}
                                  </div>
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                                    {row.orders} {orderWord(row.orders)}
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="revenueInr"
                            stroke="#B45309"
                            strokeWidth={2.5}
                            fill="url(#dashboardRevGrad)"
                            activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2, fill: '#B45309' }}
                            dot={{ r: data.salesTrend.length <= 2 ? 4 : 0, fill: '#B45309', stroke: '#fff', strokeWidth: 2 }}
                          />
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </DataPanel>

            <DataPanel
              title="Payment & Channel Split"
              subtitle="Verified completed settlements"
              className="xl:col-span-4"
            >
              <div className="space-y-5">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-3">
                    By Payment Method
                  </div>
                  {data.paymentBreakdown.length === 0 ? (
                    <p className="text-xs text-stone-500">No settlements yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.paymentBreakdown.map((pm) => {
                        const denom = paymentTotalInr > 0 ? paymentTotalInr : data.kpis.periodRevenueInr;
                        const pct = denom > 0 ? Math.round((pm.amountInr / denom) * 100) : 0;
                        const { bar, icon: PayIcon } = getPaymentBarColor(pm.method);
                        return (
                          <div key={pm.method} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800 dark:text-stone-200">
                                <PayIcon className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                <span>{pm.method}</span>
                              </span>
                              <span className="font-mono-num text-stone-700 dark:text-stone-300 shrink-0">
                                <strong>{formatInr(pm.amountInr)}</strong>{' '}
                                <span className="text-stone-400">· {pct}%</span>
                              </span>
                            </div>
                            <div className="h-2 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${bar}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-stone-100 dark:border-stone-800">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-2.5">
                    By Order Channel
                  </div>
                  {data.orderTypeBreakdown.length === 0 ? (
                    <p className="text-xs text-stone-500">No channel data yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {data.orderTypeBreakdown.map((ch) => (
                        <div
                          key={ch.type}
                          className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-50/80 dark:bg-stone-900/50 border border-stone-100 dark:border-stone-800/80 text-xs"
                        >
                          <span className="capitalize font-medium text-stone-700 dark:text-stone-300">
                            {ch.type}
                          </span>
                          <span className="font-mono-num text-stone-600 dark:text-stone-400">
                            {ch.count} {orderWord(ch.count)} ·{' '}
                            <strong className="text-stone-900 dark:text-stone-100">
                              {formatInr(ch.revenueInr)}
                            </strong>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-stone-100 dark:border-stone-800 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-stone-50/80 dark:bg-stone-900/40 border border-stone-100 dark:border-stone-800 p-3">
                    <div className="text-[11px] text-stone-500">Repeat Guests</div>
                    <div className="font-mono-num text-lg font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                      {data.kpis.repeatCustomerPercent}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-stone-50/80 dark:bg-stone-900/40 border border-stone-100 dark:border-stone-800 p-3">
                    <div className="text-[11px] text-stone-500">Guest Rating</div>
                    <div className="font-mono-num text-lg font-bold text-stone-900 dark:text-stone-100 mt-0.5 inline-flex items-center gap-1">
                      {data.kpis.avgRating > 0 ? (
                        <>
                          <span>{data.kpis.avgRating}</span>
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        </>
                      ) : (
                        <span className="text-sm font-medium text-stone-400">—</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </DataPanel>
          </div>

          {/* Bottom Split: Best-Selling Dishes + Recent Orders */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
            <DataPanel
              title="Best-Selling Dishes"
              subtitle="Ranked by recorded sales volume"
              className="xl:col-span-4"
              action={
                canOpenMenu ? (
                  <button
                    type="button"
                    onClick={() => navigate('/menu')}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    Menu <ArrowUpRight className="w-3 h-3" />
                  </button>
                ) : undefined
              }
            >
              {data.popularItems.length === 0 ? (
                <p className="text-xs text-stone-500 py-4 text-center">
                  No dish sales recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.popularItems.map((item, idx) => {
                    const pct = Math.max(8, Math.round(((Number(item.revenueInr) || 0) / maxDishRevenue) * 100));
                    return (
                      <div key={item.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg font-mono-num text-[11px] font-bold flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-stone-500 font-mono-num">
                                {item.quantity} portions
                              </div>
                            </div>
                          </div>
                          <div className="text-xs sm:text-[13px] font-bold font-mono-num text-stone-900 dark:text-stone-100 shrink-0">
                            {formatInr(item.revenueInr)}
                          </div>
                        </div>
                        <div className="h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-amber-600/85 dark:bg-amber-500/80 transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </DataPanel>

            <DataPanel
              title="Recent Orders"
              subtitle="Live stream from POS, QR Tables, and Delivery"
              className="xl:col-span-8"
              noPadding
              action={
                canOpenOrders ? (
                  <button
                    type="button"
                    onClick={() => navigate('/orders')}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>View All</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ) : canOpenPos ? (
                  <button
                    type="button"
                    onClick={() => navigate('/pos')}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Open POS
                  </button>
                ) : undefined
              }
            >
              {data.recentOrders.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500">
                  No recent orders yet.
                </div>
              ) : (
                <>
                  {/* Mobile Stacked Cards */}
                  <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
                    {data.recentOrders.map((ord) => (
                      <div
                        key={ord.id}
                        onClick={canOpenOrders ? () => navigate('/orders') : undefined}
                        className={`p-4 space-y-2.5 ${canOpenOrders ? 'active:bg-stone-50 dark:active:bg-stone-900/40' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono-num text-xs font-bold text-stone-900 dark:text-stone-100">
                              #{ord.orderNumber}
                            </div>
                            <div className="text-sm font-semibold text-stone-800 dark:text-stone-200 truncate">
                              {ord.customerName}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100">
                              {formatInr(ord.totalInr)}
                            </div>
                            <div className="text-[11px] text-stone-500 capitalize">
                              {ord.orderType.replace(/_/g, ' ')}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10.5px] font-semibold capitalize ${getOrderStatusPill(ord.status)}`}
                          >
                            {ord.status.replace(/_/g, ' ')}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${getPaymentStatusPill(ord.paymentStatus)}`}
                          >
                            {formatPaymentStatusLabel(ord.paymentStatus)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
                          <th className="py-3 px-5">Order</th>
                          <th className="py-3 px-4">Guest &amp; Channel</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Payment</th>
                          <th className="py-3 px-5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                        {data.recentOrders.map((ord) => (
                          <tr
                            key={ord.id}
                            onClick={canOpenOrders ? () => navigate('/orders') : undefined}
                            className={`hover:bg-stone-50/90 dark:hover:bg-stone-900/40 transition-colors ${
                              canOpenOrders ? 'cursor-pointer' : ''
                            }`}
                          >
                            <td className="py-3.5 px-5 font-mono-num font-bold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-stone-400" />
                                #{ord.orderNumber}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-stone-800 dark:text-stone-200">
                                {ord.customerName}
                              </div>
                              <div className="text-[11px] text-stone-500 capitalize">
                                {ord.orderType.replace(/_/g, ' ')}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${getOrderStatusPill(ord.status)}`}
                              >
                                {ord.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getPaymentStatusPill(ord.paymentStatus)}`}
                              >
                                {formatPaymentStatusLabel(ord.paymentStatus)}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono-num text-[13px] font-bold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              {formatInr(ord.totalInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </DataPanel>
          </div>
        </>
      )}
    </div>
  );
}
