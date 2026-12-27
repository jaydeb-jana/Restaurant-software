import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Infinity as InfinityIcon,
  Link2,
  ListChecks,
  Pencil,
  RotateCcw,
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

type EditorTab = 'details' | 'limits' | 'features';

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
  const [planStatus, setPlanStatus] = useState<'active' | 'trial' | 'suspended' | 'expired'>('active');
  const [planSelectionId, setPlanSelectionId] = useState('');
  const [planCycle, setPlanCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [planTrialEnds, setPlanTrialEnds] = useState('');
  const [planRenewsAt, setPlanRenewsAt] = useState('');

  // Per-existing-plan overrides keyed by String(plan.id) — update only, no add/delete
  const [overridesMap, setOverridesMap] = useState<Record<string, TenantCustomPlan>>({});

  // Currently opened existing plan being edited (when Sync is OFF)
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [editorTab, setEditorTab] = useState<EditorTab>('details');
  const [draftName, setDraftName] = useState('');
  const [draftTagline, setDraftTagline] = useState('');
  const [draftMonthly, setDraftMonthly] = useState('0');
  const [draftYearly, setDraftYearly] = useState('0');
  const [draftMaxBranches, setDraftMaxBranches] = useState('1');
  const [draftMaxStaff, setDraftMaxStaff] = useState('10');
  const [draftMaxOrders, setDraftMaxOrders] = useState('2000');
  const [draftExtraLimits, setDraftExtraLimits] = useState<PlanLimits>({ ...DEFAULT_PLAN_LIMITS });
  const [draftFeatureKeys, setDraftFeatureKeys] = useState<string[]>([]);
  const [draftCustomFeaturesText, setDraftCustomFeaturesText] = useState('');
  const [featureSearch, setFeatureSearch] = useState('');

  const [planError, setPlanError] = useState('');

  useEffect(() => {
    if (!tenant) return;
    setPlanSyncEnabled(tenant.planSyncEnabled !== false);
    setPlanStatus(tenant.status);
    setPlanSelectionId(tenant.planId ? String(tenant.planId) : '');
    setPlanCycle(tenant.billingCycle === 'yearly' ? 'yearly' : 'monthly');
    setPlanTrialEnds(toDateInputValue(tenant.trialEndsAt));
    setPlanRenewsAt(toDateInputValue(tenant.subscriptionRenewsAt));
    setOverridesMap({ ...(tenant.customPlans || {}) });
    setEditingPlanId(null);
    setEditorTab('details');
    setFeatureSearch('');
    setPlanError('');
  }, [tenant]);

  const editingCatalogPlan = useMemo(
    () => (editingPlanId !== null ? plans.find((p) => p.id === editingPlanId) || null : null),
    [editingPlanId, plans]
  );

  function getEffectivePlan(catalogPlan: AdminPlanRow) {
    const ov = !planSyncEnabled ? overridesMap[String(catalogPlan.id)] : undefined;
    if (!ov) {
      return {
        isModified: false,
        name: catalogPlan.name,
        tagline: catalogPlan.tagline,
        monthlyPriceInr: catalogPlan.monthlyPriceInr,
        yearlyPriceInr: catalogPlan.yearlyPriceInr,
        maxBranches: catalogPlan.maxBranches,
        maxStaff: catalogPlan.maxStaff,
        maxOrdersPerMonth: catalogPlan.maxOrdersPerMonth,
        featuresJson: catalogPlan.featuresJson,
        featureKeysJson: catalogPlan.featureKeysJson || [],
        limitsJson: catalogPlan.limitsJson || {},
      };
    }
    return {
      isModified: true,
      name: ov.name,
      tagline: ov.tagline || '',
      monthlyPriceInr: ov.monthlyPriceInr,
      yearlyPriceInr: ov.yearlyPriceInr,
      maxBranches: ov.maxBranches,
      maxStaff: ov.maxStaff,
      maxOrdersPerMonth: ov.maxOrdersPerMonth,
      featuresJson: ov.featuresJson || [],
      featureKeysJson: ov.featureKeysJson || [],
      limitsJson: ov.limitsJson || {},
    };
  }

  function openPlanEditor(catalogPlan: AdminPlanRow) {
    const effective = getEffectivePlan(catalogPlan);
    setEditingPlanId(catalogPlan.id);
    setEditorTab('details');
    setDraftName(effective.name);
    setDraftTagline(effective.tagline);
    setDraftMonthly(String(effective.monthlyPriceInr));
    setDraftYearly(String(effective.yearlyPriceInr));
    setDraftMaxBranches(String(effective.maxBranches));
    setDraftMaxStaff(String(effective.maxStaff));
    setDraftMaxOrders(String(effective.maxOrdersPerMonth));
    setDraftExtraLimits(normalizePlanLimits(effective.limitsJson));
    const resolved = resolvePlanFeatureSelection({
      featureKeysJson: effective.featureKeysJson,
      featuresJson: effective.featuresJson,
    });
    setDraftFeatureKeys(resolved.featureKeys);
    setDraftCustomFeaturesText(resolved.customLines.join('\n'));
    setFeatureSearch('');
    setPlanError('');
  }

  function applyDraftToPlan() {
    if (!editingCatalogPlan) return;
    setPlanError('');
    if (!draftName.trim()) {
      setEditorTab('details');
      setPlanError('Plan name cannot be empty.');
      return;
    }
    const monthly = Math.max(0, Number(draftMonthly) || 0);
    const yearly = Math.max(0, Number(draftYearly) || 0);
    const customLines = draftCustomFeaturesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const keySet = new Set(draftFeatureKeys);

    const nextOverride: TenantCustomPlan = {
      name: draftName.trim(),
      tagline: draftTagline.trim(),
      monthlyPriceInr: monthly,
      yearlyPriceInr: yearly,
      maxBranches: Math.max(1, Math.floor(Number(draftMaxBranches) || 1)),
      maxStaff: Math.max(1, Math.floor(Number(draftMaxStaff) || 1)),
      maxOrdersPerMonth: Math.max(1, Math.floor(Number(draftMaxOrders) || 1)),
      featureKeysJson: ALL_PLAN_FEATURE_KEYS.filter((k) => keySet.has(k)),
      featuresJson: buildFeaturesJsonFromSelection(draftFeatureKeys, customLines),
      limitsJson: draftExtraLimits,
      sourcePlanId: editingCatalogPlan.id,
      sourcePlanName: editingCatalogPlan.name,
    };

    setOverridesMap((prev) => ({
      ...prev,
      [String(editingCatalogPlan.id)]: nextOverride,
    }));
    setEditingPlanId(null);
  }

  function resetPlanOverride(planId: number) {
    setOverridesMap((prev) => {
      const next = { ...prev };
      delete next[String(planId)];
      return next;
    });
  }

  const selectedKeySet = useMemo(() => new Set(draftFeatureKeys), [draftFeatureKeys]);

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

  const selectedCatalogPlan = useMemo(
    () => plans.find((p) => String(p.id) === planSelectionId) || null,
    [plans, planSelectionId]
  );

  const selectedEffective = selectedCatalogPlan ? getEffectivePlan(selectedCatalogPlan) : null;

  const previewMrr = useMemo(() => {
    if (planStatus !== 'active' || !selectedEffective) return 0;
    return planCycle === 'yearly'
      ? Math.round(selectedEffective.yearlyPriceInr / 12)
      : selectedEffective.monthlyPriceInr;
  }, [planStatus, selectedEffective, planCycle]);

  const modifiedCount = useMemo(() => Object.keys(overridesMap).length, [overridesMap]);

  const mutation = useMutation({
    mutationFn: () => {
      const activeOverride =
        !planSyncEnabled && planSelectionId ? overridesMap[planSelectionId] || null : null;

      return apiFetch(`/api/super-admin/tenants/${tenant!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: planStatus,
          planId: planSelectionId ? Number(planSelectionId) : null,
          planSyncEnabled,
          customPlans: overridesMap,
          customPlan: activeOverride,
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
        title: planSyncEnabled ? 'Synced plan updated' : 'Shop plan overrides saved',
      });
    },
    onError: (err: Error) => {
      setPlanError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  function toggleFeature(key: string) {
    setDraftFeatureKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  const inputClass =
    'w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500';

  return (
    <ModalDialog
      open={Boolean(tenant)}
      onClose={onClose}
      title={
        editingCatalogPlan
          ? `Edit ${editingCatalogPlan.name} · ${tenant?.name}`
          : tenant
          ? `Plans · ${tenant.name}`
          : 'Manage Plans'
      }
      subtitle={
        editingCatalogPlan
          ? 'Updates only this shop’s copy of this existing website plan.'
          : planSyncEnabled
          ? 'Synced with public website Plans catalog'
          : 'Sync OFF — update any existing website plan for this shop only (no add/delete)'
      }
      maxWidth={editingCatalogPlan || !planSyncEnabled ? 'max-w-2xl' : 'max-w-lg'}
    >
      {tenant && editingCatalogPlan ? (
        /* ---------- PER-PLAN UPDATE EDITOR (NO ADD, NO DELETE) ---------- */
        <div className="space-y-4">
          {planError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {planError}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingPlanId(null);
                setPlanError('');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to all plans
            </button>
            <span className="text-[11px] text-slate-500 font-mono-num">
              Website default: {formatInr(editingCatalogPlan.monthlyPriceInr)}/mo ·{' '}
              {formatInr(editingCatalogPlan.yearlyPriceInr)}/yr
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
            {(
              [
                { id: 'details', label: 'Details & Price', icon: Sparkles },
                { id: 'limits', label: 'Limits', icon: SlidersHorizontal },
                {
                  id: 'features',
                  label: `Features (${draftFeatureKeys.length})`,
                  icon: ListChecks,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = editorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditorTab(tab.id)}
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

          {editorTab === 'details' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Plan Name *
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Tagline / Note
                  </label>
                  <input
                    type="text"
                    value={draftTagline}
                    onChange={(e) => setDraftTagline(e.target.value)}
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
                    value={draftMonthly}
                    onChange={(e) => setDraftMonthly(e.target.value)}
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
                    value={draftYearly}
                    onChange={(e) => setDraftYearly(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>
            </div>
          )}

          {editorTab === 'limits' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Branches
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draftMaxBranches}
                    onChange={(e) => setDraftMaxBranches(e.target.value)}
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
                    value={draftMaxStaff}
                    onChange={(e) => setDraftMaxStaff(e.target.value)}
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
                    value={draftMaxOrders}
                    onChange={(e) => setDraftMaxOrders(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                {PLAN_EXTRA_LIMIT_DEFINITIONS.map((def) => {
                  const val = draftExtraLimits[def.key] ?? 0;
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
                            setDraftExtraLimits((prev) => ({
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
                            setDraftExtraLimits((prev) => ({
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

          {editorTab === 'features' && (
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
                    onClick={() => setDraftFeatureKeys([...ALL_PLAN_FEATURE_KEYS])}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftFeatureKeys([])}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-[290px] overflow-y-auto pr-1 space-y-3">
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
                  Extra Feature Lines (optional, one per line)
                </label>
                <textarea
                  rows={2}
                  value={draftCustomFeaturesText}
                  onChange={(e) => setDraftCustomFeaturesText(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setEditingPlanId(null);
                setPlanError('');
              }}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={applyDraftToPlan}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              Update This Plan
            </button>
          </div>
        </div>
      ) : tenant ? (
        /* ---------- MAIN VIEW: ALL EXISTING WEBSITE PLANS (NO ADD, NO DELETE) ---------- */
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPlanError('');
            mutation.mutate();
          }}
          noValidate
          className="space-y-4"
        >
          {planError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {planError}
            </div>
          )}

          {/* Active Plan Summary */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 text-xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {selectedEffective ? selectedEffective.name : 'No Plan Assigned'}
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
                      Sync Off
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
                  <Unlink2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span>Sync with Public Plans</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {planSyncEnabled
                  ? 'All plans stay synced with the website. Turn off to update any existing plan just for this shop.'
                  : `Website plans stay listed below. Edit any plan for this shop only — adding or deleting plans is disabled.${
                      modifiedCount > 0 ? ` (${modifiedCount} modified)` : ''
                    }`}
              </p>
            </div>
            <AdminToggleSwitch
              checked={planSyncEnabled}
              onChange={(next) => {
                setPlanSyncEnabled(next);
                setPlanError('');
              }}
              label="Sync with Public Plans"
            />
          </div>

          {/* Website Plans List (STRICTLY UPDATE ONLY — NO ADD, NO DELETE) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Website Plans ({plans.length})
              </span>
              {!planSyncEnabled && (
                <span className="text-[10.5px] text-slate-400">
                  Update only · Add/Delete disabled
                </span>
              )}
            </div>

            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
              {plans.map((catalogPlan) => {
                const eff = getEffectivePlan(catalogPlan);
                const isSelected = String(catalogPlan.id) === planSelectionId;
                const priceChanged =
                  eff.isModified &&
                  (eff.monthlyPriceInr !== catalogPlan.monthlyPriceInr ||
                    eff.yearlyPriceInr !== catalogPlan.yearlyPriceInr);

                return (
                  <div
                    key={catalogPlan.id}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                      isSelected
                        ? 'bg-slate-900/[0.03] dark:bg-slate-800/70 border-slate-900/40 dark:border-slate-500'
                        : 'bg-white dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPlanSelectionId(String(catalogPlan.id))}
                      className="flex items-start gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'border-slate-900 bg-slate-900 dark:border-slate-100 dark:bg-slate-100'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-slate-900" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {eff.name}
                          </span>
                          {isSelected && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[9.5px] font-bold uppercase tracking-wide">
                              Assigned
                            </span>
                          )}
                          {eff.isModified && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[9.5px] font-bold uppercase tracking-wide">
                              Modified
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {formatInr(eff.monthlyPriceInr)}/mo
                          </span>
                          {priceChanged && (
                            <span className="line-through text-slate-400 ml-1.5">
                              {formatInr(catalogPlan.monthlyPriceInr)}
                            </span>
                          )}
                          <span className="mx-1.5">·</span>
                          {formatInr(eff.yearlyPriceInr)}/yr
                          <span className="mx-1.5">·</span>
                          {eff.maxBranches} br · {eff.maxStaff} staff ·{' '}
                          {eff.maxOrdersPerMonth.toLocaleString('en-IN')} ord
                        </div>
                      </div>
                    </button>

                    {!planSyncEnabled && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {eff.isModified && (
                          <button
                            type="button"
                            title="Reset to website default"
                            onClick={() => resetPlanOverride(catalogPlan.id)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openPlanEditor(catalogPlan)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Billing Cycle, Status & Dates */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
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
                  { value: 'active', label: 'Active' },
                  { value: 'trial', label: 'No Plan' },
                  { value: 'suspended', label: 'Suspended' },
                  { value: 'expired', label: 'Expired' },
                ]}
              />
            </div>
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
              {mutation.isPending ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
