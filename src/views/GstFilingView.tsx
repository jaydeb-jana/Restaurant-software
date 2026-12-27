import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Landmark,
  Mail,
  Receipt,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatInr, rowsToCsv } from '../lib/restaurant-engine';
import {
  buildDashboardQueryParams,
  formatDateRangeLabel,
  formatLocalDateIso,
  resolvePresetDateRange,
  type DashboardDatePreset,
  type DashboardDateRange,
} from '../lib/date-range';
import {
  buildGstCaSummaryText,
  downloadGstCaCsv,
  downloadGstCaHtml,
  downloadGstCaJson,
  type GstCaReportPayload,
} from '../lib/analytics-export';
import { useAppStore } from '../store/useAppStore';
import { DashboardDateFilter } from '../components/dashboard/DashboardDateFilter';
import { DataPanel, PageHeader } from '../components/ui/Primitives';

type FilingTabId = 'overview' | 'invoices' | 'daily' | 'tools' | 'share';

const GST_RATE_PRESETS = [0, 5, 12, 18, 28];

function getMonthRange(year: number, monthIndex0: number): DashboardDateRange {
  const start = new Date(year, monthIndex0, 1);
  const end = new Date(year, monthIndex0 + 1, 0);
  return {
    preset: 'custom',
    startDate: formatLocalDateIso(start),
    endDate: formatLocalDateIso(end),
  };
}

function getNextMonthDueDate(endDateIso: string, dayOfMonth: number): string {
  const parsed = new Date(`${endDateIso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '—';
  const due = new Date(parsed.getFullYear(), parsed.getMonth() + 1, dayOfMonth);
  return due.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getInitialDateRangeFromParams(searchParams: URLSearchParams): DashboardDateRange {
  const start = searchParams.get('startDate');
  const end = searchParams.get('endDate');
  const preset = searchParams.get('preset') as DashboardDatePreset | null;

  if (start && end && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return {
      preset: preset === 'custom' || !preset ? 'custom' : preset,
      startDate: start,
      endDate: end,
    };
  }
  if (
    preset &&
    ['today', 'yesterday', 'last_7_days', 'last_30_days', 'this_month', 'last_month'].includes(preset)
  ) {
    return resolvePresetDateRange(preset);
  }
  return resolvePresetDateRange('this_month');
}

export function GstFilingView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTenantId = useAppStore((s) => s.activeTenantId);
  const activeBranchId = useAppStore((s) => s.activeBranchId);
  const addToast = useAppStore((s) => s.addToast);

  const [dateRange, setDateRange] = useState<DashboardDateRange>(() =>
    getInitialDateRangeFromParams(searchParams)
  );
  const [activeTab, setActiveTab] = useState<FilingTabId>('overview');

  // Invoice register filters
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [orderTypeFilter, setOrderTypeFilter] = useState('all');

  // Share / CA
  const [caEmail, setCaEmail] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem('rc_gst_ca_email') || '';
  });
  const [copied, setCopied] = useState(false);

  // Manual checklist items persisted per period
  const checklistStorageKey = `rc_gst_checklist_${activeTenantId || 0}_${dateRange.startDate}_${dateRange.endDate}`;
  const [manualChecks, setManualChecks] = useState<{
    exportedCsv: boolean;
    sentToCa: boolean;
    gstr1Filed: boolean;
    gstr3bFiled: boolean;
  }>({ exportedCsv: false, sentToCa: false, gstr1Filed: false, gstr3bFiled: false });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(checklistStorageKey);
      if (saved) {
        setManualChecks(JSON.parse(saved));
      } else {
        setManualChecks({ exportedCsv: false, sentToCa: false, gstr1Filed: false, gstr3bFiled: false });
      }
    } catch {
      // ignore storage errors
    }
  }, [checklistStorageKey]);

  const updateManualCheck = (key: keyof typeof manualChecks, value: boolean) => {
    setManualChecks((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(checklistStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Sync URL query params when date range changes
  const handleDateChange = (next: DashboardDateRange) => {
    setDateRange(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('preset', next.preset);
    nextParams.set('startDate', next.startDate);
    nextParams.set('endDate', next.endDate);
    setSearchParams(nextParams, { replace: true });
  };

  // GST Calculator state
  const [calcAmount, setCalcAmount] = useState('1000');
  const [calcRate, setCalcRate] = useState('5');
  const [calcMode, setCalcMode] = useState<'inclusive' | 'exclusive'>('inclusive');
  const [calcSupplyType, setCalcSupplyType] = useState<'intra' | 'inter'>('intra');

  const rangeLabel = useMemo(() => formatDateRangeLabel(dateRange), [dateRange]);

  const { data, isLoading, error, refetch, isFetching } = useQuery<GstCaReportPayload>({
    queryKey: [
      'analytics-gst-report',
      activeTenantId,
      activeBranchId,
      dateRange.preset,
      dateRange.startDate,
      dateRange.endDate,
    ],
    queryFn: () => {
      const params = buildDashboardQueryParams(dateRange, activeBranchId);
      return apiFetch(`/api/analytics/gst-report?${params.toString()}`);
    },
  });

  // Recent 4 monthly quick-select chips
  const monthChips = useMemo(() => {
    const now = new Date();
    return [0, 1, 2, 3].map((offset) => {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const range = getMonthRange(d.getFullYear(), d.getMonth());
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
        range,
      };
    });
  }, []);

  const filteredInvoices = useMemo(() => {
    const list = data?.invoiceRegister || [];
    const q = invoiceSearch.trim().toLowerCase();
    return list.filter((inv) => {
      if (orderTypeFilter !== 'all' && inv.orderType !== orderTypeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q) ||
        inv.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [data?.invoiceRegister, invoiceSearch, orderTypeFilter]);

  const orderTypes = useMemo(() => {
    const set = new Set<string>();
    for (const inv of data?.invoiceRegister || []) {
      if (inv.orderType) set.add(inv.orderType);
    }
    return Array.from(set);
  }, [data?.invoiceRegister]);

  // Document summary (Table 13 GSTR-1)
  const docSummary = useMemo(() => {
    const list = data?.invoiceRegister || [];
    if (list.length === 0) {
      return { fromNo: '—', toNo: '—', totalIssued: 0, cancelled: 0, netIssued: 0 };
    }
    const sorted = [...list].sort((a, b) => a.invoiceNumber.localeCompare(b.invoiceNumber));
    const cancelled = data?.summary.cancelledInvoices || 0;
    const totalIssued = list.length + cancelled;
    return {
      fromNo: sorted[0].invoiceNumber,
      toNo: sorted[sorted.length - 1].invoiceNumber,
      totalIssued,
      cancelled,
      netIssued: list.length,
    };
  }, [data]);

  // Payment reconciliation
  const paymentDelta = useMemo(() => {
    if (!data) return 0;
    return Math.round((data.summary.totalCollectedPaymentsInr - data.summary.netInvoiceTotalInr) * 100) / 100;
  }, [data]);

  // GST Calculator computation
  const calcResult = useMemo(() => {
    const rawAmt = Math.max(0, Number(calcAmount) || 0);
    const rate = Math.min(100, Math.max(0, Number(calcRate) || 0));
    const taxable = calcMode === 'inclusive' ? rawAmt / (1 + rate / 100) : rawAmt;
    const totalTax = calcMode === 'inclusive' ? rawAmt - taxable : taxable * (rate / 100);
    const grandTotal = calcMode === 'inclusive' ? rawAmt : taxable + totalTax;
    const cgst = calcSupplyType === 'intra' ? totalTax / 2 : 0;
    const sgst = calcSupplyType === 'intra' ? totalTax / 2 : 0;
    const igst = calcSupplyType === 'inter' ? totalTax : 0;
    return { taxable, totalTax, grandTotal, cgst, sgst, igst };
  }, [calcAmount, calcRate, calcMode, calcSupplyType]);

  const summaryText = useMemo(
    () => (data ? buildGstCaSummaryText(data, rangeLabel) : ''),
    [data, rangeLabel]
  );

  const mailtoHref = useMemo(() => {
    if (!data) return '#';
    const subject = encodeURIComponent(`GST Filing Report — ${data.business.name} (${rangeLabel})`);
    const body = encodeURIComponent(summaryText);
    return `mailto:${encodeURIComponent(caEmail.trim())}?subject=${subject}&body=${body}`;
  }, [caEmail, data, rangeLabel, summaryText]);

  const handleDownloadGstr1B2cs = () => {
    if (!data) return;
    const headers = [
      'Type',
      'Place Of Supply',
      'Applicable % of Tax Rate',
      'Rate',
      'Taxable Value',
      'Cess Amount',
      'E-Commerce GSTIN',
    ];
    const rows = data.taxSlabBreakdown.map((slab) => [
      'OE',
      data.business.gstin ? data.business.gstin.slice(0, 2) : 'NA',
      '',
      slab.ratePercent.toFixed(2),
      slab.taxableValueInr.toFixed(2),
      '0.00',
      '',
    ]);
    const csv = rowsToCsv(headers, rows);
    downloadTextFile(
      `GSTR1_B2CS_${data.period.startDate}_to_${data.period.endDate}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    updateManualCheck('exportedCsv', true);
    addToast({ type: 'success', title: 'GSTR-1 B2CS CSV downloaded' });
  };

  const handleCopySummary = async () => {
    if (!summaryText) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      addToast({ type: 'success', title: 'GST filing summary copied' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Could not copy summary' });
    }
  };

  const handleShareSummary = async () => {
    if (!summaryText || !data) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `GST Filing Report — ${data.business.name}`,
          text: summaryText,
        });
        updateManualCheck('sentToCa', true);
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await handleCopySummary();
  };

  const gstr1Due = getNextMonthDueDate(dateRange.endDate, 11);
  const gstr3bDue = getNextMonthDueDate(dateRange.endDate, 20);
  const cmp08Due = getNextMonthDueDate(dateRange.endDate, 18);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to="/analytics"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Analytics</span>
        </Link>

        <PageHeader
          title="GST Filing Hub"
          description="Complete GSTR-1 & GSTR-3B preparation, invoice registers, tax slab breakup, GST calculator, and CA export tools."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <DashboardDateFilter value={dateRange} onChange={handleDateChange} />
            </div>
          }
        />
      </div>

      {/* Quick Filing Month Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-stone-400 mr-1">
            <Calendar className="w-3.5 h-3.5" />
            <span>Quick Month:</span>
          </span>
          {monthChips.map((chip) => {
            const active =
              dateRange.startDate === chip.range.startDate &&
              dateRange.endDate === chip.range.endDate;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => handleDateChange(chip.range)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                    : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-emerald-400 dark:hover:border-emerald-700'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          className="text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
        >
          {isFetching ? 'Refreshing...' : `Period: ${rangeLabel}`}
        </button>
      </div>

      {/* Business GST Identity & Filing Deadlines Banner */}
      {data && (
        <section className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                  {data.business.name}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-mono-num text-[11px] font-semibold">
                  SAC {data.business.sacCode}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[11px] font-medium">
                  {data.business.taxInclusive ? 'GST Inclusive' : 'GST Exclusive'} ·{' '}
                  {data.business.taxRatePercent}%
                </span>
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono-num">
                  GSTIN:{' '}
                  {data.business.gstin ? (
                    <strong className="text-stone-900 dark:text-stone-100">
                      {data.business.gstin}
                    </strong>
                  ) : (
                    <Link
                      to="/settings"
                      className="text-amber-700 dark:text-amber-400 font-semibold hover:underline"
                    >
                      Not set — Add in Settings
                    </Link>
                  )}
                </span>
                <span>·</span>
                <span>Branch: {data.business.branchName}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 shrink-0 text-xs">
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                GSTR-1 Due
              </div>
              <div className="font-mono-num font-semibold text-stone-800 dark:text-stone-200 mt-0.5 whitespace-nowrap">
                {gstr1Due}
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                GSTR-3B Due
              </div>
              <div className="font-mono-num font-semibold text-stone-800 dark:text-stone-200 mt-0.5 whitespace-nowrap">
                {gstr3bDue}
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                CMP-08 Due
              </div>
              <div className="font-mono-num font-semibold text-stone-800 dark:text-stone-200 mt-0.5 whitespace-nowrap">
                {cmp08Due}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Navigation Tabs */}
      <nav
        role="tablist"
        aria-label="GST Filing Tools"
        className="flex items-center gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 overflow-x-auto no-scrollbar w-full sm:w-fit"
      >
        {(
          [
            { id: 'overview', label: 'GSTR-3B & Summary', icon: ClipboardCheck },
            { id: 'invoices', label: `Invoice Register (${data?.invoiceRegister.length ?? 0})`, icon: Receipt },
            { id: 'daily', label: 'Daily Breakdown', icon: Calendar },
            { id: 'tools', label: 'GST Calculator & Rules', icon: Calculator },
            { id: 'share', label: 'Export & Send to CA', icon: Share2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                active
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Loading / Error States */}
      {isLoading ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] py-16 text-center text-sm text-stone-500">
          Loading GST filing register for {rangeLabel}...
        </div>
      ) : error || !data ? (
        <div className="p-5 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Unable to load GST filing report</div>
            <div className="text-xs mt-1">
              {error instanceof Error ? error.message : 'Please try refreshing or picking another date range.'}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Live KPI Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Taxable Value
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1.5">
                {formatInr(data.summary.taxableValueInr)}
              </div>
              <div className="text-[11px] text-stone-400 mt-1 font-mono-num">
                Gross {formatInr(data.summary.grossSalesInr)} − Disc {formatInr(data.summary.totalDiscountInr)}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Total Output GST
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5">
                {formatInr(data.summary.totalTaxInr)}
              </div>
              <div className="text-[11px] text-stone-400 mt-1 font-mono-num">
                CGST {formatInr(data.summary.cgstInr)} · SGST {formatInr(data.summary.sgstInr)}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Net Invoice Total
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1.5">
                {formatInr(data.summary.netInvoiceTotalInr)}
              </div>
              <div className="text-[11px] text-stone-400 mt-1 font-mono-num">
                Collected {formatInr(data.summary.totalCollectedPaymentsInr)}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Bills Issued
              </div>
              <div className="font-mono-num text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mt-1.5">
                {data.summary.totalInvoices}
              </div>
              <div className="text-[11px] text-stone-400 mt-1 font-mono-num">
                {data.summary.completedInvoices} completed · {data.summary.cancelledInvoices} cancelled
              </div>
            </div>
          </section>

          {/* TAB 1: GSTR-3B & Summary */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 space-y-5">
                {/* GSTR-3B Table 3.1(a) */}
                <DataPanel
                  title="GSTR-3B · Table 3.1(a) Outward Taxable Supplies"
                  subtitle="Copy these exact figures into your monthly GSTR-3B return"
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200 dark:border-stone-800 text-[11px] text-stone-500">
                          <th className="py-2.5 px-4 text-left">Nature of Supplies</th>
                          <th className="py-2.5 px-3 text-right">Taxable Value</th>
                          <th className="py-2.5 px-3 text-right">IGST</th>
                          <th className="py-2.5 px-3 text-right">CGST</th>
                          <th className="py-2.5 px-4 text-right">SGST/UTGST</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono-num">
                        <tr className="border-b border-stone-100 dark:border-stone-800/80">
                          <td className="py-3 px-4 font-sans font-semibold text-stone-900 dark:text-stone-100">
                            (a) Outward taxable supplies (other than zero rated, nil rated &amp; exempted)
                          </td>
                          <td className="py-3 px-3 text-right font-semibold">
                            {formatInr(data.summary.taxableValueInr)}
                          </td>
                          <td className="py-3 px-3 text-right text-stone-400">₹0.00</td>
                          <td className="py-3 px-3 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                            {formatInr(data.summary.cgstInr)}
                          </td>
                          <td className="py-3 px-4 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                            {formatInr(data.summary.sgstInr)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </DataPanel>

                {/* Tax Slab Breakup */}
                <DataPanel
                  title="Tax Slab Breakup (GSTR-1 B2CS)"
                  subtitle="Grouped by effective GST rate across all active invoices"
                >
                  {data.taxSlabBreakdown.length === 0 ? (
                    <div className="p-6 text-center text-xs text-stone-400">
                      No taxable invoices found for this period.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200 dark:border-stone-800 text-[11px] text-stone-500">
                            <th className="py-2.5 px-4 text-left">GST Slab</th>
                            <th className="py-2.5 px-3 text-right">Bills</th>
                            <th className="py-2.5 px-3 text-right">Taxable Value</th>
                            <th className="py-2.5 px-3 text-right">CGST</th>
                            <th className="py-2.5 px-3 text-right">SGST</th>
                            <th className="py-2.5 px-4 text-right">Total GST</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80 font-mono-num">
                          {data.taxSlabBreakdown.map((slab) => (
                            <tr key={slab.ratePercent}>
                              <td className="py-2.5 px-4 font-semibold text-stone-900 dark:text-stone-100">
                                {slab.ratePercent}%
                              </td>
                              <td className="py-2.5 px-3 text-right">{slab.invoiceCount}</td>
                              <td className="py-2.5 px-3 text-right">
                                {formatInr(slab.taxableValueInr)}
                              </td>
                              <td className="py-2.5 px-3 text-right">{formatInr(slab.cgstInr)}</td>
                              <td className="py-2.5 px-3 text-right">{formatInr(slab.sgstInr)}</td>
                              <td className="py-2.5 px-4 text-right font-bold text-emerald-700 dark:text-emerald-400">
                                {formatInr(slab.totalTaxInr)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </DataPanel>

                {/* Table 13 Document Summary */}
                <DataPanel
                  title="GSTR-1 · Table 13 Document Summary"
                  subtitle="Invoice serial range issued and cancelled during the period"
                >
                  <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200/70 dark:border-stone-800 p-3">
                      <div className="text-[10.5px] text-stone-400">Serial From</div>
                      <div className="font-mono-num font-semibold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                        {docSummary.fromNo}
                      </div>
                    </div>
                    <div className="rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200/70 dark:border-stone-800 p-3">
                      <div className="text-[10.5px] text-stone-400">Serial To</div>
                      <div className="font-mono-num font-semibold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                        {docSummary.toNo}
                      </div>
                    </div>
                    <div className="rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200/70 dark:border-stone-800 p-3">
                      <div className="text-[10.5px] text-stone-400">Total / Cancelled</div>
                      <div className="font-mono-num font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                        {docSummary.totalIssued} / {docSummary.cancelled}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 p-3">
                      <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400">Net Issued</div>
                      <div className="font-mono-num font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">
                        {docSummary.netIssued}
                      </div>
                    </div>
                  </div>
                </DataPanel>
              </div>

              {/* Right Sidebar: Filing Checklist & Payment Reconciliation */}
              <div className="lg:col-span-4 space-y-5">
                <DataPanel
                  title="Filing Readiness Checklist"
                  subtitle="Track monthly GSTR-1 & 3B progress"
                >
                  <div className="p-4 space-y-2.5 text-xs">
                    {[
                      {
                        label: 'Restaurant GSTIN added',
                        done: Boolean(data.business.gstin),
                        auto: true,
                      },
                      {
                        label: `Active invoices loaded (${data.invoiceRegister.length})`,
                        done: data.invoiceRegister.length > 0,
                        auto: true,
                      },
                      {
                        label: 'Payments reconciled with invoices',
                        done: Math.abs(paymentDelta) < 1,
                        auto: true,
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center gap-2.5 py-1.5"
                      >
                        <span
                          className={`w-4.5 h-4.5 rounded-full flex items-center justify-center shrink-0 ${
                            item.done
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {item.done ? (
                            <Check className="w-3 h-3 stroke-[3]" />
                          ) : (
                            <AlertCircle className="w-3 h-3" />
                          )}
                        </span>
                        <span className="text-stone-700 dark:text-stone-300">{item.label}</span>
                      </div>
                    ))}

                    <div className="border-t border-stone-100 dark:border-stone-800 pt-2.5 space-y-2">
                      {(
                        [
                          { key: 'exportedCsv', label: 'Exported CSV / Excel register' },
                          { key: 'sentToCa', label: 'Shared report with CA' },
                          { key: 'gstr1Filed', label: 'GSTR-1 filed on portal' },
                          { key: 'gstr3bFiled', label: 'GSTR-3B filed & tax paid' },
                        ] as const
                      ).map((item) => {
                        const checked = manualChecks[item.key];
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => updateManualCheck(item.key, !checked)}
                            className="w-full flex items-center gap-2.5 py-1 text-left cursor-pointer group"
                          >
                            <span
                              className={`w-4.5 h-4.5 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-stone-300 dark:border-stone-600 group-hover:border-emerald-500'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span
                              className={
                                checked
                                  ? 'text-stone-400 line-through'
                                  : 'text-stone-700 dark:text-stone-300'
                              }
                            >
                              {item.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </DataPanel>

                <DataPanel
                  title="Payment Reconciliation"
                  subtitle="Collected payments by tender mode"
                >
                  <div className="p-4 space-y-2.5 text-xs">
                    {data.paymentSummary.length === 0 ? (
                      <div className="text-stone-400 text-center py-3">No payments recorded.</div>
                    ) : (
                      data.paymentSummary.map((pm) => (
                        <div
                          key={pm.method}
                          className="flex items-center justify-between gap-2 py-1 border-b border-stone-100 dark:border-stone-800/80 last:border-0"
                        >
                          <span className="capitalize font-medium text-stone-700 dark:text-stone-300">
                            {pm.method} <span className="text-stone-400">({pm.count})</span>
                          </span>
                          <span className="font-mono-num font-semibold text-stone-900 dark:text-stone-100">
                            {formatInr(pm.amountInr)}
                          </span>
                        </div>
                      ))
                    )}
                    <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between font-semibold">
                      <span>Difference</span>
                      <span
                        className={`font-mono-num ${
                          Math.abs(paymentDelta) < 1
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {Math.abs(paymentDelta) < 1 ? 'Matched (₹0.00)' : formatInr(paymentDelta)}
                      </span>
                    </div>
                  </div>
                </DataPanel>
              </div>
            </div>
          )}

          {/* TAB 2: Invoice Register */}
          {activeTab === 'invoices' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    placeholder="Search invoice #, customer, phone, payment..."
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]"
                  />
                </div>
                <select
                  value={orderTypeFilter}
                  onChange={(e) => setOrderTypeFilter(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs font-medium"
                >
                  <option value="all">All Order Types</option>
                  {orderTypes.map((ot) => (
                    <option key={ot} value={ot}>
                      {ot}
                    </option>
                  ))}
                </select>
              </div>

              <DataPanel
                title={`Active Invoice Register (${filteredInvoices.length})`}
                subtitle="Full line-by-line GST audit trail"
                noPadding
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200 dark:border-stone-800 text-[11px] text-stone-500">
                        <th className="py-2.5 px-4 text-left">Invoice #</th>
                        <th className="py-2.5 px-3 text-left">Date</th>
                        <th className="py-2.5 px-3 text-left">Customer</th>
                        <th className="py-2.5 px-3 text-left">Mode</th>
                        <th className="py-2.5 px-3 text-right">Taxable</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">CGST</th>
                        <th className="py-2.5 px-3 text-right">SGST</th>
                        <th className="py-2.5 px-4 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/70">
                      {filteredInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-stone-400">
                            No matching invoices found.
                          </td>
                        </tr>
                      ) : (
                        filteredInvoices.map((inv) => (
                          <tr
                            key={inv.invoiceNumber}
                            className="hover:bg-stone-50/70 dark:hover:bg-stone-900/40"
                          >
                            <td className="py-2.5 px-4 font-mono-num font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-stone-500 whitespace-nowrap">
                              {inv.date}
                            </td>
                            <td className="py-2.5 px-3 truncate max-w-[160px]">
                              {inv.customerName || 'Walk-in Guest'}
                            </td>
                            <td className="py-2.5 px-3 capitalize text-stone-500">
                              {inv.paymentMethod || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {formatInr(inv.taxableValueInr)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num text-stone-500">
                              {inv.effectiveTaxRatePercent}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {formatInr(inv.cgstInr)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono-num">
                              {formatInr(inv.sgstInr)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {formatInr(inv.totalInr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </DataPanel>

              {data.cancelledRegister.length > 0 && (
                <DataPanel
                  title={`Cancelled / Voided Invoices (${data.cancelledRegister.length})`}
                  subtitle="Required for GSTR-1 Table 13 reconciliation"
                  noPadding
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-red-50/50 dark:bg-red-950/20 border-b border-red-100 dark:border-red-900/40 text-[11px] text-red-700 dark:text-red-300">
                          <th className="py-2 px-4 text-left">Invoice #</th>
                          <th className="py-2 px-3 text-left">Date</th>
                          <th className="py-2 px-3 text-left">Type</th>
                          <th className="py-2 px-3 text-left">Customer</th>
                          <th className="py-2 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/70">
                        {data.cancelledRegister.map((c) => (
                          <tr key={c.invoiceNumber}>
                            <td className="py-2 px-4 font-mono-num font-medium">{c.invoiceNumber}</td>
                            <td className="py-2 px-3 font-mono-num text-stone-500">{c.date}</td>
                            <td className="py-2 px-3 capitalize text-stone-500">{c.orderType}</td>
                            <td className="py-2 px-3">{c.customerName || 'Walk-in'}</td>
                            <td className="py-2 px-4 text-right font-mono-num">{formatInr(c.totalInr)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </DataPanel>
              )}
            </div>
          )}

          {/* TAB 3: Daily Summary */}
          {activeTab === 'daily' && (
            <DataPanel
              title={`Daily Sales & GST Summary (${data.dailySummary.length} days)`}
              subtitle="Cross-check day-end Z-reports with your tax register"
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200 dark:border-stone-800 text-[11px] text-stone-500">
                      <th className="py-2.5 px-4 text-left">Date</th>
                      <th className="py-2.5 px-3 text-right">Bills</th>
                      <th className="py-2.5 px-3 text-right">Taxable Value</th>
                      <th className="py-2.5 px-3 text-right">CGST</th>
                      <th className="py-2.5 px-3 text-right">SGST</th>
                      <th className="py-2.5 px-3 text-right">Total GST</th>
                      <th className="py-2.5 px-4 text-right">Invoice Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800/70 font-mono-num">
                    {data.dailySummary.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-stone-400 font-sans">
                          No sales recorded in this date range.
                        </td>
                      </tr>
                    ) : (
                      data.dailySummary.map((day) => (
                        <tr key={day.date} className="hover:bg-stone-50/70 dark:hover:bg-stone-900/40">
                          <td className="py-2.5 px-4 font-semibold text-stone-900 dark:text-stone-100">
                            {day.date}
                          </td>
                          <td className="py-2.5 px-3 text-right">{day.invoiceCount}</td>
                          <td className="py-2.5 px-3 text-right">{formatInr(day.taxableValueInr)}</td>
                          <td className="py-2.5 px-3 text-right">{formatInr(day.cgstInr)}</td>
                          <td className="py-2.5 px-3 text-right">{formatInr(day.sgstInr)}</td>
                          <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatInr(day.totalTaxInr)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-bold text-stone-900 dark:text-stone-100">
                            {formatInr(day.invoiceTotalInr)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </DataPanel>
          )}

          {/* TAB 4: GST Calculator & SAC Reference */}
          {activeTab === 'tools' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7">
                <DataPanel
                  title="GST Inclusive / Exclusive Calculator"
                  subtitle="Quickly reverse-calculate taxable value, CGST, SGST, or IGST"
                >
                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900">
                      {(['inclusive', 'exclusive'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setCalcMode(m)}
                          className={`h-9 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                            calcMode === m
                              ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                              : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                          }`}
                        >
                          Tax {m}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1.5">
                          Amount (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={calcAmount}
                          onChange={(e) => setCalcAmount(e.target.value)}
                          className="w-full h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono-num text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1.5">
                          Supply Type
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCalcSupplyType('intra')}
                            className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                              calcSupplyType === 'intra'
                                ? 'bg-emerald-700 border-emerald-700 text-white'
                                : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                            }`}
                          >
                            CGST + SGST
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalcSupplyType('inter')}
                            className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                              calcSupplyType === 'inter'
                                ? 'bg-emerald-700 border-emerald-700 text-white'
                                : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                            }`}
                          >
                            IGST
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-stone-600 dark:text-stone-300">
                        GST Rate (%)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {GST_RATE_PRESETS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setCalcRate(String(r))}
                            className={`h-8 px-3 rounded-lg border font-mono-num text-xs font-semibold cursor-pointer ${
                              Number(calcRate) === r
                                ? 'bg-stone-900 dark:bg-amber-700 border-stone-900 dark:border-amber-700 text-white'
                                : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                            }`}
                          >
                            {r}%
                          </button>
                        ))}
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={calcRate}
                          onChange={(e) => setCalcRate(e.target.value)}
                          className="w-20 h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 font-mono-num text-xs"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 p-4 space-y-2 text-xs font-mono-num">
                      <div className="flex justify-between">
                        <span className="font-sans text-stone-500">Taxable Base Value</span>
                        <span className="font-semibold">{formatInr(calcResult.taxable)}</span>
                      </div>
                      {calcSupplyType === 'intra' ? (
                        <>
                          <div className="flex justify-between">
                            <span className="font-sans text-stone-500">
                              CGST ({(Number(calcRate) / 2).toFixed(1)}%)
                            </span>
                            <span>{formatInr(calcResult.cgst)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-stone-500">
                              SGST ({(Number(calcRate) / 2).toFixed(1)}%)
                            </span>
                            <span>{formatInr(calcResult.sgst)}</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex justify-between">
                          <span className="font-sans text-stone-500">IGST ({Number(calcRate)}%)</span>
                          <span>{formatInr(calcResult.igst)}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-2 border-t border-stone-200 dark:border-stone-700 text-sm font-bold text-stone-900 dark:text-stone-100">
                        <span className="font-sans">Final Invoice Total</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {formatInr(calcResult.grandTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                </DataPanel>
              </div>

              <div className="lg:col-span-5 space-y-5">
                <DataPanel title="Restaurant SAC Codes & Rates" subtitle="Standard Indian GST rules">
                  <div className="p-4 space-y-3 text-xs">
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          SAC 996331
                        </span>
                        <span className="font-mono-num font-semibold">5% (No ITC)</span>
                      </div>
                      <p className="text-stone-500 dark:text-stone-400">
                        Standard dine-in, takeaway, and cafe restaurant services (2.5% CGST + 2.5% SGST).
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                          SAC 996332
                        </span>
                        <span className="font-mono-num font-semibold">18% (With ITC)</span>
                      </div>
                      <p className="text-stone-500 dark:text-stone-400">
                        Restaurants inside hotels with declared room tariff ≥ ₹7,500/night.
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                          SAC 996337
                        </span>
                        <span className="font-mono-num font-semibold">5% / 18%</span>
                      </div>
                      <p className="text-stone-500 dark:text-stone-400">
                        Outdoor catering and event food supply services.
                      </p>
                    </div>
                  </div>
                </DataPanel>

                <DataPanel title="Official Portal Links">
                  <div className="p-4 space-y-2 text-xs">
                    {[
                      { label: 'GST Common Portal (Login & File)', href: 'https://www.gst.gov.in/' },
                      { label: 'GSTR-1 Offline Utility Download', href: 'https://www.gst.gov.in/download/returns' },
                      { label: 'GSTIN Search & Verify', href: 'https://services.gst.gov.in/services/searchtp' },
                    ].map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-stone-200/80 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-900/50 text-stone-800 dark:text-stone-200 font-medium transition-colors"
                      >
                        <span>{link.label}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-stone-400" />
                      </a>
                    ))}
                  </div>
                </DataPanel>
              </div>
            </div>
          )}

          {/* TAB 5: Export & Share with CA */}
          {activeTab === 'share' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7">
                <DataPanel
                  title="Download Complete CA Filing Package"
                  subtitle={`${data.invoiceRegister.length} active invoices · ${rangeLabel}`}
                >
                  <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        downloadGstCaCsv(data, rangeLabel);
                        updateManualCheck('exportedCsv', true);
                        addToast({ type: 'success', title: 'CA / GST CSV downloaded' });
                      }}
                      className="flex items-center gap-3 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/40 text-left transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-6 h-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          Excel / Tally CSV Register
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          Full invoice register &amp; slab summary
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadGstr1B2cs}
                      className="flex items-center gap-3 p-4 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/25 hover:bg-sky-100/70 dark:hover:bg-sky-950/40 text-left transition-colors cursor-pointer"
                    >
                      <Download className="w-6 h-6 text-sky-700 dark:text-sky-400 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          GSTR-1 B2CS Portal CSV
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          Ready for GST offline return tool
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        downloadGstCaHtml(data, rangeLabel);
                        updateManualCheck('exportedCsv', true);
                        addToast({ type: 'success', title: 'Printable HTML/PDF report downloaded' });
                      }}
                      className="flex items-center gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 hover:bg-stone-50 dark:hover:bg-stone-800/70 text-left transition-colors cursor-pointer"
                    >
                      <FileText className="w-6 h-6 text-amber-700 dark:text-amber-400 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          Printable CA Report (HTML / PDF)
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          Open &amp; press Ctrl+P to save PDF
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        downloadGstCaJson(data, rangeLabel);
                        updateManualCheck('exportedCsv', true);
                        addToast({ type: 'success', title: 'JSON data register downloaded' });
                      }}
                      className="flex items-center gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 hover:bg-stone-50 dark:hover:bg-stone-800/70 text-left transition-colors cursor-pointer"
                    >
                      <FileCode2 className="w-6 h-6 text-stone-600 dark:text-stone-300 shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          JSON Structured Export
                        </div>
                        <div className="text-[11px] text-stone-500 mt-0.5">
                          For accounting automation tools
                        </div>
                      </div>
                    </button>
                  </div>
                </DataPanel>
              </div>

              <div className="lg:col-span-5">
                <DataPanel
                  title="Send Directly to Accountant (CA)"
                  subtitle="Email or WhatsApp ready summary"
                >
                  <div className="p-4 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1.5">
                        CA Email Address
                      </label>
                      <input
                        type="email"
                        value={caEmail}
                        onChange={(e) => {
                          setCaEmail(e.target.value);
                          try {
                            window.localStorage.setItem('rc_gst_ca_email', e.target.value);
                          } catch {
                            // ignore
                          }
                        }}
                        placeholder="ca@firmname.com"
                        className="w-full h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs"
                      />
                    </div>

                    <div className="flex flex-col gap-2">
                      <a
                        href={mailtoHref}
                        onClick={() => updateManualCheck('sentToCa', true)}
                        className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white text-xs font-semibold transition-colors"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Open in Email App</span>
                      </a>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleShareSummary}
                          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopySummary}
                          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 cursor-pointer"
                        >
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copied ? 'Copied' : 'Copy Text'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-start gap-2 text-[11px] text-stone-400">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        Download the CSV or PDF above and attach it when emailing your CA.
                      </span>
                    </div>
                  </div>
                </DataPanel>
              </div>
            </div>
          )}
        </>
      )}

      {/* Suppress unused icon warnings if needed */}
      <span className="hidden" aria-hidden="true">
        <CheckCircle2 />
        <Sparkles />
      </span>
    </div>
  );
}
