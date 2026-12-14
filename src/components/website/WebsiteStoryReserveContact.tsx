import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Star, X } from 'lucide-react';
import {
  buildFullWebsiteGallery,
  buildRestaurantWebsitePath,
  buildStoryEditorialContent,
  getReadableTextOnHex,
  resolveRestaurantFrontImage,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';

const LUXURY_HERO_IMAGE = '/src/assets/images/site_luxury_hero_dining_1797009772729.jpg';
const TASTING_SPREAD_IMAGE = '/src/assets/images/site_tasting_spread_1797009773486.jpg';
const CRAFT_LOUNGE_IMAGE = '/src/assets/images/site_craft_lounge_1797009773505.jpg';
const PRIVATE_DINING_IMAGE = '/src/assets/images/site_private_dining_1797008831875.jpg';
const CHEF_KITCHEN_IMAGE = '/src/assets/images/site_chef_kitchen_1797008831508.jpg';

const GALLERY_FALLBACKS = [
  { url: TASTING_SPREAD_IMAGE, caption: 'Signature table feast', category: 'Signature Dishes' },
  { url: CRAFT_LOUNGE_IMAGE, caption: 'Evening dining lounge', category: 'Ambience' },
  { url: CHEF_KITCHEN_IMAGE, caption: 'Artisan kitchen craft', category: 'Kitchen' },
  { url: LUXURY_HERO_IMAGE, caption: 'Main candlelit dining room', category: 'Ambience' },
  { url: PRIVATE_DINING_IMAGE, caption: 'Private celebration setting', category: 'Celebrations' },
];

/**
 * Page 3: Our Story, Culinary Philosophy, Daily Rhythm, Dining Spaces,
 * Interactive Lightbox Gallery & Guest Reviews (/site/:slug/about)
 */
export function WebsiteAboutPage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, stats, menuItems, diningZones, reviews } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);

  const editorial = useMemo(() => buildStoryEditorialContent(site), [site]);

  const gallery = useMemo(
    () =>
      buildFullWebsiteGallery({
        restaurantName: restaurant.name,
        coverImageUrl: restaurant.coverImageUrl,
        uploadedImages: restaurant.galleryImages || [],
        menuItems,
        fallbacks: GALLERY_FALLBACKS,
      }).slice(0, 6),
    [restaurant.name, restaurant.coverImageUrl, restaurant.galleryImages, menuItems]
  );
  const frontPhoto = resolveRestaurantFrontImage(restaurant.coverImageUrl, TASTING_SPREAD_IMAGE);

  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % gallery.length));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) =>
          prev === null ? null : (prev - 1 + gallery.length) % gallery.length
        );
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [lightboxIdx, gallery.length]);

  return (
    <div data-testid="website-page-about">
      {/* Dark Editorial Story Masthead */}
      <section className="relative bg-[#141210] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={CRAFT_LOUNGE_IMAGE}
            alt={`${restaurant.name} interiors`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-[#141210]/70 to-[#141210]/65" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-32 pb-14 space-y-3 max-w-3xl">
          <div className="font-editorial italic text-sm text-stone-300">
            Our story{restaurant.city ? ` · ${restaurant.city}` : ''}
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-white leading-tight">
            {restaurant.tagline || `The kitchen & heritage of ${restaurant.name}`}
          </h1>
          <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-2xl">
            Honest ingredients, unhurried hospitality, and welcoming dining rooms crafted for every
            occasion.
          </p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 space-y-20">
        {/* Section 1: Expanded Heritage Narrative Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch border-b border-stone-200 pb-16">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <div className="font-editorial italic text-sm text-stone-500">Philosophy</div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              A dining room built around warmth, craft, and shared plates
            </h2>
            <div className="space-y-4">
              {editorial.leadParagraphs.map((paragraph, index) => (
                <p
                  key={index}
                  className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line"
                >
                  {paragraph}
                </p>
              ))}
            </div>
            <div className="pt-3 flex flex-wrap items-center gap-3">
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                className="min-h-[46px] px-6 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <span>Explore Full Menu</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                className="min-h-[46px] px-6 py-2.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-900 text-sm font-semibold inline-flex items-center transition-colors"
              >
                Contact Our Team
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-center">
            <div className="w-full rounded-2xl overflow-hidden bg-[#F3EFE8] border border-stone-200/70 flex items-center justify-center">
              <img
                src={frontPhoto}
                alt={`${restaurant.name} dining table`}
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[520px] object-contain block"
              />
            </div>
          </div>
        </section>

        {/* Section 2: Text-Only — The Four Pillars of Our Kitchen */}
        <section data-testid="website-story-pillars" className="space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end border-b border-stone-200/90 pb-6">
            <div className="lg:col-span-7 space-y-2">
              <div className="font-editorial italic text-sm text-stone-500">Our culinary craft</div>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
                Four Pillars That Guide Every Plate
              </h2>
            </div>
            <p className="lg:col-span-5 text-sm text-stone-600 leading-relaxed">
              Every dish leaving the kitchen at {restaurant.name} is shaped by clear standards—from
              morning ingredient checks to the moment it reaches your table.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-7">
            {editorial.kitchenPillars.map((pillar) => (
              <article
                key={pillar.number}
                className="bg-white rounded-2xl border border-stone-200/80 p-7 sm:p-8 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono-num text-xs font-semibold text-stone-400">
                    {pillar.number}
                  </span>
                  <span
                    aria-hidden="true"
                    className="w-6 h-[1.5px]"
                    style={{ backgroundColor: accent }}
                  />
                </div>
                <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-stone-950">
                  {pillar.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-stone-600 leading-relaxed">
                  {pillar.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Section 3: Text-Only — The Rhythm of a Day in Our Kitchen */}
        <section
          data-testid="website-story-rhythm"
          className="bg-[#F2EDE4] rounded-3xl border border-stone-200/80 p-7 sm:p-10 lg:p-12 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <div className="font-editorial italic text-sm text-stone-500">
              From morning prep to evening service
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              The Rhythm of a Day at {restaurant.name}
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Great hospitality follows a steady cadence—quiet preparation before doors open,
              energetic midday lunches, and unhurried evening dining.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7 lg:gap-9 pt-8 border-t border-stone-300/70">
            {editorial.dailyRhythm.map((stage, idx) => (
              <div key={stage.phase} className="space-y-2.5">
                <div className="flex items-center gap-2.5 text-xs font-mono-num text-stone-500">
                  <span className="font-semibold text-stone-900">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{stage.phase}</span>
                </div>
                <h3 className="font-editorial text-xl font-semibold text-stone-950">
                  {stage.title}
                </h3>
                <p className="text-sm text-stone-700 leading-relaxed">{stage.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Text-Only — Our Standards & Guest Commitments */}
        <section
          data-testid="website-story-commitments"
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start border-b border-stone-200 pb-16"
        >
          <div className="lg:col-span-4 space-y-4">
            <div className="font-editorial italic text-sm text-stone-500">Our guest promise</div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              Standards We Hold Ourselves To
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Trust is earned over hundreds of small details—transparent billing, spotless kitchens,
              respect for your privacy, and sincere appreciation every time you return.
            </p>
            <div className="pt-2 flex flex-col gap-2.5 text-sm font-semibold">
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'privacy')}
                className="group inline-flex items-center gap-2 text-stone-900 hover:text-stone-600 transition-colors"
              >
                <span>Read our Privacy Policy</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                className="group inline-flex items-center gap-2 text-stone-600 hover:text-stone-950 transition-colors"
              >
                <span>Reach our hospitality desk</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-5 lg:gap-6">
            {editorial.commitments.map((item, idx) => (
              <div
                key={item.title}
                className="bg-white rounded-2xl border border-stone-200/80 p-6 sm:p-7 space-y-2.5"
              >
                <div className="font-mono-num text-xs text-stone-400">
                  {String(idx + 1).padStart(2, '0')}.
                </div>
                <h3 className="font-editorial text-xl font-semibold text-stone-950 leading-snug">
                  {item.title}
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Dining Rooms & Spaces (Live from Floor Plan) */}
        {diningZones.length > 0 && (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="space-y-1.5">
                <div className="font-editorial italic text-sm text-stone-500">
                  Seating &amp; atmosphere
                </div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950">
                  Our Dining Spaces
                </h2>
              </div>
              <div className="text-xs font-mono-num text-stone-500">
                {stats.totalTables} table{stats.totalTables === 1 ? '' : 's'} · {stats.totalSeats}{' '}
                total seats
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {diningZones.map((zone, idx) => (
                <div
                  key={zone.name}
                  className="bg-white rounded-2xl border border-stone-200/80 p-7 space-y-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-num text-xs text-stone-400">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="text-xs font-mono-num text-stone-500">
                      {zone.tableCount} table{zone.tableCount === 1 ? '' : 's'} · {zone.totalSeats}{' '}
                      seats
                    </span>
                  </div>
                  <h3 className="font-editorial text-xl font-semibold text-stone-950">
                    {zone.name}
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    {zone.description ||
                      `Thoughtfully spaced seating designed for relaxed conversation and attentive table service.`}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive Photo Gallery with Lightbox */}
        <section className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div className="space-y-1.5">
              <div className="font-editorial italic text-sm text-stone-500">
                Inside {restaurant.name}
              </div>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950">
                Gallery &amp; Plates
              </h2>
            </div>
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'gallery')}
              className="group inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 hover:text-stone-600 transition-colors whitespace-nowrap"
            >
              <span>View full photo gallery</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>

          <div className="columns-1 sm:columns-2 lg:columns-3 gap-6">
            {gallery.map((photo, idx) => (
              <figure
                key={`${photo.url}-${idx}`}
                className="break-inside-avoid mb-6 group bg-white rounded-2xl border border-stone-200/80 overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-22px_rgba(20,18,16,0.22)]"
              >
                <button
                  type="button"
                  data-testid={`website-gallery-item-${idx}`}
                  onClick={() => setLightboxIdx(idx)}
                  aria-label={`View full photo: ${photo.caption}`}
                  className="w-full text-left block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-900"
                >
                  <div className="w-full overflow-hidden bg-[#F3EFE8]">
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                    />
                  </div>
                  <figcaption className="px-4 py-3.5 text-xs font-medium text-stone-700 truncate flex items-center justify-between gap-2">
                    <span className="truncate">{photo.caption}</span>
                    <span className="font-mono-num text-[11px] text-stone-400 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  </figcaption>
                </button>
              </figure>
            ))}
          </div>
        </section>

        {/* Guest Reviews Archive */}
        {reviews.length > 0 && (
          <section className="space-y-8 pt-8 border-t border-stone-200">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1.5">
                <div className="font-editorial italic text-sm text-stone-500">Guest feedback</div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950">
                  Dining Impressions
                </h2>
              </div>
              {stats.averageRating && (
                <div className="font-mono-num text-sm font-semibold text-stone-800">
                  {stats.averageRating} / 5.0 average · {stats.reviewCount} reviews
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {reviews.slice(0, 6).map((rev) => (
                <div
                  key={rev.id}
                  className="bg-white rounded-2xl border border-stone-200/80 p-6 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-stone-950">{rev.customerName}</span>
                    <span className="inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-amber-700">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      <span>{rev.rating.toFixed(1)}</span>
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="font-editorial italic text-base text-stone-700 leading-relaxed">
                      “{rev.comment}”
                    </p>
                  )}
                  <div className="text-xs text-stone-500 pt-2 border-t border-stone-100 font-mono-num">
                    Food {rev.foodRating}/5 · Service {rev.serviceRating}/5
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Fullscreen Editorial Photo Lightbox */}
      {lightboxIdx !== null &&
        gallery[lightboxIdx] &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Gallery photograph preview"
            data-testid="website-gallery-lightbox"
            className="fixed inset-0 z-50 bg-[#0B0A09]/92 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8"
            onClick={() => setLightboxIdx(null)}
          >
            <div className="absolute top-4 right-4 flex items-center gap-3">
              <span className="font-mono-num text-xs text-stone-300">
                {lightboxIdx + 1} / {gallery.length}
              </span>
              <button
                type="button"
                data-testid="website-lightbox-close"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close photo preview"
                className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl w-full flex flex-col items-center gap-4"
            >
              <div className="relative w-full max-h-[78vh] min-h-[260px] rounded-2xl overflow-hidden bg-stone-950 shadow-2xl flex items-center justify-center">
                <img
                  src={gallery[lightboxIdx].url}
                  alt={gallery[lightboxIdx].caption}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[78vh] w-auto h-auto object-contain block"
                />
                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIdx((lightboxIdx - 1 + gallery.length) % gallery.length)
                      }
                      aria-label="Previous photograph"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx((lightboxIdx + 1) % gallery.length)}
                      aria-label="Next photograph"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
              <p className="font-editorial text-base sm:text-lg text-stone-100 text-center">
                {gallery[lightboxIdx].caption}
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
