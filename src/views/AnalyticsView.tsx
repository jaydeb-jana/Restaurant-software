import { useMemo, useState } from 'react';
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
  BarChart3,
  Clock,
  CreditCard,
  Download,
  Flame,
  Heart,
  IndianRupee,
  Repeat,
  Search,
  ShoppingBag,
  Table2,
  TrendingUp,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr, rowsToCsv } from '../lib/restaurant-engine';
import {
  buildDashboardQueryParams,
  formatDateRangeLabel,
  resolvePresetDateRange,
  type DashboardDateRange,
} from '../lib/date-range';
import { useAppStore } from '../store/useAppStore';
import { DashboardDateFilter } from '../components/dashboard/DashboardDateFilter';
import { DataPanel, EmptyState, PageHeader } from '../components/ui/Primitives';
import { SkeletonDashboard } from '../components/ui/Skeletons';

interface AnalyticsPayload {
  summary: {
    totalRevenueInr: number;
    collectedRevenueInr: number;
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    avgOrderValueInr: number;
    totalItemsSold: number;
    uniqueCustomers: number;
    repeatCustomers: number;
    repeatRatePercent: number;
    peakHourLabel: string;
    peakHourOrders: number;
    peakDayLabel: string;
    topDishName: string;
    topDishQty: number;
  };
  dailyBreakdown: Array<{
    date: string;
    orders: number;
    completedOrders: number;
    cancelledOrders: number;
    revenueInr: number;
    itemsSold: number;
    uniqueCustomers: number;
    avgOrderValueInr: number;
  }>;
  hourlyDistribution: Array<{ hour: number; label: string; orders: number; revenueInr: number }>;
  weekdayDistribution: Array<{ day: string; orders: number; revenueInr: number }>;
  topDishes: Array<{
    name: string;
    category: string;
    quantity: number;
    revenueInr: number;
    ordersCount: number;
    avgPriceInr: number;
    sharePercent: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    quantity: number;
    revenueInr: number;
    sharePercent: number;
  }>;
  orderTypeBreakdown: Array<{
    type: string;
    count: number;
    revenueInr: number;
    sharePercent: number;
  }>;
  paymentBreakdown: Array<{
    method: string;
    count: number;
    amountInr: number;
    sharePercent: number;
  }>;
  customerFavorites: Array<{
    name: string;
    phone: string;
    ordersCount: number;
    totalSpentInr: number;
    avgOrderValueInr: number;
    favoriteDish: string;
    favoriteDishCount: number;
    favoriteOrderType: string;
    lastOrderAt: string;
  }>;
  tablePerformance: Array<{
    tableNumber: string;
    ordersCount: number;
    revenueInr: number;
    avgOrderValueInr: number;
  }>;
}

type AnalyticsTabId = 'overview' | 'dishes' | 'customers' | 'tables';

function formatShortDay(isoDate: string): string {
  try {
    return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return isoDate;
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function formatCompactInr(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return `₹${val}`;
}

function getInitials(name: string): string {
  const parts = (name || 'G').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'G').slice(0, 2).toUpperCase();
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-700/70 text-[11px] font-bold font-mono-num text-amber-800 dark:text-amber-300 shrink-0">
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-stone-200/80 dark:bg-stone-800 border border-stone-300/80 dark:border-stone-700 text-[11px] font-bold font-mono-num text-stone-700 dark:text-stone-200 shrink-0">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-orange-100/80 dark:bg-orange-950/50 border border-orange-300/70 dark:border-orange-800/70 text-[11px] font-bold font-mono-num text-orange-800 dark:text-orange-300 shrink-0">
        3
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-6 h-6 text-[11px] font-semibold font-mono-num text-stone-400 shrink-0">
      {rank}
    </span>
  );
}

const CHART_TOOLTIP_STYLE = {
  borderRadius: '12px',
  border: '1px solid rgba(214, 211, 209, 0.8)',
  boxShadow: '0 8px 24px -6px rgba(28, 25, 23, 0.14)',
  fontSize: '12px',
  padding: '8px 12px',
};

const AVATAR_TONES = [
  'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
  'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
  'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
  'bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
  'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
];

const BAR_COLORS = [
  'bg-amber-600 dark:bg-amber-500',
  'bg-stone-800 dark:bg-stone-200',
  'bg-emerald-600 dark:bg-emerald-500',
  'bg-sky-600 dark:bg-sky-500',
  'bg-rose-500 dark:bg-rose-400',
];

export function AnalyticsView() {
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    resolvePresetDateRange('last_30_days')
  );
  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('overview');
  const [dishSearch, setDishSearch] = useState('');
  const [dishSort, setDishSort] = useState<'revenue' | 'quantity'>('revenue');
  const [customerSearch, setCustomerSearch] = useState('');

  const rangeLabel = formatDateRangeLabel(dateRange);

  const { data, isLoading, error } = useQuery<AnalyticsPayload>({
    queryKey: [
      'analytics',
      activeTenantId,
      activeBranchId,
      dateRange.preset,
      dateRange.startDate,
      dateRange.endDate,
    ],
    queryFn: () => {
      const params = buildDashboardQueryParams(dateRange, activeBranchId);
      return apiFetch(`/api/analytics?${params.toString()}`);
    },
  });

  const filteredDishes = useMemo(() => {
    const list = data?.topDishes || [];
    const q = dishSearch.trim().toLowerCase();
    const matched = q
      ? list.filter(
          (d) => d.name.toLowerCase().includes(q) || d.category.toLowerCase().includes(q)
        )
      : list;
    return [...matched].sort((a, b) =>
      dishSort === 'quantity' ? b.quantity - a.quantity : b.revenueInr - a.revenueInr
    );
  }, [data?.topDishes, dishSearch, dishSort]);

  const filteredCustomers = useMemo(() => {
    const list = data?.customerFavorites || [];
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.favoriteDish.toLowerCase().includes(q)
    );
  }, [data?.customerFavorites, customerSearch]);

  const activeHours = useMemo(() => {
    const hours = data?.hourlyDistribution || [];
    const nonZero = hours.filter((h) => h.orders > 0);
    if (nonZero.length === 0) return hours.slice(9, 23);
    const minH = Math.max(0, Math.min(...nonZero.map((h) => h.hour)) - 1);
    const maxH = Math.min(23, Math.max(...nonZero.map((h) => h.hour)) + 1);
    return hours.slice(minH, maxH + 1);
  }, [data?.hourlyDistribution]);

  function handleExportCsv() {
    if (!data) return;
    let headers: string[] = [];
    let rows: Array<Array<string | number | null | undefined>> = [];

    if (activeTab === 'dishes') {
      headers = [
        'Dish',
        'Category',
        'Quantity Sold',
        'Orders',
        'Revenue (INR)',
        'Avg Price (INR)',
        'Share (%)',
      ];
      rows = data.topDishes.map((d) => [
        d.name,
        d.category,
        d.quantity,
        d.ordersCount,
        d.revenueInr,
        d.avgPriceInr,
        d.sharePercent,
      ]);
    } else if (activeTab === 'customers') {
      headers = [
        'Customer',
        'Phone',
        'Orders',
        'Total Spent (INR)',
        'Avg Order (INR)',
        'Favorite Dish',
        'Favorite Dish Qty',
        'Preferred Type',
        'Last Order',
      ];
      rows = data.customerFavorites.map((c) => [
        c.name,
        c.phone,
        c.ordersCount,
        c.totalSpentInr,
        c.avgOrderValueInr,
        c.favoriteDish,
        c.favoriteDishCount,
        c.favoriteOrderType,
        formatDateTime(c.lastOrderAt),
      ]);
    } else {
      headers = [
        'Date',
        'Orders',
        'Completed',
        'Cancelled',
        'Items Sold',
        'Unique Customers',
        'Revenue (INR)',
        'Avg Order (INR)',
      ];
      rows = data.dailyBreakdown.map((d) => [
        d.date,
        d.orders,
        d.completedOrders,
        d.cancelledOrders,
        d.itemsSold,
        d.uniqueCustomers,
        d.revenueInr,
        d.avgOrderValueInr,
      ]);
    }

    const csv = rowsToCsv(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `restocraft-analytics-${activeTab}-${dateRange.preset}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast({ type: 'success', title: 'Analytics CSV downloaded' });
  }

  const tabs: Array<{ id: AnalyticsTabId; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Daily & Trends', icon: TrendingUp },
    { id: 'dishes', label: 'Best Sellers', icon: Flame },
    { id: 'customers', label: 'Customer Favorites', icon: Heart },
    { id: 'tables', label: 'Tables & Channels', icon: Table2 },
  ];

  return (
    <div className="space-y-5 sm:space-y-6 pb-8">
      <PageHeader
        title="Analytics"
        description={`Sales insights, daily trends, best sellers, peak hours, and customer favorites · ${rangeLabel}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <DashboardDateFilter value={dateRange} onChange={setDateRange} />
            <button
              type="button"
              disabled={!data}
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 shadow-xs disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-4 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error instanceof Error ? error.message : 'Unable to load analytics data.'}
        </div>
      )}

      {isLoading || !data ? (
        <SkeletonDashboard />
      ) : (
        <>
          {/* 6 Executive KPI Cards with Icon Chips */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-3.5">
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-emerald-200 dark:hover:border-emerald-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Revenue
                </span>
                <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-900/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <IndianRupee className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-emerald-700 dark:text-emerald-400 truncate">
                {formatInr(data.summary.totalRevenueInr)}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                Collected {formatInr(data.summary.collectedRevenueInr)}
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-amber-200 dark:hover:border-amber-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Orders
                </span>
                <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/60 dark:border-amber-900/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                {data.summary.totalOrders.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.completedOrders} done · {data.summary.cancelledOrders} cancel
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-sky-200 dark:hover:border-sky-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Avg Order
                </span>
                <span className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/60 dark:border-sky-900/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BarChart3 className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100 truncate">
                {formatInr(data.summary.avgOrderValueInr)}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 truncate">
                Best day: {data.summary.peakDayLabel}
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-orange-200 dark:hover:border-orange-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Items Sold
                </span>
                <span className="w-7 h-7 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-200/60 dark:border-orange-900/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                {data.summary.totalItemsSold.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 truncate">
                Top: {data.summary.topDishName}
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-violet-200 dark:hover:border-violet-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Repeat Rate
                </span>
                <span className="w-7 h-7 rounded-lg bg-violet-50 dark:bg-violet-950/50 border border-violet-200/60 dark:border-violet-900/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Repeat className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                {data.summary.repeatRatePercent}%
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.repeatCustomers}/{data.summary.uniqueCustomers} guests
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(28,25,23,0.03)] hover:border-rose-200 dark:hover:border-rose-900/60 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Peak Hour
                </span>
                <span className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200/60 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2.5 font-display text-lg sm:text-xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                {data.summary.peakHourLabel}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.peakHourOrders}{' '}
                {data.summary.peakHourOrders === 1 ? 'order' : 'orders'} at rush
              </div>
            </div>
          </div>

          {/* Sleek Segmented Pill Tab Bar */}
          <div className="flex items-center overflow-x-auto no-scrollbar">
            <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-stone-200/55 dark:bg-stone-900/80 border border-stone-200/80 dark:border-stone-800">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-white shadow-[0_1px_4px_rgba(28,25,23,0.08)]'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-amber-700 dark:text-amber-400' : ''
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: DAILY & TRENDS */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <DataPanel
                  title="Daily Revenue Trend"
                  subtitle="Day-by-day sales value across the selected period"
                  className="xl:col-span-8"
                >
                  {data.dailyBreakdown.length === 0 ? (
                    <EmptyState
                      title="No sales in this date range"
                      description="Try switching to Last 30 Days or All Time to view daily revenue trends."
                    />
                  ) : (
                    <div className="h-[250px] sm:h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={data.dailyBreakdown}
                          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="analyticsRevGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#d97706" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#d97706" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                            stroke="#e7e5e4"
                            opacity={0.7}
                          />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatShortDay}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: '#78716c' }}
                            dy={6}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => formatCompactInr(Number(v) || 0)}
                            tick={{ fontSize: 11, fill: '#78716c' }}
                            width={52}
                          />
                          <Tooltip
                            contentStyle={CHART_TOOLTIP_STYLE}
                            formatter={(val: unknown) => [formatInr(Number(val) || 0), 'Revenue']}
                            labelFormatter={(lbl) => formatShortDay(String(lbl))}
                          />
                          <Area
                            type="monotone"
                            dataKey="revenueInr"
                            stroke="#b45309"
                            strokeWidth={2.5}
                            dot={{ r: 3.5, fill: '#fff', stroke: '#b45309', strokeWidth: 2 }}
                            activeDot={{ r: 5.5, fill: '#b45309', stroke: '#fff', strokeWidth: 2 }}
                            fillOpacity={1}
                            fill="url(#analyticsRevGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </DataPanel>

                <DataPanel
                  title="Peak Day of Week"
                  subtitle="Which weekdays drive the highest sales"
                  className="xl:col-span-4"
                >
                  <div className="h-[250px] sm:h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.weekdayDistribution}
                        margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid
                          vertical={false}
                          strokeDasharray="3 3"
                          stroke="#e7e5e4"
                          opacity={0.7}
                        />
                        <XAxis
                          dataKey="day"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 11, fill: '#78716c' }}
                          dy={6}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => formatCompactInr(Number(v) || 0)}
                          tick={{ fontSize: 11, fill: '#78716c' }}
                          width={46}
                        />
                        <Tooltip
                          contentStyle={CHART_TOOLTIP_STYLE}
                          cursor={{ fill: 'rgba(180, 83, 9, 0.06)' }}
                          formatter={(val: unknown) => [formatInr(Number(val) || 0), 'Revenue']}
                        />
                        <Bar
                          dataKey="revenueInr"
                          fill="#b45309"
                          radius={[8, 8, 2, 2]}
                          maxBarSize={36}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </DataPanel>
              </div>

              <DataPanel
                title="Peak Rush Hours"
                subtitle="Order volume by hour — optimize kitchen & waiter shifts"
              >
                <div className="h-[210px] sm:h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activeHours}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="3 3"
                        stroke="#e7e5e4"
                        opacity={0.7}
                      />
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#78716c' }}
                        dy={6}
                      />
                      <YAxis
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: '#78716c' }}
                        width={28}
                      />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        cursor={{ fill: 'rgba(16, 185, 129, 0.06)' }}
                        formatter={(val: unknown, name: unknown) => [
                          name === 'orders'
                            ? `${val} ${Number(val) === 1 ? 'order' : 'orders'}`
                            : formatInr(Number(val) || 0),
                          name === 'orders' ? 'Orders' : 'Revenue',
                        ]}
                      />
                      <Bar
                        dataKey="orders"
                        fill="#059669"
                        radius={[8, 8, 2, 2]}
                        maxBarSize={38}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </DataPanel>

              {/* Complete Day-by-Day Breakdown (Mobile Cards + Desktop Table) */}
              <DataPanel
                title="Day-by-Day Breakdown"
                subtitle="Every single day's orders, items sold, guests, and revenue"
                noPadding
              >
                {data.dailyBreakdown.length === 0 ? (
                  <EmptyState
                    title="No daily records yet"
                    description="Orders placed in this period will appear day by day here."
                  />
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
                      {[...data.dailyBreakdown].reverse().map((d) => (
                        <div key={d.date} className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                              {formatShortDay(d.date)}
                            </span>
                            <span className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400">
                              {formatInr(d.revenueInr)}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 rounded-xl bg-stone-50 dark:bg-stone-900/50 px-3 py-2 text-[11px] text-center">
                            <div>
                              <div className="text-stone-400">Orders</div>
                              <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {d.orders}
                              </div>
                            </div>
                            <div>
                              <div className="text-stone-400">Items</div>
                              <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {d.itemsSold}
                              </div>
                            </div>
                            <div>
                              <div className="text-stone-400">Guests</div>
                              <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {d.uniqueCustomers}
                              </div>
                            </div>
                            <div>
                              <div className="text-stone-400">Avg</div>
                              <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {formatCompactInr(d.avgOrderValueInr)}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                            <th className="py-3 px-5">Date</th>
                            <th className="py-3 px-3 text-right">Orders</th>
                            <th className="py-3 px-3 text-right">Completed</th>
                            <th className="py-3 px-3 text-right">Cancelled</th>
                            <th className="py-3 px-3 text-right">Items Sold</th>
                            <th className="py-3 px-3 text-right">Guests</th>
                            <th className="py-3 px-3 text-right">Avg Order</th>
                            <th className="py-3 px-5 text-right">Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                          {[...data.dailyBreakdown].reverse().map((d) => (
                            <tr
                              key={d.date}
                              className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                            >
                              <td className="py-3.5 px-5 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                                {formatShortDay(d.date)}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num font-medium">
                                {d.orders}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num text-emerald-700 dark:text-emerald-400">
                                {d.completedOrders}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num text-stone-400">
                                {d.cancelledOrders}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num">
                                {d.itemsSold}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num">
                                {d.uniqueCustomers}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num text-stone-600 dark:text-stone-300">
                                {formatInr(d.avgOrderValueInr)}
                              </td>
                              <td className="py-3.5 px-5 text-right font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {formatInr(d.revenueInr)}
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
          )}

          {/* TAB 2: BEST SELLERS & CATEGORIES */}
          {activeTab === 'dishes' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <DataPanel
                title="Best Selling Dishes"
                subtitle="Full ranked list of what sells the most"
                className="xl:col-span-8"
                noPadding
                action={
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={dishSearch}
                        onChange={(e) => setDishSearch(e.target.value)}
                        placeholder="Search dish..."
                        className="h-8 pl-8 pr-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs w-32 sm:w-44 focus:outline-none focus:border-amber-600"
                      />
                    </div>
                    <select
                      value={dishSort}
                      onChange={(e) => setDishSort(e.target.value as 'revenue' | 'quantity')}
                      aria-label="Sort dishes by"
                      className="h-8 px-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                    >
                      <option value="revenue">By Revenue</option>
                      <option value="quantity">By Qty</option>
                    </select>
                  </div>
                }
              >
                {filteredDishes.length === 0 ? (
                  <EmptyState
                    title="No dishes found"
                    description="No dish sales match your current filter or date range."
                  />
                ) : (
                  <>
                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
                      {filteredDishes.map((dish, idx) => (
                        <div key={`${dish.name}-${idx}`} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <RankBadge rank={idx + 1} />
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-snug">
                                  {dish.name}
                                </div>
                                <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-[10.5px] font-medium text-stone-600 dark:text-stone-300">
                                  {dish.category}
                                </span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100">
                                {formatInr(dish.revenueInr)}
                              </div>
                              <div className="text-[11px] font-mono-num font-semibold text-amber-700 dark:text-amber-400">
                                {dish.quantity} sold · {dish.sharePercent}%
                              </div>
                            </div>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-amber-600"
                              style={{ width: `${Math.max(4, dish.sharePercent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                            <th className="py-3 px-4 w-12 text-center">#</th>
                            <th className="py-3 px-3">Dish</th>
                            <th className="py-3 px-3">Category</th>
                            <th className="py-3 px-3 text-right">Qty Sold</th>
                            <th className="py-3 px-3 text-right">Orders</th>
                            <th className="py-3 px-3 text-right">Avg Price</th>
                            <th className="py-3 px-5 text-right">Revenue &amp; Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                          {filteredDishes.map((dish, idx) => (
                            <tr
                              key={`${dish.name}-${idx}`}
                              className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                            >
                              <td className="py-3.5 px-4 text-center">
                                <RankBadge rank={idx + 1} />
                              </td>
                              <td className="py-3.5 px-3 font-semibold text-[13px] text-stone-900 dark:text-stone-100">
                                {dish.name}
                              </td>
                              <td className="py-3.5 px-3">
                                <span className="inline-flex px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[11px] font-medium whitespace-nowrap">
                                  {dish.category}
                                </span>
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num font-bold text-amber-800 dark:text-amber-400">
                                {dish.quantity}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num text-stone-500">
                                {dish.ordersCount}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono-num text-stone-600 dark:text-stone-300">
                                {formatInr(dish.avgPriceInr)}
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-2">
                                  <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                    {formatInr(dish.revenueInr)}
                                  </span>
                                  <span className="font-mono-num text-[10.5px] font-semibold text-stone-500 w-9 text-right">
                                    {dish.sharePercent}%
                                  </span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-32 ml-auto rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-amber-600"
                                    style={{ width: `${Math.max(4, dish.sharePercent)}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </DataPanel>

              <DataPanel
                title="Category Share"
                subtitle="Revenue contribution by menu category"
                className="xl:col-span-4"
              >
                {data.categoryBreakdown.length === 0 ? (
                  <EmptyState title="No category data" description="No sales recorded yet." />
                ) : (
                  <div className="space-y-4">
                    {data.categoryBreakdown.map((cat, idx) => (
                      <div key={cat.category} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {cat.category}
                          </span>
                          <span className="font-mono-num font-semibold text-stone-700 dark:text-stone-300 shrink-0">
                            {formatInr(cat.revenueInr)}
                            <span className="text-stone-400 font-normal ml-1.5">
                              {cat.sharePercent}%
                            </span>
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                            style={{ width: `${Math.max(4, cat.sharePercent)}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-stone-400 font-mono-num">
                          {cat.quantity} {cat.quantity === 1 ? 'item' : 'items'} sold
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </DataPanel>
            </div>
          )}

          {/* TAB 3: CUSTOMER FAVORITES */}
          {activeTab === 'customers' && (
            <DataPanel
              title="Customer Favorites & Spending"
              subtitle="Every customer's favorite dish, order count, and lifetime spend"
              noPadding
              action={
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search guest or dish..."
                    className="h-8 pl-8 pr-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs w-40 sm:w-56 focus:outline-none focus:border-amber-600"
                  />
                </div>
              }
            >
              {filteredCustomers.length === 0 ? (
                <EmptyState
                  title="No customer history yet"
                  description="Customer favorite dishes and spending stats will appear here automatically."
                />
              ) : (
                <>
                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-stone-100 dark:divide-stone-800">
                    {filteredCustomers.map((c, idx) => (
                      <div key={`${c.phone || c.name}-${idx}`} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                            >
                              {getInitials(c.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                                {c.name}
                              </div>
                              <div className="text-[11px] font-mono-num text-stone-400 truncate">
                                {c.phone || 'Guest'} · {c.ordersCount}{' '}
                                {c.ordersCount === 1 ? 'order' : 'orders'}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400">
                              {formatInr(c.totalSpentInr)}
                            </div>
                            <div className="text-[10.5px] font-mono-num text-stone-400">
                              {formatDateTime(c.lastOrderAt)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                            <Heart className="w-3 h-3 fill-current shrink-0" />
                            <span>{c.favoriteDish}</span>
                            {c.favoriteDishCount > 0 && (
                              <span className="font-mono-num opacity-75">
                                ×{c.favoriteDishCount}
                              </span>
                            )}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-[10.5px] font-medium capitalize text-stone-600 dark:text-stone-300">
                            {c.favoriteOrderType}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-5">Customer</th>
                          <th className="py-3 px-3">Favorite Dish</th>
                          <th className="py-3 px-3">Preferred Mode</th>
                          <th className="py-3 px-3 text-right">Orders</th>
                          <th className="py-3 px-3 text-right">Avg Bill</th>
                          <th className="py-3 px-3 text-right">Last Order</th>
                          <th className="py-3 px-5 text-right">Total Spent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                        {filteredCustomers.map((c, idx) => (
                          <tr
                            key={`${c.phone || c.name}-${idx}`}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                          >
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <span
                                  className={`w-8 h-8 rounded-full font-bold text-[11px] flex items-center justify-center shrink-0 ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                                >
                                  {getInitials(c.name)}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-semibold text-[13px] text-stone-900 dark:text-stone-100 truncate">
                                    {c.name}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-stone-400">
                                    {c.phone || 'Guest'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-3">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-[11px] font-semibold">
                                <Heart className="w-3 h-3 fill-current shrink-0" />
                                <span>{c.favoriteDish}</span>
                                {c.favoriteDishCount > 0 && (
                                  <span className="font-mono-num opacity-75">
                                    ×{c.favoriteDishCount}
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="py-3.5 px-3">
                              <span className="inline-flex px-2.5 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 capitalize text-[11px] font-medium text-stone-600 dark:text-stone-300">
                                {c.favoriteOrderType}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono-num font-semibold">
                              {c.ordersCount}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono-num text-stone-600 dark:text-stone-300">
                              {formatInr(c.avgOrderValueInr)}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono-num text-stone-400 whitespace-nowrap">
                              {formatDateTime(c.lastOrderAt)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                              {formatInr(c.totalSpentInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </DataPanel>
          )}

          {/* TAB 4: TABLES & CHANNELS */}
          {activeTab === 'tables' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <DataPanel
                title="Top Performing Tables"
                subtitle="Revenue and order count by dining table"
                className="xl:col-span-6"
                noPadding
              >
                {data.tablePerformance.length === 0 ? (
                  <EmptyState
                    title="No dine-in table orders"
                    description="Dine-in table revenue rankings will appear here once table orders are placed."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-4 w-12 text-center">#</th>
                          <th className="py-3 px-3">Table</th>
                          <th className="py-3 px-3 text-right">Orders</th>
                          <th className="py-3 px-3 text-right">Avg Bill</th>
                          <th className="py-3 px-5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                        {data.tablePerformance.map((t, idx) => (
                          <tr
                            key={t.tableNumber}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                          >
                            <td className="py-3.5 px-4 text-center">
                              <RankBadge rank={idx + 1} />
                            </td>
                            <td className="py-3.5 px-3 font-semibold text-stone-900 dark:text-stone-100">
                              Table {String(t.tableNumber).replace(/^table\s*/i, '')}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono-num">
                              {t.ordersCount}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono-num text-stone-500">
                              {formatInr(t.avgOrderValueInr)}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {formatInr(t.revenueInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </DataPanel>

              <div className="xl:col-span-6 space-y-5">
                <DataPanel title="Order Type Mix" subtitle="Dine-in vs QR Table vs Takeaway vs Delivery">
                  {data.orderTypeBreakdown.length === 0 ? (
                    <EmptyState title="No channel data" description="No orders in this range." />
                  ) : (
                    <div className="space-y-4">
                      {data.orderTypeBreakdown.map((ot, idx) => (
                        <div key={ot.type} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold capitalize text-stone-900 dark:text-stone-100">
                              {ot.type}
                            </span>
                            <span className="font-mono-num text-stone-600 dark:text-stone-300">
                              <span className="text-stone-400 mr-1.5">
                                {ot.count} {ot.count === 1 ? 'order' : 'orders'} ·
                              </span>
                              <span className="font-semibold text-stone-900 dark:text-stone-100">
                                {formatInr(ot.revenueInr)}
                              </span>
                              <span className="text-stone-400 ml-1.5">{ot.sharePercent}%</span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${BAR_COLORS[idx % BAR_COLORS.length]}`}
                              style={{ width: `${Math.max(4, ot.sharePercent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DataPanel>

                <DataPanel
                  title="Payment Method Breakdown"
                  subtitle="Collected payments by UPI, Cash, Card, Wallet"
                >
                  {data.paymentBreakdown.length === 0 ? (
                    <EmptyState
                      title="No payments yet"
                      description="No completed payments in this range."
                    />
                  ) : (
                    <div className="space-y-4">
                      {data.paymentBreakdown.map((pm) => (
                        <div key={pm.method} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900 dark:text-stone-100">
                              <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              {pm.method}
                            </span>
                            <span className="font-mono-num text-stone-600 dark:text-stone-300">
                              <span className="text-stone-400 mr-1.5">
                                {pm.count} {pm.count === 1 ? 'txn' : 'txns'} ·
                              </span>
                              <span className="font-semibold text-stone-900 dark:text-stone-100">
                                {formatInr(pm.amountInr)}
                              </span>
                              <span className="text-stone-400 ml-1.5">{pm.sharePercent}%</span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                              style={{ width: `${Math.max(4, pm.sharePercent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DataPanel>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
