import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Gem,
  IndianRupee,
  Lock,
  MessageSquareWarning,
  QrCode,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Star,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatInr } from '../../lib/restaurant-engine';
import { formatPaymentStatusLabel } from '../../lib/orders-helpers';
import {
  CUSTOMER_RANK_OPTIONS,
  getCustomerRankMeta,
  normalizeCustomerRank,
  type CustomerRankId,
} from '../../lib/customer-ranking';
import {
  isSafeCustomerAvatarUrl,
  matchesSelectedCustomer,
  previewWalletBalanceAfter,
  type ComplaintStatusValue,
  type OwnerComplaintItem,
} from '../../lib/customer-directory';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import type { CustomerRecord } from '../../types/restaurant';

export interface CrmOrderSummary {
  id: number;
  orderNumber: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  totalInr: number;
  tableLabel: string;
  zoneName: string;
  createdAt: string;
  items: Array<{
    id: number;
    itemName: string;
    variantName: string;
    quantity: number;
    lineTotalInr: number;
  }>;
}

export interface CrmWalletTxSummary {
  id: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderId: number | null;
  type: 'credit' | 'debit' | 'refund' | 'cashback' | string;
  amountInr: number;
  balanceAfterInr: number;
  description: string;
  performedByName: string;
  createdAt: string;
}

export interface CrmFeedbackSummary {
  id: number;
  customerId?: number | null;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  orderId?: number | null;
  orderNumber?: string;
  rating: number;
  foodRating: number;
  serviceRating: number;
  comment: string;
  createdAt: string;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function RankIcon({ rankId, className = 'w-3 h-3 shrink-0' }: { rankId: CustomerRankId; className?: string }) {
  if (rankId === 'vip') return <Crown className={className} />;
  if (rankId === 'premium') return <Gem className={className} />;
  if (rankId === 'good') return <Star className={className} />;
  return <UserIcon className={className} />;
}

export function CustomerRankBadge({
  membershipTier,
  compact = false,
  showRegular = false,
}: {
  membershipTier?: string | null;
  compact?: boolean;
  showRegular?: boolean;
}) {
  const meta = getCustomerRankMeta(membershipTier);
  if (meta.id === 'regular' && !showRegular) return null;
  return (
    <span
      data-testid={`customer-rank-badge-${meta.id}`}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${meta.badgeClass}`}
    >
      <RankIcon rankId={meta.id} className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export type EffectiveAccessStatus = 'active' | 'blocked' | 'suspended';

export function getEffectiveAccessStatus(customer?: CustomerRecord | null): EffectiveAccessStatus {
  if (!customer) return 'active';
  const raw = customer.accessStatus;
  if (raw === 'blocked') return 'blocked';
  if (raw === 'suspended') {
    if (customer.suspendedUntil) {
      const ts = new Date(customer.suspendedUntil).getTime();
      if (!Number.isNaN(ts) && ts <= Date.now()) {
        return 'active';
      }
    }
    return 'suspended';
  }
  return 'active';
}

export function formatAccessScopeLabel(scope?: string | null): string {
  if (scope === 'both') return 'This Account & This Device';
  if (scope === 'device') return 'This Device';
  return 'This Account';
}

export function CustomerAccessBadge({
  customer,
  compact = false,
}: {
  customer?: CustomerRecord | null;
  compact?: boolean;
}) {
  const status = getEffectiveAccessStatus(customer);
  if (status === 'active') return null;

  const isBlocked = status === 'blocked';
  return (
    <span
      data-testid={`customer-access-badge-${status}`}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-[11px] leading-tight'
      } ${
        isBlocked
          ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/60'
          : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60'
      }`}
    >
      {isBlocked ? (
        <Ban className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      ) : (
        <Clock className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      )}
      <span>{isBlocked ? 'Blocked' : 'Suspended'}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. VIEW DETAILS ONLY MODAL (Read-Only Profile + Access Controls)           */
/* -------------------------------------------------------------------------- */
export function UserDetailsOnlyModal({
  customer,
  onClose,
  onOpenAccessModal,
  onAccessUpdated,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
  onOpenAccessModal?: (customer: CustomerRecord, initialMode: 'block' | 'suspend') => void;
  onAccessUpdated?: (updated: CustomerRecord) => void;
}) {
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();
  const [restoring, setRestoring] = useState(false);

  const qrScansQuery = useQuery<CustomerQrScansResponse>({
    queryKey: ['crm-customer-qr-scans', customer?.id],
    queryFn: () => apiFetch(`/api/crm/customers/${customer!.id}/qr-scans`),
    enabled: Boolean(customer?.id),
  });

  const totalQrScans = qrScansQuery.data?.totalScans ?? 0;
  const lastScanAt = qrScansQuery.data?.scans?.[0]?.createdAt || null;
  const deviceStats = qrScansQuery.data?.deviceStats || [];

  useEffect(() => {
    setRestoring(false);
  }, [customer?.id]);

  const safeAvatar =
    customer && isSafeCustomerAvatarUrl(customer.avatarUrl) ? customer.avatarUrl : '';
  const accessStatus = getEffectiveAccessStatus(customer);
  const scopeIncludesDevice =
    customer?.blockScope === 'device' || customer?.blockScope === 'both';

  async function handleRestoreAccess() {
    if (!customer || restoring) return;
    setRestoring(true);
    try {
      const res = await apiFetch<{ customer: CustomerRecord }>(
        `/api/crm/customers/${customer.id}/access`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action: 'unblock' }),
        }
      );
      const merged: CustomerRecord = {
        ...customer,
        ...res.customer,
        orderCount: customer.orderCount,
        totalSpentInr: customer.totalSpentInr,
      };
      queryClient.setQueryData<{ customers: CustomerRecord[] } & Record<string, unknown>>(
        ['crm', activeTenantId],
        (prev) =>
          prev
            ? {
                ...prev,
                customers: prev.customers.map((c) =>
                  c.id === merged.id ? { ...c, ...res.customer, orderCount: c.orderCount, totalSpentInr: c.totalSpentInr } : c
                ),
              }
            : prev
      );
      queryClient.invalidateQueries({ queryKey: ['crm'] });
      onAccessUpdated?.(merged);
      addToast({
        type: 'success',
        title: `Access restored for ${customer.fullName}`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to restore access.',
      });
    } finally {
      setRestoring(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="User Details"
      subtitle={customer ? `User ID #${customer.id}` : undefined}
      maxWidth="max-w-lg"
    >
      {customer && (
        <div data-testid="user-details-only-modal" className="space-y-5">
          {/* Identity Header */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center gap-3.5 min-w-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={customer.fullName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                  {(customer.fullName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-display text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 truncate">
                    {customer.fullName}
                  </div>
                  <CustomerAccessBadge customer={customer} compact />
                </div>
                <div className="flex items-center gap-2 flex-wrap text-xs text-stone-500 dark:text-stone-400 mt-1">
                  {customer.isGoogleVerified ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Google Verified
                    </span>
                  ) : (
                    <span>Guest Profile</span>
                  )}
                  <span className="text-stone-300 dark:text-stone-600">·</span>
                  <CustomerRankBadge membershipTier={customer.membershipTier} showRegular />
                </div>
              </div>
            </div>

            <div
              data-testid="readonly-profile-notice"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/80 text-[10.5px] font-semibold text-stone-500 dark:text-stone-400 shrink-0"
            >
              <Lock className="w-3 h-3 shrink-0" />
              <span>View only</span>
            </div>
          </div>

          {/* 4-Column KPI Stat Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2.5 text-center">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-800/70 dark:text-amber-300/80">
                Wallet
              </div>
              <div className="mt-1 font-display text-base font-bold font-mono-num tabular-nums text-amber-800 dark:text-amber-400 truncate">
                {formatInr(customer.walletBalanceInr || 0)}
              </div>
            </div>
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-3 py-2.5 text-center">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Orders
              </div>
              <div className="mt-1 font-display text-base font-bold font-mono-num tabular-nums text-stone-900 dark:text-stone-100 truncate">
                {customer.orderCount}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-3 py-2.5 text-center">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-800/70 dark:text-emerald-300/80">
                Total Spend
              </div>
              <div className="mt-1 font-display text-base font-bold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400 truncate">
                {formatInr(customer.totalSpentInr)}
              </div>
            </div>
            <div className="rounded-xl border border-sky-200/70 dark:border-sky-900/50 bg-sky-50/50 dark:bg-sky-950/20 px-3 py-2.5 text-center">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-800/70 dark:text-sky-300/80">
                QR Scans
              </div>
              <div className="mt-1 font-display text-base font-bold font-mono-num tabular-nums text-sky-700 dark:text-sky-400 truncate">
                {qrScansQuery.isLoading ? '…' : totalQrScans}
              </div>
            </div>
          </div>

          {/* Clean Grouped Contact & Profile Card */}
          <dl
            data-testid="user-details-readonly-list"
            className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/35 divide-y divide-stone-200/60 dark:divide-stone-800/80 text-xs overflow-hidden"
          >
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                WhatsApp Number
              </dt>
              <dd className="font-mono-num tabular-nums font-semibold text-stone-900 dark:text-stone-100 text-right">
                {customer.phone || 'Not provided'}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                Email Address
              </dt>
              <dd className="font-medium text-stone-900 dark:text-stone-100 text-right truncate max-w-[260px]">
                {customer.email || 'Not provided'}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between gap-4">
              <dt className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                Joined On
              </dt>
              <dd className="font-mono-num tabular-nums font-medium text-stone-700 dark:text-stone-300 text-right">
                {formatDateTime(customer.createdAt)}
              </dd>
            </div>
            {customer.birthday && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                <dt className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                  Birthday
                </dt>
                <dd className="font-mono-num tabular-nums font-medium text-stone-800 dark:text-stone-200 text-right">
                  {customer.birthday}
                </dd>
              </div>
            )}
            <div className="px-4 py-2.5 flex items-start justify-between gap-4">
              <dt className="font-medium text-stone-500 dark:text-stone-400 shrink-0">
                Preferences
              </dt>
              <dd className="font-medium text-stone-700 dark:text-stone-300 text-right max-w-[260px] leading-relaxed">
                {customer.preferences || 'No dietary notes'}
              </dd>
            </div>
          </dl>

          {/* Devices & QR Scan Summary Card */}
          <div className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2 bg-stone-50/60 dark:bg-stone-900/40">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200">
                <Smartphone className="w-3.5 h-3.5 text-stone-500" />
                <span>Devices &amp; QR Activity</span>
              </span>
              <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                {lastScanAt ? `Last scan: ${formatDateTime(lastScanAt)}` : 'No scans yet'}
              </span>
            </div>

            <div className="p-3.5 space-y-2">
              {qrScansQuery.isLoading ? (
                <div className="text-xs text-stone-400 py-1">Loading device activity...</div>
              ) : deviceStats.length > 0 ? (
                deviceStats.map((dev, idx) => (
                  <div
                    key={`${dev.deviceId || dev.deviceName}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl bg-stone-50/80 dark:bg-stone-900/50 border border-stone-200/60 dark:border-stone-800 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {dev.deviceName || 'Unknown Device'}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                        {dev.deviceId && (
                          <span className="font-mono-num text-[10px]">
                            ID: {dev.deviceId.slice(0, 10)}…
                          </span>
                        )}
                        <span className="font-mono-num text-[10px]">
                          · Last {formatDateTime(dev.lastScannedAt)}
                        </span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-900/60 text-sky-700 dark:text-sky-300 font-mono-num text-[11px] font-semibold shrink-0 whitespace-nowrap">
                      <QrCode className="w-3 h-3" />
                      {dev.count} {dev.count === 1 ? 'scan' : 'scans'}
                    </span>
                  </div>
                ))
              ) : customer.lastDeviceName || customer.lastDeviceId ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-stone-50/80 dark:bg-stone-900/50 border border-stone-200/60 dark:border-stone-800 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {customer.lastDeviceName || 'Recorded Device'}
                    </div>
                    {customer.lastDeviceId && (
                      <div className="text-[10px] font-mono-num text-stone-400 mt-0.5">
                        ID: {customer.lastDeviceId.slice(0, 10)}…
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-stone-400 shrink-0">0 QR scans</span>
                </div>
              ) : (
                <p className="text-xs text-stone-400 py-1">
                  No device login or QR scan recorded yet for this user.
                </p>
              )}
            </div>
          </div>

          {/* Account Access Control Section */}
          {onOpenAccessModal && (
            <div
              data-testid="user-access-control-section"
              className="pt-3.5 border-t border-stone-200/80 dark:border-stone-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  Account Access
                </span>
                {accessStatus === 'active' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    Active
                  </span>
                )}
              </div>

              {accessStatus === 'active' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="open-suspend-user-btn"
                    onClick={() => onOpenAccessModal(customer, 'suspend')}
                    className="h-10 px-3.5 rounded-xl border border-amber-300/90 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 text-amber-900 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Temporary Suspend</span>
                  </button>
                  <button
                    type="button"
                    data-testid="open-block-user-btn"
                    onClick={() => onOpenAccessModal(customer, 'block')}
                    className="h-10 px-3.5 rounded-xl border border-red-200/90 dark:border-red-900/80 bg-red-50/80 dark:bg-red-950/30 hover:bg-red-100/80 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Ban className="w-4 h-4 shrink-0" />
                    <span>Block User</span>
                  </button>
                </div>
              ) : (
                <div
                  data-testid="user-restriction-status-card"
                  className={`rounded-xl border p-3.5 space-y-3 ${
                    accessStatus === 'blocked'
                      ? 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/25'
                      : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert
                      className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${
                        accessStatus === 'blocked'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    />
                    <div className="min-w-0 space-y-1 text-xs">
                      <div
                        className={`font-semibold ${
                          accessStatus === 'blocked'
                            ? 'text-red-900 dark:text-red-200'
                            : 'text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {accessStatus === 'blocked' ? 'Blocked' : 'Temporarily Suspended'} ·{' '}
                        {formatAccessScopeLabel(customer.blockScope)}
                      </div>
                      {accessStatus === 'suspended' && customer.suspendedUntil && (
                        <div className="text-amber-800 dark:text-amber-300 font-mono-num tabular-nums">
                          Until {formatDateTime(customer.suspendedUntil)}
                        </div>
                      )}
                      {customer.restrictionReason && (
                        <div className="text-stone-700 dark:text-stone-300 leading-snug">
                          Reason: {customer.restrictionReason}
                        </div>
                      )}
                      {scopeIncludesDevice && (
                        <div className="text-[11px] text-stone-600 dark:text-stone-400 inline-flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {customer.lastDeviceName
                              ? `Device: ${customer.lastDeviceName}`
                              : customer.lastDeviceId
                              ? 'Device ID locked'
                              : 'No device recorded yet — will lock on next visit or order.'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="modify-access-btn"
                      onClick={() =>
                        onOpenAccessModal(
                          customer,
                          accessStatus === 'suspended' ? 'suspend' : 'block'
                        )
                      }
                      className="h-9 px-3 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors cursor-pointer"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      data-testid="restore-access-btn"
                      disabled={restoring}
                      onClick={handleRestoreAccess}
                      className="h-9 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{restoring ? 'Restoring...' : 'Restore Access'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-stone-400 dark:text-stone-500 pt-1">
            Personal details are locked for shop owners. Rank, wallet balance, and access restrictions can be managed here.
          </p>
        </div>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 1a. CUSTOMER ACCESS CONTROL MODAL (Block / Temporary Suspend)              */
/* -------------------------------------------------------------------------- */
const SUSPEND_DURATION_PRESETS: Array<{ id: string; label: string; hours: number }> = [
  { id: '1h', label: '1 Hour', hours: 1 },
  { id: '6h', label: '6 Hours', hours: 6 },
  { id: '24h', label: '24 Hours', hours: 24 },
  { id: '3d', label: '3 Days', hours: 72 },
  { id: '7d', label: '7 Days', hours: 168 },
  { id: '30d', label: '30 Days', hours: 720 },
];

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function CustomerAccessControlModal({
  customer,
  initialMode = 'block',
  onClose,
  onUpdated,
}: {
  customer: CustomerRecord | null;
  initialMode?: 'block' | 'suspend';
  onClose: () => void;
  onUpdated?: (updated: CustomerRecord) => void;
}) {
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();

  const [mode, setMode] = useState<'block' | 'suspend'>(initialMode);
  const [targetAccount, setTargetAccount] = useState(true);
  const [targetDevice, setTargetDevice] = useState(false);
  const [durationPreset, setDurationPreset] = useState<string>('24h');
  const [customUntil, setCustomUntil] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 24 * 3600_000))
  );
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!customer) return;
    setMode(initialMode);
    if (customer.blockScope === 'both') {
      setTargetAccount(true);
      setTargetDevice(true);
    } else if (customer.blockScope === 'device') {
      setTargetAccount(false);
      setTargetDevice(true);
    } else {
      setTargetAccount(true);
      setTargetDevice(false);
    }
    setDurationPreset('24h');
    setCustomUntil(
      customer.suspendedUntil && new Date(customer.suspendedUntil).getTime() > Date.now()
        ? toLocalDateTimeInputValue(new Date(customer.suspendedUntil))
        : toLocalDateTimeInputValue(new Date(Date.now() + 24 * 3600_000))
    );
    setReason(customer.restrictionReason || '');
    setError('');
    setSaving(false);
  }, [customer, initialMode]);

  const resolvedScope: 'account' | 'device' | 'both' | null =
    targetAccount && targetDevice
      ? 'both'
      : targetAccount
      ? 'account'
      : targetDevice
      ? 'device'
      : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customer || saving) return;
    if (!resolvedScope) {
      setError('Select at least one target: This Account or This Device.');
      return;
    }

    const payload: Record<string, unknown> = {
      action: mode,
      scope: resolvedScope,
      reason: reason.trim(),
    };

    if (mode === 'suspend') {
      if (durationPreset === 'custom') {
        const parsed = new Date(customUntil);
        if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now() + 60_000) {
          setError('Choose a valid future date and time.');
          return;
        }
        payload.suspendedUntil = parsed.toISOString();
      } else {
        const preset = SUSPEND_DURATION_PRESETS.find((p) => p.id === durationPreset);
        payload.durationHours = preset ? preset.hours : 24;
      }
    }

    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ customer: CustomerRecord }>(
        `/api/crm/customers/${customer.id}/access`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      const merged: CustomerRecord = {
        ...customer,
        ...res.customer,
        orderCount: customer.orderCount,
        totalSpentInr: customer.totalSpentInr,
      };
      queryClient.setQueryData<{ customers: CustomerRecord[] } & Record<string, unknown>>(
        ['crm', activeTenantId],
        (prev) =>
          prev
            ? {
                ...prev,
                customers: prev.customers.map((c) =>
                  c.id === merged.id
                    ? { ...c, ...res.customer, orderCount: c.orderCount, totalSpentInr: c.totalSpentInr }
                    : c
                ),
              }
            : prev
      );
      queryClient.invalidateQueries({ queryKey: ['crm'] });
      onUpdated?.(merged);
      addToast({
        type: 'success',
        title:
          mode === 'block'
            ? `${customer.fullName} blocked (${formatAccessScopeLabel(resolvedScope)})`
            : `${customer.fullName} suspended (${formatAccessScopeLabel(resolvedScope)})`,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update access restriction.';
      setError(msg);
      addToast({ type: 'error', title: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title={mode === 'block' ? 'Block User' : 'Temporary Suspend'}
      subtitle={customer ? `${customer.fullName} · User ID #${customer.id}` : undefined}
      maxWidth="max-w-md"
    >
      {customer && (
        <form
          onSubmit={handleSubmit}
          data-testid="customer-access-control-modal"
          className="space-y-5"
        >
          {/* Mode Switcher: Block vs Temporary Suspend */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800">
            <button
              type="button"
              data-testid="access-mode-block"
              onClick={() => {
                setMode('block');
                setError('');
              }}
              className={`h-9.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'block'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Ban className="w-3.5 h-3.5 shrink-0" />
              <span>Block User</span>
            </button>
            <button
              type="button"
              data-testid="access-mode-suspend"
              onClick={() => {
                setMode('suspend');
                setError('');
              }}
              className={`h-9.5 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'suspend'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Temporary Suspend</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* Scope Checkboxes: This Account / This Device */}
          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Apply restriction to
            </span>

            <button
              type="button"
              role="checkbox"
              aria-checked={targetAccount}
              data-testid="access-scope-account"
              onClick={() => {
                setTargetAccount((v) => !v);
                setError('');
              }}
              className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                targetAccount
                  ? mode === 'block'
                    ? 'border-red-400/80 dark:border-red-700 bg-red-50/60 dark:bg-red-950/25 ring-2 ring-red-500/10'
                    : 'border-amber-400/80 dark:border-amber-700 bg-amber-50/55 dark:bg-amber-950/25 ring-2 ring-amber-500/10'
                  : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] hover:border-stone-300 dark:hover:border-stone-700'
              }`}
            >
              <span
                className={`mt-0.5 w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  targetAccount
                    ? mode === 'block'
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'bg-amber-600 border-amber-600 text-white'
                    : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                }`}
              >
                {targetAccount && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                  This Account
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed mt-1">
                  Stops login and ordering from this customer account.
                </p>
              </div>
            </button>

            <button
              type="button"
              role="checkbox"
              aria-checked={targetDevice}
              data-testid="access-scope-device"
              onClick={() => {
                setTargetDevice((v) => !v);
                setError('');
              }}
              className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                targetDevice
                  ? mode === 'block'
                    ? 'border-red-400/80 dark:border-red-700 bg-red-50/60 dark:bg-red-950/25 ring-2 ring-red-500/10'
                    : 'border-amber-400/80 dark:border-amber-700 bg-amber-50/55 dark:bg-amber-950/25 ring-2 ring-amber-500/10'
                  : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] hover:border-stone-300 dark:hover:border-stone-700'
              }`}
            >
              <span
                className={`mt-0.5 w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                  targetDevice
                    ? mode === 'block'
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'bg-amber-600 border-amber-600 text-white'
                    : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                }`}
              >
                {targetDevice && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-tight flex items-center gap-1.5">
                  <span>This Device</span>
                  <Smartphone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed mt-1">
                  Restricts orders and access from this specific customer device only.
                </p>
                <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 text-[11px] font-medium text-stone-600 dark:text-stone-300 leading-snug">
                  {customer.lastDeviceName
                    ? `Recorded device: ${customer.lastDeviceName}`
                    : customer.lastDeviceId
                    ? 'Device ID recorded for this customer.'
                    : 'No device ID recorded yet — it will lock automatically on their next visit or order.'}
                </div>
              </div>
            </button>
          </div>

          {/* Suspension Duration Picker */}
          {mode === 'suspend' && (
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Suspend duration
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SUSPEND_DURATION_PRESETS.map((preset) => {
                  const selected = durationPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`suspend-preset-${preset.id}`}
                      onClick={() => {
                        setDurationPreset(preset.id);
                        setError('');
                      }}
                      className={`h-9 px-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:bg-amber-50/40 dark:hover:bg-amber-950/20'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="suspend-preset-custom"
                  onClick={() => {
                    setDurationPreset('custom');
                    setError('');
                  }}
                  className={`col-span-2 h-9 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    durationPreset === 'custom'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-400 hover:bg-amber-50/40 dark:hover:bg-amber-950/20'
                  }`}
                >
                  Custom date &amp; time
                </button>
              </div>
              {durationPreset === 'custom' && (
                <input
                  type="datetime-local"
                  data-testid="suspend-custom-until"
                  value={customUntil}
                  min={toLocalDateTimeInputValue(new Date(Date.now() + 5 * 60_000))}
                  onChange={(e) => setCustomUntil(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono-num rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                />
              )}
            </div>
          )}

          {/* Optional Reason */}
          <div className="space-y-1.5">
            <label
              htmlFor="access-restriction-reason"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Reason <span className="font-normal text-stone-400">(optional)</span>
            </label>
            <textarea
              id="access-restriction-reason"
              data-testid="access-restriction-reason"
              rows={2}
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Repeated fake orders or policy violation"
              className="w-full p-3 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900/70 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 resize-none focus:bg-white dark:focus:bg-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600 transition-colors"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !resolvedScope}
              data-testid="submit-access-control-btn"
              className={`h-10 px-5 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50 cursor-pointer ${
                mode === 'block'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {mode === 'block' ? (
                <Ban className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {saving
                  ? 'Saving...'
                  : mode === 'block'
                  ? 'Confirm Block'
                  : 'Confirm Suspend'}
              </span>
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 1b. CUSTOMER RANKING MODAL (Assign VIP / Premium / Good / Regular)         */
/* -------------------------------------------------------------------------- */
export function CustomerRankingModal({
  customer,
  onClose,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { activeTenantId, addToast } = useAppStore();

  const [selectedRank, setSelectedRank] = useState<CustomerRankId>('regular');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (customer) {
      setSelectedRank(normalizeCustomerRank(customer.membershipTier));
      setError('');
      setSaving(false);
    }
  }, [customer]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!customer || saving) return;
    setSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ customer: CustomerRecord }>(
        `/api/crm/customers/${customer.id}/rank`,
        {
          method: 'PATCH',
          body: JSON.stringify({ rank: selectedRank }),
        }
      );
      const updated = res.customer;
      queryClient.setQueryData<{ customers: CustomerRecord[] } & Record<string, unknown>>(
        ['crm', activeTenantId],
        (prev) =>
          prev
            ? {
                ...prev,
                customers: prev.customers.map((c) =>
                  c.id === updated.id ? { ...c, membershipTier: updated.membershipTier } : c
                ),
              }
            : prev
      );
      queryClient.invalidateQueries({ queryKey: ['crm'] });
      const meta = getCustomerRankMeta(updated.membershipTier);
      addToast({
        type: 'success',
        title: `${customer.fullName} ranked as ${meta.label}`,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update customer rank.';
      setError(msg);
      addToast({ type: 'error', title: msg });
    } finally {
      setSaving(false);
    }
  }

  const safeAvatar =
    customer && isSafeCustomerAvatarUrl(customer.avatarUrl) ? customer.avatarUrl : '';
  const currentRankId = customer ? normalizeCustomerRank(customer.membershipTier) : 'regular';

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="Set Customer Ranking"
      subtitle={customer ? `Assign priority tier for ${customer.fullName}` : undefined}
      maxWidth="max-w-md"
    >
      {customer && (
        <form onSubmit={handleSave} className="space-y-4" data-testid="customer-ranking-modal">
          {/* Customer Quick Context */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center gap-2.5 min-w-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={customer.fullName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {(customer.fullName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {customer.fullName}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num tabular-nums truncate">
                  {customer.orderCount} orders · {formatInr(customer.totalSpentInr)} spent
                </div>
              </div>
            </div>
            <CustomerRankBadge membershipTier={customer.membershipTier} compact showRegular />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* 4-Level Ranking Hierarchy Selector */}
          <div role="radiogroup" aria-label="Customer ranking" className="space-y-2">
            {CUSTOMER_RANK_OPTIONS.map((opt) => {
              const selected = selectedRank === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`rank-option-${opt.id}`}
                  onClick={() => setSelectedRank(opt.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? opt.activeCardClass
                      : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50/70 dark:hover:bg-stone-900/50'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${opt.iconClass}`}
                  >
                    <RankIcon rankId={opt.id} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {opt.label}
                      </span>
                      {opt.id === 'vip' && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          Top Rank
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug mt-0.5">
                      {opt.description}
                    </p>
                  </div>
                  <span
                    className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selected
                        ? 'border-stone-900 dark:border-stone-100'
                        : 'border-stone-300 dark:border-stone-600'
                    }`}
                  >
                    {selected && (
                      <span className="w-2 h-2 rounded-full bg-stone-900 dark:bg-stone-100" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || selectedRank === currentRankId}
              data-testid="save-customer-rank-btn"
              className="h-10 px-5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Ranking'}
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. UPDATE BALANCE ONLY MODAL (Strictly Wallet Adjustment — Nothing Else)   */
/* -------------------------------------------------------------------------- */
const QUICK_WALLET_AMOUNTS = [100, 250, 500, 1000];

export function UpdateWalletBalanceModal({
  customer,
  onClose,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [walletType, setWalletType] = useState<'credit' | 'cashback' | 'refund' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (customer) {
      setWalletType('credit');
      setAmount('');
      setNote('');
    }
  }, [customer]);

  const currentBalance = Number(customer?.walletBalanceInr || 0);
  const preview = previewWalletBalanceAfter({
    currentBalanceInr: currentBalance,
    type: walletType,
    rawAmount: amount,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customer || !preview.valid) return;

    setSubmitting(true);
    try {
      const result = await apiFetch<{ customer: CustomerRecord }>(
        `/api/crm/customers/${customer.id}/wallet`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: walletType,
            amountInr: Number(amount),
            description:
              note.trim() ||
              (walletType === 'debit'
                ? 'Wallet deduction at counter'
                : walletType === 'refund'
                  ? 'Order refund to wallet'
                  : walletType === 'cashback'
                    ? 'Cashback reward'
                    : 'Wallet top-up'),
          }),
        }
      );

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['crm'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);

      addToast({
        type: 'success',
        title: `${result.customer.fullName}'s balance updated to ${formatInr(
          result.customer.walletBalanceInr || 0
        )}`,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not update wallet balance',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="Update Wallet Balance"
      subtitle={customer ? `${customer.fullName}${customer.phone ? ` · ${customer.phone}` : ''}` : undefined}
      maxWidth="max-w-md"
    >
      {customer && (
        <form
          onSubmit={handleSubmit}
          data-testid="update-balance-only-modal"
          className="space-y-5"
        >
          {/* Current Balance Display (New Balance removed as requested) */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-4 py-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400">
              <Wallet className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Current Balance</span>
            </div>
            <div
              data-testid="wallet-modal-current-balance"
              className="font-mono-num tabular-nums text-xl font-bold text-stone-900 dark:text-stone-100"
            >
              {formatInr(currentBalance)}
            </div>
          </div>

          {/* Transaction Type Segmented Control */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Action
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'credit', label: 'Add Money (+₹)' },
                  { id: 'debit', label: 'Deduct (−₹)' },
                  { id: 'cashback', label: 'Cashback (+₹)' },
                  { id: 'refund', label: 'Refund (+₹)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`wallet-type-btn-${opt.id}`}
                  onClick={() => setWalletType(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    walletType === opt.id
                      ? opt.id === 'debit'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-stone-900 dark:bg-amber-700 text-white border-stone-900 dark:border-amber-700'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Amount Input + Quick Preset Buttons */}
          <div className="space-y-2">
            <label
              htmlFor="wallet-only-amount"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Amount (₹)
            </label>
            <div className="relative">
              <IndianRupee className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="wallet-only-amount"
                data-testid="wallet-only-amount-input"
                type="number"
                step="0.01"
                min="1"
                max="100000"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 pl-9 pr-3.5 text-base font-mono-num tabular-nums font-semibold rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_WALLET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-amber-700 hover:text-amber-800 dark:hover:text-amber-400 text-xs font-mono-num tabular-nums font-semibold text-stone-700 dark:text-stone-300 transition-colors"
                >
                  ₹{preset}
                </button>
              ))}
            </div>
            {preview.error && (
              <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
                {preview.error}
              </p>
            )}
          </div>

          {/* Required Reason Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="wallet-only-note"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Reason / Note
            </label>
            <input
              id="wallet-only-note"
              data-testid="wallet-only-note-input"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Enter note for this balance update"
              className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !preview.valid || note.trim().length < 2}
            data-testid="wallet-only-submit-btn"
            className={`w-full h-11 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              walletType === 'debit'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'Updating Balance...'
                : walletType === 'debit'
                  ? `Deduct ${preview.valid ? formatInr(Number(amount)) : ''}`.trim()
                  : `Update Balance ${preview.valid ? `(+${formatInr(Number(amount))})` : ''}`.trim()}
            </span>
          </button>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. DIRECT COMPLAINT CONTROL MODAL                                          */
/* -------------------------------------------------------------------------- */
export function ComplaintControlModal({
  complaint,
  onClose,
}: {
  complaint: (OwnerComplaintItem & { orderNumber?: string }) | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [status, setStatus] = useState<ComplaintStatusValue>('open');
  const [resolutionNote, setResolutionNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (complaint) {
      const normalizedStatus: ComplaintStatusValue =
        complaint.status === 'resolved'
          ? 'resolved'
          : complaint.status === 'in_progress'
            ? 'in_progress'
            : 'open';
      setStatus(normalizedStatus);
      setResolutionNote(complaint.resolutionNote || '');
    }
  }, [complaint]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!complaint) return;

    setSaving(true);
    try {
      await apiFetch(`/api/crm/complaints/${complaint.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: resolutionNote.trim(),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['crm'] });
      addToast({
        type: 'success',
        title: `Complaint #${complaint.id} marked as ${status.replace('_', ' ')}`,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to update complaint',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(complaint)}
      onClose={onClose}
      title={complaint ? complaint.subject : 'Manage Complaint'}
      subtitle={
        complaint
          ? `Complaint #${complaint.id} · ${complaint.category}${
              complaint.orderNumber ? ` · ${complaint.orderNumber}` : ''
            }`
          : undefined
      }
      maxWidth="max-w-lg"
    >
      {complaint && (
        <form
          onSubmit={handleSave}
          data-testid="complaint-control-modal"
          className="space-y-5"
        >
          {/* Customer & Message Summary */}
          <div className="space-y-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {complaint.customerName}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {[complaint.customerPhone, complaint.customerEmail].filter(Boolean).join(' · ') ||
                    'No contact details'}
                </div>
              </div>
              <div className="text-[11px] font-mono-num text-stone-400 shrink-0">
                {formatDateTime(complaint.createdAt)}
              </div>
            </div>

            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 p-3.5 text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
              {complaint.description}
            </div>
          </div>

          {/* Direct Status Control */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Complaint Status
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'open', label: 'Open' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'resolved', label: 'Resolved' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`complaint-status-btn-${opt.id}`}
                  onClick={() => setStatus(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    status === opt.id
                      ? opt.id === 'resolved'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : opt.id === 'in_progress'
                          ? 'bg-amber-700 text-white border-amber-700'
                          : 'bg-red-600 text-white border-red-600'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Owner Response / Resolution Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="complaint-resolution-note"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Resolution Note / Reply to Customer
            </label>
            <textarea
              id="complaint-resolution-note"
              data-testid="complaint-resolution-note"
              rows={3}
              maxLength={500}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Write action taken or reply visible to the customer..."
              className="w-full p-3 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            data-testid="complaint-save-btn"
            className="w-full h-11 rounded-xl bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <MessageSquareWarning className="w-4 h-4 shrink-0" />
            <span>{saving ? 'Saving Update...' : 'Save Complaint Update'}</span>
          </button>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. PER-USER ACTIVITY MODAL (Everything This Specific User Has Done)        */
/* -------------------------------------------------------------------------- */
type UserActivityTab = 'orders' | 'qr_scans' | 'complaints' | 'wallet' | 'feedback';

interface CustomerQrScanItem {
  id: number;
  qrToken: string;
  qrMode: string;
  tableId: number | null;
  tableLabel: string;
  zoneName: string;
  deviceId: string;
  deviceName: string;
  ipAddress: string;
  createdAt: string;
}

interface CustomerQrScansResponse {
  totalScans: number;
  uniqueTablesCount: number;
  uniqueDevicesCount: number;
  tableStats: Array<{
    tableLabel: string;
    zoneName: string;
    qrMode: string;
    count: number;
    lastScannedAt: string;
  }>;
  deviceStats: Array<{
    deviceId: string;
    deviceName: string;
    count: number;
    lastScannedAt: string;
  }>;
  scans: CustomerQrScanItem[];
}

function formatDateHeading(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function formatTimeOnly(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatTableLabelSafe(tableLabel: string, zoneName: string): string {
  const formattedTable = tableLabel
    ? /^table\b/i.test(tableLabel.trim())
      ? tableLabel.trim()
      : `Table ${tableLabel.trim()}`
    : '';
  return [formattedTable, zoneName].filter(Boolean).join(' · ');
}

export function UserActivityModal({
  customer,
  orders,
  complaints,
  walletTransactions,
  feedback,
  onManageComplaint,
  onClose,
}: {
  customer: CustomerRecord | null;
  orders: CrmOrderSummary[];
  complaints: Array<OwnerComplaintItem & { orderNumber?: string }>;
  walletTransactions: CrmWalletTxSummary[];
  feedback: CrmFeedbackSummary[];
  onManageComplaint: (cmp: OwnerComplaintItem & { orderNumber?: string }) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<UserActivityTab>('orders');

  const qrScansQuery = useQuery<CustomerQrScansResponse>({
    queryKey: ['crm-customer-qr-scans', customer?.id],
    queryFn: () => apiFetch(`/api/crm/customers/${customer!.id}/qr-scans`),
    enabled: Boolean(customer?.id),
  });

  const userQrScans = qrScansQuery.data?.scans || [];
  const totalQrScans = qrScansQuery.data?.totalScans ?? 0;

  const groupedScansByDate = React.useMemo(() => {
    const groups = new Map<string, { heading: string; items: CustomerQrScanItem[] }>();
    for (const scan of userQrScans) {
      const dateKey = String(scan.createdAt || '').slice(0, 10) || 'unknown';
      const existing = groups.get(dateKey) || {
        heading: formatDateHeading(scan.createdAt),
        items: [],
      };
      existing.items.push(scan);
      groups.set(dateKey, existing);
    }
    return Array.from(groups.entries());
  }, [userQrScans]);

  const userOrders = customer
    ? orders.filter((o) => matchesSelectedCustomer(o, customer))
    : [];
  const userComplaints = customer
    ? complaints.filter((c) => matchesSelectedCustomer(c, customer))
    : [];
  const userWalletTx = customer
    ? walletTransactions.filter((t) => matchesSelectedCustomer(t, customer))
    : [];
  const userFeedback = customer
    ? feedback.filter((f) => matchesSelectedCustomer(f, customer))
    : [];

  useEffect(() => {
    if (!customer) return;
    if (userOrders.length > 0) setSection('orders');
    else if (userComplaints.length > 0) setSection('complaints');
    else if (userWalletTx.length > 0) setSection('wallet');
    else if (userFeedback.length > 0) setSection('feedback');
    else setSection('orders');
  }, [customer?.id]);

  const safeAvatar =
    customer && isSafeCustomerAvatarUrl(customer.avatarUrl) ? customer.avatarUrl : '';

  const sectionTabs: Array<{
    id: UserActivityTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'orders',
      label: 'Orders',
      count: userOrders.length,
      icon: <ReceiptText className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'qr_scans',
      label: 'QR Scans',
      count: totalQrScans,
      icon: <QrCode className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'complaints',
      label: 'Complaints',
      count: userComplaints.length,
      icon: <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'wallet',
      label: 'Wallet',
      count: userWalletTx.length,
      icon: <Wallet className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'feedback',
      label: 'Feedback',
      count: userFeedback.length,
      icon: <Star className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="User Activity"
      subtitle={customer ? `Complete history for ${customer.fullName}` : undefined}
      maxWidth="max-w-2xl"
    >
      {customer && (
        <div data-testid="user-activity-modal" className="space-y-4">
          {/* User Identity Strip */}
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center gap-3 min-w-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={customer.fullName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {(customer.fullName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 truncate">
                  {customer.fullName}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                  {[customer.phone, customer.email].filter(Boolean).join(' · ') || 'Guest profile'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] text-stone-500">Wallet</div>
              <div className="font-mono-num tabular-nums text-sm font-bold text-amber-800 dark:text-amber-400">
                {formatInr(customer.walletBalanceInr || 0)}
              </div>
            </div>
          </div>

          {/* 2x2 Mobile / 5-col Desktop Activity Section Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {sectionTabs.map((t) => {
              const active = section === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`user-activity-tab-${t.id}`}
                  onClick={() => setSection(t.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-stone-900 dark:bg-amber-700 text-white border-stone-900 dark:border-amber-700'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {t.icon}
                    <span className="truncate">{t.label}</span>
                  </span>
                  <span
                    className={`font-mono-num tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Activity List Body */}
          <div className="max-h-[50vh] overflow-y-auto space-y-2.5 pr-0.5">
            {section === 'orders' &&
              (userOrders.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not placed any orders yet.
                </p>
              ) : (
                userOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                            {order.orderNumber}
                          </span>
                          <span className="capitalize font-semibold text-amber-700 dark:text-amber-400">
                            {order.status.replace(/_/g, ' ')}
                          </span>
                          {formatTableLabelSafe(order.tableLabel, order.zoneName) && (
                            <span className="text-stone-500">
                              · {formatTableLabelSafe(order.tableLabel, order.zoneName)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-600 dark:text-stone-300 mt-1">
                          {order.items.length > 0
                            ? order.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')
                            : 'No items listed'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num tabular-nums text-sm font-bold text-stone-900 dark:text-stone-100">
                          {formatInr(order.totalInr)}
                        </div>
                        <div className="text-[11px] text-stone-400">
                          {formatPaymentStatusLabel(order.paymentStatus)}
                        </div>
                      </div>
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {formatDateTime(order.createdAt)}
                    </div>
                  </div>
                ))
              ))}

            {section === 'qr_scans' &&
              (qrScansQuery.isLoading ? (
                <div className="py-10 text-center text-xs text-stone-500">
                  Loading QR scan history...
                </div>
              ) : userQrScans.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <QrCode className="w-7 h-7 text-stone-300 dark:text-stone-600 mx-auto" />
                  <p className="text-sm font-medium text-stone-600 dark:text-stone-300">
                    No QR scans recorded yet
                  </p>
                  <p className="text-xs text-stone-400">
                    Every future QR scan from {customer.fullName}&apos;s device will appear here grouped by date.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Summary KPI Strip */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-3 py-2 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Total Scans
                      </div>
                      <div className="font-mono-num text-base font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                        {qrScansQuery.data?.totalScans || 0}
                      </div>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-3 py-2 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Tables Visited
                      </div>
                      <div className="font-mono-num text-base font-bold text-amber-800 dark:text-amber-400 mt-0.5">
                        {qrScansQuery.data?.uniqueTablesCount || 0}
                      </div>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-3 py-2 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        Devices
                      </div>
                      <div className="font-mono-num text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {qrScansQuery.data?.uniqueDevicesCount || 0}
                      </div>
                    </div>
                  </div>

                  {/* Table & Device Count Pills */}
                  {((qrScansQuery.data?.tableStats?.length || 0) > 0 ||
                    (qrScansQuery.data?.deviceStats?.length || 0) > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {(qrScansQuery.data?.tableStats || []).slice(0, 6).map((ts, idx) => (
                        <span
                          key={`tbl-${idx}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-[11px] font-semibold text-amber-900 dark:text-amber-300"
                        >
                          <QrCode className="w-3 h-3 shrink-0" />
                          <span>
                            {formatTableLabelSafe(ts.tableLabel, ts.zoneName) || 'Area QR'}
                          </span>
                          <span className="font-mono-num opacity-75">×{ts.count}</span>
                        </span>
                      ))}
                      {(qrScansQuery.data?.deviceStats || []).slice(0, 4).map((ds, idx) => (
                        <span
                          key={`dev-${idx}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-[11px] font-medium text-stone-700 dark:text-stone-200"
                        >
                          <Smartphone className="w-3 h-3 shrink-0 text-stone-500" />
                          <span className="truncate max-w-[160px]">{ds.deviceName}</span>
                          <span className="font-mono-num opacity-75">×{ds.count}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Date-Grouped Scan Timeline */}
                  <div className="space-y-4">
                    {groupedScansByDate.map(([dateKey, group]) => (
                      <div key={dateKey} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 pb-1 border-b border-stone-200/70 dark:border-stone-800">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                            {group.heading}
                          </span>
                          <span className="font-mono-num text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                            {group.items.length} {group.items.length === 1 ? 'scan' : 'scans'}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {group.items.map((scan) => (
                            <div
                              key={scan.id}
                              className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                                    {formatTableLabelSafe(scan.tableLabel, scan.zoneName) ||
                                      'Area QR'}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                      scan.qrMode === 'zone'
                                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                        : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                    }`}
                                  >
                                    {scan.qrMode === 'zone' ? 'Area QR' : 'Table QR'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap text-[11px] text-stone-500 dark:text-stone-400">
                                  <span className="inline-flex items-center gap-1">
                                    <Smartphone className="w-3 h-3 shrink-0" />
                                    {scan.deviceName || 'Unknown device'}
                                  </span>
                                  {scan.deviceId && (
                                    <span className="font-mono-num text-[10px] text-stone-400">
                                      ID: {scan.deviceId.slice(0, 10)}…
                                    </span>
                                  )}
                                  {scan.ipAddress && (
                                    <span className="font-mono-num text-[10px] text-stone-400">
                                      · {scan.ipAddress}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="font-mono-num text-[11px] font-semibold text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                                {formatTimeOnly(scan.createdAt)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

            {section === 'complaints' &&
              (userComplaints.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not submitted any complaints.
                </p>
              ) : (
                userComplaints.map((cmp) => (
                  <div
                    key={cmp.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span
                            className={`font-semibold ${
                              cmp.status === 'resolved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : cmp.status === 'in_progress'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {cmp.status === 'in_progress'
                              ? 'In Progress'
                              : cmp.status === 'resolved'
                                ? 'Resolved'
                                : 'Open'}
                          </span>
                          <span className="text-stone-400">·</span>
                          <span className="font-medium text-stone-700 dark:text-stone-300">
                            {cmp.category}
                          </span>
                          {cmp.orderNumber && (
                            <span className="font-mono-num text-stone-500">
                              · {cmp.orderNumber}
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 mt-1">
                          {cmp.subject}
                        </div>
                        <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 leading-relaxed">
                          {cmp.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onManageComplaint(cmp);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 dark:bg-amber-700 text-white text-xs font-semibold shrink-0"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>Manage</span>
                      </button>
                    </div>
                    {cmp.resolutionNote && (
                      <div className="text-xs text-emerald-800 dark:text-emerald-300 pt-2 border-t border-stone-100 dark:border-stone-800">
                        <span className="font-semibold">Reply: </span>
                        {cmp.resolutionNote}
                      </div>
                    )}
                    <div className="text-[11px] text-stone-400">
                      {formatDateTime(cmp.createdAt)}
                    </div>
                  </div>
                ))
              ))}

            {section === 'wallet' &&
              (userWalletTx.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  No wallet transactions recorded for {customer.fullName} yet.
                </p>
              ) : (
                userWalletTx.map((tx) => {
                  const isDebit = tx.type === 'debit';
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isDebit
                              ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400'
                              : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isDebit ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownLeft className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {tx.description || tx.type}
                          </div>
                          <div className="text-[11px] text-stone-500 truncate">
                            <span className="capitalize">{tx.type}</span>
                            {tx.performedByName ? ` · By ${tx.performedByName}` : ''} ·{' '}
                            {formatDateTime(tx.createdAt)}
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
                        <div className="text-[11px] font-mono-num text-stone-400">
                          Bal {formatInr(tx.balanceAfterInr)}
                        </div>
                      </div>
                    </div>
                  );
                })
              ))}

            {section === 'feedback' &&
              (userFeedback.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not submitted any feedback yet.
                </p>
              ) : (
                userFeedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-600">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        {fb.rating}.0 / 5
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {fb.orderNumber ? `${fb.orderNumber} · ` : ''}
                        {formatDateTime(fb.createdAt)}
                      </span>
                    </div>
                    {fb.comment && (
                      <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                        {fb.comment}
                      </p>
                    )}
                    <div className="text-xs text-stone-500">
                      Food {fb.foodRating}/5 · Service {fb.serviceRating}/5
                    </div>
                  </div>
                ))
              ))}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}

