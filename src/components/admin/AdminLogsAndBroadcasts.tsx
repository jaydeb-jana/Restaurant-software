import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import {
  AdminToggleSwitch,
  capitalize,
  formatAuditAction,
  formatCompactDateTime,
  type AdminAnnouncementRow,
  type AdminAuditLogRow,
} from './adminTypes';

export function AdminBroadcastsTab({
  announcements,
}: {
  announcements: AdminAnnouncementRow[];
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [severity, setSeverity] = useState<'info' | 'maintenance' | 'feature'>('info');

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/super-admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title, body, severity }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setOpen(false);
      setTitle('');
      setBody('');
      addToast({ type: 'success', title: 'Broadcast published' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      apiFetch(`/api/super-admin/announcements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/super-admin/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({ type: 'success', title: 'Broadcast deleted' });
    },
  });

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Broadcast</span>
        </button>
      </div>

      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {announcements.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">No broadcasts yet.</div>
        ) : (
          announcements.map((a) => (
            <div key={a.id} className="p-4 sm:p-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {a.title}
                  </span>
                  <span className="text-[11px] text-slate-400">· {capitalize(a.severity)}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {a.body}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0 pt-0.5">
                <AdminToggleSwitch
                  checked={a.isActive}
                  onChange={(next) => toggleMutation.mutate({ id: a.id, isActive: next })}
                  label={`Toggle ${a.title}`}
                />
                <button
                  type="button"
                  aria-label="Delete broadcast"
                  onClick={() => deleteMutation.mutate(a.id)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <ModalDialog open={open} onClose={() => setOpen(false)} title="New Broadcast">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3.5"
        >
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Type</label>
            <CustomSelect
              ariaLabel="Type"
              value={severity}
              onChange={(v) => setSeverity(v as 'info' | 'maintenance' | 'feature')}
              options={[
                { value: 'info', label: 'Info' },
                { value: 'feature', label: 'Feature' },
                { value: 'maintenance', label: 'Maintenance' },
              ]}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Message</label>
            <textarea
              required
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold disabled:opacity-60 transition-colors"
          >
            {createMutation.isPending ? 'Publishing...' : 'Publish'}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}

export function AdminLogsTab({ logs }: { logs: AdminAuditLogRow[] }) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');

  const actionOptions = useMemo(() => {
    const unique = Array.from(new Set(logs.map((l) => l.action))).sort();
    return [
      { value: 'ALL', label: 'All Actions' },
      ...unique.map((a) => ({ value: a, label: formatAuditAction(a) })),
    ];
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter]);

  function exportCsv() {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Time', 'Action', 'Actor', 'Role', 'Entity', 'Details'].join(',');
    const rows = filtered.map((l) =>
      [l.createdAt, l.action, l.actorEmail, l.actorRole, `${l.entityType}:${l.entityId}`, l.details]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `platform-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search logs..."
              className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-400"
            />
          </div>
          <CustomSelect
            ariaLabel="Filter action"
            size="sm"
            value={actionFilter}
            onChange={setActionFilter}
            className="w-full sm:w-52"
            options={actionOptions}
          />
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Mobile stacked event cards — zero horizontal clipping */}
      <div className="md:hidden bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">No events found.</div>
        ) : (
          filtered.map((l) => (
            <div key={l.id} className="p-4 space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {formatAuditAction(l.action)}
                </span>
                <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {formatCompactDateTime(l.createdAt)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {l.actorEmail}
              </div>
              {l.details && (
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed pt-0.5">
                  {l.details}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Desktop full-width table */}
      <div className="hidden md:block bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-500">
                    No events found.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id} className="h-11 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2 px-4 font-mono-num whitespace-nowrap text-slate-500">
                      {formatCompactDateTime(l.createdAt)}
                    </td>
                    <td className="py-2 px-3 font-medium whitespace-nowrap text-slate-900 dark:text-slate-100">
                      {formatAuditAction(l.action)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {l.actorEmail}
                    </td>
                    <td className="py-2 px-4 text-slate-600 dark:text-slate-400 max-w-md truncate">
                      {l.details || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
