import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import {
  buildFullWebsiteGallery,
  buildRestaurantWebsitePath,
  getReadableTextOnHex,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';

const LUXURY_HERO_IMAGE = '/src/assets/images/site_luxury_hero_dining_1797009772729.jpg';
const TASTING_SPREAD_IMAGE = '/src/assets/images/site_tasting_spread_1797009773486.jpg';
const CRAFT_LOUNGE_IMAGE = '/src/assets/images/site_craft_lounge_1797009773505.jpg';
const PRIVATE_DINING_IMAGE = '/src/assets/images/site_private_dining_1797008831875.jpg';
const CHEF_KITCHEN_IMAGE = '/src/assets/images/site_chef_kitchen_1797008831508.jpg';

const GALLERY_EDITORIAL_FALLBACKS = [
  { url: TASTING_SPREAD_IMAGE, caption: 'Signature table spread', category: 'Signature Dishes' },
  { url: CRAFT_LOUNGE_IMAGE, caption: 'Evening dining lounge', category: 'Ambience' },
  { url: CHEF_KITCHEN_IMAGE, caption: 'Fresh kitchen preparation', category: 'Kitchen' },
  { url: LUXURY_HERO_IMAGE, caption: 'Main candlelit dining room', category: 'Ambience' },
  { url: PRIVATE_DINING_IMAGE, caption: 'Private celebration dining', category: 'Celebrations' },
];

/**
 * Dedicated Restaurant Photo Gallery Page (/site/:slug/gallery)
 * Showcases all owner-uploaded gallery images, custom front photograph,
 * and live menu photography in a refined Bento/Masonry editorial grid with Lightbox.
 */
export function WebsiteGalleryPage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, menuItems } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);

  const allPhotos = useMemo(
    () =>
      buildFullWebsiteGallery({
        restaurantName: restaurant.name,
        coverImageUrl: restaurant.coverImageUrl,
        uploadedImages: restaurant.galleryImages || [],
        menuItems,
        fallbacks: GALLERY_EDITORIAL_FALLBACKS,
      }),
    [restaurant.name, restaurant.coverImageUrl, restaurant.galleryImages, menuItems]
  );

  const availableCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const photo of allPhotos) {
      const cat = photo.category || 'Ambience';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [allPhotos]);

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const visiblePhotos = useMemo(
    () =>
      selectedCategory === 'All'
        ? allPhotos
        : allPhotos.filter((photo) => (photo.category || 'Ambience') === selectedCategory),
    [allPhotos, selectedCategory]
  );

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % visiblePhotos.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + visiblePhotos.length) % visiblePhotos.length
        );
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxIdx, visiblePhotos.length]);

  const uploadedCount = (restaurant.galleryImages || []).length;

  return (
    <div data-testid="website-page-gallery" className="bg-[#FAF8F4]">
      {/* Light Editorial Gallery Masthead */}
      <section className="border-b border-stone-200/80 bg-[#FAF8F4]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-32 pb-10 sm:pb-14 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-3.5">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="w-8 h-[2px] shrink-0"
                  style={{ backgroundColor: accent }}
                />
                <span className="font-editorial italic text-sm sm:text-base text-stone-600">
                  Visual Archive · Inside {restaurant.name}
                </span>
              </div>
              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold text-stone-950 leading-[1.06] tracking-tight">
                Photo Gallery
              </h1>
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed max-w-xl">
                Explore the dining room atmosphere, freshly plated dishes, and kitchen craft at{' '}
                {restaurant.name}. Tap any photograph to inspect full resolution.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono-num text-stone-500">
              <span className="text-stone-900 font-semibold">
                {allPhotos.length} photograph{allPhotos.length === 1 ? '' : 's'}
              </span>
              {uploadedCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <span>{uploadedCount} curated house photos</span>
                </>
              )}
              {restaurant.city && (
                <>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <span>{restaurant.city}</span>
                </>
              )}
            </div>
          </div>

          {/* Interactive Category Filter Bar */}
          {availableCategories.length > 1 && (
            <div
              role="group"
              aria-label="Filter gallery by category"
              className="flex items-center gap-2 overflow-x-auto pt-2"
            >
              <button
                type="button"
                data-testid="website-gallery-filter-all"
                onClick={() => {
                  setSelectedCategory('All');
                  setLightboxIdx(null);
                }}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === 'All'
                    ? 'bg-[#141210] text-white'
                    : 'bg-white border border-stone-200 text-stone-700 hover:border-stone-400'
                }`}
              >
                All Photos ({allPhotos.length})
              </button>
              {availableCategories.map((cat) => {
                const active = selectedCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    data-testid={`website-gallery-filter-${cat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    onClick={() => {
                      setSelectedCategory(cat.name);
                      setLightboxIdx(null);
                    }}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#141210] text-white'
                        : 'bg-white border border-stone-200 text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    {cat.name} ({cat.count})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Natural-Aspect Responsive Masonry Photography Grid (Zero Cropping) */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-14">
        <div
          data-testid="website-gallery-grid"
          className="columns-1 sm:columns-2 lg:columns-3 gap-5 lg:gap-6"
        >
          {visiblePhotos.map((photo, idx) => (
            <figure
              key={`${photo.id || photo.url}-${idx}`}
              className="break-inside-avoid mb-5 lg:mb-6 group bg-white rounded-2xl border border-stone-200/80 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_22px_44px_-24px_rgba(20,18,16,0.25)]"
            >
              <button
                type="button"
                data-testid={`website-gallery-card-${idx}`}
                onClick={() => setLightboxIdx(idx)}
                aria-label={`View photograph: ${photo.caption}`}
                className="text-left block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-900"
              >
                <div className="relative w-full overflow-hidden bg-[#F3EFE8]">
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    referrerPolicy="no-referrer"
                    loading={idx < 6 ? 'eager' : 'lazy'}
                    className="w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#141210]/65 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-xs"
                  >
                    <Expand className="w-3.5 h-3.5" />
                  </span>
                </div>

                <figcaption className="px-4 py-3.5 bg-white border-t border-stone-100 flex items-center justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-stone-900 truncate">
                      {photo.caption}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-0.5">
                      {photo.category || 'Ambience'}
                    </div>
                  </div>
                  <span className="font-mono-num text-[11px] text-stone-400 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                </figcaption>
              </button>
            </figure>
          ))}
        </div>

        {/* Bottom Editorial Callout to Menu & Visit */}
        <section className="rounded-2xl bg-[#F2EDE4] border border-stone-200/80 p-7 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="font-editorial italic text-sm text-stone-500">
              Experience it at the table
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
              Ready to explore our live kitchen menu?
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              Browse every dish with real-time availability, portion variants, and transparent
              pricing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
              className="min-h-[46px] px-6 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-92 whitespace-nowrap"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <span>Explore Full Menu</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-stone-900 text-sm font-semibold inline-flex items-center transition-colors whitespace-nowrap"
            >
              Visit &amp; Contact
            </Link>
          </div>
        </section>
      </div>

      {/* Fullscreen High-Contrast Lightbox Modal */}
      {lightboxIdx !== null &&
        visiblePhotos[lightboxIdx] &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Full resolution photograph"
            data-testid="website-gallery-lightbox"
            className="fixed inset-0 z-50 bg-[#080706]/94 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8"
            onClick={() => setLightboxIdx(null)}
          >
            <div className="absolute top-4 inset-x-4 sm:inset-x-8 flex items-center justify-between gap-3">
              <div className="text-xs font-mono-num text-stone-300">
                {lightboxIdx + 1} / {visiblePhotos.length}
                {visiblePhotos[lightboxIdx].category
                  ? ` · ${visiblePhotos[lightboxIdx].category}`
                  : ''}
              </div>
              <button
                type="button"
                data-testid="website-lightbox-close"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close photograph viewer"
                className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-5xl w-full flex flex-col items-center gap-4"
            >
              <div className="relative w-full max-h-[78vh] min-h-[260px] rounded-2xl overflow-hidden bg-black/90 shadow-2xl flex items-center justify-center">
                <img
                  src={visiblePhotos[lightboxIdx].url}
                  alt={visiblePhotos[lightboxIdx].caption}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[78vh] w-auto h-auto object-contain block"
                />
                {visiblePhotos.length > 1 && (
                  <>
                    <button
                      type="button"
                      data-testid="website-lightbox-prev"
                      onClick={() =>
                        setLightboxIdx(
                          (lightboxIdx - 1 + visiblePhotos.length) % visiblePhotos.length
                        )
                      }
                      aria-label="Previous photograph"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      data-testid="website-lightbox-next"
                      onClick={() => setLightboxIdx((lightboxIdx + 1) % visiblePhotos.length)}
                      aria-label="Next photograph"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
              <p className="font-editorial text-base sm:text-lg text-stone-100 text-center">
                {visiblePhotos[lightboxIdx].caption}
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
