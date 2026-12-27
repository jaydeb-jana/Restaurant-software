import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ImagePlus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { PageHeader, EmptyState, ModalDialog } from '../components/ui/Primitives';
import { formatPlanLimit, getEffectivePlanLimits } from '../lib/plan-features';
import type { SubscriptionPlan, Tenant } from '../types/restaurant';

interface PlanRequestItem {
  id: number;
  planId: number;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  durationDays: number;
  upiId: string;
  screenshotUrl: string;
  utrNumber: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

interface PlanRequestsResponse {
  upiId: string;
  payeeName: string;
  requests: PlanRequestItem[];
}

interface UpiQrResponse {
  planId: number;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  durationDays: number;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrCodeDataUrl: string;
}

function resizeScreenshotToDataUrl(file: File, maxSize = 1000): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process screenshot.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PlanView({
  tenant,
  plan,
  plans,
}: {
  tenant?: Tenant;
  plan?: SubscriptionPlan;
  plans: SubscriptionPlan[];
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [previewScreenshot, setPreviewScreenshot] = useState<string | null>(null);

  const { data: requestsData } = useQuery<PlanRequestsResponse>({
    queryKey: ['plan-requests', tenant?.id],
    queryFn: () => apiFetch('/api/plan/requests'),
  });

  const { data: qrData, isLoading: qrLoading, error: qrError } = useQuery<UpiQrResponse>({
    queryKey: ['plan-upi-qr', selectedPlan?.id, billingCycle],
    queryFn: () =>
      apiFetch(
        `/api/plan/upi-qr?planId=${selectedPlan!.id}&billingCycle=${billingCycle}`
      ),
    enabled: Boolean(selectedPlan),
  });

  const requests = requestsData?.requests ?? [];

  const pendingByPlanCycle = useMemo(() => {
    const map = new Set<string>();
    for (const r of requests) {
      if (r.status === 'pending') {
        map.add(`${r.planId}:${r.billingCycle}`);
      }
    }
    return map;
  }, [requests]);

  const submitRequestMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; request: PlanRequestItem }>('/api/plan/requests', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan!.id,
          billingCycle,
          screenshotUrl,
          utrNumber: utrNumber.trim(),
          note: requestNote.trim(),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plan-requests'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setSelectedPlan(null);
      setScreenshotUrl('');
      setUtrNumber('');
      setRequestNote('');
      setFormError('');
      addToast({
        type: 'success',
        title: 'Payment request submitted',
        description: 'Your plan request is now Pending verification.',
      });
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  function openPaymentModal(targetPlan: SubscriptionPlan) {
    setSelectedPlan(targetPlan);
    setScreenshotUrl('');
    setUtrNumber('');
    setRequestNote('');
    setFormError('');
    setCopiedUpi(false);
  }

  async function handleScreenshotPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Please upload a PNG, JPG, or WEBP screenshot.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setFormError('Screenshot must be smaller than 6 MB.');
      return;
    }
    try {
      setFormError('');
      const dataUrl = await resizeScreenshotToDataUrl(file, 1000);
      setScreenshotUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to load screenshot.');
    }
  }

  async function copyUpiId(upiId: string) {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      addToast({ type: 'success', title: 'UPI ID copied' });
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Could not copy UPI ID' });
    }
  }

  const selectedAmount = selectedPlan
    ? billingCycle === 'monthly'
      ? selectedPlan.monthlyPriceInr
      : selectedPlan.yearlyPriceInr
    : 0;

  return (
    <div data-testid="plan-page" className="space-y-6">
      <PageHeader
        title="Plan & Billing"
        description="View your active restaurant subscription, pay via UPI QR, and submit upgrade requests."
        actions={
          <div
            role="group"
            aria-label="Billing cycle"
            className="inline-flex p-1 rounded-xl bg-stone-200/75 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800"
          >
            <button
              type="button"
              data-testid="plan-billing-monthly"
              onClick={() => setBillingCycle('monthly')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                billingCycle === 'monthly'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              data-testid="plan-billing-yearly"
              onClick={() => setBillingCycle('yearly')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                billingCycle === 'yearly'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              Yearly
            </button>
          </div>
        }
      />

      {/* Current Active Plan Overview Card */}
      {plan && (() => {
        const effLimits = getEffectivePlanLimits(plan);
        const limitTiles = [
          { label: 'Orders / mo', value: formatPlanLimit(effLimits.maxOrdersPerMonth) },
          { label: 'Branches', value: formatPlanLimit(effLimits.maxBranches) },
          { label: 'Staff', value: formatPlanLimit(effLimits.maxStaff) },
          { label: 'Tables', value: formatPlanLimit(effLimits.maxTables) },
          { label: 'Menu Items', value: formatPlanLimit(effLimits.maxMenuItems) },
          { label: 'CRM Customers', value: formatPlanLimit(effLimits.maxCustomers) },
          { label: 'WhatsApp', value: formatPlanLimit(effLimits.maxWhatsAppAccounts) },
          { label: 'Gallery Photos', value: formatPlanLimit(effLimits.maxGalleryPhotos) },
        ];
        const renewalDate = tenant?.subscriptionRenewsAt
          ? new Date(tenant.subscriptionRenewsAt).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : null;
        return (
          <section
            data-testid="active-plan-banner"
            className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_1px_3px_rgba(28,25,23,0.04)]"
          >
            {/* Header Row */}
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-stone-400">
                      Current Active Plan
                    </span>
                    {tenant?.name && (
                      <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500 truncate">
                        · {tenant.name}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 leading-tight">
                      {plan.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>Active</span>
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    {tenant?.billingCycle === 'yearly' ? 'Yearly billing' : 'Monthly billing'}
                    {renewalDate ? ` · Renews ${renewalDate}` : plan.tagline ? ` · ${plan.tagline}` : ''}
                  </p>
                </div>
              </div>

              <div className="sm:text-right shrink-0 pl-[60px] sm:pl-0">
                <div className="flex sm:justify-end items-baseline gap-1">
                  <span className="text-2xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                    ₹{plan.monthlyPriceInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">/mo</span>
                </div>
                <div className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500 mt-0.5">
                  ₹{plan.yearlyPriceInr.toLocaleString('en-IN')}/yr billed annually
                </div>
              </div>
            </div>

            {/* Clean 4x2 Hairline Metric Grid */}
            <div className="border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-4 gap-px bg-stone-200/70 dark:bg-stone-800">
              {limitTiles.map((tile) => (
                <div
                  key={tile.label}
                  className="bg-stone-50/80 dark:bg-[#141A21] px-4 sm:px-5 py-3.5 min-w-0"
                >
                  <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate">
                    {tile.label}
                  </div>
                  <div className="text-[15px] font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                    {tile.value}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Available Subscription Tiers */}
      {plans.length === 0 ? (
        <EmptyState
          title="No plans available"
          description="Subscription tiers will appear here once loaded for your workspace."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {plans.map((p) => {
            const isCurrent = tenant?.planId === p.id;
            const isPending = pendingByPlanCycle.has(`${p.id}:${billingCycle}`);
            const filteredFeatures = (p.featuresJson || []).filter(
              (feat) => !/branch/i.test(feat)
            );
            const displayPrice =
              billingCycle === 'monthly' ? p.monthlyPriceInr : p.yearlyPriceInr;
            const cycleSuffix = billingCycle === 'monthly' ? '/ month' : '/ year';
            const annualSavings = p.monthlyPriceInr * 12 - p.yearlyPriceInr;

            return (
              <div
                key={p.id}
                data-testid={`plan-card-${p.id}`}
                className={`bg-white dark:bg-[#181F26] rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
                  isCurrent
                    ? 'border-amber-700 dark:border-amber-500 ring-1 ring-amber-700/20'
                    : isPending
                    ? 'border-amber-400 dark:border-amber-600/80 ring-1 ring-amber-400/25'
                    : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                      {p.name}
                    </h3>
                    {isCurrent ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Active Plan</span>
                      </span>
                    ) : isPending ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                        <Clock className="w-3 h-3" />
                        <span>Pending</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">{p.tagline}</p>

                  <div className="mt-5 pb-5 border-b border-stone-200 dark:border-stone-800">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-bold font-mono-num text-stone-900 dark:text-stone-100">
                        ₹{displayPrice.toLocaleString('en-IN')}
                      </span>
                      <span className="text-xs text-stone-500">{cycleSuffix}</span>
                    </div>
                    <div className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 font-mono-num">
                      {billingCycle === 'monthly'
                        ? `or ₹${p.yearlyPriceInr.toLocaleString('en-IN')} / year`
                        : annualSavings > 0
                        ? `Save ₹${annualSavings.toLocaleString('en-IN')} vs monthly billing`
                        : `₹${p.monthlyPriceInr.toLocaleString('en-IN')} billed monthly`}
                    </div>
                  </div>

                  <div className="mt-5 space-y-2 text-xs text-stone-600 dark:text-stone-400">
                    <div className="font-semibold text-stone-800 dark:text-stone-200">
                      Up to {p.maxOrdersPerMonth.toLocaleString('en-IN')} orders / month
                    </div>
                    <ul className="space-y-2.5 pt-2">
                      {filteredFeatures.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isCurrent || isPending}
                  onClick={() => openPaymentModal(p)}
                  className={`mt-6 w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                    isCurrent
                      ? 'bg-stone-100 dark:bg-stone-800 text-stone-500 cursor-default'
                      : isPending
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 cursor-default'
                      : 'bg-amber-700 hover:bg-amber-800 text-white'
                  }`}
                >
                  {isCurrent ? (
                    'Current Plan'
                  ) : isPending ? (
                    <>
                      <Clock className="w-3.5 h-3.5" />
                      <span>Request Pending</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Switch to {p.name}</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Plan Payment Requests History */}
      {requests.length > 0 && (
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Plan Requests ({requests.length})
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Track verification status of your UPI payment submissions.
              </p>
            </div>
          </div>
          <div className="divide-y divide-stone-100 dark:divide-stone-800">
            {requests.map((req) => (
              <div
                key={req.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {req.screenshotUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewScreenshot(req.screenshotUrl)}
                      className="w-11 h-11 rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 shrink-0 hover:opacity-85 transition-opacity"
                      title="View uploaded screenshot"
                    >
                      <img
                        src={req.screenshotUrl}
                        alt="Payment screenshot"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {req.planName}
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-amber-700 dark:text-amber-400">
                        ₹{req.amountInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[11px] text-stone-500 capitalize">
                        · {req.billingCycle} ({req.durationDays}d)
                      </span>
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                      {formatDateTime(req.createdAt)}
                      {req.utrNumber ? ` · UTR: ${req.utrNumber}` : ''}
                      {req.adminNote ? ` · Note: ${req.adminNote}` : ''}
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  {req.status === 'pending' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pending</span>
                    </span>
                  ) : req.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approved</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Rejected</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* UPI QR Payment & Screenshot Upload Modal */}
      <ModalDialog
        open={Boolean(selectedPlan)}
        onClose={() => setSelectedPlan(null)}
        title={selectedPlan ? `Pay for ${selectedPlan.name}` : 'Complete Payment'}
        subtitle="Scan the UPI QR code, upload your payment screenshot, and submit for quick verification."
        maxWidth="max-w-2xl"
      >
        {selectedPlan && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFormError('');
              if (!screenshotUrl) {
                setFormError('Please upload your payment screenshot before submitting.');
                return;
              }
              submitRequestMutation.mutate();
            }}
            className="space-y-4"
          >
            {formError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              {/* Left Column: Summary + UPI QR */}
              <div className="md:col-span-5 flex flex-col items-center justify-between gap-3 p-4 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-900/50">
                <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-stone-200/75 dark:border-stone-800">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                      {selectedPlan.name}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 capitalize">
                      {billingCycle} · {billingCycle === 'yearly' ? '365 days' : '30 days'}
                    </div>
                  </div>
                  <div className="text-lg font-bold font-mono-num text-amber-800 dark:text-amber-300 shrink-0">
                    ₹{selectedAmount.toLocaleString('en-IN')}
                  </div>
                </div>

                {qrLoading ? (
                  <div className="w-44 h-44 rounded-xl bg-stone-200/70 dark:bg-stone-800 animate-pulse flex items-center justify-center text-xs text-stone-400">
                    Generating QR...
                  </div>
                ) : qrError || !qrData?.qrCodeDataUrl ? (
                  <div className="w-44 h-44 rounded-xl bg-red-50 dark:bg-red-950/30 flex items-center justify-center text-xs text-red-600 text-center p-3">
                    Could not generate UPI QR code.
                  </div>
                ) : (
                  <>
                    <div className="p-2 rounded-xl bg-white border border-stone-200/90 shadow-xs">
                      <img
                        src={qrData.qrCodeDataUrl}
                        alt={`UPI QR for ${qrData.planName}`}
                        className="w-40 h-40 object-contain block"
                      />
                    </div>
                    <div className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-stone-800/90 border border-stone-200/80 dark:border-stone-700 text-xs">
                      <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200 truncate">
                        {qrData.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyUpiId(qrData.upiId)}
                        className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold hover:underline shrink-0"
                      >
                        {copiedUpi ? (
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
                    <p className="text-[10.5px] text-stone-500 dark:text-stone-400 text-center leading-snug">
                      GPay · PhonePe · Paytm · Any UPI App
                    </p>
                  </>
                )}
              </div>

              {/* Right Column: Payment Proof Form */}
              <div className="md:col-span-7 flex flex-col justify-between gap-3.5">
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      Upload Payment Screenshot <span className="text-red-500">*</span>
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleScreenshotPick}
                      className="hidden"
                    />
                    {screenshotUrl ? (
                      <div className="relative flex items-center gap-3 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20">
                        <img
                          src={screenshotUrl}
                          alt="Uploaded payment proof"
                          className="w-16 h-16 rounded-lg object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                            Screenshot ready
                          </div>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-[11px] font-medium text-stone-600 dark:text-stone-300 hover:underline mt-0.5"
                          >
                            Change image
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setScreenshotUrl('')}
                          title="Remove screenshot"
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-stone-300 dark:border-stone-700 hover:border-amber-600 dark:hover:border-amber-500 bg-stone-50/60 dark:bg-stone-900/40 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
                      >
                        <ImagePlus className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                        <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                          Click to upload screenshot
                        </span>
                        <span className="text-[11px] text-stone-500">
                          PNG, JPG, or WEBP (max 6 MB)
                        </span>
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      UTR / Transaction ID <span className="text-stone-400 font-normal">(optional)</span>
                    </label>
                    <input
                      type="text"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      placeholder="e.g. 436123456789"
                      className="w-full h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Note <span className="text-stone-400 font-normal">(optional)</span>
                    </label>
                    <input
                      type="text"
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                      placeholder="Any message for admin"
                      className="w-full h-9 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(null)}
                    className="h-9 px-4 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitRequestMutation.isPending}
                    className="h-9 px-5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {submitRequestMutation.isPending ? 'Submitting...' : 'Submit Request'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Screenshot Preview Modal */}
      <ModalDialog
        open={Boolean(previewScreenshot)}
        onClose={() => setPreviewScreenshot(null)}
        title="Payment Screenshot"
        maxWidth="max-w-md"
      >
        {previewScreenshot && (
          <img
            src={previewScreenshot}
            alt="Submitted payment screenshot"
            className="w-full rounded-xl border border-stone-200 dark:border-stone-700 object-contain max-h-[70vh]"
          />
        )}
      </ModalDialog>
    </div>
  );
}
