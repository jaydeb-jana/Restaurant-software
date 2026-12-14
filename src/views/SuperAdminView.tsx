import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Megaphone, ArrowRightLeft, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  PageHeader,
  StatMetric,
  DataPanel,
  SkeletonBlock,
  ModalDialog,
} from '../components/ui/Primitives';
import type { SubscriptionPlan } from '../types/restaurant';

interface SuperAdminOverview {
  summary: {
    totalRestaurants: number;
    activeRestaurants: number;
    trialAccounts: number;
    suspendedAccounts: number;
    totalMrrInr: number;
    totalPlatformOrders: number;
    openSupportTickets: number;
  };
  tenants: Array<{
    id: number;
    name: string;
    slug: string;
    status: 'active' | 'trial' | 'suspended' | 'expired';
    billingCycle: string;
    planName: string;
    mrrInr: number;
    branchCount: number;
    orderCount: number;
  }>;
  plans: SubscriptionPlan[];
  tickets: Array<{
    id: number;
    tenantId: number;
    subject: string;
    category: string;
    priority: string;
    status: string;
    createdByName: string;
    messagesJson: Array<{ sender: string; role: string; text: string; at: string }>;
    createdAt: string;
  }>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    severity: string;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    tenantId: number | null;
    actorEmail: string;
    actorRole: string;
    action: string;
    entityType: string;
    details: string;
    createdAt: string;
  }>;
}

export function SuperAdminView() {
  const queryClient = useQueryClient();
  const { activeTenantId, setActiveTenantId, addToast } = useAppStore();

  const [announceOpen, setAnnounceOpen] = useState(false);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceBody, setAnnounceBody] = useState('');
  const [announceSeverity, setAnnounceSeverity] = useState<'info' | 'maintenance' | 'feature'>('feature');

  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});

  const { data, isLoading, error } = useQuery<SuperAdminOverview>({
    queryKey: ['super-admin-overview'],
    queryFn: () => apiFetch('/api/super-admin/overview'),
  });

  const updateTenantStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      apiFetch(`/api/super-admin/tenants/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({ type: 'success', title: 'Restaurant tenant status updated' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Status update failed', description: err.message });
    },
  });

  const publishAnnouncementMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/super-admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: announceTitle,
          body: announceBody,
          severity: announceSeverity,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setAnnounceOpen(false);
      setAnnounceTitle('');
      setAnnounceBody('');
      addToast({ type: 'success', title: 'Platform announcement published' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Announcement failed', description: err.message });
    },
  });

  const replyTicketMutation = useMutation({
    mutationFn: ({ id, reply, status }: { id: number; reply: string; status: string }) =>
      apiFetch(`/api/super-admin/tickets/${id}/reply`, {
        method: 'PATCH',
        body: JSON.stringify({ reply, status }),
      }),
    onSuccess: (_data, vars) => {
      setReplyDrafts((prev) => ({ ...prev, [vars.id]: '' }));
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      addToast({ type: 'success', title: 'Ticket reply sent' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Reply failed', description: err.message });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Super Admin Platform Control" />
        <SkeletonBlock rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Super Admin Platform Control" />
        <DataPanel>
          <p className="text-sm text-red-700 dark:text-red-400">
            {error instanceof Error
              ? error.message
              : 'Super Admin permissions are required to view this console.'}
          </p>
        </DataPanel>
      </div>
    );
  }

  const { summary } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Super Admin SaaS Control Panel"
        description="Manage all onboarded restaurant tenants, subscription MRR, platform broadcasts, support tickets, and security audit logs."
        actions={
          <button
            type="button"
            onClick={() => setAnnounceOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium transition-colors"
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Broadcast Announcement</span>
          </button>
        }
      />

      {/* Platform Executive KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatMetric
          label="Monthly Recurring Revenue"
          value={`₹${summary.totalMrrInr.toLocaleString('en-IN')}`}
          meta={`${summary.activeRestaurants} active · ${summary.trialAccounts} trial`}
          tone="positive"
        />
        <StatMetric
          label="Registered Restaurants"
          value={summary.totalRestaurants}
          meta={`${summary.suspendedAccounts} suspended`}
        />
        <StatMetric
          label="Total Platform Orders"
          value={summary.totalPlatformOrders.toLocaleString('en-IN')}
          meta="Across all isolated workspaces"
        />
        <StatMetric
          label="Open Support Tickets"
          value={summary.openSupportTickets}
          meta="Pending platform response"
          tone={summary.openSupportTickets > 0 ? 'warning' : 'neutral'}
        />
      </div>

      {/* Multi-Tenant Restaurant Registry */}
      <DataPanel
        title="Restaurant Tenant Directory"
        subtitle="Switch active workspace or govern tenant lifecycle status"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200 dark:border-stone-800 text-[11px] font-semibold uppercase text-stone-500">
                <th className="py-3 px-5">Restaurant</th>
                <th className="py-3 px-4">Plan & Cycle</th>
                <th className="py-3 px-4 text-right">MRR</th>
                <th className="py-3 px-4 text-right">Branches / Orders</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
              {data.tenants.map((t) => {
                const isSelected = activeTenantId === t.id;
                return (
                  <tr
                    key={t.id}
                    className={isSelected ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''}
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-stone-900 dark:text-stone-100">
                        {t.name}
                      </div>
                      <div className="text-xs text-stone-500">
                        {t.slug} {isSelected ? '· Active Workspace' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-stone-600 dark:text-stone-300">
                      {t.planName} · {t.billingCycle}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-medium">
                      ₹{t.mrrInr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-xs text-stone-600 dark:text-stone-400">
                      {t.branchCount} br · {t.orderCount} ord
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Status for ${t.name}`}
                        value={t.status}
                        onChange={(e) =>
                          updateTenantStatusMutation.mutate({
                            id: t.id,
                            status: e.target.value,
                          })
                        }
                        className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1 text-xs font-medium"
                      >
                        <option value="active">Active</option>
                        <option value="trial">Trial</option>
                        <option value="suspended">Suspended</option>
                        <option value="expired">Expired</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        disabled={isSelected}
                        onClick={() => {
                          setActiveTenantId(t.id);
                          queryClient.invalidateQueries();
                          addToast({
                            type: 'info',
                            title: `Switched workspace to ${t.name}`,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-45 transition-colors"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>{isSelected ? 'Current' : 'Inspect'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DataPanel>

      {/* Support Tickets & Platform Broadcasts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <DataPanel
            title="Tenant Support Inbox"
            subtitle="Respond directly to restaurant owners and mark issues resolved"
          >
            <div className="divide-y divide-stone-200 dark:divide-stone-800">
              {data.tickets.map((t) => (
                <div key={t.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {t.subject}
                      </h3>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Tenant #{t.tenantId} · {t.category} · Priority: {t.priority} ·{' '}
                        {t.status.replace('_', ' ')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 pl-3 border-l border-stone-200 dark:border-stone-800">
                    {(t.messagesJson || []).map((m, idx) => (
                      <div key={idx} className="text-xs text-stone-600 dark:text-stone-400">
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {m.sender}
                        </span>
                        : {m.text}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyDrafts[t.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Write support response..."
                      className="flex-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!replyDrafts[t.id]?.trim() || replyTicketMutation.isPending}
                      onClick={() =>
                        replyTicketMutation.mutate({
                          id: t.id,
                          reply: replyDrafts[t.id] || '',
                          status: 'resolved',
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      <span>Reply & Resolve</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </DataPanel>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <DataPanel title="Platform Announcements" subtitle="Visible across restaurant workspaces">
            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {data.announcements.map((a) => (
                <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {a.title}
                    </span>
                    <span className="text-[11px] uppercase text-stone-400">{a.severity}</span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">{a.body}</p>
                </div>
              ))}
            </div>
          </DataPanel>

          <DataPanel title="Security Audit Trail" subtitle="Recent immutable governance events">
            <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-72 overflow-y-auto">
              {data.auditLogs.length === 0 ? (
                <p className="text-xs text-stone-500">No audit events recorded yet.</p>
              ) : (
                data.auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200">
                        {log.action}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono-num">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-stone-600 dark:text-stone-400 mt-0.5">{log.details}</p>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      {log.actorEmail} · {log.actorRole}
                    </p>
                  </div>
                ))
              )}
            </div>
          </DataPanel>
        </div>
      </div>

      {/* Broadcast Announcement Modal */}
      <ModalDialog
        open={announceOpen}
        onClose={() => setAnnounceOpen(false)}
        title="Publish Platform Announcement"
        subtitle="Broadcast operational notices or new feature updates to all restaurant tenants."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            publishAnnouncementMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1">Headline</label>
            <input
              type="text"
              required
              minLength={3}
              value={announceTitle}
              onChange={(e) => setAnnounceTitle(e.target.value)}
              placeholder="e.g., GST E-Invoice Integration Live"
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Type</label>
            <select
              value={announceSeverity}
              onChange={(e) =>
                setAnnounceSeverity(e.target.value as 'info' | 'maintenance' | 'feature')
              }
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            >
              <option value="feature">Feature Release</option>
              <option value="info">General Info</option>
              <option value="maintenance">Scheduled Maintenance</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Announcement Message</label>
            <textarea
              required
              minLength={4}
              rows={3}
              value={announceBody}
              onChange={(e) => setAnnounceBody(e.target.value)}
              placeholder="Describe the update for restaurant managers..."
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAnnounceOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={publishAnnouncementMutation.isPending}
              className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium disabled:opacity-50"
            >
              {publishAnnouncementMutation.isPending ? 'Publishing...' : 'Publish'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
