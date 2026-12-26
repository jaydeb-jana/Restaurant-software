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
      ) : (
        <div className="space-y-4">
          <WhatsFlowProPanel />

          {/* Official WhatsApp Business API (Coming Soon — Non-interactive) */}
          <section
            aria-disabled="true"
            className="rounded-2xl border border-dashed border-stone-300/90 dark:border-stone-700/80 bg-white/60 dark:bg-[#161C23]/60 px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 opacity-85"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200/80 dark:border-stone-700 text-stone-500 dark:text-stone-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-sm sm:text-[15px] font-bold text-[#0D1B2A] dark:text-stone-100">
                    Official WhatsApp Business API
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.08em] bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 text-amber-800 dark:text-amber-300">
                    Coming Soon
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Meta Cloud API integration with verified business templates, green-tick support, and official webhooks.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled
              aria-disabled="true"
              className="w-full sm:w-auto h-9 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400 text-xs font-semibold whitespace-nowrap shrink-0 cursor-not-allowed"
            >
              Coming Soon
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
