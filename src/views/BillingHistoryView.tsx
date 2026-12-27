import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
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

export function BillingHistoryView() {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [previewScreenshot, setPreviewScreenshot] = useState<string | null>(null);

  const { data, isLoading } = useQuery<PlanRequestsResponse>({
    queryKey: ['plan-requests'],
    queryFn: () => apiFetch<PlanRequestsResponse>('/api/plan/requests'),
  });

  const requests = data?.requests ?? [];

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const r of requests) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'approved') approved += 1;
      else if (r.status === 'rejected') rejected += 1;
    }
    return { all: requests.length, pending, approved, rejected };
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Plan &amp; Billing</span>
          </Link>
        }
      />

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'All', count: counts.all },
            { id: 'pending', label: 'Pending', count: counts.pending },
            { id: 'approved', label: 'Approved', count: counts.approved },
            { id: 'rejected', label: 'Rejected', count: counts.rejected },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? 'bg-amber-700 border-amber-700 text-white shadow-xs'
                  : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/70'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono-num ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* History List */}
      {isLoading ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8 text-center text-xs text-stone-500">
          Loading billing history...
        </div>
      ) : filteredRequests.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filter === 'all' ? 'No billing history yet' : `No ${filter} payments`}
          description={
            filter === 'all'
              ? 'Your subscription UPI payment submissions and approvals will appear here.'
              : 'Try switching the filter above to view other payment submissions.'
          }
        />
      ) : (
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.04)]">
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  {req.screenshotUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewScreenshot(req.screenshotUrl)}
                      className="w-12 h-12 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-700 shrink-0 hover:opacity-85 transition-opacity"
                      title="View uploaded screenshot"
                    >
                      <img
                        src={req.screenshotUrl}
                        alt="Payment screenshot"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-12 h-12 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 flex items-center justify-center shrink-0 text-stone-400">
                      <Receipt className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {req.planName}
                      </span>
                      <span className="text-xs font-mono-num font-bold text-amber-700 dark:text-amber-400">
                        ₹{req.amountInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[11px] text-stone-500 capitalize">
                        · {req.billingCycle} ({req.durationDays}d)
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>Submitted: {formatDateTime(req.createdAt)}</span>
                      {req.reviewedAt && <span>· Reviewed: {formatDateTime(req.reviewedAt)}</span>}
                      {req.utrNumber && <span>· UTR: {req.utrNumber}</span>}
                    </div>
                    {(req.note || req.adminNote) && (
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        {req.note ? `Note: ${req.note}` : ''}
                        {req.note && req.adminNote ? ' · ' : ''}
                        {req.adminNote ? `Admin: ${req.adminNote}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 self-start sm:self-center">
                  {req.status === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending</span>
                    </span>
                  ) : req.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejected</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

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
