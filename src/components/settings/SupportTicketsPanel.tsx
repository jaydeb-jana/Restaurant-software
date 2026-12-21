import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Headphones,
  LifeBuoy,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { EmptyState, ModalDialog, SkeletonBlock } from '../ui/Primitives';

export interface SupportTicketMessage {
  sender: string;
  role: string;
  text: string;
  at: string;
}

export interface SupportTicket {
  id: number;
  subject: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent' | string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | string;
  createdByName: string;
  messagesJson: SupportTicketMessage[];
  createdAt: string;
  updatedAt?: string;
}

const SUPPORT_CATEGORIES = [
  { value: 'Technical', label: 'Technical' },
  { value: 'Billing', label: 'Billing & Plan' },
  { value: 'POS Hardware', label: 'POS Hardware' },
  { value: 'Menu Setup', label: 'Menu Setup' },
  { value: 'Feature Request', label: 'Feature Request' },
] as const;

type SupportCategoryValue = (typeof SUPPORT_CATEGORIES)[number]['value'];

const SUPPORT_PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
] as const;

type SupportPriorityValue = (typeof SUPPORT_PRIORITIES)[number]['value'];

export const SUPPORT_CONTACTS = {
  supportEmail: 'support@restocraft.in',
  salesEmail: 'sales@restocraft.in',
  phoneDisplay: '+91 80 4128 9900',
  phoneHref: 'tel:+918041289900',
  hours: 'Monday – Saturday · 9:00 AM to 9:00 PM IST',
  responseSla: 'Under 4 business hours',
  address: '100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
};

function formatTicketCode(id: number): string {
  return `#TCK-${String(id).padStart(4, '0')}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getStatusMeta(status: string): {
  label: string;
  textClass: string;
  bgClass: string;
  dotClass: string;
} {
  switch (status) {
    case 'in_progress':
      return {
        label: 'In Progress',
        textClass: 'text-sky-700 dark:text-sky-300',
        bgClass: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70',
        dotClass: 'bg-sky-600',
      };
    case 'resolved':
      return {
        label: 'Resolved',
        textClass: 'text-emerald-700 dark:text-emerald-300',
        bgClass: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70',
        dotClass: 'bg-emerald-600',
      };
    case 'closed':
      return {
        label: 'Closed',
        textClass: 'text-stone-600 dark:text-stone-400',
        bgClass: 'bg-stone-100 dark:bg-stone-800/70 border-stone-200 dark:border-stone-700',
        dotClass: 'bg-stone-500',
      };
    default:
      return {
        label: 'Open',
        textClass: 'text-amber-800 dark:text-amber-300',
        bgClass: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70',
        dotClass: 'bg-amber-600',
      };
  }
}

function getPriorityLabel(priority: string): string {
  switch (priority) {
    case 'urgent':
      return 'Urgent';
    case 'high':
      return 'High';
    case 'low':
      return 'Low';
    default:
      return 'Medium';
  }
}

export function SupportTicketsPanel({
  tenantId,
  tickets,
  ticketsLoading,
  selectedTicketId,
  onSelectTicket,
}: {
  tenantId?: number;
  tickets: SupportTicket[];
  ticketsLoading: boolean;
  selectedTicketId: number | null;
  onSelectTicket: (ticketId: number | null) => void;
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  // Filters & tracking search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Create ticket modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportCategoryValue>('Technical');
  const [priority, setPriority] = useState<SupportPriorityValue>('medium');
  const [message, setMessage] = useState('');
  const [createError, setCreateError] = useState('');

  // Delete confirmation modal state
  const [ticketToDelete, setTicketToDelete] = useState<SupportTicket | null>(null);

  // Copy feedback state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Fetch ticket detail when opened
  const {
    data: detailTicket,
    isLoading: detailLoading,
    error: detailError,
  } = useQuery<SupportTicket>({
    queryKey: ['support-ticket-detail', tenantId, selectedTicketId],
    queryFn: () => apiFetch(`/api/support/${selectedTicketId}`),
    enabled: Boolean(tenantId && selectedTicketId),
  });

  const activeTicket =
    detailTicket ||
    (selectedTicketId ? tickets.find((t) => t.id === selectedTicketId) || null : null);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const numericQ = q.replace(/^#?tck-?0*/i, '').replace(/^#/, '').trim();
    return tickets.filter((t) => {
      if (statusFilter === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') {
        return false;
      }
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'resolved' &&
        t.status !== statusFilter
      ) {
        return false;
      }
      if (categoryFilter !== 'all' && t.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const code = formatTicketCode(t.id).toLowerCase();
      return (
        code.includes(q) ||
        String(t.id) === numericQ ||
        t.subject.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, statusFilter, categoryFilter]);

  function invalidateSupportCaches(ticketId?: number) {
    queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    if (ticketId) {
      queryClient.invalidateQueries({ queryKey: ['support-ticket-detail', tenantId, ticketId] });
    }
  }

  const createTicketMutation = useMutation({
    mutationFn: (payload: {
      subject: string;
      category: SupportCategoryValue;
      priority: SupportPriorityValue;
      message: string;
    }) =>
      apiFetch<SupportTicket>('/api/support', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      invalidateSupportCaches(created.id);
      setCreateOpen(false);
      setSubject('');
      setCategory('Technical');
      setPriority('medium');
      setMessage('');
      setCreateError('');
      addToast({
        type: 'success',
        title: `Ticket ${formatTicketCode(created.id)} submitted`,
      });
    },
    onError: (err: Error) => {
      setCreateError(err.message || 'Could not submit ticket.');
      addToast({ type: 'error', title: 'Submission failed', description: err.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ ok: boolean; id: number }>(`/api/support/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      setTicketToDelete(null);
      if (selectedTicketId === res.id) {
        onSelectTicket(null);
      }
      queryClient.removeQueries({ queryKey: ['support-ticket-detail', tenantId, res.id] });
      invalidateSupportCaches();
      addToast({ type: 'success', title: `Ticket ${formatTicketCode(res.id)} deleted` });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Delete failed', description: err.message });
    },
  });

  async function handleCopy(value: string, key: string, label: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const temp = document.createElement('textarea');
        temp.value = value;
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
      addToast({ type: 'success', title: `${label} copied` });
    } catch {
      addToast({ type: 'error', title: 'Copy failed' });
    }
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    if (trimmedSubject.length < 4) {
      setCreateError('Subject must be at least 4 characters.');
      return;
    }
    if (trimmedMessage.length < 4) {
      setCreateError('Please describe your issue in at least 4 characters.');
      return;
    }
    createTicketMutation.mutate({
      subject: trimmedSubject,
      category,
      priority,
      message: trimmedMessage,
    });
  }

  const contactCard = (
    <aside
      data-testid="support-contact-card"
      className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Headphones className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Support Contact Details
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Direct help desk for your restaurant
          </p>
        </div>
      </div>

      <div className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
        <div className="px-5 py-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Mail className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Support Email
              </div>
              <a
                href={`mailto:${SUPPORT_CONTACTS.supportEmail}`}
                className="font-semibold text-stone-900 dark:text-stone-100 hover:text-amber-700 dark:hover:text-amber-400 hover:underline break-all"
              >
                {SUPPORT_CONTACTS.supportEmail}
              </a>
            </div>
          </div>
          <button
            type="button"
            aria-label="Copy support email"
            onClick={() => handleCopy(SUPPORT_CONTACTS.supportEmail, 'support-email', 'Support email')}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
          >
            {copiedKey === 'support-email' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="px-5 py-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Mail className="w-4 h-4 text-stone-500 dark:text-stone-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Billing &amp; Sales Email
              </div>
              <a
                href={`mailto:${SUPPORT_CONTACTS.salesEmail}`}
                className="font-semibold text-stone-900 dark:text-stone-100 hover:text-amber-700 dark:hover:text-amber-400 hover:underline break-all"
              >
                {SUPPORT_CONTACTS.salesEmail}
              </a>
            </div>
          </div>
          <button
            type="button"
            aria-label="Copy sales email"
            onClick={() => handleCopy(SUPPORT_CONTACTS.salesEmail, 'sales-email', 'Sales email')}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
          >
            {copiedKey === 'sales-email' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="px-5 py-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Phone className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Help Desk Phone
              </div>
              <a
                href={SUPPORT_CONTACTS.phoneHref}
                className="font-mono-num font-semibold text-stone-900 dark:text-stone-100 hover:text-amber-700 dark:hover:text-amber-400 hover:underline"
              >
                {SUPPORT_CONTACTS.phoneDisplay}
              </a>
            </div>
          </div>
          <button
            type="button"
            aria-label="Copy phone number"
            onClick={() => handleCopy(SUPPORT_CONTACTS.phoneDisplay, 'support-phone', 'Phone number')}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0"
          >
            {copiedKey === 'support-phone' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="px-5 py-3.5 flex items-start gap-2.5">
          <Clock className="w-4 h-4 text-stone-500 dark:text-stone-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Support Hours &amp; Response Time
            </div>
            <div className="font-medium text-stone-800 dark:text-stone-200 mt-0.5">
              {SUPPORT_CONTACTS.hours}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
              Typical response: {SUPPORT_CONTACTS.responseSla}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 flex items-start gap-2.5">
          <MapPin className="w-4 h-4 text-stone-500 dark:text-stone-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Office Address
            </div>
            <div className="font-medium text-stone-800 dark:text-stone-200 mt-0.5 leading-relaxed">
              {SUPPORT_CONTACTS.address}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );

  // ---------- OPENED TICKET VIEW (SIMPLE, READ-ONLY) ----------
  if (selectedTicketId) {
    const statusMeta = activeTicket ? getStatusMeta(activeTicket.status) : null;
    const allMessages = activeTicket?.messagesJson || [];
    const initialMessage = allMessages[0] || null;
    const supportReplies = allMessages.filter((m) => m.role === 'super_admin');

    return (
      <div className="max-w-2xl space-y-4" data-testid="support-ticket-detail-view">
        <div>
          <button
            type="button"
            data-testid="back-to-tickets-btn"
            onClick={() => onSelectTicket(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Tickets</span>
          </button>
        </div>

        {detailLoading && !activeTicket ? (
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-6">
            <SkeletonBlock rows={3} />
          </div>
        ) : !activeTicket || detailError ? (
          <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-6">
            <EmptyState
              title="Ticket not found"
              description="This ticket may have been deleted."
              action={
                <button
                  type="button"
                  onClick={() => onSelectTicket(null)}
                  className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Back to Tickets
                </button>
              }
            />
          </div>
        ) : (
          <section className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
            {/* Simple Ticket Header */}
            <div className="p-5 border-b border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-num text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {formatTicketCode(activeTicket.id)}
                </span>
                {statusMeta && (
                  <span
                    data-testid="detail-ticket-status"
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.bgClass} ${statusMeta.textClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                    {statusMeta.label}
                  </span>
                )}
              </div>

              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 break-words">
                {activeTicket.subject}
              </h2>

              <p className="text-xs text-stone-500 dark:text-stone-400">
                {activeTicket.category} · {getPriorityLabel(activeTicket.priority)} ·{' '}
                {formatShortDate(activeTicket.createdAt)}
              </p>
            </div>

            {/* Submitted Message */}
            {initialMessage && (
              <div className="p-5 border-b border-stone-200/80 dark:border-stone-800 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  Your Message
                </div>
                <p className="text-sm text-stone-800 dark:text-stone-200 whitespace-pre-wrap break-words leading-relaxed">
                  {initialMessage.text}
                </p>
              </div>
            )}

            {/* Support Team Replies (Read-Only) */}
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Support Team Reply</span>
              </div>

              {supportReplies.length === 0 ? (
                <p className="text-sm text-stone-500 dark:text-stone-400">
                  No reply from the support team yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {supportReplies.map((reply, idx) => (
                    <div
                      key={`${idx}-${reply.at}`}
                      data-testid={`support-reply-${idx}`}
                      className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25 p-4 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-amber-900 dark:text-amber-200">
                          {reply.sender}
                        </span>
                        <span className="font-mono-num text-[11px] text-stone-500 dark:text-stone-400">
                          {formatDateTime(reply.at)}
                        </span>
                      </div>
                      <p className="text-sm text-stone-800 dark:text-stone-100 whitespace-pre-wrap break-words leading-relaxed">
                        {reply.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ---------- SUPPORT TICKET LIST + CONTACT DETAILS VIEW ----------
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" data-testid="support-center-view">
      {/* Ticket List Column */}
      <section className="lg:col-span-8 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden min-w-0">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
              Support Tickets
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Submit requests, track tickets, and check replies from our team
            </p>
          </div>
          <button
            type="button"
            data-testid="raise-ticket-btn"
            onClick={() => {
              setCreateError('');
              setCreateOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Raise Ticket</span>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="support-search-input"
              aria-label="Track ticket by ID, subject, or category"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Track by #TCK-ID or subject..."
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-600/15"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
            <div className="sm:w-36">
              <CustomSelect
                ariaLabel="Filter tickets by status"
                size="sm"
                value={statusFilter}
                onChange={(val) => setStatusFilter(val)}
                options={[
                  { value: 'all', label: 'All Status' },
                  { value: 'open', label: 'Open' },
                  { value: 'in_progress', label: 'In Progress' },
                  { value: 'resolved', label: 'Resolved / Closed' },
                ]}
              />
            </div>
            <div className="sm:w-40">
              <CustomSelect
                ariaLabel="Filter tickets by category"
                size="sm"
                value={categoryFilter}
                onChange={(val) => setCategoryFilter(val)}
                options={[
                  { value: 'all', label: 'All Categories' },
                  ...SUPPORT_CATEGORIES,
                ]}
              />
            </div>
          </div>
        </div>

        {/* Ticket Rows */}
        {ticketsLoading ? (
          <div className="p-5">
            <SkeletonBlock rows={3} />
          </div>
        ) : tickets.length === 0 ? (
          <EmptyState
            title="No support tickets yet"
            description="Need help with POS billing, thermal printers, or your account? Raise a ticket."
            action={
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>Raise Ticket</span>
              </button>
            }
          />
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            title="No matching tickets found"
            description="Try clearing your search or changing filters."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setCategoryFilter('all');
                }}
                className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                Reset Filters
              </button>
            }
          />
        ) : (
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {filteredTickets.map((t) => {
              const statusMeta = getStatusMeta(t.status);
              const supportReplied = (t.messagesJson || []).some(
                (m) => m.role === 'super_admin'
              );

              return (
                <article
                  key={t.id}
                  data-testid={`support-ticket-row-${t.id}`}
                  className="p-4 sm:p-5 hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors flex items-start justify-between gap-3"
                >
                  <button
                    type="button"
                    data-testid={`open-ticket-btn-${t.id}`}
                    onClick={() => onSelectTicket(t.id)}
                    className="text-left min-w-0 flex-1 space-y-1.5 cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-xs font-bold text-stone-500 dark:text-stone-400">
                        {formatTicketCode(t.id)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.bgClass} ${statusMeta.textClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                        {statusMeta.label}
                      </span>
                      {supportReplied && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                          <ShieldCheck className="w-3 h-3" />
                          Support replied
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors break-words">
                      {t.subject}
                    </h3>

                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {t.category} · {getPriorityLabel(t.priority)} ·{' '}
                      <span className="font-mono-num">
                        {formatShortDate(t.updatedAt || t.createdAt)}
                      </span>
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <button
                      type="button"
                      aria-label={`Open ticket ${formatTicketCode(t.id)}`}
                      onClick={() => onSelectTicket(t.id)}
                      className="p-1.5 rounded-lg text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ticket ${formatTicketCode(t.id)}`}
                      data-testid={`delete-ticket-btn-${t.id}`}
                      onClick={() => setTicketToDelete(t)}
                      className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-stone-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Contact Details Sidebar */}
      <div className="lg:col-span-4">{contactCard}</div>

      {/* Raise Support Ticket Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => {
          if (!createTicketMutation.isPending) setCreateOpen(false);
        }}
        title="Raise Support Ticket"
        subtitle="Submit your issue and check back here for the support team’s reply."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {createError}
            </div>
          )}

          <div>
            <label
              htmlFor="support-ticket-subject"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Subject
            </label>
            <input
              id="support-ticket-subject"
              data-testid="ticket-subject-input"
              type="text"
              required
              minLength={4}
              maxLength={160}
              placeholder="e.g., Thermal printer receipt alignment issue"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                if (createError) setCreateError('');
              }}
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-600/15"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Category
              </label>
              <CustomSelect
                ariaLabel="Support ticket category"
                value={category}
                onChange={(val) => setCategory(val as SupportCategoryValue)}
                options={[...SUPPORT_CATEGORIES]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                Priority
              </label>
              <CustomSelect
                ariaLabel="Support ticket priority"
                value={priority}
                onChange={(val) => setPriority(val as SupportPriorityValue)}
                options={[...SUPPORT_PRIORITIES]}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="support-ticket-details"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
            >
              Issue Description
            </label>
            <textarea
              id="support-ticket-details"
              data-testid="ticket-message-input"
              required
              minLength={4}
              maxLength={2000}
              rows={4}
              placeholder="Describe the issue..."
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (createError) setCreateError('');
              }}
              className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:border-amber-700 focus:ring-2 focus:ring-amber-600/15"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={createTicketMutation.isPending}
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="submit-ticket-btn"
              disabled={createTicketMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {createTicketMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{createTicketMutation.isPending ? 'Submitting...' : 'Submit Ticket'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(ticketToDelete)}
        onClose={() => {
          if (!deleteMutation.isPending) setTicketToDelete(null);
        }}
        title="Delete Support Ticket"
        subtitle="This action cannot be undone."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Delete{' '}
            <strong className="font-mono-num text-stone-900 dark:text-stone-100">
              {ticketToDelete ? formatTicketCode(ticketToDelete.id) : ''}
            </strong>{' '}
            — <span className="font-medium text-stone-900 dark:text-stone-100">{ticketToDelete?.subject}</span>?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => setTicketToDelete(null)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="confirm-delete-ticket-btn"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (ticketToDelete) deleteMutation.mutate(ticketToDelete.id);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{deleteMutation.isPending ? 'Deleting...' : 'Delete'}</span>
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
