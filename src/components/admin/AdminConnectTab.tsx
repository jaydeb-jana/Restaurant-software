import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  Mail,
  MessageCircle,
  QrCode,
  RefreshCw,
  Send,
  Trash2,
  Unplug,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { ModalDialog } from '../ui/Primitives';
import { AdminToggleSwitch, formatCompactDateTime } from './adminTypes';

export interface PlatformMessagingSettingsDto {
  inAppDelaySeconds: number;
  emailDelaySeconds: number;
  whatsappIntervalMinutes: number;
  whatsappTypingMode: 'auto' | 'manual';
  whatsappTypingSeconds: number;
  resendEnabled: boolean;
  resendHasApiKey: boolean;
  resendApiKeyMasked: string;
  resendFromEmail: string;
  resendFromName: string;
  resendReplyTo: string;
  resendLastTestAt: string | null;
  resendLastStatus: string;
  waEnabled: boolean;
  waProviderType: 'evolution' | 'custom_qr';
  waGatewayUrl: string;
  waHasApiKey: boolean;
  waApiKeyMasked: string;
  waInstanceName: string;
  waConnectionState: 'disconnected' | 'connecting' | 'open';
  waConnectedPhone: string;
  waLastCheckedAt: string | null;
  updatedAt: string;
}

export function AdminConnectTab() {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const { data, isLoading } = useQuery<{ settings: PlatformMessagingSettingsDto }>({
    queryKey: ['super-admin-messaging-settings'],
    queryFn: () => apiFetch('/api/super-admin/messaging-settings'),
  });

  const s = data?.settings;

  // Resend form state
  const [resendEnabled, setResendEnabled] = useState(false);
  const [resendApiKey, setResendApiKey] = useState('');
  const [resendFromEmail, setResendFromEmail] = useState('');
  const [resendFromName, setResendFromName] = useState('RestoCraft');
  const [resendReplyTo, setResendReplyTo] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('');
  const [confirmDisconnectResend, setConfirmDisconnectResend] = useState(false);

  // WhatsApp third-party QR gateway form state
  const [waEnabled, setWaEnabled] = useState(false);
  const [waProviderType, setWaProviderType] = useState<'evolution' | 'custom_qr'>('evolution');
  const [waGatewayUrl, setWaGatewayUrl] = useState('');
  const [waGatewayApiKey, setWaGatewayApiKey] = useState('');
  const [waInstanceName, setWaInstanceName] = useState('default');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [testWaPhone, setTestWaPhone] = useState('');
  const [testWaMessage, setTestWaMessage] = useState('');
  const [confirmDisconnectWa, setConfirmDisconnectWa] = useState(false);

  useEffect(() => {
    if (!s) return;
    setResendEnabled(s.resendEnabled);
    setResendFromEmail(s.resendFromEmail);
    setResendFromName(s.resendFromName || 'RestoCraft');
    setResendReplyTo(s.resendReplyTo);
    setWaEnabled(s.waEnabled);
    setWaProviderType(s.waProviderType);
    setWaGatewayUrl(s.waGatewayUrl);
    setWaInstanceName(s.waInstanceName || 'default');
  }, [s]);

  const saveResendMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: PlatformMessagingSettingsDto }>('/api/super-admin/messaging-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          resendEnabled,
          ...(resendApiKey.trim() ? { resendApiKey: resendApiKey.trim() } : {}),
          resendFromEmail: resendFromEmail.trim(),
          resendFromName: resendFromName.trim(),
          resendReplyTo: resendReplyTo.trim(),
        }),
      }),
    onSuccess: (res) => {
      setResendApiKey('');
      queryClient.setQueryData(['super-admin-messaging-settings'], res);
      addToast({ type: 'success', title: 'Resend email settings saved' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const testResendMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; settings: PlatformMessagingSettingsDto }>(
        '/api/super-admin/messaging-settings/resend/test',
        {
          method: 'POST',
          body: JSON.stringify({ toEmail: testEmailTo.trim() }),
        }
      ),
    onSuccess: (res) => {
      queryClient.setQueryData(['super-admin-messaging-settings'], { settings: res.settings });
      addToast({ type: 'success', title: 'Test email sent via Resend' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const disconnectResendMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: PlatformMessagingSettingsDto }>(
        '/api/super-admin/messaging-settings/resend',
        { method: 'DELETE' }
      ),
    onSuccess: (res) => {
      setConfirmDisconnectResend(false);
      setResendApiKey('');
      queryClient.setQueryData(['super-admin-messaging-settings'], res);
      addToast({ type: 'success', title: 'Resend disconnected' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const saveWaMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: PlatformMessagingSettingsDto }>('/api/super-admin/messaging-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          waEnabled,
          waProviderType,
          waGatewayUrl: waGatewayUrl.trim(),
          waInstanceName: waInstanceName.trim() || 'default',
          ...(waGatewayApiKey.trim() ? { waGatewayApiKey: waGatewayApiKey.trim() } : {}),
        }),
      }),
    onSuccess: (res) => {
      setWaGatewayApiKey('');
      queryClient.setQueryData(['super-admin-messaging-settings'], res);
      addToast({ type: 'success', title: 'WhatsApp gateway settings saved' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const fetchQrMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        ok: boolean;
        state: 'open' | 'connecting' | 'disconnected';
        qrDataUrl: string;
        pairingCode?: string;
        settings: PlatformMessagingSettingsDto;
      }>('/api/super-admin/messaging-settings/whatsapp/qr', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      setQrDataUrl(res.qrDataUrl || '');
      setPairingCode(res.pairingCode || '');
      queryClient.setQueryData(['super-admin-messaging-settings'], { settings: res.settings });
      if (res.state === 'open') {
        addToast({ type: 'success', title: 'WhatsApp is already connected' });
      } else if (res.qrDataUrl) {
        addToast({ type: 'success', title: 'Scan the QR code in WhatsApp' });
      } else {
        addToast({ type: 'info', title: 'Gateway connected — no QR returned yet' });
      }
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const checkWaStatusMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        ok: boolean;
        state: 'open' | 'connecting' | 'disconnected';
        phone: string;
        settings: PlatformMessagingSettingsDto;
      }>('/api/super-admin/messaging-settings/whatsapp/status'),
    onSuccess: (res) => {
      queryClient.setQueryData(['super-admin-messaging-settings'], { settings: res.settings });
      if (res.state === 'open') {
        setQrDataUrl('');
        setPairingCode('');
        addToast({ type: 'success', title: 'WhatsApp connected' });
      } else {
        addToast({ type: 'info', title: `WhatsApp state: ${res.state}` });
      }
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const testWaMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; typingMs: number }>(
        '/api/super-admin/messaging-settings/whatsapp/test',
        {
          method: 'POST',
          body: JSON.stringify({
            phone: testWaPhone.trim(),
            message: testWaMessage.trim() || undefined,
          }),
        }
      ),
    onSuccess: (res) => {
      const sec = Math.round(res.typingMs / 100) / 10;
      addToast({ type: 'success', title: `Test WhatsApp sent (typed ${sec}s)` });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  const disconnectWaMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: PlatformMessagingSettingsDto }>(
        '/api/super-admin/messaging-settings/whatsapp/disconnect',
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      setConfirmDisconnectWa(false);
      setQrDataUrl('');
      setPairingCode('');
      queryClient.setQueryData(['super-admin-messaging-settings'], res);
      addToast({ type: 'success', title: 'WhatsApp disconnected' });
    },
    onError: (err: Error) => addToast({ type: 'error', title: err.message }),
  });

  if (isLoading || !s) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[1, 2].map((slot) => (
          <div
            key={slot}
            className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl rc-skeleton shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div className="h-4 w-36 rounded-md rc-skeleton" />
                <div className="h-3 w-52 rounded-md rc-skeleton-soft max-w-full" />
              </div>
            </div>
            <div className="h-10 w-full rounded-lg rc-skeleton-soft" />
            <div className="h-10 w-full rounded-lg rc-skeleton-soft" />
            <div className="h-10 w-32 rounded-lg rc-skeleton" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      {/* 1. Email Connection via Resend API */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Email (Resend API)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Connect your Resend API key to send broadcast emails automatically
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
              s.resendHasApiKey && s.resendEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            {s.resendHasApiKey && s.resendEnabled && <CheckCircle2 className="w-3 h-3" />}
            {s.resendHasApiKey && s.resendEnabled ? 'Connected' : 'Not Connected'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Enable Resend Sending
            </div>
            <div className="text-[11px] text-slate-500">
              Delay: {s.emailDelaySeconds}s between emails
            </div>
          </div>
          <AdminToggleSwitch
            checked={resendEnabled}
            onChange={setResendEnabled}
            label="Enable Resend email sending"
          />
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Resend API Key {s.resendHasApiKey && <span className="text-emerald-600">({s.resendApiKeyMasked})</span>}
            </label>
            <input
              type="password"
              value={resendApiKey}
              onChange={(e) => setResendApiKey(e.target.value)}
              placeholder={s.resendHasApiKey ? 'Leave blank to keep saved key' : 're_xxxxxxxxxxxxxxxxxxxx'}
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 font-mono-num"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                From Email *
              </label>
              <input
                type="email"
                value={resendFromEmail}
                onChange={(e) => setResendFromEmail(e.target.value)}
                placeholder="noreply@yourdomain.com"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                From Name
              </label>
              <input
                type="text"
                value={resendFromName}
                onChange={(e) => setResendFromName(e.target.value)}
                placeholder="RestoCraft"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Reply-To Email (optional)
            </label>
            <input
              type="email"
              value={resendReplyTo}
              onChange={(e) => setResendReplyTo(e.target.value)}
              placeholder="support@yourdomain.com"
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={saveResendMutation.isPending}
            onClick={() => saveResendMutation.mutate()}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            {saveResendMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Resend Settings</span>
          </button>

          {s.resendHasApiKey && (
            <button
              type="button"
              onClick={() => setConfirmDisconnectResend(true)}
              className="h-9 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>

        {/* Test Email */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Verify Connection (Send Test Email)
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={testEmailTo}
              onChange={(e) => setTestEmailTo(e.target.value)}
              placeholder="you@example.com"
              className="flex-1 h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              disabled={!s.resendHasApiKey || !testEmailTo.includes('@') || testResendMutation.isPending}
              onClick={() => testResendMutation.mutate()}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {testResendMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Send Test</span>
            </button>
          </div>
          {s.resendLastStatus && (
            <div className="text-[11px] text-slate-500">
              Last status: {s.resendLastStatus}
              {s.resendLastTestAt ? ` · ${formatCompactDateTime(s.resendLastTestAt)}` : ''}
            </div>
          )}
        </div>
      </section>

      {/* 2. WhatsApp via Third-Party QR Code API Gateway */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                WhatsApp (Third-Party QR API)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Connect via an external QR login API gateway (Evolution API / custom HTTP gateway)
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
              s.waConnectionState === 'open'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                : s.waConnectionState === 'connecting'
                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            {s.waConnectionState === 'open' && <CheckCircle2 className="w-3 h-3" />}
            {s.waConnectionState === 'open'
              ? 'Connected'
              : s.waConnectionState === 'connecting'
              ? 'Scan QR'
              : 'Disconnected'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Enable WhatsApp Sending
            </div>
            <div className="text-[11px] text-slate-500">
              Interval: {s.whatsappIntervalMinutes} min · Typing:{' '}
              {s.whatsappTypingMode === 'auto'
                ? 'Auto (human-like)'
                : `${s.whatsappTypingSeconds}s`}
            </div>
          </div>
          <AdminToggleSwitch
            checked={waEnabled}
            onChange={setWaEnabled}
            label="Enable WhatsApp sending"
          />
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Gateway Format
              </label>
              <CustomSelect
                ariaLabel="WhatsApp gateway provider format"
                size="sm"
                value={waProviderType}
                onChange={(v) => setWaProviderType(v as 'evolution' | 'custom_qr')}
                options={[
                  { value: 'evolution', label: 'Evolution API (v1/v2)' },
                  { value: 'custom_qr', label: 'Custom QR HTTP API' },
                ]}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Instance Name
              </label>
              <input
                type="text"
                value={waInstanceName}
                onChange={(e) => setWaInstanceName(e.target.value)}
                placeholder="default"
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Gateway API URL *
            </label>
            <input
              type="url"
              value={waGatewayUrl}
              onChange={(e) => setWaGatewayUrl(e.target.value)}
              placeholder="https://wa-api.yourdomain.com"
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              API Key {s.waHasApiKey && <span className="text-emerald-600">({s.waApiKeyMasked})</span>}
            </label>
            <input
              type="password"
              value={waGatewayApiKey}
              onChange={(e) => setWaGatewayApiKey(e.target.value)}
              placeholder={s.waHasApiKey ? 'Leave blank to keep saved key' : 'Enter gateway API key'}
              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-mono-num"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={saveWaMutation.isPending}
            onClick={() => saveWaMutation.mutate()}
            className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            {saveWaMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Gateway</span>
          </button>

          <button
            type="button"
            disabled={!s.waGatewayUrl || !s.waHasApiKey || fetchQrMutation.isPending}
            onClick={() => fetchQrMutation.mutate()}
            className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {fetchQrMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <QrCode className="w-3.5 h-3.5" />
            )}
            <span>Connect QR</span>
          </button>

          <button
            type="button"
            disabled={!s.waGatewayUrl || !s.waHasApiKey || checkWaStatusMutation.isPending}
            onClick={() => checkWaStatusMutation.mutate()}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkWaStatusMutation.isPending ? 'animate-spin' : ''}`} />
            <span>Status</span>
          </button>

          {s.waHasApiKey && (
            <button
              type="button"
              onClick={() => setConfirmDisconnectWa(true)}
              className="h-9 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>

        {/* Live QR Code returned directly by the third-party API */}
        {qrDataUrl && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 flex flex-col items-center gap-2.5 text-center">
            <img
              src={qrDataUrl}
              alt="WhatsApp Login QR Code"
              className="w-48 h-48 rounded-lg bg-white p-2 border border-slate-200 object-contain"
            />
            {pairingCode && (
              <div className="font-mono-num text-sm font-bold text-slate-900 dark:text-slate-100">
                Pairing Code: {pairingCode}
              </div>
            )}
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Open WhatsApp → Linked Devices → Link a Device and scan this QR code. Tap Status after scanning.
            </p>
          </div>
        )}

        {/* Test WhatsApp Message */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Send Test WhatsApp Message (with typing simulation)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="tel"
              value={testWaPhone}
              onChange={(e) => setTestWaPhone(e.target.value)}
              placeholder="9876543210"
              className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num"
            />
            <input
              type="text"
              value={testWaMessage}
              onChange={(e) => setTestWaMessage(e.target.value)}
              placeholder="Optional test text..."
              className="h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <button
            type="button"
            disabled={!s.waGatewayUrl || !s.waHasApiKey || testWaPhone.replace(/\D/g, '').length < 10 || testWaMutation.isPending}
            onClick={() => testWaMutation.mutate()}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {testWaMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Send Test WhatsApp</span>
          </button>
          {s.waLastCheckedAt && (
            <div className="text-[11px] text-slate-500">
              Last checked: {formatCompactDateTime(s.waLastCheckedAt)}
              {s.waConnectedPhone ? ` · ${s.waConnectedPhone}` : ''}
            </div>
          )}
        </div>
      </section>

      {/* Confirm Disconnect Resend Modal */}
      <ModalDialog
        open={confirmDisconnectResend}
        onClose={() => setConfirmDisconnectResend(false)}
        title="Disconnect Resend Email?"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            This will remove your saved Resend API key and pause automatic broadcast email delivery until you reconnect.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDisconnectResend(false)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disconnectResendMutation.isPending}
              onClick={() => disconnectResendMutation.mutate()}
              className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Confirm Disconnect</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Disconnect WhatsApp Modal */}
      <ModalDialog
        open={confirmDisconnectWa}
        onClose={() => setConfirmDisconnectWa(false)}
        title="Disconnect WhatsApp Gateway?"
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            This will log out the linked WhatsApp instance on your external QR gateway and pause automated WhatsApp broadcasts.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDisconnectWa(false)}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disconnectWaMutation.isPending}
              onClick={() => disconnectWaMutation.mutate()}
              className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Confirm Disconnect</span>
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
