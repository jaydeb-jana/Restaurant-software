import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Globe,
  Laptop,
  Loader2,
  MapPin,
  Monitor,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Smartphone,
  Store,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  AUDIT_CATEGORIES,
  AUDIT_ROLES,
  formatAuditActionLabel,
  formatAuditCategoryLabel,
  formatAuditHourAxisLabel,
  formatAuditHourRange,
  formatAuditHourShort,
  type ClientDeviceInfo,
} from '../../lib/audit-meta';
import { useAppStore } from '../../store/useAppStore';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { CustomSelect } from '../ui/CustomSelect';
import { ModalDialog } from '../ui/Primitives';
import {
  capitalize,
  formatInr,
  type AdminAuditLogRow,
  type AdminTenantRow,
} from './adminTypes';

interface HourlyBucket {
  hour: number;
  count: number;
}

interface AuditCursor {
  createdAt: string;
  id: number;
}

interface AuditLogsApiResponse {
  logs: AdminAuditLogRow[];
  totalCount?: number;
  hasMore: boolean;
  nextCursor: AuditCursor | null;
  nextOffset: number | null;
  hourlyBuckets?: HourlyBucket[];
  availableActions?: string[];
}

interface IpLocationInfo {
  ip: string;
  isPrivate: boolean;
  city: string;
  region: string;
  country: string;
  postal: string;
  isp: string;
  timezone: string;
  label: string;
}

type DatePresetId = 'today' | 'yesterday' | '7d' | '30d' | 'all' | 'custom';
type ExportFormat = 'csv' | 'html' | 'json';

interface AuditFilterState {
  datePreset: DatePresetId;
  fromDate: string;
  toDate: string;
  fromHour: string;
  toHour: string;
  tenantId: string;
  category: string;
  role: string;
  action: string;
  search: string;
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPresetRange(preset: DatePresetId): { fromDate: string; toDate: string } {
  const now = new Date();
  const today = toLocalYmd(now);
  if (preset === 'today') return { fromDate: today, toDate: today };
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    const ys = toLocalYmd(y);
    return { fromDate: ys, toDate: ys };
  }
  if (preset === '7d') {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { fromDate: toLocalYmd(s), toDate: today };
  }
  if (preset === '30d') {
    const s = new Date(now);
    s.setDate(s.getDate() - 29);
    return { fromDate: toLocalYmd(s), toDate: today };
  }
  return { fromDate: '', toDate: '' };
}

function createInitialFilters(): AuditFilterState {
  const range = getPresetRange('7d');
  return {
    datePreset: '7d',
    fromDate: range.fromDate,
    toDate: range.toDate,
    fromHour: '',
    toHour: '',
    tenantId: 'ALL',
    category: 'ALL',
    role: 'ALL',
    action: 'ALL',
    search: '',
  };
}

function createEmptyFilters(): AuditFilterState {
  return {
    datePreset: 'all',
    fromDate: '',
    toDate: '',
    fromHour: '',
    toHour: '',
    tenantId: 'ALL',
    category: 'ALL',
    role: 'ALL',
    action: 'ALL',
    search: '',
  };
}

function formatDayHeading(ymd: string): { title: string; subtitle: string } {
  const now = new Date();
  const today = toLocalYmd(now);
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  const yesterday = toLocalYmd(yest);

  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const full = dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (ymd === today) return { title: 'Today', subtitle: full };
  if (ymd === yesterday) return { title: 'Yesterday', subtitle: full };
  return { title: full, subtitle: '' };
}

function formatShortDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(dt.getTime())) return ymd;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime12hWithSeconds(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
    .toUpperCase();
}

function formatShortDateFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildMetaProofPairs(meta?: Record<string, unknown>): Array<{ label: string; value: string }> {
  if (!meta || typeof meta !== 'object') return [];
  const pairs: Array<{ label: string; value: string }> = [];

  if (meta.orderNumber) pairs.push({ label: 'Order #', value: String(meta.orderNumber) });
  if (meta.itemName) pairs.push({ label: 'Item', value: String(meta.itemName) });
  if (meta.customerName) pairs.push({ label: 'Customer', value: String(meta.customerName) });
  if (meta.targetName) pairs.push({ label: 'Staff Member', value: String(meta.targetName) });
  if (meta.code) pairs.push({ label: 'Coupon', value: String(meta.code) });
  if (meta.beforeTotal !== undefined && meta.afterTotal !== undefined) {
    pairs.push({
      label: 'Bill Total',
      value: `${formatInr(Number(meta.beforeTotal))} → ${formatInr(Number(meta.afterTotal))}`,
    });
  }
  if (meta.beforeDiscount !== undefined && meta.afterDiscount !== undefined) {
    pairs.push({
      label: 'Discount',
      value: `${formatInr(Number(meta.beforeDiscount))} → ${formatInr(Number(meta.afterDiscount))}`,
    });
  }
  if (meta.beforePrice !== undefined && meta.afterPrice !== undefined) {
    pairs.push({
      label: 'Price Change',
      value: `${formatInr(Number(meta.beforePrice))} → ${formatInr(Number(meta.afterPrice))}`,
    });
  }
  if (meta.beforeStock !== undefined && meta.afterStock !== undefined) {
    pairs.push({
      label: 'Stock',
      value: `${meta.beforeStock} → ${meta.afterStock}${meta.unit ? ` ${meta.unit}` : ''}`,
    });
  }
  if (meta.beforeRole !== undefined && meta.afterRole !== undefined && meta.beforeRole !== meta.afterRole) {
    pairs.push({
      label: 'Role Change',
      value: `${capitalize(String(meta.beforeRole))} → ${capitalize(String(meta.afterRole))}`,
    });
  }
  if (
    meta.beforeStatus !== undefined &&
    meta.afterStatus !== undefined &&
    meta.beforeStatus !== meta.afterStatus
  ) {
    pairs.push({
      label: 'Status Change',
      value: `${capitalize(String(meta.beforeStatus))} → ${capitalize(String(meta.afterStatus))}`,
    });
  }
  if (meta.fromStatus !== undefined && meta.toStatus !== undefined) {
    pairs.push({
      label: 'Order Status',
      value: `${capitalize(String(meta.fromStatus))} → ${capitalize(String(meta.toStatus))}`,
    });
  }
  if (meta.method) pairs.push({ label: 'Method', value: String(meta.method) });
  if (meta.refundMethod) pairs.push({ label: 'Refund Via', value: String(meta.refundMethod) });
  if (meta.referenceNo) pairs.push({ label: 'Reference', value: String(meta.referenceNo) });
  if (meta.retainedInr && Number(meta.retainedInr) > 0) {
    pairs.push({ label: 'Retained', value: formatInr(Number(meta.retainedInr)) });
  }
  if (meta.balanceAfterInr !== undefined) {
    pairs.push({ label: 'Wallet After', value: formatInr(Number(meta.balanceAfterInr)) });
  }
  if (meta.toTable) {
    pairs.push({
      label: 'Table Transfer',
      value: `Table #${meta.fromTableId ?? 'none'} → Table ${meta.toTable}`,
    });
  }
  if (meta.permissionsChanged) pairs.push({ label: 'Permissions', value: 'Modified' });
  if (meta.passwordReset) pairs.push({ label: 'Password', value: 'Reset by admin/owner' });
  if (meta.upiChanged) pairs.push({ label: 'UPI ID', value: 'Changed' });
  if (meta.reason) pairs.push({ label: 'Reason', value: String(meta.reason) });

  // Include any additional meaningful meta fields not already mapped above
  const skipKeys = new Set([
    'orderNumber',
    'itemName',
    'customerName',
    'targetName',
    'code',
    'beforeTotal',
    'afterTotal',
    'beforeDiscount',
    'afterDiscount',
    'beforePrice',
    'afterPrice',
    'beforeStock',
    'afterStock',
    'unit',
    'beforeRole',
    'afterRole',
    'beforeStatus',
    'afterStatus',
    'fromStatus',
    'toStatus',
    'method',
    'refundMethod',
    'referenceNo',
    'retainedInr',
    'balanceAfterInr',
    'fromTableId',
    'toTable',
    'permissionsChanged',
    'passwordReset',
    'upiChanged',
    'reason',
    'location',
    'userAgent',
    'device',
  ]);
  for (const [k, v] of Object.entries(meta)) {
    if (skipKeys.has(k) || v === null || v === undefined || v === '') continue;
    const label = k
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    const valStr = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? v.join(', ') : String(v);
    pairs.push({ label, value: valStr });
  }

  return pairs;
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatFullDateTime12h(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dateStr = d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return `${dateStr} at ${formatTime12hWithSeconds(iso)}`;
}

export function AdminAuditLogsTab({ tenants }: { tenants: AdminTenantRow[] }) {
  const { addToast } = useAppStore();
  const tzOffsetMin = useMemo(() => new Date().getTimezoneOffset(), []);

  // Applied filters control the loaded dataset; modalDraft only updates when user clicks Confirm
  const [appliedFilters, setAppliedFilters] = useState<AuditFilterState>(() => createInitialFilters());
  const [searchInput, setSearchInput] = useState('');
  const [filtersModalOpen, setFiltersModalOpen] = useState(false);
  const [modalDraft, setModalDraft] = useState<AuditFilterState>(() => createInitialFilters());

  // Download menu state
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  // Data state (fast cursor infinite scroll: 20 events per batch)
  const [logs, setLogs] = useState<AdminAuditLogRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<AuditCursor | null>(null);
  const [hourlyBuckets, setHourlyBuckets] = useState<HourlyBucket[]>(() =>
    Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  );
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Activity Details modal state
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogRow | null>(null);
  const [ipInfo, setIpInfo] = useState<IpLocationInfo | null>(null);
  const [ipInfoLoading, setIpInfoLoading] = useState(false);
  const reqIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);
  const clientIpCacheRef = useRef<Map<string, IpLocationInfo>>(new Map());

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (!downloadMenuRef.current?.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownloadMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [downloadMenuOpen]);

  const buildQueryString = useCallback(
    (
      filters: AuditFilterState,
      options?: {
        limitValue?: number;
        cursor?: AuditCursor | null;
        skipMeta?: boolean;
        format?: ExportFormat;
      }
    ) => {
      const p = new URLSearchParams();
      p.set('tzOffsetMin', String(tzOffsetMin));
      p.set('limit', String(options?.limitValue ?? 20));
      if (options?.format) p.set('format', options.format);
      if (options?.skipMeta) p.set('skipMeta', '1');
      if (options?.cursor) {
        p.set('cursorCreatedAt', options.cursor.createdAt);
        p.set('cursorId', String(options.cursor.id));
      }
      if (filters.fromDate) p.set('fromDate', filters.fromDate);
      if (filters.toDate) p.set('toDate', filters.toDate);
      if (filters.fromHour !== '') p.set('fromHour', filters.fromHour);
      if (filters.toHour !== '') p.set('toHour', filters.toHour);
      if (filters.tenantId !== 'ALL') p.set('tenantId', filters.tenantId);
      if (filters.category !== 'ALL') p.set('category', filters.category);
      if (filters.role !== 'ALL') p.set('role', filters.role);
      if (filters.action !== 'ALL') p.set('action', filters.action);
      if (filters.search.trim()) p.set('search', filters.search.trim());
      return p.toString();
    },
    [tzOffsetMin]
  );

  const fetchLogs = useCallback(
    async (filters: AuditFilterState, append = false, cursor: AuditCursor | null = null) => {
      if (append && loadingMoreRef.current) return;
      const myReqId = append ? reqIdRef.current : ++reqIdRef.current;
      if (append) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setLoading(true);
        setNextCursor(null);
      }
      setErrorMsg('');

      try {
        const qs = buildQueryString(filters, {
          limitValue: 20,
          cursor: append ? cursor : null,
          skipMeta: append,
        });
        const res = await apiFetch<AuditLogsApiResponse>(`/api/super-admin/audit-logs?${qs}`);
        if (myReqId !== reqIdRef.current) return;
        if (append) {
          setLogs((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            return [...prev, ...res.logs.filter((item) => !seen.has(item.id))];
          });
        } else {
          setLogs(res.logs);
          setTotalCount(res.totalCount ?? res.logs.length);
          setHourlyBuckets(
            (res.hourlyBuckets || []).map((b) => ({ hour: b.hour, count: Number(b.count || 0) }))
          );
          if (Array.isArray(res.availableActions) && res.availableActions.length > 0) {
            setAvailableActions(res.availableActions);
          }
        }
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor || null);
      } catch (err) {
        if (myReqId !== reqIdRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load audit logs.');
      } finally {
        if (myReqId === reqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [buildQueryString]
  );

  useEffect(() => {
    void fetchLogs(appliedFilters, false, null);
  }, [appliedFilters, fetchLogs]);

  // Automatic scroll-to-load using IntersectionObserver (zero DB pressure — keyset + skipMeta=1)
  useEffect(() => {
    const sentinel = scrollSentinelRef.current;
    if (!sentinel || !hasMore || loading || loadingMore || !nextCursor) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !loadingMoreRef.current) {
          void fetchLogs(appliedFilters, true, nextCursor);
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, nextCursor, appliedFilters, fetchLogs]);

  // Load IP location ONLY when the user opens View Details (cached in memory, zero DB load)
  useEffect(() => {
    if (!selectedLog) {
      setIpInfo(null);
      setIpInfoLoading(false);
      return;
    }
    const savedLoc =
      selectedLog.metaJson && typeof selectedLog.metaJson.location === 'string'
        ? selectedLog.metaJson.location.trim()
        : '';
    const ip = (selectedLog.ipAddress || '').trim();
    if (!ip) {
      setIpInfo(
        savedLoc
          ? {
              ip: '',
              isPrivate: false,
              city: '',
              region: '',
              country: '',
              postal: '',
              isp: '',
              timezone: '',
              label: savedLoc,
            }
          : null
      );
      setIpInfoLoading(false);
      return;
    }

    const cached = clientIpCacheRef.current.get(ip);
    if (cached) {
      setIpInfo(cached);
      setIpInfoLoading(false);
      return;
    }

    let cancelled = false;
    setIpInfo(null);
    setIpInfoLoading(true);
    apiFetch<IpLocationInfo>(`/api/super-admin/audit-logs/ip-info?ip=${encodeURIComponent(ip)}`)
      .then((info) => {
        if (cancelled) return;
        const merged =
          info.label === 'Location unavailable' && savedLoc ? { ...info, label: savedLoc } : info;
        clientIpCacheRef.current.set(ip, merged);
        setIpInfo(merged);
      })
      .catch(() => {
        if (cancelled) return;
        if (savedLoc) {
          setIpInfo({
            ip,
            isPrivate: false,
            city: '',
            region: '',
            country: '',
            postal: '',
            isp: '',
            timezone: '',
            label: savedLoc,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setIpInfoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedLog]);

  // Quick date shortcut buttons apply IMMEDIATELY — no confirmation required
  function handleInstantPreset(preset: DatePresetId) {
    const range = getPresetRange(preset);
    setAppliedFilters((prev) => ({
      ...prev,
      datePreset: preset,
      fromDate: range.fromDate,
      toDate: range.toDate,
    }));
  }

  function handleSearchSubmit() {
    setAppliedFilters((prev) => ({ ...prev, search: searchInput.trim() }));
  }

  function openFiltersModal() {
    setModalDraft({ ...appliedFilters, search: searchInput.trim() });
    setFiltersModalOpen(true);
  }

  function confirmModalFilters() {
    // Final safety guarantee: From Date <= To Date & From Hour <= To Hour
    let nextFromDate = modalDraft.fromDate;
    let nextToDate = modalDraft.toDate;
    if (nextFromDate && nextToDate && nextFromDate > nextToDate) {
      nextToDate = nextFromDate;
    }

    let nextFromHour = modalDraft.fromHour;
    let nextToHour = modalDraft.toHour;
    if (nextFromHour !== '' && nextToHour !== '' && Number(nextFromHour) > Number(nextToHour)) {
      nextToHour = nextFromHour;
    }

    const next: AuditFilterState = {
      ...modalDraft,
      fromDate: nextFromDate,
      toDate: nextToDate,
      fromHour: nextFromHour,
      toHour: nextToHour,
      search: searchInput.trim(),
    };
    setAppliedFilters(next);
    setFiltersModalOpen(false);
  }

  function handleHourBarClick(hour: number) {
    const hs = String(hour);
    const clearing = appliedFilters.fromHour === hs && appliedFilters.toHour === hs;
    setAppliedFilters((prev) => ({
      ...prev,
      fromHour: clearing ? '' : hs,
      toHour: clearing ? '' : hs,
    }));
  }

  function clearAllFilters() {
    const empty = createEmptyFilters();
    setSearchInput('');
    setModalDraft(empty);
    setAppliedFilters(empty);
    setFiltersModalOpen(false);
  }

  function removeSingleAppliedFilter(
    key: 'date' | 'hour' | 'tenantId' | 'category' | 'role' | 'action' | 'search'
  ) {
    if (key === 'search') setSearchInput('');
    setAppliedFilters((prev) => {
      switch (key) {
        case 'date':
          return { ...prev, datePreset: 'all', fromDate: '', toDate: '' };
        case 'hour':
          return { ...prev, fromHour: '', toHour: '' };
        case 'tenantId':
          return { ...prev, tenantId: 'ALL' };
        case 'category':
          return { ...prev, category: 'ALL' };
        case 'role':
          return { ...prev, role: 'ALL' };
        case 'action':
          return { ...prev, action: 'ALL' };
        case 'search':
          return { ...prev, search: '' };
      }
    });
  }

  async function handleExport(format: ExportFormat) {
    setDownloadMenuOpen(false);
    setExportingFormat(format);
    try {
      const qs = buildQueryString(appliedFilters, { limitValue: 5000, format });
      const token = useAppStore.getState().firebaseUser?.idToken;
      const resp = await fetch(`/api/super-admin/audit-logs/export?${qs}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        throw new Error('Export failed.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-logs-${toLocalYmd(new Date())}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      addToast({
        type: 'success',
        title:
          format === 'csv'
            ? 'CSV spreadsheet downloaded'
            : format === 'html'
              ? 'Styled HTML report downloaded'
              : 'AI-ready JSON file downloaded',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to download report',
      });
    } finally {
      setExportingFormat(null);
    }
  }

  const appliedAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (appliedFilters.fromHour !== '' || appliedFilters.toHour !== '') count++;
    if (appliedFilters.tenantId !== 'ALL') count++;
    if (appliedFilters.category !== 'ALL') count++;
    if (appliedFilters.role !== 'ALL') count++;
    if (appliedFilters.action !== 'ALL') count++;
    return count;
  }, [appliedFilters]);

  const appliedChips = useMemo(() => {
    const chips: Array<{
      key: 'date' | 'hour' | 'tenantId' | 'category' | 'role' | 'action' | 'search';
      label: string;
    }> = [];
    if (appliedFilters.fromDate || appliedFilters.toDate) {
      const dLabel =
        appliedFilters.datePreset === 'today'
          ? 'Today'
          : appliedFilters.datePreset === 'yesterday'
            ? 'Yesterday'
            : appliedFilters.datePreset === '7d'
              ? 'Last 7 Days'
              : appliedFilters.datePreset === '30d'
                ? 'Last 30 Days'
                : `${appliedFilters.fromDate ? formatShortDate(appliedFilters.fromDate) : 'Any'} – ${appliedFilters.toDate ? formatShortDate(appliedFilters.toDate) : 'Any'}`;
      chips.push({ key: 'date', label: `Date: ${dLabel}` });
    }
    if (appliedFilters.fromHour !== '' || appliedFilters.toHour !== '') {
      const hFrom =
        appliedFilters.fromHour !== ''
          ? formatAuditHourShort(Number(appliedFilters.fromHour))
          : '12:00 AM';
      const hTo =
        appliedFilters.toHour !== ''
          ? formatAuditHourShort(Number(appliedFilters.toHour))
          : '11:59 PM';
      chips.push({ key: 'hour', label: `Time: ${hFrom} – ${hTo}` });
    }
    if (appliedFilters.tenantId !== 'ALL') {
      const shopName =
        appliedFilters.tenantId === 'PLATFORM'
          ? 'Platform Admin Only'
          : tenants.find((t) => String(t.id) === appliedFilters.tenantId)?.name ||
            `Shop #${appliedFilters.tenantId}`;
      chips.push({ key: 'tenantId', label: `Shop: ${shopName}` });
    }
    if (appliedFilters.category !== 'ALL') {
      chips.push({
        key: 'category',
        label: `Category: ${formatAuditCategoryLabel(appliedFilters.category)}`,
      });
    }
    if (appliedFilters.role !== 'ALL') {
      chips.push({ key: 'role', label: `Role: ${capitalize(appliedFilters.role)}` });
    }
    if (appliedFilters.action !== 'ALL') {
      chips.push({ key: 'action', label: `Action: ${formatAuditActionLabel(appliedFilters.action)}` });
    }
    if (appliedFilters.search.trim()) {
      chips.push({ key: 'search', label: `Search: "${appliedFilters.search.trim()}"` });
    }
    return chips;
  }, [appliedFilters, tenants]);

  const maxHourCount = useMemo(
    () => Math.max(1, ...hourlyBuckets.map((b) => b.count)),
    [hourlyBuckets]
  );

  // Enforce From Hour <= To Hour in dropdown options
  const fromHourOptions = useMemo(() => {
    const maxH = modalDraft.toHour !== '' ? Number(modalDraft.toHour) : 23;
    return [
      { value: '', label: 'Any time' },
      ...Array.from({ length: 24 }, (_, h) => ({
        value: String(h),
        label: formatAuditHourShort(h),
        disabled: h > maxH,
      })),
    ];
  }, [modalDraft.toHour]);

  const toHourOptions = useMemo(() => {
    const minH = modalDraft.fromHour !== '' ? Number(modalDraft.fromHour) : 0;
    return [
      { value: '', label: 'Any time' },
      ...Array.from({ length: 24 }, (_, h) => ({
        value: String(h),
        label: formatAuditHourShort(h),
        disabled: h < minH,
      })),
    ];
  }, [modalDraft.fromHour]);

  // Searchable by Shop Name, Owner Name, Email, AND Mobile Number!
  const shopOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Shops & Platform' },
      { value: 'PLATFORM', label: 'Platform Admin Only' },
      ...tenants.map((t) => {
        const contactParts = [
          t.email,
          t.ownerEmail && t.ownerEmail !== t.email ? t.ownerEmail : '',
          t.phone,
          t.ownerPhone && t.ownerPhone !== t.phone ? t.ownerPhone : '',
        ].filter(Boolean);
        return {
          value: String(t.id),
          label: t.name,
          description: contactParts.join(' · ') || undefined,
        };
      }),
    ],
    [tenants]
  );

  const actionOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Actions' },
      ...availableActions.map((a) => ({ value: a, label: formatAuditActionLabel(a) })),
    ],
    [availableActions]
  );

  const groupedByDay = useMemo(() => {
    const dayMap = new Map<
      string,
      {
        dayKey: string;
        total: number;
        hours: Map<number, { hour: number; total: number; items: AdminAuditLogRow[] }>;
      }
    >();

    for (const log of logs) {
      const dt = new Date(log.createdAt);
      const dayKey = Number.isNaN(dt.getTime()) ? 'unknown' : toLocalYmd(dt);
      const hour = Number.isNaN(dt.getTime()) ? 0 : dt.getHours();

      let dayBucket = dayMap.get(dayKey);
      if (!dayBucket) {
        dayBucket = { dayKey, total: 0, hours: new Map() };
        dayMap.set(dayKey, dayBucket);
      }
      dayBucket.total += 1;

      let hourBucket = dayBucket.hours.get(hour);
      if (!hourBucket) {
        hourBucket = { hour, total: 0, items: [] };
        dayBucket.hours.set(hour, hourBucket);
      }
      hourBucket.total += 1;
      hourBucket.items.push(log);
    }

    return Array.from(dayMap.values())
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
      .map((d) => ({
        ...d,
        hours: Array.from(d.hours.values()).sort((a, b) => b.hour - a.hour),
      }));
  }, [logs]);

  const selectedSingleHour =
    appliedFilters.fromHour !== '' && appliedFilters.fromHour === appliedFilters.toHour
      ? Number(appliedFilters.fromHour)
      : null;

  return (
    <div className="space-y-4">
      {/* Compact Toolbar: Search + Floating Filters + Download + Instant Date Presets */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchSubmit();
                  }
                }}
                placeholder="Search staff, email, order #, shop, IP, details..."
                className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search text"
                  onClick={() => {
                    setSearchInput('');
                    if (appliedFilters.search) {
                      setAppliedFilters((prev) => ({ ...prev, search: '' }));
                    }
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleSearchSubmit}
              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold shrink-0 transition-colors"
            >
              Search
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openFiltersModal}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                appliedAdvancedFilterCount > 0
                  ? 'border-slate-900 dark:border-slate-200 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Filters{appliedAdvancedFilterCount > 0 ? ` (${appliedAdvancedFilterCount})` : ''}
              </span>
            </button>

            <div ref={downloadMenuRef} className="relative flex-1 sm:flex-none">
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((v) => !v)}
                disabled={exportingFormat !== null}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-60 transition-colors"
              >
                {exportingFormat !== null ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Download</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {downloadMenuOpen && (
                <div className="absolute right-0 top-10 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] shadow-xl shadow-slate-950/15 dark:shadow-black/50 p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => void handleExport('csv')}
                    className="w-full flex items-start gap-2.5 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        CSV Spreadsheet
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Clean formatted rows for Excel &amp; Sheets
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExport('html')}
                    className="w-full flex items-start gap-2.5 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        HTML Report
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Styled report to view offline or print PDF
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExport('json')}
                    className="w-full flex items-start gap-2.5 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <FileCode2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        JSON (for AI Prompt)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Structured data with ready AI prompt
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Instant Date Shortcut Pills — Apply Immediately on Click */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'all', label: 'All Days' },
            ] as Array<{ id: DatePresetId; label: string }>
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleInstantPreset(preset.id)}
              className={`h-7 px-3 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                appliedFilters.datePreset === preset.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Active Applied Filter Chips */}
        {appliedChips.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            {appliedChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => removeSingleAppliedFilter(chip.key)}
                  className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 px-2 py-1"
            >
              Remove all
            </button>
          </div>
        )}
      </div>

      {/* Floating Filters Modal Overlay */}
      <ModalDialog
        open={filtersModalOpen}
        onClose={() => setFiltersModalOpen(false)}
        title="Filter Audit Logs"
        subtitle="Select your filters below and press Confirm to load results."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                From Date
              </label>
              <CustomDatePicker
                label="Select From Date"
                placeholder="Start date"
                value={modalDraft.fromDate}
                rangeStart={modalDraft.fromDate}
                rangeEnd={modalDraft.toDate}
                maxDate={modalDraft.toDate || undefined}
                onChange={(ymd) =>
                  setModalDraft((prev) => ({
                    ...prev,
                    datePreset: ymd || prev.toDate ? 'custom' : 'all',
                    fromDate: ymd,
                    toDate: ymd && prev.toDate && ymd > prev.toDate ? ymd : prev.toDate,
                  }))
                }
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                To Date
              </label>
              <CustomDatePicker
                label="Select To Date"
                placeholder="End date"
                value={modalDraft.toDate}
                rangeStart={modalDraft.fromDate}
                rangeEnd={modalDraft.toDate}
                minDate={modalDraft.fromDate || undefined}
                onChange={(ymd) =>
                  setModalDraft((prev) => ({
                    ...prev,
                    datePreset: ymd || prev.fromDate ? 'custom' : 'all',
                    toDate: ymd,
                    fromDate: ymd && prev.fromDate && ymd < prev.fromDate ? ymd : prev.fromDate,
                  }))
                }
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                From Hour (AM/PM)
              </label>
              <CustomSelect
                ariaLabel="From hour"
                size="sm"
                value={modalDraft.fromHour}
                onChange={(val) =>
                  setModalDraft((prev) => ({
                    ...prev,
                    fromHour: val,
                    toHour:
                      val !== '' && prev.toHour !== '' && Number(val) > Number(prev.toHour)
                        ? val
                        : prev.toHour,
                  }))
                }
                options={fromHourOptions}
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                To Hour (AM/PM)
              </label>
              <CustomSelect
                ariaLabel="To hour"
                size="sm"
                value={modalDraft.toHour}
                onChange={(val) =>
                  setModalDraft((prev) => ({
                    ...prev,
                    toHour: val,
                    fromHour:
                      val !== '' && prev.fromHour !== '' && Number(val) < Number(prev.fromHour)
                        ? val
                        : prev.fromHour,
                  }))
                }
                options={toHourOptions}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Shop / Account
              </label>
              <CustomSelect
                ariaLabel="Filter by shop"
                size="sm"
                searchable
                searchPlaceholder="Search shop name, email, or mobile number..."
                value={modalDraft.tenantId}
                onChange={(val) => setModalDraft((prev) => ({ ...prev, tenantId: val }))}
                options={shopOptions}
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Category
              </label>
              <CustomSelect
                ariaLabel="Filter by category"
                size="sm"
                value={modalDraft.category}
                onChange={(val) => setModalDraft((prev) => ({ ...prev, category: val }))}
                options={[{ value: 'ALL', label: 'All Categories' }, ...AUDIT_CATEGORIES]}
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Actor Role
              </label>
              <CustomSelect
                ariaLabel="Filter by role"
                size="sm"
                value={modalDraft.role}
                onChange={(val) => setModalDraft((prev) => ({ ...prev, role: val }))}
                options={[{ value: 'ALL', label: 'All Roles' }, ...AUDIT_ROLES]}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Specific Action
              </label>
              <CustomSelect
                ariaLabel="Filter by action"
                size="sm"
                searchable
                searchPlaceholder="Search action..."
                value={modalDraft.action}
                onChange={(val) => setModalDraft((prev) => ({ ...prev, action: val }))}
                options={actionOptions}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFiltersModalOpen(false)}
                className="h-9 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmModalFilters}
                className="inline-flex items-center gap-1.5 h-9 px-5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold shadow-sm transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm</span>
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Interactive 24-Hour Activity Strip (Clean Unified Color — No Risk Marks) */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>Hourly Activity</span>
            <span className="text-[11px] font-normal text-slate-500">
              {selectedSingleHour !== null
                ? `· Filtered to ${formatAuditHourRange(selectedSingleHour)}`
                : appliedFilters.fromHour !== '' || appliedFilters.toHour !== ''
                  ? `· ${appliedFilters.fromHour !== '' ? formatAuditHourShort(Number(appliedFilters.fromHour)) : '12:00 AM'} – ${appliedFilters.toHour !== '' ? formatAuditHourShort(Number(appliedFilters.toHour)) : '11:59 PM'}`
                  : '· Tap any hour to inspect'}
            </span>
          </div>
          {(appliedFilters.fromHour !== '' || appliedFilters.toHour !== '') && (
            <button
              type="button"
              onClick={() => removeSingleAppliedFilter('hour')}
              className="text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              Show all 24 hours
            </button>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-1 min-w-[580px] items-end h-16">
            {hourlyBuckets.map((b) => {
              const heightPct =
                b.count > 0 ? Math.max(14, Math.round((b.count / maxHourCount) * 100)) : 4;
              const isSelected = selectedSingleHour === b.hour;
              return (
                <button
                  key={b.hour}
                  type="button"
                  onClick={() => handleHourBarClick(b.hour)}
                  title={`${formatAuditHourRange(b.hour)} — ${b.count} event${b.count === 1 ? '' : 's'}`}
                  className="group flex flex-col items-center justify-end h-full gap-1 focus:outline-none"
                >
                  <div className="w-full flex-1 flex items-end">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-all ${
                        isSelected
                          ? 'bg-slate-900 dark:bg-white ring-2 ring-slate-400/70'
                          : b.count > 0
                            ? 'bg-slate-400/85 group-hover:bg-slate-700 dark:bg-slate-600 dark:group-hover:bg-slate-400'
                            : 'bg-slate-100 dark:bg-slate-800/80'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[9px] font-mono-num leading-none whitespace-nowrap ${
                      isSelected
                        ? 'font-bold text-slate-900 dark:text-white'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {formatAuditHourAxisLabel(b.hour)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Day-by-Day -> Hour-by-Hour Timeline */}
      {errorMsg && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void fetchLogs(appliedFilters, false, null)}
            className="font-semibold underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl py-14 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading audit trail...</span>
        </div>
      ) : groupedByDay.length === 0 ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl py-14 px-4 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No matching audit events
          </p>
          <p className="text-xs text-slate-500">
            Try expanding the date range, clearing hour filters, or removing active filters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDay.map((day) => {
            const heading = formatDayHeading(day.dayKey);
            return (
              <section
                key={day.dayKey}
                className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden"
              >
                {/* Day Header */}
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {heading.title}
                    </span>
                    {heading.subtitle && (
                      <span className="text-[11px] text-slate-500">{heading.subtitle}</span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono-num text-slate-600 dark:text-slate-400">
                    {day.total} loaded
                  </span>
                </div>

                {/* Hour-by-Hour Groups — Always Visible (No Hide/Unhide) */}
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {day.hours.map((hr) => {
                    const hourKey = `${day.dayKey}-${hr.hour}`;
                    return (
                      <div key={hourKey}>
                        <div className="w-full px-4 py-2 bg-slate-50/50 dark:bg-slate-900/30 border-b border-slate-100 dark:border-slate-800/70 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="font-mono-num text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              {formatAuditHourRange(hr.hour)}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 font-mono-num">
                            {hr.total} event{hr.total === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {hr.items.map((log) => {
                            const actorLabel = log.actorName?.trim() || log.actorEmail;

                            return (
                              <div
                                key={log.id}
                                className="px-4 py-3 hover:bg-slate-50/60 dark:hover:bg-slate-800/20 transition-colors"
                              >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="font-mono-num text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                                        {formatTime12hWithSeconds(log.createdAt)}
                                      </span>
                                      <span className="font-mono-num text-[10.5px] text-slate-400 shrink-0">
                                        {formatShortDateFromIso(log.createdAt)}
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                        {formatAuditActionLabel(log.action)}
                                      </span>
                                      {log.category && (
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          · {formatAuditCategoryLabel(log.category)}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                                        <User className="w-3 h-3 shrink-0" />
                                        <span className="truncate">{actorLabel}</span>
                                        <span className="text-slate-400">
                                          ({capitalize(log.actorRole)})
                                        </span>
                                      </span>
                                      <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                                        <Store className="w-3 h-3 shrink-0" />
                                        <span className="truncate">
                                          {log.tenantName || 'Platform'}
                                        </span>
                                      </span>
                                    </div>

                                    {log.details && (
                                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                                        {log.details}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 sm:pl-3">
                                    {typeof log.amountInr === 'number' && log.amountInr !== 0 && (
                                      <span className="font-mono-num text-xs font-bold text-slate-800 dark:text-slate-200">
                                        {formatInr(Math.abs(log.amountInr))}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedLog(log)}
                                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-900 hover:text-white hover:border-slate-900 dark:hover:bg-slate-100 dark:hover:text-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>View Details</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {/* Infinite Scroll Sentinel + Progress Status */}
          <div ref={scrollSentinelRef} className="py-3 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <span className="font-mono-num">
              Showing {logs.length.toLocaleString('en-IN')} of{' '}
              {totalCount.toLocaleString('en-IN')} events
            </span>
            {loadingMore && (
              <div className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading more events...</span>
              </div>
            )}
            {!loadingMore && hasMore && nextCursor && (
              <button
                type="button"
                onClick={() => void fetchLogs(appliedFilters, true, nextCursor)}
                className="h-8 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Load more
              </button>
            )}
            {!hasMore && logs.length > 0 && (
              <span className="text-[11px] text-slate-400">All matching events loaded</span>
            )}
          </div>
        </div>
      )}

      {/* Full Activity Details Modal */}
      <ModalDialog
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog ? formatAuditActionLabel(selectedLog.action) : 'Activity Details'}
        subtitle={
          selectedLog
            ? `${formatAuditCategoryLabel(selectedLog.category || 'platform')} · Event #${selectedLog.id}`
            : ''
        }
        maxWidth="max-w-lg"
      >
        {selectedLog && (() => {
          const proofPairs = buildMetaProofPairs(selectedLog.metaJson);
          const userAgentStr =
            selectedLog.metaJson && typeof selectedLog.metaJson.userAgent === 'string'
              ? selectedLog.metaJson.userAgent
              : '';
          const dev =
            selectedLog.metaJson &&
            selectedLog.metaJson.device &&
            typeof selectedLog.metaJson.device === 'object' &&
            !Array.isArray(selectedLog.metaJson.device)
              ? (selectedLog.metaJson.device as ClientDeviceInfo)
              : null;

          const deviceName = dev?.model || '';
          const browserOs =
            [dev?.browser, dev?.os].filter(Boolean).join(' · ') ||
            selectedLog.deviceLabel ||
            'Not recorded';
          const isMobileDevice =
            dev?.type === 'Mobile' ||
            /android|iphone/i.test(selectedLog.deviceLabel || '') ||
            /android|iphone/i.test(userAgentStr);
          const hardwareParts = [
            dev?.cores ? `${dev.cores} cores` : '',
            dev?.memoryGb ? `${dev.memoryGb} GB RAM` : '',
            dev?.arch || '',
          ].filter(Boolean);
          const netModeParts = [dev?.network || '', dev?.mode || ''].filter(Boolean);
          const langTzParts = [dev?.lang || '', dev?.tz || ''].filter(Boolean);
          return (
            <div className="space-y-4 text-xs">
              {/* What Happened */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  What Happened
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {formatAuditActionLabel(selectedLog.action)}
                </div>
                {selectedLog.details && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {selectedLog.details}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500">
                  <span>
                    <strong className="text-slate-700 dark:text-slate-200">Action Code:</strong>{' '}
                    <span className="font-mono-num">{selectedLog.action}</span>
                  </span>
                  <span>
                    <strong className="text-slate-700 dark:text-slate-200">Target:</strong>{' '}
                    <span className="font-mono-num">
                      {selectedLog.entityType}
                      {selectedLog.entityId ? ` #${selectedLog.entityId}` : ''}
                    </span>
                  </span>
                  {typeof selectedLog.amountInr === 'number' && selectedLog.amountInr !== 0 && (
                    <span>
                      <strong className="text-slate-700 dark:text-slate-200">Amount:</strong>{' '}
                      <span className="font-mono-num font-bold text-slate-900 dark:text-slate-100">
                        {formatInr(Math.abs(selectedLog.amountInr))}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* When & Who */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <Clock className="w-3.5 h-3.5" />
                    <span>When</span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 font-mono-num">
                    {formatFullDateTime12h(selectedLog.createdAt)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatRelativeTime(selectedLog.createdAt)}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <User className="w-3.5 h-3.5" />
                    <span>Performed By</span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {selectedLog.actorName || selectedLog.actorEmail}
                  </div>
                  <div className="text-[11px] text-slate-500 break-all">
                    {selectedLog.actorName ? `${selectedLog.actorEmail} · ` : ''}
                    {capitalize(selectedLog.actorRole)}
                  </div>
                  <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <Store className="w-3 h-3 shrink-0" />
                    <span>{selectedLog.tenantName || 'Platform Admin'}</span>
                  </div>
                </div>
              </div>

              {/* Device, IP & Approximate Location */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Device, Network &amp; Location
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-start gap-2">
                    {isMobileDevice ? (
                      <Smartphone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    ) : (
                      <Laptop className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400">Device Name / Model</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {deviceName || (dev?.type ? `${dev.type} device` : 'Not available')}
                      </div>
                      {!deviceName && !dev && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Older log — new events capture full device name
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2">
                    <Laptop className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400">Browser &amp; OS</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {browserOs}
                        {dev?.type ? ` · ${dev.type}` : ''}
                      </div>
                    </div>
                  </div>

                  {dev?.screen && (
                    <div className="flex items-start gap-2">
                      <Monitor className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400">Screen &amp; Display</div>
                        <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                          {dev.screen}
                        </div>
                        {dev.viewport && (
                          <div className="text-[10.5px] font-mono-num text-slate-500">
                            Window: {dev.viewport}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {hardwareParts.length > 0 && (
                    <div className="flex items-start gap-2">
                      <Cpu className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400">Hardware</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {hardwareParts.join(' · ')}
                        </div>
                        {typeof dev?.touch === 'boolean' && (
                          <div className="text-[10.5px] text-slate-500">
                            Touch screen: {dev.touch ? 'Yes' : 'No'}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {netModeParts.length > 0 && (
                    <div className="flex items-start gap-2">
                      <Wifi className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400">Connection &amp; Mode</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {netModeParts.join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}

                  {langTzParts.length > 0 && (
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400">Language &amp; Timezone</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {langTzParts.join(' · ')}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2">
                    <Globe className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-400">IP Address</div>
                      <div className="font-mono-num font-semibold text-slate-900 dark:text-slate-100 break-all">
                        {selectedLog.ipAddress || 'Not recorded'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 sm:col-span-2">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] text-slate-400">Approximate Location</div>
                      {ipInfoLoading ? (
                        <div className="inline-flex items-center gap-1.5 text-slate-500 mt-0.5">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Checking location...</span>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ipInfo?.label || 'Not available'}
                          </div>
                          {(ipInfo?.isp || ipInfo?.timezone || ipInfo?.postal) && (
                            <div className="text-[11px] text-slate-500">
                              {[
                                ipInfo.isp ? `Network: ${ipInfo.isp}` : '',
                                ipInfo.postal ? `PIN: ${ipInfo.postal}` : '',
                                ipInfo.timezone ? `TZ: ${ipInfo.timezone}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {userAgentStr && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400 mb-0.5">Browser Agent</div>
                    <div className="text-[10.5px] font-mono-num text-slate-500 break-all leading-relaxed">
                      {userAgentStr}
                    </div>
                  </div>
                )}
              </div>

              {/* Additional Recorded Metadata */}
              {proofPairs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Recorded Details
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {proofPairs.map((pair, idx) => (
                      <div
                        key={`${pair.label}-${idx}`}
                        className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 px-3 py-2"
                      >
                        <div className="text-[10px] text-slate-400">{pair.label}</div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {pair.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </ModalDialog>
    </div>
  );
}
