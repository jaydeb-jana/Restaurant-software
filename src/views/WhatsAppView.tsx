import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  Globe,
  KeyRound,
  LifeBuoy,
  Mail,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  ModalDialog,
  PageHeader,
  SkeletonBlock,
} from '../components/ui/Primitives';
import { SUPPORT_CONTACTS } from '../components/settings/SupportTicketsPanel';
import {
  MAX_QR_LINKED_ACCOUNTS,
  WHATSAPP_AUTOMATION_DEFINITIONS,
  WHATSAPP_AUTOMATION_GROUPS,
  buildDefaultQrAccounts,
  buildDefaultWhatsAppAutomations,
  validateGatewayPin,
  validateWhatsAppGatewayUrl,
  type WhatsAppAccountConfig,
  type WhatsAppAutomationKey,
  type WhatsAppAutomationsMap,
  type WhatsAppQrLinkedAccount,
  type WhatsAppQrSlotNumber,
} from '../lib/whatsapp-account';
import type { Tenant } from '../types/restaurant';

interface WhatsAppApiPayload {
  account: WhatsAppAccountConfig;
  chatUrl: string;
  qrCodeDataUrl: string;
  gatewayRepoUrl: string;
  restaurantName: string;
  restaurantSlug: string;
  restaurantPhone: string;
  publicWebsiteUrl: string;
  digitalMenuUrl: string;
}

interface QrConnectResponse {
  slot: WhatsAppQrSlotNumber;
  status: WhatsAppQrLinkedAccount['status'];
  qrDataUrl: string;
  phoneNumber: string;
  displayName: string;
  qrAccounts: WhatsAppQrLinkedAccount[];
}

interface QrStatusResponse {
  slot: WhatsAppQrSlotNumber;
  status: WhatsAppQrLinkedAccount['status'];
  qrAccounts: WhatsAppQrLinkedAccount[];
}

function getSlotStatusMeta(status: WhatsAppQrLinkedAccount['status']) {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        className: 'text-emerald-700 dark:text-emerald-400',
        dotClass: 'bg-emerald-600',
      };
    case 'qr_pending':
      return {
        label: 'Scan QR to link',
        className: 'text-amber-700 dark:text-amber-400',
        dotClass: 'bg-amber-600',
      };
    case 'error':
      return {
        label: 'Connection issue',
        className: 'text-red-700 dark:text-red-400',
        dotClass: 'bg-red-600',
      };
    default:
      return {
        label: 'Not linked',
        className: 'text-stone-500 dark:text-stone-400',
        dotClass: 'bg-stone-300 dark:bg-stone-600',
      };
  }
}

export function WhatsAppView({ tenant }: { tenant?: Tenant }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const addToast = useAppStore((s) => s.addToast);

  const { data, isLoading, isError, refetch } = useQuery<WhatsAppApiPayload>({
    queryKey: ['whatsapp-account', tenant?.id],
    queryFn: () => apiFetch('/api/whatsapp'),
  });

  // QR setup step: 'guide' (GitHub + contact + Continue) | 'configure' (URL + PIN + 2 QR slots)
  const [qrStep, setQrStep] = useState<'guide' | 'configure'>('guide');

  // Self-hosted QR gateway state
  const [gatewayUrl, setGatewayUrl] = useState('');
  const [gatewayPin, setGatewayPin] = useState('');
  const [showGatewayPin, setShowGatewayPin] = useState(false);
  const [gatewayError, setGatewayError] = useState('');
  const [removeGatewayOpen, setRemoveGatewayOpen] = useState(false);

  // Active QR images returned from the user's hosted gateway (never persisted/faked)
  const [slotQrImages, setSlotQrImages] = useState<Record<number, string>>({});
  const [slotBusy, setSlotBusy] = useState<Record<number, 'connect' | 'status' | 'unlink' | null>>({});
  const [slotErrors, setSlotErrors] = useState<Record<number, string>>({});

  // Message trigger automation toggles
  const [automations, setAutomations] = useState<WhatsAppAutomationsMap>(
    () => buildDefaultWhatsAppAutomations()
  );
  const [savingToggleKey, setSavingToggleKey] = useState<WhatsAppAutomationKey | null>(null);

  useEffect(() => {
    if (!data?.account) return;
    const acc = data.account;
    if (acc.qrGateway?.configured) {
      setQrStep('configure');
    }
    setGatewayUrl(acc.qrGateway?.gatewayUrl || '');
    setGatewayPin('');
    setAutomations({
      ...buildDefaultWhatsAppAutomations(),
      ...(acc.automations || {}),
    });
  }, [data]);

  function applyUpdatedPayload(updated: WhatsAppApiPayload) {
    qc.setQueryData(['whatsapp-account', tenant?.id], updated);
    qc.invalidateQueries({ queryKey: ['bootstrap'] });
    qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
  }

  // Self-hosted QR gateway save/remove
  const saveGatewayMutation = useMutation({
    mutationFn: () =>
      apiFetch<WhatsAppApiPayload>('/api/whatsapp/qr-gateway', {
        method: 'PUT',
        body: JSON.stringify({
          gatewayUrl: gatewayUrl.trim(),
          pin: gatewayPin.trim(),
        }),
      }),
    onSuccess: (updated) => {
      applyUpdatedPayload(updated);
      setGatewayPin('');
      setGatewayError('');
      addToast({
        type: 'success',
        title: 'QR gateway saved',
        description: 'You can now generate QR codes for up to 2 WhatsApp accounts.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not save QR gateway settings.';
      setGatewayError(msg);
      addToast({ type: 'error', title: 'Gateway save failed', description: msg });
    },
  });

  const removeGatewayMutation = useMutation({
    mutationFn: () =>
      apiFetch<WhatsAppApiPayload>('/api/whatsapp/qr-gateway', { method: 'DELETE' }),
    onSuccess: (updated) => {
      applyUpdatedPayload(updated);
      setRemoveGatewayOpen(false);
      setGatewayUrl('');
      setGatewayPin('');
      setSlotQrImages({});
      setSlotErrors({});
      setGatewayError('');
      setQrStep('guide');
      addToast({
        type: 'info',
        title: 'QR gateway removed',
        description: 'Server URL, PIN, and linked QR slots were cleared.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not remove QR gateway.';
      addToast({ type: 'error', title: 'Remove failed', description: msg });
    },
  });

  async function handleToggleAutomation(key: WhatsAppAutomationKey) {
    const nextValue = !automations[key];
    const previous = { ...automations };
    setAutomations((curr) => ({ ...curr, [key]: nextValue }));
    setSavingToggleKey(key);
    try {
      const updated = await apiFetch<WhatsAppApiPayload>('/api/whatsapp/automations', {
        method: 'PATCH',
        body: JSON.stringify({ automations: { [key]: nextValue } }),
      });
      applyUpdatedPayload(updated);
    } catch (err: unknown) {
      setAutomations(previous);
      const msg = err instanceof Error ? err.message : 'Could not save trigger preference.';
      addToast({ type: 'error', title: 'Update failed', description: msg });
    } finally {
      setSavingToggleKey((curr) => (curr === key ? null : curr));
    }
  }

  async function handleConnectQrSlot(slot: WhatsAppQrSlotNumber) {
    setSlotBusy((prev) => ({ ...prev, [slot]: 'connect' }));
    setSlotErrors((prev) => ({ ...prev, [slot]: '' }));
    try {
      const res = await apiFetch<QrConnectResponse>(
        `/api/whatsapp/qr-gateway/accounts/${slot}/connect`,
        {
          method: 'POST',
          body: JSON.stringify({}),
        }
      );
      if (res.qrDataUrl) {
        setSlotQrImages((prev) => ({ ...prev, [slot]: res.qrDataUrl }));
      } else if (res.status === 'connected') {
        setSlotQrImages((prev) => {
          const copy = { ...prev };
          delete copy[slot];
          return copy;
        });
      }
      qc.setQueryData<WhatsAppApiPayload | undefined>(
        ['whatsapp-account', tenant?.id],
        (current) =>
          current
            ? {
                ...current,
                account: { ...current.account, qrAccounts: res.qrAccounts },
              }
            : current
      );
      addToast({
        type: res.status === 'connected' ? 'success' : 'info',
        title:
          res.status === 'connected'
            ? `Account ${slot} connected`
            : `QR ready for Account ${slot}`,
        description:
          res.status === 'connected'
            ? res.phoneNumber || 'WhatsApp session is active.'
            : 'Open WhatsApp on your phone → Linked Devices → Scan QR.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not request QR code.';
      setSlotErrors((prev) => ({ ...prev, [slot]: msg }));
      addToast({ type: 'error', title: `Account ${slot} failed`, description: msg });
    } finally {
      setSlotBusy((prev) => ({ ...prev, [slot]: null }));
    }
  }

  async function handleCheckQrSlotStatus(slot: WhatsAppQrSlotNumber) {
    setSlotBusy((prev) => ({ ...prev, [slot]: 'status' }));
    setSlotErrors((prev) => ({ ...prev, [slot]: '' }));
    try {
      const res = await apiFetch<QrStatusResponse>(
        `/api/whatsapp/qr-gateway/accounts/${slot}/status`
      );
      if (res.status === 'connected') {
        setSlotQrImages((prev) => {
          const copy = { ...prev };
          delete copy[slot];
          return copy;
        });
      }
      qc.setQueryData<WhatsAppApiPayload | undefined>(
        ['whatsapp-account', tenant?.id],
        (current) =>
          current
            ? {
                ...current,
                account: { ...current.account, qrAccounts: res.qrAccounts },
              }
            : current
      );
      addToast({
        type: res.status === 'connected' ? 'success' : 'info',
        title: `Account ${slot}: ${getSlotStatusMeta(res.status).label}`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not check status.';
      setSlotErrors((prev) => ({ ...prev, [slot]: msg }));
    } finally {
      setSlotBusy((prev) => ({ ...prev, [slot]: null }));
    }
  }

  async function handleUnlinkQrSlot(slot: WhatsAppQrSlotNumber) {
    setSlotBusy((prev) => ({ ...prev, [slot]: 'unlink' }));
    setSlotErrors((prev) => ({ ...prev, [slot]: '' }));
    try {
      const updated = await apiFetch<WhatsAppApiPayload>(
        `/api/whatsapp/qr-gateway/accounts/${slot}`,
        { method: 'DELETE' }
      );
      applyUpdatedPayload(updated);
      setSlotQrImages((prev) => {
        const copy = { ...prev };
        delete copy[slot];
        return copy;
      });
      addToast({ type: 'info', title: `Account ${slot} disconnected` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not disconnect account.';
      setSlotErrors((prev) => ({ ...prev, [slot]: msg }));
    } finally {
      setSlotBusy((prev) => ({ ...prev, [slot]: null }));
    }
  }

  function handleGatewaySubmit(e: React.FormEvent) {
    e.preventDefault();
    const urlCheck = validateWhatsAppGatewayUrl(gatewayUrl);
    if (!urlCheck.ok) {
      setGatewayError(urlCheck.error || 'Enter a valid hosted gateway URL.');
      return;
    }
    const hasExistingPin = Boolean(data?.account.qrGateway?.hasPin);
    if (gatewayPin.trim() || !hasExistingPin) {
      const pinCheck = validateGatewayPin(gatewayPin);
      if (!pinCheck.ok) {
        setGatewayError(pinCheck.error || 'Enter an exact 6-digit PIN.');
        return;
      }
    }
    setGatewayError('');
    saveGatewayMutation.mutate();
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="WhatsApp"
          description="Link up to 2 WhatsApp accounts via QR code and control which events trigger messages."
        />
        <DataPanel title="Connection setup">
          <SkeletonBlock rows={5} />
        </DataPanel>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="WhatsApp"
          description="Connect WhatsApp for automated order alerts and guest messaging."
        />
        <DataPanel title="Unable to load WhatsApp settings">
          <div className="py-6 text-center space-y-3">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Something went wrong while fetching your WhatsApp connection status.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
            >
              Retry
            </button>
          </div>
        </DataPanel>
      </div>
    );
  }

  const qrGateway = data.account.qrGateway;
  const qrAccounts =
    data.account.qrAccounts && data.account.qrAccounts.length > 0
      ? data.account.qrAccounts.slice(0, MAX_QR_LINKED_ACCOUNTS)
      : buildDefaultQrAccounts();
  const connectedQrCount = qrAccounts.filter((a) => a.status === 'connected').length;
  const enabledTriggersCount = WHATSAPP_AUTOMATION_DEFINITIONS.filter(
    (d) => automations[d.key]
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Link your WhatsApp accounts using QR code and choose which restaurant events send messages."
      />

      {/* Connection Method Selector (Official API Key disabled, QR Code active) */}
      <div
        role="tablist"
        aria-label="WhatsApp connection method"
        className="grid grid-cols-1 md:grid-cols-2 gap-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={false}
          aria-disabled="true"
          disabled
          data-testid="whatsapp-mode-official"
          className="text-left p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/40 opacity-60 cursor-not-allowed"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-stone-200/80 dark:bg-stone-800 text-stone-500 dark:text-stone-400">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-600 dark:text-stone-300">
                  Link Official WhatsApp API Key
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  Official Meta WhatsApp Business Cloud API integration is currently disabled.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-medium shrink-0 text-stone-500 dark:text-stone-400">
              Disabled
            </span>
          </div>
        </button>

        <div
          role="tab"
          aria-selected={true}
          data-testid="whatsapp-mode-qr"
          className="text-left p-4 rounded-xl border border-amber-700 bg-amber-50/60 dark:bg-amber-950/25"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-amber-700 text-white">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Link Using QR Code
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  Self-hosted unofficial WhatsApp gateway via URL, 6-digit PIN, and phone QR scan (max 2 accounts).
                </p>
              </div>
            </div>
            <span
              className={`text-[11px] font-medium shrink-0 font-mono-num ${
                connectedQrCount > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : qrGateway?.configured
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              {connectedQrCount > 0
                ? `${connectedQrCount}/2 linked`
                : qrGateway?.configured
                ? 'Configured'
                : 'Active'}
            </span>
          </div>
        </div>
      </div>

      {/* Self-Hosted QR Code Gateway (2-Step Flow, Max 2 Accounts) */}
      {qrStep === 'guide' && (
        <DataPanel
          title="Link WhatsApp Using QR Code"
          subtitle="Host the self-hosted gateway repository on your server, then continue to enter your URL and 6-digit PIN."
        >
          <div className="space-y-5">
            {/* GitHub Repository Box */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center shrink-0">
                    <Github className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Self-Hosted WhatsApp Gateway Repository
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                      Deploy this repository on your own HTTPS server and protect it with a 6-digit PIN. Up to 2 WhatsApp accounts can be linked per restaurant.
                    </p>
                  </div>
                </div>
                <a
                  href={data.gatewayRepoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="whatsapp-gateway-repo-link"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 shrink-0 transition-colors"
                >
                  <span>Open on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-400 space-y-1">
                <p className="font-medium text-stone-800 dark:text-stone-200">
                  Expected gateway endpoints (authenticated via{' '}
                  <code className="font-mono-num">x-gateway-pin</code> header):
                </p>
                <p className="font-mono-num text-[11px] break-all">
                  POST /api/sessions/slot-1/qr &nbsp;·&nbsp; GET /api/sessions/slot-1/status
                  &nbsp;·&nbsp; POST /api/sessions/slot-1/logout
                </p>
                <p className="font-mono-num text-[11px] break-all">
                  POST /api/sessions/slot-2/qr &nbsp;·&nbsp; GET /api/sessions/slot-2/status
                  &nbsp;·&nbsp; POST /api/sessions/slot-2/logout
                </p>
              </div>
            </div>

            {/* Contact Details for Unofficial WhatsApp Setup */}
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-700 text-white flex items-center justify-center shrink-0">
                  <LifeBuoy className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Need help setting up unofficial WhatsApp?
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 leading-relaxed">
                    Contact our team to get help hosting the unofficial WhatsApp QR gateway and
                    generating your 6-digit PIN.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <a
                  href={`mailto:${SUPPORT_CONTACTS.supportEmail}?subject=Unofficial%20WhatsApp%20QR%20Setup`}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-800 dark:text-stone-200 hover:border-amber-600 transition-colors min-w-0"
                >
                  <Mail className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="truncate">{SUPPORT_CONTACTS.supportEmail}</span>
                </a>
                <a
                  href={SUPPORT_CONTACTS.phoneHref}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-800 dark:text-stone-200 hover:border-amber-600 transition-colors min-w-0"
                >
                  <Phone className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="font-mono-num truncate">{SUPPORT_CONTACTS.phoneDisplay}</span>
                </a>
                <button
                  type="button"
                  onClick={() => navigate('/settings/support')}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-800 dark:text-stone-200 hover:border-amber-600 transition-colors min-w-0"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="truncate">Open Support Ticket</span>
                </button>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Support hours: {SUPPORT_CONTACTS.hours} · Typical reply:{' '}
                {SUPPORT_CONTACTS.responseSla}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                data-testid="whatsapp-qr-continue-btn"
                onClick={() => setQrStep('configure')}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </DataPanel>
      )}

      {qrStep === 'configure' && (
        <div className="space-y-5">
          {/* Gateway URL + 6-digit PIN form */}
          <DataPanel
            title="Hosted Gateway Connection"
            subtitle="Enter the HTTPS URL of your hosted gateway repository and your 6-digit numeric PIN."
            action={
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setQrStep('guide')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Setup Guide</span>
                </button>
                {qrGateway?.configured && (
                  <button
                    type="button"
                    onClick={() => setRemoveGatewayOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            }
          >
            <form onSubmit={handleGatewaySubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-8 space-y-1.5">
                  <label
                    htmlFor="wa-gateway-url"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Hosted Gateway URL <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <Server className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="wa-gateway-url"
                      type="url"
                      value={gatewayUrl}
                      onChange={(e) => {
                        setGatewayUrl(e.target.value);
                        if (gatewayError) setGatewayError('');
                      }}
                      placeholder="https://wa.yourdomain.com"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-700"
                    />
                  </div>
                </div>

                <div className="md:col-span-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="wa-gateway-pin"
                      className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                    >
                      6-Digit PIN <span className="text-red-600">*</span>
                    </label>
                    {qrGateway?.hasPin && (
                      <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400">
                        Saved ({qrGateway.pinMasked})
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="wa-gateway-pin"
                      type={showGatewayPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoComplete="new-password"
                      value={gatewayPin}
                      onChange={(e) => {
                        setGatewayPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (gatewayError) setGatewayError('');
                      }}
                      placeholder={qrGateway?.hasPin ? 'Keep saved' : '000000'}
                      className="w-full min-h-[42px] pl-3 pr-10 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num tracking-[0.25em] text-stone-900 dark:text-stone-100 placeholder:tracking-normal placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGatewayPin((v) => !v)}
                      aria-label={showGatewayPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    >
                      {showGatewayPin ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {gatewayError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {gatewayError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-stone-100 dark:border-stone-800/80">
                <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    Only public HTTPS/HTTP hosts are allowed; local and private IPs are blocked.
                  </span>
                </p>
                <button
                  type="submit"
                  disabled={saveGatewayMutation.isPending}
                  data-testid="whatsapp-gateway-save-btn"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saveGatewayMutation.isPending ? 'Saving...' : 'Save Gateway URL & PIN'}
                  </span>
                </button>
              </div>
            </form>
          </DataPanel>

          {/* Linked QR Accounts (Strict Max 2) */}
          <DataPanel
            title={`Linked WhatsApp Accounts (${connectedQrCount}/${MAX_QR_LINKED_ACCOUNTS})`}
            subtitle="Maximum 2 WhatsApp accounts can be linked by scanning the QR code from your phone."
          >
            {!qrGateway?.configured ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/30">
                <Smartphone className="w-7 h-7 mx-auto text-stone-400" />
                <p className="mt-2 text-sm font-medium text-stone-800 dark:text-stone-200">
                  Save your gateway URL &amp; 6-digit PIN first
                </p>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                  Once saved, generate live QR codes for Account 1 and Account 2 directly from your
                  hosted server.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {qrAccounts.map((slotAcc) => {
                  const meta = getSlotStatusMeta(slotAcc.status);
                  const busy = slotBusy[slotAcc.slot];
                  const qrImg = slotQrImages[slotAcc.slot];
                  const localErr = slotErrors[slotAcc.slot] || slotAcc.lastError;
                  return (
                    <div
                      key={slotAcc.slot}
                      data-testid={`whatsapp-qr-slot-${slotAcc.slot}`}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 p-4 flex flex-col gap-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                            Account {slotAcc.slot} · {slotAcc.label}
                          </h3>
                          {slotAcc.status === 'connected' ? (
                            <p className="text-xs text-stone-600 dark:text-stone-300 font-mono-num mt-0.5 truncate">
                              {slotAcc.phoneNumber || slotAcc.displayName || 'Active session'}
                            </p>
                          ) : (
                            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                              Slot {slotAcc.slot} of {MAX_QR_LINKED_ACCOUNTS}
                            </p>
                          )}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${meta.className}`}
                        >
                          <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      {qrImg && slotAcc.status !== 'connected' && (
                        <div className="flex flex-col items-center bg-white rounded-xl border border-stone-200 p-3 text-center">
                          <img
                            src={qrImg}
                            alt={`Scan QR to link WhatsApp Account ${slotAcc.slot}`}
                            className="w-44 h-44 object-contain"
                          />
                          <p className="mt-2 text-[11px] text-stone-600 leading-relaxed">
                            WhatsApp → Linked Devices → Link a Device → Scan this code
                          </p>
                        </div>
                      )}

                      {localErr && (
                        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-2.5 text-xs text-red-700 dark:text-red-300">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{localErr}</span>
                        </div>
                      )}

                      <div className="mt-auto flex flex-wrap items-center gap-2">
                        {slotAcc.status !== 'connected' && (
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleConnectQrSlot(slotAcc.slot)}
                            data-testid={`whatsapp-qr-generate-${slotAcc.slot}`}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>
                              {busy === 'connect'
                                ? 'Requesting...'
                                : qrImg
                                ? 'Refresh QR'
                                : 'Generate QR Code'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => handleCheckQrSlotStatus(slotAcc.slot)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-60 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{busy === 'status' ? 'Checking...' : 'Check Status'}</span>
                        </button>

                        {(slotAcc.status === 'connected' || slotAcc.status === 'qr_pending') && (
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleUnlinkQrSlot(slotAcc.slot)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#181F26] hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60 text-xs font-medium text-red-700 dark:text-red-400 transition-colors"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>Disconnect</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </DataPanel>
        </div>
      )}

      {/* Message Trigger Automation Toggles */}
      <DataPanel
        title="WhatsApp Message Triggers"
        subtitle="Turn each toggle on or off to choose exactly when WhatsApp messages are sent."
        action={
          <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400">
            {enabledTriggersCount} of {WHATSAPP_AUTOMATION_DEFINITIONS.length} enabled
          </span>
        }
      >
        <div className="space-y-6">
          {WHATSAPP_AUTOMATION_GROUPS.map((group) => {
            const items = WHATSAPP_AUTOMATION_DEFINITIONS.filter((d) => d.group === group);
            return (
              <div key={group} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                  {group}
                </h3>
                <div className="divide-y divide-stone-100 dark:divide-stone-800/80 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]">
                  {items.map((item) => {
                    const enabled = Boolean(automations[item.key]);
                    const isSaving = savingToggleKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-100">
                            {item.label}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={item.label}
                          data-testid={`whatsapp-toggle-${item.key}`}
                          disabled={isSaving}
                          onClick={() => handleToggleAutomation(item.key)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-amber-600/30 disabled:opacity-60 ${
                            enabled
                              ? 'border-amber-700 bg-amber-700'
                              : 'border-stone-300 dark:border-stone-600 bg-stone-200 dark:bg-stone-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                              enabled ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </DataPanel>

      {/* Subtle Pointer to Website Click-to-Chat */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 text-xs text-stone-600 dark:text-stone-400">
        <span className="inline-flex items-center gap-2">
          <Globe className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span>
            Storefront Click-to-Chat number for your public website is managed in Website settings.
          </span>
        </span>
        <Link
          to="/website"
          className="font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
        >
          Open Website Settings →
        </Link>
      </div>

      {/* Confirmation Modal */}
      <ModalDialog
        open={removeGatewayOpen}
        onClose={() => setRemoveGatewayOpen(false)}
        title="Remove QR Gateway Settings"
        subtitle="Clear your hosted gateway URL, 6-digit PIN, and both QR account slots."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300">
            You can reconnect later by entering your gateway URL and 6-digit PIN again.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setRemoveGatewayOpen(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removeGatewayMutation.isPending}
              onClick={() => removeGatewayMutation.mutate()}
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {removeGatewayMutation.isPending ? 'Removing...' : 'Remove Gateway'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
