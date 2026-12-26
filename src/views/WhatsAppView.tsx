import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Blocks,
  ChevronDown,
  Clock,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Github,
  Globe,
  LifeBuoy,
  Mail,
  MessageCircle,
  Phone,
  QrCode,
  ReceiptText,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  Unlink,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  ModalDialog,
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
  type WhatsAppAutomationGroup,
  type WhatsAppAutomationKey,
  type WhatsAppAutomationsMap,
  type WhatsAppQrLinkedAccount,
  type WhatsAppQrSlotNumber,
} from '../lib/whatsapp-account';
import { PaymentGatewaysPanel } from '../components/integrations/PaymentGatewaysPanel';
import { WhatsFlowProPanel } from '../components/whatsapp/WhatsFlowProPanel';
import { countActivePaymentGateways } from '../lib/payment-gateways';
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
        dotClass: 'bg-emerald-500',
      };
    case 'qr_pending':
      return {
        label: 'Scan QR',
        className: 'text-amber-700 dark:text-amber-400',
        dotClass: 'bg-amber-500',
      };
    case 'error':
      return {
        label: 'Issue',
        className: 'text-red-700 dark:text-red-400',
        dotClass: 'bg-red-500',
      };
    default:
      return {
        label: 'Not linked',
        className: 'text-stone-500 dark:text-stone-400',
        dotClass: 'bg-stone-300 dark:bg-stone-600',
      };
  }
}

function getAutomationGroupIcon(group: WhatsAppAutomationGroup) {
  switch (group) {
    case 'Orders':
      return ShoppingBag;
    case 'Payments & Booking':
      return ReceiptText;
    case 'Floor & Staff Alerts':
      return Bell;
    case 'Storefront & Sharing':
      return Globe;
    default:
      return MessageCircle;
  }
}

export function WhatsAppView({
  tenant,
  defaultTab,
}: {
  tenant?: Tenant;
  defaultTab?: 'whatsapp' | 'payments';
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ tab?: string }>();
  const addToast = useAppStore((s) => s.addToast);

  const resolvedTab: 'whatsapp' | 'payments' =
    params.tab === 'payments' || params.tab === 'payment-gateways'
      ? 'payments'
      : params.tab === 'whatsapp'
      ? 'whatsapp'
      : defaultTab
      ? defaultTab
      : location.pathname.startsWith('/integrations/payments')
      ? 'payments'
      : 'whatsapp';

  const [activeTab, setActiveTab] = useState<'whatsapp' | 'payments'>(resolvedTab);

  useEffect(() => {
    setActiveTab(resolvedTab);
  }, [resolvedTab]);

  const { data, isLoading, isError, refetch } = useQuery<WhatsAppApiPayload>({
    queryKey: ['whatsapp-account', tenant?.id],
    queryFn: () => apiFetch('/api/whatsapp'),
  });

  // QR setup step: 'guide' | 'configure'
  const [qrStep, setQrStep] = useState<'guide' | 'configure'>('guide');
  const [showEndpoints, setShowEndpoints] = useState(false);

  // Accordion open state for Message Triggers groups (keep first group open by default)
  const [openTriggerGroups, setOpenTriggerGroups] = useState<Record<string, boolean>>({
    Orders: true,
    'Payments & Booking': false,
    'Floor & Staff Alerts': false,
    'Storefront & Sharing': false,
  });

  // Self-hosted QR gateway state
  const [gatewayUrl, setGatewayUrl] = useState('');
  const [gatewayPin, setGatewayPin] = useState('');
  const [showGatewayPin, setShowGatewayPin] = useState(false);
  const [gatewayError, setGatewayError] = useState('');
  const [removeGatewayOpen, setRemoveGatewayOpen] = useState(false);

  // Active QR images returned from the user's hosted gateway
  const [slotQrImages, setSlotQrImages] = useState<Record<number, string>>({});
  const [slotBusy, setSlotBusy] = useState<Record<number, 'connect' | 'status' | 'unlink' | null>>(
    {}
  );
  const [slotErrors, setSlotErrors] = useState<Record<number, string>>({});

  // Message trigger automation toggles
  const [automations, setAutomations] = useState<WhatsAppAutomationsMap>(() =>
    buildDefaultWhatsAppAutomations()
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

  function switchTab(next: 'whatsapp' | 'payments') {
    setActiveTab(next);
    navigate(next === 'whatsapp' ? '/integrations/whatsapp' : '/integrations/payments', {
      replace: true,
    });
  }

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
        { method: 'POST', body: JSON.stringify({}) }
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

  const qrGateway = data?.account.qrGateway;
  const qrAccounts =
    data?.account.qrAccounts && data.account.qrAccounts.length > 0
      ? data.account.qrAccounts.slice(0, MAX_QR_LINKED_ACCOUNTS)
      : buildDefaultQrAccounts();
  const connectedQrCount = qrAccounts.filter((a) => a.status === 'connected').length;
  const enabledTriggersCount = WHATSAPP_AUTOMATION_DEFINITIONS.filter(
    (d) => automations[d.key]
  ).length;
  const activePgCount = countActivePaymentGateways(tenant?.socialLinksJson?.paymentGateways);
  const whatsappLinked = Boolean(
    connectedQrCount > 0 ||
      tenant?.socialLinksJson?.whatsappAccount?.connected ||
      tenant?.socialLinksJson?.whatsapp
  );

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Crisp Minimal Integrations Header (No stat box clutter) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-700 text-white flex items-center justify-center shrink-0 shadow-sm mt-0.5">
            <Blocks className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Integrations
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
              Connect WhatsApp messaging and your payment gateway.
            </p>
          </div>
        </div>
      </div>

      {/* Clean Segmented Tabs: WhatsApp FIRST, Payment Gateway SECOND */}
      <div
        role="tablist"
        aria-label="Integration categories"
        className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-100/90 dark:bg-stone-900/80 p-1 w-full sm:w-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'whatsapp'}
          onClick={() => switchTab('whatsapp')}
          data-testid="integrations-tab-whatsapp"
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeTab === 'whatsapp'
              ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
              : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <MessageCircle
            className={`w-4 h-4 shrink-0 ${
              activeTab === 'whatsapp' ? 'text-emerald-600 dark:text-emerald-400' : ''
            }`}
          />
          <span>WhatsApp</span>
          {whatsappLinked && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'payments'}
          onClick={() => switchTab('payments')}
          data-testid="integrations-tab-payments"
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
            activeTab === 'payments'
              ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
              : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <CreditCard
            className={`w-4 h-4 shrink-0 ${
              activeTab === 'payments' ? 'text-amber-700 dark:text-amber-400' : ''
            }`}
          />
          <span>Payment Gateway</span>
          {activePgCount > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          )}
        </button>
      </div>

      {activeTab === 'payments' ? (
        <PaymentGatewaysPanel tenant={tenant} />
      ) : isLoading ? (
        <DataPanel title="WhatsApp">
          <SkeletonBlock rows={5} />
        </DataPanel>
      ) : isError || !data ? (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Unable to load WhatsApp settings
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Something went wrong while fetching your WhatsApp connection status.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* WhatsFlow Pro Headless REST API Console (100% API-driven) */}
          <WhatsFlowProPanel />

          {/* Unified Modern WhatsApp QR Gateway Card (No redundant mode switcher!) */}
          <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.05)]">
            <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600" />

            {/* Clean Header + 2-Step Inline Pill Control */}
            <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      WhatsApp QR Gateway
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold font-mono-num ${
                        connectedQrCount > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : qrGateway?.configured
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          connectedQrCount > 0
                            ? 'bg-emerald-500'
                            : qrGateway?.configured
                            ? 'bg-amber-500'
                            : 'bg-stone-300 dark:bg-stone-600'
                        }`}
                      />
                      {connectedQrCount > 0
                        ? `${connectedQrCount}/${MAX_QR_LINKED_ACCOUNTS} linked`
                        : qrGateway?.configured
                        ? 'Ready to scan'
                        : 'Not connected'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                    Connect up to 2 WhatsApp numbers by scanning a QR code from your phone.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:inline-flex rounded-xl bg-stone-100 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 p-1 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setQrStep('guide')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    qrStep === 'guide'
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  1. Setup Guide
                </button>
                <button
                  type="button"
                  onClick={() => setQrStep('configure')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    qrStep === 'configure'
                      ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                  }`}
                >
                  2. Connect QR
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              {qrStep === 'guide' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* GitHub Gateway Hosting Card */}
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 p-4 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center shrink-0">
                            <Github className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                              Host Gateway Server
                            </h3>
                            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 leading-relaxed">
                              Deploy the lightweight repository on any HTTPS server and set a 6-digit security PIN.
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowEndpoints((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 transition-colors"
                        >
                          <span>{showEndpoints ? 'Hide' : 'View'} API endpoints</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              showEndpoints ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {showEndpoints && (
                          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-3 space-y-1.5 text-[11px] font-mono-num text-stone-600 dark:text-stone-300 overflow-x-auto">
                            <p className="font-sans text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                              Auth header: <span className="font-mono-num">x-gateway-pin</span>
                            </p>
                            <p className="whitespace-nowrap">POST /api/sessions/slot-1/qr</p>
                            <p className="whitespace-nowrap">GET  /api/sessions/slot-1/status</p>
                            <p className="whitespace-nowrap">POST /api/sessions/slot-1/logout</p>
                            <p className="whitespace-nowrap text-stone-400 dark:text-stone-500">
                              (Same paths with slot-2 for second account)
                            </p>
                          </div>
                        )}
                      </div>

                      <a
                        href={data.gatewayRepoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="whatsapp-gateway-repo-link"
                        className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors w-full"
                      >
                        <span>Open Repository on GitHub</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>

                    {/* Setup Support Card */}
                    <div className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 flex flex-col justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <LifeBuoy className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                            Need Setup Help?
                          </h3>
                          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-relaxed">
                            Our team can help host your QR server and generate your 6-digit PIN quickly.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <a
                            href={`mailto:${SUPPORT_CONTACTS.supportEmail}?subject=WhatsApp%20QR%20Setup`}
                            className="flex items-center justify-center gap-2 min-h-[38px] px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-800 dark:text-stone-200 hover:border-emerald-500 transition-colors min-w-0"
                          >
                            <Mail className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="truncate font-medium">Email Support</span>
                          </a>
                          <a
                            href={SUPPORT_CONTACTS.phoneHref}
                            className="flex items-center justify-center gap-2 min-h-[38px] px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] text-stone-800 dark:text-stone-200 hover:border-emerald-500 transition-colors min-w-0"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="font-mono-num truncate font-medium">Call Team</span>
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate('/settings/support')}
                          className="w-full flex items-center justify-center gap-2 min-h-[38px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white/90 dark:bg-[#181F26] text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 font-semibold transition-colors"
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Open Support Ticket</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Support hours: {SUPPORT_CONTACTS.hours} · Reply: {SUPPORT_CONTACTS.responseSla}
                    </p>
                    <button
                      type="button"
                      data-testid="whatsapp-qr-continue-btn"
                      onClick={() => setQrStep('configure')}
                      className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors w-full sm:w-auto"
                    >
                      <span>Continue to Connect</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Gateway URL + PIN Form */}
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
                            className="w-full min-h-[42px] pl-9 pr-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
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
                            className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num tracking-[0.22em] text-stone-900 dark:text-stone-100 placeholder:tracking-normal placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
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

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>Only public HTTPS/HTTP hosts are allowed.</span>
                      </p>
                      <div className="flex items-center gap-2.5 justify-end">
                        {qrGateway?.configured && (
                          <button
                            type="button"
                            onClick={() => setRemoveGatewayOpen(true)}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={saveGatewayMutation.isPending}
                          data-testid="whatsapp-gateway-save-btn"
                          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
                        >
                          <Save className="w-4 h-4" />
                          <span>
                            {saveGatewayMutation.isPending ? 'Saving...' : 'Save Gateway'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>

                  {/* 2 QR Account Slots */}
                  <div className="pt-4 border-t border-stone-100 dark:border-stone-800/80 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                        Linked Accounts ({connectedQrCount}/{MAX_QR_LINKED_ACCOUNTS})
                      </h3>
                    </div>

                    {!qrGateway?.configured ? (
                      <div className="py-7 px-4 text-center rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900/30">
                        <Smartphone className="w-7 h-7 mx-auto text-stone-400" />
                        <p className="mt-2 text-sm font-semibold text-stone-800 dark:text-stone-200">
                          Save your gateway URL &amp; PIN above
                        </p>
                        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                          Once saved, generate live QR codes for your primary and secondary WhatsApp numbers.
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
                              className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 p-4 flex flex-col gap-3.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                                    {slotAcc.label || `Account ${slotAcc.slot}`}
                                  </h4>
                                  <p className="text-xs text-stone-500 dark:text-stone-400 font-mono-num mt-0.5 truncate">
                                    {slotAcc.status === 'connected'
                                      ? slotAcc.phoneNumber || slotAcc.displayName || 'Active session'
                                      : `Slot ${slotAcc.slot} of ${MAX_QR_LINKED_ACCOUNTS}`}
                                  </p>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${meta.className}`}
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
                                  <p className="mt-2 text-[11px] text-stone-600">
                                    WhatsApp → Linked Devices → Scan QR
                                  </p>
                                </div>
                              )}

                              {localErr && (
                                <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-2.5 text-xs text-red-700 dark:text-red-300">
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
                                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                                  >
                                    <QrCode className="w-3.5 h-3.5" />
                                    <span>
                                      {busy === 'connect'
                                        ? 'Loading...'
                                        : qrImg
                                        ? 'Refresh QR'
                                        : 'Generate QR'}
                                    </span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={Boolean(busy)}
                                  onClick={() => handleCheckQrSlotStatus(slotAcc.slot)}
                                  className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-60 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>{busy === 'status' ? 'Checking...' : 'Check'}</span>
                                </button>

                                {(slotAcc.status === 'connected' ||
                                  slotAcc.status === 'qr_pending') && (
                                  <button
                                    type="button"
                                    disabled={Boolean(busy)}
                                    onClick={() => handleUnlinkQrSlot(slotAcc.slot)}
                                    className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#181F26] hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-60 text-xs font-medium text-red-700 dark:text-red-400 transition-colors"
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
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Sleek Collapsible Message Trigger Groups */}
          <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  Message Triggers
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Choose which restaurant events send automatic WhatsApp updates.
                </p>
              </div>
              <span className="text-xs font-semibold font-mono-num text-emerald-700 dark:text-emerald-400 shrink-0">
                {enabledTriggersCount}/{WHATSAPP_AUTOMATION_DEFINITIONS.length} on
              </span>
            </div>

            <div className="space-y-2.5">
              {WHATSAPP_AUTOMATION_GROUPS.map((group) => {
                const items = WHATSAPP_AUTOMATION_DEFINITIONS.filter((d) => d.group === group);
                const enabledInGroup = items.filter((d) => Boolean(automations[d.key])).length;
                const isOpen = Boolean(openTriggerGroups[group]);
                const GroupIcon = getAutomationGroupIcon(group);

                return (
                  <div
                    key={group}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenTriggerGroups((prev) => ({ ...prev, [group]: !prev[group] }))
                      }
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-stone-50/70 dark:bg-stone-900/40 hover:bg-stone-100/70 dark:hover:bg-stone-900/70 transition-colors text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center shrink-0">
                          <GroupIcon className="w-4 h-4" />
                        </div>
                        <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {group}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                          {enabledInGroup}/{items.length}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-stone-400 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="divide-y divide-stone-100 dark:divide-stone-800/80 bg-white dark:bg-[#181F26]">
                        {items.map((item) => {
                          const enabled = Boolean(automations[item.key]);
                          const isSaving = savingToggleKey === item.key;
                          return (
                            <div
                              key={item.key}
                              className="flex items-center justify-between gap-4 px-4 py-3"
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
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:opacity-60 ${
                                  enabled
                                    ? 'border-emerald-600 bg-emerald-600'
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
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Subtle Pointer to Website Click-to-Chat */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30 text-xs text-stone-600 dark:text-stone-400">
            <span className="inline-flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <span>Public storefront Click-to-Chat number is managed in Website settings.</span>
            </span>
            <Link
              to="/website"
              className="font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              Website Settings →
            </Link>
          </div>
        </div>
      )}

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
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removeGatewayMutation.isPending}
              onClick={() => removeGatewayMutation.mutate()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {removeGatewayMutation.isPending ? 'Removing...' : 'Remove Gateway'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
