import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Inbox,
  MessageSquare,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { ModalDialog } from '../ui/Primitives';
import {
  capitalize,
  formatCompactDateTime,
  getInitials,
  type AdminOverviewPayload,
  type AdminTicketRow,
} from './adminTypes';

type TicketFilter = 'all' | 'open' | 'in_progress' | 'resolved' | 'closed';
type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

const FILTER_TABS: Array<{ value: TicketFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

const STATUS_OPTIONS: Array<{ value: TicketStatus; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

function statusStyle(status: string): {
  bg: string;
  text: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case 'open':
      return {
        bg: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200/80 dark:border-sky-900/70',
        text: 'text-sky-700 dark:text-sky-300',
        dot: 'bg-sky-500',
        label: 'Open',
      };
    case 'in_progress':
      return {
        bg: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900/70',
        text: 'text-amber-700 dark:text-amber-300',
        dot: 'bg-amber-500',
        label: 'In Progress',
      };
    case 'resolved':
      return {
        bg: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900/70',
        text: 'text-emerald-700 dark:text-emerald-300',
        dot: 'bg-emerald-500',
        label: 'Resolved',
      };
    case 'closed':
    default:
      return {
        bg: 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700',
        text: 'text-slate-600 dark:text-slate-300',
        dot: 'bg-slate-400',
        label: capitalize(status || 'closed'),
      };
  }
}

function priorityStyle(priority: string): string {
  switch ((priority || '').toLowerCase()) {
    case 'urgent':
    case 'high':
      return 'text-red-600 dark:text-red-400';
    case 'medium':
      return 'text-amber-600 dark:text-amber-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

function isAdminReply(msg: { sender: string; role: string }): boolean {
  const role = (msg.role || '').toLowerCase();
  if (role === 'super_admin' || role === 'admin' || role === 'support' || role === 'platform') {
    return true;
  }
  const sender = (msg.sender || '').toLowerCase();
  return (
    sender.includes('enterprise support') ||
    sender.includes('rasoios') ||
    sender.includes('restocraft')
  );
}

export function AdminInboxTab({ tickets }: { tickets: AdminTicketRow[] }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [ticketFilter, setTicketFilter] = useState<TicketFilter>('all');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [pendingStatusIds, setPendingStatusIds] = useState<Record<number, boolean>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  // Resolve / Close note modal state (messages are ONLY allowed on resolve or close)
  const [noteModal, setNoteModal] = useState<{
    ticket: AdminTicketRow;
    targetStatus: 'resolved' | 'closed';
  } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteError, setNoteError] = useState('');

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: number;
      status: TicketStatus;
      note?: string;
    }) =>
      apiFetch<AdminTicketRow>(`/api/super-admin/tickets/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(note && note.trim() ? { note: note.trim() } : {}),
        }),
      }),
    onMutate: async ({ id, status, note }) => {
      setPendingStatusIds((prev) => ({ ...prev, [id]: true }));
      await queryClient.cancelQueries({ queryKey: ['super-admin-overview'] });
      const previous = queryClient.getQueryData<AdminOverviewPayload>(['super-admin-overview']);
      queryClient.setQueryData<AdminOverviewPayload>(['super-admin-overview'], (old) => {
        if (!old) return old;
        const nextTickets = old.tickets.map((t) => {
          if (t.id !== id) return t;
          const nextMessages =
            note && note.trim()
              ? [
                  ...(t.messagesJson || []),
                  {
                    sender: 'Support Admin',
                    role: 'super_admin',
                    text: note.trim(),
                    at: new Date().toISOString(),
                  },
                ]
              : t.messagesJson || [];
          return {
            ...t,
            status,
            messagesJson: nextMessages,
            updatedAt: new Date().toISOString(),
          };
        });
        const openSupportTickets = nextTickets.filter(
          (t) => t.status === 'open' || t.status === 'in_progress'
        ).length;
        return {
          ...old,
          tickets: nextTickets,
          summary: {
            ...old.summary,
            openSupportTickets,
          },
        };
      });
      return { previous };
    },
    onSuccess: (updated, vars) => {
      // Sync server response (exact sender name/timestamp) into cache
      queryClient.setQueryData<AdminOverviewPayload>(['super-admin-overview'], (old) => {
        if (!old) return old;
        const nextTickets = old.tickets.map((t) =>
          t.id === vars.id
            ? {
                ...t,
                status: updated.status,
                messagesJson: updated.messagesJson || t.messagesJson,
                updatedAt: updated.updatedAt || t.updatedAt,
              }
            : t
        );
        return {
          ...old,
          tickets: nextTickets,
          summary: {
            ...old.summary,
            openSupportTickets: nextTickets.filter(
              (t) => t.status === 'open' || t.status === 'in_progress'
            ).length,
          },
        };
      });
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['support-ticket-detail'] });
      setNoteModal(null);
      setNoteText('');
      setNoteError('');
      addToast({
        type: 'success',
        title: `Ticket marked as ${statusStyle(vars.status).label}`,
      });
    },
    onError: (err: Error, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['super-admin-overview'], context.previous);
      }
      setNoteError(err.message);
      addToast({ type: 'error', title: err.message });
    },
    onSettled: (_d, _e, vars) => {
      setPendingStatusIds((prev) => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
    },
  });

  const deleteTicketMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/super-admin/tickets/${id}`, { method: 'DELETE' }),
    onMutate: (id) => setPendingDeleteId(id),
    onSuccess: () => {
      setConfirmDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['support-ticket-detail'] });
      addToast({ type: 'success', title: 'Ticket deleted' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
    onSettled: () => setPendingDeleteId(null),
  });

  const counts = useMemo(() => {
    const map: Record<TicketFilter, number> = {
      all: tickets.length,
      open: 0,
      in_progress: 0,
      resolved: 0,
      closed: 0,
    };
    for (const t of tickets) {
      if (t.status === 'open') map.open++;
      else if (t.status === 'in_progress') map.in_progress++;
      else if (t.status === 'resolved') map.resolved++;
      else if (t.status === 'closed') map.closed++;
    }
    return map;
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (ticketFilter !== 'all' && t.status !== ticketFilter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.tenantName.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.createdByName || '').toLowerCase().includes(q) ||
        (t.messagesJson || []).some(
          (m) =>
            (m.text || '').toLowerCase().includes(q) || (m.sender || '').toLowerCase().includes(q)
        )
      );
    });
  }, [tickets, ticketFilter, search]);

  function handleStatusSelect(ticket: AdminTicketRow, nextStatus: string) {
    const status = nextStatus as TicketStatus;
    if (status === ticket.status) return;
    if (status === 'resolved' || status === 'closed') {
      setNoteModal({ ticket, targetStatus: status });
      setNoteText('');
      setNoteError('');
      return;
    }
    statusMutation.mutate({ id: ticket.id, status });
  }

  function handleConfirmNoteStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!noteModal) return;
    setNoteError('');
    const trimmed = noteText.trim();
    if (trimmed.length === 1) {
      setNoteError('Please enter at least 2 characters or leave it blank.');
      return;
    }
    statusMutation.mutate({
      id: noteModal.ticket.id,
      status: noteModal.targetStatus,
      note: trimmed || undefined,
    });
  }

  return (
    <div className="space-y-4">
      {/* Toolbar: Search + Status Filter Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tickets, shops, or messages..."
            className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-400"
          />
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 overflow-x-auto no-scrollbar max-w-full">
          {FILTER_TABS.map((tab) => {
            const active = ticketFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setTicketFilter(tab.value)}
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                    active
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {counts[tab.value]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tickets List */}
      {filteredTickets.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl py-14 px-6 flex flex-col items-center justify-center text-center">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-3">
            <Inbox className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No support tickets found
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
            {ticketFilter !== 'all' || search.trim()
              ? 'Try clearing your search or switching to another status tab.'
              : 'New support requests from restaurant owners will appear here.'}
          </p>
          {(ticketFilter !== 'all' || search.trim()) && (
            <button
              type="button"
              onClick={() => {
                setTicketFilter('all');
                setSearch('');
              }}
              className="mt-4 h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredTickets.map((t) => {
            const st = statusStyle(t.status);
            const messages = t.messagesJson || [];
            const isExpanded = Boolean(expandedIds[t.id]);
            const hasOverflow = messages.length > 3;
            const visibleMessages =
              hasOverflow && !isExpanded ? messages.slice(messages.length - 3) : messages;
            const hiddenCount = hasOverflow && !isExpanded ? messages.length - 3 : 0;
            const isUpdatingStatus = Boolean(pendingStatusIds[t.id]);
            const isDeleting = pendingDeleteId === t.id;
            const isConfirmingDelete = confirmDeleteId === t.id;

            return (
              <article
                key={t.id}
                className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
              >
                {/* Ticket Header */}
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800/80 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center text-[11px] font-bold shrink-0">
                        {getInitials(t.tenantName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                          {t.subject}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {t.tenantName}
                          </span>
                          <span className="whitespace-nowrap">
                            · {capitalize(t.category || 'general')}
                          </span>
                          <span
                            className={`font-medium whitespace-nowrap ${priorityStyle(t.priority)}`}
                          >
                            · {capitalize(t.priority || 'medium')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Delete action with inline 2-step confirm */}
                    <div className="shrink-0">
                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/70 rounded-lg p-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-6 px-2 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => deleteTicketMutation.mutate(t.id)}
                            className="h-6 px-2 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-60"
                          >
                            {isDeleting ? '...' : 'Delete'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete ticket ${t.subject}`}
                          title="Delete ticket"
                          onClick={() => setConfirmDeleteId(t.id)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Status + Timestamp row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 pl-12">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${st.bg} ${st.text}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                      {st.label}
                    </span>
                    <div className="inline-flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 font-mono-num">
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <MessageSquare className="w-3 h-3" />
                        {messages.length}
                      </span>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3" />
                        {formatCompactDateTime(t.updatedAt || t.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Conversation Thread (Read-only; notes added only on Resolve / Close) */}
                {messages.length > 0 && (
                  <div className="px-4 sm:px-5 py-3.5 space-y-2.5 bg-slate-50/40 dark:bg-slate-950/20">
                    {hasOverflow && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => ({ ...prev, [t.id]: !isExpanded }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Show fewer messages</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>
                              Show {hiddenCount} earlier message{hiddenCount === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                      </button>
                    )}

                    <div className="space-y-2">
                      {visibleMessages.map((m, i) => {
                        const adminMsg = isAdminReply(m);
                        return (
                          <div
                            key={`${t.id}-${i}`}
                            className={`flex flex-col ${adminMsg ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                                adminMsg
                                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-br-md'
                                  : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 rounded-bl-md'
                              }`}
                            >
                              <div
                                className={`flex items-center justify-between gap-3 text-[10px] mb-1 ${
                                  adminMsg
                                    ? 'text-slate-300 dark:text-slate-500'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <span className="font-semibold truncate">{m.sender}</span>
                                {m.at && (
                                  <span className="font-mono-num shrink-0">
                                    {formatCompactDateTime(m.at)}
                                  </span>
                                )}
                              </div>
                              <p className="whitespace-pre-wrap break-words">{m.text}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Status Action Footer (All status changes including Resolve/Close happen via selector) */}
                <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-[#111827] flex items-center justify-between gap-2.5">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    Status
                  </span>
                  <CustomSelect
                    ariaLabel="Update ticket status"
                    size="sm"
                    disabled={isUpdatingStatus}
                    value={t.status}
                    onChange={(val) => handleStatusSelect(t, val)}
                    className="w-36 sm:w-40"
                    options={STATUS_OPTIONS}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Resolve / Close Note Modal */}
      <ModalDialog
        open={Boolean(noteModal)}
        onClose={() => {
          if (statusMutation.isPending) return;
          setNoteModal(null);
          setNoteText('');
          setNoteError('');
        }}
        title={noteModal?.targetStatus === 'resolved' ? 'Resolve Ticket' : 'Close Ticket'}
        subtitle={
          noteModal ? `${noteModal.ticket.subject} · ${noteModal.ticket.tenantName}` : undefined
        }
        maxWidth="max-w-md"
      >
        {noteModal && (
          <form onSubmit={handleConfirmNoteStatus} noValidate className="space-y-4">
            {noteError && (
              <div
                role="alert"
                className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {noteError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {noteModal.targetStatus === 'resolved'
                  ? 'Resolution note (optional)'
                  : 'Closing note (optional)'}
              </label>
              <textarea
                rows={4}
                autoFocus
                maxLength={1000}
                value={noteText}
                onChange={(e) => {
                  setNoteText(e.target.value);
                  if (noteError) setNoteError('');
                }}
                placeholder={
                  noteModal.targetStatus === 'resolved'
                    ? 'Explain how this issue was resolved for the shop owner...'
                    : 'Share why this ticket is being closed...'
                }
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500 resize-none"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                <span>Visible to the shop owner in their support ticket.</span>
                <span className="font-mono-num">{noteText.length}/1000</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => {
                  setNoteModal(null);
                  setNoteText('');
                  setNoteError('');
                }}
                className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={statusMutation.isPending}
                className={`inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg text-white text-xs font-semibold disabled:opacity-50 transition-colors ${
                  noteModal.targetStatus === 'resolved'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900'
                }`}
              >
                {noteModal.targetStatus === 'resolved' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{statusMutation.isPending ? 'Saving...' : 'Mark Resolved'}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{statusMutation.isPending ? 'Closing...' : 'Close Ticket'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
