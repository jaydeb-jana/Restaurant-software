import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, ArrowUpRight, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr } from '../lib/restaurant-engine';
import { formatPaymentStatusLabel } from '../lib/orders-helpers';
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
  SkeletonBlock,
  StatMetric,
  EmptyState,
} from '../components/ui/Primitives';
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

export function DashboardView() {
  const navigate = useNavigate();
  const { activeTenantId, activeBranchId } = useAppStore();
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    resolvePresetDateRange('today')
  );

  const rangeLabel = formatDateRangeLabel(dateRange);
  const isTodaySelected = dateRange.preset === 'today';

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        description="Real-time revenue, live dining room occupancy, kitchen throughput, and top-selling dishes."
        actions={
          <>
            <DashboardDateFilter value={dateRange} onChange={setDateRange} />
            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New POS Order
            </button>
          </>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          Unable to load operational metrics. Please refresh or check database connectivity.
        </div>
      )}

      {isLoading || !data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 animate-pulse" />
            ))}
          </div>
          <SkeletonBlock rows={5} />
        </div>
      ) : (
        <>
          {/* Primary KPI Strip */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            <StatMetric
              label={isTodaySelected ? "Today's Collected Revenue" : `Collected Revenue (${rangeLabel})`}
              value={formatInr(isTodaySelected ? data.kpis.todayRevenueInr : data.kpis.periodRevenueInr)}
              meta={
                isTodaySelected
                  ? `AOV ${formatInr(data.kpis.avgOrderValueInr)} · ${data.kpis.totalOrdersCount} orders`
                  : `Today: ${formatInr(data.kpis.todayRevenueInr)} · AOV ${formatInr(data.kpis.avgOrderValueInr)}`
              }
              tone="positive"
            />
            <StatMetric
              label="Active Orders & Kitchen"
              value={data.kpis.activeOrdersCount}
              meta={`${data.kpis.pendingKitchenCount} in kitchen · ${data.kpis.completedOrdersCount} completed · ${data.kpis.cancelledOrdersCount} cancelled`}
              tone={data.kpis.pendingKitchenCount > 4 ? 'warning' : 'neutral'}
            />
            <StatMetric
              label="Dining Room Occupancy"
              value={`${data.kpis.occupancyRatePercent}%`}
              meta={`${data.kpis.occupiedTablesCount}/${data.kpis.totalTablesCount} occupied · ${data.kpis.cleaningTablesCount} awaiting cleaning`}
            />
            <StatMetric
              label="Average Order Value"
              value={formatInr(data.kpis.avgOrderValueInr)}
              meta={
                isTodaySelected
                  ? `${data.kpis.todayOrdersCount} orders today`
                  : `${data.kpis.totalOrdersCount} orders in ${rangeLabel}`
              }
            />
          </div>

          {/* Registered Users & Customer Wallets Quick Summary Strip */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-700/10 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  <span className="font-mono-num">{data.kpis.totalCustomersCount ?? 0}</span>{' '}
                  Registered {(data.kpis.totalCustomersCount ?? 0) === 1 ? 'User' : 'Users'} Added
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  Total wallet balance:{' '}
                  <span className="font-mono-num font-semibold text-amber-800 dark:text-amber-400">
                    {formatInr(data.kpis.totalCustomerWalletInr ?? 0)}
                  </span>{' '}
                  · Repeat guests {data.kpis.repeatCustomerPercent}%
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/crm')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-amber-700 hover:text-amber-800 dark:hover:text-amber-400 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap transition-colors"
            >
              <span>View Users & Wallets</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <DataPanel
              title="Revenue Trend"
              subtitle={
                isTodaySelected
                  ? 'Recorded order revenue for today'
                  : `Recorded order revenue · ${rangeLabel}`
              }
              className="xl:col-span-2"
            >
              {data.salesTrend.length === 0 ? (
                <EmptyState
                  title="No orders recorded in this window"
                  description="Create an order via POS or Customer QR Menu to see live revenue trends."
                />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.salesTrend} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,113,108,0.16)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: '#78716C' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => `₹${v}`}
                        tick={{ fontSize: 11, fill: '#78716C' }}
                        axisLine={false}
                        tickLine={false}
                        width={64}
                      />
                      <Tooltip
                        formatter={(val: unknown) => [formatInr(Number(val)), 'Revenue']}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E7E5E4',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenueInr"
                        stroke="#B45309"
                        strokeWidth={2}
                        fill="#B45309"
                        fillOpacity={0.12}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </DataPanel>

            <DataPanel
              title="Payment & Channel Split"
              subtitle="Verified completed settlements"
            >
              <div className="space-y-5">
                <div>
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-2.5">
                    By Payment Method
                  </div>
                  {data.paymentBreakdown.length === 0 ? (
                    <p className="text-xs text-stone-500">No settlements yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.paymentBreakdown.map((pm) => {
                        const pct =
                          data.kpis.periodRevenueInr > 0
                            ? Math.round((pm.amountInr / data.kpis.periodRevenueInr) * 100)
                            : 0;
                        return (
                          <div key={pm.method}>
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="font-medium text-stone-800 dark:text-stone-200">
                                {pm.method}
                              </span>
                              <span className="font-mono-num text-stone-600 dark:text-stone-300">
                                {formatInr(pm.amountInr)} · {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-700 rounded-full"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-stone-200 dark:border-stone-800">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-2.5">
                    By Order Channel
                  </div>
                  <div className="space-y-2">
                    {data.orderTypeBreakdown.map((ch) => (
                      <div key={ch.type} className="flex items-center justify-between text-xs">
                        <span className="capitalize text-stone-700 dark:text-stone-300">
                          {ch.type}
                        </span>
                        <span className="font-mono-num text-stone-600 dark:text-stone-400">
                          {ch.count} orders · {formatInr(ch.revenueInr)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-stone-200 dark:border-stone-800 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-stone-500">Repeat Guests</div>
                    <div className="font-mono-num text-base font-bold mt-0.5">
                      {data.kpis.repeatCustomerPercent}%
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-500">Guest Rating</div>
                    <div className="font-mono-num text-base font-bold mt-0.5">
                      {data.kpis.avgRating > 0 ? `${data.kpis.avgRating} / 5.0` : 'No ratings'}
                    </div>
                  </div>
                </div>
              </div>
            </DataPanel>
          </div>

          {/* Best-Selling Dishes */}
          <DataPanel
            title="Best-Selling Dishes"
            subtitle="Ranked by recorded sales volume"
              action={
                <button
                  type="button"
                  onClick={() => navigate('/menu')}
                  className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  Menu <ArrowUpRight className="w-3 h-3" />
                </button>
              }
            >
              {data.popularItems.length === 0 ? (
                <p className="text-xs text-stone-500">No dish sales recorded yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800">
                  {data.popularItems.map((item, idx) => (
                    <div key={item.name} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                          {idx + 1}. {item.name}
                        </div>
                        <div className="text-xs text-stone-500 font-mono-num">
                          {item.quantity} portions sold
                        </div>
                      </div>
                      <div className="text-sm font-semibold font-mono-num text-stone-900 dark:text-stone-100 shrink-0">
                        {formatInr(item.revenueInr)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
          </DataPanel>

          {/* Recent Orders Ledger */}
          <DataPanel
            title="Recent Orders"
            subtitle="Live transactional order stream from POS, QR Tables, and Delivery"
            noPadding
            action={
              <button
                type="button"
                onClick={() => navigate('/pos')}
                className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
              >
                Open POS Terminal
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400">
                    <th className="py-3 px-5 font-medium">Order</th>
                    <th className="py-3 px-4 font-medium">Guest & Channel</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Payment</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
                  {data.recentOrders.map((ord) => (
                    <tr
                      key={ord.id}
                      className="hover:bg-stone-50 dark:hover:bg-stone-900/40 transition-colors"
                    >
                      <td className="py-3 px-5 font-mono-num font-medium text-stone-900 dark:text-stone-100 whitespace-nowrap">
                        {ord.orderNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-stone-800 dark:text-stone-200">
                          {ord.customerName}
                        </div>
                        <div className="text-xs text-stone-500 capitalize">
                          {ord.orderType.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 capitalize text-xs font-medium text-stone-700 dark:text-stone-300">
                        {ord.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 capitalize text-xs">
                        <span
                          className={
                            ord.paymentStatus === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : ord.paymentStatus === 'refunded'
                              ? 'text-red-700 dark:text-red-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {formatPaymentStatusLabel(ord.paymentStatus)}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right font-mono-num font-semibold text-stone-900 dark:text-stone-100">
                        {formatInr(ord.totalInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </>
      )}
    </div>
  );
}
