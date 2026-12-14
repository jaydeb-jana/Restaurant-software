import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  QrCode,
  Sparkles,
  Store,
  Trash2,
  Upload,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { compressShopLogoFile } from '../../lib/image-upload';
import { renderPlainQrPng, triggerPngDownload } from '../../lib/qr-standee';
import {
  DEFAULT_PROTOCOL,
  DEFAULT_ROOT_DOMAIN,
  buildShopSubdomainUrl,
  formatSubdomainInput,
  sanitizeSubdomainSlug,
  validateSubdomainSlug,
  type ShopSubdomainPublicRecord,
  type SubdomainDomainConfig,
} from '../../lib/subdomain';
import { useAppStore } from '../../store/useAppStore';
import type { Tenant } from '../../types/restaurant';

interface DomainConfigResponse extends SubdomainDomainConfig {
  reservedSubdomains: string[];
}

interface AvailabilityCheckResponse {
  available: boolean;
  slug: string;
  reason: string;
  message: string;
  subdomainUrl: string;
}

interface CreatedShopResult {
  shop: ShopSubdomainPublicRecord;
  subdomainUrl: string;
  qrDataUrl: string;
}

interface WorkspaceShopRecord extends ShopSubdomainPublicRecord {
  qrDataUrl: string;
}

const BRAND_SWATCHES = ['#B45309', '#991B1B', '#0F766E', '#1D4ED8', '#6D28D9', '#1C1917'];

export function ShopSubdomainStudio({
  mode = 'public',
  tenant,
  onEditStorefront,
}: {
  mode?: 'public' | 'workspace';
  tenant?: Tenant;
  onEditStorefront?: () => void;
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const firebaseUser = useAppStore((s) => s.firebaseUser);

  const isWorkspace = mode === 'workspace';

  const { data: domainConfig } = useQuery<DomainConfigResponse>({
    queryKey: ['public-domain-config'],
    queryFn: async () => {
      const res = await fetch('/api/public/domain-config');
      if (!res.ok) throw new Error('Unable to load domain configuration');
      return res.json();
    },
    staleTime: 60_000,
  });

  const rootDomain = domainConfig?.rootDomain || DEFAULT_ROOT_DOMAIN;
  const protocol = domainConfig?.protocol || DEFAULT_PROTOCOL;

  const { data: workspaceShopsData, isLoading: loadingMyShops } = useQuery<{
    shops: WorkspaceShopRecord[];
  }>({
    queryKey: ['workspace-shop-subdomains', tenant?.id],
    queryFn: () => apiFetch('/api/shops/mine'),
    enabled: isWorkspace && Boolean(tenant?.id),
  });

  // Form state (in workspace mode, profile details auto-sync live from Storefront without re-entering or re-uploading photos)
  const [slugInput, setSlugInput] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [displayName, setDisplayName] = useState(tenant?.name || '');
  const [photoUrl, setPhotoUrl] = useState(tenant?.logoUrl || '');
  const [description, setDescription] = useState(tenant?.description || '');
  const [offerings, setOfferings] = useState(tenant?.tagline || '');
  const [address, setAddress] = useState(tenant?.address || '');
  const [contactPhone, setContactPhone] = useState(tenant?.phone || '');
  const [businessHours, setBusinessHours] = useState(tenant?.businessHours || '');
  const [brandColor, setBrandColor] = useState(tenant?.brandColor || '#B45309');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Live availability check state
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityCheckResponse | null>(null);

  // Submission + Result state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdResult, setCreatedResult] = useState<CreatedShopResult | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);

  // Continuously sync Storefront identity in workspace mode
  useEffect(() => {
    if (!isWorkspace || !tenant) return;
    setDisplayName(tenant.name || '');
    setPhotoUrl(tenant.logoUrl || '');
    setDescription(tenant.description || '');
    setOfferings(tenant.tagline || '');
    setAddress(tenant.address || '');
    setContactPhone(tenant.phone || '');
    setBusinessHours(tenant.businessHours || '');
    setBrandColor(tenant.brandColor || '#B45309');
    if (!slugTouched && !slugInput && tenant.name) {
      setSlugInput(sanitizeSubdomainSlug(tenant.name));
    }
  }, [isWorkspace, tenant, slugTouched, slugInput]);

  const effectiveName = isWorkspace ? tenant?.name || displayName : displayName;
  const effectiveLogo = isWorkspace ? tenant?.logoUrl || '' : photoUrl;
  const effectiveOfferings = isWorkspace ? tenant?.tagline || '' : offerings;
  const effectiveDescription = isWorkspace ? tenant?.description || '' : description;
  const effectiveAddress = isWorkspace ? tenant?.address || '' : address;
  const effectivePhone = isWorkspace ? tenant?.phone || '' : contactPhone;
  const effectiveHours = isWorkspace ? tenant?.businessHours || '' : businessHours;
  const effectiveBrandColor = isWorkspace ? tenant?.brandColor || '#B45309' : brandColor;

  const sanitizedSlug = sanitizeSubdomainSlug(slugInput);
  const localValidation = validateSubdomainSlug(slugInput);
  const previewSubdomainUrl = sanitizedSlug
    ? buildShopSubdomainUrl(sanitizedSlug, { protocol, rootDomain })
    : `${protocol}://your-shop.${rootDomain}`;

  // Debounced server-side duplicate & reserved subdomain check
  useEffect(() => {
    if (!slugInput.trim()) {
      setAvailability(null);
      setCheckingSlug(false);
      return;
    }

    if (!localValidation.ok) {
      setAvailability({
        available: false,
        slug: localValidation.slug,
        reason: localValidation.reason || 'invalid_format',
        message: localValidation.error || 'Invalid subdomain name.',
        subdomainUrl: localValidation.slug
          ? buildShopSubdomainUrl(localValidation.slug, { protocol, rootDomain })
          : '',
      });
      setCheckingSlug(false);
      return;
    }

    let cancelled = false;
    setCheckingSlug(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/public/shops/check?slug=${encodeURIComponent(localValidation.slug)}`
        );
        if (!res.ok) throw new Error('Check failed');
        const data = (await res.json()) as AvailabilityCheckResponse;
        if (!cancelled) {
          setAvailability(data);
        }
      } catch {
        if (!cancelled) {
          setAvailability(null);
        }
      } finally {
        if (!cancelled) {
          setCheckingSlug(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    slugInput,
    localValidation.ok,
    localValidation.slug,
    localValidation.reason,
    localValidation.error,
    protocol,
    rootDomain,
  ]);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    setUploadingPhoto(true);
    try {
      const compressed = await compressShopLogoFile(file);
      setPhotoUrl(compressed);
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to process selected photo.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');

    const slugCheck = validateSubdomainSlug(slugInput);
    if (!slugCheck.ok) {
      setSubmitError(slugCheck.error || 'Please choose a valid shop subdomain.');
      return;
    }
    if (!effectiveName.trim() || effectiveName.trim().length < 2) {
      setSubmitError('Enter a restaurant display name (at least 2 characters).');
      return;
    }
    if (availability && !availability.available) {
      setSubmitError(availability.message || 'This subdomain is not available.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        subdomain: slugCheck.slug,
        displayName: effectiveName.trim(),
        photoUrl: effectiveLogo,
        coverImageUrl: '',
        description: effectiveDescription.trim(),
        offerings: effectiveOfferings.trim(),
        address: effectiveAddress.trim(),
        contactPhone: effectivePhone.trim(),
        businessHours: effectiveHours.trim(),
        brandColor: effectiveBrandColor,
      };

      let result: CreatedShopResult;
      if (firebaseUser) {
        result = await apiFetch<CreatedShopResult>('/api/public/shops', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await fetch('/api/public/shops', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error((data as { error?: string }).error || 'Failed to create website subdomain.');
        }
        result = data as CreatedShopResult;
      }

      setCreatedResult(result);
      setAvailability({
        available: false,
        slug: result.shop.subdomain,
        reason: 'created',
        message: 'Registered! Your website subdomain is now live.',
        subdomainUrl: result.subdomainUrl,
      });
      if (isWorkspace) {
        queryClient.invalidateQueries({ queryKey: ['workspace-shop-subdomains'] });
      }
      addToast({
        type: 'success',
        title: 'Website subdomain & QR created',
        description: result.subdomainUrl,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to create website subdomain.';
      setSubmitError(msg);
      addToast({ type: 'error', title: 'Could not create subdomain', description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyLink(url: string, slug: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      addToast({ type: 'success', title: 'Subdomain link copied', description: url });
      window.setTimeout(() => setCopiedSlug((cur) => (cur === slug ? null : cur)), 2200);
    } catch {
      addToast({
        type: 'info',
        title: 'Copy link manually',
        description: url,
      });
    }
  }

  async function handleDownloadQrPng(qrDataUrl: string, slug: string) {
    setDownloadingSlug(slug);
    try {
      const crispPng = await renderPlainQrPng(qrDataUrl);
      triggerPngDownload(crispPng, `${slug}-${rootDomain.replace(/\./g, '-')}-qr.png`);
      addToast({
        type: 'success',
        title: 'QR Code downloaded',
        description: `High-resolution PNG saved for ${slug}.${rootDomain}`,
      });
    } catch {
      triggerPngDownload(qrDataUrl, `${slug}-qr-code.png`);
    } finally {
      setDownloadingSlug(null);
    }
  }

  const workspaceShops = workspaceShopsData?.shops || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Website Subdomain & QR Form */}
        <form
          onSubmit={handleSubmit}
          data-testid="shop-subdomain-form"
          className="lg:col-span-7 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-xs"
        >
          <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-stone-900 dark:text-stone-100">
                Website Subdomain &amp; QR
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {isWorkspace ? (
                  <>
                    Claim your dedicated address on{' '}
                    <span className="font-mono-num font-semibold text-stone-700 dark:text-stone-300">
                      *.{rootDomain}
                    </span>{' '}
                    using your synced Storefront details — no separate image uploads needed.
                  </>
                ) : (
                  <>
                    Launch a dedicated restaurant address on{' '}
                    <span className="font-mono-num font-semibold text-stone-700 dark:text-stone-300">
                      *.{rootDomain}
                    </span>{' '}
                    with an instant scannable QR code.
                  </>
                )}
              </p>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold shrink-0">
              <Globe className="w-3.5 h-3.5" />
              <span>Wildcard DNS Ready</span>
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* Subdomain Slug + Live URL Preview */}
            <div className="space-y-2">
              <label
                htmlFor="shop-subdomain-slug"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
              >
                Website Subdomain Slug <span className="text-red-500">*</span>
              </label>
              <div className="flex items-stretch rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 overflow-hidden focus-within:ring-2 focus-within:ring-amber-700/30 focus-within:border-amber-700 transition-all">
                <input
                  id="shop-subdomain-slug"
                  data-testid="subdomain-slug-input"
                  type="text"
                  required
                  value={slugInput}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlugInput(formatSubdomainInput(e.target.value));
                  }}
                  placeholder="e.g. dada-boudi or royal-chai"
                  autoComplete="off"
                  spellCheck={false}
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono-num bg-transparent text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none"
                />
                <span className="px-3 flex items-center text-xs font-mono-num font-semibold text-stone-500 dark:text-stone-400 bg-stone-100 dark:bg-stone-800 border-l border-stone-200 dark:border-stone-700 shrink-0">
                  .{rootDomain}
                </span>
              </div>

              {/* Live Subdomain Preview Bar */}
              <div
                data-testid="subdomain-live-preview"
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 text-xs"
              >
                <span className="text-stone-500 dark:text-stone-400">Live URL preview:</span>
                <span className="font-mono-num font-semibold text-amber-800 dark:text-amber-400 break-all">
                  {previewSubdomainUrl}
                </span>
              </div>

              {/* Availability Status Feedback */}
              {slugInput.trim() && (
                <div
                  data-testid="subdomain-availability-status"
                  className={`flex items-center gap-1.5 text-xs font-medium ${
                    checkingSlug
                      ? 'text-stone-500 dark:text-stone-400'
                      : availability?.available || availability?.reason === 'created'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {checkingSlug ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Checking availability...</span>
                    </>
                  ) : availability?.available || availability?.reason === 'created' ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{availability.message}</span>
                    </>
                  ) : availability ? (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{availability.message}</span>
                    </>
                  ) : null}
                </div>
              )}
            </div>

            {isWorkspace ? (
              /* Workspace Mode: Auto-Synced Storefront Details (Zero duplicate inputs or separate photo uploads) */
              <div
                data-testid="synced-storefront-summary"
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Auto-Synced from Storefront Profile
                    </span>
                  </div>
                  {onEditStorefront && (
                    <button
                      type="button"
                      onClick={onEditStorefront}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit Info</span>
                    </button>
                  )}
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center overflow-hidden shrink-0">
                    {effectiveLogo ? (
                      <img
                        src={effectiveLogo}
                        alt={effectiveName || 'Restaurant logo'}
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <Store className="w-5 h-5 text-stone-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {effectiveName || 'Your Restaurant'}
                      </span>
                      <span
                        aria-label={`Brand color ${effectiveBrandColor}`}
                        className="w-3.5 h-3.5 rounded-full border border-stone-300 dark:border-stone-600 shrink-0"
                        style={{ backgroundColor: effectiveBrandColor }}
                      />
                    </div>
                    {effectiveOfferings && (
                      <p className="text-xs text-stone-600 dark:text-stone-400 truncate">
                        {effectiveOfferings}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-stone-500 dark:text-stone-400">
                      {effectiveHours && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{effectiveHours}</span>
                        </span>
                      )}
                      {effectivePhone && (
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>{effectivePhone}</span>
                        </span>
                      )}
                      {effectiveAddress && (
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">{effectiveAddress}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-2 border-t border-stone-200/70 dark:border-stone-800">
                  Your restaurant name, logo, hours, phone, address, and brand accent are pulled
                  automatically — no separate website photo upload is required.
                </p>
              </div>
            ) : (
              /* Standalone Public Mode (/create-shop): Clean form without extra Cover Banner photo upload */
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="shop-display-name"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                    >
                      Restaurant Display Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      id="shop-display-name"
                      data-testid="shop-display-name-input"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDisplayName(next);
                        if (!slugTouched) {
                          setSlugInput(sanitizeSubdomainSlug(next));
                        }
                      }}
                      placeholder="e.g. Royal Chai & Bakery"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="shop-contact-phone"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                    >
                      Contact / WhatsApp Number
                    </label>
                    <input
                      id="shop-contact-phone"
                      data-testid="shop-phone-input"
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                    />
                  </div>
                </div>

                {/* Restaurant Logo Upload (Single clean logo input, no separate cover upload) */}
                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 space-y-2.5">
                  <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Restaurant Logo <span className="text-stone-400 font-normal">(Optional)</span>
                  </span>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center overflow-hidden shrink-0">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={displayName || 'Shop logo'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Store className="w-6 h-6 text-stone-400" />
                      )}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handlePhotoUpload}
                        className="sr-only"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {uploadingPhoto ? 'Uploading...' : photoUrl ? 'Change' : 'Upload'}
                          </span>
                        </button>
                        {photoUrl && (
                          <button
                            type="button"
                            aria-label="Remove shop photo"
                            onClick={() => {
                              setPhotoUrl('');
                              setPhotoError('');
                            }}
                            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        JPG, PNG, or WEBP
                      </p>
                    </div>
                  </div>
                  {photoError && <p className="text-xs text-red-600 dark:text-red-400">{photoError}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="shop-offerings"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                    >
                      Key Offerings / Specialties
                    </label>
                    <input
                      id="shop-offerings"
                      data-testid="shop-offerings-input"
                      type="text"
                      value={offerings}
                      onChange={(e) => setOfferings(e.target.value)}
                      placeholder="e.g. Fresh Biryani, Kebabs, Takeaway & Catering"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="shop-hours"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                    >
                      Opening Hours
                    </label>
                    <input
                      id="shop-hours"
                      type="text"
                      value={businessHours}
                      onChange={(e) => setBusinessHours(e.target.value)}
                      placeholder="e.g. 10:00 AM – 10:30 PM (Daily)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="shop-description"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Restaurant Description
                  </label>
                  <textarea
                    id="shop-description"
                    data-testid="shop-description-input"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell visitors what makes your restaurant special, your popular items, and how to order or visit."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700 resize-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="shop-address"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                  >
                    Restaurant Address
                  </label>
                  <input
                    id="shop-address"
                    data-testid="shop-address-input"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="e.g. 42 Park Street, Kolkata, West Bengal 700016"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/30 focus:border-amber-700"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Storefront Accent Color
                  </span>
                  <div className="flex items-center gap-2">
                    {BRAND_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Select accent color ${swatch}`}
                        onClick={() => setBrandColor(swatch)}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${
                          brandColor.toLowerCase() === swatch.toLowerCase()
                            ? 'border-stone-900 dark:border-white scale-110'
                            : 'border-transparent'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {submitError && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs font-medium text-red-700 dark:text-red-300 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || checkingSlug || (availability !== null && !availability.available)}
              data-testid="create-subdomain-submit"
              className="w-full py-3 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Publishing Subdomain &amp; QR Code...</span>
                </>
              ) : (
                <>
                  <QrCode className="w-4 h-4" />
                  <span>
                    {isWorkspace
                      ? 'Publish Website Subdomain & Generate QR'
                      : 'Create Website Subdomain & Generate QR'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Generated QR Code Card OR Live Subdomain Preview */}
        <div className="lg:col-span-5 space-y-5">
          {createdResult ? (
            <div
              data-testid="created-shop-qr-card"
              className="bg-white dark:bg-[#181F26] border-2 border-amber-700/40 dark:border-amber-600/40 rounded-2xl overflow-hidden shadow-md"
            >
              <div className="px-5 py-4 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                      {createdResult.shop.displayName} is Live!
                    </div>
                    <div className="text-[11px] text-stone-600 dark:text-stone-400">
                      Scan with any phone camera to open your website directly
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-5 flex flex-col items-center text-center space-y-4">
                <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs">
                  <img
                    src={createdResult.qrDataUrl}
                    alt={`QR code for ${createdResult.subdomainUrl}`}
                    data-testid="generated-subdomain-qr-image"
                    className="w-56 h-56 sm:w-60 sm:h-60 object-contain"
                  />
                </div>

                <div className="w-full p-3 rounded-xl bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Encoded Subdomain URL
                  </div>
                  <div
                    data-testid="created-subdomain-url"
                    className="font-mono-num text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-400 break-all"
                  >
                    {createdResult.subdomainUrl}
                  </div>
                </div>

                <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={downloadingSlug === createdResult.shop.subdomain}
                    onClick={() =>
                      handleDownloadQrPng(createdResult.qrDataUrl, createdResult.shop.subdomain)
                    }
                    data-testid="download-subdomain-qr-btn"
                    className="min-h-[42px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {downloadingSlug === createdResult.shop.subdomain
                        ? 'Preparing PNG...'
                        : 'Download QR (PNG)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyLink(createdResult.subdomainUrl, createdResult.shop.subdomain)
                    }
                    data-testid="copy-subdomain-link-btn"
                    className="min-h-[42px] px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedSlug === createdResult.shop.subdomain ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>

                <a
                  href={createdResult.subdomainUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-800/70 text-xs font-semibold text-stone-700 dark:text-stone-300 inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Visit {createdResult.shop.subdomain}.{rootDomain}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : (
            /* Live Subdomain Preview Card */
            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-600 dark:text-stone-300 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>Live Subdomain Preview</span>
                </span>
                <span className="text-[11px] font-mono-num text-stone-400 truncate max-w-[200px]">
                  {sanitizedSlug ? `${sanitizedSlug}.${rootDomain}` : `your-shop.${rootDomain}`}
                </span>
              </div>

              <div
                className="relative h-24 overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${effectiveBrandColor} 0%, #1C1917 100%)`,
                }}
              />

              <div className="px-5 pb-5 -mt-8 relative space-y-3">
                <div className="w-16 h-16 rounded-2xl border-4 border-white dark:border-[#181F26] bg-white dark:bg-stone-900 shadow-sm flex items-center justify-center overflow-hidden">
                  {effectiveLogo ? (
                    <img
                      src={effectiveLogo}
                      alt="Logo preview"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <Store className="w-7 h-7 text-stone-400" />
                  )}
                </div>

                <div>
                  <h3 className="font-display font-bold text-lg text-stone-900 dark:text-stone-100">
                    {effectiveName.trim() || 'Your Restaurant Name'}
                  </h3>
                  {effectiveOfferings.trim() && (
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-400 mt-0.5">
                      {effectiveOfferings.trim()}
                    </p>
                  )}
                </div>

                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {effectiveDescription.trim() ||
                    'Your restaurant story, specialties, address, and one-tap contact appear cleanly here when guests scan your QR code.'}
                </p>

                <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1.5 text-xs text-stone-500 dark:text-stone-400">
                  {effectiveAddress.trim() && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-400" />
                      <span>{effectiveAddress.trim()}</span>
                    </div>
                  )}
                  {effectiveHours.trim() && (
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                      <span>{effectiveHours.trim()}</span>
                    </div>
                  )}
                  {effectivePhone.trim() && (
                    <div className="flex items-center gap-2 font-mono-num">
                      <Phone className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                      <span>{effectivePhone.trim()}</span>
                    </div>
                  )}
                </div>

                <div className="pt-2 text-[11px] text-stone-400 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>Submit to generate your high-resolution PNG QR code.</span>
                </div>
              </div>
            </div>
          )}

          {/* Workspace Mode: Existing Shop Subdomains List */}
          {isWorkspace && (
            <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Your Active Subdomains ({workspaceShops.length})
                </h3>
              </div>
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {loadingMyShops ? (
                  <div className="p-5 text-xs text-stone-500">Loading your website subdomains...</div>
                ) : workspaceShops.length === 0 ? (
                  <div className="p-5 text-xs text-stone-500 dark:text-stone-400">
                    No custom subdomain registered for this workspace yet. Publish one using the
                    form.
                  </div>
                ) : (
                  workspaceShops.map((shop) => (
                    <div key={shop.id} className="p-4 flex items-center gap-3.5">
                      <img
                        src={shop.qrDataUrl}
                        alt={`QR for ${shop.subdomainUrl}`}
                        className="w-16 h-16 rounded-lg border border-stone-200 bg-white p-1 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                          {shop.displayName}
                        </div>
                        <div className="text-xs font-mono-num text-amber-800 dark:text-amber-400 truncate">
                          {shop.subdomainUrl}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadQrPng(shop.qrDataUrl, shop.subdomain)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold"
                          >
                            <Download className="w-3 h-3" />
                            <span>PNG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyLink(shop.subdomainUrl, shop.subdomain)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                          >
                            {copiedSlug === shop.subdomain ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          <a
                            href={shop.subdomainUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
