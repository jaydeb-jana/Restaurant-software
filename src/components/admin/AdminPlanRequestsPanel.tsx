import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  QrCode,
  Save,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog, SkeletonBlock } from '../ui/Primitives';
import { formatInr } from './adminTypes';

export interface AdminPlanRequestRow {
  id: number;
  tenantId: number;
  tenantName: string;
  requestedByEmail: string;
  planId: number;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  durationDays: number;
  upiId: string;
  screenshotUrl: string;
  utrNumber: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminPlanRequestsResponse {
  upiId: string;
  payeeName: string;
  pendingCount: number;
  requests: AdminPlanRequestRow[];
}

function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminPlanRequestsPanel() {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [upiError, setUpiError] = useState('');

  const [previewReq, setPreviewReq] = useState<AdminPlanRequestRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminPlanRequestRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const { data, isLoading } = useQuery<AdminPlanRequestsResponse>({
    queryKey: ['super-admin-plan-requests'],
    queryFn: () => apiFetch('/api/super-admin/plan-requests'),
  });

  useEffect(() => {
    if (!data) return;
    setUpiId(data.upiId || '');
    setPayeeName(data.payeeName || 'RestoCraft');
  }, [data?.upiId, data?.payeeName]);

  const saveUpiMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/super-admin/plan-upi', {
        method: 'PATCH',
        body: JSON.stringify({
          upiId: upiId.trim(),
          payeeName: payeeName.trim() || 'RestoCraft',
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-plan-requests'] });
      queryClient.invalidateQueries({ queryKey: ['plan-requests'] });
      queryClient.invalidateQueries({ queryKey: ['plan-upi-qr'] });
      setUpiError('');
      addToast({
        type: 'success',
        title: 'UPI ID saved',
        description: 'All plan payment QR codes will now use this UPI ID.',
      });
    },
    onError: (err: Error) => {
      setUpiError(err.message);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (requestId: number) =>
      apiFetch<{ ok: boolean; mode: 'activated' | 'queued' }>(
        `/api/super-admin/plan-requests/${requestId}/approve`,
        { method: 'POST', body: JSON.stringify({}) }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-plan-requests'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      addToast({
        type: 'success',
        title: res.mode === 'queued' ? 'Approved & added to Queue' : 'Approved & plan activated',
        description:
          res.mode === 'queued'
            ? 'Shop already has an active plan — this plan is queued next.'
            : 'The requested plan is now active for the shop.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: err.message });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, adminNote }: { id: number; adminNote: string }) =>
      apiFetch(`/api/super-admin/plan-requests/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ adminNote }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-plan-requests'] });
      setRejectTarget(null);
      setRejectNote('');
      addToast({
        type: 'info',
        title: 'Request rejected',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: err.message });
    },
  });

  const allRequests = data?.requests ?? [];
  const filtered = allRequests.filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter
  );

  const counts = {
    pending: allRequests.filter((r) => r.status === 'pending').length,
    approved: allRequests.filter((r) => r.status === 'approved').length,
    rejected: allRequests.filter((r) => r.status === 'rejected').length,
    all: allRequests.length,
  };

  return (
    <div className="space-y-5">
      {/* Platform UPI Settings Card */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <QrCode className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight">
              Platform UPI Payment Settings
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Shop owners scan the QR code generated from this UPI ID when requesting a plan.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-3">
          {upiError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {upiError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setUpiError('');
              saveUpiMutation.mutate();
            }}
            className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3.5 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                UPI ID
              </label>
              <input
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="yourname@okaxis"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-400 transition-colors"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                Payee Name
              </label>
              <input
                type="text"
                required
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="RestoCraft"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-400 transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={saveUpiMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap disabled:opacity-60 shadow-xs transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveUpiMutation.isPending ? 'Saving...' : 'Save UPI'}</span>
            </button>
          </form>
        </div>
      </section>

      {/* Segmented Status Filter Bar */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/65 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
        {(
          [
            { id: 'pending', label: 'Pending' },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-num leading-none ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-300/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Requests List */}
      <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        {isLoading ? (
          <div className="p-5">
            <SkeletonBlock rows={3} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No {statusFilter === 'all' ? '' : statusFilter} plan requests found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filtered.map((req) => (
              <div
                key={req.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  {req.screenshotUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewReq(req)}
                      className="relative group w-16 h-16 rounded-xl overflow-hidden border border-slate-200/90 dark:border-slate-700 bg-slate-50 shadow-xs shrink-0"
                      title="Click to inspect screenshot"
                    >
                      <img
                        src={req.screenshotUrl}
                        alt={`Payment proof for ${req.tenantName}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute inset-0 bg-slate-950/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                        <Eye className="w-4 h-4" />
                      </span>
                    </button>
                  )}

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {req.tenantName || `Shop #${req.tenantId}`}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        {req.planName}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 text-[11px] font-mono-num font-semibold text-slate-700 dark:text-slate-300 capitalize">
                        {formatInr(req.amountInr)} · {req.billingCycle} ({req.durationDays}d)
                      </span>
                    </div>

                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{req.requestedByEmail}</span>
                      <span>·</span>
                      <span className="font-mono-num">{formatDateTime(req.createdAt)}</span>
                      {req.utrNumber && (
                        <>
                          <span>·</span>
                          <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                            UTR: {req.utrNumber}
                          </span>
                        </>
                      )}
                    </div>

                    {(req.note || req.adminNote) && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                        {req.note && <div>User note: {req.note}</div>}
                        {req.adminNote && (
                          <div className="text-slate-500 dark:text-slate-400">
                            Admin note: {req.adminNote}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0 pl-[76px] lg:pl-0">
                  {req.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        disabled={approveMutation.isPending}
                        onClick={() => approveMutation.mutate(req.id)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={rejectMutation.isPending}
                        onClick={() => {
                          setRejectTarget(req);
                          setRejectNote('');
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 text-red-700 dark:text-red-300 text-xs font-semibold disabled:opacity-60 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </>
                  ) : req.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-semibold">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejected</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Screenshot Preview Modal */}
      <ModalDialog
        open={Boolean(previewReq)}
        onClose={() => setPreviewReq(null)}
        title={previewReq ? `Payment Proof · ${previewReq.tenantName}` : 'Payment Proof'}
        subtitle={
          previewReq
            ? `${previewReq.planName} · ${formatInr(previewReq.amountInr)} (${previewReq.billingCycle})`
            : undefined
        }
        maxWidth="max-w-lg"
      >
        {previewReq && (
          <div className="space-y-3">
            <img
              src={previewReq.screenshotUrl}
              alt="Payment screenshot"
              className="w-full max-h-[65vh] object-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
            />
            {previewReq.utrNumber && (
              <div className="text-xs font-mono-num text-slate-600 dark:text-slate-300 text-center">
                UTR / Transaction ID: <strong>{previewReq.utrNumber}</strong>
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Reject Reason Modal */}
      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Plan Request"
        subtitle={
          rejectTarget
            ? `${rejectTarget.tenantName} · ${rejectTarget.planName} (${formatInr(rejectTarget.amountInr)})`
            : undefined
        }
        maxWidth="max-w-sm"
      >
        {rejectTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rejectMutation.mutate({ id: rejectTarget.id, adminNote: rejectNote.trim() });
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="e.g. Payment screenshot unclear or not received"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rejectMutation.isPending}
                className="h-8 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {rejectMutation.isPending ? 'Rejecting...' : 'Reject Request'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
