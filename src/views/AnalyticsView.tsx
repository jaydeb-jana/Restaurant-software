import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Ban,
  BarChart3,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  Heart,
  IndianRupee,
  Landmark,
  LayoutGrid,
  MapPin,
  Percent,
  QrCode,
  Receipt,
  Repeat,
  Search,
  ShoppingBag,
  Table2,
  TrendingUp,
  UserCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr } from '../lib/restaurant-engine';
import {
  downloadAnalyticsCsv,
  downloadAnalyticsHtml,
  downloadAnalyticsJson,
} from '../lib/analytics-export';
import {
  buildDashboardQueryParams,
  formatDateRangeLabel,
  resolvePresetDateRange,
  type DashboardDateRange,
} from '../lib/date-range';
import { useAppStore } from '../store/useAppStore';
import { DashboardDateFilter } from '../components/dashboard/DashboardDateFilter';
import { CaGstReportModal } from '../components/analytics/CaGstReportModal';
import { DataPanel, EmptyState, PageHeader } from '../components/ui/Primitives';
import { SkeletonDashboard } from '../components/ui/Skeletons';

interface AnalyticsPayload {
  summary: {
    totalRevenueInr: number;
    collectedRevenueInr: number;
    totalOrders: number;
    completedOrders: number;
    activeOrders?: number;
    cancelledOrders: number;
    cancellationRatePercent?: number;
    avgOrderValueInr: number;
    qrScansCount?: number;
    qrOrdersCount?: number;
    qrConversionRatePercent?: number;
    totalItemsSold: number;
    uniqueCustomers: number;
    repeatCustomers: number;
    repeatRatePercent: number;
    peakHourLabel: string;
    peakHourOrders: number;
    peakDayLabel: string;
    topDishName: string;
    topDishQty: number;
    topAreaName?: string;
    topAreaRevenueInr?: number;
    topPaymentMethod?: string;
    topPaymentAmountInr?: number;
    topPaymentSharePercent?: number;
    isPartialWeek?: boolean;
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
  hourlyDistribution: Array<{
    hour: number;
    label: string;
    shortLabel?: string;
    orders: number;
    revenueInr: number;
  }>;
  weekdayDistribution: Array<{
    day: string;
    orders: number;
    revenueInr: number;
    inRange?: boolean;
  }>;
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
    topDishes?: Array<{ name: string; count: number }>;
    favoriteOrderType: string;
    lastOrderAt: string;
  }>;
  tablePerformance: Array<{
    tableNumber: string;
    zone?: string;
    qrScans?: number;
    ordersCount: number;
    revenueInr: number;
    avgOrderValueInr: number;
  }>;
  areaBreakdown?: Array<{
    area: string;
    kind: 'zone' | 'service';
    tableCount: number;
    qrScans: number;
    ordersCount: number;
    revenueInr: number;
    sharePercent: number;
    avgOrderValueInr: number;
  }>;
  channelBreakdown?: Array<{
    key: 'qr_code' | 'waiter' | 'counter';
    label: string;
    totalOrders: number;
    completedCount: number;
    cancelledCount: number;
    cancellationRatePercent: number;
    revenueInr: number;
    sharePercent: number;
    avgOrderValueInr: number;
  }>;
  cancellationByChannel?: Array<{
    type: string;
    totalOrders: number;
    cancelledOrders: number;
    cancellationRatePercent: number;
    revenueInr: number;
  }>;
  couponSummary?: {
    totalDiscountInr: number;
    discountedOrdersCount: number;
    topCoupons: Array<{ code: string; uses: number; totalDiscountInr: number }>;
  };
  taxAndCharges?: {
    taxInr: number;
    serviceChargeInr: number;
    deliveryChargeInr: number;
  };
}

type AnalyticsTabId = 'overview' | 'dishes' | 'customers' | 'tables' | 'more';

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
  const n = Number(val) || 0;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${Math.round(n / 1000)}k`;
  return `₹${Math.round(n)}`;
}

function RevenueTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{
    payload: {
      date: string;
      revenueInr: number;
      orders: number;
      itemsSold: number;
      completedOrders: number;
      cancelledOrders: number;
    };
  }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm shadow-lg px-3.5 py-2.5 text-xs pointer-events-none">
      <div className="font-bold text-stone-900 dark:text-stone-100 mb-1">
        {formatShortDay(row.date)}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-stone-500 dark:text-stone-400">Revenue</span>
        <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
          {formatInr(row.revenueInr)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 mt-0.5">
        <span className="text-stone-500 dark:text-stone-400">Orders</span>
        <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200">
          {row.orders} ({row.completedOrders} done)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 mt-0.5">
        <span className="text-stone-500 dark:text-stone-400">Items Sold</span>
        <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200">
          {row.itemsSold}
        </span>
      </div>
    </div>
  );
}

function HourlyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: { label: string; orders: number; revenueInr: number } }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm shadow-lg px-3 py-2 text-xs pointer-events-none">
      <div className="font-bold text-stone-900 dark:text-stone-100">{row.label}</div>
      <div className="mt-1 flex items-center justify-between gap-4">
        <span className="text-stone-500 dark:text-stone-400">Orders</span>
        <span className="font-mono-num font-bold text-amber-700 dark:text-amber-400">
          {row.orders}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-4">
        <span className="text-stone-500 dark:text-stone-400">Revenue</span>
        <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200">
          {formatInr(row.revenueInr)}
        </span>
      </div>
    </div>
  );
}

function WeekdayTick(props: {
  x?: number;
  y?: number;
  payload?: { value: string };
  weekdayMap: Map<string, boolean>;
  isPartialWeek: boolean;
}) {
  const { x = 0, y = 0, payload, weekdayMap, isPartialWeek } = props;
  const label = payload?.value || '';
  const inRange = weekdayMap.get(label) !== false;
  const dimmed = isPartialWeek && !inRange;
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={14}
        textAnchor="middle"
        fill={dimmed ? '#a8a29e' : '#57534e'}
        fontSize={11}
        fontWeight={inRange && isPartialWeek ? 700 : 500}
        style={dimmed ? { opacity: 0.42, filter: 'blur(0.75px)' } : undefined}
      >
        {label}
      </text>
    </g>
  );
}

export function AnalyticsView() {
  const navigate = useNavigate();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    resolvePresetDateRange('last_30_days')
  );
  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('overview');
  const [dishSearch, setDishSearch] = useState('');
  const [dishSort, setDishSort] = useState<'revenue' | 'quantity'>('revenue');
  const [customerSearch, setCustomerSearch] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [caModalOpen, setCaModalOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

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
    const matched = q
      ? list.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.phone.toLowerCase().includes(q) ||
            c.favoriteDish.toLowerCase().includes(q) ||
            (c.topDishes || []).some((d) => d.name.toLowerCase().includes(q))
        )
      : list;
    return [...matched].sort((a, b) => b.totalSpentInr - a.totalSpentInr);
  }, [data?.customerFavorites, customerSearch]);

  // Always show all 24 hours (12 AM -> 11 PM) identically across Today, 7D, 30D, etc.
  const full24Hours = useMemo(() => {
    const existing = data?.hourlyDistribution || [];
    if (existing.length === 24) return existing;
    return Array.from({ length: 24 }, (_, hour) => {
      const found = existing.find((h) => h.hour === hour);
      return (
        found || {
          hour,
          label:
            hour === 0
              ? '12 AM'
              : hour < 12
              ? `${hour} AM`
              : hour === 12
              ? '12 PM'
              : `${hour - 12} PM`,
          shortLabel:
            hour === 0 ? '12a' : hour < 12 ? `${hour}a` : hour === 12 ? '12p' : `${hour - 12}p`,
          orders: 0,
          revenueInr: 0,
        }
      );
    });
  }, [data?.hourlyDistribution]);

  const maxHourlyOrders = useMemo(
    () => Math.max(0, ...full24Hours.map((h) => h.orders)),
    [full24Hours]
  );

  const weekdayInRangeMap = useMemo(() => {
    const map = new Map<string, boolean>();
    (data?.weekdayDistribution || []).forEach((w) => {
      map.set(w.day, w.inRange !== false);
    });
    return map;
  }, [data?.weekdayDistribution]);

  const isPartialWeek = Boolean(data?.summary?.isPartialWeek);

  const dailySummaryStats = useMemo(() => {
    const list = data?.dailyBreakdown || [];
    if (list.length === 0) return { avgDaily: 0, bestDay: null as (typeof list)[number] | null };
    const total = list.reduce((s, d) => s + d.revenueInr, 0);
    const bestDay = [...list].sort((a, b) => b.revenueInr - a.revenueInr)[0];
    return { avgDaily: Math.round(total / list.length), bestDay };
  }, [data?.dailyBreakdown]);

  function handleExportFormat(format: 'csv' | 'json' | 'html') {
    if (!data) return;
    setExportMenuOpen(false);
    if (format === 'csv') {
      downloadAnalyticsCsv(data, activeTab, dateRange.preset);
      addToast({ type: 'success', title: 'Analytics CSV downloaded' });
    } else if (format === 'json') {
      downloadAnalyticsJson(data, dateRange.preset, rangeLabel);
      addToast({ type: 'success', title: 'Analytics JSON downloaded' });
    } else {
      downloadAnalyticsHtml(data, dateRange.preset, rangeLabel);
      addToast({ type: 'success', title: 'Printable HTML report downloaded' });
    }
  }

  const tabs: Array<{ id: AnalyticsTabId; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Daily & Trends', icon: TrendingUp },
    { id: 'dishes', label: 'Best Sellers', icon: Flame },
    { id: 'customers', label: 'Customer Favorites', icon: Heart },
    { id: 'tables', label: 'Tables & Areas', icon: Table2 },
    { id: 'more', label: 'More', icon: LayoutGrid },
  ];

  const qrScansCount = data?.summary?.qrScansCount ?? 0;
  const qrOrdersCount = data?.summary?.qrOrdersCount ?? 0;
  const qrConversionRate = data?.summary?.qrConversionRatePercent ?? 0;
  const cancelRate = data?.summary?.cancellationRatePercent ?? 0;
  const areaBreakdown = data?.areaBreakdown || [];
  const channelBreakdown = data?.channelBreakdown || [];
  const cancellationByChannel = data?.cancellationByChannel || [];
  const couponSummary = data?.couponSummary;
  const taxAndCharges = data?.taxAndCharges;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Analytics"
        description={`Sales insights, 24-hour rush traffic, QR scans, best categories, customer favorites, and channel breakdowns · ${rangeLabel}.`}
        actions={
          <>
            <DashboardDateFilter value={dateRange} onChange={setDateRange} />
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={!data}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 shadow-xs disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-stone-400 transition-transform ${
                    exportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-60 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] shadow-xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportFormat('csv')}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-stone-900 dark:text-stone-100">CSV</div>
                      <div className="text-[10.5px] text-stone-500">Excel spreadsheet</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportFormat('json')}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    <FileCode2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-stone-900 dark:text-stone-100">JSON</div>
                      <div className="text-[10.5px] text-stone-500">Structured data file</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportFormat('html')}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    <FileText className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-stone-900 dark:text-stone-100">HTML</div>
                      <div className="text-[10.5px] text-stone-500">Printable visual report</div>
                    </div>
                  </button>

                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      const qs = new URLSearchParams({
                        preset: dateRange.preset,
                        startDate: dateRange.startDate,
                        endDate: dateRange.endDate,
                      }).toString();
                      navigate(`/analytics/gst-filing?${qs}`);
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 transition-colors"
                  >
                    <Landmark className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                        CA / GST Report
                      </div>
                      <div className="text-[10.5px] text-stone-500">
                        Send sales &amp; GST for filing
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </>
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
          {/* 6 Executive KPI Cards (Avg Order replaced with QR Scans) */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Revenue
                </span>
                <IndianRupee className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 truncate">
                {formatInr(data.summary.totalRevenueInr)}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                Collected {formatInr(data.summary.collectedRevenueInr)}
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Orders
                </span>
                <ShoppingBag className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                {data.summary.totalOrders.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.completedOrders} done · {data.summary.cancelledOrders} cancel
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  QR Scans
                </span>
                <QrCode className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                {qrScansCount.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {qrOrdersCount} orders · {qrConversionRate}% conv
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Items Sold
                </span>
                <UtensilsCrossed className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                {data.summary.totalItemsSold.toLocaleString('en-IN')}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 truncate">
                Top: {data.summary.topDishName}
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Repeat Rate
                </span>
                <Repeat className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                {data.summary.repeatRatePercent}%
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.repeatCustomers}/{data.summary.uniqueCustomers} guests
              </div>
            </div>

            <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Peak Hour
                </span>
                <Clock className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                {data.summary.peakHourLabel}
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                {data.summary.peakHourOrders} orders at rush
              </div>
            </div>
          </div>

          {/* Analytics Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-stone-900 dark:bg-amber-700 text-white shadow-xs'
                      : 'bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: DAILY & TRENDS */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <DataPanel
                  title="Daily Revenue Trend"
                  subtitle="Tap or hover directly on any day to inspect revenue, orders & items"
                  className="xl:col-span-8"
                  action={
                    dailySummaryStats.bestDay ? (
                      <div className="flex items-center gap-3 text-[11px] font-mono-num">
                        <span className="hidden sm:inline text-stone-500 dark:text-stone-400">
                          Avg{' '}
                          <strong className="text-stone-900 dark:text-stone-100">
                            {formatCompactInr(dailySummaryStats.avgDaily)}/day
                          </strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 font-semibold">
                          Peak {formatShortDay(dailySummaryStats.bestDay.date)} ·{' '}
                          {formatCompactInr(dailySummaryStats.bestDay.revenueInr)}
                        </span>
                      </div>
                    ) : null
                  }
                >
                  {data.dailyBreakdown.length === 0 ? (
                    <EmptyState
                      title="No sales in this date range"
                      description="Try switching to 30 Days or All Time to view full daily revenue trends."
                    />
                  ) : data.dailyBreakdown.length === 1 ? (
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={full24Hours}
                          margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                        >
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                            stroke="#e7e5e4"
                            opacity={0.5}
                          />
                          <XAxis
                            dataKey="shortLabel"
                            tick={{ fontSize: 10, fill: '#78716c' }}
                            interval={2}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            tickFormatter={formatCompactInr}
                            tick={{ fontSize: 10, fill: '#78716c' }}
                            width={48}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            content={<HourlyTooltip />}
                            isAnimationActive={false}
                            wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                            cursor={{ fill: 'rgba(180, 83, 9, 0.08)' }}
                          />
                          <Bar
                            dataKey="revenueInr"
                            fill="#b45309"
                            radius={[5, 5, 0, 0]}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-[280px] w-full select-none">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={data.dailyBreakdown}
                          margin={{ top: 14, right: 12, left: 0, bottom: 4 }}
                        >
                          <defs>
                            <linearGradient id="analyticsRevGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#b45309" stopOpacity={0.32} />
                              <stop offset="75%" stopColor="#b45309" stopOpacity={0.07} />
                              <stop offset="100%" stopColor="#b45309" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid
                            vertical={false}
                            strokeDasharray="3 3"
                            stroke="#e7e5e4"
                            opacity={0.55}
                          />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatShortDay}
                            tick={{ fontSize: 11, fill: '#78716c' }}
                            axisLine={false}
                            tickLine={false}
                            minTickGap={22}
                          />
                          <YAxis
                            tickFormatter={formatCompactInr}
                            tick={{ fontSize: 11, fill: '#78716c' }}
                            width={54}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            content={<RevenueTooltip />}
                            isAnimationActive={false}
                            shared
                            wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                            cursor={{
                              stroke: '#b45309',
                              strokeWidth: 1.5,
                              strokeDasharray: '4 4',
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="revenueInr"
                            stroke="#b45309"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#analyticsRevGrad)"
                            isAnimationActive={false}
                            dot={
                              data.dailyBreakdown.length <= 14
                                ? { r: 3.5, fill: '#fff', stroke: '#b45309', strokeWidth: 2 }
                                : false
                            }
                            activeDot={{
                              r: 6,
                              fill: '#b45309',
                              stroke: '#fff',
                              strokeWidth: 2.5,
                            }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </DataPanel>

                <DataPanel
                  title="Peak Day of Week"
                  subtitle={
                    isPartialWeek
                      ? 'Active day highlighted · other weekdays lightly dimmed'
                      : 'Which weekdays bring highest sales'
                  }
                  className="xl:col-span-4"
                >
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.weekdayDistribution}
                        margin={{ top: 10, right: 6, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid
                          vertical={false}
                          strokeDasharray="3 3"
                          stroke="#e7e5e4"
                          opacity={0.45}
                        />
                        <XAxis
                          dataKey="day"
                          axisLine={false}
                          tickLine={false}
                          tick={(tickProps) => (
                            <WeekdayTick
                              x={Number(tickProps.x)}
                              y={Number(tickProps.y)}
                              payload={tickProps.payload}
                              weekdayMap={weekdayInRangeMap}
                              isPartialWeek={isPartialWeek}
                            />
                          )}
                        />
                        <YAxis
                          tickFormatter={formatCompactInr}
                          tick={{ fontSize: 10.5, fill: '#78716c' }}
                          width={46}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          isAnimationActive={false}
                          wrapperStyle={{ pointerEvents: 'none' }}
                          cursor={{ fill: 'rgba(15, 23, 42, 0.06)' }}
                          formatter={(val: unknown) => [formatInr(Number(val) || 0), 'Revenue']}
                        />
                        <Bar dataKey="revenueInr" radius={[7, 7, 0, 0]} isAnimationActive={false}>
                          {data.weekdayDistribution.map((entry) => {
                            const inRange = entry.inRange !== false;
                            const dimmed = isPartialWeek && !inRange;
                            const isPeak =
                              entry.day === data.summary.peakDayLabel && entry.revenueInr > 0;
                            return (
                              <Cell
                                key={entry.day}
                                fill={isPeak ? '#b45309' : dimmed ? '#cbd5e1' : '#0f172a'}
                                fillOpacity={dimmed ? 0.3 : 1}
                                style={dimmed ? { filter: 'blur(1.2px)' } : undefined}
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </DataPanel>
              </div>

              {/* ALWAYS FULL 24-HOUR PEAK RUSH HOURS */}
              <DataPanel
                title="Peak Rush Hours (24 Hours)"
                subtitle="Full 24-hour order volume from 12 AM to 11 PM across Today, 7D, 30D & any range"
                action={
                  maxHourlyOrders > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-[11px] font-semibold text-amber-800 dark:text-amber-300 font-mono-num">
                      <Clock className="w-3 h-3" />
                      Peak {data.summary.peakHourLabel} · {data.summary.peakHourOrders} orders
                    </span>
                  ) : null
                }
              >
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={full24Hours}
                      margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
                      barCategoryGap="18%"
                    >
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="3 3"
                        stroke="#e7e5e4"
                        opacity={0.45}
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 10.5, fill: '#78716c' }}
                        axisLine={false}
                        tickLine={false}
                        interval={0}
                        tickFormatter={(val: string, idx: number) => {
                          if (idx % 3 === 0 || idx === 23) return val;
                          return '';
                        }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#78716c' }}
                        width={32}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        content={<HourlyTooltip />}
                        isAnimationActive={false}
                        wrapperStyle={{ pointerEvents: 'none', zIndex: 30 }}
                        cursor={{ fill: 'rgba(217, 119, 6, 0.1)' }}
                      />
                      <Bar
                        dataKey="orders"
                        radius={[5, 5, 0, 0]}
                        minPointSize={2}
                        isAnimationActive={false}
                      >
                        {full24Hours.map((h) => {
                          const isPeak = maxHourlyOrders > 0 && h.orders === maxHourlyOrders;
                          const isZero = h.orders === 0;
                          return (
                            <Cell
                              key={h.hour}
                              fill={isPeak ? '#b45309' : isZero ? '#e7e5e4' : '#f59e0b'}
                              fillOpacity={isZero ? 0.55 : isPeak ? 1 : 0.88}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </DataPanel>
            </div>
          )}

          {/* TAB 2: BEST SELLERS & BEST CATEGORY */}
          {activeTab === 'dishes' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <DataPanel
                title={`Best Selling Dishes (${filteredDishes.length})`}
                subtitle="Ranked by total sales revenue or quantity sold"
                className="xl:col-span-8"
                noPadding
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 sm:flex-initial">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={dishSearch}
                        onChange={(e) => setDishSearch(e.target.value)}
                        placeholder="Search dish..."
                        className="h-8 pl-8 pr-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs w-full sm:w-44"
                      />
                    </div>
                    <select
                      value={dishSort}
                      onChange={(e) => setDishSort(e.target.value as 'revenue' | 'quantity')}
                      aria-label="Sort dishes by"
                      className="h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium shrink-0"
                    >
                      <option value="revenue">By Revenue</option>
                      <option value="quantity">By Quantity</option>
                    </select>
                  </div>
                }
              >
                {filteredDishes.length === 0 ? (
                  <EmptyState
                    title="No dishes found"
                    description="No dish sales matched this date range or search."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="py-3 px-5">Dish</th>
                          <th className="py-3 px-3">Category</th>
                          <th className="py-3 px-3 text-right">Qty Sold</th>
                          <th className="py-3 px-3 text-right">Orders</th>
                          <th className="py-3 px-3 text-right whitespace-nowrap">Avg Price</th>
                          <th className="py-3 px-5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                        {filteredDishes.map((dish, idx) => (
                          <tr
                            key={dish.name}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                          >
                            <td className="py-3 px-5 font-semibold text-stone-900 dark:text-stone-100">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className={`w-5 h-5 rounded-md text-[10.5px] font-bold font-mono-num flex items-center justify-center shrink-0 ${
                                    idx === 0
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-stone-100 dark:bg-stone-800 text-stone-500'
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                                <span>{dish.name}</span>
                              </span>
                            </td>
                            <td className="py-3 px-3 text-stone-500 dark:text-stone-400 whitespace-nowrap">
                              {dish.category}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {dish.quantity}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num text-stone-500">
                              {dish.ordersCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num text-stone-600 dark:text-stone-300">
                              {formatInr(dish.avgPriceInr)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                                {formatInr(dish.revenueInr)}{' '}
                                <span className="text-[10.5px] font-normal text-stone-400">
                                  ({dish.sharePercent}%)
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-28 ml-auto rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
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
                )}
              </DataPanel>

              <DataPanel
                title="Best Category"
                subtitle="Top performing menu categories ranked by revenue"
                className="xl:col-span-4"
              >
                {data.categoryBreakdown.length === 0 ? (
                  <EmptyState title="No category data" description="No sales recorded yet." />
                ) : (
                  <div className="space-y-4">
                    {data.categoryBreakdown.map((cat, idx) => (
                      <div key={cat.category} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md text-[10.5px] font-bold font-mono-num flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                              {cat.category}
                            </span>
                          </span>
                          <span className="font-mono-num text-stone-600 dark:text-stone-300 shrink-0 font-semibold">
                            {formatInr(cat.revenueInr)}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              idx === 0 ? 'bg-amber-600' : 'bg-stone-900 dark:bg-amber-500/80'
                            }`}
                            style={{ width: `${Math.max(4, cat.sharePercent)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-stone-400 font-mono-num">
                          <span>{cat.quantity} items sold</span>
                          <span>{cat.sharePercent}% share</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </DataPanel>
            </div>
          )}

          {/* TAB 3: CUSTOMER FAVORITES (Clean table UI, search only, no sort dropdown) */}
          {activeTab === 'customers' && (
            <DataPanel
              title={`Customer Favorites (${filteredCustomers.length})`}
              subtitle="See every customer's favorite dishes, how often they order, and total spend"
              noPadding
              action={
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search guest or dish..."
                    className="h-8 pl-8 pr-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs w-full"
                  />
                </div>
              }
            >
              {filteredCustomers.length === 0 ? (
                <EmptyState
                  title="No customer history yet"
                  description="Customer favorite dishes and spending stats will automatically build as orders come in."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                        <th className="py-3 px-5">Customer</th>
                        <th className="py-3 px-3">Favorite Dishes</th>
                        <th className="py-3 px-3 whitespace-nowrap">Preferred Mode</th>
                        <th className="py-3 px-3 text-right">Orders</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap">Avg Bill</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap">Last Order</th>
                        <th className="py-3 px-5 text-right whitespace-nowrap">Total Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                      {filteredCustomers.map((c, idx) => {
                        const favList =
                          c.topDishes && c.topDishes.length > 0
                            ? c.topDishes
                            : c.favoriteDish && c.favoriteDish !== '—'
                            ? [{ name: c.favoriteDish, count: c.favoriteDishCount }]
                            : [];
                        return (
                          <tr
                            key={`${c.phone || c.name}-${idx}`}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                          >
                            <td className="py-3 px-5">
                              <div className="flex items-center gap-2.5">
                                <span className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                                  <Users className="w-3.5 h-3.5" />
                                </span>
                                <div className="min-w-0">
                                  <div className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                                    {c.name}
                                  </div>
                                  <div className="text-[11px] font-mono-num text-stone-400">
                                    {c.phone || 'Guest'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1 min-w-[220px]">
                                {favList.length === 0 ? (
                                  <span className="text-stone-400">—</span>
                                ) : (
                                  favList.map((dish, dIdx) => (
                                    <span
                                      key={`${dish.name}-${dIdx}`}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${
                                        dIdx === 0
                                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 font-semibold'
                                          : 'bg-stone-50 dark:bg-stone-900/60 border-stone-200/80 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                                      }`}
                                    >
                                      {dIdx === 0 && (
                                        <Heart className="w-2.5 h-2.5 fill-current shrink-0" />
                                      )}
                                      <span className="max-w-[160px] truncate">{dish.name}</span>
                                      <span className="font-mono-num opacity-75">×{dish.count}</span>
                                    </span>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 capitalize text-stone-600 dark:text-stone-300 whitespace-nowrap">
                              {c.favoriteOrderType}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num font-semibold">
                              {c.ordersCount}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num text-stone-600 dark:text-stone-300 whitespace-nowrap">
                              {formatInr(c.avgOrderValueInr)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num text-stone-400 whitespace-nowrap">
                              {formatDateTime(c.lastOrderAt)}
                            </td>
                            <td className="py-3 px-5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              {formatInr(c.totalSpentInr)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </DataPanel>
          )}

          {/* TAB 4: TABLES & TOP SELLING AREAS */}
          {activeTab === 'tables' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <DataPanel
                title="Top Performing Tables"
                subtitle="Revenue, order count, QR scans & dining area for each table"
                className="xl:col-span-7"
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
                          <th className="py-3 px-5">Table</th>
                          <th className="py-3 px-3">Area / Zone</th>
                          <th className="py-3 px-3 text-right">QR Scans</th>
                          <th className="py-3 px-3 text-right">Orders</th>
                          <th className="py-3 px-3 text-right">Avg Bill</th>
                          <th className="py-3 px-5 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                        {data.tablePerformance.map((t, idx) => (
                          <tr
                            key={`${t.zone || 'main'}-${t.tableNumber}-${idx}`}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                          >
                            <td className="py-3 px-5 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              Table {String(t.tableNumber).replace(/^table\s*/i, '')}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-300 text-[11px] font-medium">
                                <MapPin className="w-3 h-3 shrink-0" />
                                {t.zone || 'Main Hall'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num text-sky-700 dark:text-sky-400">
                              {t.qrScans || 0}
                            </td>
                            <td className="py-3 px-3 text-right font-mono-num">{t.ordersCount}</td>
                            <td className="py-3 px-3 text-right font-mono-num text-stone-500">
                              {formatInr(t.avgOrderValueInr)}
                            </td>
                            <td className="py-3 px-5 text-right font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {formatInr(t.revenueInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </DataPanel>

              <DataPanel
                title="Top Selling Area"
                subtitle="Highest revenue dining zones & service areas"
                className="xl:col-span-5"
              >
                {areaBreakdown.length === 0 ? (
                  <EmptyState title="No area sales yet" description="No orders in this range." />
                ) : (
                  <div className="space-y-4">
                    {areaBreakdown.map((area, idx) => (
                      <div key={area.area} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md text-[10.5px] font-bold font-mono-num flex items-center justify-center shrink-0 ${
                                idx === 0
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="font-bold text-stone-900 dark:text-stone-100 truncate">
                              {area.area}
                            </span>
                          </span>
                          <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100 shrink-0">
                            {formatInr(area.revenueInr)}{' '}
                            <span className="text-[10.5px] font-normal text-stone-400">
                              ({area.sharePercent}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              area.kind === 'zone' ? 'bg-amber-600' : 'bg-stone-700 dark:bg-stone-400'
                            }`}
                            style={{ width: `${Math.max(4, area.sharePercent)}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                          <span>{area.ordersCount} orders</span>
                          <span>Avg {formatInr(area.avgOrderValueInr)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </DataPanel>
            </div>
          )}

          {/* TAB 5: MORE (QR / Waiter / Counter, Cancellation Rates, Payment Methods, Tax & Coupons) */}
          {activeTab === 'more' && (
            <div className="space-y-5">
              {/* Top 4 Deep Operational KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      QR Conversion
                    </span>
                    <QrCode className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                    {qrConversionRate}%
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num leading-snug">
                    {qrScansCount} scans · {qrOrdersCount} orders
                  </div>
                </div>

                <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Cancellation Rate
                    </span>
                    <Ban className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  </div>
                  <div className="mt-2 font-display text-xl font-bold font-mono-num text-red-700 dark:text-red-400">
                    {cancelRate}%
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                    {data.summary.cancelledOrders} of {data.summary.totalOrders} orders
                  </div>
                </div>

                <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Top Payment
                    </span>
                    <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="mt-2 font-display text-xl font-bold text-stone-900 dark:text-stone-100 truncate">
                    {data.summary.topPaymentMethod || '—'}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                    {formatInr(data.summary.topPaymentAmountInr || 0)} (
                    {data.summary.topPaymentSharePercent || 0}%)
                  </div>
                </div>

                <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 rounded-2xl p-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Discounts Given
                    </span>
                    <Percent className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  </div>
                  <div className="mt-2 font-display text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100 truncate">
                    {formatInr(couponSummary?.totalDiscountInr || 0)}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                    {couponSummary?.discountedOrdersCount || 0} discounted orders
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Order Channels: QR vs Waiter vs Counter/POS only */}
                <DataPanel
                  title="Order Channels Breakdown"
                  subtitle="Compare QR code orders, Waiter orders, and Counter / POS"
                  className="xl:col-span-7"
                  noPadding
                >
                  {channelBreakdown.length === 0 ? (
                    <EmptyState title="No channel data" description="No orders found in this range." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/40 text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                            <th className="py-3 px-3 sm:px-5">Channel</th>
                            <th className="py-3 px-2 sm:px-3 text-right">Orders</th>
                            <th className="py-3 px-2 sm:px-3 text-right whitespace-nowrap">Avg Bill</th>
                            <th className="py-3 px-3 sm:px-5 text-right whitespace-nowrap">Cancel Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                          {channelBreakdown.map((ch) => {
                            const Icon =
                              ch.key === 'qr_code'
                                ? QrCode
                                : ch.key === 'waiter'
                                ? UserCheck
                                : Receipt;
                            return (
                              <tr
                                key={ch.key}
                                className="hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                              >
                                <td className="py-3 px-3 sm:px-5 font-semibold text-stone-900 dark:text-stone-100">
                                  <span className="inline-flex items-center gap-2">
                                    <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0">
                                      <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-stone-600 dark:text-stone-300" />
                                    </span>
                                    <span className="whitespace-nowrap">{ch.label}</span>
                                  </span>
                                </td>
                                <td className="py-3 px-2 sm:px-3 text-right font-mono-num">
                                  <div className="font-bold text-stone-900 dark:text-stone-100">
                                    {ch.totalOrders}
                                  </div>
                                  <div className="text-[10px] sm:text-[10.5px] text-stone-400">
                                    {ch.completedCount} done
                                  </div>
                                </td>
                                <td className="py-3 px-2 sm:px-3 text-right font-mono-num text-stone-600 dark:text-stone-300 whitespace-nowrap">
                                  {formatInr(ch.avgOrderValueInr)}
                                </td>
                                <td className="py-3 px-3 sm:px-5 text-right font-mono-num whitespace-nowrap">
                                  <span
                                    className={`font-semibold ${
                                      ch.cancellationRatePercent > 10
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-stone-600 dark:text-stone-300'
                                    }`}
                                  >
                                    {ch.cancellationRatePercent}%
                                  </span>
                                  <div className="text-[10px] sm:text-[10.5px] text-stone-400">
                                    {ch.cancelledCount} cancel
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </DataPanel>

                {/* Payment Method Breakdown (no ONLINE) */}
                <DataPanel
                  title="Payment Method Breakdown"
                  subtitle="Which payment method is used most, total collected & percentage share"
                  className="xl:col-span-5"
                >
                  {data.paymentBreakdown.length === 0 ? (
                    <EmptyState
                      title="No payments yet"
                      description="No completed payments recorded in this range."
                    />
                  ) : (
                    <div className="space-y-4">
                      {data.paymentBreakdown.map((pm, idx) => (
                        <div key={pm.method} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="flex items-center gap-2">
                              <span className="font-bold text-stone-900 dark:text-stone-100">
                                {pm.method}
                              </span>
                              {idx === 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Most used
                                </span>
                              )}
                            </span>
                            <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {formatInr(pm.amountInr)}{' '}
                              <span className="text-[10.5px] font-normal text-stone-400">
                                ({pm.sharePercent}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-600"
                              style={{ width: `${Math.max(4, pm.sharePercent)}%` }}
                            />
                          </div>
                          <div className="text-[11px] font-mono-num text-stone-400">
                            {pm.count} transactions
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DataPanel>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Cancellation Rate by Order Type (no Delivery/Online) */}
                <DataPanel
                  title="Cancellation Rate by Order Type"
                  subtitle="Spot which order types get cancelled the most"
                  className="xl:col-span-6"
                >
                  {cancellationByChannel.length === 0 ? (
                    <EmptyState title="No orders yet" description="No cancellation data available." />
                  ) : (
                    <div className="space-y-3.5">
                      {cancellationByChannel.map((row) => (
                        <div key={row.type} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold capitalize text-stone-900 dark:text-stone-100">
                              {row.type}
                            </span>
                            <span className="font-mono-num text-stone-500">
                              <strong
                                className={
                                  row.cancellationRatePercent > 10
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-stone-800 dark:text-stone-200'
                                }
                              >
                                {row.cancellationRatePercent}%
                              </strong>{' '}
                              ({row.cancelledOrders}/{row.totalOrders})
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.cancellationRatePercent > 10 ? 'bg-red-500' : 'bg-amber-500'
                              }`}
                              style={{
                                width: `${
                                  row.cancellationRatePercent === 0
                                    ? 2
                                    : Math.min(100, Math.max(6, row.cancellationRatePercent * 3))
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </DataPanel>

                {/* Tax & All Coupons */}
                <DataPanel
                  title="Tax & Coupons"
                  subtitle="Summary of GST / Tax, completed vs cancelled orders & all coupons"
                  className="xl:col-span-6"
                >
                  <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 p-3.5 mb-4 flex items-center justify-between">
                    <span className="text-xs font-medium text-stone-500">GST / Tax Collected</span>
                    <span className="text-base font-bold font-mono-num text-stone-900 dark:text-stone-100">
                      {formatInr(taxAndCharges?.taxInr || 0)}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Order Status Summary
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-center font-mono-num">
                      <div className="rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 py-2.5">
                        <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                          {data.summary.completedOrders}
                        </div>
                        <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                          Completed
                        </div>
                      </div>
                      <div className="rounded-xl bg-red-50/75 dark:bg-red-950/30 border border-red-200/70 dark:border-red-900/50 py-2.5">
                        <div className="text-base font-bold text-red-700 dark:text-red-400">
                          {data.summary.cancelledOrders}
                        </div>
                        <div className="text-[11px] text-red-700/80 dark:text-red-400/80">
                          Cancelled
                        </div>
                      </div>
                    </div>
                  </div>

                  {(couponSummary?.topCoupons || []).length > 0 && (
                    <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        All Coupons ({couponSummary!.topCoupons.length})
                      </div>
                      <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
                        {couponSummary!.topCoupons.map((cp) => (
                          <div
                            key={cp.code}
                            className="py-1.5 flex items-center justify-between text-xs"
                          >
                            <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {cp.code}
                            </span>
                            <span className="font-mono-num text-stone-500">
                              {cp.uses} {cp.uses === 1 ? 'use' : 'uses'} · -{formatInr(cp.totalDiscountInr)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </DataPanel>
              </div>
            </div>
          )}
        </>
      )}

      <CaGstReportModal
        isOpen={caModalOpen}
        onClose={() => setCaModalOpen(false)}
        dateRange={dateRange}
        rangeLabel={rangeLabel}
        activeTenantId={activeTenantId}
        activeBranchId={activeBranchId}
        onNotify={(title, type = 'success') => addToast({ type, title })}
      />
    </div>
  );
}
