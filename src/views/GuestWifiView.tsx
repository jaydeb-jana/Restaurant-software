import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Router,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Timer,
  Wifi,
  WifiOff,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { PageHeader, ModalDialog, EmptyState, SkeletonBlock } from '../components/ui/Primitives';
import { CustomSelect } from '../components/ui/CustomSelect';
import type {
  WifiConfig,
  WifiControllerType,
  WifiDashboardResponse,
  WifiSession,
  WifiSessionStatus,
} from '../types/wifi';
import type { DiningTable, OrderRecord } from '../types/restaurant';

interface GuestWifiViewProps {
  userRole: string;
}

type StatusFilter = 'all' | WifiSessionStatus;
type ActiveTab = 'sessions' | 'settings';

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

const CONTROLLER_OPTIONS: Array<{ value: WifiControllerType; label: string; hint: string }> = [
  { value: 'webhook', label: 'Custom Webhook / API', hint: 'Standard HTTP POST authorize & disconnect callbacks.' },
  { value: 'mikrotik', label: 'MikroTik Hotspot Gateway', hint: 'Connect your MikroTik router bridge webhook.' },
  { value: 'unifi', label: 'UniFi Network Controller', hint: 'Connect your UniFi hotspot authorization proxy.' },
  { value: 'omada', label: 'TP-Link Omada Controller', hint: 'Connect your Omada captive portal webhook.' },
];

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getStatusBadge(status: WifiSessionStatus): { label: string; className: string } {
  switch (status) {
    case 'active':
      return {
        label: 'Connected',
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    case 'pending':
      return {
        label: 'Waiting',
        className:
          'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
      };
    case 'expired':
      return {
        label: 'Expired',
        className:
          'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700',
      };
    case 'revoked':
      return {
        label: 'Disconnected',
        className:
          'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/70',
      };
  }
}

function computeRemainingSeconds(session: WifiSession, nowMs: number): number {
  if (session.status === 'expired' || session.status === 'revoked') return 0;
  const expiresMs = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expiresMs)) return 0;
  return Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
}

function buildPortalUrl(token: string): string {
  if (typeof window === 'undefined') return `/wifi/${token}`;
  return `${window.location.origin}/wifi/${token}`;
}

interface QrPayload {
  sessionId: string;
  connectUrl: string;
  dataUrl: string;
  ssid: string;
}

export function GuestWifiView({ userRole }: GuestWifiViewProps) {
  const qc = useQueryClient();
  const activeTenantId = useAppStore((s) => s.activeTenantId);
  const activeBranchId = useAppStore((s) => s.activeBranchId);
  const addToast = useAppStore((s) => s.addToast);

  const normalizedRole = (userRole || '').trim().toLowerCase();
  const canAccessWifi =
    normalizedRole === 'owner' ||
    normalizedRole === 'manager' ||
    normalizedRole === 'super_admin';

  const [activeTab, setActiveTab] = useState<ActiveTab>('sessions');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Grant modal state
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantOrderId, setGrantOrderId] = useState<string>('');
  const [grantTableId, setGrantTableId] = useState<string>('');
  const [grantName, setGrantName] = useState('');
  const [grantPhone, setGrantPhone] = useState('');
  const [grantDuration, setGrantDuration] = useState(60);
  const [grantMaxDevices, setGrantMaxDevices] = useState(2);

  // QR modal state
  const [qrSession, setQrSession] = useState<WifiSession | null>(null);
  const [qrData, setQrData] = useState<QrPayload | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');

  // Settings form state
  const [configDraft, setConfigDraft] = useState({
    enabled: false,
    autoGrantOnOrder: true,
    ssid: 'Guest Wi-Fi',
    defaultDurationMinutes: 60,
    maxDevicesPerOrder: 2,
    controllerType: 'webhook' as WifiControllerType,
    authorizeUrl: '',
    disconnectUrl: '',
    apiSecret: '',
    clearApiSecret: false,
    welcomeMessage: '',
  });
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [webhookTestResult, setWebhookTestResult] = useState<{ ok: boolean; note: string } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);

  // 1-second local countdown ticker
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const dashboardQuery = useQuery<WifiDashboardResponse>({
    queryKey: ['wifi-dashboard', activeTenantId, activeBranchId],
    queryFn: () => {
      const qs = activeBranchId ? `?branchId=${activeBranchId}` : '';
      return apiFetch<WifiDashboardResponse>(`/api/wifi/dashboard${qs}`);
    },
    enabled: canAccessWifi,
    refetchInterval: 15_000,
    staleTime: 5_000,
  });

  const tablesQuery = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId],
    queryFn: () => apiFetch<DiningTable[]>('/api/tables'),
    enabled: canAccessWifi && grantOpen,
    staleTime: 30_000,
  });

  const ordersQuery = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, activeBranchId],
    queryFn: () => {
      const qs = activeBranchId ? `?branchId=${activeBranchId}` : '';
      return apiFetch<OrderRecord[]>(`/api/orders${qs}`);
    },
    enabled: canAccessWifi && grantOpen,
    staleTime: 10_000,
  });

  // Hydrate settings draft from backend when loaded and not actively editing
  useEffect(() => {
    const cfg = dashboardQuery.data?.config;
    if (!cfg || settingsDirty) return;
    setConfigDraft({
      enabled: cfg.enabled,
      autoGrantOnOrder: cfg.autoGrantOnOrder,
      ssid: cfg.ssid || 'Guest Wi-Fi',
      defaultDurationMinutes: cfg.defaultDurationMinutes || 60,
      maxDevicesPerOrder: cfg.maxDevicesPerOrder || 2,
      controllerType: cfg.controllerType || 'webhook',
      authorizeUrl: cfg.authorizeUrl || '',
      disconnectUrl: cfg.disconnectUrl || '',
      apiSecret: '',
      clearApiSecret: false,
      welcomeMessage: cfg.welcomeMessage || '',
    });
    setGrantDuration(cfg.defaultDurationMinutes || 60);
    setGrantMaxDevices(cfg.maxDevicesPerOrder || 2);
  }, [dashboardQuery.data?.config, settingsDirty]);

  const activeOrders = useMemo(() => {
    const list = ordersQuery.data || [];
    return list
      .filter((o) => o.status !== 'cancelled' && o.status !== 'completed')
      .slice(0, 60);
  }, [ordersQuery.data]);

  const sessions = dashboardQuery.data?.sessions || [];
  const config = dashboardQuery.data?.config;
  const stats = dashboardQuery.data?.stats;

  // Derive live status smoothly if countdown hit 0 locally before next refetch
  const enrichedSessions = useMemo(() => {
    return sessions.map((s) => {
      const remaining = computeRemainingSeconds(s, nowMs);
      const effectiveStatus: WifiSessionStatus =
        (s.status === 'active' || s.status === 'pending') && remaining <= 0
          ? 'expired'
          : s.status;
      return { ...s, remainingSeconds: remaining, status: effectiveStatus };
    });
  }, [sessions, nowMs]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: enrichedSessions.length,
      active: 0,
      pending: 0,
      expired: 0,
      revoked: 0,
    };
    enrichedSessions.forEach((s) => {
      counts[s.status] += 1;
    });
    return counts;
  }, [enrichedSessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedSessions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.customerName.toLowerCase().includes(q) ||
        s.customerPhone.toLowerCase().includes(q) ||
        (s.orderNumber || '').toLowerCase().includes(q) ||
        (s.tableNumber || '').toLowerCase().includes(q) ||
        (s.clientDeviceLabel || '').toLowerCase().includes(q) ||
        (s.clientIp || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedSessions, statusFilter, searchQuery]);

  const openQrModal = async (session: WifiSession) => {
    setQrSession(session);
    setQrData(null);
    setQrError('');
    setQrLoading(true);
    try {
      const origin = encodeURIComponent(window.location.origin);
      const payload = await apiFetch<QrPayload>(
        `/api/wifi/sessions/${encodeURIComponent(session.id)}/qr?origin=${origin}`
      );
      setQrData(payload);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Failed to generate QR code.');
    } finally {
      setQrLoading(false);
    }
  };

  const handleCopyLink = async (session: WifiSession) => {
    const url = buildPortalUrl(session.token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(session.id);
      addToast({ type: 'success', title: 'Wi-Fi link copied', description: 'Share this direct link with the guest.' });
      window.setTimeout(() => setCopiedId((prev) => (prev === session.id ? null : prev)), 2000);
    } catch {
      addToast({ type: 'error', title: 'Copy failed', description: 'Please copy the link from the QR dialog.' });
    }
  };

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiFetch<WifiConfig>('/api/wifi/config', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: configDraft.enabled,
          autoGrantOnOrder: configDraft.autoGrantOnOrder,
          ssid: configDraft.ssid.trim(),
          defaultDurationMinutes: Number(configDraft.defaultDurationMinutes) || 60,
          maxDevicesPerOrder: Number(configDraft.maxDevicesPerOrder) || 2,
          controllerType: configDraft.controllerType,
          authorizeUrl: configDraft.authorizeUrl.trim(),
          disconnectUrl: configDraft.disconnectUrl.trim(),
          apiSecret: configDraft.apiSecret.trim() || undefined,
          clearApiSecret: configDraft.clearApiSecret || undefined,
          welcomeMessage: configDraft.welcomeMessage.trim(),
        }),
      }),
    onSuccess: () => {
      setSettingsDirty(false);
      setConfigDraft((d) => ({ ...d, apiSecret: '', clearApiSecret: false }));
      qc.invalidateQueries({ queryKey: ['wifi-dashboard'] });
      addToast({ type: 'success', title: 'Guest Wi-Fi settings saved' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Failed to save settings', description: err.message });
    },
  });

  const grantMutation = useMutation({
    mutationFn: () =>
      apiFetch<WifiSession>('/api/wifi/sessions', {
        method: 'POST',
        body: JSON.stringify({
          branchId: activeBranchId || null,
          orderId: grantOrderId ? Number(grantOrderId) : null,
          tableId: grantTableId ? Number(grantTableId) : null,
          customerName: grantName.trim(),
          customerPhone: grantPhone.trim(),
          durationMinutes: Number(grantDuration) || 60,
          maxDevices: Number(grantMaxDevices) || 2,
        }),
      }),
    onSuccess: (created) => {
      setGrantOpen(false);
      setGrantOrderId('');
      setGrantTableId('');
      setGrantName('');
      setGrantPhone('');
      qc.invalidateQueries({ queryKey: ['wifi-dashboard'] });
      addToast({
        type: 'success',
        title: 'Wi-Fi access granted',
        description: `${created.durationMinutes} min access link created for ${created.customerName}.`,
      });
      void openQrModal(created);
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not grant Wi-Fi', description: err.message });
    },
  });

  const extendMutation = useMutation({
    mutationFn: ({ id, minutes }: { id: string; minutes: number }) =>
      apiFetch<WifiSession>(`/api/wifi/sessions/${encodeURIComponent(id)}/extend`, {
        method: 'POST',
        body: JSON.stringify({ minutes }),
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['wifi-dashboard'] });
      addToast({
        type: 'success',
        title: 'Extended by 15 min',
        description: `${updated.customerName} now has ${formatCountdown(updated.remainingSeconds)} left.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Failed to extend timer', description: err.message });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<WifiSession>(`/api/wifi/sessions/${encodeURIComponent(id)}/disconnect`, {
        method: 'POST',
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['wifi-dashboard'] });
      addToast({
        type: 'info',
        title: 'Wi-Fi session disconnected',
        description: updated.routerSyncNote || `${updated.customerName} has been disconnected.`,
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Failed to disconnect', description: err.message });
    },
  });

  const handleTestWebhook = async () => {
    const targetUrl = configDraft.authorizeUrl.trim() || configDraft.disconnectUrl.trim();
    if (!targetUrl) {
      setWebhookTestResult({ ok: false, note: 'Enter an Authorize or Disconnect webhook URL first.' });
      return;
    }
    setTestingWebhook(true);
    setWebhookTestResult(null);
    try {
      const res = await apiFetch<{ ok: boolean; note: string }>('/api/wifi/test-webhook', {
        method: 'POST',
        body: JSON.stringify({
          url: targetUrl,
          apiSecret: configDraft.apiSecret.trim() || undefined,
        }),
      });
      setWebhookTestResult(res);
    } catch (err) {
      setWebhookTestResult({
        ok: false,
        note: err instanceof Error ? err.message : 'Webhook test failed.',
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleSelectOrder = (value: string) => {
    setGrantOrderId(value);
    if (!value) return;
    const ord = activeOrders.find((o) => String(o.id) === value);
    if (!ord) return;
    if (ord.tableId) setGrantTableId(String(ord.tableId));
    if (ord.customerName && !grantName.trim()) setGrantName(ord.customerName);
    if (ord.customerPhone && !grantPhone.trim()) setGrantPhone(ord.customerPhone);
  };

  if (!canAccessWifi) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-4 text-center">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
          Owner or Manager Access Required
        </h2>
        <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400">
          Guest Wi-Fi controls and router integration settings are restricted to Owner and Manager roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Guest Wi-Fi"
        description="Auto-grant time-limited direct Wi-Fi after orders — no shared password, automatic expiry."
        actions={
          <button
            type="button"
            onClick={() => {
              setGrantDuration(config?.defaultDurationMinutes || 60);
              setGrantMaxDevices(config?.maxDevicesPerOrder || 2);
              setGrantOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Grant Wi-Fi
          </button>
        }
      />

      {/* Honest Router Integration Status Banner */}
      {stats && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border text-xs sm:text-sm ${
            stats.routerConfigured
              ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800/60 dark:text-emerald-200'
              : 'bg-amber-50/75 border-amber-200/80 text-amber-950 dark:bg-amber-950/30 dark:border-amber-800/60 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {stats.routerConfigured ? (
              <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div className="leading-relaxed">
              {stats.routerConfigured ? (
                <>
                  <span className="font-semibold">Router webhook connected</span> — Guest devices are automatically authorized on your open SSID ({config?.ssid || 'Guest Wi-Fi'}) and disconnected when timers expire.
                </>
              ) : (
                <>
                  <span className="font-semibold">Token & Countdown mode</span> — Per-order direct links, QR access, and auto-expiry run live in RestoCraft. To physically disconnect phones from your Wi-Fi radio when time runs out, link a router or captive-portal webhook (MikroTik, UniFi, Omada, or Custom Webhook) in{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
                  >
                    Settings
                  </button>
                  .
                </>
              )}
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 self-start sm:self-center ${
              config?.enabled
                ? 'bg-white/80 dark:bg-stone-900/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-white/80 dark:bg-stone-900/60 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${config?.enabled ? 'bg-emerald-500' : 'bg-stone-400'}`} />
            {config?.enabled ? (config.autoGrantOnOrder ? 'Auto-Grant On' : 'Manual Only') : 'Disabled'}
          </span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: 'Connected Now',
            value: stats?.activeCount ?? 0,
            meta: config?.ssid || 'Open SSID',
            icon: Wifi,
            tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50',
          },
          {
            label: 'Waiting',
            value: stats?.pendingCount ?? 0,
            meta: 'Link created, not tapped',
            icon: Clock,
            tone: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50',
          },
          {
            label: 'Granted Today',
            value: stats?.grantedTodayCount ?? 0,
            meta: 'Since midnight',
            icon: Smartphone,
            tone: 'text-stone-700 dark:text-stone-300 bg-stone-100 dark:bg-stone-800',
          },
          {
            label: 'Auto-Disconnected',
            value: stats?.autoDisconnectedCount ?? 0,
            meta: 'Timer expired / cut off',
            icon: WifiOff,
            tone: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 truncate">
                  {card.label}
                </span>
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${card.tone}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                {card.value}
              </div>
              <span className="mt-1 text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {card.meta}
              </span>
            </div>
          );
        })}
      </div>

      {/* Primary Section Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('sessions')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'sessions'
              ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
              : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <Timer className="w-4 h-4" />
          Live Sessions
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
              : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          Settings
        </button>
      </div>

      {/* TAB 1: LIVE SESSIONS */}
      {activeTab === 'sessions' && (
        <section className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          {/* Toolbar */}
          <div className="p-4 border-b border-stone-100 dark:border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(['all', 'active', 'pending', 'expired', 'revoked'] as StatusFilter[]).map((key) => {
                const label =
                  key === 'all'
                    ? 'All'
                    : key === 'active'
                    ? 'Active'
                    : key === 'pending'
                    ? 'Pending'
                    : key === 'expired'
                    ? 'Expired'
                    : 'Revoked';
                const selected = statusFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                      selected
                        ? 'bg-stone-900 text-white border-stone-900 dark:bg-amber-600 dark:border-amber-600'
                        : 'bg-white dark:bg-stone-900/60 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:border-stone-300 dark:hover:border-stone-600'
                    }`}
                  >
                    {label} ({statusCounts[key]})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search guest, order, table, IP..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>
              <button
                type="button"
                onClick={() => dashboardQuery.refetch()}
                disabled={dashboardQuery.isFetching}
                aria-label="Refresh Wi-Fi sessions"
                className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${dashboardQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="p-4">
            {dashboardQuery.isLoading ? (
              <SkeletonBlock rows={4} />
            ) : dashboardQuery.isError ? (
              <EmptyState
                title="Could not load Guest Wi-Fi sessions"
                description={dashboardQuery.error instanceof Error ? dashboardQuery.error.message : 'Please try again.'}
                action={
                  <button
                    type="button"
                    onClick={() => dashboardQuery.refetch()}
                    className="px-4 py-2 rounded-xl bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 cursor-pointer"
                  >
                    Retry
                  </button>
                }
              />
            ) : filteredSessions.length === 0 ? (
              <EmptyState
                title={sessions.length === 0 ? 'No Guest Wi-Fi sessions yet' : 'No sessions match your filter'}
                description={
                  sessions.length === 0
                    ? 'Enable auto-grant in Settings so every new order receives a time-limited Wi-Fi link, or tap Grant Wi-Fi above to issue one now.'
                    : 'Try clearing the search query or switching the status filter.'
                }
                action={
                  sessions.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setGrantOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Grant Wi-Fi Now
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-3">
                {filteredSessions.map((session) => {
                  const badge = getStatusBadge(session.status);
                  const totalSecs = Math.max(1, session.durationMinutes * 60);
                  const pct = Math.min(100, Math.max(0, (session.remainingSeconds / totalSecs) * 100));
                  const canManage = session.status === 'active' || session.status === 'pending';

                  return (
                    <div
                      key={session.id}
                      className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-900/40 p-4 flex flex-col lg:flex-row lg:items-center gap-4"
                    >
                      {/* Guest & Order Info */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-stone-900 dark:text-stone-100 truncate">
                            {session.customerName}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.className}`}>
                            {badge.label}
                          </span>
                          {session.tableNumber && (
                            <span className="px-2 py-0.5 rounded-md bg-stone-200/70 dark:bg-stone-800 text-[11px] font-medium text-stone-700 dark:text-stone-300">
                              Table {session.tableNumber}
                              {session.tableZone ? ` · ${session.tableZone}` : ''}
                            </span>
                          )}
                          {session.orderNumber && (
                            <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                              #{session.orderNumber}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                          <span>SSID: {session.ssid}</span>
                          {session.customerPhone && <span>{session.customerPhone}</span>}
                          <span>Max {session.maxDevices} device{session.maxDevices > 1 ? 's' : ''}</span>
                          {(session.clientDeviceLabel || session.clientIp) && (
                            <span className="truncate">
                              {[session.clientDeviceLabel, session.clientIp].filter(Boolean).join(' · ')}
                            </span>
                          )}
                          {session.routerSynced && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">Router synced</span>
                          )}
                        </div>
                      </div>

                      {/* Live Countdown & Progress */}
                      <div className="lg:w-44 shrink-0">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-stone-500 dark:text-stone-400">
                            {canManage ? 'Time left' : `${session.durationMinutes} min pass`}
                          </span>
                          <span
                            className={`font-mono-num font-bold ${
                              session.status === 'active'
                                ? session.remainingSeconds < 300
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                                : session.status === 'pending'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-stone-500 dark:text-stone-400'
                            }`}
                          >
                            {canManage ? formatCountdown(session.remainingSeconds) : '00:00'}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${
                              session.status === 'active'
                                ? session.remainingSeconds < 300
                                  ? 'bg-red-500'
                                  : 'bg-emerald-500'
                                : session.status === 'pending'
                                ? 'bg-amber-500'
                                : 'bg-stone-400 dark:bg-stone-600'
                            }`}
                            style={{ width: `${canManage ? pct : 0}%` }}
                          />
                        </div>
                      </div>

                      {/* Row Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void openQrModal(session)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(session)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                        >
                          {copiedId === session.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedId === session.id ? 'Copied' : 'Copy'}
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              disabled={extendMutation.isPending}
                              onClick={() => extendMutation.mutate({ id: session.id, minutes: 15 })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              +15m
                            </button>
                            <button
                              type="button"
                              disabled={disconnectMutation.isPending}
                              onClick={() => disconnectMutation.mutate(session.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Power className="w-3.5 h-3.5" />
                              Disconnect
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: SETTINGS */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Access Policy */}
          <section className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <div>
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Access Rules
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Configure password-free direct guest Wi-Fi access and automatic timer expiry.
              </p>
            </div>

            <div className="space-y-3">
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-stone-200/80 dark:border-stone-800 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors">
                <div>
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Enable Guest Wi-Fi
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Allow staff and orders to generate direct time-limited Wi-Fi access links.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={configDraft.enabled}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, enabled: e.target.checked }));
                  }}
                  className="mt-1 w-4 h-4 accent-amber-600 cursor-pointer"
                />
              </label>

              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-stone-200/80 dark:border-stone-800 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors">
                <div>
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Auto-grant on new order
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Automatically create a guest Wi-Fi pass every time a new order is placed.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={configDraft.autoGrantOnOrder}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, autoGrantOnOrder: e.target.checked }));
                  }}
                  className="mt-1 w-4 h-4 accent-amber-600 cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Open Wi-Fi Network Name (SSID)
              </label>
              <input
                type="text"
                value={configDraft.ssid}
                maxLength={64}
                onChange={(e) => {
                  setSettingsDirty(true);
                  setConfigDraft((d) => ({ ...d, ssid: e.target.value }));
                }}
                placeholder="e.g. SpiceGarden-Guest"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Set your guest SSID as an open captive network (no shared password).
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Default Access Duration (minutes)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setSettingsDirty(true);
                      setConfigDraft((d) => ({ ...d, defaultDurationMinutes: mins }));
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      configDraft.defaultDurationMinutes === mins
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-400'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={5}
                max={720}
                value={configDraft.defaultDurationMinutes}
                onChange={(e) => {
                  setSettingsDirty(true);
                  setConfigDraft((d) => ({ ...d, defaultDurationMinutes: Number(e.target.value) || 60 }));
                }}
                className="w-32 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Max Devices per Order
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={configDraft.maxDevicesPerOrder}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, maxDevicesPerOrder: Number(e.target.value) || 2 }));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Welcome Message (Guest Portal)
              </label>
              <textarea
                rows={2}
                maxLength={220}
                value={configDraft.welcomeMessage}
                onChange={(e) => {
                  setSettingsDirty(true);
                  setConfigDraft((d) => ({ ...d, welcomeMessage: e.target.value }));
                }}
                placeholder="Enjoy free high-speed Wi-Fi while you dine with us."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-none"
              />
            </div>
          </section>

          {/* Router / Captive Portal Webhook */}
          <section className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0 text-stone-700 dark:text-stone-300">
                  <Router className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                    Router / Captive Portal Webhook
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                    Optional. Connect your router controller so phones are physically authorized and cut off from the Wi-Fi network when the timer expires.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Controller Type
                </label>
                <CustomSelect
                  value={configDraft.controllerType}
                  onChange={(val) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, controllerType: val as WifiControllerType }));
                  }}
                  options={CONTROLLER_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {CONTROLLER_OPTIONS.find((o) => o.value === configDraft.controllerType)?.hint}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Authorize Webhook URL
                </label>
                <input
                  type="url"
                  value={configDraft.authorizeUrl}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, authorizeUrl: e.target.value }));
                  }}
                  placeholder="https://router.yourdomain.com/api/guest/authorize"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Disconnect Webhook URL
                </label>
                <input
                  type="url"
                  value={configDraft.disconnectUrl}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, disconnectUrl: e.target.value }));
                  }}
                  placeholder="https://router.yourdomain.com/api/guest/disconnect"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Router API Secret / Bearer Token
                  </label>
                  {config?.hasApiSecret && !configDraft.clearApiSecret && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsDirty(true);
                        setConfigDraft((d) => ({ ...d, clearApiSecret: true, apiSecret: '' }));
                      }}
                      className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Clear saved secret
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={configDraft.apiSecret}
                  onChange={(e) => {
                    setSettingsDirty(true);
                    setConfigDraft((d) => ({ ...d, apiSecret: e.target.value, clearApiSecret: false }));
                  }}
                  placeholder={
                    config?.hasApiSecret && !configDraft.clearApiSecret
                      ? `Saved (${config.apiSecretMasked}) — enter new value to replace`
                      : 'Stored encrypted with AES-256-GCM'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
                {configDraft.clearApiSecret && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Saved secret will be removed when you click Save Settings.
                  </p>
                )}
              </div>

              {webhookTestResult && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs leading-relaxed ${
                    webhookTestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800/70 dark:text-emerald-300'
                      : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-800/70 dark:text-red-300'
                  }`}
                >
                  {webhookTestResult.note}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleTestWebhook()}
                disabled={testingWebhook}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                {testingWebhook && <Loader2 className="w-4 h-4 animate-spin" />}
                Test Connection
              </button>
              <button
                type="button"
                onClick={() => saveConfigMutation.mutate()}
                disabled={saveConfigMutation.isPending || !configDraft.ssid.trim()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {saveConfigMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Settings
              </button>
            </div>
          </section>
        </div>
      )}

      {/* GRANT WI-FI MODAL */}
      <ModalDialog
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title="Grant Guest Wi-Fi"
        subtitle="Creates a direct, password-free Wi-Fi link with an automatic countdown timer."
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setGrantOpen(false)}
              className="px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={grantMutation.isPending || !grantName.trim()}
              onClick={() => grantMutation.mutate()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {grantMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Pass & Show QR
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Link to Active Order (Optional)
            </label>
            <CustomSelect
              value={grantOrderId}
              onChange={handleSelectOrder}
              options={[
                { value: '', label: 'None (Manual Grant)' },
                ...activeOrders.map((ord) => ({
                  value: String(ord.id),
                  label: `#${ord.orderNumber} · ${ord.customerName || 'Guest'}${ord.tableNumber ? ` · T${ord.tableNumber}` : ''}`,
                })),
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Table (Optional)
            </label>
            <CustomSelect
              value={grantTableId}
              onChange={setGrantTableId}
              options={[
                { value: '', label: 'No table selected' },
                ...(tablesQuery.data || []).map((t) => ({
                  value: String(t.id),
                  label: `Table ${t.tableNumber}${t.zone ? ` · ${t.zone}` : ''}`,
                })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Customer Name *
              </label>
              <input
                type="text"
                value={grantName}
                onChange={(e) => setGrantName(e.target.value)}
                placeholder="e.g. Rahul"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Phone (Optional)
              </label>
              <input
                type="tel"
                value={grantPhone}
                onChange={(e) => setGrantPhone(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Access Time (minutes)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setGrantDuration(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    grantDuration === m
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-stone-50 dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <input
                type="number"
                min={5}
                max={720}
                value={grantDuration}
                onChange={(e) => setGrantDuration(Number(e.target.value) || 60)}
                className="w-28 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100"
              />
              <div className="flex items-center gap-2">
                <span className="text-xs text-stone-500 dark:text-stone-400">Max devices:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={grantMaxDevices}
                  onChange={(e) => setGrantMaxDevices(Number(e.target.value) || 2)}
                  className="w-20 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100"
                />
              </div>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* SESSION QR MODAL */}
      <ModalDialog
        open={Boolean(qrSession)}
        onClose={() => {
          setQrSession(null);
          setQrData(null);
          setQrError('');
        }}
        title={qrSession ? `Wi-Fi Pass · ${qrSession.customerName}` : 'Wi-Fi Pass'}
        subtitle={
          qrSession
            ? `Direct access to "${qrSession.ssid}" for ${qrSession.durationMinutes} min · No password needed.`
            : undefined
        }
        maxWidth="max-w-md"
      >
        {qrLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-500">
            <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
            <span className="text-xs">Generating QR code...</span>
          </div>
        ) : qrError ? (
          <div className="py-8 text-center text-sm text-red-600 dark:text-red-400">{qrError}</div>
        ) : qrData && qrSession ? (
          <div className="space-y-4 text-center">
            <div className="inline-block p-3 bg-white rounded-2xl border border-stone-200 shadow-sm">
              <img src={qrData.dataUrl} alt={`Wi-Fi QR for ${qrSession.customerName}`} className="w-56 h-56 mx-auto" />
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-400 space-y-1">
              <div>
                Network: <span className="font-semibold text-stone-900 dark:text-stone-100">{qrData.ssid}</span>
              </div>
              {qrSession.orderNumber && (
                <div>
                  Order <span className="font-mono-num font-semibold">#{qrSession.orderNumber}</span>
                  {qrSession.tableNumber ? ` · Table ${qrSession.tableNumber}` : ''}
                </div>
              )}
              <div>Guest scans this QR and taps <strong>Connect Wi-Fi Now</strong>. Access ends automatically when time runs out.</div>
            </div>
            <div className="flex items-center gap-2 p-2 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
              <input
                type="text"
                readOnly
                value={qrData.connectUrl}
                className="flex-1 bg-transparent text-xs text-stone-700 dark:text-stone-300 px-2 focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={() => void handleCopyLink(qrSession)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
            </div>
            <a
              href={qrData.connectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 w-full px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Open Guest Portal
            </a>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
