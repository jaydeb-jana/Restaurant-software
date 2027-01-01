import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Lock, Monitor, Printer, QrCode, RefreshCw, Smartphone, Store, Trash2, Upload, User } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  getDesktopAutostart,
  getDesktopInfo,
  getDesktopServerUrl,
  isTauriDesktop,
  listSystemPrinters,
  loadDesktopWindowPrefs,
  saveDesktopWindowPrefs,
  setDesktopAutostart,
  setDesktopHighPerformance,
  setDesktopServerUrl,
  toggleDesktopFullscreen,
  type DesktopInfo,
  type DesktopWindowPrefs,
  type SystemPrinterInfo,
} from '../../lib/desktop';
import {
  getMobileInfo,
  getMobileServerUrl,
  hapticNotification,
  isCapacitorMobile,
  setMobileServerUrl,
  type MobileInfo,
} from '../../lib/mobile';
import { compressShopLogoFile } from '../../lib/image-upload';
import { formatInr, roundInr } from '../../lib/restaurant-engine';
import { isValidUpiId, normalizeUpiId } from '../../lib/upi-qr';
import { useAppStore } from '../../store/useAppStore';
import type { Tenant } from '../../types/restaurant';

const INPUT_CLASS =
  'w-full rounded-lg border border-stone-200/90 dark:border-stone-700/80 bg-white dark:bg-stone-900/70 px-3.5 py-2 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-all focus:outline-none focus:border-amber-600/80 dark:focus:border-amber-500 focus:ring-2 focus:ring-amber-600/15 dark:focus:ring-amber-500/20 h-10 shadow-[0_1px_2px_rgba(0,0,0,0.02)]';

const LABEL_CLASS =
  'block text-[11px] font-medium uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 mb-1.5';

const SECTION_CARD_CLASS =
  'rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] shadow-[0_1px_2px_rgba(0,0,0,0.03)]';

const SECTION_GRID_CLASS =
  'grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)] gap-3 lg:gap-10 items-start';

function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
}) {
  return (
    <div className="flex items-start sm:items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-0.5">
        <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
          {label}
        </span>
        <span className="block text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
          {description}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/40 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#181F26] mt-0.5 sm:mt-0 ${
          checked
            ? 'bg-amber-700 dark:bg-amber-600'
            : 'bg-stone-200 dark:bg-stone-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export interface OwnerProfileSummary {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  status?: string;
}

function DesktopSettingsSection() {
  const addToast = useAppStore((s) => s.addToast);
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfo | null>(null);
  const [printers, setPrinters] = useState<SystemPrinterInfo[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getDesktopServerUrl());
  const [testingServer, setTestingServer] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const [prefs, setPrefs] = useState<DesktopWindowPrefs>(() => loadDesktopWindowPrefs());

  const refreshPrinters = async () => {
    setLoadingPrinters(true);
    try {
      const found = await listSystemPrinters();
      setPrinters(found);
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    void getDesktopInfo().then(setDesktopInfo);
    void getDesktopAutostart().then(setAutostart);
    void refreshPrinters();

    const onPrefsSync = (e: Event) => {
      const next = (e as CustomEvent<DesktopWindowPrefs>).detail;
      if (next) setPrefs(next);
    };
    window.addEventListener('rasoios:desktop-prefs-changed', onPrefsSync);
    return () => window.removeEventListener('rasoios:desktop-prefs-changed', onPrefsSync);
  }, []);

  const handleToggleAutostart = async (next: boolean) => {
    const applied = await setDesktopAutostart(next);
    setAutostart(applied);
    addToast({
      type: 'success',
      title: applied ? 'Auto-start Enabled' : 'Auto-start Disabled',
      description: applied
        ? 'RestoCraft will launch automatically when Windows starts.'
        : 'RestoCraft will no longer launch automatically on boot.',
    });
  };

  const handleUpdatePrefs = async (updater: (prev: DesktopWindowPrefs) => DesktopWindowPrefs) => {
    const next = updater(prefs);
    setPrefs(next);
    saveDesktopWindowPrefs(next);
    await setDesktopHighPerformance(next.highPerformanceMode);
  };

  const handleSaveServerUrl = async () => {
    const normalized = setDesktopServerUrl(serverUrl);
    setServerUrl(normalized);
    setTestingServer(true);
    try {
      const res = await fetch(`${normalized}/api/health`);
      if (res.ok) {
        addToast({
          type: 'success',
          title: 'Desktop Server Connected',
          description: `Connected to ${normalized}`,
        });
      } else {
        addToast({
          type: 'info',
          title: 'Server Saved',
          description: `Saved ${normalized} (health check returned ${res.status})`,
        });
      }
    } catch {
      addToast({
        type: 'info',
        title: 'Server Saved',
        description: `Saved ${normalized}, but server is currently unreachable.`,
      });
    } finally {
      setTestingServer(false);
    }
  };

  return (
    <section className={SECTION_GRID_CLASS}>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Monitor className="w-4 h-4 text-amber-700 dark:text-amber-500" />
          <span>Desktop App &amp; Printers</span>
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
          Configure native POS terminal connection, fullscreen mode (F11), and local receipt printers.
        </p>
        {desktopInfo && (
          <p className="text-[11px] text-stone-400 dark:text-stone-500 pt-1">
            v{desktopInfo.appVersion} • Tauri v{desktopInfo.tauriVersion} ({desktopInfo.os}/{desktopInfo.arch})
          </p>
        )}
      </div>

      <div className={`${SECTION_CARD_CLASS} p-5 space-y-5`}>
        <div className="divide-y divide-stone-100 dark:divide-stone-800">
          <ToggleSwitch
            checked={autostart}
            onChange={(next) => void handleToggleAutostart(next)}
            label="Launch automatically on Windows startup"
            description="Automatically start RestoCraft Desktop as soon as your computer turns on."
          />
          <ToggleSwitch
            checked={prefs.backgroundSyncTray}
            onChange={(next) =>
              void handleUpdatePrefs((prev) => ({ ...prev, backgroundSyncTray: next }))
            }
            label="Background sync & tray notifications"
            description="Keep Socket.IO order sync and native Windows notifications active in the system tray when closed."
          />
          <ToggleSwitch
            checked={prefs.highPerformanceMode}
            onChange={(next) =>
              void handleUpdatePrefs((prev) => ({ ...prev, highPerformanceMode: next }))
            }
            label="High Performance Mode (CPU & GPU Boost)"
            description="Prioritize RestoCraft CPU scheduling and GPU acceleration for smooth POS & KDS responsiveness without affecting OS stability."
          />
        </div>

        <div className="border-t border-stone-100 dark:border-stone-800 pt-4">
          <label className={LABEL_CLASS}>Backend Server URL</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://localhost:3000"
              className={INPUT_CLASS}
            />
            <button
              type="button"
              disabled={testingServer}
              onClick={() => void handleSaveServerUrl()}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap h-10 cursor-pointer disabled:opacity-50"
            >
              {testingServer ? 'Testing...' : 'Save & Test'}
            </button>
            <button
              type="button"
              onClick={() => void toggleDesktopFullscreen()}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap h-10 cursor-pointer"
            >
              Toggle Fullscreen (F11)
            </button>
          </div>
        </div>

        <div className="border-t border-stone-100 dark:border-stone-800 pt-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-stone-500" />
              <span>Detected System Printers ({printers.length})</span>
            </span>
            <button
              type="button"
              onClick={() => void refreshPrinters()}
              disabled={loadingPrinters}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingPrinters ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
          {printers.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              No local printers detected yet. Connect a USB/LAN thermal printer and click Refresh.
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-stone-800 rounded-lg border border-stone-200/70 dark:border-stone-800">
              {printers.map((p) => (
                <li
                  key={p.name}
                  className="px-3 py-2 flex items-center justify-between text-xs text-stone-700 dark:text-stone-300"
                >
                  <span className="font-medium truncate">{p.name}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    {p.isDefault && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                        Default
                      </span>
                    )}
                    <span className="text-stone-400 dark:text-stone-500">{p.status}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function MobileSettingsSection() {
  const addToast = useAppStore((s) => s.addToast);
  const [mobileInfo, setMobileInfo] = useState<MobileInfo | null>(null);
  const [serverUrl, setServerUrl] = useState(() => getMobileServerUrl());
  const [testingServer, setTestingServer] = useState(false);

  useEffect(() => {
    void getMobileInfo().then(setMobileInfo);
  }, []);

  const handleSaveServerUrl = async () => {
    const normalized = setMobileServerUrl(serverUrl);
    setServerUrl(normalized);
    setTestingServer(true);
    try {
      const res = await fetch(`${normalized}/api/health`);
      if (res.ok) {
        void hapticNotification('success');
        addToast({
          type: 'success',
          title: 'Mobile Server Connected',
          description: `Connected to ${normalized}`,
        });
      } else {
        addToast({
          type: 'info',
          title: 'Server Saved',
          description: `Saved ${normalized} (health check returned ${res.status})`,
        });
      }
    } catch {
      void hapticNotification('warning');
      addToast({
        type: 'info',
        title: 'Server Saved',
        description: `Saved ${normalized}, but server is currently unreachable.`,
      });
    } finally {
      setTestingServer(false);
    }
  };

  return (
    <section className={SECTION_GRID_CLASS}>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-amber-700 dark:text-amber-500" />
          <span>Mobile App Connection</span>
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
          Configure your RestoCraft backend server URL for Android and iOS live order sync.
        </p>
        {mobileInfo && (
          <p className="text-[11px] text-stone-400 dark:text-stone-500 pt-1">
            v{mobileInfo.appVersion} ({mobileInfo.build}) • Capacitor ({mobileInfo.platform})
          </p>
        )}
      </div>

      <div className={`${SECTION_CARD_CLASS} p-5 space-y-4`}>
        <div>
          <label className={LABEL_CLASS}>Backend Server URL</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://arventaventures.online"
              className={INPUT_CLASS}
            />
            <button
              type="button"
              disabled={testingServer}
              onClick={() => void handleSaveServerUrl()}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap h-10 cursor-pointer disabled:opacity-50"
            >
              {testingServer ? 'Testing...' : 'Save & Test'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function GeneralSettingsPanel({
  tenant,
  owner,
}: {
  tenant?: Tenant;
  owner?: OwnerProfileSummary | null;
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(tenant?.name || '');
  const [description, setDescription] = useState(tenant?.description || '');
  const [logoUrl, setLogoUrl] = useState(tenant?.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [shopEmail, setShopEmail] = useState(tenant?.email || '');
  const [phone, setPhone] = useState(tenant?.phone || '');
  const [address, setAddress] = useState(tenant?.address || '');
  const [gstin, setGstin] = useState(tenant?.gstin || '');
  const [taxRatePercent, setTaxRatePercent] = useState(String(tenant?.taxRatePercent ?? 0));
  const [taxInclusive, setTaxInclusive] = useState(Boolean(tenant?.socialLinksJson?.taxInclusive));
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState(
    (tenant?.serviceChargePercent ?? 0) > 0
  );
  const [serviceChargeLabel, setServiceChargeLabel] = useState(
    tenant?.socialLinksJson?.serviceChargeLabel?.trim() || ''
  );
  const [serviceChargePercent, setServiceChargePercent] = useState(
    String(tenant?.serviceChargePercent ?? 0)
  );
  const [businessHours, setBusinessHours] = useState(tenant?.businessHours || '');
  const [onlineOrderingEnabled, setOnlineOrderingEnabled] = useState(
    tenant?.onlineOrderingEnabled ?? false
  );
  const [upiId, setUpiId] = useState(tenant?.socialLinksJson?.upiId || '');
  const [upiError, setUpiError] = useState('');
  const [manualBillingUseUpiQr, setManualBillingUseUpiQr] = useState(
    tenant?.socialLinksJson?.manualBillingUseUpiQr !== false
  );
  const [autoCleaningRequestOnComplete, setAutoCleaningRequestOnComplete] = useState(
    tenant?.socialLinksJson?.autoCleaningRequestOnComplete !== false
  );
  const [justSaved, setJustSaved] = useState(false);

  const syncFromTenant = (src: Tenant) => {
    setName(src.name);
    setDescription(src.description);
    setLogoUrl(src.logoUrl || '');
    setShopEmail(src.email || '');
    setPhone(src.phone);
    setAddress(src.address);
    setGstin(src.gstin);
    setTaxRatePercent(String(src.taxRatePercent ?? 0));
    setTaxInclusive(Boolean(src.socialLinksJson?.taxInclusive));
    setServiceChargeEnabled((src.serviceChargePercent ?? 0) > 0);
    setServiceChargeLabel(src.socialLinksJson?.serviceChargeLabel?.trim() || '');
    setServiceChargePercent(String(src.serviceChargePercent ?? 0));
    setBusinessHours(src.businessHours);
    setOnlineOrderingEnabled(src.onlineOrderingEnabled);
    setUpiId(src.socialLinksJson?.upiId || '');
    setUpiError('');
    setManualBillingUseUpiQr(src.socialLinksJson?.manualBillingUseUpiQr !== false);
    setAutoCleaningRequestOnComplete(src.socialLinksJson?.autoCleaningRequestOnComplete !== false);
    setLogoError('');
  };

  useEffect(() => {
    if (!tenant) return;
    syncFromTenant(tenant);
  }, [tenant]);

  const isDirty = useMemo(() => {
    if (!tenant) return false;
    const savedChargePct = tenant.serviceChargePercent ?? 0;
    const parsedDraftCharge = Number(serviceChargePercent);
    const draftChargePct = serviceChargeEnabled
      ? Number.isFinite(parsedDraftCharge)
        ? Math.min(20, Math.max(0, parsedDraftCharge))
        : 0
      : 0;
    const savedChargeLabel = tenant.socialLinksJson?.serviceChargeLabel?.trim() || 'Service Charge';
    const draftChargeLabel = serviceChargeLabel.trim() || 'Service Charge';
    const savedUpi = normalizeUpiId(tenant.socialLinksJson?.upiId);
    const draftUpi = normalizeUpiId(upiId);
    const savedManualUpiQr = tenant.socialLinksJson?.manualBillingUseUpiQr !== false;
    const savedAutoCleaning = tenant.socialLinksJson?.autoCleaningRequestOnComplete !== false;
    return (
      name !== tenant.name ||
      description !== tenant.description ||
      logoUrl !== (tenant.logoUrl || '') ||
      shopEmail !== (tenant.email || '') ||
      phone !== tenant.phone ||
      address !== tenant.address ||
      gstin !== tenant.gstin ||
      taxRatePercent !== String(tenant.taxRatePercent ?? 0) ||
      taxInclusive !== Boolean(tenant.socialLinksJson?.taxInclusive) ||
      draftChargePct !== savedChargePct ||
      draftChargeLabel !== savedChargeLabel ||
      businessHours !== tenant.businessHours ||
      onlineOrderingEnabled !== tenant.onlineOrderingEnabled ||
      draftUpi !== savedUpi ||
      manualBillingUseUpiQr !== savedManualUpiQr ||
      autoCleaningRequestOnComplete !== savedAutoCleaning
    );
  }, [
    tenant,
    name,
    description,
    logoUrl,
    shopEmail,
    phone,
    address,
    gstin,
    taxRatePercent,
    taxInclusive,
    serviceChargeEnabled,
    serviceChargeLabel,
    serviceChargePercent,
    businessHours,
    onlineOrderingEnabled,
    upiId,
    manualBillingUseUpiQr,
    autoCleaningRequestOnComplete,
  ]);

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['qr-menu'] });
      queryClient.invalidateQueries({ queryKey: ['public-restaurant-site'] });
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2400);
      addToast({
        type: 'success',
        title: 'Restaurant settings updated',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Save failed', description: err.message });
    },
  });

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const compressed = await compressShopLogoFile(file);
      setLogoUrl(compressed);
      addToast({
        type: 'info',
        title: 'Logo ready',
        description: 'Click Save Changes to apply your new logo.',
      });
    } catch (err: unknown) {
      setLogoError(err instanceof Error ? err.message : 'Could not process selected logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsedTax = Number(taxRatePercent);
    const safeTaxRate = Number.isFinite(parsedTax) ? Math.min(28, Math.max(0, parsedTax)) : 5;
    const parsedCharge = Number(serviceChargePercent);
    const safeChargeRate = serviceChargeEnabled
      ? Number.isFinite(parsedCharge)
        ? Math.min(20, Math.max(0, parsedCharge))
        : 0
      : 0;
    const cleanChargeLabel = serviceChargeLabel.trim() || 'Service Charge';
    const cleanUpi = normalizeUpiId(upiId);
    if (cleanUpi && !isValidUpiId(cleanUpi)) {
      const msg = 'Enter a valid UPI ID (e.g. restaurant@okaxis or 9876543210@ybl).';
      setUpiError(msg);
      addToast({ type: 'error', title: 'Invalid UPI ID', description: msg });
      return;
    }
    setUpiError('');
    saveSettingsMutation.mutate({
      name,
      description,
      logoUrl,
      email: shopEmail.trim(),
      phone,
      address,
      gstin,
      taxRatePercent: safeTaxRate,
      taxInclusive,
      serviceChargePercent: safeChargeRate,
      serviceChargeLabel: cleanChargeLabel,
      businessHours,
      onlineOrderingEnabled,
      upiId: cleanUpi,
      manualBillingUseUpiQr,
      autoCleaningRequestOnComplete,
    });
  }

  return (
    <form onSubmit={handleSave} className="w-full space-y-6 lg:space-y-8">
      {/* Minimal Header matching Team & Roles */}
      <div className="space-y-0.5">
        <h2 className="text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100">
          General
        </h2>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Owner account details are kept separate from your public shop and billing information.
        </p>
      </div>

      {/* Section 0: Owner Account (Strictly Separate from Shop Info) */}
      {owner && (
        <>
          <section
            data-testid="general-owner-details-section"
            className={SECTION_GRID_CLASS}
          >
            <div className="lg:pt-1 space-y-1">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Owner details
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Private account holder info. Never shown publicly on your shop page.
              </p>
            </div>

            <div className={`${SECTION_CARD_CLASS} p-5 sm:p-6 space-y-5`}>
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-900/50 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {owner.fullName}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      Primary owner account
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800/70 border border-stone-200/70 dark:border-stone-700/60 text-[11px] font-medium text-stone-500 dark:text-stone-400 shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>Locked</span>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className={LABEL_CLASS}>Owner email</span>
                  <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 px-3.5 py-2.5 text-sm text-stone-700 dark:text-stone-300 truncate min-h-[42px] flex items-center">
                    {owner.email}
                  </div>
                </div>
                <div>
                  <span className={LABEL_CLASS}>Owner mobile</span>
                  <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 px-3.5 py-2.5 text-sm font-mono-num text-stone-700 dark:text-stone-300 min-h-[42px] flex items-center">
                    {owner.phone || 'Not added'}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <hr className="border-stone-200/80 dark:border-stone-800/80" />
        </>
      )}

      {/* Section 1: Shop Brand Identity */}
      <section className={SECTION_GRID_CLASS}>
        <div className="lg:pt-1 space-y-1">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Shop identity
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            Synced across your workspace, website, QR menu, and receipts.
          </p>
        </div>

        <div className={`${SECTION_CARD_CLASS} p-5 sm:p-6 space-y-5`}>
          {/* Logo row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100 dark:border-stone-800/80">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-16 h-16 rounded-xl border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-stone-900/60 flex items-center justify-center overflow-hidden shrink-0">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={`${name || 'Restaurant'} logo`}
                    data-testid="storefront-logo-preview"
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <Store className="w-5 h-5 text-stone-400 dark:text-stone-500" />
                )}
              </div>

              <div className="min-w-0 space-y-0.5">
                <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                  Restaurant logo
                </span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">
                  PNG, JPG, or WEBP · Square logos look sharpest
                </span>
                {logoError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 pt-0.5">{logoError}</p>
                )}
              </div>
            </div>

            <input
              ref={logoInputRef}
              id="storefront-logo-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoFileChange}
              className="sr-only"
            />

            <div className="flex items-center gap-2 shrink-0 sm:self-center">
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors disabled:opacity-50 min-h-[38px] cursor-pointer"
              >
                {uploadingLogo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-stone-400" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-stone-400" />
                )}
                <span>
                  {uploadingLogo ? 'Processing...' : logoUrl ? 'Change' : 'Upload'}
                </span>
              </button>

              {logoUrl && (
                <button
                  type="button"
                  aria-label="Remove restaurant logo"
                  title="Remove logo"
                  onClick={() => {
                    setLogoUrl('');
                    setLogoError('');
                  }}
                  className="inline-flex items-center justify-center p-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors min-w-[38px] min-h-[38px] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="storefront-name" className={LABEL_CLASS}>
                Restaurant name
              </label>
              <input
                id="storefront-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="storefront-description" className={LABEL_CLASS}>
                About
              </label>
              <textarea
                id="storefront-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe your kitchen and specialties..."
                className={`${INPUT_CLASS} resize-none leading-relaxed`}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Subtle Section Separator */}
      <hr className="border-stone-200/80 dark:border-stone-800/80" />

      {/* Section 2: Shop Contact & Hours */}
      <section className={SECTION_GRID_CLASS}>
        <div className="lg:pt-1 space-y-1">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Shop contact &amp; hours
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            Public shop contact info displayed on your website and printed bills.
          </p>
        </div>

        <div className={`${SECTION_CARD_CLASS} p-5 sm:p-6`}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="storefront-phone" className={LABEL_CLASS}>
                Shop phone number
              </label>
              <input
                id="storefront-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className={`${INPUT_CLASS} font-mono-num`}
              />
            </div>

            <div>
              <label htmlFor="storefront-email" className={LABEL_CLASS}>
                Shop email address
              </label>
              <input
                id="storefront-email"
                type="email"
                value={shopEmail}
                onChange={(e) => setShopEmail(e.target.value)}
                placeholder="contact@yourshop.com"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="storefront-hours" className={LABEL_CLASS}>
                Operating hours
              </label>
              <input
                id="storefront-hours"
                type="text"
                value={businessHours}
                onChange={(e) => setBusinessHours(e.target.value)}
                placeholder="11:00 AM – 11:00 PM"
                className={INPUT_CLASS}
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="storefront-address" className={LABEL_CLASS}>
                Shop address
              </label>
              <input
                id="storefront-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Full street address & city"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>
      </section>

      <hr className="border-stone-200/80 dark:border-stone-800/80" />

      {/* Section 3: Billing & Ordering */}
      <section className={SECTION_GRID_CLASS}>
        <div className="lg:pt-1 space-y-1">
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            Billing &amp; ordering
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            Default GST rates and guest table ordering controls.
          </p>
        </div>

        <div className={`${SECTION_CARD_CLASS} p-5 sm:p-6 space-y-5`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="storefront-gstin" className={LABEL_CLASS}>
                GSTIN <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                id="storefront-gstin"
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="22AAAAA0000A1Z5"
                className={`${INPUT_CLASS} font-mono-num uppercase`}
              />
            </div>

            <div>
              <label htmlFor="storefront-tax-rate" className={LABEL_CLASS}>
                Default GST / Tax rate
              </label>
              <div className="relative">
                <input
                  id="storefront-tax-rate"
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  value={taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-num pr-9`}
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-stone-400 dark:text-stone-500">
                  %
                </span>
              </div>
            </div>
          </div>

          {/* Explicit Tax-Inclusive Checkbox + Live Example Calculation */}
          {(() => {
            const parsed = Number(taxRatePercent);
            const rate = Number.isFinite(parsed) ? Math.min(28, Math.max(0, parsed)) : 0;
            const sampleFoodPrice = 1000;
            const extractedTax =
              rate > 0 ? roundInr(sampleFoodPrice - sampleFoodPrice / (1 + rate / 100)) : 0;
            const baseExTax = roundInr(sampleFoodPrice - extractedTax);
            const extraTax = rate > 0 ? roundInr((sampleFoodPrice * rate) / 100) : 0;
            const exclusiveTotal = roundInr(sampleFoodPrice + extraTax);

            return (
              <div className="space-y-3">
                <label
                  htmlFor="storefront-tax-inclusive"
                  className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors select-none ${
                    taxInclusive
                      ? 'border-amber-600/60 dark:border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/30'
                      : 'border-stone-200 dark:border-stone-700/80 bg-stone-50/60 dark:bg-stone-900/40 hover:border-stone-300 dark:hover:border-stone-600'
                  }`}
                >
                  <input
                    id="storefront-tax-inclusive"
                    type="checkbox"
                    checked={taxInclusive}
                    onChange={(e) => setTaxInclusive(e.target.checked)}
                    data-testid="tax-inclusive-checkbox"
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-[18px] h-[18px] rounded-[5px] border-2 inline-flex items-center justify-center shrink-0 transition-colors ${
                      taxInclusive
                        ? 'border-amber-700 dark:border-amber-500 bg-amber-700 dark:bg-amber-600 text-white'
                        : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                    }`}
                  >
                    {taxInclusive && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                      Tax is already included in food prices
                    </span>
                    <span className="block text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                      {taxInclusive
                        ? `Menu prices include ${rate}% GST/tax. Bills will show the included ${rate}% tax breakdown without adding extra on top.`
                        : `Unchecked: ${rate}% GST/tax will be calculated and added extra on top of food prices at billing.`}
                    </span>
                  </div>
                </label>

                <div
                  data-testid="tax-calculation-preview"
                  className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-4 py-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-stone-500 dark:text-stone-400 pb-1 border-b border-stone-200/70 dark:border-stone-800">
                    <span>Example calculation (on {formatInr(sampleFoodPrice)} food bill)</span>
                    <span className="font-semibold text-stone-700 dark:text-stone-300">
                      {rate === 0 ? 'No tax' : taxInclusive ? 'Inclusive' : 'Exclusive'}
                    </span>
                  </div>

                  {rate === 0 ? (
                    <div className="flex justify-between pt-0.5 text-stone-700 dark:text-stone-300">
                      <span>Customer pays</span>
                      <span className="font-mono-num font-semibold">{formatInr(sampleFoodPrice)}</span>
                    </div>
                  ) : taxInclusive ? (
                    <>
                      <div className="flex justify-between text-stone-600 dark:text-stone-400">
                        <span>Base food value (excl. tax)</span>
                        <span className="font-mono-num">{formatInr(baseExTax)}</span>
                      </div>
                      <div className="flex justify-between text-amber-800 dark:text-amber-300">
                        <span>Included tax ({rate}%)</span>
                        <span className="font-mono-num font-medium">{formatInr(extractedTax)}</span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-stone-200/70 dark:border-stone-800 font-semibold text-stone-900 dark:text-stone-100">
                        <span>Customer pays (same as menu price)</span>
                        <span className="font-mono-num">{formatInr(sampleFoodPrice)}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-stone-600 dark:text-stone-400">
                        <span>Food subtotal</span>
                        <span className="font-mono-num">{formatInr(sampleFoodPrice)}</span>
                      </div>
                      <div className="flex justify-between text-amber-800 dark:text-amber-300">
                        <span>Tax added ({rate}%)</span>
                        <span className="font-mono-num font-medium">+{formatInr(extraTax)}</span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-stone-200/70 dark:border-stone-800 font-semibold text-stone-900 dark:text-stone-100">
                        <span>Customer pays</span>
                        <span className="font-mono-num">{formatInr(exclusiveTotal)}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Additional Dine-In Charge (Disabled by default; custom name & rate) */}
          <div className="border-t border-stone-100 dark:border-stone-800/80 pt-4 space-y-4">
            <ToggleSwitch
              checked={serviceChargeEnabled}
              onChange={(next) => {
                setServiceChargeEnabled(next);
                if (next && !(Number(serviceChargePercent) > 0)) {
                  setServiceChargePercent('5');
                }
              }}
              label="Extra dine-in charge"
              description={
                serviceChargeEnabled
                  ? 'Optional charge applied to dine-in and table QR orders with your chosen name and rate.'
                  : 'Off — no extra service or table charge is added to customer bills.'
              }
            />

            {serviceChargeEnabled && (() => {
              const parsed = Number(serviceChargePercent);
              const rate = Number.isFinite(parsed) ? Math.min(20, Math.max(0, parsed)) : 0;
              const displayLabel = serviceChargeLabel.trim() || 'Service Charge';
              const sampleCharge = roundInr((1000 * rate) / 100);
              return (
                <div
                  data-testid="service-charge-config"
                  className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="storefront-service-charge-label" className={LABEL_CLASS}>
                        Charge name
                      </label>
                      <input
                        id="storefront-service-charge-label"
                        type="text"
                        maxLength={40}
                        value={serviceChargeLabel}
                        onChange={(e) => setServiceChargeLabel(e.target.value)}
                        placeholder="e.g. Service Charge, Table Fee"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="storefront-service-charge-rate" className={LABEL_CLASS}>
                        Charge rate
                      </label>
                      <div className="relative">
                        <input
                          id="storefront-service-charge-rate"
                          type="number"
                          min={0}
                          max={20}
                          step="0.5"
                          value={serviceChargePercent}
                          onChange={(e) => setServiceChargePercent(e.target.value)}
                          className={`${INPUT_CLASS} font-mono-num pr-9`}
                        />
                        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-stone-400 dark:text-stone-500">
                          %
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                    {rate > 0 ? (
                      <>
                        Added on dine-in orders: <span className="font-mono-num font-medium text-stone-700 dark:text-stone-200">+{formatInr(sampleCharge)}</span> as{' '}
                        <span className="font-medium text-stone-700 dark:text-stone-200">
                          {displayLabel} ({rate}%)
                        </span>{' '}
                        on a {formatInr(1000)} food bill.
                      </>
                    ) : (
                      'Set a percentage above 0% to apply this charge on dine-in orders.'
                    )}
                  </p>
                </div>
              );
            })()}
          </div>

          <div className="border-t border-stone-100 dark:border-stone-800/80 pt-4 divide-y divide-stone-100 dark:divide-stone-800/80">
            <ToggleSwitch
              checked={onlineOrderingEnabled}
              onChange={setOnlineOrderingEnabled}
              label="QR table self-ordering"
              description="Allow seated guests to place orders directly from their table QR code."
            />
            <ToggleSwitch
              checked={autoCleaningRequestOnComplete}
              onChange={setAutoCleaningRequestOnComplete}
              label="Auto-send table cleaning request"
              description="Automatically send a cleaning request to Waiters when a dine-in table's order is completed. Turn off to mark the table available right away."
            />
          </div>

          <div className="border-t border-stone-100 dark:border-stone-800/80 pt-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                  Manual billing UPI ID
                </span>
                <span className="block text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  Online customer orders always use your Payment Gateway (never this UPI ID). Use this UPI ID for counter and in-store QR code billing.
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="storefront-upi-id" className={LABEL_CLASS}>
                UPI ID <span className="font-normal text-stone-400">(for manual QR billing)</span>
              </label>
              <input
                id="storefront-upi-id"
                type="text"
                data-testid="settings-upi-id-input"
                value={upiId}
                onChange={(e) => {
                  setUpiId(e.target.value);
                  if (upiError) setUpiError('');
                }}
                placeholder="e.g. restaurant@okaxis or 9876543210@ybl"
                className={`${INPUT_CLASS} font-mono-num`}
              />
              {upiError && (
                <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                  {upiError}
                </p>
              )}
            </div>

            <label
              htmlFor="storefront-manual-upi-qr"
              className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors select-none ${
                manualBillingUseUpiQr
                  ? 'border-amber-600/60 dark:border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-stone-200 dark:border-stone-700/80 bg-stone-50/60 dark:bg-stone-900/40 hover:border-stone-300 dark:hover:border-stone-600'
              }`}
            >
              <input
                id="storefront-manual-upi-qr"
                type="checkbox"
                checked={manualBillingUseUpiQr}
                onChange={(e) => setManualBillingUseUpiQr(e.target.checked)}
                data-testid="manual-billing-use-upi-qr-checkbox"
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`mt-0.5 w-[18px] h-[18px] rounded-[5px] border-2 inline-flex items-center justify-center shrink-0 transition-colors ${
                  manualBillingUseUpiQr
                    ? 'border-amber-700 dark:border-amber-500 bg-amber-700 dark:bg-amber-600 text-white'
                    : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                }`}
              >
                {manualBillingUseUpiQr && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
              <div className="min-w-0 space-y-0.5">
                <span className="block text-sm font-medium text-stone-900 dark:text-stone-100">
                  Use this UPI ID QR code for manual billing
                </span>
                <span className="block text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  {manualBillingUseUpiQr
                    ? 'When checked, manual counter & in-store billing will generate a UPI QR code using the UPI ID above. Online orders still use your Payment Gateway.'
                    : 'Unchecked: manual billing will not generate a QR code from this UPI ID — use your Payment Gateway or record UPI payments directly.'}
                </span>
              </div>
            </label>
          </div>
        </div>
      </section>

      {isTauriDesktop() && <DesktopSettingsSection />}
      {isCapacitorMobile() && <MobileSettingsSection />}

      {/* Clean Footer Action Bar */}
      <div className="border-t border-stone-200/80 dark:border-stone-800/80 pt-5 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 lg:pl-[280px] xl:pl-[320px]">
        <div className="text-xs text-stone-500 dark:text-stone-400 min-h-[20px]">
          {justSaved ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
              <Check className="w-3.5 h-3.5" />
              <span>Changes saved</span>
            </span>
          ) : isDirty ? (
            <span className="text-amber-700 dark:text-amber-400 font-medium">
              You have unsaved changes
            </span>
          ) : (
            <span>All settings are up to date</span>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
          {isDirty && tenant && (
            <button
              type="button"
              disabled={saveSettingsMutation.isPending}
              onClick={() => syncFromTenant(tenant)}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-300 transition-colors disabled:opacity-50 min-h-[40px] cursor-pointer"
            >
              Reset
            </button>
          )}
          <button
            type="submit"
            disabled={saveSettingsMutation.isPending}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap min-h-[40px] cursor-pointer"
          >
            {saveSettingsMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{saveSettingsMutation.isPending ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>
    </form>
  );
}
