import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Cake,
  Calendar,
  Check,
  Copy,
  Eye,
  Heart,
  Loader2,
  Mail,
  MessageSquareWarning,
  Phone,
  Search,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ModalDialog } from '../ui/Primitives';
import {
  capitalize,
  formatInr,
  formatShortDate,
  getInitials,
  type AdminTenantRow,
} from './adminTypes';

interface ShopCustomerSummary {
  totalCustomers: number;
  verifiedCount: number;
  marketingOptInCount: number;
  totalWalletInr: number;
  totalSpentInr: number;
  totalOrders: number;
}

interface ShopCustomerRow {
  id: number;
  tenantId: number;
  isGoogleVerified: boolean;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  walletBalanceInr: number;
  totalSpentInr: number;
  orderCount: number;
  favoritesCount: number;
  preferences: string;
  marketingConsent: boolean;
  birthday: string;
  createdAt: string;
}

interface CustomersListResponse {
  shop: { id: number; name: string };
  summary: ShopCustomerSummary;
  totalCount: number;
  hasMore: boolean;
  nextOffset: number | null;
  customers: ShopCustomerRow[];
}

interface CustomerDetailResponse {
  customer: {
    id: number;
    tenantId: number;
    isGoogleVerified: boolean;
    fullName: string;
    email: string;
    phone: string;
    avatarUrl: string;
    walletBalanceInr: number;
    totalSpentInr: number;
    orderCount: number;
    preferences: string;
    marketingConsent: boolean;
    birthday: string;
    favorites: Array<{ id: number; name: string; priceInr: number }>;
    createdAt: string;
  };
  orders: Array<{
    id: number;
    orderNumber: string;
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
  }>;
  walletTransactions: Array<{
    id: number;
    type: string;
    amountInr: number;
    balanceAfterInr: number;
    description: string;
    performedByName: string;
    createdAt: string;
  }>;
  complaints: Array<{
    id: number;
    category: string;
    subject: string;
    description: string;
    status: string;
    createdAt: string;
  }>;
}

type DetailTab = 'orders' | 'wallet' | 'complaints';

function formatDateTime12h(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase();
  return `${dateStr}, ${timeStr}`;
}

export function AdminShopCustomersModal({
  shop,
  onClose,
}: {
  shop: AdminTenantRow | null;
  onClose: () => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [summary, setSummary] = useState<ShopCustomerSummary>({
    totalCustomers: 0,
    verifiedCount: 0,
    marketingOptInCount: 0,
    totalWalletInr: 0,
    totalSpentInr: 0,
    totalOrders: 0,
  });
  const [rows, setRows] = useState<ShopCustomerRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Customer full details view (inside the same modal)
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailTab, setDetailTab] = useState<DetailTab>('orders');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchCustomers = useCallback(
    async (tenantId: number, search: string, offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg('');
      try {
        const params = new URLSearchParams();
        params.set('limit', '30');
        params.set('offset', String(offset));
        if (search.trim()) params.set('search', search.trim());
        const res = await apiFetch<CustomersListResponse>(
          `/api/super-admin/tenants/${tenantId}/customers?${params.toString()}`
        );
        setSummary(res.summary);
        setTotalCount(res.totalCount);
        setHasMore(res.hasMore);
        setNextOffset(res.nextOffset);
        setRows((prev) => {
          if (!append) return res.customers;
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...res.customers.filter((c) => !seen.has(c.id))];
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load customers.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  // Reset state whenever modal opens for a shop
  useEffect(() => {
    if (!shop) {
      setRows([]);
      setSelectedId(null);
      setDetail(null);
      setSearchInput('');
      setAppliedSearch('');
      setErrorMsg('');
      setDetailError('');
      return;
    }
    setSelectedId(null);
    setDetail(null);
    setDetailTab('orders');
    setSearchInput('');
    setAppliedSearch('');
    void fetchCustomers(shop.id, '', 0, false);
  }, [shop, fetchCustomers]);

  // Fetch individual customer full history when clicked
  const openCustomerDetail = useCallback(
    async (customerId: number) => {
      if (!shop) return;
      setSelectedId(customerId);
      setDetail(null);
      setDetailError('');
      setDetailTab('orders');
      setDetailLoading(true);
      try {
        const res = await apiFetch<CustomerDetailResponse>(
          `/api/super-admin/tenants/${shop.id}/customers/${customerId}/details`
        );
        setDetail(res);
      } catch (err) {
        setDetailError(err instanceof Error ? err.message : 'Failed to load customer details.');
      } finally {
        setDetailLoading(false);
      }
    },
    [shop]
  );

  function handleSearchSubmit() {
    if (!shop) return;
    const trimmed = searchInput.trim();
    setAppliedSearch(trimmed);
    void fetchCustomers(shop.id, trimmed, 0, false);
  }

  function copyValue(key: string, val: string) {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  }

  const isViewingDetail = selectedId !== null;

  return (
    <ModalDialog
      open={Boolean(shop)}
      onClose={onClose}
      title={
        shop
          ? isViewingDetail && detail?.customer
            ? detail.customer.fullName
            : `${shop.name} — Customers`
          : 'Customers'
      }
      subtitle={
        shop
          ? isViewingDetail
            ? `Customer #${selectedId} · ${shop.name}`
            : `${summary.totalCustomers.toLocaleString('en-IN')} customer${summary.totalCustomers === 1 ? '' : 's'} registered`
          : undefined
      }
      maxWidth="max-w-2xl"
    >
      {shop && !isViewingDetail && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center">
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {summary.totalCustomers.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-500">Customers</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center">
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {summary.verifiedCount.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-500">Verified</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center">
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatInr(summary.totalSpentInr)}
              </div>
              <div className="text-[10px] text-slate-500">Total Spent</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center">
              <div className="text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                {formatInr(summary.totalWalletInr)}
              </div>
              <div className="text-[10px] text-slate-500">Wallet Total</div>
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchSubmit();
                  }
                }}
                placeholder="Search customer name, email, or mobile..."
                className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear customer search"
                  onClick={() => {
                    setSearchInput('');
                    if (appliedSearch) {
                      setAppliedSearch('');
                      void fetchCustomers(shop.id, '', 0, false);
                    }
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleSearchSubmit}
              className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold shrink-0 transition-colors"
            >
              Search
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => void fetchCustomers(shop.id, appliedSearch, 0, false)}
                className="font-semibold underline shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading customers...</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-1.5">
              <Users className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {appliedSearch ? 'No matching customers found' : 'No customers yet'}
              </p>
              <p className="text-[11px] text-slate-500">
                {appliedSearch
                  ? 'Try searching by a different name, email, or phone number.'
                  : 'Customers will appear here when diners sign in or get added in this shop.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-[11px] text-slate-500 font-mono-num">
                Showing {rows.length.toLocaleString('en-IN')} of{' '}
                {totalCount.toLocaleString('en-IN')} customer{totalCount === 1 ? '' : 's'}
              </div>

              <div className="space-y-2">
                {rows.map((cust) => (
                  <div
                    key={cust.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {cust.avatarUrl ? (
                          <img
                            src={cust.avatarUrl}
                            alt={cust.fullName}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold shrink-0">
                            {getInitials(cust.fullName, cust.email)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {cust.fullName}
                            </span>
                            {cust.isGoogleVerified && (
                              <BadgeCheck
                                className="w-3.5 h-3.5 text-sky-500 shrink-0"
                                aria-label="Verified account"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[cust.email, cust.phone].filter(Boolean).join(' · ') ||
                              'No contact info'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void openCustomerDetail(cust.id)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:hover:bg-slate-100 dark:hover:text-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Data</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-center text-[11px]">
                      <div>
                        <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                          {cust.orderCount}
                        </div>
                        <div className="text-[10px] text-slate-400">Orders</div>
                      </div>
                      <div>
                        <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                          {formatInr(cust.totalSpentInr)}
                        </div>
                        <div className="text-[10px] text-slate-400">Spent</div>
                      </div>
                      <div>
                        <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                          {formatInr(cust.walletBalanceInr)}
                        </div>
                        <div className="text-[10px] text-slate-400">Wallet</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
                      <span>Joined {formatShortDate(cust.createdAt)}</span>
                      <span>
                        Marketing: {cust.marketingConsent ? 'Opted In' : 'Opted Out'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {hasMore && nextOffset !== null && (
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void fetchCustomers(shop.id, appliedSearch, nextOffset, true)}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60"
                  >
                    {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Load More Customers</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Full Individual Customer Data View */}
      {shop && isViewingDetail && (
        <div className="space-y-4 text-xs">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
              setDetailError('');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Customers</span>
          </button>

          {detailLoading ? (
            <div className="py-14 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading full customer data...</span>
            </div>
          ) : detailError ? (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{detailError}</span>
              <button
                type="button"
                onClick={() => selectedId !== null && void openCustomerDetail(selectedId)}
                className="font-semibold underline shrink-0"
              >
                Retry
              </button>
            </div>
          ) : detail ? (
            <div className="space-y-4">
              {/* Header Profile */}
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
                {detail.customer.avatarUrl ? (
                  <img
                    src={detail.customer.avatarUrl}
                    alt={detail.customer.fullName}
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm font-bold shrink-0">
                    {getInitials(detail.customer.fullName, detail.customer.email)}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {detail.customer.fullName}
                    </span>
                    {detail.customer.isGoogleVerified && (
                      <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {detail.customer.isGoogleVerified ? 'Verified Account' : 'Standard Customer'} ·
                    Joined {formatDateTime12h(detail.customer.createdAt)}
                  </div>
                </div>
              </div>

              {/* 3 Key Stats */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatInr(detail.customer.totalSpentInr)}
                  </div>
                  <div className="text-[10px] text-slate-500">Total Spent</div>
                </div>
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {detail.customer.orderCount}
                  </div>
                  <div className="text-[10px] text-slate-500">Orders</div>
                </div>
                <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatInr(detail.customer.walletBalanceInr)}
                  </div>
                  <div className="text-[10px] text-slate-500">Wallet</div>
                </div>
              </div>

              {/* All Profile Fields */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {detail.customer.email || '—'}
                    </span>
                    {detail.customer.email && (
                      <button
                        type="button"
                        aria-label="Copy email"
                        onClick={() => copyValue('email', detail.customer.email)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      >
                        {copiedKey === 'email' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 shrink-0">
                    <Phone className="w-3.5 h-3.5" />
                    <span>Phone</span>
                  </span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                      {detail.customer.phone || '—'}
                    </span>
                    {detail.customer.phone && (
                      <button
                        type="button"
                        aria-label="Copy phone"
                        onClick={() => copyValue('phone', detail.customer.phone)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      >
                        {copiedKey === 'phone' ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Cake className="w-3.5 h-3.5" />
                    <span>Birthday</span>
                  </span>
                  <span className="font-mono-num text-slate-900 dark:text-slate-100">
                    {detail.customer.birthday || '—'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Marketing Consent</span>
                  </span>
                  <span
                    className={`font-semibold ${
                      detail.customer.marketingConsent
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {detail.customer.marketingConsent ? 'Opted In' : 'Opted Out'}
                  </span>
                </div>

                {detail.customer.preferences && (
                  <div className="px-3 py-2 space-y-0.5">
                    <div className="text-[10px] text-slate-400">Preferences / Notes</div>
                    <div className="text-slate-800 dark:text-slate-200">
                      {detail.customer.preferences}
                    </div>
                  </div>
                )}

                {detail.customer.favorites.length > 0 && (
                  <div className="px-3 py-2 space-y-1">
                    <div className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                      <Heart className="w-3 h-3" />
                      <span>Favorite Dishes ({detail.customer.favorites.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detail.customer.favorites.map((fav) => (
                        <span
                          key={fav.id}
                          className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          {fav.name} · {formatInr(fav.priceInr)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Activity Tabs: Orders / Wallet / Complaints */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                {(
                  [
                    { id: 'orders', label: 'Orders', count: detail.orders.length, icon: ShoppingBag },
                    { id: 'wallet', label: 'Wallet', count: detail.walletTransactions.length, icon: Wallet },
                    {
                      id: 'complaints',
                      label: 'Issues',
                      count: detail.complaints.length,
                      icon: MessageSquareWarning,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = detailTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDetailTab(tab.id)}
                      className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                      <span className="font-mono-num opacity-75">({tab.count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div className="space-y-2">
                {detailTab === 'orders' &&
                  (detail.orders.length === 0 ? (
                    <div className="text-center py-6 text-slate-400">No orders yet.</div>
                  ) : (
                    detail.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                              {ord.orderNumber}
                            </div>
                            <div className="text-[10.5px] text-slate-500">
                              {formatDateTime12h(ord.createdAt)} · {capitalize(ord.orderType)}
                              {ord.tableLabel ? ` · Table ${ord.tableLabel}` : ''}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                              {formatInr(ord.totalInr)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {capitalize(ord.status)} · {capitalize(ord.paymentStatus)}
                            </div>
                          </div>
                        </div>
                        {ord.items.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/70 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {ord.items.map((line) => (
                              <div key={line.id} className="flex justify-between gap-2">
                                <span className="truncate">
                                  {line.quantity}× {line.itemName}
                                  {line.variantName ? ` (${line.variantName})` : ''}
                                </span>
                                <span className="font-mono-num shrink-0">
                                  {formatInr(line.lineTotalInr)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  ))}

                {detailTab === 'wallet' &&
                  (detail.walletTransactions.length === 0 ? (
                    <div className="text-center py-6 text-slate-400">
                      No wallet transactions yet.
                    </div>
                  ) : (
                    detail.walletTransactions.map((tx) => {
                      const isDebit = tx.type.toLowerCase() === 'debit';
                      return (
                        <div
                          key={tx.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {capitalize(tx.type)}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 break-words">
                              {tx.description}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {formatDateTime12h(tx.createdAt)} · By {tx.performedByName}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono-num font-bold ${
                                isDebit
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isDebit ? '-' : '+'}
                              {formatInr(Math.abs(tx.amountInr))}
                            </div>
                            <div className="text-[10px] font-mono-num text-slate-400">
                              Bal: {formatInr(tx.balanceAfterInr)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ))}

                {detailTab === 'complaints' &&
                  (detail.complaints.length === 0 ? (
                    <div className="text-center py-6 text-slate-400">
                      No complaints or issues reported.
                    </div>
                  ) : (
                    detail.complaints.map((cp) => (
                      <div
                        key={cp.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {cp.subject}
                          </div>
                          <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                            {capitalize(cp.status)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {cp.description}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {cp.category} · {formatDateTime12h(cp.createdAt)}
                        </div>
                      </div>
                    ))
                  ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </ModalDialog>
  );
}
