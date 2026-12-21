import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import {
  normalizePlatformFeatureFlags,
  PLATFORM_FEATURE_DEFINITIONS,
  PLATFORM_FEATURE_GROUPS,
  type PlatformFeatureFlags,
  type PlatformSettingsDto,
} from '../../lib/platform-settings';
import { AdminToggleSwitch } from './adminTypes';
import { AdminSystemMonitor } from './AdminSystemMonitor';

export function AdminWebsiteTab({ settings }: { settings: PlatformSettingsDto }) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [registrationsEnabled, setRegistrationsEnabled] = useState(settings.registrationsEnabled);
  const [maintenanceMode, setMaintenanceMode] = useState(settings.maintenanceMode);
  const [maintenanceMessage, setMaintenanceMessage] = useState(settings.maintenanceMessage);
  const [flags, setFlags] = useState<PlatformFeatureFlags>(() =>
    normalizePlatformFeatureFlags(settings.featureFlagsJson)
  );

  useEffect(() => {
    setRegistrationsEnabled(settings.registrationsEnabled);
    setMaintenanceMode(settings.maintenanceMode);
    setMaintenanceMessage(settings.maintenanceMessage);
    setFlags(normalizePlatformFeatureFlags(settings.featureFlagsJson));
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/super-admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          registrationsEnabled,
          maintenanceMode,
          maintenanceMessage,
          publicBannerEnabled: false,
          featureFlagsJson: flags,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['public-platform-config'] });
      addToast({ type: 'success', title: 'Settings saved' });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: err.message });
    },
  });

  const totalModules = PLATFORM_FEATURE_DEFINITIONS.length;
  const enabledModules = PLATFORM_FEATURE_DEFINITIONS.filter((f) => flags[f.key]).length;
  const disabledModules = totalModules - enabledModules;

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Compact Live CPU & RAM Monitor */}
      <AdminSystemMonitor />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="space-y-5"
      >
        {/* Access & Maintenance Controls */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/40">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Website & Access
            </h2>
          </div>

          <div className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                New Signups
              </span>
              {!registrationsEnabled && (
                <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-[10px] font-semibold text-red-700 dark:text-red-300">
                  OFF
                </span>
              )}
            </div>
            <AdminToggleSwitch
              checked={registrationsEnabled}
              onChange={setRegistrationsEnabled}
              label="Allow new signups"
            />
          </div>

          <div className="px-5 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Maintenance Mode
                </span>
                {maintenanceMode && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    ON
                  </span>
                )}
              </div>
              <AdminToggleSwitch
                checked={maintenanceMode}
                onChange={setMaintenanceMode}
                label="Maintenance mode"
              />
            </div>
            {maintenanceMode && (
              <input
                type="text"
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
                placeholder="Maintenance message shown across the site"
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            )}
          </div>
        </section>

        {/* Global Module Controls */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Global Module Controls
            </h2>
            <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              {enabledModules}/{totalModules} active
            </span>
            {disabledModules > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-[10px] font-semibold text-red-700 dark:text-red-300 font-mono-num">
                {disabledModules} off
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {PLATFORM_FEATURE_GROUPS.map((group) => {
              const items = PLATFORM_FEATURE_DEFINITIONS.filter((f) => f.group === group.id);
              const groupOn = items.filter((f) => flags[f.key]).length;
              return (
                <div
                  key={group.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {group.title}
                    </h3>
                    <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                      {groupOn}/{items.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((feat) => {
                      const isOn = flags[feat.key];
                      return (
                        <div
                          key={feat.key}
                          className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-medium truncate ${
                                isOn
                                  ? 'text-slate-800 dark:text-slate-200'
                                  : 'text-slate-400 dark:text-slate-500 line-through'
                              }`}
                            >
                              {feat.label}
                            </span>
                            {!isOn && (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-[10px] font-semibold text-red-700 dark:text-red-300">
                                OFF
                              </span>
                            )}
                          </div>
                          <AdminToggleSwitch
                            checked={isOn}
                            onChange={(next) =>
                              setFlags((prev) => ({ ...prev, [feat.key]: next }))
                            }
                            label={feat.label}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex items-center justify-end pt-1">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="w-full sm:w-auto h-10 px-6 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold disabled:opacity-60 transition-colors"
          >
            {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
