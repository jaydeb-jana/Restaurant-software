import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { PageHeader, EmptyState } from '../components/ui/Primitives';
import { formatPlanLimit, getEffectivePlanLimits } from '../lib/plan-features';
import type { SubscriptionPlan, Tenant } from '../types/restaurant';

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
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

  const switchPlanMutation = useMutation({
    mutationFn: (planId: number) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ planId }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      addToast({ type: 'success', title: 'Plan updated successfully' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not switch plan', description: err.message });
    },
  });

  return (
    <div data-testid="plan-page" className="space-y-6">
      <PageHeader
        title="Plan & Billing"
        description="View your active restaurant subscription, compare tiers, and switch plans anytime."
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
      {plan && (
        <section
          data-testid="active-plan-banner"
          className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Current Active Plan
                </span>
                {tenant?.name && (
                  <span className="text-xs text-stone-400 dark:text-stone-500 truncate">
                    · {tenant.name}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-3 flex-wrap">
                <h2 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
                  {plan.name}
                </h2>
                <span className="text-sm font-semibold font-mono-num text-amber-700 dark:text-amber-400">
                  ₹{plan.monthlyPriceInr.toLocaleString('en-IN')}/month
                </span>
                <span className="text-xs font-mono-num text-stone-500 dark:text-stone-400">
                  (₹{plan.yearlyPriceInr.toLocaleString('en-IN')}/year)
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-stone-100 dark:border-stone-800 shrink-0">
            <div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Monthly Order Limit
              </div>
              <div className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
                {formatPlanLimit(getEffectivePlanLimits(plan).maxOrdersPerMonth)} orders
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Branches / Staff / Tables
              </div>
              <div className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
                {formatPlanLimit(getEffectivePlanLimits(plan).maxBranches)} / {formatPlanLimit(getEffectivePlanLimits(plan).maxStaff)} / {formatPlanLimit(getEffectivePlanLimits(plan).maxTables)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Menu / CRM / WA / Gallery
              </div>
              <div className="text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
                {formatPlanLimit(getEffectivePlanLimits(plan).maxMenuItems)} / {formatPlanLimit(getEffectivePlanLimits(plan).maxCustomers)} / {formatPlanLimit(getEffectivePlanLimits(plan).maxWhatsAppAccounts)} / {formatPlanLimit(getEffectivePlanLimits(plan).maxGalleryPhotos)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Billing Status
              </div>
              <div className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Active</span>
              </div>
            </div>
          </div>
        </section>
      )}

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
                    : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                      {p.name}
                    </h3>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Active Plan</span>
                      </span>
                    )}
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
                  disabled={isCurrent || switchPlanMutation.isPending}
                  onClick={() => switchPlanMutation.mutate(p.id)}
                  className={`mt-6 w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-stone-100 dark:bg-stone-800 text-stone-500 cursor-default'
                      : 'bg-amber-700 hover:bg-amber-800 text-white'
                  }`}
                >
                  {isCurrent
                    ? 'Current Plan'
                    : switchPlanMutation.isPending
                    ? 'Updating...'
                    : `Switch to ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
