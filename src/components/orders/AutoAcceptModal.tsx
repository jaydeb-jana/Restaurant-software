import React, { useEffect, useState } from 'react';
import {
  ChefHat,
  Clock,
  Gauge,
  IndianRupee,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Zap,
} from 'lucide-react';
import {
  AUTO_ACCEPT_DELAY_PRESETS,
  AUTO_ACCEPT_MAX_DELAY_SECONDS,
  AUTO_ACCEPT_MIN_DELAY_SECONDS,
  DEFAULT_AUTO_FILTER_CONFIG,
  clampAcceptDelaySeconds,
  formatAcceptDelayLong,
  formatAcceptDelayShort,
  normalizeAutoFilterConfig,
  type AutoAcceptOrdersConfig,
  type AutoFilterConfig,
} from '../../lib/auto-accept';
import { ModalDialog } from '../ui/Primitives';

interface AutoAcceptModalProps {
  open: boolean;
  onClose: () => void;
  config: AutoAcceptOrdersConfig;
  canEdit: boolean;
  saving: boolean;
  onSave: (next: {
    enabled: boolean;
    delaySeconds: number;
    autoSendPaidToKitchen: boolean;
    autoFilter: AutoFilterConfig;
  }) => void;
}

type DelayUnit = 'seconds' | 'minutes';

function SwitchControl({
  checked,
  disabled,
  label,
  size = 'md',
  testId,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  size?: 'sm' | 'md';
  testId?: string;
  onToggle: () => void;
}) {
  const isSm = size === 'sm';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      onClick={onToggle}
      className={`relative inline-flex shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-600/30 disabled:cursor-not-allowed disabled:opacity-50 ${
        isSm ? 'h-5 w-9' : 'h-6 w-11'
      } ${checked ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-700'}`}
    >
      <span
        className={`pointer-events-none inline-block transform rounded-full bg-white shadow-sm transition-transform ${
          isSm ? 'h-4 w-4' : 'h-5 w-5'
        } ${checked ? (isSm ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0'}`}
      />
    </button>
  );
}

export function AutoAcceptModal({
  open,
  onClose,
  config,
  canEdit,
  saving,
  onSave,
}: AutoAcceptModalProps) {
  const [enabled, setEnabled] = useState(config.enabled);
  const [autoSendPaidToKitchen, setAutoSendPaidToKitchen] = useState(
    config.autoSendPaidToKitchen !== false
  );
  const [unit, setUnit] = useState<DelayUnit>('seconds');
  const [inputValue, setInputValue] = useState<string>(String(config.delaySeconds));
  const [autoFilter, setAutoFilter] = useState<AutoFilterConfig>(() =>
    normalizeAutoFilterConfig(config.autoFilter || DEFAULT_AUTO_FILTER_CONFIG)
  );

  useEffect(() => {
    if (!open) return;
    setEnabled(config.enabled);
    setAutoSendPaidToKitchen(config.autoSendPaidToKitchen !== false);
    if (config.delaySeconds > 0 && config.delaySeconds % 60 === 0 && config.delaySeconds >= 120) {
      setUnit('minutes');
      setInputValue(String(config.delaySeconds / 60));
    } else {
      setUnit('seconds');
      setInputValue(String(config.delaySeconds));
    }
    setAutoFilter(normalizeAutoFilterConfig(config.autoFilter || DEFAULT_AUTO_FILTER_CONFIG));
  }, [open, config.enabled, config.delaySeconds, config.autoSendPaidToKitchen, config.autoFilter]);

  const parsedRaw = inputValue.trim() === '' ? 0 : Number(inputValue);
  const computedSeconds = Number.isFinite(parsedRaw)
    ? clampAcceptDelaySeconds(unit === 'minutes' ? parsedRaw * 60 : parsedRaw)
    : config.delaySeconds;

  const isInvalidInput =
    inputValue.trim() !== '' &&
    (!Number.isFinite(parsedRaw) ||
      parsedRaw < 0 ||
      (unit === 'minutes' ? parsedRaw * 60 : parsedRaw) > AUTO_ACCEPT_MAX_DELAY_SECONDS);

  const delayControlsDisabled = !canEdit || !enabled;
  const filterEnabled = autoFilter.enabled;
  const rateLimitActive = filterEnabled && autoFilter.rateLimitEnabled;
  const valueLimitActive = filterEnabled && autoFilter.valueThresholdEnabled;

  function selectPreset(seconds: number) {
    if (delayControlsDisabled) return;
    if (seconds > 0 && seconds % 60 === 0 && seconds >= 120) {
      setUnit('minutes');
      setInputValue(String(seconds / 60));
    } else {
      setUnit('seconds');
      setInputValue(String(seconds));
    }
  }

  function handleUnitSwitch(nextUnit: DelayUnit) {
    if (delayControlsDisabled || nextUnit === unit) return;
    const currentSecs = computedSeconds;
    setUnit(nextUnit);
    if (nextUnit === 'minutes') {
      const mins = Math.max(0, Math.round((currentSecs / 60) * 10) / 10);
      setInputValue(String(mins));
    } else {
      setInputValue(String(currentSecs));
    }
  }

  function patchFilter<K extends keyof AutoFilterConfig>(key: K, value: AutoFilterConfig[K]) {
    setAutoFilter((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || saving || isInvalidInput) return;
    onSave({
      enabled,
      delaySeconds: computedSeconds,
      autoSendPaidToKitchen,
      autoFilter: normalizeAutoFilterConfig(autoFilter),
    });
  }

  const maxOrdersLabel = Math.max(1, autoFilter.maxOrdersPerCooldown || 3);
  const cooldownLabel = formatAcceptDelayShort(autoFilter.cooldownSeconds || 120);
  const maxAmountLabel = Math.max(100, autoFilter.maxOrderValueInr || 1500).toLocaleString('en-IN');

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Order Rules"
      subtitle="Routing, auto-accept timing, and screening settings for incoming orders"
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* RULE 1: Online-Paid Orders Direct to Kitchen (Default ON) */}
        <section
          className={`rounded-2xl border px-4 py-3.5 transition-colors ${
            autoSendPaidToKitchen
              ? 'border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-emerald-950/20'
              : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A21]'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  autoSendPaidToKitchen
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-700 text-stone-400'
                }`}
              >
                <ChefHat className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                  Online-Paid Direct to Kitchen
                </div>
                <p className="text-[11.5px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                  {autoSendPaidToKitchen
                    ? 'Active · Paid online orders skip approval and go straight to KOT'
                    : 'Off · Paid online orders wait for approval'}
                </p>
              </div>
            </div>

            <SwitchControl
              checked={autoSendPaidToKitchen}
              disabled={!canEdit}
              label="Toggle Online-Paid Direct to Kitchen"
              testId="auto-send-paid-kitchen-toggle"
              onToggle={() => setAutoSendPaidToKitchen((prev) => !prev)}
            />
          </div>
        </section>

        {/* RULE 2: Auto Accept Clean Orders + Connected Accept Delay */}
        <section
          className={`rounded-2xl border overflow-hidden transition-colors ${
            enabled
              ? 'border-emerald-200/90 dark:border-emerald-900/70 bg-white dark:bg-[#141A21]'
              : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A21]'
          }`}
        >
          <div
            className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
              enabled
                ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-b border-emerald-100 dark:border-emerald-900/50'
                : 'bg-stone-50/80 dark:bg-stone-900/40 border-b border-stone-200/75 dark:border-stone-800'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  enabled
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-700 text-stone-400'
                }`}
              >
                <Zap className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                  Auto Accept Clean Orders
                </div>
                <p className="text-[11.5px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                  {enabled
                    ? computedSeconds === 0
                      ? 'Sends clean orders straight to Kitchen'
                      : `Auto-accepts after ${formatAcceptDelayShort(computedSeconds)}`
                    : 'Off · Unpaid orders wait for manual Accept or Reject'}
                </p>
              </div>
            </div>

            <SwitchControl
              checked={enabled}
              disabled={!canEdit}
              label="Toggle Auto Accept Clean Orders"
              testId="auto-accept-toggle-switch"
              onToggle={() => setEnabled((prev) => !prev)}
            />
          </div>

          {/* Connected Accept Delay Controls */}
          <div
            aria-disabled={!enabled}
            className={`p-4 space-y-3 transition-opacity ${
              !enabled ? 'opacity-45 pointer-events-none select-none' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="auto-accept-delay-input"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-400"
              >
                <Timer
                  className={`w-3.5 h-3.5 ${
                    enabled ? 'text-amber-700 dark:text-amber-400' : 'text-stone-400'
                  }`}
                />
                <span>Accept Delay</span>
              </label>
              <span
                className={`text-[11px] font-semibold font-mono-num ${
                  enabled
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-400 dark:text-stone-500'
                }`}
              >
                {enabled ? formatAcceptDelayShort(computedSeconds) : 'Disabled'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {AUTO_ACCEPT_DELAY_PRESETS.map((preset) => {
                const active = computedSeconds === preset.seconds && !isInvalidInput;
                return (
                  <button
                    key={preset.seconds}
                    type="button"
                    disabled={delayControlsDisabled}
                    data-testid={`accept-delay-preset-${preset.seconds}`}
                    onClick={() => selectPreset(preset.seconds)}
                    className={`h-9 rounded-lg border text-xs font-semibold transition-all disabled:cursor-not-allowed ${
                      active && enabled
                        ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 shadow-[0_1px_2px_rgba(180,83,9,0.12)]'
                        : active && !enabled
                        ? 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/80 text-stone-500 dark:text-stone-400'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Clock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auto-accept-delay-input"
                  type="number"
                  inputMode="decimal"
                  step={unit === 'minutes' ? '0.5' : '1'}
                  min={AUTO_ACCEPT_MIN_DELAY_SECONDS}
                  max={unit === 'minutes' ? 60 : AUTO_ACCEPT_MAX_DELAY_SECONDS}
                  disabled={delayControlsDisabled}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={unit === 'minutes' ? 'e.g. 2' : 'e.g. 30'}
                  data-testid="auto-accept-delay-input"
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900 text-sm font-semibold font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:bg-stone-100 disabled:dark:bg-stone-900/60 disabled:text-stone-500 disabled:cursor-not-allowed"
                />
              </div>

              <div className="inline-flex h-9 p-0.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-100/80 dark:bg-stone-900 shrink-0">
                <button
                  type="button"
                  disabled={delayControlsDisabled}
                  onClick={() => handleUnitSwitch('seconds')}
                  className={`px-3 rounded-md text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    unit === 'seconds'
                      ? enabled
                        ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'bg-stone-200/70 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  Sec
                </button>
                <button
                  type="button"
                  disabled={delayControlsDisabled}
                  onClick={() => handleUnitSwitch('minutes')}
                  className={`px-3 rounded-md text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                    unit === 'minutes'
                      ? enabled
                        ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'bg-stone-200/70 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  Min
                </button>
              </div>
            </div>

            {enabled && isInvalidInput && (
              <p className="text-[11.5px] font-medium text-red-600 dark:text-red-400">
                Enter a delay between 0 seconds and 60 minutes.
              </p>
            )}

            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
              {enabled
                ? computedSeconds === 0
                  ? 'Flagged unpaid orders still hold in Pending Verification.'
                  : `Waits ${formatAcceptDelayLong(computedSeconds)} before sending to Kitchen. Manual Accept or Reject cancels the timer.`
                : 'Turn on Auto Accept Clean Orders to configure auto-accept delay.'}
            </p>
          </div>
        </section>

        {/* RULE 3: Independent Auto Filter */}
        <section
          className={`rounded-2xl border overflow-hidden transition-colors ${
            filterEnabled
              ? 'border-emerald-200/90 dark:border-emerald-900/70 bg-white dark:bg-[#141A21]'
              : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A21]'
          }`}
        >
          <div
            className={`px-4 py-3.5 flex items-center justify-between gap-3 transition-colors ${
              filterEnabled
                ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-b border-emerald-100 dark:border-emerald-900/50'
                : 'bg-stone-50/80 dark:bg-stone-900/40 border-b border-stone-200/75 dark:border-stone-800'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  filterEnabled
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-[#181F26] border-stone-200 dark:border-stone-700 text-stone-400'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                  Auto Filter
                </div>
                <p className="text-[11.5px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                  {filterEnabled
                    ? 'Works in both Auto and Manual mode'
                    : 'Off · Flagged orders go to normal queue'}
                </p>
              </div>
            </div>

            <SwitchControl
              checked={filterEnabled}
              disabled={!canEdit}
              label="Toggle Auto Filter"
              testId="auto-filter-master-toggle"
              onToggle={() => patchFilter('enabled', !filterEnabled)}
            />
          </div>

          <div
            aria-disabled={!filterEnabled}
            className={`divide-y divide-stone-100 dark:divide-stone-800/80 transition-opacity ${
              !filterEnabled ? 'opacity-45 pointer-events-none select-none' : ''
            }`}
          >
            {/* Rate Limit / Cooldown */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <Gauge
                    className={`w-3.5 h-3.5 shrink-0 ${
                      rateLimitActive ? 'text-amber-600' : 'text-stone-400'
                    }`}
                  />
                  <span>Rate Limit / Cooldown</span>
                </div>
                <SwitchControl
                  size="sm"
                  checked={autoFilter.rateLimitEnabled}
                  disabled={!canEdit || !filterEnabled}
                  label="Toggle Rate Limit"
                  testId="auto-filter-rate-limit-toggle"
                  onToggle={() => patchFilter('rateLimitEnabled', !autoFilter.rateLimitEnabled)}
                />
              </div>
              <div
                aria-disabled={!autoFilter.rateLimitEnabled}
                className={`space-y-2 transition-opacity ${
                  !autoFilter.rateLimitEnabled ? 'opacity-45 pointer-events-none select-none' : ''
                }`}
              >
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="block text-[10.5px] font-medium text-stone-500 dark:text-stone-400 mb-1">
                      Cooldown (Seconds)
                    </span>
                    <input
                      type="number"
                      min={30}
                      max={900}
                      step={15}
                      disabled={!canEdit || !rateLimitActive}
                      value={autoFilter.cooldownSeconds}
                      onChange={(e) =>
                        patchFilter('cooldownSeconds', Math.max(30, Number(e.target.value) || 120))
                      }
                      data-testid="auto-filter-cooldown-seconds"
                      className="w-full h-9 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900 text-xs font-semibold font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:cursor-not-allowed"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-medium text-stone-500 dark:text-stone-400 mb-1">
                      Max Orders / Window
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      disabled={!canEdit || !rateLimitActive}
                      value={autoFilter.maxOrdersPerCooldown}
                      onChange={(e) =>
                        patchFilter(
                          'maxOrdersPerCooldown',
                          Math.min(10, Math.max(1, Number(e.target.value) || 3))
                        )
                      }
                      data-testid="auto-filter-max-orders"
                      className="w-full h-9 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900 text-xs font-semibold font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:cursor-not-allowed"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                  Counts separate orders (not items inside one order). Allows up to {maxOrdersLabel} order{maxOrdersLabel === 1 ? '' : 's'} within{' '}
                  {cooldownLabel}; order #{maxOrdersLabel + 1}+ is held for manual accept with an alert even if Auto Accept is ON.
                </p>
              </div>
            </div>

            {/* Order Amount Threshold */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                  <IndianRupee
                    className={`w-3.5 h-3.5 shrink-0 ${
                      valueLimitActive ? 'text-amber-600' : 'text-stone-400'
                    }`}
                  />
                  <span>Order Amount Threshold</span>
                </div>
                <SwitchControl
                  size="sm"
                  checked={autoFilter.valueThresholdEnabled}
                  disabled={!canEdit || !filterEnabled}
                  label="Toggle Order Amount Threshold"
                  testId="auto-filter-value-toggle"
                  onToggle={() =>
                    patchFilter('valueThresholdEnabled', !autoFilter.valueThresholdEnabled)
                  }
                />
              </div>
              <div
                aria-disabled={!autoFilter.valueThresholdEnabled}
                className={`space-y-1.5 transition-opacity ${
                  !autoFilter.valueThresholdEnabled
                    ? 'opacity-45 pointer-events-none select-none'
                    : ''
                }`}
              >
                <label className="block max-w-[210px]">
                  <span className="block text-[10.5px] font-medium text-stone-500 dark:text-stone-400 mb-1">
                    Max Order Amount (₹)
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={100000}
                    step={100}
                    disabled={!canEdit || !valueLimitActive}
                    value={autoFilter.maxOrderValueInr}
                    onChange={(e) =>
                      patchFilter(
                        'maxOrderValueInr',
                        Math.max(100, Number(e.target.value) || 1500)
                      )
                    }
                    data-testid="auto-filter-max-amount"
                    className="w-full h-9 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-900 text-xs font-semibold font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:cursor-not-allowed"
                  />
                </label>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                  Unpaid guest orders above ₹{maxAmountLabel} hold for manual verification.
                </p>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-stone-50/70 dark:bg-stone-900/35 flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Online-paid orders and POS/Waiter orders have zero risk and skip these checks.</span>
            </div>
          </div>
        </section>

        {!canEdit && (
          <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 rounded-xl px-3 py-2">
            You have view-only access. Ask an owner or manager with order approval permission to
            change these settings.
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200/80 dark:border-stone-800">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-9 px-4 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canEdit || saving || isInvalidInput}
            data-testid="save-auto-accept-btn"
            className="h-9 px-5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-xs"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
