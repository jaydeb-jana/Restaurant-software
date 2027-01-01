import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Link2,
  Lock,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog, SkeletonBlock } from '../ui/Primitives';
import {
  DEFAULT_PAY0_BASE_URL,
  RAZORPAY_DASHBOARD_KEYS_URL,
  validatePay0BaseUrl,
  validatePay0RedirectUrl,
  validatePay0UserToken,
  validateRazorpayKeyId,
  validateRazorpaySecret,
  type DefaultPaymentGateway,
  type PaymentGatewayProvider,
  type PaymentGatewaysConfig,
  type RazorpayMode,
} from '../../lib/payment-gateways';
import { isSafeHttpUrl, loadRazorpayCheckout } from '../../lib/razorpay-checkout';
import type { Tenant } from '../../types/restaurant';

interface PaymentGatewaysApiPayload {
  config: PaymentGatewaysConfig;
  restaurantName: string;
  restaurantSlug: string;
  razorpayWebhookUrl: string;
  pay0CallbackUrl: string;
  pay0DefaultRedirectUrl: string;
  warning?: string;
}

interface TestGatewayResponse extends PaymentGatewaysApiPayload {
  ok: boolean;
  message: string;
  latencyMs?: number;
}

function formatTestedTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function PaymentGatewaysPanel({ tenant }: { tenant?: Tenant }) {
  const qc = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);

  const { data, isLoading, isError, refetch } = useQuery<PaymentGatewaysApiPayload>({
    queryKey: ['payment-gateways', tenant?.id],
    queryFn: () => apiFetch('/api/payment-gateways'),
  });

  const [selectedProvider, setSelectedProvider] = useState<PaymentGatewayProvider>('razorpay');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<PaymentGatewayProvider | null>(null);

  // Razorpay form state (mutually exclusive with Pay0 UPI)
  const [rzpEnabled, setRzpEnabled] = useState(true);
  const [rzpMode, setRzpMode] = useState<RazorpayMode>('test');
  const [rzpKeyId, setRzpKeyId] = useState('');
  const [rzpKeySecret, setRzpKeySecret] = useState('');
  const [rzpWebhookSecret, setRzpWebhookSecret] = useState('');
  const [rzpAutoCapture, setRzpAutoCapture] = useState(true);
  const [showRzpSecret, setShowRzpSecret] = useState(false);
  const [showRzpWebhook, setShowRzpWebhook] = useState(false);
  const [rzpError, setRzpError] = useState('');
  const [rzpTesting, setRzpTesting] = useState(false);
  const [rzpCreatingTestPay, setRzpCreatingTestPay] = useState(false);
  const [rzpVerifiedPayId, setRzpVerifiedPayId] = useState('');

  // Pay0 3rd-party UPI form state (mutually exclusive with Razorpay)
  const [pay0Enabled, setPay0Enabled] = useState(false);
  const [pay0BaseUrl, setPay0BaseUrl] = useState(DEFAULT_PAY0_BASE_URL);
  const [pay0MerchantLabel, setPay0MerchantLabel] = useState('Instant UPI Pay');
  const [pay0UserToken, setPay0UserToken] = useState('');
  const [pay0RedirectUrl, setPay0RedirectUrl] = useState('');
  const [showPay0Token, setShowPay0Token] = useState(false);
  const [pay0Error, setPay0Error] = useState('');
  const [pay0Testing, setPay0Testing] = useState(false);
  const [pay0CreatingTestPay, setPay0CreatingTestPay] = useState(false);
  const [pay0TestPayUrl, setPay0TestPayUrl] = useState('');
  const [pay0ModalOpen, setPay0ModalOpen] = useState(false);

  useEffect(() => {
    if (!data?.config) return;
    const { razorpay, pay0 } = data.config;
    // Focus whichever gateway is currently linked/active on load
    if (pay0.configured && !razorpay.configured) {
      setSelectedProvider('pay0');
    } else if (razorpay.configured) {
      setSelectedProvider('razorpay');
    }

    // Never allow both toggles to be true at the same time
    const nextRzpEnabled = razorpay.configured
      ? razorpay.enabled
      : pay0.configured && pay0.enabled
      ? false
      : true;
    const nextPay0Enabled = nextRzpEnabled
      ? false
      : pay0.configured
      ? pay0.enabled
      : !razorpay.configured;

    setRzpEnabled(nextRzpEnabled);
    setRzpMode(razorpay.mode || 'test');
    setRzpKeyId(razorpay.keyId || '');
    setRzpAutoCapture(razorpay.autoCapture !== false);
    setRzpKeySecret('');
    setRzpWebhookSecret('');

    setPay0Enabled(nextPay0Enabled);
    setPay0BaseUrl(pay0.baseUrl || DEFAULT_PAY0_BASE_URL);
    setPay0MerchantLabel(pay0.merchantLabel || 'Instant UPI Pay');
    setPay0RedirectUrl(pay0.redirectUrl || '');
    setPay0UserToken('');
  }, [data]);

  function handleSelectProvider(next: PaymentGatewayProvider) {
    setSelectedProvider(next);
    const rzpCfg = data?.config.razorpay;
    const pay0Cfg = data?.config.pay0;
    // If neither gateway is linked yet, keep only the selected one toggled ON
    if (!rzpCfg?.configured && !pay0Cfg?.configured) {
      setRzpEnabled(next === 'razorpay');
      setPay0Enabled(next === 'pay0');
    }
  }

  function handleToggleRazorpay() {
    setRzpEnabled((prev) => {
      const next = !prev;
      if (next) setPay0Enabled(false);
      return next;
    });
  }

  function handleTogglePay0() {
    setPay0Enabled((prev) => {
      const next = !prev;
      if (next) setRzpEnabled(false);
      return next;
    });
  }

  function applyPayload(updated: PaymentGatewaysApiPayload) {
    qc.setQueryData(['payment-gateways', tenant?.id], updated);
    qc.invalidateQueries({ queryKey: ['bootstrap'] });
  }

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      addToast({ type: 'success', title: 'Copied to clipboard' });
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      addToast({ type: 'error', title: 'Copy failed', description: 'Please copy manually.' });
    }
  }

  const saveRazorpayMutation = useMutation({
    mutationFn: () => {
      const detectedMode: RazorpayMode = rzpKeyId.trim().startsWith('rzp_live_')
        ? 'live'
        : rzpKeyId.trim().startsWith('rzp_test_')
        ? 'test'
        : rzpMode;
      return apiFetch<PaymentGatewaysApiPayload>('/api/payment-gateways/razorpay', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: rzpEnabled,
          mode: detectedMode,
          keyId: rzpKeyId.trim(),
          keySecret: rzpKeySecret.trim(),
          webhookSecret: rzpWebhookSecret.trim(),
          autoCapture: rzpAutoCapture,
        }),
      });
    },
    onSuccess: (updated) => {
      applyPayload(updated);
      setRzpKeySecret('');
      setRzpWebhookSecret('');
      setRzpError('');
      addToast({
        type: updated.warning ? 'info' : 'success',
        title: rzpEnabled ? 'Razorpay activated' : 'Razorpay saved (paused)',
        description:
          updated.warning ||
          (rzpEnabled
            ? 'Razorpay is now your active payment gateway.'
            : 'Credentials stored securely on the server.'),
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not save Razorpay settings.';
      setRzpError(msg);
      addToast({ type: 'error', title: 'Save failed', description: msg });
    },
  });

  const savePay0Mutation = useMutation({
    mutationFn: () =>
      apiFetch<PaymentGatewaysApiPayload>('/api/payment-gateways/pay0', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: pay0Enabled,
          baseUrl: pay0BaseUrl.trim() || DEFAULT_PAY0_BASE_URL,
          merchantLabel: pay0MerchantLabel.trim() || 'Instant UPI Pay',
          redirectUrl: pay0RedirectUrl.trim(),
          userToken: pay0UserToken.trim(),
        }),
      }),
    onSuccess: (updated) => {
      applyPayload(updated);
      setPay0UserToken('');
      setPay0Error('');
      addToast({
        type: 'success',
        title: pay0Enabled ? 'Pay0 UPI activated' : 'Pay0 UPI saved (paused)',
        description: pay0Enabled
          ? 'Pay0 UPI Gateway is now your active payment gateway.'
          : 'Merchant token stored securely on the server.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not save Pay0 UPI gateway settings.';
      setPay0Error(msg);
      addToast({ type: 'error', title: 'Save failed', description: msg });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (provider: PaymentGatewayProvider) =>
      apiFetch<PaymentGatewaysApiPayload>(`/api/payment-gateways/${provider}`, {
        method: 'DELETE',
      }),
    onSuccess: (updated, provider) => {
      applyPayload(updated);
      setRemoveTarget(null);
      if (provider === 'razorpay') {
        setRzpKeyId('');
        setRzpKeySecret('');
        setRzpWebhookSecret('');
        setRzpError('');
      } else {
        setPay0BaseUrl(DEFAULT_PAY0_BASE_URL);
        setPay0UserToken('');
        setPay0RedirectUrl('');
        setPay0Error('');
      }
      addToast({
        type: 'info',
        title: provider === 'razorpay' ? 'Razorpay removed' : 'Pay0 UPI removed',
        description: 'Saved credentials were cleared from the server.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not remove gateway.';
      addToast({ type: 'error', title: 'Remove failed', description: msg });
    },
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (defaultProvider: DefaultPaymentGateway) =>
      apiFetch<PaymentGatewaysApiPayload>('/api/payment-gateways/default', {
        method: 'PATCH',
        body: JSON.stringify({ defaultProvider }),
      }),
    onSuccess: (updated, defaultProvider) => {
      applyPayload(updated);
      if (defaultProvider === 'razorpay' || defaultProvider === 'pay0') {
        setSelectedProvider(defaultProvider);
      }
      addToast({
        type: 'success',
        title:
          defaultProvider === 'none'
            ? 'Online payment gateway paused'
            : `${defaultProvider === 'razorpay' ? 'Razorpay' : 'Pay0 UPI'} set as Primary`,
        description:
          defaultProvider === 'none'
            ? 'Both gateways are saved and currently inactive.'
            : 'All live checkout payments will now use this gateway only.',
      });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Could not switch primary gateway.';
      addToast({ type: 'error', title: 'Switch failed', description: msg });
    },
  });

  async function handleTestRazorpay() {
    setRzpTesting(true);
    try {
      const res = await apiFetch<TestGatewayResponse>('/api/payment-gateways/razorpay/test', {
        method: 'POST',
      });
      applyPayload(res);
      addToast({
        type: res.ok ? 'success' : 'error',
        title: res.ok ? 'Razorpay connected' : 'Razorpay check failed',
        description: res.message,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Razorpay verification failed.';
      addToast({ type: 'error', title: 'Razorpay check failed', description: msg });
      refetch();
    } finally {
      setRzpTesting(false);
    }
  }

  async function handleTestPay0() {
    setPay0Testing(true);
    try {
      const res = await apiFetch<TestGatewayResponse>('/api/payment-gateways/pay0/test', {
        method: 'POST',
      });
      applyPayload(res);
      addToast({
        type: res.ok ? 'success' : 'error',
        title: res.ok ? 'Pay0 gateway reachable' : 'Pay0 check failed',
        description: res.message,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Pay0 verification failed.';
      addToast({ type: 'error', title: 'Pay0 check failed', description: msg });
      refetch();
    } finally {
      setPay0Testing(false);
    }
  }

  async function handleCreateRazorpayTestPayment() {
    setRzpCreatingTestPay(true);
    setRzpError('');
    setRzpVerifiedPayId('');
    try {
      const [RazorpayCtor, order] = await Promise.all([
        loadRazorpayCheckout(),
        apiFetch<{
          ok: boolean;
          mode: string;
          keyId: string;
          orderId: string;
          amountPaise: number;
          amountInr: number;
          currency: string;
          restaurantName: string;
        }>('/api/payment-gateways/razorpay/test-payment', {
          method: 'POST',
        }),
      ]);

      const rzp = new RazorpayCtor({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency || 'INR',
        name: order.restaurantName || data?.restaurantName || 'RestoCraft',
        description: `₹1 Payment Gateway Test (${order.mode.toUpperCase()})`,
        order_id: order.orderId,
        theme: { color: '#2563EB' },
        modal: {
          escape: true,
          backdropclose: false,
          ondismiss: () => {
            setRzpCreatingTestPay(false);
            addToast({
              type: 'info',
              title: 'Test payment closed',
              description: 'Razorpay checkout popup was dismissed before payment.',
            });
          },
        },
        handler: async (response) => {
          try {
            const verified = await apiFetch<
              PaymentGatewaysApiPayload & { ok: boolean; message: string; paymentId: string }
            >('/api/payment-gateways/razorpay/verify-test-payment', {
              method: 'POST',
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            applyPayload(verified);
            setRzpVerifiedPayId(verified.paymentId || response.razorpay_payment_id);
            addToast({
              type: 'success',
              title: `₹1 Test Payment Verified (${order.mode.toUpperCase()})`,
              description: `Payment ID: ${verified.paymentId || response.razorpay_payment_id}`,
            });
          } catch (verifyErr: unknown) {
            const msg =
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment completed, but signature verification failed.';
            setRzpError(msg);
            addToast({ type: 'error', title: 'Verification failed', description: msg });
          } finally {
            setRzpCreatingTestPay(false);
          }
        },
      });

      rzp.on('payment.failed', (failure) => {
        const desc =
          failure?.error?.description ||
          failure?.error?.reason ||
          'Razorpay test payment failed.';
        setRzpError(desc);
        setRzpCreatingTestPay(false);
        addToast({ type: 'error', title: 'Test payment failed', description: desc });
      });

      rzp.open();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not open Razorpay ₹1 test checkout.';
      setRzpError(msg);
      setRzpCreatingTestPay(false);
      addToast({ type: 'error', title: 'Test payment failed', description: msg });
    }
  }

  async function handleCreatePay0TestPayment() {
    setPay0CreatingTestPay(true);
    setPay0Error('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        amountInr: number;
        paymentUrl: string;
        orderId: string;
      }>('/api/payment-gateways/pay0/test-payment', {
        method: 'POST',
      });
      if (!isSafeHttpUrl(res.paymentUrl)) {
        throw new Error('Pay0 returned an invalid checkout URL.');
      }
      setPay0TestPayUrl(res.paymentUrl);
      setPay0ModalOpen(true);
      addToast({
        type: 'success',
        title: '₹1 Pay0 Test Payment ready',
        description: 'Checkout opened right here in-page.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not create ₹1 Pay0 test payment.';
      setPay0Error(msg);
      addToast({ type: 'error', title: 'Test payment failed', description: msg });
    } finally {
      setPay0CreatingTestPay(false);
    }
  }

  function handleSaveRazorpay(e: React.FormEvent) {
    e.preventDefault();
    const detectedMode: RazorpayMode = rzpKeyId.trim().startsWith('rzp_live_')
      ? 'live'
      : rzpKeyId.trim().startsWith('rzp_test_')
      ? 'test'
      : rzpMode;
    const keyCheck = validateRazorpayKeyId(rzpKeyId, detectedMode);
    if (!keyCheck.ok) {
      setRzpError(keyCheck.error || 'Enter a valid Razorpay Key ID.');
      return;
    }
    const hasExistingSecret = Boolean(data?.config.razorpay.hasKeySecret);
    if (rzpKeySecret.trim() || !hasExistingSecret) {
      const secretCheck = validateRazorpaySecret(rzpKeySecret);
      if (!secretCheck.ok) {
        setRzpError(secretCheck.error || 'Enter a valid Razorpay Key Secret.');
        return;
      }
    }
    setRzpError('');
    saveRazorpayMutation.mutate();
  }

  function handleSavePay0(e: React.FormEvent) {
    e.preventDefault();
    const urlCheck = validatePay0BaseUrl(pay0BaseUrl);
    if (!urlCheck.ok) {
      setPay0Error(urlCheck.error || 'Enter a valid Pay0 API base URL.');
      return;
    }
    const redirectCheck = validatePay0RedirectUrl(pay0RedirectUrl);
    if (!redirectCheck.ok) {
      setPay0Error(redirectCheck.error || 'Enter a valid redirect URL.');
      return;
    }
    const hasExistingToken = Boolean(data?.config.pay0.hasUserToken);
    if (pay0UserToken.trim() || !hasExistingToken) {
      const tokenCheck = validatePay0UserToken(pay0UserToken);
      if (!tokenCheck.ok) {
        setPay0Error(tokenCheck.error || 'Enter a valid Pay0 merchant user_token.');
        return;
      }
    }
    setPay0Error('');
    savePay0Mutation.mutate();
  }

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6">
        <SkeletonBlock rows={5} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
          Unable to load payment gateway settings
        </p>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Something went wrong while fetching your configuration.
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const { razorpay, pay0 } = data.config;
  const isRazorpay = selectedProvider === 'razorpay';
  const rzpKeyModeWarning =
    rzpKeyId.trim() && validateRazorpayKeyId(rzpKeyId, rzpMode).warning
      ? validateRazorpayKeyId(rzpKeyId, rzpMode).warning
      : '';

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
          Payment Gateways
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Add &amp; save credentials for both gateways anytime — only the Primary gateway is used.
        </p>
      </div>

      {/* Prominent Primary Payment Gateway Switcher */}
      <div
        data-testid="primary-gateway-selector"
        className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Primary Payment Gateway
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                data.config.defaultProvider === 'razorpay'
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/70'
                  : data.config.defaultProvider === 'pay0'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 border-stone-200 dark:border-stone-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  data.config.defaultProvider === 'razorpay'
                    ? 'bg-blue-500'
                    : data.config.defaultProvider === 'pay0'
                    ? 'bg-emerald-500'
                    : 'bg-stone-400'
                }`}
              />
              {data.config.defaultProvider === 'razorpay'
                ? 'Razorpay Active'
                : data.config.defaultProvider === 'pay0'
                ? 'Pay0 UPI Active'
                : 'None Active'}
            </span>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Only the selected gateway handles checkout payments. The unselected one is never used until selected again.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Primary payment gateway"
          className="inline-flex items-center p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shrink-0 self-start lg:self-auto"
        >
          {(
            [
              { id: 'none', label: 'None', ready: true },
              { id: 'razorpay', label: 'Razorpay', ready: razorpay.configured },
              { id: 'pay0', label: 'Pay0 UPI', ready: pay0.configured },
            ] as const
          ).map((opt) => {
            const active = data.config.defaultProvider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={setPrimaryMutation.isPending}
                data-testid={`primary-gw-${opt.id}`}
                onClick={() => {
                  if (!opt.ready && (opt.id === 'razorpay' || opt.id === 'pay0')) {
                    handleSelectProvider(opt.id);
                    addToast({
                      type: 'info',
                      title: `Add ${opt.label} details first`,
                      description: `Save your ${opt.label} credentials below, then select it as Primary.`,
                    });
                    return;
                  }
                  if (!active) {
                    setPrimaryMutation.mutate(opt.id);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  active
                    ? opt.id === 'pay0'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : opt.id === 'razorpay'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                    : opt.ready
                    ? 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                    : 'text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300'
                }`}
              >
                {active && opt.id !== 'none' && (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Card Gateway Selector (Both Configurable, Strictly One Active) */}
      <div
        role="tablist"
        aria-label="Choose payment gateway"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={isRazorpay}
          onClick={() => handleSelectProvider('razorpay')}
          data-testid="pg-select-razorpay"
          className={`group flex items-start justify-between gap-3 p-4 rounded-xl border text-left transition-all cursor-pointer ${
            isRazorpay
              ? 'border-blue-600/80 dark:border-blue-500/70 bg-blue-50/40 dark:bg-blue-950/20 ring-2 ring-blue-600/10'
              : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] hover:border-stone-300 dark:hover:border-stone-700'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isRazorpay
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 group-hover:text-blue-600 dark:group-hover:text-blue-400'
              }`}
            >
              <CreditCard className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Razorpay
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                UPI, Cards, Netbanking &amp; Wallets
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 border ${
              razorpay.configured && razorpay.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70'
                : razorpay.configured
                ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                : 'bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 border-stone-200/80 dark:border-stone-700/80'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                razorpay.configured && razorpay.enabled
                  ? 'bg-emerald-500'
                  : razorpay.configured
                  ? 'bg-stone-400 dark:bg-stone-500'
                  : 'bg-stone-300 dark:bg-stone-600'
              }`}
            />
            <span>
              {razorpay.configured
                ? razorpay.enabled
                  ? 'Active'
                  : 'Saved'
                : 'Not set'}
            </span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={!isRazorpay}
          onClick={() => handleSelectProvider('pay0')}
          data-testid="pg-select-pay0"
          className={`group flex items-start justify-between gap-3 p-4 rounded-xl border text-left transition-all cursor-pointer ${
            !isRazorpay
              ? 'border-emerald-600/80 dark:border-emerald-500/70 bg-emerald-50/40 dark:bg-emerald-950/20 ring-2 ring-emerald-600/10'
              : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] hover:border-stone-300 dark:hover:border-stone-700'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                !isRazorpay
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
              }`}
            >
              <Smartphone className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Pay0 UPI
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                Instant UPI QR &amp; intent links
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 border ${
              pay0.configured && pay0.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70'
                : pay0.configured
                ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                : 'bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 border-stone-200/80 dark:border-stone-700/80'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                pay0.configured && pay0.enabled
                  ? 'bg-emerald-500'
                  : pay0.configured
                  ? 'bg-stone-400 dark:bg-stone-500'
                  : 'bg-stone-300 dark:bg-stone-600'
              }`}
            />
            <span>
              {pay0.configured
                ? pay0.enabled
                  ? 'Active'
                  : 'Saved'
                : 'Not set'}
            </span>
          </span>
        </button>
      </div>

      {/* Unified Razorpay Workspace Card */}
      {isRazorpay ? (
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.05)]">
          <div className="h-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500" />

          {/* Clean Brand Header */}
          <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Razorpay
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                      razorpay.enabled
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : razorpay.configured
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        razorpay.enabled
                          ? 'bg-emerald-500'
                          : razorpay.configured
                          ? 'bg-amber-500'
                          : 'bg-stone-300 dark:bg-stone-600'
                      }`}
                    />
                    {razorpay.enabled
                      ? `Active · ${razorpay.mode.toUpperCase()}`
                      : razorpay.configured
                      ? 'Paused'
                      : 'Not connected'}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  Accept UPI, Cards, Netbanking &amp; Wallets with instant verification.
                </p>
              </div>
            </div>

            <a
              href={RAZORPAY_DASHBOARD_KEYS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline self-start sm:self-center whitespace-nowrap"
            >
              <span>Get API Keys</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <form onSubmit={handleSaveRazorpay} className="p-4 sm:p-6 space-y-5" noValidate>
            {pay0.configured && pay0.enabled && rzpEnabled && (
              <div className="flex items-start gap-2.5 rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/25 px-4 py-2.5 text-xs text-blue-900 dark:text-blue-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                <span>
                  <strong>Pay0 UPI</strong> is currently active. Saving with Razorpay enabled will automatically switch Pay0 UPI to paused — both credentials stay saved.
                </span>
              </div>
            )}

            <div className="space-y-5">
            {/* Test ₹1 Payment */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-4 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Test ₹1 Payment
                </span>
                <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                  Opens Razorpay Checkout popup directly on this page to verify your keys end-to-end.
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
                {rzpVerifiedPayId && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{rzpVerifiedPayId}</span>
                  </span>
                )}
                <button
                  type="button"
                  disabled={!razorpay.configured || rzpCreatingTestPay}
                  onClick={handleCreateRazorpayTestPayment}
                  data-testid="razorpay-test-1-payment-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className={`w-3 h-3 ${rzpCreatingTestPay ? 'animate-pulse' : 'fill-current'}`} />
                  <span>{rzpCreatingTestPay ? 'Opening Checkout...' : 'Pay ₹1 Test'}</span>
                </button>
              </div>
            </div>

            {/* Credentials */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="rzp-key-id"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  Key ID <span className="text-red-600">*</span>
                </label>
                <input
                  id="rzp-key-id"
                  type="text"
                  autoComplete="off"
                  value={rzpKeyId}
                  onChange={(e) => {
                    setRzpKeyId(e.target.value);
                    if (rzpError) setRzpError('');
                  }}
                  placeholder={rzpMode === 'live' ? 'rzp_live_xxxxxxxxxxxx' : 'rzp_test_xxxxxxxxxxxx'}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                {rzpKeyModeWarning && (
                  <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    {rzpKeyModeWarning}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rzp-key-secret"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Key Secret <span className="text-red-600">*</span>
                  </label>
                  {razorpay.hasKeySecret && (
                    <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400">
                      Saved ({razorpay.keySecretMasked})
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="rzp-key-secret"
                    type={showRzpSecret ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={rzpKeySecret}
                    onChange={(e) => {
                      setRzpKeySecret(e.target.value);
                      if (rzpError) setRzpError('');
                    }}
                    placeholder={
                      razorpay.hasKeySecret ? 'Leave blank to keep saved' : 'Enter Key Secret'
                    }
                    className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRzpSecret((v) => !v)}
                    aria-label={showRzpSecret ? 'Hide Key Secret' : 'Show Key Secret'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showRzpSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rzp-webhook-secret"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Webhook Secret <span className="text-stone-400">(optional)</span>
                  </label>
                  {razorpay.hasWebhookSecret && (
                    <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400">
                      Saved ({razorpay.webhookSecretMasked})
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="rzp-webhook-secret"
                    type={showRzpWebhook ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={rzpWebhookSecret}
                    onChange={(e) => setRzpWebhookSecret(e.target.value)}
                    placeholder={
                      razorpay.hasWebhookSecret
                        ? 'Leave blank to keep saved'
                        : 'Optional signature verification'
                    }
                    className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRzpWebhook((v) => !v)}
                    aria-label={showRzpWebhook ? 'Hide Webhook Secret' : 'Show Webhook Secret'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showRzpWebhook ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/30 self-end min-h-[44px] h-[42px]">
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap">
                  Auto-capture payments
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rzpAutoCapture}
                  aria-label="Auto-capture payments"
                  onClick={() => setRzpAutoCapture((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    rzpAutoCapture
                      ? 'border-blue-600 bg-blue-600'
                      : 'border-stone-300 dark:border-stone-600 bg-stone-200 dark:bg-stone-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                      rzpAutoCapture ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Compact Webhook URL */}
            <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-stone-800 text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 shrink-0">
                  Webhook
                </span>
                <Link2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span className="text-[11px] font-mono-num text-stone-600 dark:text-stone-300 truncate">
                  {data.razorpayWebhookUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('rzp-wh', data.razorpayWebhookUrl)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
              >
                {copiedKey === 'rzp-wh' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            </div>

            {razorpay.lastTestMessage && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                  razorpay.lastTestStatus === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                }`}
              >
                {razorpay.lastTestStatus === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{razorpay.lastTestMessage}</p>
                  {razorpay.lastTestedAt && (
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Checked {formatTestedTime(razorpay.lastTestedAt)}
                    </p>
                  )}
                </div>
              </div>
            )}

            {rzpError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {rzpError}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-stone-100 dark:border-stone-800/80">
              <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Keys stay encrypted on the server.</span>
              </p>
              <div className="flex flex-wrap items-center gap-2 justify-end">
                {razorpay.configured && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRemoveTarget('razorpay')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                    <button
                      type="button"
                      disabled={rzpTesting}
                      onClick={handleTestRazorpay}
                      data-testid="razorpay-test-btn"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-60 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${rzpTesting ? 'animate-spin' : ''}`} />
                      <span>{rzpTesting ? 'Testing...' : 'Test'}</span>
                    </button>
                  </>
                )}
                <button
                  type="submit"
                  disabled={saveRazorpayMutation.isPending}
                  data-testid="razorpay-save-btn"
                  className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saveRazorpayMutation.isPending
                      ? 'Saving...'
                      : rzpEnabled
                      ? 'Save & Activate'
                      : 'Save Credentials'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : (
        /* Unified Pay0 3rd-Party UPI Workspace Card */
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.05)]">
          <div className="h-1 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500" />

          {/* Clean Brand Header */}
          <div className="p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Pay0 UPI Gateway
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                      pay0.enabled
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : pay0.configured
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        pay0.enabled
                          ? 'bg-emerald-500'
                          : pay0.configured
                          ? 'bg-amber-500'
                          : 'bg-stone-300 dark:bg-stone-600'
                      }`}
                    />
                    {pay0.enabled ? 'Active · 3rd-Party UPI' : pay0.configured ? 'Paused' : 'Not connected'}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
                  Instant UPI QR &amp; intent links via <span className="font-mono-num">pro.pay0.shop</span>.
                </p>
              </div>
            </div>

            <a
              href={DEFAULT_PAY0_BASE_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="pay0-portal-link"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline self-start sm:self-center whitespace-nowrap"
            >
              <span>Open pro.pay0.shop</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <form onSubmit={handleSavePay0} className="p-4 sm:p-6 space-y-5" noValidate>
            {razorpay.configured && razorpay.enabled && pay0Enabled && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>Razorpay</strong> is currently active. Saving with Pay0 UPI enabled will automatically switch Razorpay to paused — both credentials stay saved.
                </span>
              </div>
            )}

            <div className="space-y-5">

            {/* Test ₹1 Payment */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-4 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Test ₹1 Payment
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                  Opens ₹1 Pay0 UPI checkout inside a popup on this page (PhonePe, GPay, Paytm).
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
                {pay0TestPayUrl && isSafeHttpUrl(pay0TestPayUrl) && (
                  <button
                    type="button"
                    onClick={() => setPay0ModalOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Reopen</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={!pay0.configured || pay0CreatingTestPay}
                  onClick={handleCreatePay0TestPayment}
                  data-testid="pay0-test-1-payment-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className={`w-3 h-3 ${pay0CreatingTestPay ? 'animate-pulse' : 'fill-current'}`} />
                  <span>{pay0CreatingTestPay ? 'Opening Checkout...' : 'Pay ₹1 Test'}</span>
                </button>
              </div>
            </div>

            {/* Credentials Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="pay0-base-url"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  API Base URL <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="pay0-base-url"
                    type="url"
                    value={pay0BaseUrl}
                    onChange={(e) => {
                      setPay0BaseUrl(e.target.value);
                      if (pay0Error) setPay0Error('');
                    }}
                    placeholder={DEFAULT_PAY0_BASE_URL}
                    className="w-full min-h-[42px] pl-9 pr-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pay0-user-token"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Merchant User Token <span className="text-red-600">*</span>
                  </label>
                  {pay0.hasUserToken && (
                    <span className="text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400">
                      Saved ({pay0.userTokenMasked})
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="pay0-user-token"
                    type={showPay0Token ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={pay0UserToken}
                    onChange={(e) => {
                      setPay0UserToken(e.target.value);
                      if (pay0Error) setPay0Error('');
                    }}
                    placeholder={
                      pay0.hasUserToken ? 'Leave blank to keep saved' : 'Enter Pay0 user_token'
                    }
                    className="w-full min-h-[42px] pl-3.5 pr-10 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPay0Token((v) => !v)}
                    aria-label={showPay0Token ? 'Hide User Token' : 'Show User Token'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showPay0Token ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pay0-label"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  Checkout Label
                </label>
                <input
                  id="pay0-label"
                  type="text"
                  maxLength={60}
                  value={pay0MerchantLabel}
                  onChange={(e) => setPay0MerchantLabel(e.target.value)}
                  placeholder="Instant UPI Pay"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pay0-redirect-url"
                  className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                >
                  Redirect URL <span className="text-stone-400">(optional)</span>
                </label>
                <input
                  id="pay0-redirect-url"
                  type="url"
                  value={pay0RedirectUrl}
                  onChange={(e) => {
                    setPay0RedirectUrl(e.target.value);
                    if (pay0Error) setPay0Error('');
                  }}
                  placeholder={data.pay0DefaultRedirectUrl}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Compact Callback URL */}
            <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-stone-800 text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 shrink-0">
                  Callback
                </span>
                <Link2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span className="text-[11px] font-mono-num text-stone-600 dark:text-stone-300 truncate">
                  {data.pay0CallbackUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('pay0-cb', data.pay0CallbackUrl)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer"
              >
                {copiedKey === 'pay0-cb' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            </div>

            {pay0.lastTestMessage && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                  pay0.lastTestStatus === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                }`}
              >
                {pay0.lastTestStatus === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">{pay0.lastTestMessage}</p>
                  {pay0.lastTestedAt && (
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Checked {formatTestedTime(pay0.lastTestedAt)}
                    </p>
                  )}
                </div>
              </div>
            )}

            {pay0Error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {pay0Error}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-stone-100 dark:border-stone-800/80">
              <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Only public HTTPS/HTTP hosts are allowed.</span>
              </p>
              <div className="flex flex-wrap items-center gap-2 justify-end">
                {pay0.configured && (
                  <>
                    <button
                      type="button"
                      onClick={() => setRemoveTarget('pay0')}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                    <button
                      type="button"
                      disabled={pay0Testing}
                      onClick={handleTestPay0}
                      data-testid="pay0-test-btn"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-60 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${pay0Testing ? 'animate-spin' : ''}`} />
                      <span>{pay0Testing ? 'Testing...' : 'Test'}</span>
                    </button>
                  </>
                )}
                <button
                  type="submit"
                  disabled={savePay0Mutation.isPending}
                  data-testid="pay0-save-btn"
                  className="inline-flex items-center justify-center gap-2 min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savePay0Mutation.isPending
                      ? 'Saving...'
                      : pay0Enabled
                      ? 'Save & Activate'
                      : 'Save Credentials'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* In-Page Pay0 ₹1 Test Checkout Modal */}
      <ModalDialog
        open={pay0ModalOpen && isSafeHttpUrl(pay0TestPayUrl)}
        onClose={() => setPay0ModalOpen(false)}
        title="Pay0 UPI · ₹1 Test Payment"
        subtitle="Complete the payment below without leaving this page."
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800 bg-white">
            <iframe
              src={isSafeHttpUrl(pay0TestPayUrl) ? pay0TestPayUrl : undefined}
              title="Pay0 ₹1 Test Checkout"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-top-navigation-by-user-activation"
              className="w-full h-[460px] border-0 bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              If the checkout screen stays blank, copy the link or open it directly.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy('pay0-test-url', pay0TestPayUrl)}
                className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                {copiedKey === 'pay0-test-url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'pay0-test-url' ? 'Copied' : 'Copy Link'}</span>
              </button>
              <a
                href={isSafeHttpUrl(pay0TestPayUrl) ? pay0TestPayUrl : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <span>Open Directly</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Removal Dialog */}
      <ModalDialog
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title={removeTarget === 'razorpay' ? 'Remove Razorpay' : 'Remove Pay0 UPI'}
        subtitle="Saved credentials and secrets will be permanently cleared from the server."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300">
            You can reconnect anytime by entering your credentials again.
          </p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setRemoveTarget(null)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removeMutation.isPending}
              onClick={() => removeTarget && removeMutation.mutate(removeTarget)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {removeMutation.isPending ? 'Removing...' : 'Remove'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
