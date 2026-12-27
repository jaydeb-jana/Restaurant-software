import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Clock,
  Infinity as InfinityIcon,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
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
  type QueuedTenantPlan,
} from './adminTypes';

type EditorTab = 'details' | 'limits' | 'features';

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return Math.max(0, Math.ceil((dt.getTime() - Date.now()) / 86_400_000));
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
  const [planStatus, setPlanStatus] = useState<'active' | 'trial' | 'suspended' | 'expired'>('active');
  const [planSelectionId, setPlanSelectionId] = useState('');
  const [planCycle, setPlanCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [planTrialEnds, setPlanTrialEnds] = useState('');
  const [planRenewsAt, setPlanRenewsAt] = useState('');
  const [planRenewsAtIso, setPlanRenewsAtIso] = useState<string | null>(null);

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

  // New Plan / Queue workflow state
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [newPlanId, setNewPlanId] = useState('');
  const [newPlanCycle, setNewPlanCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [newPlanDays, setNewPlanDays] = useState('30');
  const [newPlanNote, setNewPlanNote] = useState('');
  const [queuedPlans, setQueuedPlans] = useState<QueuedTenantPlan[]>([]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    setPlanSyncEnabled(tenant.planSyncEnabled !== false);
    setPlanStatus(tenant.status);
    setPlanSelectionId(tenant.planId ? String(tenant.planId) : '');
    setPlanCycle(tenant.billingCycle === 'yearly' ? 'yearly' : 'monthly');
    setPlanTrialEnds(toDateInputValue(tenant.trialEndsAt));
    setPlanRenewsAt(toDateInputValue(tenant.subscriptionRenewsAt));
    setPlanRenewsAtIso(tenant.subscriptionRenewsAt || null);
    setOverridesMap({ ...(tenant.customPlans || {}) });
    setQueuedPlans(Array.isArray(tenant.queuedPlans) ? tenant.queuedPlans : []);
    setNewPlanOpen(false);
    setNewPlanId(tenant.planId ? String(tenant.planId) : plans[0] ? String(plans[0].id) : '');
    setNewPlanCycle('monthly');
    setNewPlanDays('30');
    setNewPlanNote('');
    setAdvancedOpen(false);
    setConfirmDeleteActive(false);
    setEditingPlanId(null);
    setEditorTab('details');
    setFeatureSearch('');
    setPlanError('');
  }, [tenant, plans]);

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

  const hasActiveUnexpiredPlan = useMemo(() => {
    if (!tenant) return false;
    if (planStatus !== 'active' || !planSelectionId) return false;
    if (!planRenewsAtIso) return true;
    return new Date(planRenewsAtIso).getTime() > Date.now();
  }, [tenant, planStatus, planSelectionId, planRenewsAtIso]);

  const activeDaysLeft = useMemo(
    () => (hasActiveUnexpiredPlan ? daysUntil(planRenewsAtIso) : null),
    [hasActiveUnexpiredPlan, planRenewsAtIso]
  );

  const newPlanPreview = useMemo(() => {
    const days = Math.max(1, Math.min(3650, Math.floor(Number(newPlanDays) || 0)));
    const catalogPlan = plans.find((p) => String(p.id) === newPlanId) || null;
    const eff = catalogPlan ? getEffectivePlan(catalogPlan) : null;
    const priceInr = eff
      ? newPlanCycle === 'yearly'
        ? eff.yearlyPriceInr
        : eff.monthlyPriceInr
      : 0;
    const nowMs = Date.now();
    let startsAtMs = nowMs;
    if (hasActiveUnexpiredPlan) {
      startsAtMs = planRenewsAtIso
        ? Math.max(nowMs, new Date(planRenewsAtIso).getTime())
        : nowMs;
      if (queuedPlans.length > 0) {
        const lastEndMs = new Date(queuedPlans[queuedPlans.length - 1].endsAt).getTime();
        if (Number.isFinite(lastEndMs) && lastEndMs > startsAtMs) {
          startsAtMs = lastEndMs;
        }
      }
    }
    const endsAtMs = startsAtMs + days * 86_400_000;
    return {
      days,
      planName: eff?.name || 'Plan',
      priceInr,
      willQueue: hasActiveUnexpiredPlan,
      startsAt: new Date(startsAtMs).toISOString(),
      endsAt: new Date(endsAtMs).toISOString(),
    };
  }, [newPlanId, newPlanCycle, newPlanDays, plans, hasActiveUnexpiredPlan, planRenewsAtIso, queuedPlans, planSyncEnabled, overridesMap]);

  const assignNewPlanMutation = useMutation({
    mutationFn: () => {
      const days = Math.max(1, Math.min(3650, Math.floor(Number(newPlanDays) || 0)));
      return apiFetch<{
        mode: 'activated' | 'queued';
        tenant?: {
          status: 'active' | 'trial' | 'suspended' | 'expired';
          planId: number | null;
          billingCycle: 'monthly' | 'yearly';
          subscriptionRenewsAt: string | null;
        };
        queuedPlans?: QueuedTenantPlan[];
      }>(`/api/super-admin/tenants/${tenant!.id}/plans/assign`, {
        method: 'POST',
        body: JSON.stringify({
          planId: Number(newPlanId),
          billingCycle: newPlanCycle,
          durationDays: days,
          note: newPlanNote.trim(),
        }),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      if (Array.isArray(res.queuedPlans)) {
        setQueuedPlans(res.queuedPlans);
      }
      if (res.tenant) {
        setPlanStatus(res.tenant.status);
        setPlanSelectionId(res.tenant.planId ? String(res.tenant.planId) : '');
        setPlanCycle(res.tenant.billingCycle === 'yearly' ? 'yearly' : 'monthly');
        setPlanRenewsAt(toDateInputValue(res.tenant.subscriptionRenewsAt));
        setPlanRenewsAtIso(res.tenant.subscriptionRenewsAt || null);
      }
      setNewPlanOpen(false);
      setNewPlanNote('');
      setPlanError('');
      if (res.mode === 'queued') {
        addToast({
          type: 'success',
          title: 'Plan added to Queue',
          description: 'It will start automatically after the current active plan ends.',
        });
      } else {
        addToast({
          type: 'success',
          title: 'New plan activated',
          description: 'The shop plan is now live.',
        });
        onClose();
      }
    },
    onError: (err: Error) => {
      setPlanError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

  const removeQueuedPlanMutation = useMutation({
    mutationFn: (queueId: string) =>
      apiFetch<{ ok: boolean; queuedPlans: QueuedTenantPlan[] }>(
        `/api/super-admin/tenants/${tenant!.id}/plans/queue/${encodeURIComponent(queueId)}`,
        { method: 'DELETE' }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      setQueuedPlans(res.queuedPlans || []);
      addToast({
        type: 'info',
        title: 'Queued plan removed',
        description: 'Remaining queue dates have been updated.',
      });
    },
    onError: (err: Error) => {
      setPlanError(err.message);
      addToast({ type: 'error', title: err.message });
    },
  });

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

  const deleteActivePlanMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        ok: boolean;
        promotedPlan: QueuedTenantPlan | null;
        tenant: {
          status: 'active' | 'trial' | 'suspended' | 'expired';
          planId: number | null;
          billingCycle: 'monthly' | 'yearly';
          subscriptionRenewsAt: string | null;
        };
        queuedPlans: QueuedTenantPlan[];
      }>(`/api/super-admin/tenants/${tenant!.id}/plans/active`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      setConfirmDeleteActive(false);
      setPlanError('');
      setQueuedPlans(res.queuedPlans || []);
      if (res.tenant) {
        setPlanStatus(res.tenant.status);
        setPlanSelectionId(res.tenant.planId ? String(res.tenant.planId) : '');
        setPlanCycle(res.tenant.billingCycle === 'yearly' ? 'yearly' : 'monthly');
        setPlanRenewsAt(toDateInputValue(res.tenant.subscriptionRenewsAt));
        setPlanRenewsAtIso(res.tenant.subscriptionRenewsAt || null);
      }
      if (res.promotedPlan) {
        addToast({
          type: 'success',
          title: 'Next queued plan is now active',
          description: `${res.promotedPlan.planName} (${capitalize(res.promotedPlan.billingCycle)} · ${res.promotedPlan.durationDays}d) started immediately.`,
        });
      } else {
        addToast({
          type: 'info',
          title: 'Active plan removed',
          description: 'No queued plan was waiting — shop now has No Plan.',
        });
      }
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

          {/* Active Plan Summary + New Plan Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {selectedEffective ? selectedEffective.name : 'No Plan Assigned'}
                </span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    planStatus === 'active'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {formatShopStatusLabel(planStatus)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-mono-num">
                <span>
                  {formatInr(previewMrr)}/mo · {capitalize(planCycle)}
                </span>
                {hasActiveUnexpiredPlan && planRenewsAtIso && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                      <CalendarDays className="w-3 h-3 text-slate-400" />
                      Ends {formatShortDate(planRenewsAtIso)}
                      {activeDaysLeft !== null ? ` (${activeDaysLeft}d left)` : ''}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hasActiveUnexpiredPlan && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteActive((prev) => !prev)}
                  title="Delete current active plan"
                  aria-label="Delete current active plan"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 dark:hover:bg-red-950/30 dark:hover:border-red-900 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPlanError('');
                  setConfirmDeleteActive(false);
                  if (!newPlanId && plans[0]) setNewPlanId(String(plans[0].id));
                  setNewPlanOpen((prev) => !prev);
                }}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{newPlanOpen ? 'Close' : 'New Plan'}</span>
              </button>
            </div>
          </div>

          {/* Inline confirmation for deleting current active plan */}
          {confirmDeleteActive && hasActiveUnexpiredPlan && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-xs">
              <div className="text-red-800 dark:text-red-200">
                {queuedPlans.length > 0 ? (
                  <>
                    Delete active plan?{' '}
                    <span className="font-semibold">{queuedPlans[0].planName}</span> (
                    {capitalize(queuedPlans[0].billingCycle)} · {queuedPlans[0].durationDays}d) will
                    activate immediately.
                  </>
                ) : (
                  <>
                    Delete active plan? This shop will have{' '}
                    <span className="font-semibold">No Plan</span> active.
                  </>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteActive(false)}
                  className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteActivePlanMutation.isPending}
                  onClick={() => deleteActivePlanMutation.mutate()}
                  className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold disabled:opacity-60"
                >
                  {deleteActivePlanMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          {/* New Plan Form (Select Plan, Monthly/Yearly, Days -> Activates or Queues) */}
          {newPlanOpen && (
            <div className="p-4 rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/15 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {hasActiveUnexpiredPlan ? 'Add New Plan to Queue' : 'Assign New Plan'}
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {hasActiveUnexpiredPlan
                      ? 'An active plan is running, so this plan will be stored in the queue.'
                      : 'No active plan is running — this plan will activate immediately.'}
                  </p>
                </div>
                {hasActiveUnexpiredPlan && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-[10px] font-bold uppercase tracking-wide shrink-0">
                    <Clock className="w-3 h-3" />
                    Queue
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Select Plan
                  </label>
                  <CustomSelect
                    ariaLabel="Select Plan"
                    value={newPlanId}
                    onChange={(v) => setNewPlanId(v)}
                    options={plans.map((p) => {
                      const eff = getEffectivePlan(p);
                      return {
                        value: String(p.id),
                        label: eff.name,
                        description: `${formatInr(eff.monthlyPriceInr)}/mo · ${formatInr(eff.yearlyPriceInr)}/yr`,
                      };
                    })}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Billing Cycle
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 h-9">
                    {(['monthly', 'yearly'] as const).map((cycle) => {
                      const active = newPlanCycle === cycle;
                      return (
                        <button
                          key={cycle}
                          type="button"
                          onClick={() => {
                            setNewPlanCycle(cycle);
                            setNewPlanDays(cycle === 'yearly' ? '365' : '30');
                          }}
                          className={`rounded-md text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Duration (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={newPlanDays}
                    onChange={(e) => setNewPlanDays(e.target.value)}
                    placeholder="e.g. 30"
                    className={inputClass}
                  />
                </div>
              </div>

              <input
                type="text"
                value={newPlanNote}
                onChange={(e) => setNewPlanNote(e.target.value)}
                placeholder="Optional note (e.g. Paid via UPI, special offer...)"
                className={inputClass}
              />

              {/* Live Preview */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-[11px]">
                <div className="text-slate-600 dark:text-slate-300 space-x-1.5">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {newPlanPreview.planName}
                  </span>
                  <span>·</span>
                  <span>{capitalize(newPlanCycle)}</span>
                  <span>·</span>
                  <span className="font-mono-num">{newPlanPreview.days} days</span>
                  <span>·</span>
                  <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatInr(newPlanPreview.priceInr)}
                  </span>
                </div>
                <div className="font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                  {newPlanPreview.willQueue
                    ? `Starts ${formatShortDate(newPlanPreview.startsAt)} → ${formatShortDate(newPlanPreview.endsAt)}`
                    : `Ends ${formatShortDate(newPlanPreview.endsAt)}`}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewPlanOpen(false)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!newPlanId || assignNewPlanMutation.isPending}
                  onClick={() => {
                    setPlanError('');
                    assignNewPlanMutation.mutate();
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {assignNewPlanMutation.isPending
                      ? 'Saving...'
                      : hasActiveUnexpiredPlan
                      ? 'Add to Queue'
                      : 'Activate Plan'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Queued Plans List */}
          {queuedPlans.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  <Clock className="w-3.5 h-3.5" />
                  Queued Plans ({queuedPlans.length})
                </span>
                <span className="text-[10.5px] text-slate-400">
                  Starts automatically after active plan
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 overflow-hidden">
                {queuedPlans.map((qp, idx) => (
                  <div
                    key={qp.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold font-mono-num flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {qp.planName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                            {capitalize(qp.billingCycle)} · {qp.durationDays}d
                          </span>
                          <span className="text-[11px] font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatInr(qp.priceInr)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          {formatShortDate(qp.startsAt)} → {formatShortDate(qp.endsAt)}
                          {qp.note ? ` · ${qp.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={removeQueuedPlanMutation.isPending}
                      onClick={() => removeQueuedPlanMutation.mutate(qp.id)}
                      title="Remove from queue"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Advanced Sync & Existing Plan Overrides */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {planSyncEnabled ? (
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Unlink2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                )}
                <span>Manage Active Plan &amp; Sync Settings</span>
                {modifiedCount > 0 && !planSyncEnabled && (
                  <span className="text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                    ({modifiedCount} modified)
                  </span>
                )}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  advancedOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {advancedOpen && (
              <div className="p-3.5 space-y-4 border-t border-slate-200/80 dark:border-slate-800">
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
                      <span>Sync with Public Plans</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {planSyncEnabled
                        ? 'All plans stay synced with the website. Turn off to customize any plan for this shop only.'
                        : 'Turned off — edit prices/limits for this shop only.'}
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

                {/* Website Plans List (read-only display, Edit button only when Sync is OFF) */}
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-0.5">
                  {plans.map((catalogPlan) => {
                    const eff = getEffectivePlan(catalogPlan);
                    const isAssigned = String(catalogPlan.id) === planSelectionId;
                    const priceChanged =
                      eff.isModified &&
                      (eff.monthlyPriceInr !== catalogPlan.monthlyPriceInr ||
                        eff.yearlyPriceInr !== catalogPlan.yearlyPriceInr);

                    return (
                      <div
                        key={catalogPlan.id}
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                          isAssigned
                            ? 'bg-slate-900/[0.03] dark:bg-slate-800/70 border-slate-900/30 dark:border-slate-600'
                            : 'bg-white dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {eff.name}
                            </span>
                            {isAssigned && (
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
                          </div>
                        </div>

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
            )}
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
