import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Lock, Monitor, Printer, RefreshCw, Store, Trash2, Upload, User } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  getDesktopInfo,
  getDesktopServerUrl,
  isTauriDesktop,
  listSystemPrinters,
  setDesktopServerUrl,
  toggleDesktopFullscreen,
  type DesktopInfo,
  type SystemPrinterInfo,
} from '../../lib/desktop';
import { compressShopLogoFile } from '../../lib/image-upload';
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
    void refreshPrinters();
  }, []);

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
        <div>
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
  const [tagline, setTagline] = useState(tenant?.tagline || '');
  const [description, setDescription] = useState(tenant?.description || '');
  const [logoUrl, setLogoUrl] = useState(tenant?.logoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [brandColor, setBrandColor] = useState(tenant?.brandColor || '#B45309');
  const [shopEmail, setShopEmail] = useState(tenant?.email || '');
  const [phone, setPhone] = useState(tenant?.phone || '');
  const [address, setAddress] = useState(tenant?.address || '');
  const [gstin, setGstin] = useState(tenant?.gstin || '');
  const [taxRatePercent, setTaxRatePercent] = useState(String(tenant?.taxRatePercent ?? 5));
  const [taxInclusive, setTaxInclusive] = useState(Boolean(tenant?.socialLinksJson?.taxInclusive));
  const [businessHours, setBusinessHours] = useState(tenant?.businessHours || '');
  const [onlineOrderingEnabled, setOnlineOrderingEnabled] = useState(
    tenant?.onlineOrderingEnabled ?? true
  );
  const [justSaved, setJustSaved] = useState(false);

  const syncFromTenant = (src: Tenant) => {
    setName(src.name);
    setTagline(src.tagline);
    setDescription(src.description);
    setLogoUrl(src.logoUrl || '');
    setBrandColor(src.brandColor || '#B45309');
    setShopEmail(src.email || '');
    setPhone(src.phone);
    setAddress(src.address);
    setGstin(src.gstin);
    setTaxRatePercent(String(src.taxRatePercent ?? 5));
    setTaxInclusive(Boolean(src.socialLinksJson?.taxInclusive));
    setBusinessHours(src.businessHours);
    setOnlineOrderingEnabled(src.onlineOrderingEnabled);
    setLogoError('');
  };

  useEffect(() => {
    if (!tenant) return;
    syncFromTenant(tenant);
  }, [tenant]);

  const isDirty = useMemo(() => {
    if (!tenant) return false;
    return (
      name !== tenant.name ||
      tagline !== tenant.tagline ||
      description !== tenant.description ||
      logoUrl !== (tenant.logoUrl || '') ||
      brandColor !== (tenant.brandColor || '#B45309') ||
      shopEmail !== (tenant.email || '') ||
      phone !== tenant.phone ||
      address !== tenant.address ||
      gstin !== tenant.gstin ||
      taxRatePercent !== String(tenant.taxRatePercent ?? 5) ||
      taxInclusive !== Boolean(tenant.socialLinksJson?.taxInclusive) ||
      businessHours !== tenant.businessHours ||
      onlineOrderingEnabled !== tenant.onlineOrderingEnabled
    );
  }, [
    tenant,
    name,
    tagline,
    description,
    logoUrl,
    brandColor,
    shopEmail,
    phone,
    address,
    gstin,
    taxRatePercent,
    taxInclusive,
    businessHours,
    onlineOrderingEnabled,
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
    saveSettingsMutation.mutate({
      name,
      tagline,
      description,
      logoUrl,
      brandColor,
      email: shopEmail.trim(),
      phone,
      address,
      gstin,
      taxRatePercent: safeTaxRate,
      taxInclusive,
      businessHours,
      onlineOrderingEnabled,
    });
  }

  const normalizedSwatchColor = /^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#B45309';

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

            <div>
              <label htmlFor="storefront-tagline" className={LABEL_CLASS}>
                Tagline
              </label>
              <input
                id="storefront-tagline"
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Authentic Bengali Kitchen"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="storefront-color" className={LABEL_CLASS}>
                Brand color
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="storefront-color-picker"
                  type="color"
                  aria-label="Pick brand accent color"
                  value={normalizedSwatchColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="h-[42px] w-11 rounded-lg border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-900 p-1 cursor-pointer shrink-0"
                />
                <input
                  id="storefront-color"
                  type="text"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  placeholder="#B45309"
                  className={`${INPUT_CLASS} font-mono-num uppercase`}
                />
              </div>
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
                Default GST rate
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

          <div className="border-t border-stone-100 dark:border-stone-800/80 divide-y divide-stone-100 dark:divide-stone-800/80 pt-4">
            <ToggleSwitch
              checked={taxInclusive}
              onChange={setTaxInclusive}
              label="Tax-inclusive menu prices"
              description={
                taxInclusive
                  ? `Menu prices already include ${taxRatePercent || 0}% GST. No extra tax is added at checkout.`
                  : `${taxRatePercent || 0}% GST is calculated and added on top of food prices at billing.`
              }
            />

            <ToggleSwitch
              checked={onlineOrderingEnabled}
              onChange={setOnlineOrderingEnabled}
              label="QR table self-ordering"
              description="Allow seated guests to place orders directly from their table QR code."
            />
          </div>
        </div>
      </section>

      {isTauriDesktop() && <DesktopSettingsSection />}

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
