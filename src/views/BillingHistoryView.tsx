import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Receipt,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { PageHeader, EmptyState, ModalDialog } from '../components/ui/Primitives';

interface PlanRequestItem {
  id: number;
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

interface PlanRequestsResponse {
  upiId: string;
  payeeName: string;
  requests: PlanRequestItem[];
}

type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPendingExpiryHint(createdAtIso: string): string {
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return '';
  const expiresMs = createdMs + 7 * 86_400_000;
  const remainingMs = expiresMs - Date.now();
  if (remainingMs <= 0) return 'Auto-rejecting soon';
  const daysLeft = Math.ceil(remainingMs / 86_400_000);
  return daysLeft <= 1 ? 'Auto-rejects within 24h' : `Auto-rejects in ${daysLeft}d`;
}

function StatusBadge({ status }: { status: PlanRequestItem['status'] }) {
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-semibold">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>Pending</span>
      </span>
    );
  }
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Approved</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200/80 dark:border-red-800/60 text-red-700 dark:text-red-300 text-xs font-semibold">
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Rejected</span>
    </span>
  );
}

export function BillingHistoryView() {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [previewScreenshot, setPreviewScreenshot] = useState<string | null>(null);

  const { data, isLoading } = useQuery<PlanRequestsResponse>({
    queryKey: ['plan-requests'],
    queryFn: () => apiFetch<PlanRequestsResponse>('/api/plan/requests'),
  });

  const requests = data?.requests ?? [];

  const summary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let approvedTotalInr = 0;
    for (const r of requests) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'approved') {
        approved += 1;
        approvedTotalInr += r.amountInr || 0;
      } else if (r.status === 'rejected') rejected += 1;
    }
    return {
      all: requests.length,
      pending,
      approved,
      rejected,
      approvedTotalInr,
    };
  }, [requests]);

  const filteredRequests = useMemo(
    () => (filter === 'all' ? requests : requests.filter((r) => r.status === filter)),
    [requests, filter]
  );

  return (
    <div data-testid="billing-history-page" className="space-y-6">
      <PageHeader
        title="Billing History"
        description="Track all subscription payment submissions, UTR references, and approval statuses."
        actions={
          <Link
            to="/plan"
            data-testid="back-to-plan-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors shadow-[0_1px_2px_rgba(28,25,23,0.04)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Plan &amp; Billing</span>
          </Link>
        }
      />

      {/* Summary Strip */}
      <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.04)]">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-stone-200/70 dark:bg-stone-800">
          <div className="bg-white dark:bg-[#181F26] px-5 py-4">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Total Submissions
            </div>
            <div className="text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
              {summary.all}
            </div>
          </div>
          <div className="bg-white dark:bg-[#181F26] px-5 py-4">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Pending Review
            </div>
            <div className="text-xl font-bold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
              {summary.pending}
            </div>
          </div>
          <div className="bg-white dark:bg-[#181F26] px-5 py-4">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Approved Payments
            </div>
            <div className="text-xl font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
              {summary.approved}
            </div>
          </div>
          <div className="bg-white dark:bg-[#181F26] px-5 py-4">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Total Approved Amount
            </div>
            <div className="text-xl font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
              ₹{summary.approvedTotalInr.toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      </div>

      {/* Ledger Card */}
      <section className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.04)]">
        {/* Card Header with Segmented Tabs */}
        <div className="px-5 py-3.5 border-b border-stone-200/80 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Payment Submissions
            </h2>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              UPI QR payment proofs and verification history for your workspace.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter billing history"
            className="inline-flex p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 self-start sm:self-auto"
          >
            {(
              [
                { id: 'all', label: 'All', count: summary.all },
                { id: 'pending', label: 'Pending', count: summary.pending },
                { id: 'approved', label: 'Approved', count: summary.approved },
                { id: 'rejected', label: 'Rejected', count: summary.rejected },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="text-[10.5px] font-mono-num text-stone-400 dark:text-stone-500">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {isLoading ? (
          <div className="p-10 text-center text-xs text-stone-500">
            Loading billing history...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Receipt}
              title={filter === 'all' ? 'No billing history yet' : `No ${filter} payments`}
              description={
                filter === 'all'
                  ? 'Your subscription UPI payment submissions and approvals will appear here.'
                  : 'Try switching the filter tab above to view other payment submissions.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500 dark:text-stone-400">
                  <th className="py-3 px-5">Plan &amp; Cycle</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">UTR / Notes</th>
                  <th className="py-3 px-4">Proof</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                {filteredRequests.map((req) => (
                  <tr
                    key={req.id}
                    className="hover:bg-stone-50/60 dark:hover:bg-stone-900/25 transition-colors"
                  >
                    <td className="py-3.5 px-5 align-middle">
                      <div className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                        {req.planName}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 capitalize mt-0.5">
                        {req.billingCycle} · {req.durationDays} days
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      <div className="font-mono-num text-stone-700 dark:text-stone-300">
                        {formatDateTime(req.createdAt)}
                      </div>
                      {req.reviewedAt ? (
                        <div className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500 mt-0.5">
                          Reviewed {formatDateTime(req.reviewedAt)}
                        </div>
                      ) : req.status === 'pending' ? (
                        <div className="text-[11px] text-amber-700/85 dark:text-amber-400/85 mt-0.5">
                          {formatPendingExpiryHint(req.createdAt)}
                        </div>
                      ) : null}
                    </td>

                    <td className="py-3.5 px-4 align-middle max-w-[260px]">
                      {req.utrNumber ? (
                        <div className="font-mono-num font-medium text-stone-800 dark:text-stone-200 truncate">
                          UTR: {req.utrNumber}
                        </div>
                      ) : (
                        <span className="text-stone-400 dark:text-stone-500">—</span>
                      )}
                      {(req.note || req.adminNote) && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                          {req.adminNote ? `Admin: ${req.adminNote}` : req.note}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-middle">
                      {req.screenshotUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewScreenshot(req.screenshotUrl)}
                          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-semibold text-stone-700 dark:text-stone-200 transition-colors"
                        >
                          <img
                            src={req.screenshotUrl}
                            alt="Payment screenshot"
                            className="w-5 h-5 rounded object-cover border border-stone-200 dark:border-stone-700"
                          />
                          <Eye className="w-3 h-3 text-stone-500" />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="text-stone-400 dark:text-stone-500">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                      <span className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100">
                        ₹{req.amountInr.toLocaleString('en-IN')}
                      </span>
                    </td>

                    <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                      <StatusBadge status={req.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payment Screenshot Preview Modal */}
      <ModalDialog
        open={Boolean(previewScreenshot)}
        onClose={() => setPreviewScreenshot(null)}
        title="Payment Screenshot"
        maxWidth="max-w-lg"
      >
        {previewScreenshot && (
          <div className="flex justify-center">
            <img
              src={previewScreenshot}
              alt="Uploaded payment proof"
              className="max-h-[70vh] rounded-xl border border-stone-200 dark:border-stone-700 object-contain"
            />
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
