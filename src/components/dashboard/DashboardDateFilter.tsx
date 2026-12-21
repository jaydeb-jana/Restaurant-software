import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown, Check, X } from 'lucide-react';
import {
  DASHBOARD_DATE_PRESETS,
  formatDateRangeLabel,
  formatLocalDateIso,
  resolvePresetDateRange,
  validateCustomDateRange,
  type DashboardDatePreset,
  type DashboardDateRange,
} from '../../lib/date-range';

const QUICK_BAR_PRESETS: Array<{ preset: Exclude<DashboardDatePreset, 'custom'>; label: string }> = [
  { preset: 'today', label: 'Today' },
  { preset: 'last_7_days', label: '7 Days' },
  { preset: 'last_30_days', label: '30 Days' },
];

export function DashboardDateFilter({
  value,
  onChange,
}: {
  value: DashboardDateRange;
  onChange: (next: DashboardDateRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const todayIso = formatLocalDateIso(new Date());
  const [draftStart, setDraftStart] = useState(value.startDate || todayIso);
  const [draftEnd, setDraftEnd] = useState(value.endDate || todayIso);
  const [customError, setCustomError] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraftStart(value.startDate || todayIso);
    setDraftEnd(value.endDate || todayIso);
    setCustomError('');
  }, [open, value.startDate, value.endDate, todayIso]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const isQuickBarActive = QUICK_BAR_PRESETS.some((p) => p.preset === value.preset);
  const extendedFilterLabel = isQuickBarActive ? 'More Dates' : formatDateRangeLabel(value);

  function selectPreset(preset: Exclude<DashboardDatePreset, 'custom'>) {
    onChange(resolvePresetDateRange(preset));
    setOpen(false);
  }

  function applyCustomRange(e: React.FormEvent) {
    e.preventDefault();
    const result = validateCustomDateRange(draftStart, draftEnd);
    if (!result.valid || !result.range) {
      setCustomError(result.error || 'Invalid date range.');
      return;
    }
    setCustomError('');
    onChange(result.range);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative flex flex-nowrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
      {/* Quick Segmented Pills */}
      <div
        className="flex items-center p-0.5 sm:p-1 bg-stone-200/70 dark:bg-stone-800 rounded-lg shrink-0"
        role="group"
        aria-label="Quick date range presets"
      >
        {QUICK_BAR_PRESETS.map((opt) => {
          const active = value.preset === opt.preset;
          return (
            <button
              key={opt.preset}
              type="button"
              onClick={() => selectPreset(opt.preset)}
              aria-pressed={active}
              className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Extended Presets & Custom Range Trigger */}
      <button
        type="button"
        data-testid="dashboard-date-filter-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`flex-1 sm:flex-initial min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
          !isQuickBarActive
            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
        }`}
      >
        <Calendar className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate sm:max-w-[165px]">{extendedFilterLabel}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {/* Responsive Popover (Centered modal on mobile, anchored right popover on sm+) */}
      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-stone-950/45 sm:hidden"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Filter dashboard date range"
            data-testid="dashboard-date-filter-popover"
            className="fixed inset-x-4 top-20 z-50 sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[340px] rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  Select Date Range
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close date filter"
                className="p-1 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Preset Options Grid */}
            <div className="p-3.5 space-y-3.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-2">
                  Quick Periods
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DASHBOARD_DATE_PRESETS.map((opt) => {
                    const selected = value.preset === opt.preset;
                    return (
                      <button
                        key={opt.preset}
                        type="button"
                        data-testid={`date-preset-${opt.preset}`}
                        onClick={() => selectPreset(opt.preset)}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors text-left ${
                          selected
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-semibold'
                            : 'border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/40 text-stone-700 dark:text-stone-300 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-100/70 dark:hover:bg-stone-800/70'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Date Range Form */}
              <form
                onSubmit={applyCustomRange}
                className="pt-3 border-t border-stone-200/80 dark:border-stone-800 space-y-2.5"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                  Custom Date Range
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                      From Date
                    </span>
                    <input
                      type="date"
                      data-testid="custom-start-date"
                      value={draftStart}
                      max={todayIso}
                      onChange={(e) => {
                        setDraftStart(e.target.value);
                        setCustomError('');
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                      To Date
                    </span>
                    <input
                      type="date"
                      data-testid="custom-end-date"
                      value={draftEnd}
                      max={todayIso}
                      onChange={(e) => {
                        setDraftEnd(e.target.value);
                        setCustomError('');
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600"
                    />
                  </label>
                </div>
                {customError && (
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                    {customError}
                  </p>
                )}
                <button
                  type="submit"
                  data-testid="apply-custom-date-btn"
                  className="w-full py-2 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors"
                >
                  Apply Date Range
                </button>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
