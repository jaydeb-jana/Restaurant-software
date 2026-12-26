import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Paperclip,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Shuffle,
  Trash2,
  Unlink,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';

interface WhatsFlowConfigStatus {
  success: boolean;
  configured: boolean;
  baseUrlConfigured: boolean;
  pinConfigured: boolean;
  pinMasked?: string;
  source?: 'db' | 'env' | 'none';
  baseUrl: string;
}

interface LinkedAccount {
  code?: string;
  senderAccount?: string;
  sessionId?: string;
  slot?: number;
  label?: string;
  phoneNumber?: string;
  formattedPhone?: string;
  name?: string;
  status?: string;
  connected?: boolean;
}

interface LinkedResponse {
  success?: boolean;
  randomSendEnabled?: boolean;
  totalLinked?: number;
  totalConnected?: number;
  accounts?: LinkedAccount[];
}

interface LinkQrResponse {
  success?: boolean;
  connected?: boolean;
  qrReady?: boolean;
  sessionId?: string;
  slot?: number;
  label?: string;
  qrCode?: string;
  qrDataUrl?: string;
  qrExpirySeconds?: number;
  error?: string;
}

interface LinkPhoneResponse {
  success?: boolean;
  sessionId?: string;
  slot?: number;
  label?: string;
  code?: string;
  formattedCode?: string;
  expiresInSeconds?: number;
  error?: string;
}

type SendMediaType = 'text' | 'image' | 'video' | 'audio' | 'document';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });
}

function getAccountCode(acc: LinkedAccount): string {
  return acc.code || acc.senderAccount || acc.sessionId || (acc.slot ? `account_${acc.slot}` : '');
}

export function WhatsFlowProPanel() {
  const qc = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const [sectionTab, setSectionTab] = useState<'accounts' | 'send' | 'history'>('accounts');

  // API Credentials state
  const [showCredsForm, setShowCredsForm] = useState(false);
  const [credBaseUrl, setCredBaseUrl] = useState('');
  const [credApiPin, setCredApiPin] = useState('');
  const [showCredPin, setShowCredPin] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);
  const [credsError, setCredsError] = useState('');

  // Linking state
  const [linkMode, setLinkMode] = useState<'qr' | 'phone'>('qr');
  const [linkingBusy, setLinkingBusy] = useState(false);
  const [activePairingSession, setActivePairingSession] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState('');
  const [countryCode, setCountryCode] = useState('91');
  const [pairingCodeFormatted, setPairingCodeFormatted] = useState('');
  const [pairingHint, setPairingHint] = useState('');
  const [accountActionBusy, setAccountActionBusy] = useState<string>('');
  const [confirmAccountAction, setConfirmAccountAction] = useState<{
    action: 'disconnect' | 'delete';
    code: string;
    label: string;
    phone: string;
  } | null>(null);
  const pollRef = useRef<number | null>(null);

  // Send message state
  const [recipient, setRecipient] = useState('');
  const [messageType, setMessageType] = useState<SendMediaType>('text');
  const [content, setContent] = useState('');
  const [senderAccount, setSenderAccount] = useState(''); // '' = global toggle, 'random' = force random, or account_X
  const [customFileName, setCustomFileName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [lastSendResult, setLastSendResult] = useState<{
    senderAccount?: string;
    senderPhone?: string;
    selectionMode?: string;
  } | null>(null);

  // History state
  const [historyMode, setHistoryMode] = useState<'conversations' | 'history'>('conversations');
  const [historySearch, setHistorySearch] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState('');

  // Config check
  const configQuery = useQuery<WhatsFlowConfigStatus>({
    queryKey: ['whatsflow-config'],
    queryFn: () => apiFetch('/api/whatsflow/config'),
  });

  const isConfigured = Boolean(configQuery.data?.configured);

  useEffect(() => {
    if (configQuery.data?.baseUrl) {
      setCredBaseUrl((prev) => prev || configQuery.data.baseUrl);
    }
  }, [configQuery.data?.baseUrl]);

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredsError('');
    const cleanUrl = credBaseUrl.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setCredsError('Enter a valid API Base URL starting with http:// or https://');
      return;
    }
    if (!credApiPin.trim() && !configQuery.data?.pinConfigured) {
      setCredsError('Enter your WhatsFlow Pro API PIN / Key.');
      return;
    }

    setSavingCreds(true);
    try {
      const updated = await apiFetch<WhatsFlowConfigStatus>('/api/whatsflow/config', {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: cleanUrl,
          apiPin: credApiPin.trim(),
        }),
      });
      qc.setQueryData(['whatsflow-config'], updated);
      setCredApiPin('');
      setShowCredsForm(false);
      addToast({
        type: 'success',
        title: 'WhatsApp API credentials saved',
        description: updated.baseUrl,
      });
      void qc.invalidateQueries({ queryKey: ['whatsflow-linked'] });
      void qc.invalidateQueries({ queryKey: ['whatsflow-stats'] });
      void qc.invalidateQueries({ queryKey: ['whatsflow-random-send'] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save credentials.';
      setCredsError(msg);
      addToast({ type: 'error', title: 'Save failed', description: msg });
    } finally {
      setSavingCreds(false);
    }
  };

  const linkedQuery = useQuery<LinkedResponse>({
    queryKey: ['whatsflow-linked'],
    queryFn: () => apiFetch('/api/whatsflow/linked'),
    enabled: isConfigured,
    retry: 0,
  });

  const statsQuery = useQuery<Record<string, unknown>>({
    queryKey: ['whatsflow-stats'],
    queryFn: () => apiFetch('/api/whatsflow/stats'),
    enabled: isConfigured,
    retry: 0,
  });

  const randomQuery = useQuery<{ success?: boolean; randomSendEnabled?: boolean; enabled?: boolean }>({
    queryKey: ['whatsflow-random-send'],
    queryFn: () => apiFetch('/api/whatsflow/random-send'),
    enabled: isConfigured,
    retry: 0,
  });

  const conversationsQuery = useQuery<Record<string, unknown>>({
    queryKey: ['whatsflow-conversations', historySearch],
    queryFn: () =>
      apiFetch(
        `/api/whatsflow/messages/conversations${
          historySearch.trim() ? `?search=${encodeURIComponent(historySearch.trim())}` : ''
        }`
      ),
    enabled: isConfigured && sectionTab === 'history' && historyMode === 'conversations',
    retry: 0,
  });

  const threadQuery = useQuery<Record<string, unknown>>({
    queryKey: ['whatsflow-thread', selectedRecipient],
    queryFn: () =>
      apiFetch(`/api/whatsflow/messages/conversation/${encodeURIComponent(selectedRecipient)}`),
    enabled: isConfigured && sectionTab === 'history' && Boolean(selectedRecipient),
    retry: 0,
  });

  const historyListQuery = useQuery<Record<string, unknown>>({
    queryKey: ['whatsflow-history', historySearch],
    queryFn: () =>
      apiFetch(
        `/api/whatsflow/messages/history${
          historySearch.trim() ? `?search=${encodeURIComponent(historySearch.trim())}` : ''
        }`
      ),
    enabled: isConfigured && sectionTab === 'history' && historyMode === 'history',
    retry: 0,
  });

  const clearPairingPoll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearPairingPoll();
  }, []);

  const startPairingPoll = (sessionId: string) => {
    clearPairingPoll();
    pollRef.current = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ connected?: boolean; status?: string; data?: { connected?: boolean } }>(
          `/api/whatsflow/accounts/${encodeURIComponent(sessionId)}`
        );
        const connected = Boolean(res?.connected || res?.data?.connected || res?.status === 'connected');
        if (connected) {
          clearPairingPoll();
          setActivePairingSession('');
          setQrDataUrl('');
          setPairingCodeFormatted('');
          setPairingHint('');
          addToast({ type: 'success', title: `WhatsApp connected (${sessionId})` });
          void qc.invalidateQueries({ queryKey: ['whatsflow-linked'] });
          void qc.invalidateQueries({ queryKey: ['whatsflow-stats'] });
        }
      } catch {
        // keep polling silently until connected or cancelled
      }
    }, 2500);
  };

  const handleRefreshAll = () => {
    void configQuery.refetch();
    if (isConfigured) {
      void linkedQuery.refetch();
      void statsQuery.refetch();
      void randomQuery.refetch();
    }
  };

  const handleStartQrLink = async (existingSessionId?: string) => {
    setLinkingBusy(true);
    setPairingCodeFormatted('');
    setPairingHint('');
    try {
      const res = await apiFetch<LinkQrResponse>('/api/whatsflow/link/qr', {
        method: 'POST',
        body: JSON.stringify(
          existingSessionId ? { sessionId: existingSessionId, forceFresh: true } : {}
        ),
      });
      if (res.connected) {
        addToast({ type: 'success', title: 'WhatsApp account is already connected.' });
        void linkedQuery.refetch();
        return;
      }
      const sid = res.sessionId || existingSessionId || '';
      setActivePairingSession(sid);
      setQrDataUrl(res.qrDataUrl || (sid ? `/api/whatsflow/qr/${encodeURIComponent(sid)}` : ''));
      setPairingHint(
        res.qrExpirySeconds
          ? `Scan with WhatsApp → Linked Devices (expires in ~${res.qrExpirySeconds}s)`
          : 'Scan with WhatsApp → Linked Devices → Link a Device'
      );
      if (sid) startPairingPoll(sid);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed to generate WhatsFlow QR',
        description: err instanceof Error ? err.message : 'Check API connection.',
      });
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleStartPhoneLink = async () => {
    if (!phoneInput.trim()) {
      addToast({ type: 'error', title: 'Enter your WhatsApp phone number first.' });
      return;
    }
    setLinkingBusy(true);
    setQrDataUrl('');
    setPairingHint('');
    try {
      const res = await apiFetch<LinkPhoneResponse>('/api/whatsflow/link/phone', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber: phoneInput.trim(),
          countryCode: countryCode.trim() || '91',
        }),
      });
      const sid = res.sessionId || '';
      setActivePairingSession(sid);
      setPairingCodeFormatted(res.formattedCode || res.code || '');
      setPairingHint('Open WhatsApp → Linked Devices → Link a Device → Link with phone number instead.');
      if (sid) startPairingPoll(sid);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed to generate pairing code',
        description: err instanceof Error ? err.message : 'Check API connection.',
      });
    } finally {
      setLinkingBusy(false);
    }
  };

  const handleCancelPairing = async () => {
    if (!activePairingSession) return;
    const sid = activePairingSession;
    clearPairingPoll();
    try {
      await apiFetch(`/api/whatsflow/pairing/${encodeURIComponent(sid)}`, { method: 'DELETE' });
    } catch {
      // ignore cleanup errors
    }
    setActivePairingSession('');
    setQrDataUrl('');
    setPairingCodeFormatted('');
    setPairingHint('');
    addToast({ type: 'info', title: 'Pairing cancelled' });
  };

  const handleAccountAction = async (
    action: 'reconnect' | 'disconnect' | 'delete',
    sessionId: string
  ) => {
    setAccountActionBusy(`${action}:${sessionId}`);
    try {
      if (action === 'reconnect') {
        const res = await apiFetch<LinkQrResponse>('/api/whatsflow/reconnect', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        });
        if (res.qrDataUrl || res.qrReady) {
          setLinkMode('qr');
          setActivePairingSession(res.sessionId || sessionId);
          setQrDataUrl(res.qrDataUrl || `/api/whatsflow/qr/${encodeURIComponent(sessionId)}`);
          setPairingHint('Fresh handshake started — scan the QR code to reconnect.');
          startPairingPoll(res.sessionId || sessionId);
        } else {
          addToast({ type: 'success', title: `Reconnecting ${sessionId}...` });
        }
      } else if (action === 'disconnect') {
        await apiFetch('/api/whatsflow/disconnect', {
          method: 'POST',
          body: JSON.stringify({ sessionId, logout: true }),
        });
        setConfirmAccountAction(null);
        addToast({ type: 'info', title: `Disconnected ${sessionId}` });
      } else {
        await apiFetch(`/api/whatsflow/accounts/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
        });
        setConfirmAccountAction(null);
        addToast({ type: 'info', title: `Permanently deleted ${sessionId}` });
      }
      void linkedQuery.refetch();
      void statsQuery.refetch();
    } catch (err) {
      addToast({
        type: 'error',
        title: `Failed to ${action} account`,
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setAccountActionBusy('');
    }
  };

  const handleToggleRandomSend = async () => {
    const current = Boolean(
      randomQuery.data?.randomSendEnabled ??
        randomQuery.data?.enabled ??
        linkedQuery.data?.randomSendEnabled
    );
    try {
      const res = await apiFetch<{ randomSendEnabled?: boolean; enabled?: boolean }>(
        '/api/whatsflow/random-send',
        {
          method: 'POST',
          body: JSON.stringify({ enabled: !current }),
        }
      );
      const nextState = Boolean(res.randomSendEnabled ?? res.enabled ?? !current);
      addToast({
        type: 'success',
        title: `Global Random Send ${nextState ? 'enabled' : 'disabled'}`,
      });
      void randomQuery.refetch();
      void linkedQuery.refetch();
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed to update Random Send toggle',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) {
      addToast({ type: 'error', title: 'Enter a recipient phone number (e.g. +919876543210).' });
      return;
    }
    if (messageType === 'text' && !content.trim()) {
      addToast({ type: 'error', title: 'Enter a message to send.' });
      return;
    }
    if (messageType !== 'text' && !selectedFile) {
      addToast({ type: 'error', title: `Select a ${messageType} file to send.` });
      return;
    }

    setSending(true);
    setLastSendResult(null);
    try {
      let fileBase64: string | undefined;
      if (messageType !== 'text' && selectedFile) {
        fileBase64 = await fileToBase64(selectedFile);
      }
      const res = await apiFetch<{
        senderAccount?: string;
        senderPhone?: string;
        selectionMode?: string;
        data?: { senderAccount?: string; senderPhone?: string; selectionMode?: string };
      }>('/api/whatsflow/messages/send', {
        method: 'POST',
        body: JSON.stringify({
          recipient: recipient.trim(),
          messageType,
          content,
          ...(senderAccount === 'random'
            ? { randomSender: true }
            : senderAccount
            ? { senderAccount }
            : {}),
          ...(customFileName.trim() ? { customFileName: customFileName.trim() } : {}),
          idempotencyKey: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...(fileBase64
            ? {
                fileBase64,
                fileName: selectedFile?.name || 'attachment',
                mimeType: selectedFile?.type || 'application/octet-stream',
              }
            : {}),
        }),
      });
      const info = res.data || res;
      setLastSendResult({
        senderAccount: info.senderAccount,
        senderPhone: info.senderPhone,
        selectionMode: info.selectionMode,
      });
      setContent('');
      setSelectedFile(null);
      setCustomFileName('');
      addToast({ type: 'success', title: 'WhatsApp message sent via WhatsFlow Pro' });
      void statsQuery.refetch();
      void qc.invalidateQueries({ queryKey: ['whatsflow-conversations'] });
      void qc.invalidateQueries({ queryKey: ['whatsflow-history'] });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed to send message',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSending(false);
    }
  };

  const accounts = linkedQuery.data?.accounts || [];
  const totalLinked = linkedQuery.data?.totalLinked ?? accounts.length;
  const totalConnected =
    linkedQuery.data?.totalConnected ?? accounts.filter((a) => a.connected || a.status === 'connected').length;
  const randomSendEnabled = Boolean(
    randomQuery.data?.randomSendEnabled ??
      randomQuery.data?.enabled ??
      linkedQuery.data?.randomSendEnabled
  );

  const conversationsRaw = (conversationsQuery.data?.conversations ||
    conversationsQuery.data?.data ||
    []) as Array<Record<string, unknown>>;
  const historyRaw = (historyListQuery.data?.messages ||
    historyListQuery.data?.history ||
    historyListQuery.data?.data ||
    []) as Array<Record<string, unknown>>;
  const threadRaw = (threadQuery.data?.messages ||
    threadQuery.data?.data ||
    []) as Array<Record<string, unknown>>;

  return (
    <section className="bg-white dark:bg-[#161C23] border border-stone-200/90 dark:border-stone-800 rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(13,27,42,0.04)]">
      {/* Crisp Emerald Accent Bar */}
      <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600" />

      {/* Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-stone-100 dark:border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0D1B2A] dark:text-stone-100 leading-tight">
                WhatsApp Connect
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                  !isConfigured
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200/80 dark:border-amber-900 text-amber-800 dark:text-amber-300'
                    : linkedQuery.isError
                    ? 'bg-red-50 dark:bg-red-950/50 border-red-200/80 dark:border-red-900 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200/80 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    !isConfigured
                      ? 'bg-amber-500'
                      : linkedQuery.isError
                      ? 'bg-red-500'
                      : 'bg-emerald-500'
                  }`}
                />
                <span>
                  {!isConfigured
                    ? 'Setup Needed'
                    : linkedQuery.isError
                    ? 'API Unreachable'
                    : 'API Connected'}
                </span>
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Link numbers, manage senders, send messages &amp; view API history.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isConfigured && (
            <button
              type="button"
              onClick={handleToggleRandomSend}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap ${
                randomSendEnabled
                  ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
              }`}
            >
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
              <span>Random Send: {randomSendEnabled ? 'ON' : 'OFF'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="whatsflow-credentials-toggle-btn"
            onClick={() => {
              setCredsError('');
              if (configQuery.data?.baseUrl && !credBaseUrl) {
                setCredBaseUrl(configQuery.data.baseUrl);
              }
              setShowCredsForm((v) => !v);
            }}
            className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              showCredsForm
                ? 'bg-stone-900 border-stone-900 text-white dark:bg-stone-100 dark:border-stone-100 dark:text-stone-900'
                : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 shrink-0" />
            <span>API Credentials</span>
          </button>
          <button
            type="button"
            onClick={handleRefreshAll}
            aria-label="Refresh WhatsApp status"
            className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${linkedQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Inline API Credentials Form (auto-open when not configured, or toggled anytime) */}
      {(showCredsForm || (!configQuery.isLoading && !isConfigured)) && (
        <form
          onSubmit={handleSaveCredentials}
          data-testid="whatsflow-credentials-form"
          className="px-4 sm:px-6 py-4 border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/90 dark:bg-[#11171D] space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                  WhatsFlow Pro API Credentials
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Saved securely in PostgreSQL &amp; proxied server-side. Your API PIN is never exposed to browsers.
                </p>
              </div>
            </div>
            {isConfigured && (
              <button
                type="button"
                onClick={() => setShowCredsForm(false)}
                aria-label="Close credentials form"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="whatsflow-base-url"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                API Base URL <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="whatsflow-base-url"
                  type="url"
                  value={credBaseUrl}
                  onChange={(e) => {
                    setCredBaseUrl(e.target.value);
                    if (credsError) setCredsError('');
                  }}
                  placeholder="http://localhost:4000 or https://wa.yourdomain.com"
                  className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="whatsflow-api-pin"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  API PIN / Key <span className="text-red-600">*</span>
                </label>
                {configQuery.data?.pinConfigured && configQuery.data?.pinMasked && (
                  <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400">
                    Saved ({configQuery.data.pinMasked})
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="whatsflow-api-pin"
                  type={showCredPin ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={credApiPin}
                  onChange={(e) => {
                    setCredApiPin(e.target.value);
                    if (credsError) setCredsError('');
                  }}
                  placeholder={
                    configQuery.data?.pinConfigured
                      ? 'Leave blank to keep saved PIN'
                      : 'Enter API PIN / Key'
                  }
                  className="w-full h-10 pl-9 pr-10 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowCredPin((v) => !v)}
                  aria-label={showCredPin ? 'Hide API PIN' : 'Show API PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  {showCredPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {credsError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {credsError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400">
              Source:{' '}
              <strong className="font-semibold text-stone-700 dark:text-stone-300 uppercase">
                {configQuery.data?.source === 'db'
                  ? 'Saved in Database'
                  : configQuery.data?.source === 'env'
                  ? 'Server .env'
                  : 'Not set'}
              </strong>
            </span>
            <div className="flex items-center gap-2">
              {isConfigured && (
                <button
                  type="button"
                  onClick={() => setShowCredsForm(false)}
                  className="h-9 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={savingCreds}
                data-testid="whatsflow-credentials-save-btn"
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                {savingCreds ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{savingCreds ? 'Saving...' : 'Save Credentials'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {isConfigured && (
        <>
          {/* Compact KPI & Navigation Strip */}
          <div className="px-4 sm:px-6 py-3 border-b border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/70 dark:bg-stone-900/35">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
                <span className={`w-1.5 h-1.5 rounded-full ${totalConnected > 0 ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-stone-600'}`} />
                <strong className="font-mono-num text-[#0D1B2A] dark:text-stone-100">{totalConnected}</strong>
                <span className="text-stone-500 dark:text-stone-400">Connected</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
                <strong className="font-mono-num text-[#0D1B2A] dark:text-stone-100">{totalLinked}</strong>
                <span className="text-stone-500 dark:text-stone-400">Linked</span>
              </span>
              {typeof statsQuery.data?.totalSent === 'number' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800">
                  <strong className="font-mono-num text-[#0D1B2A] dark:text-stone-100">
                    {statsQuery.data.totalSent as number}
                  </strong>
                  <span className="text-stone-500 dark:text-stone-400">Sent</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:inline-flex items-center p-1 rounded-xl bg-stone-200/60 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 w-full sm:w-auto">
              {(
                [
                  { id: 'accounts', label: 'Accounts', icon: QrCode },
                  { id: 'send', label: 'Send', icon: Send },
                  { id: 'history', label: 'History', icon: History },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sectionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSectionTab(tab.id)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-amber-700 text-[#0D1B2A] dark:text-white shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-[#0D1B2A] dark:hover:text-stone-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 sm:p-6">
            {/* TAB 1: ACCOUNTS & PAIRING */}
            {sectionTab === 'accounts' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Link New Account Card */}
                <div className="lg:col-span-5 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FAF9F7] dark:bg-[#12171D] p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                          Link New WhatsApp
                        </h3>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          Pair a number directly from your phone
                        </p>
                      </div>
                      <div className="inline-flex rounded-lg bg-stone-200/75 dark:bg-stone-800 p-0.5 text-[11px] font-semibold shrink-0">
                        <button
                          type="button"
                          onClick={() => setLinkMode('qr')}
                          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                            linkMode === 'qr'
                              ? 'bg-white dark:bg-stone-900 text-[#0D1B2A] dark:text-stone-100 shadow-xs'
                              : 'text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          QR Code
                        </button>
                        <button
                          type="button"
                          onClick={() => setLinkMode('phone')}
                          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                            linkMode === 'phone'
                              ? 'bg-white dark:bg-stone-900 text-[#0D1B2A] dark:text-stone-100 shadow-xs'
                              : 'text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          Phone Code
                        </button>
                      </div>
                    </div>

                    {linkMode === 'qr' ? (
                      <div className="space-y-3">
                        <button
                          type="button"
                          disabled={linkingBusy}
                          onClick={() => void handleStartQrLink()}
                          className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                        >
                          {linkingBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Plus className="w-4 h-4" />
                          )}
                          <span>Generate QR Code</span>
                        </button>

                        {qrDataUrl && (
                          <div className="rounded-xl bg-white p-4 border border-stone-200 flex flex-col items-center gap-2.5">
                            <img
                              src={qrDataUrl}
                              alt="WhatsApp pairing QR code"
                              className="w-48 h-48 object-contain"
                            />
                            <p className="text-[11px] text-center text-stone-600">{pairingHint}</p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                            placeholder="91"
                            className="w-16 h-10 px-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-center"
                          />
                          <input
                            type="tel"
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value)}
                            placeholder="+919876543210"
                            className="flex-1 h-10 px-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={linkingBusy}
                          onClick={() => void handleStartPhoneLink()}
                          className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                        >
                          {linkingBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Phone className="w-4 h-4" />
                          )}
                          <span>Get 8-Digit Pairing Code</span>
                        </button>

                        {pairingCodeFormatted && (
                          <div className="rounded-xl bg-white dark:bg-stone-900 p-4 border border-emerald-300 dark:border-emerald-800 text-center space-y-2">
                            <div className="text-[11px] font-medium text-stone-500">
                              Enter this code in WhatsApp
                            </div>
                            <div className="flex items-center justify-center gap-2">
                              <span className="font-mono-num text-2xl font-extrabold tracking-[0.18em] text-[#0D1B2A] dark:text-emerald-300">
                                {pairingCodeFormatted}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(pairingCodeFormatted);
                                  addToast({ type: 'info', title: 'Pairing code copied' });
                                }}
                                aria-label="Copy pairing code"
                                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-[11px] text-stone-500">{pairingHint}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {activePairingSession ? (
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                        <span>Waiting for scan ({activePairingSession})...</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCancelPairing()}
                        className="text-[11px] font-semibold text-red-600 hover:underline inline-flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 pt-2.5 border-t border-stone-200/70 dark:border-stone-800/80">
                      WhatsApp → Linked Devices → Link a Device
                    </div>
                  )}
                </div>

                {/* Linked Accounts List */}
                <div className="lg:col-span-7 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#FAF9F7]/60 dark:bg-[#12171D]/60 p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                        Linked WhatsApp Accounts ({accounts.length})
                      </h3>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        Manage active sessions or remove unused senders
                      </p>
                    </div>
                  </div>

                  {linkedQuery.isError && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-red-200/85 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/25 px-3.5 py-3">
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-red-800 dark:text-red-200 min-w-0">
                          <span className="font-semibold">Could not reach WhatsFlow Pro API.</span>{' '}
                          <span className="text-red-700/85 dark:text-red-300/85">
                            Check your server URL and API PIN.
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCredsForm(true)}
                        className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-stone-900 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100/70 dark:hover:bg-red-950/50 transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Update Credentials</span>
                      </button>
                    </div>
                  )}

                  {accounts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161C23] py-10 px-4 text-center text-xs text-stone-500">
                      No WhatsApp accounts linked yet. Use QR Code or 8-digit Phone Code to connect one.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {accounts.map((acc) => {
                        const code = getAccountCode(acc);
                        const connected = Boolean(acc.connected || acc.status === 'connected');
                        return (
                          <div
                            key={code}
                            className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#161C23] p-3.5 sm:p-4 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-4 shadow-[0_1px_2px_rgba(13,27,42,0.03)]"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    connected ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-stone-600'
                                  }`}
                                />
                                <span className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                                  {acc.label || acc.name || code}
                                </span>
                                <span className="font-mono-num text-[10px] font-semibold px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                                  {code}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                    connected
                                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                                      : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400'
                                  }`}
                                >
                                  {connected ? 'Connected' : 'Offline'}
                                </span>
                              </div>
                              <div className="text-xs font-mono-num text-stone-500 dark:text-stone-400 pl-4">
                                {acc.formattedPhone || acc.phoneNumber || 'Not paired yet — tap Reconnect'}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 pt-2.5 sm:pt-0 border-t border-stone-100 dark:border-stone-800/80 sm:border-t-0">
                              {!connected && (
                                <button
                                  type="button"
                                  disabled={accountActionBusy === `reconnect:${code}`}
                                  onClick={() => void handleAccountAction('reconnect', code)}
                                  className="flex-1 sm:flex-none h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Reconnect</span>
                                </button>
                              )}
                              {connected && (
                                <button
                                  type="button"
                                  disabled={accountActionBusy === `disconnect:${code}`}
                                  onClick={() =>
                                    setConfirmAccountAction({
                                      action: 'disconnect',
                                      code,
                                      label: acc.label || code,
                                      phone: acc.formattedPhone || acc.phoneNumber || '',
                                    })
                                  }
                                  className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                                >
                                  <Unlink className="w-3.5 h-3.5 shrink-0" />
                                  <span>Logout</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={accountActionBusy === `delete:${code}`}
                                onClick={() =>
                                  setConfirmAccountAction({
                                    action: 'delete',
                                    code,
                                    label: acc.label || code,
                                    phone: acc.formattedPhone || acc.phoneNumber || '',
                                  })
                                }
                                aria-label={`Delete ${code}`}
                                title="Remove account"
                                className="h-9 w-9 rounded-xl border border-red-200/80 dark:border-red-900/70 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center shrink-0 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SEND MESSAGE & MEDIA */}
            {sectionTab === 'send' && (
              <form onSubmit={handleSendMessage} className="max-w-2xl space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Recipient Phone
                    </label>
                    <input
                      type="tel"
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Sender Account
                    </label>
                    <select
                      value={senderAccount}
                      onChange={(e) => setSenderAccount(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium"
                    >
                      <option value="">Default (Follow Random Send: {randomSendEnabled ? 'ON' : 'OFF'})</option>
                      <option value="random">Force Random Connected Sender</option>
                      {accounts.map((acc) => {
                        const code = getAccountCode(acc);
                        return (
                          <option key={code} value={code}>
                            {acc.label || code} ({acc.formattedPhone || acc.phoneNumber || code})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {/* Message Type Pills */}
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'text', label: 'Text', icon: MessageSquare },
                      { id: 'image', label: 'Image', icon: ImageIcon },
                      { id: 'video', label: 'Video', icon: Video },
                      { id: 'audio', label: 'Audio', icon: Mic },
                      { id: 'document', label: 'Document', icon: FileText },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setMessageType(t.id);
                          setSelectedFile(null);
                        }}
                        className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                          messageType === t.id
                            ? 'bg-stone-900 dark:bg-amber-700 border-stone-900 dark:border-amber-700 text-white'
                            : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {messageType !== 'text' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Attach {messageType} file
                      </label>
                      <label className="h-10 px-3 rounded-xl border border-dashed border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer">
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{selectedFile ? selectedFile.name : `Choose ${messageType}...`}</span>
                        <input
                          type="file"
                          className="hidden"
                          accept={
                            messageType === 'image'
                              ? 'image/*'
                              : messageType === 'video'
                              ? 'video/*'
                              : messageType === 'audio'
                              ? 'audio/*'
                              : undefined
                          }
                          onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>
                    {messageType === 'document' && (
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Custom Filename (optional)
                        </label>
                        <input
                          type="text"
                          value={customFileName}
                          onChange={(e) => setCustomFileName(e.target.value)}
                          placeholder="invoice-1024.pdf"
                          className="w-full h-10 px-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                    {messageType === 'text' ? 'Message (English, বাংলা, emoji supported)' : 'Caption (optional)'}
                  </label>
                  <textarea
                    rows={3}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Hello! আপনার অর্ডার কনফার্ম হয়েছে 🚀"
                    className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={sending}
                    className="h-10 px-5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Send via WhatsFlow Pro</span>
                  </button>

                  {lastSendResult && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Sent via {lastSendResult.senderAccount || 'default'}
                        {lastSendResult.selectionMode ? ` (${lastSendResult.selectionMode})` : ''}
                      </span>
                    </span>
                  )}
                </div>
              </form>
            )}

            {/* TAB 3: CONVERSATIONS & API HISTORY */}
            {sectionTab === 'history' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="inline-flex rounded-xl bg-stone-100 dark:bg-stone-900 p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setHistoryMode('conversations')}
                      className={`px-3 py-1.5 rounded-lg ${
                        historyMode === 'conversations'
                          ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                          : 'text-stone-500'
                      }`}
                    >
                      Conversations
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryMode('history')}
                      className={`px-3 py-1.5 rounded-lg ${
                        historyMode === 'history'
                          ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                          : 'text-stone-500'
                      }`}
                    >
                      All Messages
                    </button>
                  </div>
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search phone or message..."
                    className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs w-full sm:w-64"
                  />
                </div>

                {historyMode === 'conversations' ? (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-5 space-y-2 max-h-80 overflow-y-auto no-scrollbar">
                      {conversationsRaw.length === 0 ? (
                        <div className="text-xs text-stone-500 py-8 text-center border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
                          No API conversations found yet.
                        </div>
                      ) : (
                        conversationsRaw.map((c, idx) => {
                          const phone = String(c.recipient || c.phone || c._id || '');
                          const lastMsg = String(c.lastMessage || c.content || '');
                          return (
                            <button
                              key={`${phone}-${idx}`}
                              type="button"
                              onClick={() => setSelectedRecipient(phone)}
                              className={`w-full text-left p-3 rounded-xl border transition-colors ${
                                selectedRecipient === phone
                                  ? 'border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                                  : 'border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/50'
                              }`}
                            >
                              <div className="font-mono-num text-xs font-bold text-stone-900 dark:text-stone-100">
                                {phone || 'Unknown'}
                              </div>
                              <div className="text-[11px] text-stone-500 truncate mt-0.5">{lastMsg}</div>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="md:col-span-7 rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 min-h-[180px] max-h-80 overflow-y-auto space-y-2">
                      {!selectedRecipient ? (
                        <div className="text-xs text-stone-500 py-10 text-center">
                          Select a conversation to view sent API messages.
                        </div>
                      ) : threadRaw.length === 0 ? (
                        <div className="text-xs text-stone-500 py-10 text-center">
                          No messages loaded for {selectedRecipient}.
                        </div>
                      ) : (
                        threadRaw.map((m, idx) => (
                          <div
                            key={String(m.id || m._id || idx)}
                            className="p-2.5 rounded-lg bg-stone-50 dark:bg-stone-900 border border-stone-100 dark:border-stone-800 text-xs"
                          >
                            <div className="text-stone-800 dark:text-stone-100">
                              {String(m.content || m.message || `[${String(m.messageType || 'media')}]`)}
                            </div>
                            <div className="text-[10px] text-stone-400 mt-1 flex justify-between gap-2">
                              <span>{String(m.senderAccount || '')}</span>
                              <span>{String(m.status || 'sent')}</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto no-scrollbar">
                    {historyRaw.length === 0 ? (
                      <div className="text-xs text-stone-500 py-8 text-center border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
                        No message history found.
                      </div>
                    ) : (
                      historyRaw.map((m, idx) => (
                        <div
                          key={String(m.id || m._id || idx)}
                          className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {String(m.recipient || m.to || '')}
                            </div>
                            <div className="text-stone-600 dark:text-stone-300 mt-0.5 break-words">
                              {String(m.content || m.message || `[${String(m.messageType || 'media')}]`)}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-[10px] font-semibold shrink-0">
                            {String(m.status || 'sent')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Confirm Logout / Permanent Delete Account Modal */}
      <ModalDialog
        open={Boolean(confirmAccountAction)}
        onClose={() => {
          if (!accountActionBusy) setConfirmAccountAction(null);
        }}
        title={
          confirmAccountAction?.action === 'delete'
            ? 'Remove WhatsApp Account?'
            : 'Logout WhatsApp Account?'
        }
        maxWidth="max-w-sm"
      >
        {confirmAccountAction && (
          <div className="space-y-4">
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 px-3.5 py-2.5">
              <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                {confirmAccountAction.label}
              </div>
              {confirmAccountAction.phone && (
                <div className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400 mt-0.5">
                  {confirmAccountAction.phone}
                </div>
              )}
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {confirmAccountAction.action === 'delete'
                ? 'This will permanently remove this WhatsApp account from WhatsFlow Pro and stop sending messages from it. You will need to scan the QR code again to re-add it.'
                : 'This will log out this WhatsApp session. You can reconnect it later by scanning a fresh QR code.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(accountActionBusy)}
                onClick={() => setConfirmAccountAction(null)}
                className="h-9 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  accountActionBusy ===
                  `${confirmAccountAction.action}:${confirmAccountAction.code}`
                }
                onClick={() =>
                  void handleAccountAction(
                    confirmAccountAction.action,
                    confirmAccountAction.code
                  )
                }
                className={`h-9 px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors ${
                  confirmAccountAction.action === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-stone-900 hover:bg-stone-800 dark:bg-amber-700 dark:hover:bg-amber-800'
                }`}
              >
                {accountActionBusy ===
                `${confirmAccountAction.action}:${confirmAccountAction.code}` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : confirmAccountAction.action === 'delete' ? (
                  <Trash2 className="w-3.5 h-3.5" />
                ) : (
                  <Unlink className="w-3.5 h-3.5" />
                )}
                <span>
                  {confirmAccountAction.action === 'delete'
                    ? 'Yes, Remove Account'
                    : 'Yes, Logout'}
                </span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </section>
  );
}
