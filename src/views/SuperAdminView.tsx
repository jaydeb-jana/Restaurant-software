import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, LogIn } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { SkeletonBlock } from '../components/ui/Primitives';
import {
  capitalize,
  formatAuditAction,
  formatCompactDateTime,
  formatInr,
  statusTextClass,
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

const SECTION_TITLES: Record<AdminTabId, string> = {
  overview: 'Overview',
  shops: 'Shops',
  plans: 'Plans',
  website: 'Website',
  inbox: 'Inbox',
  broadcasts: 'Broadcasts',
  connect: 'Connect',
  logs: 'Audit Logs',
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
    return (
      <div className="space-y-6">
        <div className="h-7 w-40 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <SkeletonBlock rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-red-700 dark:text-red-400">
        {error instanceof Error ? error.message : 'Admin access required.'}
      </div>
    );
  }

  const { summary, tenants, plans, tickets, announcements, auditLogs, settings } = data;
  const totalInboxCount = summary.openSupportTickets;
  const maxPlanMrr = Math.max(1, ...plans.map((p) => p.mrrInr));

  const withPlanCount = tenants.filter(
    (t) => t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0
  ).length;
  const noPlanCount = tenants.length - withPlanCount;

  const sectionSubtitle: Record<AdminTabId, string> = {
    overview: `${summary.activeRestaurants} active · ${withPlanCount} with plan · ${noPlanCount} no plan`,
    shops: `${summary.totalRestaurants} shops · ${summary.suspendedAccounts} suspended`,
    plans: `${plans.length} subscription tiers`,
    website: '',
    inbox: `${summary.openSupportTickets} open ticket${summary.openSupportTickets === 1 ? '' : 's'} · ${tickets.length} total`,
    broadcasts: 'Templates, multi-channel sending, and step-by-step tracking',
    connect: 'Connect Resend email and third-party WhatsApp QR login API',
    logs: 'Day-by-day & hourly activity history',
  };

  return (
    <div className="space-y-6">
      {/* Clean Page Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {SECTION_TITLES[activeTab]}
          </h1>
          {sectionSubtitle[activeTab] && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
              {sectionSubtitle[activeTab]}
            </p>
          )}
        </div>
        {activeTab === 'overview' && (
          <button
            type="button"
            onClick={() => onSelectTab('shops')}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap self-start sm:self-auto transition-colors"
          >
            <span>Manage Shops</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* 4 Executive KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Revenue
              </div>
              <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-1.5">
                {formatInr(summary.totalMrrInr)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-1">
                ARR {formatInr(summary.arrInr)}
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Shops</div>
              <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-1.5">
                {summary.totalRestaurants}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-1">
                {summary.activeRestaurants} active · {summary.suspendedAccounts} paused
              </div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Orders</div>
              <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-1.5">
                {summary.totalPlatformOrders.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-1">
                GMV {formatInr(summary.totalGmvInr)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('inbox')}
              className="text-left bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 sm:p-5 transition-colors"
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Inbox</div>
              <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100 mt-1.5">
                {totalInboxCount}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 mt-1">
                {summary.openSupportTickets} open · {tickets.length} total
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Recent Shops */}
            <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Shops
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectTab('shops')}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {tenants.slice(0, 6).map((t) => (
                  <div
                    key={t.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {t.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono-num">
                        {t.planName} · {t.orderCount} orders ·{' '}
                        <span className={`font-semibold ${statusTextClass(t.status)}`}>
                          {capitalize(t.status)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInspectShop(t)}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 shrink-0 transition-colors"
                    >
                      <LogIn className="w-3 h-3" />
                      <span>Login</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Right Column: Plan Mix + Recent Logs */}
            <div className="lg:col-span-5 space-y-5">
              <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Revenue by Plan
                  </h2>
                  <button
                    type="button"
                    onClick={() => onSelectTab('plans')}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  >
                    Manage
                  </button>
                </div>
                <div className="space-y-3">
                  {plans.map((p) => {
                    const widthPct = Math.round((p.mrrInr / maxPlanMrr) * 100);
                    return (
                      <div key={p.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {p.name}
                          </span>
                          <span className="font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                            {p.tenantCount} shops · {formatInr(p.mrrInr)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-slate-900 dark:bg-slate-200 transition-all"
                            style={{ width: `${p.mrrInr > 0 ? Math.max(6, widthPct) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Recent Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => onSelectTab('logs')}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                  >
                    All logs
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {formatAuditAction(log.action)}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                          {formatCompactDateTime(log.createdAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {log.actorEmail}
                      </div>
                    </div>
                  ))}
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
    </div>
  );
}
