import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Infinity as InfinityIcon,
  Link2,
  ListChecks,
  Search,
  SlidersHorizontal,
  Sparkles,
  Unlink2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  ALL_PLAN_FEATURE_KEYS,
  DEFAULT_PLAN_LIMITS,
  PLAN_EXTRA_LIMIT_DEFINITIONS,
  PLAN_FEATURE_CATEGORIES,
  PLAN_FEATURE_DEFINITIONS,
  buildFeaturesJsonFromSelection,
  formatPlanLimit,
  normalizePlanLimits,
  resolvePlanFeatureSelection,
  type PlanLimits,
  type TenantCustomPlan,
} from '../../lib/plan-features';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import {
  AdminToggleSwitch,
  capitalize,
  formatInr,
  statusTextClass,
  toDateInputValue,
  type AdminPlanRow,
  type AdminTenantRow,
} from './adminTypes';

type CustomPlanTab = 'details' | 'limits' | 'features';

function hasPurchasedPlan(t: AdminTenantRow): boolean {
  return t.status === 'active' && (Boolean(t.planId) || Boolean(t.isCustomPlan)) && t.mrrInr > 0;
}

function formatShopStatusLabel(status: string): string {
  if (status === 'trial' || status === 'expired') return 'No Plan';
  return capitalize(status);
}

export function AdminTenantPlanModal({
  tenant,
  plans,
  onClose,
}: {
  tenant: AdminTenantRow | null;
  plans: AdminPlanRow[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [planSyncEnabled, setPlanSyncEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<CustomPlanTab>('details');

  // Shared billing fields
  const [planStatus, setPlanStatus] = useState<'active' | 'trial' | 'suspended' | 'expired'>('active');
  const [planSelectionId, setPlanSelectionId] = useState('');
  const [planCycle, setPlanCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [planTrialEnds, setPlanTrialEnds] = useState('');
  const [planRenewsAt, setPlanRenewsAt] = useState('');

  // Custom shop-specific plan fields (active when planSyncEnabled === false)
  const [customName, setCustomName] = useState('');
  const [customTagline, setCustomTagline] = useState('');
  const [customMonthly, setCustomMonthly] = useState('0');
  const [customYearly, setCustomYearly] = useState('0');
  const [customMaxBranches, setCustomMaxBranches] = useState('1');
  const [customMaxStaff, setCustomMaxStaff] = useState('10');
  const [customMaxOrders, setCustomMaxOrders] = useState('2000');
  const [customExtraLimits, setCustomExtraLimits] = useState<PlanLimits>({ ...DEFAULT_PLAN_LIMITS });
  const [selectedFeatureKeys, setSelectedFeatureKeys] = useState<string[]>([]);
  const [customFeaturesText, setCustomFeaturesText] = useState('');
  const [featureSearch, setFeatureSearch] = useState('');
  const [sourcePlanId, setSourcePlanId] = useState<number | null>(null);
  const [sourcePlanName, setSourcePlanName] = useState('');

  const [planError, setPlanError] = useState('');

  function applyTemplateFromPlan(plan: AdminPlanRow, overrideName?: string) {
    setCustomName(overrideName || `${plan.name} (Custom)`);
    setCustomTagline(plan.tagline || '');
    setCustomMonthly(String(plan.monthlyPriceInr));
    setCustomYearly(String(plan.yearlyPriceInr));
    setCustomMaxBranches(String(plan.maxBranches));
    setCustomMaxStaff(String(plan.maxStaff));
    setCustomMaxOrders(String(plan.maxOrdersPerMonth));
    setCustomExtraLimits(normalizePlanLimits(plan.limitsJson));
    const resolved = resolvePlanFeatureSelection(plan);
    setSelectedFeatureKeys(resolved.featureKeys);
    setCustomFeaturesText(resolved.customLines.join('\n'));
    setSourcePlanId(plan.id);
    setSourcePlanName(plan.name);
  }

  useEffect(() => {
    if (!tenant) return;
    const isSynced = tenant.planSyncEnabled !== false;
    setPlanSyncEnabled(isSynced);
    setActiveTab('details');
    setPlanStatus(tenant.status);
    setPlanSelectionId(tenant.planId ? String(tenant.planId) : '');
    setPlanCycle(tenant.billingCycle === 'yearly' ? 'yearly' : 'monthly');
    setPlanTrialEnds(toDateInputValue(tenant.trialEndsAt));
    setPlanRenewsAt(toDateInputValue(tenant.subscriptionRenewsAt));
    setFeatureSearch('');
    setPlanError('');

    if (tenant.customPlan && tenant.customPlan.name) {
      const c = tenant.customPlan;
      setCustomName(c.name);
      setCustomTagline(c.tagline || '');
      setCustomMonthly(String(c.monthlyPriceInr ?? 0));
      setCustomYearly(String(c.yearlyPriceInr ?? 0));
      setCustomMaxBranches(String(c.maxBranches ?? 1));
      setCustomMaxStaff(String(c.maxStaff ?? 10));
      setCustomMaxOrders(String(c.maxOrdersPerMonth ?? 2000));
      setCustomExtraLimits(normalizePlanLimits(c.limitsJson));
      const resolved = resolvePlanFeatureSelection(c);
      setSelectedFeatureKeys(resolved.featureKeys);
      setCustomFeaturesText(resolved.customLines.join('\n'));
      setSourcePlanId(c.sourcePlanId ?? tenant.planId ?? null);
      setSourcePlanName(c.sourcePlanName || '');
    } else {
      const basePlan = plans.find((p) => p.id === tenant.planId) || plans[0];
      if (basePlan) {
        applyTemplateFromPlan(basePlan);
      } else {
        setCustomName('Custom Plan');
        setCustomTagline('');
        setCustomMonthly('0');
        setCustomYearly('0');
        setCustomMaxBranches('1');
        setCustomMaxStaff('10');
        setCustomMaxOrders('2000');
        setCustomExtraLimits({ ...DEFAULT_PLAN_LIMITS });
        setSelectedFeatureKeys([]);
        setCustomFeaturesText('');
        setSourcePlanId(null);
        setSourcePlanName('');
      }
    }
  }, [tenant, plans]);

  const selectedKeySet = useMemo(() => new Set(selectedFeatureKeys), [selectedFeatureKeys]);

  const filteredCategories = useMemo(() => {
    const q = featureSearch.trim().toLowerCase();
    return PLAN_FEATURE_CATEGORIES.map((cat) => {
      const items = PLAN_FEATURE_DEFINITIONS.filter((def) => {
        if (def.category !== cat.id) return false;
        if (!q) return true;
        return (
          def.label.toLowerCase().includes(q) ||
          def.description.toLowerCase().includes(q) ||
          (def.keywords && def.keywords.some((kw) => kw.toLowerCase().includes(q)))
        );
      });
      return { ...cat, items };
    }).filter((cat) => cat.items.length > 0);
  }, [featureSearch]);

  const planOptions = [
    { value: '', label: 'None' },
    ...plans.map((p) => ({
      value: String(p.id),
      label: `${p.name} (${formatInr(p.monthlyPriceInr)}/mo)`,
    })),
  ];

  const previewMrr = useMemo(() => {
    if (planStatus !== 'active') return 0;
    if (!planSyncEnabled) {
      const m = Number(customMonthly) || 0;
      const y = Number(customYearly) || 0;
      return planCycle === 'yearly' ? Math.round(y / 12) : m;
    }
    const p = plans.find((x) => String(x.id) === planSelectionId);
    if (!p) return 0;
    return planCycle === 'yearly' ? Math.round(p.yearlyPriceInr / 12) : p.monthlyPriceInr;
  }, [planStatus, planSyncEnabled, customMonthly, customYearly, planCycle, plans, planSelectionId]);

  const mutation = useMutation({
    mutationFn: () => {
      const customLines = customFeaturesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const customPlanPayload: TenantCustomPlan | undefined = !planSyncEnabled
        ? {
            name: customName.trim(),
            tagline: customTagline.trim(),
            monthlyPriceInr: Math.max(0, Number(customMonthly) || 0),
            yearlyPriceInr: Math.max(0, Number(customYearly) || 0),
            maxBranches: Math.max(1, Math.floor(Number(customMaxBranches) || 1)),
            maxStaff: Math.max(1, Math.floor(Number(customMaxStaff) || 1)),
            maxOrdersPerMonth: Math.max(1, Math.floor(Number(customMaxOrders) || 1)),
            featureKeysJson: ALL_PLAN_FEATURE_KEYS.filter((k) => selectedKeySet.has(k)),
            featuresJson: buildFeaturesJsonFromSelection(selectedFeatureKeys, customLines),
            limitsJson: customExtraLimits,
            sourcePlanId,
            sourcePlanName,
          }
        : undefined;

      return apiFetch(`/api/super-admin/tenants/${tenant!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: planStatus,
          planId: planSelectionId ? Number(planSelectionId) : null,
          planSyncEnabled,
          ...(customPlanPayload ? { customPlan: customPlanPayload } : {}),
          billingCycle: planCycle,
          trialEndsAt: planTrialEnds || null,
          subscriptionRenewsAt: planRenewsAt || null,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      onClose();
      addToast({
        type: 'success',
        title: planSyncEnabled ? 'Synced plan updated' : 'Custom shop plan saved',
      });
    },
    onError: (err: Error) => {
      setPlanError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  function handleToggleSync(nextSync: boolean) {
    setPlanSyncEnabled(nextSync);
    setPlanError('');
    if (!nextSync && !customName.trim()) {
      const selectedCatalog =
        plans.find((p) => String(p.id) === planSelectionId) ||
        plans.find((p) => p.id === tenant?.planId) ||
        plans[0];
      if (selectedCatalog) {
        applyTemplateFromPlan(selectedCatalog);
      }
    }
  }

  function toggleFeature(key: string) {
    setSelectedFeatureKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPlanError('');
    if (!planSyncEnabled) {
      if (!customName.trim()) {
        setActiveTab('details');
        setPlanError('Please enter a custom plan name for this shop.');
        return;
      }
      if ((Number(customMonthly) || 0) < 0 || (Number(customYearly) || 0) < 0) {
        setActiveTab('details');
        setPlanError('Prices cannot be negative.');
        return;
      }
    }
    mutation.mutate();
  }

  const inputClass =
    'w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500';

  return (
    <ModalDialog
      open={Boolean(tenant)}
      onClose={onClose}
      title={tenant ? `Plan · ${tenant.name}` : 'Manage Plan'}
      subtitle={
        planSyncEnabled
          ? 'Synced with public Plans catalog'
          : 'Custom shop-specific plan (detached from website pricing)'
      }
      maxWidth={planSyncEnabled ? 'max-w-md' : 'max-w-2xl'}
    >
      {tenant && (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {planError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {planError}
            </div>
          )}

          {/* Current / Live Preview Banner */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {planSyncEnabled
                    ? hasPurchasedPlan(tenant)
                      ? tenant.planName
                      : plans.find((p) => String(p.id) === planSelectionId)?.name || 'No Plan'
                    : customName.trim() || 'Custom Plan'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                    planSyncEnabled
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {planSyncEnabled ? (
                    <>
                      <Link2 className="w-2.5 h-2.5" />
                      Synced
                    </>
                  ) : (
                    <>
                      <Unlink2 className="w-2.5 h-2.5" />
                      Custom
                    </>
                  )}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                {formatInr(previewMrr)}/mo · {capitalize(planCycle)}
              </div>
            </div>
            <span className={`font-semibold shrink-0 ${statusTextClass(planStatus)}`}>
              {formatShopStatusLabel(planStatus)}
            </span>
          </div>

          {/* Sync Toggle Card */}
          <div
            className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border transition-colors ${
              planSyncEnabled
                ? 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
                : 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {planSyncEnabled ? (
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span>Sync with Public Plans</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {planSyncEnabled
                  ? 'Price, limits & features automatically update when you edit the plan in Plans.'
                  : 'Sync is OFF. Website plan updates will NOT change this shop’s custom price, limits, or features.'}
              </p>
            </div>
            <AdminToggleSwitch
              checked={planSyncEnabled}
              onChange={handleToggleSync}
              label="Sync with Public Plans"
            />
          </div>

          {/* Synced Mode: Standard Catalog Assignment */}
          {planSyncEnabled ? (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Plan</label>
                <CustomSelect
                  ariaLabel="Plan"
                  value={planSelectionId}
                  onChange={setPlanSelectionId}
                  options={planOptions}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Billing Cycle
                  </label>
                  <CustomSelect
                    ariaLabel="Billing Cycle"
                    value={planCycle}
                    onChange={(v) => setPlanCycle(v as 'monthly' | 'yearly')}
                    options={[
                      { value: 'monthly', label: 'Monthly' },
                      { value: 'yearly', label: 'Yearly' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Status</label>
                  <CustomSelect
                    ariaLabel="Status"
                    value={planStatus}
                    onChange={(v) =>
                      setPlanStatus(v as 'active' | 'trial' | 'suspended' | 'expired')
                    }
                    options={[
                      { value: 'active', label: 'With Plan (Active)' },
                      { value: 'trial', label: 'No Plan' },
                      { value: 'suspended', label: 'Suspended' },
                      { value: 'expired', label: 'No Plan (Expired)' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Trial Ends
                  </label>
                  <input
                    type="date"
                    value={planTrialEnds}
                    onChange={(e) => setPlanTrialEnds(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Renews On
                  </label>
                  <input
                    type="date"
                    value={planRenewsAt}
                    onChange={(e) => setPlanRenewsAt(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          ) : (
            /* Detached Mode: Shop-Specific Custom Plan Builder */
            <div className="space-y-4">
              {/* Sub-tabs */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
                {(
                  [
                    { id: 'details', label: 'Details & Price', icon: Sparkles },
                    { id: 'limits', label: 'Limits', icon: SlidersHorizontal },
                    {
                      id: 'features',
                      label: `Features (${selectedFeatureKeys.length})`,
                      icon: ListChecks,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold transition-all ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activeTab === 'details' && (
                <div className="space-y-3">
                  {/* Optional template copy */}
                  {plans.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-800">
                      <span className="text-[11px] font-medium text-slate-500 shrink-0">
                        Copy template from:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {plans.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => applyTemplateFromPlan(p)}
                            className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
                          >
                            {p.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Custom Plan Name *
                      </label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="e.g. Royal Custom Deal"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Note / Tagline
                      </label>
                      <input
                        type="text"
                        value={customTagline}
                        onChange={(e) => setCustomTagline(e.target.value)}
                        placeholder="e.g. Special annual rate for 3 outlets"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Monthly Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={customMonthly}
                        onChange={(e) => setCustomMonthly(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Yearly Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={customYearly}
                        onChange={(e) => setCustomYearly(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Billing Cycle
                      </label>
                      <CustomSelect
                        ariaLabel="Billing Cycle"
                        value={planCycle}
                        onChange={(v) => setPlanCycle(v as 'monthly' | 'yearly')}
                        options={[
                          { value: 'monthly', label: 'Monthly' },
                          { value: 'yearly', label: 'Yearly' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Status
                      </label>
                      <CustomSelect
                        ariaLabel="Status"
                        value={planStatus}
                        onChange={(v) =>
                          setPlanStatus(v as 'active' | 'trial' | 'suspended' | 'expired')
                        }
                        options={[
                          { value: 'active', label: 'With Plan (Active)' },
                          { value: 'trial', label: 'No Plan' },
                          { value: 'suspended', label: 'Suspended' },
                          { value: 'expired', label: 'No Plan (Expired)' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Trial Ends
                      </label>
                      <input
                        type="date"
                        value={planTrialEnds}
                        onChange={(e) => setPlanTrialEnds(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Renews On
                      </label>
                      <input
                        type="date"
                        value={planRenewsAt}
                        onChange={(e) => setPlanRenewsAt(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'limits' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Branches
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={customMaxBranches}
                        onChange={(e) => setCustomMaxBranches(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Staff Accounts
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={customMaxStaff}
                        onChange={(e) => setCustomMaxStaff(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Orders / Month
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={customMaxOrders}
                        onChange={(e) => setCustomMaxOrders(e.target.value)}
                        className={`${inputClass} font-mono-num`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {PLAN_EXTRA_LIMIT_DEFINITIONS.map((def) => {
                      const val = customExtraLimits[def.key] ?? 0;
                      const isUnlimited = val === 0;
                      return (
                        <div
                          key={def.key}
                          className="p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              {def.label}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomExtraLimits((prev) => ({
                                  ...prev,
                                  [def.key]: isUnlimited ? def.defaultValue : 0,
                                }))
                              }
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                                isUnlimited
                                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                                  : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <InfinityIcon className="w-2.5 h-2.5" />
                              {isUnlimited ? 'Unlimited' : formatPlanLimit(val, '')}
                            </button>
                          </div>
                          {!isUnlimited && (
                            <input
                              type="number"
                              min={0}
                              value={val}
                              onChange={(e) =>
                                setCustomExtraLimits((prev) => ({
                                  ...prev,
                                  [def.key]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                }))
                              }
                              className={`${inputClass} h-8 font-mono-num`}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'features' && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={featureSearch}
                        onChange={(e) => setFeatureSearch(e.target.value)}
                        placeholder="Search features..."
                        className={`${inputClass} pl-8`}
                      />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedFeatureKeys([...ALL_PLAN_FEATURE_KEYS])}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedFeatureKeys([])}
                        className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[300px] overflow-y-auto pr-1 space-y-3">
                    {filteredCategories.map((cat) => (
                      <div key={cat.id} className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {cat.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {cat.items.map((def) => {
                            const checked = selectedKeySet.has(def.key);
                            return (
                              <button
                                key={def.key}
                                type="button"
                                onClick={() => toggleFeature(def.key)}
                                className={`flex items-start gap-2 p-2 rounded-lg border text-left transition-colors ${
                                  checked
                                    ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-800'
                                    : 'bg-white dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                    checked
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-[11.5px] font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                                    {def.label}
                                  </span>
                                  <span className="block text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                                    {def.description}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Extra Custom Lines (optional, one per line)
                    </label>
                    <textarea
                      rows={2}
                      value={customFeaturesText}
                      onChange={(e) => setCustomFeaturesText(e.target.value)}
                      placeholder="e.g. Dedicated Account Manager"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
            >
              {mutation.isPending
                ? 'Saving...'
                : planSyncEnabled
                ? 'Save Plan'
                : 'Save Custom Plan'}
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
