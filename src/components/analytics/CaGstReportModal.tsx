import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  Copy,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Mail,
  Share2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatInr } from '../../lib/restaurant-engine';
import {
  buildDashboardQueryParams,
  type DashboardDateRange,
} from '../../lib/date-range';
import {
  buildGstCaSummaryText,
  downloadGstCaCsv,
  downloadGstCaHtml,
  downloadGstCaJson,
  type GstCaReportPayload,
} from '../../lib/analytics-export';

interface CaGstReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  dateRange: DashboardDateRange;
  rangeLabel: string;
  activeTenantId: number | null;
  activeBranchId: number | null;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CaGstReportModal({
  isOpen,
  onClose,
  dateRange,
  rangeLabel,
  activeTenantId,
  activeBranchId,
  onNotify,
}: CaGstReportModalProps) {
  const [caEmail, setCaEmail] = useState('');
  const [copied, setCopied] = useState(false);

  const { data, isLoading, error } = useQuery<GstCaReportPayload>({
    queryKey: [
      'analytics-gst-report',
      activeTenantId,
      activeBranchId,
      dateRange.preset,
      dateRange.startDate,
      dateRange.endDate,
    ],
    enabled: isOpen,
    queryFn: () => {
      const params = buildDashboardQueryParams(dateRange, activeBranchId);
      return apiFetch(`/api/analytics/gst-report?${params.toString()}`);
    },
  });

  const summaryText = useMemo(
    () => (data ? buildGstCaSummaryText(data, rangeLabel) : ''),
    [data, rangeLabel]
  );

  const mailtoHref = useMemo(() => {
    if (!data) return '#';
    const recipient = caEmail.trim();
    const subject = encodeURIComponent(
      `GST Sales Report — ${data.business.name} (${rangeLabel})`
    );
    const body = encodeURIComponent(summaryText);
    return `mailto:${encodeURIComponent(recipient)}?subject=${subject}&body=${body}`;
  }, [caEmail, data, rangeLabel, summaryText]);

  if (!isOpen) return null;

  async function handleCopySummary() {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onNotify('CA GST summary copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not copy summary. Please try downloading the report.', 'error');
    }
  }

  async function handleShareSummary() {
    if (!summaryText || !data) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `GST Sales Report — ${data.business.name}`,
          text: summaryText,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await handleCopySummary();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ca-gst-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] bg-white dark:bg-[#141A21] rounded-t-3xl sm:rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200/80 dark:border-stone-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="ca-gst-modal-title"
              className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              CA / GST Filing Report
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Ready-to-share GSTR-1 &amp; 3B sales statement for your accountant · {rangeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CA GST report modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isLoading ? (
            <div className="py-12 text-center text-sm text-stone-500">
              Preparing GST filing register...
            </div>
          ) : error || !data ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {error instanceof Error
                  ? error.message
                  : 'Unable to load GST report data right now.'}
              </span>
            </div>
          ) : (
            <>
              {/* Business & GSTIN info */}
              <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 p-3.5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                    {data.business.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-mono-num text-[11px] font-semibold">
                    SAC {data.business.sacCode}
                  </span>
                </div>
                <div className="text-stone-600 dark:text-stone-400">
                  Branch: {data.business.branchName} · Tax Mode:{' '}
                  {data.business.taxInclusive ? 'GST Inclusive' : 'GST Exclusive'}
                </div>
                <div className="font-mono-num text-stone-700 dark:text-stone-300">
                  GSTIN:{' '}
                  {data.business.gstin ? (
                    <strong>{data.business.gstin}</strong>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Not added yet (update in Restaurant Settings before filing)
                    </span>
                  )}
                </div>
              </div>

              {/* Key GST KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-400">
                    Taxable Value
                  </div>
                  <div className="text-base font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-1">
                    {formatInr(data.summary.taxableValueInr)}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-400">
                    CGST + SGST
                  </div>
                  <div className="text-base font-bold font-mono-num text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatInr(data.summary.totalTaxInr)}
                  </div>
                  <div className="text-[10px] font-mono-num text-stone-500 mt-0.5">
                    {formatInr(data.summary.cgstInr)} + {formatInr(data.summary.sgstInr)}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3 col-span-2 sm:col-span-1">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-400">
                    Net Invoice Total
                  </div>
                  <div className="text-base font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-1">
                    {formatInr(data.summary.netInvoiceTotalInr)}
                  </div>
                  <div className="text-[10px] font-mono-num text-stone-500 mt-0.5">
                    {data.summary.totalInvoices} bills · {data.summary.cancelledInvoices} cancelled
                  </div>
                </div>
              </div>

              {/* Tax Slab Breakup */}
              {data.taxSlabBreakdown.length > 0 && (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 overflow-hidden">
                  <div className="px-3.5 py-2 bg-stone-50/80 dark:bg-stone-900/50 text-[11px] font-semibold uppercase tracking-wider text-stone-500 border-b border-stone-200/80 dark:border-stone-800">
                    Tax Slab Breakup
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="text-[10.5px] text-stone-500 border-b border-stone-100 dark:border-stone-800">
                          <th className="py-2 px-3 text-left">Slab</th>
                          <th className="py-2 px-2 text-right">Bills</th>
                          <th className="py-2 px-2 text-right">Taxable</th>
                          <th className="py-2 px-2 text-right">CGST</th>
                          <th className="py-2 px-2 text-right">SGST</th>
                          <th className="py-2 px-3 text-right">Total GST</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/70 font-mono-num">
                        {data.taxSlabBreakdown.map((slab) => (
                          <tr key={slab.ratePercent}>
                            <td className="py-2 px-3 font-semibold text-stone-900 dark:text-stone-100">
                              {slab.ratePercent}%
                            </td>
                            <td className="py-2 px-2 text-right">{slab.invoiceCount}</td>
                            <td className="py-2 px-2 text-right">
                              {formatInr(slab.taxableValueInr)}
                            </td>
                            <td className="py-2 px-2 text-right">{formatInr(slab.cgstInr)}</td>
                            <td className="py-2 px-2 text-right">{formatInr(slab.sgstInr)}</td>
                            <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                              {formatInr(slab.totalTaxInr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Download CA Filing Package */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Download Filing Package ({data.invoiceRegister.length} Invoices)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadGstCaCsv(data, rangeLabel);
                      onNotify('CA / GST CSV downloaded');
                    }}
                    className="flex items-center justify-center gap-2 h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>CSV (Excel / Tally)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadGstCaHtml(data, rangeLabel);
                      onNotify('CA printable HTML report downloaded');
                    }}
                    className="flex items-center justify-center gap-2 h-10 px-3 rounded-xl bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>HTML (Print / PDF)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadGstCaJson(data, rangeLabel);
                      onNotify('CA JSON register downloaded');
                    }}
                    className="flex items-center justify-center gap-2 h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-xs font-semibold transition-colors"
                  >
                    <FileCode2 className="w-4 h-4 shrink-0" />
                    <span>JSON Data</span>
                  </button>
                </div>
              </div>

              {/* Send directly to CA (Email + Share/Copy for WhatsApp) */}
              <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Send Summary to CA
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={caEmail}
                    onChange={(e) => setCaEmail(e.target.value)}
                    placeholder="CA email address (optional)"
                    className="h-9 flex-1 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100"
                  />
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Open Email App</span>
                  </a>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleShareSummary}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Summary (WhatsApp)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy Summary'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-stone-400">
                  Tip: Download the CSV or HTML file above and attach it when emailing or messaging your CA.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
