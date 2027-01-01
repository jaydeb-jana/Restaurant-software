import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  Clock,
  Receipt,
  QrCode,
  Pencil,
  Plus,
  Search,
  Calendar,
  Sparkles,
  Phone,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  UtensilsCrossed,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  History,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatTableDisplayName } from '../../lib/restaurant-engine';
import { getTableShapeLabel } from '../../lib/table-geometry';
import { ModalDialog } from '../ui/Primitives';
import type { DiningTable } from '../../types/restaurant';
import type {
  TableInsightsRange,
  TableInsightsResponse,
  TableLiveGuestEntry,
  TableOrderHistoryEntry,
} from '../../types/tableInsights';

type InsightsTab = 'live' | 'analytics' | 'history' | 'bookings';
type ChartMetric = 'revenue' | 'orders';

const RANGE_OPTIONS: Array<{ value: TableInsightsRange; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

function getTodayIsoLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDaysAgoIsoLocal(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCompactInr(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '₹0';
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(amount)}`;
}

function formatDuration(mins: number): string {
  if (!Number.isFinite(mins) || mins <= 0) return '< 1m';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function formatDateTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function getOrderStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'new':
      return {
        label: 'New',
        className:
          'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/40 dark:border-sky-500/40',
      };
    case 'accepted':
      return {
        label: 'Accepted',
        className:
          'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-400/40 dark:border-indigo-500/40',
      };
    case 'preparing':
      return {
        label: 'Preparing',
        className:
          'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/40 dark:border-amber-500/40',
      };
    case 'ready':
      return {
        label: 'Ready',
        className:
          'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/40 dark:border-emerald-500/40',
      };
    case 'served':
      return {
        label: 'Served',
        className:
          'bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-400/40 dark:border-teal-500/40',
      };
    case 'held':
      return {
        label: 'On Hold',
        className:
          'bg-orange-500/15 text-orange-800 dark:text-orange-200 border-orange-400/40 dark:border-orange-500/40',
      };
    case 'completed':
      return {
        label: 'Completed',
        className:
          'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-400/35 dark:border-emerald-600/35',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        className:
          'bg-red-500/12 text-red-700 dark:text-red-300 border-red-400/35 dark:border-red-600/35',
      };
    default:
      return {
        label: status.replace(/_/g, ' '),
        className:
          'bg-stone-500/12 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700',
      };
  }
}

function getPaymentBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'paid':
      return {
        label: 'Paid',
        className: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
      };
    case 'partial':
      return {
        label: 'Partial',
        className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        className: 'bg-stone-500/15 text-stone-700 dark:text-stone-300',
      };
    default:
      return {
        label: 'Unpaid',
        className: 'bg-red-500/12 text-red-700 dark:text-red-300',
      };
  }
}

function getOrderTypeLabel(orderType: string): string {
  switch (orderType) {
    case 'qr_table':
      return 'QR Order';
    case 'waiter':
      return 'Waiter';
    case 'dine_in':
      return 'Dine-in';
    case 'takeaway':
      return 'Takeaway';
    case 'delivery':
      return 'Delivery';
    case 'online':
      return 'Online';
    default:
      return orderType.replace(/_/g, ' ');
  }
}

function getReservationBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed', className: 'bg-sky-500/15 text-sky-800 dark:text-sky-200' };
    case 'seated':
      return { label: 'Seated', className: 'bg-amber-500/15 text-amber-800 dark:text-amber-200' };
    case 'completed':
      return { label: 'Completed', className: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' };
    case 'cancelled':
      return { label: 'Cancelled', className: 'bg-red-500/12 text-red-700 dark:text-red-300' };
    case 'no_show':
      return { label: 'No Show', className: 'bg-stone-500/15 text-stone-700 dark:text-stone-300' };
    default:
      return { label: status.replace(/_/g, ' '), className: 'bg-stone-500/15 text-stone-700 dark:text-stone-300' };
  }
}

function MiniKpiCard({
  label,
  value,
  meta,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'neutral' | 'amber' | 'emerald' | 'sky' | 'red';
}) {
  const toneClass =
    tone === 'amber'
      ? 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60'
      : tone === 'emerald'
      ? 'bg-emerald-50/65 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/50'
      : tone === 'sky'
      ? 'bg-sky-50/65 dark:bg-sky-950/20 border-sky-200/80 dark:border-sky-800/50'
      : tone === 'red'
      ? 'bg-red-50/65 dark:bg-red-950/20 border-red-200/80 dark:border-red-800/50'
      : 'bg-stone-50/80 dark:bg-stone-900/55 border-stone-200/75 dark:border-stone-800';

  const valueClass =
    tone === 'amber'
      ? 'text-amber-800 dark:text-amber-300'
      : tone === 'emerald'
      ? 'text-emerald-800 dark:text-emerald-300'
      : tone === 'sky'
      ? 'text-sky-800 dark:text-sky-300'
      : tone === 'red'
      ? 'text-red-700 dark:text-red-300'
      : 'text-stone-900 dark:text-stone-100';

  return (
    <div className={`rounded-xl border px-3 py-2.5 min-w-0 ${toneClass}`}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 truncate">
        {label}
      </div>
      <div className={`mt-1 font-display text-base sm:text-lg font-bold tabular-nums truncate ${valueClass}`}>
        {value}
      </div>
      {meta && (
        <div className="mt-0.5 text-[10px] text-stone-500 dark:text-stone-400 truncate tabular-nums">
          {meta}
        </div>
      )}
    </div>
  );
}

function CustomChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ payload?: { orders?: number; guests?: number; revenueInr?: number; date?: string } }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3 py-2 shadow-lg text-xs">
      <div className="font-bold text-stone-900 dark:text-stone-100 mb-1">
        {label}
        {row.date && row.date !== label ? (
          <span className="ml-1.5 font-normal text-[10px] text-stone-400">{row.date}</span>
        ) : null}
      </div>
      <div className="space-y-0.5 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-stone-500 dark:text-stone-400">Revenue</span>
          <span className="font-bold text-emerald-700 dark:text-emerald-400">
            {formatInr(Number(row.revenueInr || 0))}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-stone-500 dark:text-stone-400">Orders</span>
          <span className="font-semibold text-stone-900 dark:text-stone-100">
            {Number(row.orders || 0)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-stone-500 dark:text-stone-400">Guests</span>
          <span className="font-semibold text-stone-900 dark:text-stone-100">
            {Number(row.guests || 0)}
          </span>
        </div>
      </div>
    </div>
  );
}

function LiveGuestCard({ guest }: { guest: TableLiveGuestEntry }) {
  const [expanded, setExpanded] = useState(false);
  const statusBadge = getOrderStatusBadge(guest.status);
  const paymentBadge = getPaymentBadge(guest.paymentStatus);
  const hasMultipleOrders = (guest.ordersCount || 1) > 1;
  const orderList = guest.orders && guest.orders.length > 0 ? guest.orders : [];

  return (
    <div className="rounded-xl border border-stone-200/85 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
              {guest.customerName || 'Walk-in Guest'}
            </span>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
            {hasMultipleOrders && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold tabular-nums">
                {guest.ordersCount} orders
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
            <span className="font-mono">
              {hasMultipleOrders
                ? `${guest.orderNumber} +${guest.ordersCount - 1} more`
                : guest.orderNumber}
            </span>
            {!hasMultipleOrders && (
              <>
                <span>·</span>
                <span>{getOrderTypeLabel(guest.orderType)}</span>
              </>
            )}
            {guest.customerPhone && (
              <>
                <span>·</span>
                <a
                  href={`tel:${guest.customerPhone}`}
                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline"
                >
                  <Phone className="w-3 h-3" />
                  {guest.customerPhone}
                </a>
              </>
            )}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 tabular-nums">
            {formatInr(guest.totalInr)}
          </div>
          <span
            className={`mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${paymentBadge.className}`}
          >
            {paymentBadge.label}
            {guest.balanceDueInr > 0 && guest.paymentStatus === 'partial'
              ? ` · Due ${formatInr(guest.balanceDueInr)}`
              : ''}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-300">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          Seated {formatDuration(guest.seatedMinutes)}
          <span className="text-stone-400 dark:text-stone-500">
            (since {formatTimeShort(guest.createdAt)})
          </span>
        </span>
        {guest.paymentMethod && (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            {guest.paymentMethod}
          </span>
        )}
      </div>

      <div className="mt-2 pt-2 border-t border-stone-100 dark:border-stone-800/80">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 text-left text-xs text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 transition-colors"
        >
          <span className="truncate">
            <strong className="font-semibold text-stone-800 dark:text-stone-200 tabular-nums">
              {guest.itemsCount} {guest.itemsCount === 1 ? 'item' : 'items'}:
            </strong>{' '}
            {guest.itemsSummary}
          </span>
          {(guest.items.length > 0 || hasMultipleOrders) &&
            (expanded ? (
              <ChevronUp className="w-4 h-4 shrink-0 text-stone-400" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0 text-stone-400" />
            ))}
        </button>

        {expanded && hasMultipleOrders && orderList.length > 0 && (
          <div className="mt-2 space-y-2">
            {orderList.map((ord) => {
              const ordStatus = getOrderStatusBadge(ord.status);
              const ordPay = getPaymentBadge(ord.paymentStatus);
              return (
                <div
                  key={ord.orderId}
                  className="rounded-lg bg-stone-50 dark:bg-stone-900/60 p-2.5 border border-stone-200/70 dark:border-stone-800 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-stone-800 dark:text-stone-100">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${ordStatus.className}`}
                      >
                        {ordStatus.label}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${ordPay.className}`}>
                        {ordPay.label}
                      </span>
                    </div>
                    <span className="font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                      {formatInr(ord.totalInr)} · {formatTimeShort(ord.createdAt)}
                    </span>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-stone-200/60 dark:border-stone-800">
                    {ord.items.map((item, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-stone-800 dark:text-stone-100 tabular-nums">
                            {item.quantity}×
                          </span>{' '}
                          <span className="text-stone-700 dark:text-stone-200">{item.name}</span>
                          {item.variantName && (
                            <span className="text-stone-400 dark:text-stone-500">
                              {' '}
                              ({item.variantName})
                            </span>
                          )}
                          <span className="ml-1.5 text-[10px] uppercase tracking-wide text-stone-400 dark:text-stone-500">
                            {item.kitchenStatus.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="font-medium text-stone-700 dark:text-stone-200 tabular-nums shrink-0">
                          {formatInr(item.lineTotalInr)}
                        </span>
                      </div>
                    ))}
                  </div>
                  {ord.notes && (
                    <div className="text-[10px] text-amber-800 dark:text-amber-300">
                      Note: {ord.notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {expanded && !hasMultipleOrders && guest.items.length > 0 && (
          <div className="mt-2 space-y-1.5 rounded-lg bg-stone-50 dark:bg-stone-900/60 p-2.5 border border-stone-100 dark:border-stone-800">
            {guest.items.map((item, idx) => (
              <div key={idx} className="flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-stone-800 dark:text-stone-100 tabular-nums">
                    {item.quantity}×
                  </span>{' '}
                  <span className="text-stone-700 dark:text-stone-200">{item.name}</span>
                  {item.variantName && (
                    <span className="text-stone-400 dark:text-stone-500"> ({item.variantName})</span>
                  )}
                  {item.addons && item.addons.length > 0 && (
                    <div className="text-[10px] text-stone-500 dark:text-stone-400">
                      + {item.addons.map((a) => a.name).join(', ')}
                    </div>
                  )}
                  <span className="ml-1.5 text-[10px] uppercase tracking-wide text-stone-400 dark:text-stone-500">
                    {item.kitchenStatus.replace(/_/g, ' ')}
                  </span>
                </div>
                <span className="font-medium text-stone-700 dark:text-stone-200 tabular-nums shrink-0">
                  {formatInr(item.lineTotalInr)}
                </span>
              </div>
            ))}
            {guest.notes && (
              <div className="pt-1.5 mt-1 border-t border-stone-200/70 dark:border-stone-800 text-[11px] text-amber-800 dark:text-amber-300">
                Note: {guest.notes}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function HistoryOrderCard({
  order,
  expanded,
  onToggle,
}: {
  order: TableOrderHistoryEntry;
  expanded: boolean;
  onToggle: () => void;
}) {
  const statusBadge = getOrderStatusBadge(order.status);
  const paymentBadge = getPaymentBadge(order.paymentStatus);

  return (
    <div
      className={`rounded-xl border bg-white dark:bg-[#1E2630] transition-colors overflow-hidden ${
        expanded
          ? 'border-amber-300 dark:border-amber-700/70 shadow-xs'
          : 'border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full p-3 text-left transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                {order.customerName}
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${paymentBadge.className}`}
              >
                {paymentBadge.label}
              </span>
              {order.cancelledItemsCount > 0 && order.status !== 'cancelled' && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/12 text-red-700 dark:text-red-300 text-[10px] font-semibold tabular-nums">
                  <XCircle className="w-2.5 h-2.5" />
                  {order.cancelledItemsCount} cancelled
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
              <span className="font-mono">{order.orderNumber}</span>
              <span>·</span>
              <span>{formatDateTimeShort(order.createdAt)}</span>
              {order.customerPhone && (
                <>
                  <span>·</span>
                  <span>{order.customerPhone}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2 shrink-0">
            <div className="text-right">
              <div className="font-display text-sm font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                {formatInr(order.totalInr)}
              </div>
              <div className="text-[10px] text-stone-500 dark:text-stone-400 tabular-nums">
                {order.durationMins > 0 ? formatDuration(order.durationMins) : ''}
                {order.paymentMethod ? ` · ${order.paymentMethod.toUpperCase()}` : ''}
              </div>
            </div>
            {expanded ? (
              <ChevronUp className="w-4 h-4 mt-0.5 text-amber-700 dark:text-amber-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 mt-0.5 text-stone-400 shrink-0" />
            )}
          </div>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-300">
          <span className="truncate">
            <span className="font-medium tabular-nums">
              {order.itemsCount} {order.itemsCount === 1 ? 'item' : 'items'}:
            </span>{' '}
            {order.itemsSummary}
          </span>
          <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">
            {expanded ? 'Hide details' : 'View details'}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3.5 pt-2.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/45 space-y-3">
          {/* Meta Details Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/70 dark:border-stone-800 px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-wide text-stone-400">
                Source
              </div>
              <div className="mt-0.5 font-semibold text-stone-800 dark:text-stone-100">
                {getOrderTypeLabel(order.orderType)}
              </div>
            </div>
            <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/70 dark:border-stone-800 px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-wide text-stone-400">
                Ordered At
              </div>
              <div className="mt-0.5 font-semibold text-stone-800 dark:text-stone-100 tabular-nums">
                {formatTimeShort(order.createdAt)}
              </div>
            </div>
            <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/70 dark:border-stone-800 px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-wide text-stone-400">
                {order.completedAt ? 'Closed At' : 'Last Update'}
              </div>
              <div className="mt-0.5 font-semibold text-stone-800 dark:text-stone-100 tabular-nums">
                {formatTimeShort(order.completedAt || order.updatedAt)}
              </div>
            </div>
            <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/70 dark:border-stone-800 px-2.5 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-wide text-stone-400">
                Phone
              </div>
              {order.customerPhone ? (
                <a
                  href={`tel:${order.customerPhone}`}
                  className="mt-0.5 inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400 hover:underline tabular-nums"
                >
                  <Phone className="w-2.5 h-2.5" />
                  {order.customerPhone}
                </a>
              ) : (
                <div className="mt-0.5 font-semibold text-stone-400">—</div>
              )}
            </div>
          </div>

          {/* Itemized Dish Breakdown */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-1.5">
              Ordered Dishes ({order.items.length})
            </div>
            {order.items.length === 0 ? (
              <div className="text-xs text-stone-500 dark:text-stone-400 py-2">
                No itemized dishes recorded for this order.
              </div>
            ) : (
              <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/75 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800/80">
                {order.items.map((item, idx) => {
                  const isCancelled = item.kitchenStatus === 'cancelled';
                  return (
                    <div
                      key={idx}
                      className={`px-3 py-2 flex items-start justify-between gap-2 text-xs ${
                        isCancelled ? 'bg-red-50/45 dark:bg-red-950/15' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-bold tabular-nums ${
                              isCancelled
                                ? 'text-red-600 dark:text-red-400 line-through'
                                : 'text-stone-900 dark:text-stone-100'
                            }`}
                          >
                            {item.quantity}×
                          </span>
                          <span
                            className={`font-medium ${
                              isCancelled
                                ? 'text-red-700 dark:text-red-300 line-through'
                                : 'text-stone-800 dark:text-stone-100'
                            }`}
                          >
                            {item.name}
                          </span>
                          {item.variantName && (
                            <span className="text-[11px] text-stone-400">
                              ({item.variantName})
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide ${
                              isCancelled
                                ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                                : item.kitchenStatus === 'served'
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                            }`}
                          >
                            {item.kitchenStatus.replace(/_/g, ' ')}
                          </span>
                        </div>
                        {item.addons && item.addons.length > 0 && (
                          <div className="mt-0.5 text-[10px] text-stone-500 dark:text-stone-400">
                            Add-ons: {item.addons.map((a) => `${a.name} (${formatInr(a.price)})`).join(', ')}
                          </div>
                        )}
                        {item.specialInstructions && (
                          <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                            Note: {item.specialInstructions}
                          </div>
                        )}
                      </div>
                      <div
                        className={`font-semibold tabular-nums shrink-0 ${
                          isCancelled
                            ? 'text-red-600 dark:text-red-400 line-through'
                            : 'text-stone-900 dark:text-stone-100'
                        }`}
                      >
                        {formatInr(item.lineTotalInr)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Full Bill Breakdown */}
          <div className="rounded-lg bg-white dark:bg-[#1E2630] border border-stone-200/75 dark:border-stone-800 p-3 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
              <span>Subtotal</span>
              <span>{formatInr(order.subtotalInr)}</span>
            </div>
            {order.discountInr > 0 && (
              <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                <span>Discount</span>
                <span>−{formatInr(order.discountInr)}</span>
              </div>
            )}
            {order.taxInr > 0 && (
              <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                <span>Tax / GST</span>
                <span>{formatInr(order.taxInr)}</span>
              </div>
            )}
            {order.serviceChargeInr > 0 && (
              <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                <span>Service Charge</span>
                <span>{formatInr(order.serviceChargeInr)}</span>
              </div>
            )}
            <div className="pt-1.5 border-t border-stone-200/80 dark:border-stone-700 flex items-center justify-between font-bold text-sm text-stone-900 dark:text-stone-100">
              <span>Total Bill</span>
              <span>{formatInr(order.totalInr)}</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
              <span>
                Paid{order.paymentMethod ? ` (${order.paymentMethod.toUpperCase()})` : ''}
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {formatInr(order.paidInr)}
              </span>
            </div>
            {order.balanceDueInr > 0 && order.status !== 'cancelled' && (
              <div className="flex items-center justify-between text-[11px] text-red-700 dark:text-red-400 font-semibold">
                <span>Balance Due</span>
                <span>{formatInr(order.balanceDueInr)}</span>
              </div>
            )}
          </div>

          {order.notes && (
            <div className="rounded-lg bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
              <strong className="font-semibold">Order Note:</strong> {order.notes}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TableInsightsModal({
  table,
  open,
  onClose,
  canManageTables,
  onOpenQr,
  onEditTable,
  onNewOrder,
}: {
  table: DiningTable | null;
  open: boolean;
  onClose: () => void;
  canManageTables: boolean;
  onOpenQr: (table: DiningTable) => void;
  onEditTable: (table: DiningTable) => void;
  onNewOrder: (table: DiningTable) => void;
}) {
  const [activeTab, setActiveTab] = useState<InsightsTab>('live');
  const [range, setRange] = useState<TableInsightsRange>('all');
  const [customStartDate, setCustomStartDate] = useState<string>(() => getDaysAgoIsoLocal(6));
  const [customEndDate, setCustomEndDate] = useState<string>(() => getTodayIsoLocal());
  const [historySearch, setHistorySearch] = useState('');
  const [expandedHistoryOrderId, setExpandedHistoryOrderId] = useState<number | null>(null);
  const [dailyMetric, setDailyMetric] = useState<ChartMetric>('revenue');
  const [hourlyMetric, setHourlyMetric] = useState<ChartMetric>('orders');

  const tableId = table?.id ?? null;

  const queryParams = useMemo(() => {
    const params = new URLSearchParams({ range });
    if (range === 'custom' && customStartDate && customEndDate) {
      params.set('startDate', customStartDate);
      params.set('endDate', customEndDate);
    }
    return params.toString();
  }, [range, customStartDate, customEndDate]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery<TableInsightsResponse>({
    queryKey: ['table-insights', tableId, range, range === 'custom' ? customStartDate : '', range === 'custom' ? customEndDate : ''],
    queryFn: () => apiFetch(`/api/tables/${tableId}/insights?${queryParams}`),
    enabled: open && Boolean(tableId),
    staleTime: 10_000,
    refetchOnWindowFocus: false,
  });

  const filteredHistory = useMemo(() => {
    const rows = data?.history || [];
    const q = historySearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.itemsSummary.toLowerCase().includes(q) ||
        o.status.toLowerCase().includes(q)
    );
  }, [data?.history, historySearch]);

  const activeHours = useMemo(() => {
    const list = data?.hourlyDistribution || [];
    const nonZero = list.filter((h) => h.orders > 0);
    if (nonZero.length === 0) return list.filter((h) => h.hour >= 10 && h.hour <= 22);
    const minHour = Math.max(0, Math.min(...nonZero.map((h) => h.hour)) - 1);
    const maxHour = Math.min(23, Math.max(...nonZero.map((h) => h.hour)) + 1);
    return list.filter((h) => h.hour >= minHour && h.hour <= maxHour);
  }, [data?.hourlyDistribution]);

  const peakDailyValue = useMemo(() => {
    const rows = data?.dailyTrend || [];
    if (rows.length === 0) return 0;
    return Math.max(
      ...rows.map((d) => (dailyMetric === 'revenue' ? d.revenueInr : d.orders)),
      0
    );
  }, [data?.dailyTrend, dailyMetric]);

  const dailySummary = useMemo(() => {
    const rows = data?.dailyTrend || [];
    const totalRevenue = rows.reduce((s, d) => s + d.revenueInr, 0);
    const totalOrders = rows.reduce((s, d) => s + d.orders, 0);
    const activeDays = rows.filter((d) => d.orders > 0).length;
    const bestDay = rows.reduce<(typeof rows)[number] | null>((best, d) => {
      if (d.orders === 0) return best;
      if (!best) return d;
      const curVal = dailyMetric === 'revenue' ? d.revenueInr : d.orders;
      const bestVal = dailyMetric === 'revenue' ? best.revenueInr : best.orders;
      return curVal > bestVal ? d : best;
    }, null);
    return { totalRevenue, totalOrders, activeDays, bestDay };
  }, [data?.dailyTrend, dailyMetric]);

  const peakHourValue = useMemo(() => {
    if (activeHours.length === 0) return 0;
    return Math.max(
      ...activeHours.map((h) => (hourlyMetric === 'revenue' ? h.revenueInr : h.orders)),
      0
    );
  }, [activeHours, hourlyMetric]);

  const paymentBreakdownFiltered = useMemo(() => {
    const raw = (data?.paymentBreakdown || []).filter(
      (p) => p.method && p.method.trim().toLowerCase() !== 'online'
    );
    const total = raw.reduce((s, p) => s + p.amountInr, 0);
    return raw.map((p) => ({
      ...p,
      percentage: total > 0 ? Math.round((p.amountInr / total) * 100) : 0,
    }));
  }, [data?.paymentBreakdown]);

  const maxTopItemQty = useMemo(() => {
    const items = data?.topItems || [];
    return items.length > 0 ? Math.max(...items.map((i) => i.qty), 1) : 1;
  }, [data?.topItems]);

  if (!table) return null;

  const displayName = formatTableDisplayName(table.tableNumber);
  const liveStatus = data?.table.status || table.status;
  const statusLabel =
    liveStatus === 'occupied'
      ? 'Occupied'
      : liveStatus === 'cleaning_required' || String(liveStatus) === 'needs_cleaning'
      ? 'Cleaning'
      : liveStatus === 'reserved'
      ? 'Reserved'
      : 'Available';

  const subtitleParts = [
    data?.table.zone || table.zone,
    `${data?.table.capacity || table.capacity} seats`,
    getTableShapeLabel(data?.table.shape || table.shape),
    statusLabel,
  ];
  if (data?.table.assignedWaiterName) {
    subtitleParts.push(`Waiter: ${data.table.assignedWaiterName}`);
  }

  const showSharedDateFilter = activeTab === 'live' || activeTab === 'analytics' || activeTab === 'history';
  const activeRangeLabel =
    range === 'custom' && customStartDate && customEndDate
      ? `${customStartDate} – ${customEndDate}`
      : RANGE_OPTIONS.find((r) => r.value === range)?.label || 'All Time';

  const tabs: Array<{
    id: InsightsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'live',
      label: 'Seated Now',
      icon: Users,
      badge: data?.live.uniqueCustomersCount ?? data?.live.currentGuests.length ?? 0,
    },
    { id: 'analytics', label: 'Analytics', icon: TrendingUp },
    {
      id: 'history',
      label: 'History',
      icon: History,
      badge: data?.history.length || undefined,
    },
    {
      id: 'bookings',
      label: 'Bookings',
      icon: Calendar,
      badge: (data?.reservations.length || 0) + (data?.cleaningHistory.length || 0) || undefined,
    },
  ];

  const footerNode = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => onOpenQr(table)}
        className="flex-1 min-w-[100px] inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-xs font-semibold transition-colors whitespace-nowrap"
      >
        <QrCode className="w-3.5 h-3.5 shrink-0" />
        <span>Table QR</span>
      </button>
      <button
        type="button"
        onClick={() => onNewOrder(table)}
        className="flex-1 min-w-[108px] inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
      >
        <Plus className="w-3.5 h-3.5 shrink-0" />
        <span>New Order</span>
      </button>
      {canManageTables && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onEditTable(table);
          }}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <Pencil className="w-3.5 h-3.5 shrink-0" />
          <span>Edit</span>
        </button>
      )}
    </div>
  );

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={displayName}
      subtitle={subtitleParts.join(' · ')}
      maxWidth="max-w-3xl"
      footer={footerNode}
    >
      <div className="space-y-3.5">
        {/* Segmented Navigation Tabs + Refresh */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-1 p-1 rounded-xl bg-stone-100/90 dark:bg-stone-900/80 border border-stone-200/70 dark:border-stone-800 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                    isActive
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs border border-stone-200/80 dark:border-stone-700'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums ${
                        isActive
                          ? tab.id === 'live'
                            ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                          : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            aria-label="Refresh table insights"
            title="Refresh"
            className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Shared Date Filter Bar (applies to Seated Now, Analytics & History) */}
        {showSharedDateFilter && (
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 p-2 space-y-2">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {RANGE_OPTIONS.map((opt) => {
                const isSelected = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRange(opt.value)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all ${
                      isSelected
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'bg-white dark:bg-[#1E2630] text-stone-600 dark:text-stone-300 border border-stone-200/75 dark:border-stone-700/80 hover:border-amber-400/60 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {range === 'custom' && (
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-200/70 dark:border-stone-800">
                <label className="block min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                    From Date
                  </span>
                  <input
                    type="date"
                    value={customStartDate}
                    max={customEndDate || getTodayIsoLocal()}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E2630] text-xs font-medium text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30"
                  />
                </label>
                <label className="block min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1">
                    To Date
                  </span>
                  <input
                    type="date"
                    value={customEndDate}
                    min={customStartDate || undefined}
                    max={getTodayIsoLocal()}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E2630] text-xs font-medium text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Loading / Error states */}
        {isLoading ? (
          <div className="space-y-3 py-2" role="status" aria-label="Loading table insights">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[72px] rounded-xl rc-skeleton" />
              ))}
            </div>
            <div className="h-28 rounded-xl rc-skeleton" />
            <div className="h-28 rounded-xl rc-skeleton" />
          </div>
        ) : isError || !data ? (
          <div className="rounded-2xl border border-red-200/80 dark:border-red-900/50 bg-red-50/60 dark:bg-red-950/20 p-5 text-center">
            <AlertCircle className="w-6 h-6 text-red-600 dark:text-red-400 mx-auto" />
            <p className="mt-2 text-sm font-semibold text-red-800 dark:text-red-200">
              Could not load table insights
            </p>
            <p className="mt-1 text-xs text-red-700/80 dark:text-red-300/80">
              Please check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* TAB 1: SEATED NOW */}
            {activeTab === 'live' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <MiniKpiCard
                    label="Total Income"
                    value={formatInr(data.selectedRange.revenueInr)}
                    meta={activeRangeLabel}
                    tone="emerald"
                  />
                  <MiniKpiCard
                    label="Unique Customers"
                    value={data.live.uniqueCustomersCount ?? data.live.currentGuests.length}
                    meta={
                      data.live.activeOrdersCount > 0
                        ? `${data.live.activeOrdersCount} active ${data.live.activeOrdersCount === 1 ? 'order' : 'orders'}`
                        : 'Empty now'
                    }
                    tone={
                      (data.live.uniqueCustomersCount ?? data.live.currentGuests.length) > 0
                        ? 'amber'
                        : 'neutral'
                    }
                  />
                  <MiniKpiCard
                    label="Total Guests"
                    value={data.selectedRange.guestsCount}
                    meta={`${data.selectedRange.ordersCount} ${data.selectedRange.ordersCount === 1 ? 'order' : 'orders'}`}
                    tone="sky"
                  />
                  <MiniKpiCard
                    label="Cancelled Dishes"
                    value={data.selectedRange.cancelledItemsCount}
                    meta={
                      data.selectedRange.cancelledOrdersCount > 0
                        ? `${data.selectedRange.cancelledOrdersCount} cancelled ${data.selectedRange.cancelledOrdersCount === 1 ? 'order' : 'orders'}`
                        : 'No cancellations'
                    }
                    tone={data.selectedRange.cancelledItemsCount > 0 ? 'red' : 'neutral'}
                  />
                </div>

                {/* Currently Seated Unique Customers List */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Currently Seated Customers ({data.live.currentGuests.length})
                    </h4>
                    {data.live.activeOrdersCount > data.live.currentGuests.length && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium tabular-nums">
                        {data.live.activeOrdersCount} active orders combined
                      </span>
                    )}
                  </div>

                  {data.live.currentGuests.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/40 py-8 px-4 text-center">
                      <UserCheck className="w-7 h-7 text-stone-400 dark:text-stone-500 mx-auto" />
                      <p className="mt-2 text-sm font-semibold text-stone-800 dark:text-stone-200">
                        {data.live.recordedGuestCount > 0
                          ? `${data.live.recordedGuestCount} guests marked seated, no active orders yet`
                          : 'No guests seated right now'}
                      </p>
                      <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                        When diners scan the QR or staff place an order for {displayName}, their live details appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {data.live.currentGuests.map((guest) => (
                        <LiveGuestCard key={guest.customerKey || guest.orderId} guest={guest} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: ANALYTICS */}
            {activeTab === 'analytics' && (
              <div className="space-y-4">
                {/* Selected Range KPI Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <MiniKpiCard
                    label="Total Income"
                    value={formatInr(data.selectedRange.revenueInr)}
                    meta={`Avg bill ${formatInr(data.selectedRange.avgBillInr)}`}
                    tone="emerald"
                  />
                  <MiniKpiCard
                    label="Total Guests"
                    value={data.selectedRange.guestsCount}
                    meta={`${data.selectedRange.completedOrdersCount} completed · ${data.selectedRange.cancelledOrdersCount} cancelled`}
                    tone="sky"
                  />
                  <MiniKpiCard
                    label="Cancelled Dishes"
                    value={data.selectedRange.cancelledItemsCount}
                    meta={`${data.selectedRange.ordersCount} total ${data.selectedRange.ordersCount === 1 ? 'order' : 'orders'}`}
                    tone={data.selectedRange.cancelledItemsCount > 0 ? 'red' : 'neutral'}
                  />
                  <MiniKpiCard
                    label="Avg Stay"
                    value={
                      data.selectedRange.avgDurationMins > 0
                        ? formatDuration(data.selectedRange.avgDurationMins)
                        : '—'
                    }
                    meta={`All-time avg: ${data.overall.avgDurationMins > 0 ? formatDuration(data.overall.avgDurationMins) : '—'}`}
                  />
                  <MiniKpiCard
                    label="QR Scans"
                    value={data.selectedRange.qrScansCount}
                    meta={`All-time: ${data.overall.qrScansCount}`}
                  />
                  <MiniKpiCard
                    label="Peak Hour"
                    value={data.selectedRange.peakHourLabel}
                    meta={
                      data.selectedRange.peakHourOrders > 0
                        ? `${data.selectedRange.peakHourOrders} orders at peak`
                        : 'No orders yet'
                    }
                    tone="amber"
                  />
                </div>

                {/* Enhanced Daily Activity Chart */}
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                    <div>
                      <h5 className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        {data.dailyTrendLabel || 'Last 7 Days Activity'}
                      </h5>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                        <span>
                          Total:{' '}
                          <strong className="font-semibold text-stone-800 dark:text-stone-200">
                            {dailyMetric === 'revenue'
                              ? formatInr(dailySummary.totalRevenue)
                              : `${dailySummary.totalOrders} orders`}
                          </strong>
                        </span>
                        {dailySummary.bestDay && (
                          <span>
                            Best:{' '}
                            <strong className="font-semibold text-amber-700 dark:text-amber-400">
                              {dailySummary.bestDay.label} (
                              {dailyMetric === 'revenue'
                                ? formatCompactInr(dailySummary.bestDay.revenueInr)
                                : `${dailySummary.bestDay.orders}`}
                              )
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDailyMetric('revenue')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                          dailyMetric === 'revenue'
                            ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        Revenue
                      </button>
                      <button
                        type="button"
                        onClick={() => setDailyMetric('orders')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                          dailyMetric === 'orders'
                            ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        Orders
                      </button>
                    </div>
                  </div>
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.dailyTrend}
                        margin={{ top: 6, right: 6, left: dailyMetric === 'revenue' ? -10 : -22, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,113,108,0.18)" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: '#78716c' }}
                          axisLine={false}
                          tickLine={false}
                          interval="preserveStartEnd"
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 10, fill: '#78716c' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) =>
                            dailyMetric === 'revenue' ? formatCompactInr(Number(v || 0)) : String(v)
                          }
                        />
                        <Tooltip cursor={{ fill: 'rgba(180,83,9,0.08)' }} content={<CustomChartTooltip />} />
                        <Bar
                          dataKey={dailyMetric === 'revenue' ? 'revenueInr' : 'orders'}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={34}
                        >
                          {data.dailyTrend.map((entry, idx) => {
                            const val = dailyMetric === 'revenue' ? entry.revenueInr : entry.orders;
                            const isPeak = peakDailyValue > 0 && val === peakDailyValue;
                            return (
                              <Cell
                                key={`${entry.date}-${idx}`}
                                fill={isPeak ? '#b45309' : val > 0 ? '#f59e0b' : 'rgba(168,162,158,0.22)'}
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Enhanced Orders by Hour (IST) Chart */}
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                    <div>
                      <h5 className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Orders by Hour (IST)
                      </h5>
                      <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                        {data.selectedRange.peakHourOrders > 0 ? (
                          <>
                            Peak rush:{' '}
                            <strong className="font-semibold text-sky-700 dark:text-sky-400">
                              {data.selectedRange.peakHourLabel}
                            </strong>{' '}
                            ({data.selectedRange.peakHourOrders}{' '}
                            {data.selectedRange.peakHourOrders === 1 ? 'order' : 'orders'})
                          </>
                        ) : (
                          `No activity in ${activeRangeLabel.toLowerCase()}`
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 shrink-0">
                      <button
                        type="button"
                        onClick={() => setHourlyMetric('orders')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                          hourlyMetric === 'orders'
                            ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        Orders
                      </button>
                      <button
                        type="button"
                        onClick={() => setHourlyMetric('revenue')}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                          hourlyMetric === 'revenue'
                            ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        Revenue
                      </button>
                    </div>
                  </div>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={activeHours}
                        margin={{ top: 6, right: 6, left: hourlyMetric === 'revenue' ? -10 : -22, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,113,108,0.18)" vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: '#78716c' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 10, fill: '#78716c' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) =>
                            hourlyMetric === 'revenue' ? formatCompactInr(Number(v || 0)) : String(v)
                          }
                        />
                        <Tooltip cursor={{ fill: 'rgba(14,165,233,0.08)' }} content={<CustomChartTooltip />} />
                        <Bar
                          dataKey={hourlyMetric === 'revenue' ? 'revenueInr' : 'orders'}
                          radius={[5, 5, 0, 0]}
                          maxBarSize={28}
                        >
                          {activeHours.map((entry) => {
                            const val = hourlyMetric === 'revenue' ? entry.revenueInr : entry.orders;
                            const isPeak = peakHourValue > 0 && val === peakHourValue;
                            return (
                              <Cell
                                key={entry.hour}
                                fill={isPeak ? '#0369a1' : val > 0 ? '#38bdf8' : 'rgba(168,162,158,0.22)'}
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Top Dishes + Payment Split */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3.5">
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                      <h5 className="text-xs font-bold text-stone-800 dark:text-stone-100">
                        Top Dishes at {displayName}
                      </h5>
                    </div>
                    {data.topItems.length === 0 ? (
                      <p className="text-xs text-stone-500 dark:text-stone-400 py-4 text-center">
                        No dish orders in this period.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {data.topItems.map((item) => (
                          <div key={item.itemName}>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-stone-800 dark:text-stone-100 truncate">
                                {item.itemName}
                              </span>
                              <span className="text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                                {item.qty}× · {formatInr(item.revenueInr)}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-amber-600 dark:bg-amber-500"
                                style={{ width: `${Math.max(8, Math.round((item.qty / maxTopItemQty) * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3.5">
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <CreditCard className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <h5 className="text-xs font-bold text-stone-800 dark:text-stone-100">
                        Payment Breakdown
                      </h5>
                    </div>
                    {paymentBreakdownFiltered.length === 0 ? (
                      <p className="text-xs text-stone-500 dark:text-stone-400 py-4 text-center">
                        No recorded payments in this period.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {paymentBreakdownFiltered.map((p) => (
                          <div key={p.method} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-wide text-stone-700 dark:text-stone-200">
                                {p.method}
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold tabular-nums">
                                  {p.percentage}%
                                </span>
                              </span>
                              <span className="font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                                {formatInr(p.amountInr)}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                                style={{ width: `${Math.max(4, p.percentage)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: FULL HISTORY */}
            {activeTab === 'history' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search guest, phone, order #, dish..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1E2630] text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/30"
                  />
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 py-10 px-4 text-center">
                    <Receipt className="w-6 h-6 text-stone-400 mx-auto" />
                    <p className="mt-2 text-sm font-semibold text-stone-800 dark:text-stone-200">
                      No orders found
                    </p>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {historySearch.trim()
                        ? 'Try a different search keyword or date range.'
                        : `${displayName} has no order history in this time period yet.`}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      <span>
                        Showing {filteredHistory.length}{' '}
                        {filteredHistory.length === 1 ? 'order' : 'orders'}
                        {data.selectedRange.ordersCount > 150 ? ' (latest 150)' : ''}
                      </span>
                      <span>Tap any order for full bill</span>
                    </div>
                    {filteredHistory.map((ord) => (
                      <HistoryOrderCard
                        key={ord.id}
                        order={ord}
                        expanded={expandedHistoryOrderId === ord.id}
                        onToggle={() =>
                          setExpandedHistoryOrderId((cur) => (cur === ord.id ? null : ord.id))
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: BOOKINGS & CLEANING LOGS */}
            {activeTab === 'bookings' && (
              <div className="space-y-5">
                {/* Reservations */}
                <div>
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Reservations ({data.reservations.length})
                    </h4>
                  </div>

                  {data.reservations.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 py-6 px-4 text-center text-xs text-stone-500 dark:text-stone-400">
                      No reservations linked to {displayName}.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {data.reservations.map((resv) => {
                        const badge = getReservationBadge(resv.status);
                        return (
                          <div
                            key={resv.id}
                            className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                                    {resv.customerName}
                                  </span>
                                  <span
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${badge.className}`}
                                  >
                                    {badge.label}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                                  {resv.reservationDate} · {resv.startTime} · {resv.guestCount}{' '}
                                  {resv.guestCount === 1 ? 'guest' : 'guests'} · {resv.durationMins}m
                                </div>
                              </div>
                              {resv.customerPhone && (
                                <a
                                  href={`tel:${resv.customerPhone}`}
                                  className="text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline shrink-0"
                                >
                                  {resv.customerPhone}
                                </a>
                              )}
                            </div>
                            {resv.specialRequests && (
                              <p className="mt-1.5 text-[11px] text-stone-600 dark:text-stone-300">
                                Note: {resv.specialRequests}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Cleaning & Staff Task History */}
                <div>
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Cleaning & Task History ({data.cleaningHistory.length})
                    </h4>
                  </div>

                  {data.cleaningHistory.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 py-6 px-4 text-center text-xs text-stone-500 dark:text-stone-400">
                      No cleaning or housekeeping logs for {displayName} yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {data.cleaningHistory.map((task) => {
                        const isDone = task.status === 'completed' || task.status === 'verified';
                        return (
                          <div
                            key={task.id}
                            className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#1E2630] p-3 flex items-start justify-between gap-2.5"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <CheckCircle2
                                className={`w-4 h-4 mt-0.5 shrink-0 ${
                                  isDone
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-500 dark:text-amber-400'
                                }`}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 break-words">
                                  {task.title}
                                </div>
                                <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                                  {task.assignedToName} · {formatDateTimeShort(task.createdAt)}
                                  {task.completedAt
                                    ? ` · Done ${formatTimeShort(task.completedAt)}`
                                    : ''}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                                isDone
                                  ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {task.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}
