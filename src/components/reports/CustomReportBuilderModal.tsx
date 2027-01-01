import React, { useEffect, useState } from 'react';
import { X, BookmarkPlus, Layers } from 'lucide-react';
import type {
  CustomReportConfig,
  GeneratedReportPayload,
  ReportChartType,
  ReportDatePreset,
  ReportDefinition,
} from '../../lib/report-types';

const DATE_PRESET_OPTIONS: Array<{ value: ReportDatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'financial_year', label: 'Financial Year (Apr–Mar)' },
  { value: 'this_year', label: 'This Year' },
  { value: 'all_time', label: 'All Time' },
];

interface CustomReportBuilderModalProps {
  open: boolean;
  onClose: () => void;
  catalogue: ReportDefinition[];
  branches: Array<{ id: number; name: string; city: string }>;
  seedReport?: GeneratedReportPayload | null;
  onSave: (payload: {
    title: string;
    description: string;
    config: CustomReportConfig;
    isFavorite: boolean;
  }) => Promise<void>;
}

export const CustomReportBuilderModal: React.FC<CustomReportBuilderModalProps> = ({
  open,
  onClose,
  catalogue,
  branches,
  seedReport,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [baseReportId, setBaseReportId] = useState('sales_product_wise');
  const [combineMode, setCombineMode] = useState<CustomReportConfig['combineMode']>('none');
  const [datePreset, setDatePreset] = useState<ReportDatePreset>('this_month');
  const [branchId, setBranchId] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [limitStr, setLimitStr] = useState<string>('');
  const [compareWithPrevious, setCompareWithPrevious] = useState(false);
  const [defaultView, setDefaultView] = useState<'table' | 'chart'>('table');
  const [chartType, setChartType] = useState<ReportChartType>('bar');
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [isFavorite, setIsFavorite] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (seedReport) {
      setTitle(`${seedReport.title} (Custom)`);
      setDescription(seedReport.subtitle || '');
      setBaseReportId(seedReport.id);
      setCombineMode(
        seedReport.id === 'product_sales_purchase_combined' ? 'product_sales_purchase' : 'none'
      );
      setDatePreset(seedReport.period.preset === 'custom' ? 'this_month' : seedReport.period.preset);
      setBranchId(seedReport.period.branchId ? String(seedReport.period.branchId) : '');
      setCompareWithPrevious(Boolean(seedReport.comparison));
      setSelectedColumns(seedReport.columns.map((c) => c.key));
      setDefaultView('table');
    } else {
      setTitle('');
      setDescription('');
      setBaseReportId('sales_product_wise');
      setCombineMode('none');
      setDatePreset('this_month');
      setBranchId('');
      setSortDir('desc');
      setLimitStr('');
      setCompareWithPrevious(false);
      setDefaultView('table');
      setChartType('bar');
      setSelectedColumns([]);
    }
  }, [open, seedReport]);

  if (!open) return null;

  const availableColumns =
    seedReport && seedReport.id === baseReportId ? seedReport.columns : [];

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      setError('Please enter a report name (at least 2 characters).');
      return;
    }
    const parsedLimit = limitStr.trim() ? Number(limitStr) : null;
    if (parsedLimit !== null && (!Number.isInteger(parsedLimit) || parsedLimit <= 0)) {
      setError('Row limit must be a positive whole number.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        isFavorite,
        config: {
          baseReportId:
            combineMode === 'product_sales_purchase'
              ? 'product_sales_purchase_combined'
              : baseReportId,
          combineMode,
          datePreset,
          branchId: branchId ? Number(branchId) : null,
          sortDir,
          limit: parsedLimit,
          compareWithPrevious,
          defaultView,
          chartType,
          selectedColumns: selectedColumns.length > 0 ? selectedColumns : undefined,
        },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#181F26] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/50">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h2 className="text-base font-semibold text-stone-900 dark:text-white">
              {seedReport ? 'Save as Custom Report' : 'New Custom Report'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200/70 dark:hover:bg-slate-700"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
              Report Name
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Monthly Top Dishes vs Purchases"
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-600"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note about what this report tracks"
              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Base Report
              </label>
              <select
                value={baseReportId}
                onChange={(e) => {
                  setBaseReportId(e.target.value);
                  if (e.target.value === 'product_sales_purchase_combined') {
                    setCombineMode('product_sales_purchase');
                  } else if (combineMode === 'product_sales_purchase') {
                    setCombineMode('none');
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                {catalogue.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Combine Mode
              </label>
              <select
                value={combineMode}
                onChange={(e) =>
                  setCombineMode(e.target.value as CustomReportConfig['combineMode'])
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                <option value="none">Standard single report</option>
                <option value="product_sales_purchase">
                  Product-wise Sale & Purchase (Combined)
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Default Period
              </label>
              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as ReportDatePreset)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                {DATE_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Branch Scope
              </label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                    {b.city ? ` (${b.city})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Default View
              </label>
              <select
                value={defaultView}
                onChange={(e) => setDefaultView(e.target.value as 'table' | 'chart')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                <option value="table">Table</option>
                <option value="chart">Chart</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Sort Order
              </label>
              <select
                value={sortDir}
                onChange={(e) => setSortDir(e.target.value as 'asc' | 'desc')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white"
              >
                <option value="desc">High to Low</option>
                <option value="asc">Low to High</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                Top N Rows
              </label>
              <input
                type="number"
                min={1}
                max={2000}
                value={limitStr}
                onChange={(e) => setLimitStr(e.target.value)}
                placeholder="All rows"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-stone-900 dark:text-white font-mono-num"
              />
            </div>
          </div>

          {availableColumns.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1.5">
                Visible Columns
              </label>
              <div className="flex flex-wrap gap-2">
                {availableColumns.map((col) => {
                  const checked =
                    selectedColumns.length === 0 || selectedColumns.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                          : 'border-stone-200 dark:border-slate-700 text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(col.key)}
                        className="accent-amber-700"
                      />
                      {col.label}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={compareWithPrevious}
                onChange={(e) => setCompareWithPrevious(e.target.checked)}
                className="accent-amber-700"
              />
              Compare with previous period
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={isFavorite}
                onChange={(e) => setIsFavorite(e.target.checked)}
                className="accent-amber-700"
              />
              Pin to Favorites
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200 dark:border-slate-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-stone-300 dark:border-slate-600 text-xs font-medium text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
