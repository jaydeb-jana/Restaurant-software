import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Images,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { compressCoverImageFile, compressGalleryImageFile } from '../../lib/image-upload';
import {
  WEBSITE_GALLERY_CATEGORIES,
  WEBSITE_PAGES,
  buildRestaurantSitemapPath,
  buildRestaurantSitemapUrl,
  buildRestaurantWebsitePath,
  buildRestaurantWebsiteUrl,
  extractGoogleVerificationCode,
  resolveRestaurantFrontImage,
} from '../../lib/restaurant-website';
import { useAppStore } from '../../store/useAppStore';
import type { Tenant, WebsiteGalleryItem } from '../../types/restaurant';

const MAX_GALLERY_PHOTOS = 24;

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

export function WebsiteStudioPanel({ tenant }: { tenant?: Tenant }) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const [websiteCopied, setWebsiteCopied] = useState(false);
  const [sitemapCopied, setSitemapCopied] = useState(false);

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
  const [galleryError, setGalleryError] = useState('');
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // SEO & Google Verification state (Title, Description & Keywords apply to Home page only)
  const [metaTitle, setMetaTitle] = useState(tenant?.socialLinksJson?.seo?.metaTitle || '');
  const [metaDescription, setMetaDescription] = useState(
    tenant?.socialLinksJson?.seo?.metaDescription || ''
  );
  const [keywords, setKeywords] = useState(tenant?.socialLinksJson?.seo?.keywords || '');
  const [googleSiteVerification, setGoogleSiteVerification] = useState(
    tenant?.socialLinksJson?.seo?.googleSiteVerification || ''
  );
  const [seoError, setSeoError] = useState('');

  // Sync local form states when tenant updates from backend
  useEffect(() => {
    if (!tenant) return;
    setCoverImageUrl(tenant.coverImageUrl || '');
    setGalleryItems(tenant.socialLinksJson?.websiteGallery || []);
    setMetaTitle(tenant.socialLinksJson?.seo?.metaTitle || '');
    setMetaDescription(tenant.socialLinksJson?.seo?.metaDescription || '');
    setKeywords(tenant.socialLinksJson?.seo?.keywords || '');
    setGoogleSiteVerification(tenant.socialLinksJson?.seo?.googleSiteVerification || '');
  }, [tenant]);

  const invalidateWebsiteQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
    queryClient.invalidateQueries({ queryKey: ['public-restaurant-site'] });
    queryClient.invalidateQueries({ queryKey: ['qr-menu'] });
  };

  const saveCoverMutation = useMutation({
    mutationFn: (nextCoverUrl: string) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ coverImageUrl: nextCoverUrl }),
      }),
    onSuccess: () => {
      invalidateWebsiteQueries();
      addToast({
        type: 'success',
        title: 'Website front photo updated everywhere',
        description: 'Home, Menu, Story, Privacy, and social previews now show your new photo.',
      });
    },
    onError: (err: Error) => {
      addToast({ type: 'error', title: 'Could not save front photo', description: err.message });
    },
  });

  const saveGalleryMutation = useMutation({
    mutationFn: (items: WebsiteGalleryItem[]) =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ websiteGallery: items }),
      }),
    onSuccess: () => {
      invalidateWebsiteQueries();
      addToast({
        type: 'success',
        title: 'Website photo gallery saved',
        description: 'Your live Gallery page is updated for visitors.',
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
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ seo: seoPayload }),
      }),
    onSuccess: () => {
      invalidateWebsiteQueries();
      setSeoError('');
      addToast({
        type: 'success',
        title: 'Home SEO & Google Verification saved',
        description: 'Your Home SEO tags and Google verification code are now live.',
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
        description: 'Click Save Front Photo to publish it across your website.',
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
    const added: WebsiteGalleryItem[] = [];
    const failures: string[] = [];

    try {
      for (const file of toProcess) {
        try {
          const url = await compressGalleryImageFile(file);
          added.push({
            id: makeGalleryId(),
            url,
            caption: defaultCaptionFromFilename(file.name),
            category: 'Ambience',
          });
        } catch (err: unknown) {
          failures.push(
            `${file.name}: ${err instanceof Error ? err.message : 'Failed to compress'}`
          );
        }
      }

      if (added.length > 0) {
        setGalleryItems((prev) => [...prev, ...added].slice(0, MAX_GALLERY_PHOTOS));
        addToast({
          type: 'info',
          title: `${added.length} photo${added.length === 1 ? '' : 's'} added to gallery`,
          description: 'Review captions or categories, then click Save Gallery.',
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
        'Enter a valid Google Search Console verification code or paste the full <meta name="google-site-verification" ...> tag.'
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

  return (
    <div className="space-y-6 max-w-5xl">
      {/* 1. Live 6-Page Restaurant Website Overview */}
      <section
        data-testid="storefront-website-card"
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Live 6-Page Restaurant Website
              </h2>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Automatically generated and synced from your Storefront details, live menu, photo
              gallery, and SEO settings — fully responsive across mobile and desktop.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="storefront-copy-website-btn"
              onClick={() => handleCopyText(websiteHomeUrl, 'website')}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {websiteCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <Link
              to={buildRestaurantWebsitePath(tenant.slug, 'home')}
              data-testid="storefront-open-website-btn"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Open Website</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </Link>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <Link
            to={buildRestaurantWebsitePath(tenant.slug, 'home')}
            data-testid="storefront-website-url"
            className="font-mono-num text-xs font-semibold text-amber-800 dark:text-amber-400 hover:underline truncate"
          >
            {websiteHomeUrl}
          </Link>
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
            6 Pages Live
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
          <span className="text-stone-500 dark:text-stone-400 font-medium">Pages:</span>
          {WEBSITE_PAGES.map((page) => (
            <Link
              key={page.key}
              to={buildRestaurantWebsitePath(tenant.slug, page.key)}
              data-testid={`storefront-website-page-${page.key}`}
              className="font-semibold text-stone-700 dark:text-stone-200 hover:text-amber-700 dark:hover:text-amber-400 hover:underline transition-colors whitespace-nowrap"
            >
              {page.label}
            </Link>
          ))}
        </div>
      </section>

      {/* 2. Primary Website Front Photo (Updates Hero & Everywhere Used) */}
      <section
        data-testid="website-front-photo-card"
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Website Front Photo
              </h2>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed max-w-2xl">
              Upload your main restaurant hero photograph once — it automatically updates everywhere
              this image appears across your Home hero, Craft feature, Menu header, Our Story,
              Privacy Policy, and Google/social link previews.
            </p>
          </div>
          {coverDirty && (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
              Unsaved change
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5">
            <div className="w-full rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-stone-900 flex items-center justify-center">
              <img
                src={resolvedFrontPhoto}
                alt={`${tenant.name} website front photograph preview`}
                data-testid="website-front-photo-preview"
                className="w-full h-auto max-h-[300px] object-contain block"
              />
            </div>
            <p className="mt-2 text-[11px] text-stone-500 dark:text-stone-400">
              {hasCustomFrontPhoto
                ? 'Stored & displayed in your photo’s exact original aspect ratio without cropping.'
                : 'Showing default hospitality spread until you upload your own photo.'}
            </p>
          </div>

          <div className="md:col-span-7 flex flex-col justify-between gap-4">
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-2">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                Synced automatically to 6 placements
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Home Page Hero · Kitchen Craft Feature · Menu Banner · Our Story Lead · Privacy
                Policy Header · Social &amp; SEO Share Card. Supports JPG, PNG, or WEBP
                (auto-optimized for fast loading).
              </p>
            </div>

            <input
              ref={coverInputRef}
              id="website-front-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleCoverFileChange}
              className="sr-only"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="upload-front-photo-btn"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {uploadingCover
                    ? 'Optimizing photo...'
                    : hasCustomFrontPhoto
                      ? 'Replace Front Photo'
                      : 'Upload Front Photo'}
                </span>
              </button>

              {hasCustomFrontPhoto && (
                <button
                  type="button"
                  data-testid="reset-front-photo-btn"
                  onClick={() => {
                    setCoverImageUrl('');
                    setCoverError('');
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-medium text-stone-600 dark:text-stone-300 inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Use Default</span>
                </button>
              )}

              <button
                type="button"
                data-testid="save-front-photo-btn"
                disabled={saveCoverMutation.isPending || uploadingCover || !coverDirty}
                onClick={() => saveCoverMutation.mutate(coverImageUrl)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>{saveCoverMutation.isPending ? 'Saving...' : 'Save Front Photo'}</span>
              </button>
            </div>

            {coverError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">{coverError}</p>
            )}
          </div>
        </div>
      </section>

      {/* 3. Website Photo Gallery Manager */}
      <section
        data-testid="website-gallery-manager"
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Images className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Website Photo Gallery
              </h2>
              <span className="font-mono-num text-xs text-stone-500 dark:text-stone-400">
                ({galleryItems.length}/{MAX_GALLERY_PHOTOS})
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed max-w-2xl">
              Upload multiple restaurant photos — dining room ambience, signature dishes, kitchen
              craft, and celebrations. Guests browse them in a full-screen lightbox on your
              dedicated Gallery page.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={buildRestaurantWebsitePath(tenant.slug, 'gallery')}
              data-testid="open-live-gallery-btn"
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>View Live Gallery</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </Link>

            <input
              ref={galleryInputRef}
              id="website-gallery-input"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleGalleryFilesChange}
              className="sr-only"
            />

            <button
              type="button"
              data-testid="upload-gallery-photos-btn"
              disabled={uploadingGallery || galleryItems.length >= MAX_GALLERY_PHOTOS}
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-amber-700/30 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>{uploadingGallery ? 'Processing photos...' : 'Add Photos'}</span>
            </button>

            <button
              type="button"
              data-testid="save-gallery-btn"
              disabled={saveGalleryMutation.isPending || uploadingGallery || !galleryDirty}
              onClick={() => saveGalleryMutation.mutate(galleryItems)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>{saveGalleryMutation.isPending ? 'Saving...' : 'Save Gallery'}</span>
            </button>
          </div>
        </div>

        {galleryError && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">{galleryError}</p>
        )}

        {galleryItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/40 p-8 text-center space-y-3">
            <div className="mx-auto w-11 h-11 rounded-xl bg-stone-200/70 dark:bg-stone-800 flex items-center justify-center text-stone-500 dark:text-stone-400">
              <Images className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                Upload your restaurant’s photo collection
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Select multiple JPG, PNG, or WEBP images at once. Until you upload custom photos,
                your Gallery page automatically showcases your menu dish images and curated dining
                photography.
              </p>
            </div>
            <button
              type="button"
              disabled={uploadingGallery}
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Choose Multiple Photos</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {galleryItems.map((item, idx) => (
              <div
                key={item.id}
                data-testid={`gallery-manager-item-${idx}`}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/60 overflow-hidden flex flex-col"
              >
                <div className="relative bg-stone-100 dark:bg-stone-900 overflow-hidden flex items-center justify-center">
                  <img
                    src={item.url}
                    alt={item.caption || `Gallery photo ${idx + 1}`}
                    className="w-full h-auto max-h-[260px] object-contain block"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-stone-950/75 text-white font-mono-num text-[11px] font-medium">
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
                      placeholder="Photo caption (optional)"
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs text-stone-800 dark:text-stone-100"
                    />
                    <select
                      aria-label={`Category for gallery photo ${idx + 1}`}
                      value={item.category || 'Ambience'}
                      onChange={(e) => updateGalleryItem(item.id, { category: e.target.value })}
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs text-stone-700 dark:text-stone-200"
                    >
                      {WEBSITE_GALLERY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-stone-200/80 dark:border-stone-800">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move photo ${idx + 1} earlier`}
                        disabled={idx === 0}
                        onClick={() => moveGalleryItem(idx, -1)}
                        className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 disabled:opacity-35"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move photo ${idx + 1} later`}
                        disabled={idx === galleryItems.length - 1}
                        onClick={() => moveGalleryItem(idx, 1)}
                        className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 disabled:opacity-35"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove gallery photo ${idx + 1}`}
                      onClick={() => removeGalleryItem(item.id)}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-950 hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Automatic XML Sitemap & Full SEO / Google Tag Manager */}
      <section
        data-testid="website-seo-card"
        className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 sm:p-6 space-y-6 shadow-xs"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              SEO Optimization, Automatic Sitemap &amp; Google Verification
            </h2>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed max-w-2xl">
            Every restaurant website automatically publishes a Google-ready XML Sitemap, canonical
            URLs, OpenGraph cards, and Schema.org Restaurant structured data. Custom meta tags
            below apply to your Home page only — Menu, Gallery, Our Story, Contact, and Privacy
            Policy pages auto-generate SEO automatically.
          </p>
        </div>

        {/* Auto-Generated Sitemap Strip */}
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/60 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileCode2 className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  Automatic XML Sitemap Link
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Submit this link in Google Search Console · 6 pages indexed automatically
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="copy-sitemap-btn"
                onClick={() => handleCopyText(sitemapFullUrl, 'sitemap')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {sitemapCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Copy Sitemap</span>
                  </>
                )}
              </button>

              <a
                href={sitemapPath}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="open-sitemap-btn"
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap"
              >
                <span>Open XML</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
          </div>

          <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-stone-950 px-3 py-2 flex items-center justify-between gap-2">
            <a
              href={sitemapPath}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="website-sitemap-url"
              className="font-mono-num text-xs font-medium text-amber-800 dark:text-amber-400 hover:underline truncate"
            >
              {sitemapFullUrl}
            </a>
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
              Auto-Updated
            </span>
          </div>
        </div>

        {/* Google Verification + Home Page SEO Form */}
        <form onSubmit={handleSaveSeoSubmit} className="space-y-5">
          <div className="space-y-4">
            <div>
              <label
                htmlFor="seo-google-verification"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Google Search Console Verification Tag
              </label>
              <input
                id="seo-google-verification"
                data-testid="seo-google-verification-input"
                type="text"
                value={googleSiteVerification}
                onChange={(e) => setGoogleSiteVerification(e.target.value)}
                placeholder='Code or <meta name="google-site-verification" content="..." />'
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm font-mono-num"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                {googleSiteVerification.trim()
                  ? extractedVerificationPreview
                    ? `Verified meta token: ${extractedVerificationPreview}`
                    : 'Paste your Google Search Console HTML tag or verification code.'
                  : 'Paste either the raw code or the entire HTML meta tag from Google Search Console.'}
              </p>
            </div>

            <div className="pt-3 border-t border-stone-200/80 dark:border-stone-800 space-y-4">
              <div>
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  Home Page SEO Settings
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                  These fields apply to your Home page only. Menu, Gallery, Our Story, Contact, and
                  Privacy Policy pages automatically set their own SEO metadata.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="seo-meta-title"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                  >
                    Home Page SEO Meta Title
                  </label>
                  <span className="font-mono-num text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                    {metaTitle.length}/60 recommended
                  </span>
                </div>
                <input
                  id="seo-meta-title"
                  data-testid="seo-meta-title-input"
                  type="text"
                  maxLength={120}
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  placeholder={`${tenant.name}${tenant.tagline ? ` — ${tenant.tagline}` : ' — Official Restaurant & Menu'}`}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="seo-meta-description"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
                  >
                    Home Page SEO Meta Description
                  </label>
                  <span className="font-mono-num text-[11px] text-stone-400 whitespace-nowrap shrink-0">
                    {metaDescription.length}/160 recommended
                  </span>
                </div>
                <textarea
                  id="seo-meta-description"
                  data-testid="seo-meta-description-input"
                  rows={2}
                  maxLength={320}
                  value={metaDescription}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  placeholder={`Discover ${tenant.name} — explore our live menu, photo gallery, dining hours, and direct contact desk.`}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm resize-none"
                />
              </div>

              <div>
                <label
                  htmlFor="seo-keywords"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  Home Page SEO Keywords (Comma Separated)
                </label>
                <input
                  id="seo-keywords"
                  data-testid="seo-keywords-input"
                  type="text"
                  maxLength={300}
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  placeholder={`${tenant.name}, family restaurant, biryani, live menu, fine dining`}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          </div>

          {seoError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{seoError}</p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-stone-200/80 dark:border-stone-800">
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Includes server-rendered OpenGraph cards, canonical links, robots.txt, and Schema.org
              Restaurant markup.
            </p>
            <button
              type="submit"
              data-testid="save-seo-btn"
              disabled={saveSeoMutation.isPending}
              className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>{saveSeoMutation.isPending ? 'Saving SEO...' : 'Save SEO Settings'}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
