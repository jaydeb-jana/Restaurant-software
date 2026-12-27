import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  Infinity as InfinityIcon,
  Layers,
  ListChecks,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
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
} from '../../lib/plan-features';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { AdminToggleSwitch, formatInr, type AdminPlanRow } from './adminTypes';
import {
  AdminPlanRequestsPanel,
  type AdminPlanRequestsResponse,
} from './AdminPlanRequestsPanel';

type PlanModalTab = 'details' | 'limits' | 'features';

export function AdminPlansTab({ plans }: { plans: AdminPlanRow[] }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [sectionTab, setSectionTab] = useState<'plans' | 'requests'>('plans');
  const { data: requestsMeta } = useQuery<AdminPlanRequestsResponse>({
    queryKey: ['super-admin-plan-requests'],
    queryFn: () => apiFetch('/api/super-admin/plan-requests'),
  });
  const pendingRequestsCount = requestsMeta?.pendingCount ?? 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<PlanModalTab>('details');
  const [editing, setEditing] = useState<AdminPlanRow | null>(null);

  // Details & Pricing
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [monthly, setMonthly] = useState('2999');
  const [yearly, setYearly] = useState('29990');
  const [isActive, setIsActive] = useState(true);

  // Core + Extra Limits
  const [maxBranches, setMaxBranches] = useState('1');
  const [maxStaff, setMaxStaff] = useState('10');
  const [maxOrders, setMaxOrders] = useState('2000');
  const [extraLimits, setExtraLimits] = useState<PlanLimits>({ ...DEFAULT_PLAN_LIMITS });

  // Feature Checkboxes + Custom Extra Lines
  const [selectedFeatureKeys, setSelectedFeatureKeys] = useState<string[]>([]);
  const [customFeaturesText, setCustomFeaturesText] = useState('');
  const [featureSearch, setFeatureSearch] = useState('');
  const [formError, setFormError] = useState('');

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

  function openNew() {
    setEditing(null);
    setModalTab('details');
    setCode('');
    setName('');
    setTagline('');
    setMonthly('2999');
    setYearly('29990');
    setMaxBranches('1');
    setMaxStaff('10');
    setMaxOrders('2000');
    setExtraLimits({ ...DEFAULT_PLAN_LIMITS });
    // Pre-select essential core operations for convenience
    setSelectedFeatureKeys([
      'posBilling',
      'liveOrders',
      'kitchenDisplay',
      'tablesFloorPlan',
      'menuCatalog',
      'qrSelfOrdering',
      'dashboardAnalytics',
      'teamRolesPermissions',
    ]);
    setCustomFeaturesText('');
    setFeatureSearch('');
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(p: AdminPlanRow) {
    setEditing(p);
    setModalTab('details');
    setCode(p.code);
    setName(p.name);
    setTagline(p.tagline);
    setMonthly(String(p.monthlyPriceInr));
    setYearly(String(p.yearlyPriceInr));
    setMaxBranches(String(p.maxBranches));
    setMaxStaff(String(p.maxStaff));
    setMaxOrders(String(p.maxOrdersPerMonth));
    setExtraLimits(normalizePlanLimits(p.limitsJson));
    const resolved = resolvePlanFeatureSelection(p);
    setSelectedFeatureKeys(resolved.featureKeys);
    setCustomFeaturesText(resolved.customLines.join('\n'));
    setFeatureSearch('');
    setIsActive(p.isActive);
    setFormError('');
    setModalOpen(true);
  }

  function toggleFeature(key: string) {
    setSelectedFeatureKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function setCategorySelection(categoryId: string, selectAll: boolean) {
    const keysInCat = PLAN_FEATURE_DEFINITIONS.filter((f) => f.category === categoryId).map(
      (f) => f.key
    );
    setSelectedFeatureKeys((prev) => {
      const next = new Set(prev);
      for (const k of keysInCat) {
        if (selectAll) next.add(k);
        else next.delete(k);
      }
      return ALL_PLAN_FEATURE_KEYS.filter((k) => next.has(k));
    });
  }

  function updateExtraLimit(key: keyof PlanLimits, value: number) {
    setExtraLimits((prev) => ({ ...prev, [key]: value }));
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const customLines = customFeaturesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const orderedKeys = ALL_PLAN_FEATURE_KEYS.filter((k) => selectedKeySet.has(k));
      const payload = {
        ...(editing ? {} : { code: code.trim().toLowerCase() }),
        name: name.trim(),
        tagline: tagline.trim(),
        monthlyPriceInr: Number(monthly),
        yearlyPriceInr: Number(yearly),
        maxBranches: Number(maxBranches),
        maxStaff: Number(maxStaff),
        maxOrdersPerMonth: Number(maxOrders),
        featureKeysJson: orderedKeys,
        featuresJson: buildFeaturesJsonFromSelection(orderedKeys, customLines),
        limitsJson: normalizePlanLimits(extraLimits),
        isActive,
      };
      return apiFetch(
        editing ? `/api/super-admin/plans/${editing.id}` : '/api/super-admin/plans',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      setModalOpen(false);
      addToast({ type: 'success', title: editing ? 'Plan updated' : 'Plan created' });
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/super-admin/plans/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      setModalOpen(false);
      addToast({ type: 'success', title: 'Plan deleted' });
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const monthlyNum = Number(monthly) || 0;
  const yearlyNum = Number(yearly) || 0;
  const annualSavings = monthlyNum * 12 - yearlyNum;
  const annualSavingsPct = monthlyNum > 0 && annualSavings > 0 ? Math.round((annualSavings / (monthlyNum * 12)) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Plans sections"
          className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'plans'}
            onClick={() => setSectionTab('plans')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              sectionTab === 'plans'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Plans ({plans.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'requests'}
            onClick={() => setSectionTab('requests')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              sectionTab === 'requests'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Requests &amp; UPI</span>
            {pendingRequestsCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold font-mono-num leading-none">
                {pendingRequestsCount}
              </span>
            )}
          </button>
        </div>

        {sectionTab === 'plans' && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Plan</span>
          </button>
        )}
      </div>

      {sectionTab === 'requests' ? (
        <AdminPlanRequestsPanel />
      ) : (
        <>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure pricing, usage limits, and exact website features included in each plan.
          </p>

          {/* Responsive Clean Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {plans.map((p) => {
          const resolved = resolvePlanFeatureSelection(p);
          const limits = normalizePlanLimits(p.limitsJson);
          const previewFeatures = (p.featuresJson || []).slice(0, 4);
          const extraCount = Math.max(0, (p.featuresJson || []).length - previewFeatures.length);

          return (
            <div
              key={p.id}
              className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {p.name}
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-400">{p.code}</div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0 ${
                    p.isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-900/60'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      p.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {p.isActive ? 'Active' : 'Hidden'}
                </span>
              </div>

              <div>
                <div className="text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatInr(p.monthlyPriceInr)}
                  <span className="text-xs font-normal text-slate-400"> / mo</span>
                </div>
                <div className="text-xs font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatInr(p.yearlyPriceInr)} yearly
                </div>
              </div>

              {/* Limits Grid */}
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 p-2.5 text-[11px]">
                <div>
                  <div className="text-slate-400">Branches</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(p.maxBranches)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Staff</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(p.maxStaff)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Orders/mo</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(p.maxOrdersPerMonth)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Tables</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(limits.maxTables)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Menu Items</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(limits.maxMenuItems)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">WhatsApp</div>
                  <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                    {formatPlanLimit(limits.maxWhatsAppAccounts)}
                  </div>
                </div>
              </div>

              {/* Included Features Preview */}
              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Included Features
                  </span>
                  <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {resolved.featureKeys.length}/{PLAN_FEATURE_DEFINITIONS.length}
                  </span>
                </div>
                {previewFeatures.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {previewFeatures.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span className="truncate">{feat}</span>
                      </li>
                    ))}
                    {extraCount > 0 && (
                      <li className="text-[11px] font-medium text-slate-400 pl-5">
                        +{extraCount} more features
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400 italic">No features selected yet</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] font-mono-num text-slate-500">
                  {p.tenantCount} shops · {formatInr(p.mrrInr)}
                </span>
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  className="h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Edit Plan
                </button>
              </div>
            </div>
          );
        })}
      </div>
        </>
      )}

      {/* Rich Multi-Section Create / Edit Plan Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create New Plan'}
        subtitle="Set pricing, configure usage limits, and tick every feature included in this plan."
        maxWidth="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            if (name.trim().length < 2) {
              setModalTab('details');
              setFormError('Plan name must be at least 2 characters.');
              return;
            }
            if (!editing && !/^[a-z0-9_-]{2,40}$/.test(code.trim().toLowerCase())) {
              setModalTab('details');
              setFormError('Code must be 2–40 lowercase letters, numbers, hyphens or underscores.');
              return;
            }
            saveMutation.mutate();
          }}
          noValidate
          className="space-y-4"
        >
          {formError && (
            <div className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2.5">
              {formError}
            </div>
          )}

          {/* Crisp Section Tabs inside Modal */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
            {(
              [
                { id: 'details', label: 'Details & Pricing', icon: Layers },
                { id: 'limits', label: 'Limits & Quotas', icon: SlidersHorizontal },
                {
                  id: 'features',
                  label: `Features (${selectedFeatureKeys.length}/${PLAN_FEATURE_DEFINITIONS.length})`,
                  icon: ListChecks,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = modalTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: Details & Pricing */}
          {modalTab === 'details' && (
            <div className="space-y-4 py-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Plan Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Growth Restaurant"
                    className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Plan Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editing)}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                    placeholder="pro"
                    className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Short Tagline
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Best for busy dine-in restaurants and cafes"
                  className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Monthly Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={monthly}
                    onChange={(e) => setMonthly(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Yearly Price (₹)
                    </label>
                    {annualSavings > 0 && (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Save {annualSavingsPct}% ({formatInr(annualSavings)})
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={yearly}
                    onChange={(e) => setYearly(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Visible on Pricing Page
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Show this plan to restaurants during signup and plan switching.
                  </div>
                </div>
                <AdminToggleSwitch checked={isActive} onChange={setIsActive} label="Visible on pricing" />
              </div>
            </div>
          )}

          {/* TAB 2: Limits & Quotas */}
          {modalTab === 'limits' && (
            <div className="space-y-4 py-1">
              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Core Account Limits
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Branches
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maxBranches}
                      onChange={(e) => setMaxBranches(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Staff Accounts
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maxStaff}
                      onChange={(e) => setMaxStaff(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Orders / Month
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maxOrders}
                      onChange={(e) => setMaxOrders(e.target.value)}
                      className="w-full h-10 px-3 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Resource &amp; Module Limits
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Toggle <strong className="font-mono-num">∞</strong> for Unlimited
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PLAN_EXTRA_LIMIT_DEFINITIONS.map((lim) => {
                    const currentVal = extraLimits[lim.key];
                    const isUnlimited = currentVal < 0;
                    return (
                      <div
                        key={lim.key}
                        className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/35 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {lim.label}
                            </div>
                            <div className="text-[11px] text-slate-500">{lim.hint}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateExtraLimit(lim.key, isUnlimited ? lim.defaultValue : -1)
                            }
                            className={`inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                              isUnlimited
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <InfinityIcon className="w-3 h-3" />
                            <span>Unlimited</span>
                          </button>
                        </div>
                        <input
                          type="number"
                          min={0}
                          disabled={isUnlimited}
                          value={isUnlimited ? '' : String(currentVal)}
                          placeholder={isUnlimited ? 'Unlimited' : String(lim.defaultValue)}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            updateExtraLimit(lim.key, Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
                          }}
                          className="w-full h-9 px-3 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Full Features Checklist */}
          {modalTab === 'features' && (
            <div className="space-y-3.5 py-1">
              {/* Search & Bulk Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={featureSearch}
                    onChange={(e) => setFeatureSearch(e.target.value)}
                    placeholder="Search any feature (POS, KDS, WhatsApp, QR, AI...)"
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedFeatureKeys([...ALL_PLAN_FEATURE_KEYS])}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFeatureKeys([])}
                    className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Scrollable Grouped Feature Checkboxes */}
              <div className="max-h-[340px] overflow-y-auto pr-1 space-y-4">
                {filteredCategories.map((cat) => {
                  const catKeys = cat.items.map((i) => i.key);
                  const checkedCount = catKeys.filter((k) => selectedKeySet.has(k)).length;
                  const allChecked = checkedCount === catKeys.length && catKeys.length > 0;
                  return (
                    <div key={cat.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 sticky top-0 bg-white dark:bg-[#181F26] py-1 z-10">
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {cat.title}{' '}
                            <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 ml-1">
                              {checkedCount}/{catKeys.length}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{cat.description}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCategorySelection(cat.id, !allChecked)}
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          {allChecked ? 'Uncheck all' : 'Check all'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cat.items.map((feat) => {
                          const checked = selectedKeySet.has(feat.key);
                          return (
                            <button
                              key={feat.key}
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              onClick={() => toggleFeature(feat.key)}
                              className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                                checked
                                  ? 'border-emerald-500/70 bg-emerald-50/55 dark:bg-emerald-950/25 dark:border-emerald-700/70'
                                  : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <span
                                className={`mt-0.5 w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                                  checked
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                                  {feat.label}
                                </span>
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                  {feat.description}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Optional Custom Extra Highlights */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Extra Custom Highlights (optional, one per line)
                </label>
                <textarea
                  rows={2}
                  value={customFeaturesText}
                  onChange={(e) => setCustomFeaturesText(e.target.value)}
                  placeholder="e.g. Dedicated Account Manager&#10;Free On-site Onboarding"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          )}

          {/* Persistent Footer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              {editing && editing.tenantCount === 0 ? (
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(editing.id)}
                  disabled={deleteMutation.isPending}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                    {selectedFeatureKeys.length}
                  </strong>{' '}
                  of {PLAN_FEATURE_DEFINITIONS.length} features selected
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {saveMutation.isPending ? 'Saving...' : editing ? 'Save Plan' : 'Create Plan'}
              </button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
