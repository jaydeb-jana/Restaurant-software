export type DashboardDatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'last_90_days'
  | 'last_6_months'
  | 'this_year'
  | 'all_time'
  | 'custom';

export interface DashboardDateRange {
  preset: DashboardDatePreset;
  startDate: string | null; // YYYY-MM-DD (inclusive) or null for all_time
  endDate: string | null; // YYYY-MM-DD (inclusive) or null for all_time
}

export interface PresetOption {
  preset: Exclude<DashboardDatePreset, 'custom'>;
  label: string;
  shortLabel: string;
}

export const DASHBOARD_DATE_PRESETS: PresetOption[] = [
  { preset: 'today', label: 'Today', shortLabel: 'Today' },
  { preset: 'yesterday', label: 'Yesterday', shortLabel: 'Yesterday' },
  { preset: 'last_7_days', label: 'Last 7 Days', shortLabel: '7 Days' },
  { preset: 'last_30_days', label: 'Last 30 Days', shortLabel: '30 Days' },
  { preset: 'this_month', label: 'This Month', shortLabel: 'This Month' },
  { preset: 'last_month', label: 'Last Month', shortLabel: 'Last Month' },
  { preset: 'last_90_days', label: 'Last 3 Months', shortLabel: '3 Months' },
  { preset: 'last_6_months', label: 'Last 6 Months', shortLabel: '6 Months' },
  { preset: 'this_year', label: 'This Year', shortLabel: 'This Year' },
  { preset: 'all_time', label: 'All Time', shortLabel: 'All Time' },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatLocalDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function resolvePresetDateRange(
  preset: Exclude<DashboardDatePreset, 'custom'>,
  now: Date = new Date()
): DashboardDateRange {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = formatLocalDateIso(today);

  switch (preset) {
    case 'today':
      return { preset, startDate: todayIso, endDate: todayIso };

    case 'yesterday': {
      const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
      const yIso = formatLocalDateIso(y);
      return { preset, startDate: yIso, endDate: yIso };
    }

    case 'last_7_days': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'last_30_days': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'this_month': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return {
        preset,
        startDate: formatLocalDateIso(start),
        endDate: formatLocalDateIso(end),
      };
    }

    case 'last_90_days': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'last_6_months': {
      const start = new Date(today.getFullYear(), today.getMonth() - 5, 1);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'this_year': {
      const start = new Date(today.getFullYear(), 0, 1);
      return { preset, startDate: formatLocalDateIso(start), endDate: todayIso };
    }

    case 'all_time':
      return { preset, startDate: null, endDate: null };
  }
}

export function validateCustomDateRange(
  startDate: string,
  endDate: string
): { valid: boolean; error?: string; range?: DashboardDateRange } {
  const start = startDate.trim();
  const end = endDate.trim();
  if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
    return { valid: false, error: 'Please select both start and end dates.' };
  }
  if (start > end) {
    return { valid: false, error: 'Start date must be on or before end date.' };
  }
  return {
    valid: true,
    range: {
      preset: 'custom',
      startDate: start,
      endDate: end,
    },
  };
}

export function formatShortDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

export function formatCompactDate(isoDate: string, omitYear?: boolean): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return omitYear ? `${d} ${SHORT_MONTHS[m - 1]}` : `${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

export function formatDateRangeLabel(range: DashboardDateRange): string {
  if (range.preset !== 'custom') {
    const found = DASHBOARD_DATE_PRESETS.find((p) => p.preset === range.preset);
    if (found) return found.label;
  }
  if (!range.startDate || !range.endDate) return 'All Time';
  if (range.startDate === range.endDate) return formatShortDate(range.startDate);
  const sameYear = range.startDate.slice(0, 4) === range.endDate.slice(0, 4);
  return `${formatCompactDate(range.startDate, sameYear)} – ${formatCompactDate(range.endDate, false)}`;
}

export function buildDashboardQueryParams(
  range: DashboardDateRange,
  branchId?: number | null
): URLSearchParams {
  const params = new URLSearchParams();
  if (range.preset === 'all_time' || (!range.startDate && !range.endDate)) {
    params.set('range', 'all_time');
  } else {
    if (range.startDate) params.set('startDate', range.startDate);
    if (range.endDate) params.set('endDate', range.endDate);
  }
  if (branchId) params.set('branchId', String(branchId));
  return params;
}

export function parseQueryDateBounds(
  query: {
    startDate?: string;
    endDate?: string;
    range?: string;
    days?: string;
  },
  now: Date = new Date()
): { start: Date | null; end: Date | null; isAllTime: boolean } {
  if (query.range === 'all_time') {
    return { start: null, end: null, isAllTime: true };
  }

  const hasStart = isValidIsoDate(query.startDate);
  const hasEnd = isValidIsoDate(query.endDate);

  if (hasStart || hasEnd) {
    let startIso = hasStart ? query.startDate! : query.endDate!;
    let endIso = hasEnd ? query.endDate! : query.startDate!;
    if (startIso > endIso) {
      [startIso, endIso] = [endIso, startIso];
    }
    const [sy, sm, sd] = startIso.split('-').map(Number);
    const [ey, em, ed] = endIso.split('-').map(Number);
    const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
    const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
    return { start, end, isAllTime: false };
  }

  // Fallback for legacy ?days=N callers (default 1 = today)
  const parsedDays = Number(query.days);
  const days = Number.isFinite(parsedDays) && parsedDays >= 1 ? Math.min(3650, Math.floor(parsedDays)) : 1;
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0);
  return { start, end, isAllTime: false };
}

export function isWithinDateBounds(
  timestamp: Date | string | number,
  start: Date | null,
  end: Date | null
): boolean {
  const dt = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return false;
  if (start && dt < start) return false;
  if (end && dt > end) return false;
  return true;
}
