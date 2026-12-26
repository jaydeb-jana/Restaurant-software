import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  Mail,
  Send,
  Trash2,
  Unplug,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { WhatsFlowProPanel } from '../whatsapp/WhatsFlowProPanel';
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
  const [editingResend, setEditingResend] = useState(false);

  const isResendConnected = Boolean(s?.resendHasApiKey && s?.resendFromEmail);
  const isResendVerified = Boolean(
    isResendConnected && s?.resendLastStatus?.toLowerCase().includes('verified')
  );
  const showResendForm = !isResendConnected || editingResend;

  useEffect(() => {
    if (!s) return;
    setResendEnabled(s.resendEnabled);
    setResendFromEmail(s.resendFromEmail);
    setResendFromName(s.resendFromName || 'RestoCraft');
    setResendReplyTo(s.resendReplyTo);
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
      setEditingResend(false);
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
          body: JSON.stringify({
            toEmail: testEmailTo.trim(),
            ...(resendApiKey.trim() ? { resendApiKey: resendApiKey.trim() } : {}),
            ...(resendFromEmail.trim() ? { resendFromEmail: resendFromEmail.trim() } : {}),
            resendFromName: resendFromName.trim(),
            resendReplyTo: resendReplyTo.trim(),
          }),
        }
      ),
    onSuccess: (res) => {
      queryClient.setQueryData(['super-admin-messaging-settings'], { settings: res.settings });
      addToast({ type: 'success', title: 'Test email sent via Resend' });
    },
    onError: (err: Error) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-messaging-settings'] });
      addToast({ type: 'error', title: err.message });
    },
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

  if (isLoading || !s) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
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
        <WhatsFlowProPanel />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. WhatsApp Connect (Same WhatsFlow Pro integration as client workspace) */}
      <WhatsFlowProPanel />

      {/* 2. Email Connection via Resend API */}
      <section className="bg-white dark:bg-[#111827] border border-stone-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(13,27,42,0.04)]">
        {/* Matching Sky Accent Bar */}
        <div className="h-1 bg-gradient-to-r from-sky-500 via-blue-500 to-sky-600" />

        <div className="px-4 sm:px-6 py-4 border-b border-stone-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0D1B2A] dark:text-slate-100 leading-tight">
                Email (Resend API)
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                Connect your Resend API key to send broadcast emails automatically.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
              s.resendHasApiKey && s.resendEnabled && Boolean(s.resendFromEmail)
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
            }`}
          >
            {s.resendHasApiKey && s.resendEnabled && Boolean(s.resendFromEmail) ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            )}
            {s.resendHasApiKey && s.resendEnabled && Boolean(s.resendFromEmail)
              ? 'Connected'
              : 'Not Connected'}
          </span>
        </div>

        <div className="p-4 sm:p-6 space-y-4">

        {/* Prominent Connected Email Summary Card */}
        {isResendConnected && (
          <div className="rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/85 dark:border-emerald-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 className="w-5 h-5" />
                {s.resendEnabled && (
                  <span
                    className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-emerald-950"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    {s.resendEnabled ? 'Linked & Active' : 'Linked (Paused)'}
                  </span>
                  {isResendVerified && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600/10 text-emerald-800 dark:text-emerald-200 text-[10px] font-semibold">
                      Verified
                    </span>
                  )}
                </div>
                <div className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white truncate mt-0.5">
                  {s.resendFromEmail}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>Sender: <strong>{s.resendFromName || 'RestoCraft'}</strong></span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="font-mono-num">Key: {s.resendApiKeyMasked}</span>
                  {s.resendLastTestAt && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span>Checked {formatCompactDateTime(s.resendLastTestAt)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditingResend((v) => !v)}
                className="h-8 px-3 rounded-lg border border-emerald-300/80 dark:border-emerald-800 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap"
              >
                {editingResend ? 'Hide Settings' : 'Edit Settings'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDisconnectResend(true)}
                className="h-8 px-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>
        )}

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

        {showResendForm && (
          <>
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

              {s.resendHasApiKey && !isResendConnected && (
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
          </>
        )}

        {!showResendForm && resendEnabled !== s.resendEnabled && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saveResendMutation.isPending}
              onClick={() => saveResendMutation.mutate()}
              className="h-8 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {saveResendMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Status Change</span>
            </button>
          </div>
        )}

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
              disabled={
                (!s.resendHasApiKey && !resendApiKey.trim()) ||
                (!s.resendFromEmail && !resendFromEmail.trim()) ||
                !testEmailTo.includes('@') ||
                testResendMutation.isPending
              }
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
    </div>
  );
}
