import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  BookmarkPlus,
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  Search,
  Sparkles,
  Table2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  GeneratedReportPayload,
  ReportColumn,
  ReportRow,
  TAccountLine,
} from '../../lib/report-types';
import {
  exportGstr1Json,
  exportReportCsv,
  exportReportExcel,
  exportReportJson,
  exportReportPdfPrint,
  formatReportValue,
} from '../../lib/report-export';

const CHART_PALETTE = [
  '#b45309',
  '#0f766e',
  '#2563eb',
  '#7c3aed',
  '#dc2626',
  '#059669',
  '#d97706',
  '#475569',
];

interface ReportResultCardProps {
  report: GeneratedReportPayload;
  compact?: boolean;
  defaultView?: 'table' | 'chart';
  onAskAi?: (prompt: string, report: GeneratedReportPayload) => void;
  onSaveCustom?: (report: GeneratedReportPayload) => void;
}

function getStatusClass(val: string): string {
  const s = val.toLowerCase();
  if (s.includes('paid') || s.includes('complet') || s.includes('served') || s.includes('resolv') || s.includes('healthy') || s.includes('ok')) {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (s.includes('cancel') || s.includes('refund') || s.includes('fail') || s.includes('critical') || s.includes('high') || s.includes('overdue') || s.includes('out')) {
    return 'text-rose-700 dark:text-rose-400';
  }
  if (s.includes('pend') || s.includes('warn') || s.includes('low') || s.includes('held') || s.includes('partial')) {
    return 'text-amber-700 dark:text-amber-400';
  }
  return 'text-stone-700 dark:text-stone-300';
}

function formatCellAlign(col: ReportColumn): string {
  if (col.align === 'right') return 'text-right';
  if (col.align === 'center') return 'text-center';
  return 'text-left';
}

function TAccountLedger({ report }: { report: GeneratedReportPayload }) {
  const t = report.tAccount;
  if (!t) return null;

  const renderLines = (lines: TAccountLine[]) =>
    lines.map((line, idx) => (
      <div
        key={`${line.label}-${idx}`}
        className={`flex items-baseline justify-between gap-3 py-1.5 px-3 text-sm border-b border-stone-100 dark:border-slate-800/80 last:border-b-0 ${
          line.isGroup
            ? 'font-semibold text-stone-900 dark:text-slate-100 bg-stone-50/70 dark:bg-slate-800/40'
            : line.isTotal
            ? 'font-semibold text-stone-900 dark:text-white bg-amber-50/60 dark:bg-amber-950/25'
            : line.isHighlight
            ? 'font-semibold text-amber-800 dark:text-amber-300'
            : line.isSubItem
            ? 'pl-6 text-stone-600 dark:text-slate-300'
            : 'text-stone-700 dark:text-slate-200'
        }`}
      >
        <span className="min-w-0 truncate">{line.label}</span>
        <span className="font-mono-num tabular-nums shrink-0 text-right">
          {formatReportValue(line.amount, 'currency')}
        </span>
      </div>
    ));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 border border-stone-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
        <div className="border-b md:border-b-0 md:border-r border-stone-200 dark:border-slate-700 flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 bg-stone-100/90 dark:bg-slate-800 text-xs font-semibold uppercase tracking-wide text-stone-700 dark:text-slate-200 border-b border-stone-200 dark:border-slate-700">
            <span>{t.leftTitle}</span>
            <span>Amount</span>
          </div>
          <div className="flex-1">{renderLines(t.leftRows)}</div>
          <div className="flex items-center justify-between px-3 py-2.5 bg-stone-100 dark:bg-slate-800 border-t border-stone-300 dark:border-slate-600 text-sm font-bold text-stone-900 dark:text-white">
            <span>Total</span>
            <span className="font-mono-num tabular-nums">{formatReportValue(t.leftTotal, 'currency')}</span>
          </div>
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 bg-stone-100/90 dark:bg-slate-800 text-xs font-semibold uppercase tracking-wide text-stone-700 dark:text-slate-200 border-b border-stone-200 dark:border-slate-700">
            <span>{t.rightTitle}</span>
            <span>Amount</span>
          </div>
          <div className="flex-1">{renderLines(t.rightRows)}</div>
          <div className="flex items-center justify-between px-3 py-2.5 bg-stone-100 dark:bg-slate-800 border-t border-stone-300 dark:border-slate-600 text-sm font-bold text-stone-900 dark:text-white">
            <span>Total</span>
            <span className="font-mono-num tabular-nums">{formatReportValue(t.rightTotal, 'currency')}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800/60">
        <span className="text-sm font-medium text-stone-700 dark:text-slate-200">{t.bottomLineLabel}</span>
        <span
          className={`text-base font-bold font-mono-num tabular-nums ${
            t.bottomLineValue >= 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-rose-700 dark:text-rose-400'
          }`}
        >
          {formatReportValue(t.bottomLineValue, 'currency')}
        </span>
      </div>
    </div>
  );
}

function ReportChartView({ report }: { report: GeneratedReportPayload }) {
  const cfg = report.chart;
  const chartData = useMemo(() => {
    const labelKey = cfg?.labelKey || report.columns[0]?.key || '';
    return report.rows.slice(0, 24).map((row) => ({
      ...row,
      __label: String(row[labelKey] ?? '—').slice(0, 22),
    }));
  }, [report.rows, report.columns, cfg]);

  const series = useMemo(() => {
    if (cfg?.series && cfg.series.length > 0) return cfg.series;
    const numericCols = report.columns.filter(
      (c) => c.format === 'currency' || c.format === 'number' || c.format === 'qty'
    );
    return numericCols.slice(0, 3).map((c, idx) => ({
      key: c.key,
      label: c.label,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));
  }, [cfg, report.columns]);

  if (chartData.length === 0 || series.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-stone-500 dark:text-slate-400 border border-dashed border-stone-200 dark:border-slate-700 rounded-lg">
        No chartable numeric data available for this selection.
      </div>
    );
  }

  const type = cfg?.type || 'bar';

  return (
    <div className="w-full h-72 sm:h-80 rounded-lg border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3">
      <ResponsiveContainer width="100%" height="100%">
        {type === 'pie' ? (
          <PieChart>
            <Pie
              data={chartData}
              dataKey={series[0].key}
              nameKey="__label"
              cx="50%"
              cy="50%"
              outerRadius={95}
              innerRadius={45}
              paddingAngle={2}
            >
              {chartData.map((entry, idx) => (
                <Cell key={`${String(entry.__label)}-${idx}`} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: unknown) => formatReportValue(Number(value), 'currency')}
              contentStyle={{
                borderRadius: 8,
                fontSize: 12,
                borderColor: '#e7e5e4',
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
          </PieChart>
        ) : type === 'area' ? (
          <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey="__label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={64} />
            <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map((s, idx) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color || CHART_PALETTE[idx % CHART_PALETTE.length]}
                fill={s.color || CHART_PALETTE[idx % CHART_PALETTE.length]}
                fillOpacity={0.18}
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        ) : type === 'line' ? (
          <LineChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey="__label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={64} />
            <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map((s, idx) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color || CHART_PALETTE[idx % CHART_PALETTE.length]}
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            ))}
          </LineChart>
        ) : (
          <BarChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey="__label" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={64} />
            <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map((s, idx) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color || CHART_PALETTE[idx % CHART_PALETTE.length]}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function DataTable({
  columns,
  rows,
  totalsRow,
  sortBy,
  sortDir,
  onSort,
  emptyLabel = 'No matching records for this period.',
  startIndex = 0,
}: {
  columns: ReportColumn[];
  rows: ReportRow[];
  totalsRow?: Record<string, number>;
  sortBy: string | null;
  sortDir: 'asc' | 'desc';
  onSort: (key: string) => void;
  emptyLabel?: string;
  startIndex?: number;
}) {
  return (
    <div className="overflow-x-auto border border-stone-200 dark:border-slate-700/80 rounded-lg bg-white dark:bg-slate-900">
      <table className="w-full text-sm border-collapse min-w-[600px]">
        <thead>
          <tr className="bg-stone-50 dark:bg-slate-800/90 border-b border-stone-200 dark:border-slate-700">
            <th className="py-2.5 px-3 text-left text-xs font-semibold text-stone-500 dark:text-slate-400 w-10">
              #
            </th>
            {columns.map((col) => {
              const active = sortBy === col.key;
              return (
                <th
                  key={col.key}
                  className={`py-2.5 px-3 text-xs font-semibold uppercase tracking-wide text-stone-600 dark:text-slate-300 whitespace-nowrap select-none ${formatCellAlign(col)}`}
                >
                  <button
                    type="button"
                    onClick={() => onSort(col.key)}
                    className={`inline-flex items-center gap-1 hover:text-amber-700 dark:hover:text-amber-400 transition-colors ${
                      col.align === 'right' ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span>{col.label}</span>
                    {active ? (
                      sortDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      ) : (
                        <ArrowDown className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      )
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-35" />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + 1}
                className="py-10 text-center text-sm text-stone-500 dark:text-slate-400"
              >
                {emptyLabel}
              </td>
            </tr>
          ) : (
            rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="hover:bg-amber-50/40 dark:hover:bg-slate-800/50 transition-colors"
              >
                <td className="py-2 px-3 text-xs text-stone-400 dark:text-slate-500 font-mono-num tabular-nums">
                  {startIndex + rIdx + 1}
                </td>
                {columns.map((col) => {
                  const val = row[col.key];
                  const isNumeric =
                    col.format === 'currency' ||
                    col.format === 'number' ||
                    col.format === 'qty' ||
                    col.format === 'percent';
                  const formatted = formatReportValue(val, col.format || 'text');
                  return (
                    <td
                      key={col.key}
                      className={`py-2 px-3 whitespace-nowrap ${formatCellAlign(col)} ${
                        isNumeric ? 'font-mono-num tabular-nums' : ''
                      } ${
                        col.format === 'status'
                          ? `font-medium ${getStatusClass(String(val ?? ''))}`
                          : 'text-stone-800 dark:text-slate-200'
                      }`}
                    >
                      {formatted}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
        {totalsRow && rows.length > 0 && (
          <tfoot>
            <tr className="bg-stone-100/90 dark:bg-slate-800 border-t border-stone-300 dark:border-slate-600 font-semibold text-stone-900 dark:text-white">
              <td className="py-2.5 px-3 text-xs text-stone-500 dark:text-slate-400">—</td>
              {columns.map((col, idx) => {
                const hasTotal = totalsRow[col.key] !== undefined;
                return (
                  <td
                    key={col.key}
                    className={`py-2.5 px-3 whitespace-nowrap ${formatCellAlign(col)} ${
                      hasTotal ? 'font-mono-num tabular-nums' : ''
                    }`}
                  >
                    {idx === 0 && !hasTotal
                      ? 'Total'
                      : hasTotal
                      ? formatReportValue(totalsRow[col.key], col.format || 'number')
                      : ''}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export const ReportResultCard: React.FC<ReportResultCardProps> = ({
  report,
  compact = false,
  defaultView = 'table',
  onAskAi,
  onSaveCustom,
}) => {
  const [viewMode, setViewMode] = useState<'table' | 'chart'>(defaultView);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(compact ? 10 : 25);
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPage(1);
    setSearchQuery('');
    setSortBy(null);
  }, [report.id, report.generatedAt]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    if (exportOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [exportOpen]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = report.rows;
    if (q) {
      list = list.filter((row) =>
        report.columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(q))
      );
    }
    if (sortBy) {
      list = [...list].sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        const an = Number(av);
        const bn = Number(bv);
        const bothNum = av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn);
        const cmp = bothNum ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''));
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [report.rows, report.columns, searchQuery, sortBy, sortDir]);

  const effectivePageSize = pageSize === 0 ? Math.max(1, filteredAndSortedRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * effectivePageSize;
    return filteredAndSortedRows.slice(start, start + effectivePageSize);
  }, [filteredAndSortedRows, safePage, effectivePageSize]);

  const handleSort = (key: string) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  };

  const canShowChart = !report.tAccount && report.rows.length > 0;

  const wrapperClass = fullscreen
    ? 'fixed inset-0 z-50 bg-[#F8F7F4] dark:bg-[#0F1419] p-4 sm:p-6 overflow-y-auto flex flex-col gap-4'
    : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-slate-700/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden flex flex-col';

  return (
    <div className={wrapperClass}>
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 dark:border-slate-700/80 flex flex-wrap items-start justify-between gap-3 bg-stone-50/60 dark:bg-slate-800/40">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-stone-900 dark:text-white tracking-tight truncate">
              {report.title}
            </h3>
            {report.customReportId && (
              <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/70 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                Custom
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
            {report.period.label} · {report.period.branchLabel}
            {report.period.gstin ? ` · GSTIN ${report.period.gstin}` : ''}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {canShowChart && (
            <div className="inline-flex rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === 'table'
                    ? 'bg-amber-700 text-white'
                    : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === 'chart'
                    ? 'bg-amber-700 text-white'
                    : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Chart
              </button>
            </div>
          )}

          {onSaveCustom && (
            <button
              type="button"
              onClick={() => onSaveCustom(report)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-stone-700 dark:text-slate-200 hover:border-amber-500/60 hover:text-amber-800 dark:hover:text-amber-300 whitespace-nowrap shrink-0 transition-colors"
              title="Save as Custom Report"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Save
            </button>
          )}

          {onAskAi && (
            <button
              type="button"
              onClick={() => onAskAi(`Analyze ${report.title} for ${report.period.label} and highlight key trends.`, report)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask AI
            </button>
          )}

          {/* Export Dropdown */}
          <div className="relative" ref={exportRef}>
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-stone-700 dark:text-slate-200 hover:border-amber-500/60 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    exportReportPdfPrint(report);
                    setExportOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5" />
                  PDF / Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportReportExcel(report);
                    setExportOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel (.xls)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportReportCsv(report);
                    setExportOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportReportJson(report);
                    setExportOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-xs text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  JSON
                </button>
                {report.gstr1Json && (
                  <button
                    type="button"
                    onClick={() => {
                      exportGstr1Json(report);
                      setExportOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2 border-t border-stone-100 dark:border-slate-800"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    GSTR-1 JSON (Portal)
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white shrink-0 transition-colors"
            aria-label={fullscreen ? 'Exit fullscreen' : 'Expand fullscreen'}
            title={fullscreen ? 'Exit fullscreen' : 'Expand fullscreen'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      {report.summaryStats.length > 0 && (
        <div className="px-4 py-2.5 border-b border-stone-200 dark:border-slate-800 flex flex-wrap items-center gap-x-6 gap-y-2 bg-white dark:bg-[#181F26]">
          {report.summaryStats.map((stat, idx) => (
            <div key={`${stat.label}-${idx}`} className="min-w-0">
              <div className="text-[11px] uppercase tracking-wide text-stone-500 dark:text-slate-400">
                {stat.label}
              </div>
              <div
                className={`text-sm sm:text-base font-semibold font-mono-num tabular-nums ${
                  stat.tone === 'positive'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : stat.tone === 'negative'
                    ? 'text-rose-700 dark:text-rose-400'
                    : stat.tone === 'accent'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-900 dark:text-white'
                }`}
              >
                {formatReportValue(stat.value, stat.format || 'text')}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search bar for tables */}
      {!report.tAccount && viewMode === 'table' && report.rows.length > 5 && (
        <div className="px-4 py-2 border-b border-stone-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Filter rows..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-900 dark:text-slate-100 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-600"
            />
          </div>
          <div className="text-xs text-stone-500 dark:text-slate-400 font-mono-num tabular-nums">
            {filteredAndSortedRows.length} of {report.totalRowsBeforeLimit} rows
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-4 space-y-4">
        {report.tAccount ? (
          <TAccountLedger report={report} />
        ) : viewMode === 'chart' ? (
          <ReportChartView report={report} />
        ) : report.comparison ? (
          <div className="space-y-4">
            {/* Delta Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {report.comparison.deltaStats.map((d, idx) => {
                const up = d.delta >= 0;
                return (
                  <div
                    key={`${d.label}-${idx}`}
                    className="rounded-lg border border-stone-200 dark:border-slate-700 p-3 bg-stone-50/70 dark:bg-slate-800/50"
                  >
                    <div className="text-xs text-stone-500 dark:text-slate-400">{d.label}</div>
                    <div className="mt-1 text-base font-bold font-mono-num tabular-nums text-stone-900 dark:text-white">
                      {formatReportValue(d.current, d.format || 'currency')}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="text-stone-500 dark:text-slate-400 font-mono-num tabular-nums">
                        Prev: {formatReportValue(d.previous, d.format || 'currency')}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 font-semibold font-mono-num tabular-nums ${
                          up ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {d.deltaPercent !== null ? `${d.deltaPercent > 0 ? '+' : ''}${d.deltaPercent.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-600 dark:text-slate-300 mb-1.5">
                Current Period — {report.comparison.currentLabel}
              </div>
              <DataTable
                columns={report.columns}
                rows={paginatedRows}
                totalsRow={report.totalsRow}
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={handleSort}
                startIndex={(safePage - 1) * effectivePageSize}
              />
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-slate-400 mb-1.5">
                Compared Period — {report.comparison.previousLabel}
              </div>
              <DataTable
                columns={report.columns}
                rows={report.comparison.previousRows.slice(0, 25)}
                sortBy={null}
                sortDir="desc"
                onSort={() => {}}
                emptyLabel="No records in the compared period."
              />
            </div>
          </div>
        ) : (
          <DataTable
            columns={report.columns}
            rows={paginatedRows}
            totalsRow={report.totalsRow}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
            startIndex={(safePage - 1) * effectivePageSize}
          />
        )}

        {/* Notes */}
        {report.notes && report.notes.length > 0 && (
          <div className="rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2 space-y-1">
            {report.notes.map((note, idx) => (
              <p key={idx} className="text-xs text-amber-900 dark:text-amber-200">
                {note}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Footer Pagination */}
      {!report.tAccount && viewMode === 'table' && filteredAndSortedRows.length > 10 && (
        <div className="px-4 py-2.5 border-t border-stone-200 dark:border-slate-800 bg-stone-50/50 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={0}>All</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono-num tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2 py-1 rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2 py-1 rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
