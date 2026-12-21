import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface CustomDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (ymd: string) => void;
  placeholder?: string;
  label?: string;
  minDate?: string;
  maxDate?: string;
  rangeStart?: string;
  rangeEnd?: string;
  disabled?: boolean;
  className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseYmd(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDisplayDate(ymd: string): string {
  const dt = parseYmd(ymd);
  if (!dt) return '';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

type CalendarViewMode = 'days' | 'months' | 'years';

export function CustomDatePicker({
  value,
  onChange,
  placeholder = 'Select date',
  label,
  minDate,
  maxDate,
  rangeStart,
  rangeEnd,
  disabled = false,
  className = '',
}: CustomDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('days');
  const [isMobile, setIsMobile] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 312,
  });

  const [viewYear, setViewYear] = useState(() => (parseYmd(value) || new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parseYmd(value) || new Date()).getMonth());
  const [yearPageStart, setYearPageStart] = useState(() => new Date().getFullYear() - 8);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const todayYmd = useMemo(() => toYmd(new Date()), []);
  const yesterdayYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toYmd(d);
  }, []);
  const weekAgoYmd = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toYmd(d);
  }, []);

  // Reset calendar view ONLY when opened (not when user toggles month/year picker!)
  useEffect(() => {
    if (!open) return;
    const base = parseYmd(value) || new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setYearPageStart(base.getFullYear() - 7);
    setViewMode('days');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Layout & outside-click listeners
  useEffect(() => {
    if (!open) return;

    const updateLayout = () => {
      const mobile = window.innerWidth < 640;
      setIsMobile(mobile);
      if (!mobile && triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const width = 312;
        const estimatedHeight = 376;
        let left = rect.left;
        if (left + width > window.innerWidth - 12) {
          left = Math.max(12, window.innerWidth - width - 12);
        }
        const spaceBelow = window.innerHeight - rect.bottom;
        const top =
          spaceBelow >= estimatedHeight || rect.top < estimatedHeight
            ? Math.min(window.innerHeight - estimatedHeight - 12, rect.bottom + 6)
            : Math.max(12, rect.top - estimatedHeight - 6);
        setPos({ top, left, width });
      }
    };

    updateLayout();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewMode((current) => {
          if (current !== 'days') return 'days';
          setOpen(false);
          return 'days';
        });
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', updateLayout);
    window.addEventListener('scroll', updateLayout, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('scroll', updateLayout, true);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      ymd: string;
      day: number;
      inCurrentMonth: boolean;
      disabled: boolean;
    }> = [];

    for (let i = firstDay - 1; i >= 0; i -= 1) {
      const day = prevMonthDays - i;
      const dt = new Date(viewYear, viewMonth - 1, day);
      const ymd = toYmd(dt);
      cells.push({
        ymd,
        day,
        inCurrentMonth: false,
        disabled: Boolean((minDate && ymd < minDate) || (maxDate && ymd > maxDate)),
      });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dt = new Date(viewYear, viewMonth, day);
      const ymd = toYmd(dt);
      cells.push({
        ymd,
        day,
        inCurrentMonth: true,
        disabled: Boolean((minDate && ymd < minDate) || (maxDate && ymd > maxDate)),
      });
    }

    const totalNeeded = 42;
    for (let day = 1; cells.length < totalNeeded; day += 1) {
      const dt = new Date(viewYear, viewMonth + 1, day);
      const ymd = toYmd(dt);
      cells.push({
        ymd,
        day,
        inCurrentMonth: false,
        disabled: Boolean((minDate && ymd < minDate) || (maxDate && ymd > maxDate)),
      });
    }

    return cells;
  }, [viewYear, viewMonth, minDate, maxDate]);

  const yearGrid = useMemo(
    () => Array.from({ length: 12 }, (_, idx) => yearPageStart + idx),
    [yearPageStart]
  );

  function stepNav(delta: number) {
    if (viewMode === 'years') {
      setYearPageStart((prev) => prev + delta * 12);
      return;
    }
    if (viewMode === 'months') {
      setViewYear((prev) => prev + delta);
      return;
    }
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }

  function pickDate(ymd: string) {
    if ((minDate && ymd < minDate) || (maxDate && ymd > maxDate)) return;
    onChange(ymd);
    setOpen(false);
  }

  function isShortcutDisabled(ymd: string) {
    return Boolean((minDate && ymd < minDate) || (maxDate && ymd > maxDate));
  }

  const effectiveStart = rangeStart && rangeEnd ? (rangeStart <= rangeEnd ? rangeStart : rangeEnd) : '';
  const effectiveEnd = rangeStart && rangeEnd ? (rangeStart <= rangeEnd ? rangeEnd : rangeStart) : '';

  const calendarContent = (
    <div
      ref={panelRef}
      style={
        isMobile
          ? undefined
          : {
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              width: pos.width,
            }
      }
      onClick={(e) => e.stopPropagation()}
      className={`z-[185] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl shadow-slate-950/25 dark:shadow-black/60 p-3.5 select-none ${
        isMobile ? 'w-full max-w-[340px]' : ''
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
            {label || placeholder}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {value ? `Selected: ${formatDisplayDate(value)}` : 'No date selected'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          aria-label="Close calendar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Month & Year Navigation Bar */}
      <div className="flex items-center justify-between gap-1.5 mb-3">
        <button
          type="button"
          onClick={() => stepNav(-1)}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          aria-label="Previous"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 justify-center">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'months' ? 'days' : 'months'))}
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
              viewMode === 'months'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            <span>{MONTHS[viewMonth]}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <button
            type="button"
            onClick={() => {
              setYearPageStart(viewYear - 5);
              setViewMode((m) => (m === 'years' ? 'days' : 'years'));
            }}
            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-semibold font-mono-num transition-colors ${
              viewMode === 'years'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            <span>{viewYear}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => stepNav(1)}
          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          aria-label="Next"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* View Mode: Months Grid */}
      {viewMode === 'months' ? (
        <div className="grid grid-cols-3 gap-2 py-2 min-h-[244px] content-start">
          {MONTHS_SHORT.map((mName, idx) => {
            const isCurrent = idx === viewMonth;
            const isThisMonth =
              new Date().getFullYear() === viewYear && new Date().getMonth() === idx;
            return (
              <button
                key={mName}
                type="button"
                onClick={() => {
                  setViewMonth(idx);
                  setViewMode('days');
                }}
                className={`h-11 rounded-xl text-xs font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                    : isThisMonth
                      ? 'border border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {mName}
              </button>
            );
          })}
        </div>
      ) : viewMode === 'years' ? (
        <div className="grid grid-cols-3 gap-2 py-2 min-h-[244px] content-start">
          {yearGrid.map((yr) => {
            const isCurrent = yr === viewYear;
            const isThisYear = new Date().getFullYear() === yr;
            return (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setViewYear(yr);
                  setViewMode('months');
                }}
                className={`h-11 rounded-xl text-xs font-mono-num font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm'
                    : isThisYear
                      ? 'border border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {yr}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              const isSelected = value === cell.ymd;
              const isToday = todayYmd === cell.ymd;
              const inRange =
                effectiveStart &&
                effectiveEnd &&
                cell.ymd >= effectiveStart &&
                cell.ymd <= effectiveEnd;
              const isRangeEdge =
                Boolean(effectiveStart && effectiveEnd) &&
                (cell.ymd === effectiveStart || cell.ymd === effectiveEnd);

              return (
                <button
                  key={cell.ymd}
                  type="button"
                  disabled={cell.disabled}
                  onClick={() => pickDate(cell.ymd)}
                  className={`relative h-9 rounded-lg text-xs font-mono-num transition-colors flex flex-col items-center justify-center disabled:opacity-25 disabled:cursor-not-allowed ${
                    isSelected || isRangeEdge
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-bold shadow-sm'
                      : isToday
                        ? 'bg-amber-100 dark:bg-amber-900/50 border-2 border-amber-500 text-amber-900 dark:text-amber-200 font-bold hover:bg-amber-200/80'
                        : inRange
                          ? 'bg-amber-50 dark:bg-amber-900/25 text-amber-950 dark:text-amber-200 font-medium'
                          : cell.inCurrentMonth
                            ? 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            : 'text-slate-300 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span>{cell.day}</span>
                  {isToday && (
                    <span
                      className={`absolute bottom-1 w-1 h-1 rounded-full ${
                        isSelected || isRangeEdge
                          ? 'bg-amber-400 dark:bg-amber-500'
                          : 'bg-amber-600 dark:bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Quick Shortcuts Footer (Clear keeps calendar open!) */}
      <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isShortcutDisabled(todayYmd)}
            onClick={() => pickDate(todayYmd)}
            className="h-7 px-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 hover:bg-amber-100 text-[11px] font-semibold text-amber-800 dark:text-amber-300 disabled:opacity-35"
          >
            Today
          </button>
          <button
            type="button"
            disabled={isShortcutDisabled(yesterdayYmd)}
            onClick={() => pickDate(yesterdayYmd)}
            className="h-7 px-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-35"
          >
            Yesterday
          </button>
          <button
            type="button"
            disabled={isShortcutDisabled(weekAgoYmd)}
            onClick={() => pickDate(weekAgoYmd)}
            className="h-7 px-2 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-35"
          >
            -7d
          </button>
        </div>

        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              // Keep calendar open so user sees Today highlighted and can pick another date
              const now = new Date();
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
              setViewMode('days');
            }}
            className="h-7 px-2.5 rounded-md text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-9 px-2.5 rounded-lg border bg-white dark:bg-slate-900 flex items-center justify-between gap-2 text-xs transition-colors disabled:opacity-50 ${
          open
            ? 'border-slate-900 dark:border-slate-200 ring-2 ring-slate-900/10 dark:ring-slate-200/15'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <span
          className={`flex items-center gap-1.5 truncate ${
            value
              ? 'text-slate-900 dark:text-slate-100 font-medium font-mono-num'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{value ? formatDisplayDate(value) : placeholder}</span>
        </span>
        {value && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onChange('');
              }
            }}
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 shrink-0"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobile ? (
            <div
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[180] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            >
              {calendarContent}
            </div>
          ) : (
            calendarContent
          ),
          document.body
        )}
    </div>
  );
}
