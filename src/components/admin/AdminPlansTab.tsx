import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import { AdminToggleSwitch, formatInr, type AdminPlanRow } from './adminTypes';

export function AdminPlansTab({ plans }: { plans: AdminPlanRow[] }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminPlanRow | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [monthly, setMonthly] = useState('2999');
  const [yearly, setYearly] = useState('29990');
  const [maxBranches, setMaxBranches] = useState('1');
  const [maxStaff, setMaxStaff] = useState('10');
  const [maxOrders, setMaxOrders] = useState('2000');
  const [featuresText, setFeaturesText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');

  function openNew() {
    setEditing(null);
    setCode('');
    setName('');
    setTagline('');
    setMonthly('2999');
    setYearly('29990');
    setMaxBranches('1');
    setMaxStaff('10');
    setMaxOrders('2000');
    setFeaturesText('');
    setIsActive(true);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(p: AdminPlanRow) {
    setEditing(p);
    setCode(p.code);
    setName(p.name);
    setTagline(p.tagline);
    setMonthly(String(p.monthlyPriceInr));
    setYearly(String(p.yearlyPriceInr));
    setMaxBranches(String(p.maxBranches));
    setMaxStaff(String(p.maxStaff));
    setMaxOrders(String(p.maxOrdersPerMonth));
    setFeaturesText((p.featuresJson || []).join('\n'));
    setIsActive(p.isActive);
    setFormError('');
    setModalOpen(true);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...(editing ? {} : { code: code.trim().toLowerCase() }),
        name,
        tagline,
        monthlyPriceInr: Number(monthly),
        yearlyPriceInr: Number(yearly),
        maxBranches: Number(maxBranches),
        maxStaff: Number(maxStaff),
        maxOrdersPerMonth: Number(maxOrders),
        featuresJson: featuresText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Plan</span>
        </button>
      </div>

      {/* Responsive Clean Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {plans.map((p) => (
          <div
            key={p.id}
            className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {p.name}
                </div>
                <div className="text-[11px] font-mono-num text-slate-400">{p.code}</div>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  p.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'
                }`}
              >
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

            <div className="text-xs font-mono-num text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between gap-2">
              <span>{p.maxBranches} br · {p.maxStaff} st</span>
              <span>{p.maxOrdersPerMonth.toLocaleString('en-IN')} ord/mo</span>
            </div>

            <div className="flex items-center justify-between gap-2 mt-auto pt-1">
              <span className="text-[11px] font-mono-num text-slate-500">
                {p.tenantCount} shops · {formatInr(p.mrrInr)}
              </span>
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
              >
                Edit
              </button>
            </div>
          </div>
        ))}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'New Plan'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            saveMutation.mutate();
          }}
          noValidate
          className="space-y-3.5"
        >
          {formError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Plan Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Code</label>
              <input
                type="text"
                disabled={Boolean(editing)}
                value={code}
                onChange={(e) => setCode(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                placeholder="pro"
                className="w-full h-9 px-3 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Tagline</label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Monthly (₹)</label>
              <input
                type="number"
                min={0}
                value={monthly}
                onChange={(e) => setMonthly(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Yearly (₹)</label>
              <input
                type="number"
                min={0}
                value={yearly}
                onChange={(e) => setYearly(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Branches</label>
              <input
                type="number"
                min={1}
                value={maxBranches}
                onChange={(e) => setMaxBranches(e.target.value)}
                className="w-full h-9 px-2.5 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Staff</label>
              <input
                type="number"
                min={1}
                value={maxStaff}
                onChange={(e) => setMaxStaff(e.target.value)}
                className="w-full h-9 px-2.5 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Orders/mo</label>
              <input
                type="number"
                min={1}
                value={maxOrders}
                onChange={(e) => setMaxOrders(e.target.value)}
                className="w-full h-9 px-2.5 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Features (one per line)
            </label>
            <textarea
              rows={3}
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>

          <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 text-xs">
            <span className="font-medium">Visible on Pricing</span>
            <AdminToggleSwitch checked={isActive} onChange={setIsActive} label="Visible on pricing" />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {editing && editing.tenantCount === 0 ? (
              <button
                type="button"
                onClick={() => deleteMutation.mutate(editing.id)}
                disabled={deleteMutation.isPending}
                className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold disabled:opacity-60"
            >
              {saveMutation.isPending ? 'Saving...' : editing ? 'Save Plan' : 'Create Plan'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
