import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Inbox,
  IndianRupee,
  LogIn,
  Megaphone,
  Plug,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { SkeletonDashboard } from '../components/ui/Skeletons';
import {
  capitalize,
  formatAuditAction,
  formatCompactDateTime,
  formatInr,
  type AdminOverviewPayload,
  type AdminTabId,
  type AdminTenantRow,
} from '../components/admin/adminTypes';
import { AdminShopsTab } from '../components/admin/AdminShopsTab';
import { AdminPlansTab } from '../components/admin/AdminPlansTab';
import { AdminWebsiteTab } from '../components/admin/AdminWebsiteTab';
import { AdminInboxTab } from '../components/admin/AdminInboxTab';
import { AdminBroadcastsTab } from '../components/admin/AdminBroadcastsTab';
import { AdminConnectTab } from '../components/admin/AdminConnectTab';
import { AdminAuditLogsTab } from '../components/admin/AdminAuditLogsTab';
import { AdminNotesTab } from '../components/admin/AdminNotesTab';
import { AdminAccountTab } from '../components/admin/AdminAccountTab';

const SECTION_TITLES: Record<AdminTabId, string> = {
  overview: 'Overview',
  shops: 'Shops',
  plans: 'Plans',
  website: 'Website',
  inbox: 'Inbox',
  broadcasts: 'Broadcasts',
  connect: 'Connect',
  logs: 'Audit Logs',
  notes: 'Notes',
  account: 'Admin Account',
};

export function SuperAdminView({
  activeTab,
  onSelectTab,
  homeTenantId = 1,
}: {
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
  currentUserId?: number;
  homeTenantId?: number;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setActiveTenantId, addToast } = useAppStore();

  const { data, isLoading, error } = useQuery<AdminOverviewPayload>({
    queryKey: ['super-admin-overview'],
    queryFn: () => apiFetch('/api/super-admin/overview'),
  });

  function handleInspectShop(t: AdminTenantRow) {
    setActiveTenantId(t.id);
    queryClient.invalidateQueries();
    addToast({ type: 'info', title: `Logged into ${t.name} as Admin` });
    navigate('/');
  }

  if (isLoading) {
    return <SkeletonDashboard />;
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-red-700 dark:text-red-400">
        {error instanceof Error ? error.message : 'Admin access required.'}
      </div>
    );
  }

  const { summary, tenants, plans, tickets, auditLogs, settings } = data;
  const totalInboxCount = summary.openSupportTickets;

  // Exclude Super Admin's own home workspace from customer shop metrics & listings
  const customerTenants = tenants.filter((t) => t.id !== homeTenantId);
  const customerActiveCount = customerTenants.filter((t) => t.status === 'active').length;
  const customerSuspendedCount = customerTenants.filter(
    (t) => t.status === 'suspended' || t.status === 'expired'
  ).length;
  const withPlanCount = customerTenants.filter(
    (t) => t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0
  ).length;
  const noPlanCount = customerTenants.length - withPlanCount;
  const customerMrrInr = customerTenants.reduce((sum, t) => sum + (t.mrrInr || 0), 0);
  const customerOrders = customerTenants.reduce((sum, t) => sum + (t.orderCount || 0), 0);
  const customerGmvInr = customerTenants.reduce((sum, t) => sum + (t.gmvInr || 0), 0);
  const maxPlanMrr = Math.max(1, ...plans.map((p) => p.mrrInr));
  const totalPlanMrr = plans.reduce((sum, p) => sum + (p.mrrInr || 0), 0);

  const failedLoginsCount = auditLogs.filter((l) =>
    l.action.toLowerCase().includes('failed')
  ).length;

  const getStatusPillClass = (status: string) => {
    if (status === 'active') {
      return 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900/70 text-emerald-700 dark:text-emerald-300';
    }
    if (status === 'suspended') {
      return 'bg-red-50 dark:bg-red-950/50 border-red-200/80 dark:border-red-900/70 text-red-700 dark:text-red-300';
    }
    return 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/70 text-amber-800 dark:text-amber-300';
  };

  const getStatusDotClass = (status: string) => {
    if (status === 'active') return 'bg-emerald-500';
    if (status === 'suspended') return 'bg-red-500';
    return 'bg-amber-500';
  };

  const getLogIconMeta = (action: string) => {
    const a = action.toLowerCase();
    if (a.includes('failed') || a.includes('error') || a.includes('delete')) {
      return {
        icon: AlertTriangle,
        cls: 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border-red-200/70 dark:border-red-900/60',
      };
    }
    if (a.includes('success') || a.includes('created') || a.includes('verified')) {
      return {
        icon: CheckCircle2,
        cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-900/60',
      };
    }
    if (a.includes('settings') || a.includes('updated')) {
      return {
        icon: Settings2,
        cls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-200/70 dark:border-sky-900/60',
      };
    }
    return {
      icon: Activity,
      cls: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200/70 dark:border-slate-700',
    };
  };

  const sectionSubtitle: Record<AdminTabId, string> = {
    overview: `${customerActiveCount} active · ${withPlanCount} with plan · ${noPlanCount} no plan`,
    shops: `${customerTenants.length} shops · ${customerSuspendedCount} suspended`,
    plans: `${plans.length} subscription tiers`,
    website: '',
    inbox: `${summary.openSupportTickets} open ticket${summary.openSupportTickets === 1 ? '' : 's'} · ${tickets.length} total`,
    broadcasts: 'Templates, multi-channel sending, and step-by-step tracking',
    connect: 'Connect WhatsApp (WhatsFlow Pro) and Resend email',
    logs: 'Day-by-day & hourly activity history',
    notes: 'Save private reminders, checklists, and important admin notes',
    account: 'Manage your administrator profile, password, and access details',
  };

  return (
    <div className="space-y-6">
      {/* Executive Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {SECTION_TITLES[activeTab]}
            </h1>
            {activeTab === 'overview' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live
              </span>
            )}
          </div>
          {sectionSubtitle[activeTab] && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
              {sectionSubtitle[activeTab]}
            </p>
          )}
        </div>
        {activeTab === 'overview' && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onSelectTab('broadcasts')}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <Megaphone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Broadcast</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('shops')}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shadow-xs transition-colors"
            >
              <span>Manage Shops</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 Executive KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:hover:border-slate-700 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  Monthly Revenue
                </span>
                <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <IndianRupee className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl sm:text-[26px] font-bold font-mono-num tracking-tight text-slate-900 dark:text-slate-50 mt-2.5">
                {formatInr(customerMrrInr)}
              </div>
              <div className="text-[11.5px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                ARR {formatInr(customerMrrInr * 12)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('shops')}
              className="text-left bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  Shops
                </span>
                <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl sm:text-[26px] font-bold font-mono-num tracking-tight text-slate-900 dark:text-slate-50 mt-2.5">
                {customerTenants.length}
              </div>
              <div className="text-[11.5px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                {customerActiveCount} active · {customerSuspendedCount} paused
              </div>
            </button>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:hover:border-slate-700 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  Orders
                </span>
                <span className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-900/60 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl sm:text-[26px] font-bold font-mono-num tracking-tight text-slate-900 dark:text-slate-50 mt-2.5">
                {customerOrders.toLocaleString('en-IN')}
              </div>
              <div className="text-[11.5px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                GMV {formatInr(customerGmvInr)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('inbox')}
              className="text-left bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-slate-300/90 dark:hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  Inbox
                </span>
                <span
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    totalInboxCount > 0
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/60 text-amber-700 dark:text-amber-400'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Inbox className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl sm:text-[26px] font-bold font-mono-num tracking-tight text-slate-900 dark:text-slate-50 mt-2.5">
                {totalInboxCount}
              </div>
              <div className="text-[11.5px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                {summary.openSupportTickets} open · {tickets.length} total
              </div>
            </button>
          </div>

          {/* Quick Operations Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { tab: 'plans' as AdminTabId, label: 'Plans & Pricing', meta: `${plans.length} tiers`, icon: CreditCard },
              { tab: 'connect' as AdminTabId, label: 'Connect Channels', meta: 'WhatsApp & Email', icon: Plug },
              { tab: 'broadcasts' as AdminTabId, label: 'Broadcasts', meta: 'Campaigns & alerts', icon: Megaphone },
              {
                tab: 'logs' as AdminTabId,
                label: 'Security & Logs',
                meta: failedLoginsCount > 0 ? `${failedLoginsCount} failed alert${failedLoginsCount === 1 ? '' : 's'}` : 'All clear',
                icon: ShieldCheck,
                alert: failedLoginsCount > 0,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onSelectTab(item.tab)}
                  className="group flex items-center gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-[0_4px_14px_-6px_rgba(15,23,42,0.08)] text-left transition-all"
                >
                  <span
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      item.alert
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-200/80 dark:border-red-900/60 text-red-600 dark:text-red-400'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 dark:group-hover:bg-slate-100 dark:group-hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.label}
                    </div>
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        item.alert
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.meta}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Recent Shops Directory Preview */}
            <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_2px_12px_-4px_rgba(15,23,42,0.04)]">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Recent Shops
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Latest onboarded restaurant workspaces
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTab('shops')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  <span>View all</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {customerTenants.length === 0 ? (
                <div className="px-5 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No customer shops created yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {customerTenants.slice(0, 6).map((t) => {
                    const hasPlan = t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0;
                    const displayStatus =
                      t.status === 'trial' || t.status === 'expired'
                        ? 'No Plan'
                        : capitalize(t.status);
                    return (
                      <div
                        key={t.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-slate-800/35 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {t.logoUrl ? (
                            <img
                              src={t.logoUrl}
                              alt={t.name}
                              className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 dark:from-slate-100 dark:to-slate-300 text-white dark:text-slate-900 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {t.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">
                              {t.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                              <span className="truncate">{hasPlan ? t.planName : 'No Plan'}</span>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span>{t.orderCount} orders</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-semibold ${getStatusPillClass(t.status)}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(t.status)}`} />
                            {displayStatus}
                          </span>
                          <div className="hidden md:block text-right min-w-[68px]">
                            <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-slate-100">
                              {formatInr(t.mrrInr)}
                            </div>
                            <div className="text-[10px] text-slate-400">MRR</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleInspectShop(t)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:hover:bg-slate-100 dark:hover:text-slate-900 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 shrink-0 transition-all"
                          >
                            <LogIn className="w-3 h-3" />
                            <span>Login</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right Column: Plan Revenue Mix + Recent Activity */}
            <div className="lg:col-span-5 space-y-5">
              <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Revenue by Plan
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                      {formatInr(totalPlanMrr)} total recurring across {plans.length} tiers
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectTab('plans')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    <span>Manage</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-3.5">
                  {plans.map((p, idx) => {
                    const widthPct = Math.round((p.mrrInr / maxPlanMrr) * 100);
                    const sharePct =
                      totalPlanMrr > 0 ? Math.round((p.mrrInr / totalPlanMrr) * 100) : 0;
                    const barColors = [
                      'bg-slate-900 dark:bg-slate-100',
                      'bg-emerald-600 dark:bg-emerald-400',
                      'bg-indigo-600 dark:bg-indigo-400',
                      'bg-amber-600 dark:bg-amber-400',
                    ];
                    const barColor = barColors[idx % barColors.length];
                    return (
                      <div key={p.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {p.name}
                            </span>
                            <span className="text-[10.5px] font-mono-num text-slate-400 shrink-0">
                              {p.tenantCount} {p.tenantCount === 1 ? 'shop' : 'shops'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                              {formatInr(p.mrrInr)}
                            </span>
                            <span className="text-[10.5px] font-mono-num text-slate-400 w-8 text-right">
                              {sharePct}%
                            </span>
                          </div>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${p.mrrInr > 0 ? Math.max(6, widthPct) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_2px_12px_-4px_rgba(15,23,42,0.04)]">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Recent Activity
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Latest platform &amp; security events
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectTab('logs')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    <span>All logs</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {auditLogs.slice(0, 5).map((log) => {
                    const meta = getLogIconMeta(log.action);
                    const LogIcon = meta.icon;
                    return (
                      <div
                        key={log.id}
                        className="px-5 py-3 flex items-center gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <span
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.cls}`}
                        >
                          <LogIcon className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {formatAuditAction(log.action)}
                            </span>
                            <span className="font-mono-num text-[10.5px] text-slate-400 shrink-0">
                              {formatCompactDateTime(log.createdAt)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {log.actorEmail}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'shops' && (
        <AdminShopsTab
          tenants={tenants}
          plans={plans}
          homeTenantId={homeTenantId}
          onInspectShop={handleInspectShop}
        />
      )}

      {activeTab === 'plans' && <AdminPlansTab plans={plans} />}

      {activeTab === 'website' && <AdminWebsiteTab settings={settings} />}

      {activeTab === 'inbox' && <AdminInboxTab tickets={tickets} />}

      {activeTab === 'broadcasts' && <AdminBroadcastsTab tenants={tenants} />}

      {activeTab === 'connect' && <AdminConnectTab />}

      {activeTab === 'logs' && <AdminAuditLogsTab tenants={tenants} />}

      {activeTab === 'notes' && <AdminNotesTab />}

      {activeTab === 'account' && <AdminAccountTab />}
    </div>
  );
}
