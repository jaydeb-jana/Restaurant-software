import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import {
  capitalize,
  formatInr,
  formatShortDate,
  statusTextClass,
  toDateInputValue,
  type AdminOverviewPayload,
  type AdminPlanRow,
  type AdminTenantRow,
} from './adminTypes';
import { AdminCreateShopModal } from './AdminCreateShopModal';
import { AdminEditShopModal } from './AdminEditShopModal';
import { AdminShopCustomersModal } from './AdminShopCustomersModal';

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'with_plan', label: 'With Plan' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'no_plan', label: 'No Plan' },
];

function hasPurchasedPlan(t: AdminTenantRow): boolean {
  return t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0;
}

function formatShopStatusLabel(status: string): string {
  if (status === 'trial' || status === 'expired') return 'No Plan';
  return capitalize(status);
}

export function AdminShopsTab({
  tenants,
  plans,
  homeTenantId,
  onInspectShop,
}: {
  tenants: AdminTenantRow[];
  plans: AdminPlanRow[];
  homeTenantId: number;
  onInspectShop: (tenant: AdminTenantRow) => void;
}) {
  const queryClient = useQueryClient();
  const { activeTenantId, setActiveTenantId, addToast } = useAppStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);

  const [editing, setEditing] = useState<AdminTenantRow | null>(null);

  const [planTarget, setPlanTarget] = useState<AdminTenantRow | null>(null);
  const [planStatus, setPlanStatus] = useState<'active' | 'trial' | 'suspended' | 'expired'>('active');
  const [planSelectionId, setPlanSelectionId] = useState('');
  const [planCycle, setPlanCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [planTrialEnds, setPlanTrialEnds] = useState('');
  const [planRenewsAt, setPlanRenewsAt] = useState('');
  const [planError, setPlanError] = useState('');

  const [viewTarget, setViewTarget] = useState<AdminTenantRow | null>(null);
  const [customersTarget, setCustomersTarget] = useState<AdminTenantRow | null>(null);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [pendingStatusIds, setPendingStatusIds] = useState<Record<number, boolean>>({});

  const [passwordTarget, setPasswordTarget] = useState<AdminTenantRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<AdminTenantRow | null>(null);
  const [confirmSlug, setConfirmSlug] = useState('');
  const [deleteError, setDeleteError] = useState('');

  function openPasswordModal(t: AdminTenantRow) {
    setPasswordTarget(t);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setPasswordError('');
  }

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      addToast({ type: 'success', title: 'Link copied' });
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1500);
    } catch {
      addToast({ type: 'error', title: 'Unable to copy link' });
    }
  }

  function openManage(t: AdminTenantRow) {
    setEditing(t);
  }

  function openPlanModal(t: AdminTenantRow) {
    setPlanTarget(t);
    setPlanStatus(t.status);
    setPlanSelectionId(t.planId ? String(t.planId) : '');
    setPlanCycle(t.billingCycle === 'yearly' ? 'yearly' : 'monthly');
    setPlanTrialEnds(toDateInputValue(t.trialEndsAt));
    setPlanRenewsAt(toDateInputValue(t.subscriptionRenewsAt));
    setPlanError('');
  }

  // Exclude the Super Admin's own home workspace from the Shops directory
  const visibleTenants = useMemo(
    () => tenants.filter((t) => t.id !== homeTenantId),
    [tenants, homeTenantId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleTenants.filter((t) => {
      if (statusFilter === 'with_plan') {
        if (!hasPurchasedPlan(t)) return false;
      } else if (statusFilter === 'no_plan') {
        if (hasPurchasedPlan(t)) return false;
      } else if (statusFilter !== 'all' && t.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.ownerEmail.toLowerCase().includes(q) ||
        (t.ownerPhone || '').toLowerCase().includes(q) ||
        (t.phone || '').toLowerCase().includes(q)
      );
    });
  }, [visibleTenants, search, statusFilter]);

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'active' | 'suspended' }) =>
      apiFetch(`/api/super-admin/tenants/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onMutate: async ({ id, status }) => {
      setPendingStatusIds((prev) => ({ ...prev, [id]: true }));
      await queryClient.cancelQueries({ queryKey: ['super-admin-overview'] });
      const previous = queryClient.getQueryData<AdminOverviewPayload>(['super-admin-overview']);
      queryClient.setQueryData<AdminOverviewPayload>(['super-admin-overview'], (old) => {
        if (!old) return old;
        const planMap = new Map(old.plans.map((p) => [p.id, p]));
        const nextTenants = old.tenants.map((t) => {
          if (t.id !== id) return t;
          const plan = t.planId ? planMap.get(t.planId) : undefined;
          const nextMrr =
            status === 'active' && plan
              ? t.billingCycle === 'yearly'
                ? Math.round(plan.yearlyPriceInr / 12)
                : plan.monthlyPriceInr
              : 0;
          return { ...t, status, mrrInr: nextMrr };
        });
        const totalMrrInr = nextTenants.reduce((sum, t) => sum + t.mrrInr, 0);
        return {
          ...old,
          tenants: nextTenants,
          summary: {
            ...old.summary,
            activeRestaurants: nextTenants.filter((t) => t.status === 'active').length,
            trialAccounts: nextTenants.filter((t) => t.status === 'trial').length,
            suspendedAccounts: nextTenants.filter(
              (t) => t.status === 'suspended' || t.status === 'expired'
            ).length,
            totalMrrInr,
            arrInr: totalMrrInr * 12,
          },
        };
      });
      return { previous };
    },
    onSuccess: (_data, vars) => {
      addToast({
        type: 'success',
        title: vars.status === 'active' ? 'Shop activated' : 'Shop deactivated',
      });
    },
    onError: (err: Error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['super-admin-overview'], context.previous);
      }
      addToast({ type: 'error', title: err.message });
    },
    onSettled: (_data, _err, { id }) => {
      setPendingStatusIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    },
  });

  const planMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/super-admin/tenants/${planTarget!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: planStatus,
          planId: planSelectionId ? Number(planSelectionId) : null,
          billingCycle: planCycle,
          trialEndsAt: planTrialEnds || null,
          subscriptionRenewsAt: planRenewsAt || null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      setPlanTarget(null);
      setPlanError('');
      addToast({ type: 'success', title: 'Plan updated' });
    },
    onError: (err: Error) => {
      setPlanError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; email: string }>(`/api/super-admin/tenants/${passwordTarget!.id}/password`, {
        method: 'PATCH',
        body: JSON.stringify({
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      }),
    onSuccess: (res) => {
      setPasswordTarget(null);
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordError('');
      addToast({ type: 'success', title: `Password updated for ${res.email}` });
    },
    onError: (err: Error) => {
      setPasswordError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/super-admin/tenants/${deleteTarget!.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmSlug }),
      }),
    onSuccess: () => {
      const deletedId = deleteTarget?.id;
      if (deletedId) {
        queryClient.setQueryData<AdminOverviewPayload>(['super-admin-overview'], (old) => {
          if (!old) return old;
          const nextTenants = old.tenants.filter((t) => t.id !== deletedId);
          const totalMrrInr = nextTenants.reduce((sum, t) => sum + t.mrrInr, 0);
          return {
            ...old,
            tenants: nextTenants,
            summary: {
              ...old.summary,
              totalRestaurants: nextTenants.length,
              activeRestaurants: nextTenants.filter((t) => t.status === 'active').length,
              trialAccounts: nextTenants.filter((t) => t.status === 'trial').length,
              suspendedAccounts: nextTenants.filter(
                (t) => t.status === 'suspended' || t.status === 'expired'
              ).length,
              totalMrrInr,
              arrInr: totalMrrInr * 12,
            },
          };
        });
        if (activeTenantId === deletedId) {
          setActiveTenantId(homeTenantId);
        }
      }
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-users'] });
      setDeleteTarget(null);
      setEditing(null);
      setViewTarget(null);
      setConfirmSlug('');
      setDeleteError('');
      addToast({ type: 'success', title: 'Shop and all data permanently deleted' });
    },
    onError: (err: Error) => {
      setDeleteError(err.message);
    },
  });

  const planOptions = [
    { value: '', label: 'None' },
    ...plans.map((p) => ({
      value: String(p.id),
      label: `${p.name} (${formatInr(p.monthlyPriceInr)}/mo)`,
    })),
  ];

  const summaryStats = useMemo(() => {
    const total = visibleTenants.length;
    const activeCount = visibleTenants.filter((t) => t.status === 'active').length;
    const withPlanCount = visibleTenants.filter((t) => hasPurchasedPlan(t)).length;
    const totalMrr = visibleTenants.reduce((sum, t) => sum + (t.mrrInr || 0), 0);
    const totalGmv = visibleTenants.reduce((sum, t) => sum + (t.gmvInr || 0), 0);
    const totalOrders = visibleTenants.reduce((sum, t) => sum + (t.orderCount || 0), 0);
    return { total, activeCount, withPlanCount, totalMrr, totalGmv, totalOrders };
  }, [visibleTenants]);

  const countForFilter = (value: string) => {
    if (value === 'all') return visibleTenants.length;
    if (value === 'with_plan') return visibleTenants.filter((t) => hasPurchasedPlan(t)).length;
    if (value === 'no_plan') return visibleTenants.filter((t) => !hasPurchasedPlan(t)).length;
    return visibleTenants.filter((t) => t.status === value).length;
  };

  function getStatusPillClass(status: string): string {
    if (status === 'active') {
      return 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-300';
    }
    if (status === 'suspended') {
      return 'bg-red-50 dark:bg-red-950/50 border-red-200/80 dark:border-red-900/70 text-red-700 dark:text-red-300';
    }
    return 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/70 text-amber-800 dark:text-amber-300';
  }

  function getStatusDotClass(status: string): string {
    if (status === 'active') return 'bg-emerald-500';
    if (status === 'suspended') return 'bg-red-500';
    return 'bg-amber-500';
  }

  const inputClass =
    'w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500';

  return (
    <div className="space-y-5">
      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Total Shops
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {summaryStats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summaryStats.withPlanCount} paid subscription{summaryStats.withPlanCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Active Workspaces
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-400">
            {summaryStats.activeCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Live &amp; accepting orders
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Monthly MRR
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {formatInr(summaryStats.totalMrr)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {formatInr(summaryStats.totalMrr * 12)} / yr run rate
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
            Platform GMV
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {formatInr(summaryStats.totalGmv)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {summaryStats.totalOrders.toLocaleString('en-IN')} total orders
          </div>
        </div>
      </div>

      {/* Unified Toolbar & Directory Card */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_2px_12px_-4px_rgba(15,23,42,0.05)]">
        {/* Toolbar Header */}
        <div className="p-4 sm:px-5 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search shops, emails or phone..."
                className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-colors"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 overflow-x-auto no-scrollbar max-w-full">
              {STATUS_FILTERS.map((f) => {
                const active = statusFilter === f.value;
                const count = countForFilter(f.value);
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                      active
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Shop</span>
          </button>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">No shops match your filter.</div>
          ) : (
            filtered.map((t) => {
              const isDeactivated = t.status === 'suspended' || t.status === 'expired';
              const isToggling = Boolean(pendingStatusIds[t.id]);
              const isHome = t.id === homeTenantId;
              return (
                <div key={t.id} className="p-4 space-y-3.5">
                  <div className="flex items-start gap-3">
                    {t.logoUrl ? (
                      <img
                        src={t.logoUrl}
                        alt={t.name}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 dark:from-slate-100 dark:to-slate-300 text-white dark:text-slate-900 flex items-center justify-center text-xs font-bold shrink-0">
                        {t.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {t.name}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${getStatusPillClass(t.status)}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(t.status)}`} />
                          {formatShopStatusLabel(t.status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {t.ownerEmail || t.email || '—'}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {t.ownerPhone || t.phone || '—'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="text-slate-400 text-[10px]">MRR</div>
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {formatInr(t.mrrInr)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-slate-400 text-[10px]">Orders</div>
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {t.orderCount}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-slate-400 text-[10px]">GMV</div>
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {formatInr(t.gmvInr)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewTarget(t)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPlanModal(t)}
                      title="Manage Plan"
                      className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isToggling || (!isDeactivated && isHome)}
                      title={!isDeactivated && isHome ? 'Home workspace cannot be deactivated' : isDeactivated ? 'Activate' : 'Deactivate'}
                      onClick={() =>
                        statusMutation.mutate({
                          id: t.id,
                          status: isDeactivated ? 'active' : 'suspended',
                        })
                      }
                      className={`w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${
                        isDeactivated
                          ? 'border-emerald-200 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                          : 'border-amber-200 dark:border-amber-900/70 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${t.name}`}
                      title="Edit Shop"
                      onClick={() => openManage(t)}
                      className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {t.id !== homeTenantId && (
                      <button
                        type="button"
                        aria-label={`Delete ${t.name}`}
                        title="Delete Shop"
                        onClick={() => {
                          setDeleteTarget(t);
                          setConfirmSlug('');
                          setDeleteError('');
                        }}
                        className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/40 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Shop</th>
                <th className="py-3 px-3">Plan</th>
                <th className="py-3 px-3 text-right">MRR</th>
                <th className="py-3 px-3 text-right">Orders</th>
                <th className="py-3 px-3 text-right">GMV</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No shops match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const isDeactivated = t.status === 'suspended' || t.status === 'expired';
                  const isToggling = Boolean(pendingStatusIds[t.id]);
                  const isHome = t.id === homeTenantId;
                  const paid = hasPurchasedPlan(t);
                  return (
                    <tr
                      key={t.id}
                      className="group hover:bg-slate-50/90 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3.5 px-5 min-w-[240px]">
                        <div className="flex items-center gap-3">
                          {t.logoUrl ? (
                            <img
                              src={t.logoUrl}
                              alt={t.name}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 dark:from-slate-100 dark:to-slate-300 text-white dark:text-slate-900 flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">
                              {t.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate max-w-[220px] leading-snug">
                              {t.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {t.ownerEmail || t.email || '—'}
                            </div>
                            <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 truncate max-w-[220px]">
                              {t.ownerPhone || t.phone || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {paid ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            {t.planName} · {capitalize(t.billingCycle)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            No Plan
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">
                        {formatInr(t.mrrInr)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num whitespace-nowrap text-slate-600 dark:text-slate-400">
                        {t.orderCount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num font-medium whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatInr(t.gmvInr)}
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${getStatusPillClass(t.status)}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(t.status)}`} />
                          {formatShopStatusLabel(t.status)}
                        </span>
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            aria-label={`View details for ${t.name}`}
                            title="View Details"
                            onClick={() => setViewTarget(t)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-[11.5px] font-semibold transition-colors shadow-xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          <button
                            type="button"
                            title="Manage Plan"
                            aria-label={`Manage plan for ${t.name}`}
                            onClick={() => openPlanModal(t)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isToggling || (!isDeactivated && isHome)}
                            aria-label={isDeactivated ? `Activate ${t.name}` : `Deactivate ${t.name}`}
                            title={
                              !isDeactivated && isHome
                                ? 'Home workspace cannot be deactivated'
                                : isDeactivated
                                ? 'Activate Shop'
                                : 'Deactivate Shop'
                            }
                            onClick={() =>
                              statusMutation.mutate({
                                id: t.id,
                                status: isDeactivated ? 'active' : 'suspended',
                              })
                            }
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors disabled:opacity-35 ${
                              isDeactivated
                                ? 'border-emerald-200 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                : 'border-amber-200 dark:border-amber-900/70 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            aria-label={`Edit ${t.name}`}
                            title="Edit Shop"
                            onClick={() => openManage(t)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {t.id !== homeTenantId ? (
                            <button
                              type="button"
                              aria-label={`Delete ${t.name}`}
                              title="Delete Shop"
                              onClick={() => {
                                setDeleteTarget(t);
                                setConfirmSlug('');
                                setDeleteError('');
                              }}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-red-200/80 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="inline-block w-8 h-8 shrink-0" aria-hidden="true" />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Add Shop Modal (all signup fields except mobile OTP verification) */}
      <AdminCreateShopModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
      />

      {/* View Details Modal (Website, Menu, Owner, Business Info & Stats) */}
      <ModalDialog
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={viewTarget ? viewTarget.name : 'Shop Details'}
        subtitle={viewTarget ? `/${viewTarget.slug}` : undefined}
        maxWidth="max-w-lg"
      >
        {viewTarget && (
          <div className="space-y-4">
            {/* Top summary header */}
            <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800">
              {viewTarget.logoUrl ? (
                <img
                  src={viewTarget.logoUrl}
                  alt={viewTarget.name}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center text-sm font-bold shrink-0">
                  {viewTarget.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {viewTarget.name}
                </div>
                <div className="text-xs text-slate-500 font-mono-num truncate">
                  {hasPurchasedPlan(viewTarget)
                    ? `${viewTarget.planName} · ${capitalize(viewTarget.billingCycle)} · ${formatInr(viewTarget.mrrInr)}/mo`
                    : `No Plan · ${formatInr(0)}/mo`}
                </div>
              </div>
              <span className={`text-xs font-semibold shrink-0 ${statusTextClass(viewTarget.status)}`}>
                {formatShopStatusLabel(viewTarget.status)}
              </span>
            </div>

            {/* Direct Website & Menu Links */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Website & Menu Links
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(() => {
                  const websitePath = `/shop/${encodeURIComponent(viewTarget.slug)}`;
                  const websiteFull =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}${websitePath}`
                      : websitePath;
                  return (
                    <div className="flex items-center gap-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
                      <a
                        href={websitePath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">Customer Website</span>
                      </a>
                      <button
                        type="button"
                        aria-label="Copy website link"
                        onClick={() => copyText('website', websiteFull)}
                        className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      >
                        {copiedKey === 'website' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })()}
                {(() => {
                  const menuPath = `/shop/${encodeURIComponent(viewTarget.slug)}/menu`;
                  const menuFull =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}${menuPath}`
                      : menuPath;
                  return (
                    <div className="flex items-center gap-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
                      <a
                        href={menuPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">Order Menu</span>
                      </a>
                      <button
                        type="button"
                        aria-label="Copy menu link"
                        onClick={() => copyText('menu', menuFull)}
                        className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      >
                        {copiedKey === 'menu' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Key Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {viewTarget.userCount}
                </div>
                <div className="text-[10px] text-slate-500">Users</div>
              </div>
              <button
                type="button"
                onClick={() => setCustomersTarget(viewTarget)}
                className="p-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/50 dark:hover:bg-slate-800/70 border border-slate-200/70 dark:border-slate-800 transition-colors text-center"
              >
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {viewTarget.customerCount ?? 0}
                </div>
                <div className="text-[10px] text-slate-500 underline decoration-dotted">
                  Customers
                </div>
              </button>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {viewTarget.orderCount}
                </div>
                <div className="text-[10px] text-slate-500">Orders</div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800">
                <div className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatInr(viewTarget.gmvInr)}
                </div>
                <div className="text-[10px] text-slate-500">GMV</div>
              </div>
            </div>

            {/* Owner & Business Details */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Owner</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                  {viewTarget.ownerName || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Owner Email</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 text-right truncate">
                  {viewTarget.ownerEmail || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Owner Phone</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                  {viewTarget.ownerPhone || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Business Phone</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                  {viewTarget.phone || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Business Email</span>
                <span className="text-slate-900 dark:text-slate-100 text-right truncate">
                  {viewTarget.email || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500 shrink-0">Address</span>
                <span className="text-slate-900 dark:text-slate-100 text-right">
                  {viewTarget.address || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Hours</span>
                <span className="text-slate-900 dark:text-slate-100 text-right">
                  {viewTarget.businessHours || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">GST / GSTIN</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                  {viewTarget.taxRatePercent ?? 0}% ({viewTarget.taxInclusive ? 'Incl.' : 'Excl.'})
                  {viewTarget.gstin ? ` · ${viewTarget.gstin}` : ''}
                </span>
              </div>
              {viewTarget.upiId && (
                <div className="flex justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">UPI ID</span>
                  <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                    {viewTarget.upiId}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-3 px-3 py-2">
                <span className="text-slate-500">Joined</span>
                <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                  {formatShortDate(viewTarget.createdAt)}
                </span>
              </div>
              {viewTarget.trialEndsAt && (
                <div className="flex justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">Trial Ends</span>
                  <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                    {formatShortDate(viewTarget.trialEndsAt)}
                  </span>
                </div>
              )}
              {viewTarget.subscriptionRenewsAt && (
                <div className="flex justify-between gap-3 px-3 py-2">
                  <span className="text-slate-500">Renews On</span>
                  <span className="font-mono-num text-slate-900 dark:text-slate-100 text-right">
                    {formatShortDate(viewTarget.subscriptionRenewsAt)}
                  </span>
                </div>
              )}
            </div>

            {viewTarget.description && (
              <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/40 rounded-lg px-3 py-2">
                {viewTarget.description}
              </p>
            )}

            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCustomersTarget(viewTarget)}
                className="w-full inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap transition-colors"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>
                  View Customers ({viewTarget.customerCount ?? 0})
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openPasswordModal(viewTarget)}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Change Password</span>
                </button>
                <button
                  type="button"
                  disabled={activeTenantId === viewTarget.id}
                  onClick={() => {
                    const target = viewTarget;
                    setViewTarget(null);
                    onInspectShop(target);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap disabled:opacity-45 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>{activeTenantId === viewTarget.id ? 'Active' : 'Login as Admin'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>

      <AdminShopCustomersModal
        shop={customersTarget}
        onClose={() => setCustomersTarget(null)}
      />

      {/* Admin Direct Password Reset Modal (No Old Password Required) */}
      <ModalDialog
        open={Boolean(passwordTarget)}
        onClose={() => {
          setPasswordTarget(null);
          setPasswordError('');
        }}
        title="Change Password"
        subtitle={
          passwordTarget
            ? `${passwordTarget.name} · ${passwordTarget.ownerEmail || passwordTarget.email || 'Owner account'}`
            : undefined
        }
        maxWidth="max-w-sm"
      >
        {passwordTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPasswordError('');
              if (newPassword.length < 8) {
                setPasswordError('Password must be at least 8 characters.');
                return;
              }
              if (newPassword !== confirmNewPassword) {
                setPasswordError('Passwords do not match.');
                return;
              }
              passwordMutation.mutate();
            }}
            noValidate
            className="space-y-3.5"
          >
            {passwordError && (
              <div
                role="alert"
                className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {passwordError}
              </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set a new password directly for this shop owner account without the old password.
            </p>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                New Password (min 8 chars)
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className={`${inputClass} pr-9`}
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Confirm Password
              </label>
              <input
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={inputClass}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setPasswordTarget(null);
                  setPasswordError('');
                }}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={passwordMutation.isPending}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
              >
                {passwordMutation.isPending ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Quick Plan & Billing Modal */}
      <ModalDialog
        open={Boolean(planTarget)}
        onClose={() => setPlanTarget(null)}
        title={planTarget ? `Plan · ${planTarget.name}` : 'Manage Plan'}
        subtitle="Update subscription tier, billing cycle, and status"
        maxWidth="max-w-md"
      >
        {planTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPlanError('');
              planMutation.mutate();
            }}
            noValidate
            className="space-y-4"
          >
            {planError && (
              <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {planError}
              </div>
            )}

            <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {hasPurchasedPlan(planTarget) ? planTarget.planName : 'No Plan'}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">
                  {formatInr(planTarget.mrrInr)}/mo · {capitalize(planTarget.billingCycle)}
                </div>
              </div>
              <span className={`font-semibold ${statusTextClass(planTarget.status)}`}>
                {formatShopStatusLabel(planTarget.status)}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Plan</label>
                <CustomSelect
                  ariaLabel="Plan"
                  value={planSelectionId}
                  onChange={setPlanSelectionId}
                  options={planOptions}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Billing Cycle
                  </label>
                  <CustomSelect
                    ariaLabel="Billing Cycle"
                    value={planCycle}
                    onChange={(v) => setPlanCycle(v as 'monthly' | 'yearly')}
                    options={[
                      { value: 'monthly', label: 'Monthly' },
                      { value: 'yearly', label: 'Yearly' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Status</label>
                  <CustomSelect
                    ariaLabel="Status"
                    value={planStatus}
                    onChange={(v) =>
                      setPlanStatus(v as 'active' | 'trial' | 'suspended' | 'expired')
                    }
                    options={[
                      { value: 'active', label: 'With Plan (Active)' },
                      { value: 'trial', label: 'No Plan' },
                      { value: 'suspended', label: 'Suspended' },
                      { value: 'expired', label: 'No Plan (Expired)' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Trial Ends
                  </label>
                  <input
                    type="date"
                    value={planTrialEnds}
                    onChange={(e) => setPlanTrialEnds(e.target.value)}
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Renews On
                  </label>
                  <input
                    type="date"
                    value={planRenewsAt}
                    onChange={(e) => setPlanRenewsAt(e.target.value)}
                    className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPlanTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={planMutation.isPending}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
              >
                {planMutation.isPending ? 'Saving...' : 'Save Plan'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Edit Account Modal (exact account creation fields only) */}
      <AdminEditShopModal
        tenant={editing}
        onClose={() => setEditing(null)}
      />

      {/* Delete Shop Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Shop"
      >
        {deleteTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              deleteMutation.mutate();
            }}
            className="space-y-3.5"
          >
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Type{' '}
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {deleteTarget.slug}
              </span>{' '}
              to 100% permanently delete {deleteTarget.name} including all users, orders, menu
              items, customers, payments, logs, and subdomains. No data will be kept.
            </p>
            {deleteError && (
              <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {deleteError}
              </div>
            )}
            <input
              type="text"
              value={confirmSlug}
              onChange={(e) => setConfirmSlug(e.target.value)}
              placeholder={deleteTarget.slug}
              className={`${inputClass} font-mono-num`}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  confirmSlug.trim().toLowerCase() !== deleteTarget.slug.toLowerCase() ||
                  deleteMutation.isPending
                }
                className="h-9 px-4 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold disabled:opacity-45"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
