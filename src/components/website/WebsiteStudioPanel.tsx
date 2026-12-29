import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Images,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { compressCoverImageFile, compressGalleryImageFile } from '../../lib/image-upload';
import {
  WEBSITE_GALLERY_CATEGORIES,
  buildRestaurantSitemapPath,
  buildRestaurantSitemapUrl,
  buildRestaurantWebsitePath,
  buildRestaurantWebsiteUrl,
  extractGoogleVerificationCode,
  formatWebsiteSlugInput,
  getPublicSiteOrigin,
  getReadableTextOnHex,
  resolveRestaurantFrontImage,
  validateWebsiteSlug,
} from '../../lib/restaurant-website';
import { useAppStore } from '../../store/useAppStore';
import { CustomSelect } from '../ui/CustomSelect';
import { StorefrontWhatsAppSection } from '../whatsapp/StorefrontWhatsAppSection';
import { saveCachedShopBrand } from './ShopBrandLoader';
import type { Tenant, WebsiteGalleryItem } from '../../types/restaurant';

const MAX_GALLERY_PHOTOS = 24;

const INPUT_CLASS =
  'w-full rounded-lg border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-900/70 px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-colors focus:outline-none focus:border-amber-700 dark:focus:border-amber-500 focus:ring-2 focus:ring-amber-700/15 dark:focus:ring-amber-500/20 min-h-[42px]';

const LABEL_CLASS =
  'block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5';

const CARD_CLASS =
  'rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26]';

const BRAND_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Warm Amber', hex: '#B45309' },
  { name: 'Royal Saffron', hex: '#C2410C' },
  { name: 'Terracotta', hex: '#9A3412' },
  { name: 'Burgundy Wine', hex: '#881337' },
  { name: 'Crimson Spice', hex: '#B91C1C' },
  { name: 'Emerald Herb', hex: '#047857' },
  { name: 'Forest Sage', hex: '#166534' },
  { name: 'Deep Teal', hex: '#0F766E' },
  { name: 'Midnight Navy', hex: '#1E3A8A' },
  { name: 'Royal Plum', hex: '#6B21A8' },
  { name: 'Espresso Roast', hex: '#44403C' },
  { name: 'Obsidian Slate', hex: '#18181B' },
];

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function makeGalleryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultCaptionFromFilename(fileName: string): string {
  const stem = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stem || /^(img|pxl|dsc|photo|screenshot|whatsapp)\b/i.test(stem)) {
    return '';
  }
  return stem.slice(0, 80);
}

export function WebsiteStudioPanel({
  tenant,
  sectionFilter = 'all',
}: {
  tenant?: Tenant;
  sectionFilter?: 'all' | 'overview' | 'media' | 'seo';
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const origin = getPublicSiteOrigin();

  const [websiteCopied, setWebsiteCopied] = useState(false);
  const [sitemapCopied, setSitemapCopied] = useState(false);

  // Editable shop link slug (/shop/:slug), website tagline & brand color
  const [websiteSlug, setWebsiteSlug] = useState(tenant?.slug || '');
  const [slugError, setSlugError] = useState('');
  const [tagline, setTagline] = useState(tenant?.tagline || '');
  const [taglineError, setTaglineError] = useState('');
  const [brandColor, setBrandColor] = useState((tenant?.brandColor || '#B45309').toUpperCase());
  const [brandColorError, setBrandColorError] = useState('');

  // Front photo state
  const [coverImageUrl, setCoverImageUrl] = useState(tenant?.coverImageUrl || '');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState('');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Gallery state
  const [galleryItems, setGalleryItems] = useState<WebsiteGalleryItem[]>(
    () => tenant?.socialLinksJson?.websiteGallery || []
  );
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryUploadProgress, setGalleryUploadProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [galleryError, setGalleryError] = useState('');
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // SEO & Google Verification state (Home page only)
  const [metaTitle, setMetaTitle] = useState(tenant?.socialLinksJson?.seo?.metaTitle || '');
  const [metaDescription, setMetaDescription] = useState(
    tenant?.socialLinksJson?.seo?.metaDescription || ''
  );
  const [keywords, setKeywords] = useState(tenant?.socialLinksJson?.seo?.keywords || '');
  const [googleSiteVerification, setGoogleSiteVerification] = useState(
    tenant?.socialLinksJson?.seo?.googleSiteVerification || ''
  );
  const [seoError, setSeoError] = useState('');

  useEffect(() => {
    if (!tenant) return;
    setWebsiteSlug(tenant.slug || '');
    setSlugError('');
    setTagline(tenant.tagline || '');
    setTaglineError('');
    setBrandColor((tenant.brandColor || '#B45309').toUpperCase());
    setBrandColorError('');
    setCoverImageUrl(tenant.coverImageUrl || '');
    setGalleryItems(tenant.socialLinksJson?.websiteGallery || []);
    setMetaTitle(tenant.socialLinksJson?.seo?.metaTitle || '');
    setMetaDescription(tenant.socialLinksJson?.seo?.metaDescription || '');
    setKeywords(tenant.socialLinksJson?.seo?.keywords || '');
    setGoogleSiteVerification(tenant.socialLinksJson?.seo?.googleSiteVerification || '');
  }, [tenant]);

  const patchCachedBootstrapTenant = (updater: (prevTenant: Tenant) => Tenant) => {
    queryClient.setQueriesData<{ tenant?: Tenant }>(
      { queryKey: ['bootstrap'] },
      (prev) => {
        if (!prev?.tenant) return prev;
        return { ...prev, tenant: updater(prev.tenant) };
      }
    );
  };

  const invalidateWebsiteQueries = (skipBootstrapRefetch = false) => {
    if (!skipBootstrapRefetch) {
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
    }
    queryClient.invalidateQueries({ queryKey: ['public-restaurant-site'] });
    queryClient.invalidateQueries({ queryKey: ['qr-menu'] });
  };

  const saveSlugMutation = useMutation({
    mutationFn: (nextSlug: string) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ slug: nextSlug }),
      }),
    onSuccess: (_res, savedSlug) => {
      patchCachedBootstrapTenant((t) => ({ ...t, slug: savedSlug }));
      invalidateWebsiteQueries();
      setSlugError('');
      addToast({
        type: 'success',
        title: 'Website link updated',
      });
    },
    onError: (err: Error) => {
      setSlugError(err.message);
      addToast({ type: 'error', title: 'Could not update link', description: err.message });
    },
  });

  const saveTaglineMutation = useMutation({
    mutationFn: (nextTagline: string) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ tagline: nextTagline }),
      }),
    onSuccess: (_res, savedTagline) => {
      patchCachedBootstrapTenant((t) => ({ ...t, tagline: savedTagline }));
      invalidateWebsiteQueries(true);
      setTaglineError('');
      addToast({
        type: 'success',
        title: 'Tagline saved',
      });
    },
    onError: (err: Error) => {
      setTaglineError(err.message);
      addToast({ type: 'error', title: 'Could not save tagline', description: err.message });
    },
  });

  const saveBrandColorMutation = useMutation({
    mutationFn: (nextColor: string) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ brandColor: nextColor }),
      }),
    onSuccess: (_res, savedColor) => {
      patchCachedBootstrapTenant((t) => ({ ...t, brandColor: savedColor }));
      if (tenant?.slug) {
        saveCachedShopBrand(tenant.slug, {
          name: tenant.name,
          logoUrl: tenant.logoUrl,
          brandColor: savedColor,
        });
      }
      invalidateWebsiteQueries(true);
      setBrandColorError('');
      setBrandColor(savedColor.toUpperCase());
      addToast({
        type: 'success',
        title: 'Brand color saved',
      });
    },
    onError: (err: Error) => {
      setBrandColorError(err.message);
      addToast({ type: 'error', title: 'Could not save brand color', description: err.message });
    },
  });

  const saveCoverMutation = useMutation({
    mutationFn: (nextCoverUrl: string) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ coverImageUrl: nextCoverUrl }),
      }),
    onSuccess: (_res, savedCoverUrl) => {
      patchCachedBootstrapTenant((t) => ({ ...t, coverImageUrl: savedCoverUrl }));
      invalidateWebsiteQueries(true);
      addToast({
        type: 'success',
        title: 'Front photo saved',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not save front photo', description: err.message });
    },
  });

  const saveGalleryMutation = useMutation({
    mutationFn: (items: WebsiteGalleryItem[]) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ websiteGallery: items }),
      }),
    onSuccess: (_res, savedItems) => {
      patchCachedBootstrapTenant((t) => ({
        ...t,
        socialLinksJson: {
          ...(t.socialLinksJson || {}),
          websiteGallery: savedItems,
        },
      }));
      invalidateWebsiteQueries(true);
      addToast({
        type: 'success',
        title: 'Gallery saved',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not save gallery', description: err.message });
    },
  });

  const saveSeoMutation = useMutation({
    mutationFn: (seoPayload: {
      metaTitle: string;
      metaDescription: string;
      keywords: string;
      googleSiteVerification: string;
    }) =>
      apiFetch('/api/settings?light=1', {
        method: 'PATCH',
        body: JSON.stringify({ seo: seoPayload }),
      }),
    onSuccess: (_res, savedSeo) => {
      patchCachedBootstrapTenant((t) => ({
        ...t,
        socialLinksJson: {
          ...(t.socialLinksJson || {}),
          seo: {
            ...(t.socialLinksJson?.seo || {}),
            ...savedSeo,
          },
        },
      }));
      invalidateWebsiteQueries(true);
      setSeoError('');
      addToast({
        type: 'success',
        title: 'SEO settings saved',
      });
    },
    onError: (err: Error) => {
      setSeoError(err.message);
      addToast({ type: 'error', title: 'Could not save SEO settings', description: err.message });
    },
  });

  const extractedVerificationPreview = useMemo(
    () => extractGoogleVerificationCode(googleSiteVerification),
    [googleSiteVerification]
  );

  if (!tenant?.slug) {
    return null;
  }

  const websiteHomeUrl = buildRestaurantWebsiteUrl(tenant.slug, 'home', origin);
  const sitemapPath = buildRestaurantSitemapPath(tenant.slug);
  const sitemapFullUrl = buildRestaurantSitemapUrl(tenant.slug, origin);
  const resolvedFrontPhoto = resolveRestaurantFrontImage(coverImageUrl);
  const hasCustomFrontPhoto = resolveRestaurantFrontImage(coverImageUrl, '') !== '';
  const coverDirty = (coverImageUrl || '') !== (tenant.coverImageUrl || '');
  const galleryDirty =
    JSON.stringify(galleryItems) !==
    JSON.stringify(tenant.socialLinksJson?.websiteGallery || []);

  async function handleCopyText(text: string, which: 'website' | 'sitemap') {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'website') {
        setWebsiteCopied(true);
        addToast({ type: 'success', title: 'Website link copied' });
        window.setTimeout(() => setWebsiteCopied(false), 2200);
      } else {
        setSitemapCopied(true);
        addToast({ type: 'success', title: 'Sitemap URL copied' });
        window.setTimeout(() => setSitemapCopied(false), 2200);
      }
    } catch {
      addToast({ type: 'info', title: text });
    }
  }

  async function handleCoverFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCoverError('');
    setUploadingCover(true);
    try {
      const compressed = await compressCoverImageFile(file);
      setCoverImageUrl(compressed);
      addToast({
        type: 'info',
        title: 'Front photo ready',
        description: 'Click Save Photo to publish it.',
      });
    } catch (err: unknown) {
      setCoverError(err instanceof Error ? err.message : 'Could not process the selected photo.');
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleGalleryFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_GALLERY_PHOTOS - galleryItems.length;
    if (remainingSlots <= 0) {
      setGalleryError(`Maximum of ${MAX_GALLERY_PHOTOS} gallery photos reached.`);
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    setGalleryError('');
    setUploadingGallery(true);
    setGalleryUploadProgress({
      current: 1,
      total: toProcess.length,
      fileName: toProcess[0].name,
    });
    const added: WebsiteGalleryItem[] = [];
    const failures: string[] = [];

    try {
      for (let i = 0; i < toProcess.length; i++) {
        const file = toProcess[i];
        setGalleryUploadProgress({
          current: i + 1,
          total: toProcess.length,
          fileName: file.name,
        });
        await new Promise((r) => window.setTimeout(r, 0));
        try {
          const url = await compressGalleryImageFile(file);
          const item: WebsiteGalleryItem = {
            id: makeGalleryId(),
            url,
            caption: defaultCaptionFromFilename(file.name),
            category: 'Ambience',
          };
          added.push(item);
          setGalleryItems((prev) =>
            prev.length < MAX_GALLERY_PHOTOS ? [...prev, item] : prev
          );
        } catch (err: unknown) {
          failures.push(
            `${file.name}: ${err instanceof Error ? err.message : 'Failed to compress'}`
          );
        }
      }

      if (added.length > 0) {
        addToast({
          type: 'info',
          title: `${added.length} photo${added.length === 1 ? '' : 's'} ready`,
          description: 'Click Save Gallery to publish your photos.',
        });
      }

      if (files.length > remainingSlots) {
        failures.push(`Only the first ${remainingSlots} photos fit the ${MAX_GALLERY_PHOTOS}-photo limit.`);
      }
      if (failures.length > 0) {
        setGalleryError(failures[0]);
      }
    } finally {
      setUploadingGallery(false);
      setGalleryUploadProgress(null);
    }
  }

  function updateGalleryItem(id: string, patch: Partial<WebsiteGalleryItem>) {
    setGalleryItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function moveGalleryItem(index: number, direction: -1 | 1) {
    setGalleryItems((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function removeGalleryItem(id: string) {
    setGalleryItems((prev) => prev.filter((item) => item.id !== id));
  }

  function handleSaveSeoSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSeoError('');

    const validatedVerification = extractGoogleVerificationCode(googleSiteVerification);
    if (validatedVerification === null) {
      setSeoError(
        'Enter a valid Google Search Console code or paste the full verification meta tag.'
      );
      return;
    }

    setGoogleSiteVerification(validatedVerification);

    saveSeoMutation.mutate({
      metaTitle: metaTitle.trim(),
      metaDescription: metaDescription.trim(),
      keywords: keywords.trim(),
      googleSiteVerification: validatedVerification,
    });
  }

  const showOverview = sectionFilter === 'all' || sectionFilter === 'overview';
  const showMedia = sectionFilter === 'all' || sectionFilter === 'media';
  const showSeo = sectionFilter === 'all' || sectionFilter === 'seo';

  return (
    <div className="space-y-6">
      {/* 1. Live Address & Custom Link */}
      {showOverview && (
        <section
          id="website-overview-section"
          data-testid="storefront-website-card"
          className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
        >
          <div className="lg:pt-1 space-y-0.5">
            <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100">
              Live address
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Automatically synced with your menu and restaurant details.
            </p>
          </div>

          <div className={`${CARD_CLASS} p-5 sm:p-6 space-y-5`}>
            {/* Current Live URL Strip */}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50/90 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 px-3 py-2">
              <Link
                to={buildRestaurantWebsitePath(tenant.slug, 'home')}
                data-testid="storefront-website-url"
                className="font-mono-num text-xs font-medium text-stone-800 dark:text-stone-200 hover:text-amber-700 dark:hover:text-amber-400 truncate transition-colors"
              >
                {websiteHomeUrl}
              </Link>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="storefront-copy-website-btn"
                  onClick={() => handleCopyText(websiteHomeUrl, 'website')}
                  aria-label="Copy website link"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors min-h-[30px]"
                >
                  {websiteCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-stone-400" />
                      <span className="hidden sm:inline">Copy</span>
                    </>
                  )}
                </button>

                <Link
                  to={buildRestaurantWebsitePath(tenant.slug, 'home')}
                  data-testid="storefront-open-website-btn"
                  aria-label="Open live website"
                  title="Open website"
                  className="inline-flex items-center justify-center p-1.5 rounded-md text-stone-500 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors min-w-[30px] min-h-[30px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Custom Slug Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSlugError('');
                const check = validateWebsiteSlug(websiteSlug);
                if (!check.ok) {
                  setSlugError(check.error || 'Invalid website link slug.');
                  return;
                }
                setWebsiteSlug(check.slug);
                saveSlugMutation.mutate(check.slug);
              }}
              className="space-y-1.5"
            >
              <label htmlFor="studio-website-slug" className={LABEL_CLASS}>
                Custom link
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1 flex items-center rounded-lg border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-900/70 overflow-hidden transition-colors focus-within:border-amber-700 dark:focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-700/15 min-h-[42px]">
                  <span className="pl-3.5 pr-2 py-2.5 text-xs font-mono-num text-stone-400 dark:text-stone-500 bg-stone-50/80 dark:bg-stone-900 border-r border-stone-200/80 dark:border-stone-800 shrink-0 select-none">
                    /shop/
                  </span>
                  <input
                    id="studio-website-slug"
                    data-testid="studio-website-slug-input"
                    type="text"
                    value={websiteSlug}
                    onChange={(e) => {
                      setSlugError('');
                      setWebsiteSlug(formatWebsiteSlugInput(e.target.value));
                    }}
                    placeholder="your-restaurant-name"
                    className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm font-mono-num text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="save-website-slug-btn"
                  disabled={saveSlugMutation.isPending || websiteSlug === tenant.slug}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {saveSlugMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{saveSlugMutation.isPending ? 'Saving...' : 'Update Link'}</span>
                </button>
              </div>
              {slugError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{slugError}</p>
              )}
            </form>

            {/* Website Tagline Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTaglineError('');
                saveTaglineMutation.mutate(tagline.trim());
              }}
              className="pt-4 border-t border-stone-100 dark:border-stone-800/80 space-y-1.5"
            >
              <label htmlFor="website-tagline-input" className={LABEL_CLASS}>
                Tagline
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  id="website-tagline-input"
                  data-testid="website-tagline-input"
                  type="text"
                  maxLength={180}
                  value={tagline}
                  onChange={(e) => {
                    setTaglineError('');
                    setTagline(e.target.value);
                  }}
                  placeholder="e.g. Authentic Bengali Kitchen"
                  className={`${INPUT_CLASS} flex-1 min-w-0`}
                />
                <button
                  type="submit"
                  data-testid="save-website-tagline-btn"
                  disabled={
                    saveTaglineMutation.isPending ||
                    tagline.trim() === (tenant.tagline || '').trim()
                  }
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {saveTaglineMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>{saveTaglineMutation.isPending ? 'Saving...' : 'Save Tagline'}</span>
                </button>
              </div>
              {taglineError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{taglineError}</p>
              )}
            </form>
          </div>
        </section>
      )}

      {showOverview && (
        <>
          <hr className="border-stone-200/70 dark:border-stone-800/70" />
          <section
            id="website-brand-color-section"
            data-testid="website-brand-color-card"
            className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
          >
            <div className="lg:pt-1 space-y-0.5">
              <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100">
                Brand color
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Accent theme applied to buttons, highlights, and links across your website.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = brandColor.trim().toUpperCase();
                const withHash = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
                if (!HEX_COLOR_PATTERN.test(withHash)) {
                  setBrandColorError('Enter a valid 6-digit hex color (e.g. #B45309).');
                  return;
                }
                setBrandColorError('');
                setBrandColor(withHash);
                saveBrandColorMutation.mutate(withHash);
              }}
              className={`${CARD_CLASS} p-5 sm:p-6 space-y-5`}
            >
              {/* Curated Hospitality Swatches */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={LABEL_CLASS + ' mb-0'}>Curated palettes</span>
                  {(() => {
                    const matched = BRAND_COLOR_PRESETS.find(
                      (p) => p.hex.toUpperCase() === brandColor.trim().toUpperCase()
                    );
                    return matched ? (
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        {matched.name}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                        Custom
                      </span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-2">
                  {BRAND_COLOR_PRESETS.map((preset) => {
                    const isSelected = brandColor.trim().toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        aria-label={`${preset.name} (${preset.hex})`}
                        aria-pressed={isSelected}
                        title={`${preset.name} · ${preset.hex}`}
                        onClick={() => {
                          setBrandColor(preset.hex.toUpperCase());
                          setBrandColorError('');
                        }}
                        className={`relative h-9 w-full rounded-lg border transition-all flex items-center justify-center cursor-pointer ${
                          isSelected
                            ? 'border-stone-900 dark:border-white ring-2 ring-offset-2 ring-stone-900/20 dark:ring-white/30 dark:ring-offset-[#181F26] scale-[1.03]'
                            : 'border-black/10 dark:border-white/10 hover:scale-[1.04]'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {isSelected && (
                          <Check
                            className="w-4 h-4 drop-shadow-sm"
                            style={{ color: getReadableTextOnHex(preset.hex) }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Picker + Hex Input + Save */}
              <div className="pt-4 border-t border-stone-100 dark:border-stone-800/80 space-y-2">
                <label htmlFor="website-brand-color-hex" className={LABEL_CLASS}>
                  Custom color
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <label
                      htmlFor="website-brand-color-picker"
                      className="relative h-[42px] w-12 rounded-lg border border-stone-200 dark:border-stone-700 overflow-hidden cursor-pointer shrink-0 shadow-xs"
                      style={{
                        backgroundColor: HEX_COLOR_PATTERN.test(brandColor.trim())
                          ? brandColor.trim()
                          : tenant.brandColor || '#B45309',
                      }}
                      title="Open color picker"
                    >
                      <input
                        id="website-brand-color-picker"
                        type="color"
                        aria-label="Pick custom brand color"
                        value={
                          HEX_COLOR_PATTERN.test(brandColor.trim())
                            ? brandColor.trim()
                            : tenant.brandColor || '#B45309'
                        }
                        onChange={(e) => {
                          setBrandColor(e.target.value.toUpperCase());
                          setBrandColorError('');
                        }}
                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <input
                      id="website-brand-color-hex"
                      data-testid="website-brand-color-input"
                      type="text"
                      maxLength={7}
                      value={brandColor}
                      onChange={(e) => {
                        setBrandColorError('');
                        setBrandColor(e.target.value.toUpperCase());
                      }}
                      placeholder="#B45309"
                      className={`${INPUT_CLASS} font-mono-num uppercase flex-1 min-w-0`}
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {brandColor.trim().toUpperCase() !==
                      (tenant.brandColor || '#B45309').toUpperCase() && (
                      <button
                        type="button"
                        disabled={saveBrandColorMutation.isPending}
                        onClick={() => {
                          setBrandColor((tenant.brandColor || '#B45309').toUpperCase());
                          setBrandColorError('');
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="submit"
                      data-testid="save-website-brand-color-btn"
                      disabled={
                        saveBrandColorMutation.isPending ||
                        brandColor.trim().toUpperCase() ===
                          (tenant.brandColor || '#B45309').toUpperCase()
                      }
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity disabled:opacity-40 whitespace-nowrap"
                    >
                      {saveBrandColorMutation.isPending && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {saveBrandColorMutation.isPending ? 'Saving...' : 'Save Color'}
                      </span>
                    </button>
                  </div>
                </div>
                {brandColorError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {brandColorError}
                  </p>
                )}
              </div>

              {/* Compact Live Website Preview */}
              {(() => {
                const previewHex = HEX_COLOR_PATTERN.test(brandColor.trim())
                  ? brandColor.trim()
                  : tenant.brandColor || '#B45309';
                return (
                  <div className="pt-4 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      Live preview
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className="px-2.5 py-1 rounded-md text-xs font-semibold border"
                        style={{
                          color: previewHex,
                          borderColor: `${previewHex}33`,
                          backgroundColor: `${previewHex}12`,
                        }}
                      >
                        {tenant.name}
                      </span>
                      <span
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs"
                        style={{
                          backgroundColor: previewHex,
                          color: getReadableTextOnHex(previewHex),
                        }}
                      >
                        Order Now
                      </span>
                    </div>
                  </div>
                );
              })()}
            </form>
          </section>

          <hr className="border-stone-200/70 dark:border-stone-800/70" />
          <StorefrontWhatsAppSection tenant={tenant} />
        </>
      )}

      {showOverview && showMedia && (
        <hr className="border-stone-200/70 dark:border-stone-800/70" />
      )}

      {/* 2. Front Photo */}
      {showMedia && (
        <section
          id="website-front-photo-section"
          data-testid="website-front-photo-card"
          className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
        >
          <div className="lg:pt-1 space-y-0.5">
            <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100">
              Front photo
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Main hero image used across your pages and link previews.
            </p>
          </div>

          <div className={`${CARD_CLASS} p-5 sm:p-6 space-y-4`}>
            <div className="relative w-full rounded-xl overflow-hidden border border-stone-200/80 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 flex items-center justify-center min-h-[180px]">
              <img
                src={resolvedFrontPhoto}
                alt={`${tenant.name} website front photograph preview`}
                data-testid="website-front-photo-preview"
                className="w-full h-auto max-h-[300px] object-contain block"
              />
              {(uploadingCover || saveCoverMutation.isPending) && (
                <div
                  data-testid="front-photo-uploading-overlay"
                  className="absolute inset-0 bg-stone-950/55 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-white px-4 text-center"
                >
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                  <span className="text-xs font-medium">
                    {uploadingCover ? 'Uploading & optimizing photo...' : 'Saving photo...'}
                  </span>
                </div>
              )}
            </div>

            {uploadingCover && (
              <div
                data-testid="front-photo-upload-status"
                className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 flex items-center gap-2.5"
              >
                <Loader2 className="w-4 h-4 animate-spin text-amber-700 dark:text-amber-400 shrink-0" />
                <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                  Image uploading &amp; optimizing for fast loading...
                </p>
              </div>
            )}

            <input
              ref={coverInputRef}
              id="website-front-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleCoverFileChange}
              className="sr-only"
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {coverDirty ? (
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Unsaved photo change
                  </span>
                ) : hasCustomFrontPhoto ? (
                  'Shown in its original aspect ratio · JPG, PNG, or WEBP'
                ) : (
                  'Using default photo · JPG, PNG, or WEBP'
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="upload-front-photo-btn"
                  disabled={uploadingCover || saveCoverMutation.isPending}
                  onClick={() => coverInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {uploadingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )}
                  <span>
                    {uploadingCover
                      ? 'Uploading...'
                      : hasCustomFrontPhoto
                        ? 'Replace'
                        : 'Upload Photo'}
                  </span>
                </button>

                {hasCustomFrontPhoto && (
                  <button
                    type="button"
                    data-testid="reset-front-photo-btn"
                    disabled={uploadingCover || saveCoverMutation.isPending}
                    onClick={() => {
                      setCoverImageUrl('');
                      setCoverError('');
                    }}
                    className="min-h-[38px] px-3 py-2 rounded-lg text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Default</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="save-front-photo-btn"
                  disabled={saveCoverMutation.isPending || uploadingCover || !coverDirty}
                  onClick={() => saveCoverMutation.mutate(coverImageUrl)}
                  className="min-h-[38px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
                >
                  {saveCoverMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  <span>{saveCoverMutation.isPending ? 'Saving...' : 'Save Front Photo'}</span>
                </button>
              </div>
            </div>

            {coverError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{coverError}</p>
            )}
          </div>
        </section>
      )}

      {showMedia && <hr className="border-stone-200/70 dark:border-stone-800/70" />}

      {/* 3. Photo Gallery */}
      {showMedia && (
        <section
          id="website-gallery-section"
          data-testid="website-gallery-manager"
          className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
        >
          <div className="lg:pt-1 space-y-0.5">
            <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>Photo gallery</span>
              <span className="font-mono-num text-xs font-normal text-stone-400 dark:text-stone-500">
                {galleryItems.length}/{MAX_GALLERY_PHOTOS}
              </span>
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Ambience, dishes, and kitchen photos shown on your Gallery page.
            </p>
          </div>

          <div className={`${CARD_CLASS} p-5 sm:p-6 space-y-5`}>
            <input
              ref={galleryInputRef}
              id="website-gallery-input"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleGalleryFilesChange}
              className="sr-only"
            />

            {galleryItems.length > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  <span className="font-mono-num font-medium text-stone-700 dark:text-stone-200">
                    {galleryItems.length}
                  </span>{' '}
                  of <span className="font-mono-num">{MAX_GALLERY_PHOTOS}</span> photos
                </span>
                <button
                  type="button"
                  data-testid="upload-gallery-photos-btn"
                  disabled={
                    uploadingGallery ||
                    saveGalleryMutation.isPending ||
                    galleryItems.length >= MAX_GALLERY_PHOTOS
                  }
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  {uploadingGallery ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )}
                  <span>{uploadingGallery ? 'Uploading...' : 'Add Photos'}</span>
                </button>
              </div>
            )}

            {uploadingGallery && galleryUploadProgress && (
              <div
                data-testid="gallery-upload-progress"
                className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0 font-medium text-amber-900 dark:text-amber-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-amber-400 shrink-0" />
                    <span className="truncate">
                      Uploading {galleryUploadProgress.current} of {galleryUploadProgress.total}
                      {galleryUploadProgress.fileName
                        ? ` · ${galleryUploadProgress.fileName}`
                        : ''}
                    </span>
                  </div>
                  <span className="font-mono-num font-medium text-amber-800 dark:text-amber-300 shrink-0">
                    {Math.round(
                      (galleryUploadProgress.current / galleryUploadProgress.total) * 100
                    )}
                    %
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-amber-200/80 dark:bg-amber-900/50 overflow-hidden">
                  <div
                    className="h-full bg-amber-700 dark:bg-amber-500 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (galleryUploadProgress.current / galleryUploadProgress.total) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {galleryError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{galleryError}</p>
            )}

            {galleryItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700/80 bg-stone-50/50 dark:bg-stone-900/30 py-9 px-5 text-center space-y-3">
                <div className="mx-auto w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400 dark:text-stone-500">
                  <Images className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                    No gallery photos yet
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Upload multiple JPG, PNG, or WEBP photos (up to {MAX_GALLERY_PHOTOS}).
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="upload-gallery-photos-btn"
                  disabled={uploadingGallery || saveGalleryMutation.isPending}
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[38px] px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45"
                >
                  <Upload className="w-3.5 h-3.5 text-stone-400" />
                  <span>Add Photos</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {galleryItems.map((item, idx) => (
                  <div
                    key={item.id}
                    data-testid={`gallery-manager-item-${idx}`}
                    className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-900/40 overflow-hidden flex flex-col"
                  >
                    <div className="relative bg-stone-100/80 dark:bg-stone-900 overflow-hidden flex items-center justify-center">
                      <img
                        src={item.url}
                        alt={item.caption || `Gallery photo ${idx + 1}`}
                        className="w-full h-auto max-h-[220px] object-contain block"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-stone-950/70 text-white font-mono-num text-[11px] font-medium">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>

                    <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                      <div className="space-y-2">
                        <input
                          type="text"
                          aria-label={`Caption for gallery photo ${idx + 1}`}
                          value={item.caption}
                          maxLength={140}
                          onChange={(e) => updateGalleryItem(item.id, { caption: e.target.value })}
                          placeholder="Caption (optional)"
                          className="w-full rounded-lg border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-stone-950 px-3 py-2 text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-700 dark:focus:border-amber-500 min-h-[34px]"
                        />
                        <CustomSelect
                          ariaLabel={`Category for gallery photo ${idx + 1}`}
                          size="sm"
                          value={item.category || 'Ambience'}
                          onChange={(val) => updateGalleryItem(item.id, { category: val })}
                          triggerClassName="!bg-white dark:!bg-stone-950 !border-stone-200 dark:!border-stone-700/80"
                          options={WEBSITE_GALLERY_CATEGORIES.map((cat) => ({
                            value: cat,
                            label: cat,
                          }))}
                        />
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-stone-200/70 dark:border-stone-800/80">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Move photo ${idx + 1} earlier`}
                            disabled={idx === 0}
                            onClick={() => moveGalleryItem(idx, -1)}
                            className="w-8 h-8 rounded-lg hover:bg-stone-200/70 dark:hover:bg-stone-800 inline-flex items-center justify-center text-stone-500 dark:text-stone-400 transition-colors disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move photo ${idx + 1} later`}
                            disabled={idx === galleryItems.length - 1}
                            onClick={() => moveGalleryItem(idx, 1)}
                            className="w-8 h-8 rounded-lg hover:bg-stone-200/70 dark:hover:bg-stone-800 inline-flex items-center justify-center text-stone-500 dark:text-stone-400 transition-colors disabled:opacity-30"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          aria-label={`Remove gallery photo ${idx + 1}`}
                          title="Remove photo"
                          onClick={() => removeGalleryItem(item.id)}
                          className="w-8 h-8 rounded-lg text-stone-400 dark:text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Save Gallery Footer */}
            <div className="pt-4 border-t border-stone-100 dark:border-stone-800/80 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                {galleryDirty ? (
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Unsaved gallery changes
                  </span>
                ) : (
                  <span>Gallery is up to date</span>
                )}
              </div>

              <button
                type="button"
                data-testid="save-gallery-btn"
                disabled={saveGalleryMutation.isPending || uploadingGallery || !galleryDirty}
                onClick={() => saveGalleryMutation.mutate(galleryItems)}
                className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {saveGalleryMutation.isPending && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                )}
                <span>{saveGalleryMutation.isPending ? 'Saving...' : 'Save Gallery'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {showMedia && showSeo && (
        <hr className="border-stone-200/70 dark:border-stone-800/70" />
      )}

      {/* 4. Search & SEO */}
      {showSeo && (
        <section
          id="website-seo-section"
          data-testid="website-seo-card"
          className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] gap-3 lg:gap-8 items-start scroll-mt-24"
        >
          <div className="lg:pt-1 space-y-0.5">
            <h2 className="text-sm font-medium text-stone-900 dark:text-stone-100">
              Search &amp; SEO
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              XML sitemap, Google verification, and Home page search tags.
            </p>
          </div>

          <div className={`${CARD_CLASS} p-5 sm:p-6 space-y-5`}>
            {/* Sitemap Row (single flat hairline strip, zero nested card stacks) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  XML sitemap
                </span>
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Auto-updated
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50/90 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 px-3 py-2">
                <a
                  href={sitemapPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="website-sitemap-url"
                  className="font-mono-num text-xs text-stone-700 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-400 truncate transition-colors"
                >
                  {sitemapFullUrl}
                </a>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid="copy-sitemap-btn"
                    onClick={() => handleCopyText(sitemapFullUrl, 'sitemap')}
                    aria-label="Copy sitemap URL"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors min-h-[30px]"
                  >
                    {sitemapCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-stone-400" />
                        <span className="hidden sm:inline">Copy</span>
                      </>
                    )}
                  </button>
                  <a
                    href={sitemapPath}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="open-sitemap-btn"
                    aria-label="Open XML sitemap"
                    title="Open XML"
                    className="inline-flex items-center justify-center p-1.5 rounded-md text-stone-500 dark:text-stone-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors min-w-[30px] min-h-[30px]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Verification + Home SEO Form */}
            <form onSubmit={handleSaveSeoSubmit} className="space-y-4 pt-4 border-t border-stone-100 dark:border-stone-800/80">
              <div>
                <label htmlFor="seo-google-verification" className={LABEL_CLASS}>
                  Google Search Console tag <span className="font-normal text-stone-400">(optional)</span>
                </label>
                <input
                  id="seo-google-verification"
                  data-testid="seo-google-verification-input"
                  type="text"
                  value={googleSiteVerification}
                  onChange={(e) => setGoogleSiteVerification(e.target.value)}
                  placeholder='Code or <meta name="google-site-verification" ... />'
                  className={`${INPUT_CLASS} font-mono-num text-xs`}
                />
                {googleSiteVerification.trim() && extractedVerificationPreview && (
                  <p className="mt-1 text-[11px] font-mono-num text-emerald-700 dark:text-emerald-400 truncate">
                    Token: {extractedVerificationPreview}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="seo-meta-title" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Home meta title
                    </label>
                    <span className="font-mono-num text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                      {metaTitle.length}/60
                    </span>
                  </div>
                  <input
                    id="seo-meta-title"
                    data-testid="seo-meta-title-input"
                    type="text"
                    maxLength={120}
                    value={metaTitle}
                    onChange={(e) => setMetaTitle(e.target.value)}
                    placeholder={`${tenant.name}${tenant.tagline ? ` — ${tenant.tagline}` : ''}`}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="seo-meta-description" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Home meta description
                    </label>
                    <span className="font-mono-num text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                      {metaDescription.length}/160
                    </span>
                  </div>
                  <textarea
                    id="seo-meta-description"
                    data-testid="seo-meta-description-input"
                    rows={2}
                    maxLength={320}
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    placeholder={`Discover ${tenant.name} — live menu, photo gallery, hours, and contact.`}
                    className={`${INPUT_CLASS} resize-none leading-relaxed`}
                  />
                </div>

                <div>
                  <label htmlFor="seo-keywords" className={LABEL_CLASS}>
                    Keywords <span className="font-normal text-stone-400">(comma separated)</span>
                  </label>
                  <input
                    id="seo-keywords"
                    data-testid="seo-keywords-input"
                    type="text"
                    maxLength={300}
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder={`${tenant.name}, restaurant, live menu`}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {seoError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{seoError}</p>
              )}

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  Other pages generate SEO tags automatically.
                </span>
                <button
                  type="submit"
                  data-testid="save-seo-btn"
                  disabled={saveSeoMutation.isPending}
                  className="w-full sm:w-auto min-h-[40px] px-5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {saveSeoMutation.isPending && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  )}
                  <span>{saveSeoMutation.isPending ? 'Saving...' : 'Save SEO Settings'}</span>
                </button>
              </div>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
