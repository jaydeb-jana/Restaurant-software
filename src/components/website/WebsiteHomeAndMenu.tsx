import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  QrCode,
  Search,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import {
  buildHeroEyebrow,
  buildRestaurantWebsitePath,
  filterPublicMenuItems,
  getDietaryLabel,
  getReadableTextOnHex,
  resolveRestaurantFrontImage,
  sanitizeBrandHex,
  sanitizePublicWebsiteDescription,
  selectSignatureDishes,
  type PublicRestaurantSitePayload,
  type PublicSiteMenuItem,
} from '../../lib/restaurant-website';
import {
  resolveDishCardPricing,
  resolveVariantSellingPricing,
} from '../../lib/menu-variants';
import { formatInr } from '../../lib/restaurant-engine';
import { buildRestaurantPublicWhatsAppUrl } from '../../lib/whatsapp-account';
import { WebsiteDishModal } from './WebsiteDishModal';
import {
  WebsiteHomeExperiencePillars,
  WebsiteHomeMenuChapters,
  WebsiteHomeOccasionsAndVisit,
} from './WebsiteHomeSections';
import {
  WebsiteHomeDiningStandards,
  WebsiteHomeFaqSection,
  WebsiteHomePrivilegesAndRewards,
} from './WebsiteHomeEditorialExtras';
import {
  SiteHeroFrame,
  SiteHeroReveal,
  SiteScrollReveal,
  SiteStaggerGrid,
  SiteStaggerItem,
} from './WebsiteMotion';

const TASTING_SPREAD_IMAGE = '/src/assets/images/site_tasting_spread_1797009773486.jpg';
const EDITORIAL_CHEF_IMAGE = '/src/assets/images/site_chef_kitchen_1797008831508.jpg';
const CRAFT_LOUNGE_IMAGE = '/src/assets/images/site_craft_lounge_1797009773505.jpg';

function DishThumb({ item }: { item: PublicSiteMenuItem }) {
  const [failed, setFailed] = useState(false);
  if (!item.imageUrl || failed) {
    return (
      <div className="w-full h-full bg-[#ECE7DE] flex flex-col items-center justify-center p-4 text-center text-stone-500">
        <UtensilsCrossed className="w-6 h-6 text-stone-400 mb-1.5" />
        <span className="font-editorial text-sm font-medium text-stone-700 line-clamp-2">
          {item.name}
        </span>
      </div>
    );
  }
  return (
    <img
      src={item.imageUrl}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
    />
  );
}

/**
 * Page 1: Luxury Editorial Restaurant Home Page (/site/:slug)
 */
export function WebsiteHomePage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, stats, menuItems, reviews, topOrderedDishes } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const signatureDishes = useMemo(
    () => selectSignatureDishes(menuItems, 6, topOrderedDishes),
    [menuItems, topOrderedDishes]
  );
  const topOrderedSet = useMemo(
    () => new Set(topOrderedDishes.map((d) => d.menuItemId)),
    [topOrderedDishes]
  );
  const featuredReviews = reviews.slice(0, 3);
  const heroSrc = resolveRestaurantFrontImage(restaurant.coverImageUrl, TASTING_SPREAD_IMAGE);
  const [heroError, setHeroError] = useState(false);
  const [selectedDish, setSelectedDish] = useState<PublicSiteMenuItem | null>(null);

  useEffect(() => {
    setHeroError(false);
  }, [heroSrc]);

  const heroEyebrow = buildHeroEyebrow(restaurant.city, restaurant.tagline);
  const publicDescription = sanitizePublicWebsiteDescription(
    restaurant.description,
    `Seasonal craft, warm hospitality, and signature recipes freshly prepared to order every day at ${restaurant.name}.`
  );
  const craftDescription = sanitizePublicWebsiteDescription(
    restaurant.description,
    `At ${restaurant.name}, every plate begins with whole roasted spices, regional produce, and patient kitchen techniques. Whether it is a quiet dinner for two or a lively family gathering, our dining room is built around unhurried conversation and honest flavour.`
  );

  return (
    <div data-testid="website-page-home">
      {/* Section 1: Flagship Editorial Split Hospitality Hero (Crisp on Mobile & Laptop) */}
      <section
        data-testid="website-home-hero"
        className="relative bg-[#FAF8F4] border-b border-stone-200/80 overflow-hidden"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28 lg:pt-36 pb-12 sm:pb-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-9 lg:gap-14 items-center">
            {/* Left Column: Refined Editorial Typography & Primary Actions */}
            <div className="lg:col-span-6 space-y-6">
              {heroEyebrow && (
                <SiteHeroReveal delay={0}>
                  <div className="flex items-center gap-3 text-xs sm:text-sm font-medium text-stone-600 tracking-wide">
                    <span
                      aria-hidden="true"
                      className="w-8 h-[2px] shrink-0"
                      style={{ backgroundColor: accent }}
                    />
                    <span>{heroEyebrow}</span>
                  </div>
                </SiteHeroReveal>
              )}

              <SiteHeroReveal delay={0.05}>
                <h1
                  data-testid="website-hero-title"
                  className="font-editorial text-[2.35rem] sm:text-5xl lg:text-[3.75rem] xl:text-[4.15rem] font-semibold tracking-tight leading-[1.05] text-stone-950 text-balance"
                >
                  {restaurant.name}
                </h1>
              </SiteHeroReveal>

              <SiteHeroReveal delay={0.1}>
                <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-xl">
                  {publicDescription}
                </p>
              </SiteHeroReveal>

              {/* Action Stack: Primary Order CTA + sleek secondary button side-by-side on tablet/desktop */}
              <SiteHeroReveal delay={0.16}>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                  {restaurant.primaryQrToken ? (
                    <>
                      <Link
                        to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                        data-testid="website-hero-qr-btn"
                        className="site-cta-shimmer group relative overflow-hidden w-full sm:w-auto min-h-[52px] px-6 sm:px-7 py-3 rounded-2xl text-[15px] font-bold tracking-tight inline-flex items-center justify-center gap-2.5 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-stone-900"
                        style={{
                          backgroundColor: accent,
                          color: accentText,
                          boxShadow: `0 16px 34px -10px ${accent}99, 0 4px 12px -2px rgba(20,18,16,0.18)`,
                        }}
                      >
                        <QrCode className="w-4.5 h-4.5 shrink-0" />
                        <span>Order Online · Menu</span>
                        <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </Link>

                      <Link
                        to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                        data-testid="website-hero-menu-btn"
                        className="group w-full sm:w-auto min-h-[52px] px-5 py-3 rounded-2xl bg-white hover:bg-stone-900 border border-stone-200/90 hover:border-stone-900 text-stone-800 hover:text-white text-sm font-semibold tracking-wide inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_-4px_rgba(20,18,16,0.08)] transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-stone-900"
                      >
                        <BookOpen className="w-4 h-4 shrink-0 text-stone-500 group-hover:text-stone-300 transition-colors" />
                        <span>Explore Full Menu</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 text-stone-400 group-hover:text-white transition-all duration-200 group-hover:translate-x-0.5" />
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                        data-testid="website-hero-menu-btn"
                        className="site-cta-shimmer group relative overflow-hidden w-full sm:w-auto min-h-[52px] px-6 sm:px-7 py-3 rounded-2xl text-[15px] font-bold tracking-tight inline-flex items-center justify-center gap-2.5 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 whitespace-nowrap"
                        style={{
                          backgroundColor: accent,
                          color: accentText,
                          boxShadow: `0 16px 34px -10px ${accent}99, 0 4px 12px -2px rgba(20,18,16,0.18)`,
                        }}
                      >
                        <span>Explore Full Menu</span>
                        <ArrowRight className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </Link>

                      <Link
                        to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                        data-testid="website-hero-secondary-btn"
                        className="group w-full sm:w-auto min-h-[52px] px-5 py-3 rounded-2xl bg-white hover:bg-stone-900 border border-stone-200/90 hover:border-stone-900 text-stone-800 hover:text-white text-sm font-semibold tracking-wide inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_-4px_rgba(20,18,16,0.08)] transition-all duration-200 hover:-translate-y-0.5 whitespace-nowrap"
                      >
                        <span>Contact &amp; Directions</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 text-stone-400 group-hover:text-white transition-all duration-200 group-hover:translate-x-0.5" />
                      </Link>
                    </>
                  )}
                </div>
              </SiteHeroReveal>

              {/* Real Live Restaurant Highlights Strip */}
              <SiteHeroReveal delay={0.22}>
                <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-6 border-t border-stone-200/90">
                  <div>
                    <div className="font-mono-num text-xl sm:text-2xl font-semibold text-stone-950">
                      {stats.totalDishes > 0 ? stats.totalDishes : 'Fresh'}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5">
                      {stats.totalDishes > 0 ? 'Live dishes' : 'Daily kitchen'}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-num text-xl sm:text-2xl font-semibold text-stone-950">
                      {stats.totalTables > 0
                        ? `${stats.availableTablesNow}/${stats.totalTables}`
                        : 'Open'}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5">
                      {stats.totalTables > 0 ? 'Tables open now' : 'Walk-ins welcome'}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono-num text-xl sm:text-2xl font-semibold text-stone-950 inline-flex items-center gap-1">
                      {stats.averageRating ? (
                        <>
                          <span>{stats.averageRating}</span>
                          <Star className="w-4 h-4 fill-amber-500 text-amber-500 shrink-0" />
                        </>
                      ) : stats.avgPrepTimeMins ? (
                        <span>~{stats.avgPrepTimeMins}m</span>
                      ) : (
                        <span>{stats.totalCategories || 'Fresh'}</span>
                      )}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5">
                      {stats.averageRating
                        ? `${stats.reviewCount} review${stats.reviewCount === 1 ? '' : 's'}`
                        : stats.avgPrepTimeMins
                          ? 'Avg prep time'
                          : 'Menu chapters'}
                    </div>
                  </div>
                </div>
              </SiteHeroReveal>
            </div>

            {/* Right Column: Bright, Framed Editorial Hospitality Photograph + Live Details Strip */}
            <SiteHeroFrame className="lg:col-span-6" delay={0.12}>
              <div className="rounded-2xl sm:rounded-3xl overflow-hidden bg-white border border-stone-200/80 shadow-[0_28px_60px_-28px_rgba(20,18,16,0.22)]">
                <div className="relative w-full aspect-[4/3] sm:aspect-[16/11] lg:aspect-[5/4] overflow-hidden bg-[#ECE7DE]">
                  {!heroError ? (
                    <img
                      src={heroSrc}
                      alt={`${restaurant.name} signature culinary spread`}
                      referrerPolicy="no-referrer"
                      onError={() => setHeroError(true)}
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <div
                      className="w-full h-full"
                      style={{ background: `linear-gradient(135deg, ${accent} 0%, #1C1917 85%)` }}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/35 via-black/10 to-transparent"
                  />
                  {stats.totalTables > 0 && (
                    <div className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-md border border-white/60 text-[11px] font-semibold text-stone-900 shadow-sm">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-mono-num">
                        {stats.availableTablesNow}/{stats.totalTables} tables open
                      </span>
                    </div>
                  )}
                </div>

                {/* Crisp Architectural Live Info Bar */}
                <div className="px-5 sm:px-6 py-4 bg-white border-t border-stone-100 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-stone-700">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
                    {restaurant.businessHours && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-stone-900">
                        <Clock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{restaurant.businessHours}</span>
                      </span>
                    )}
                    {(restaurant.address || restaurant.city) && (
                      <span className="inline-flex items-center gap-1.5 text-stone-600 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="truncate max-w-[200px] sm:max-w-[240px]">
                          {restaurant.address || restaurant.city}
                        </span>
                      </span>
                    )}
                  </div>
                  {restaurant.phone && (
                    <a
                      href={`tel:${restaurant.phone.replace(/[^+\d]/g, '')}`}
                      className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-stone-900 hover:underline shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span>{restaurant.phone}</span>
                    </a>
                  )}
                </div>
              </div>
            </SiteHeroFrame>
          </div>
        </div>
      </section>

      {/* Section 2: Editorial Manifesto & 3 Hospitality Pillars */}
      <SiteScrollReveal>
        <WebsiteHomeExperiencePillars site={site} />
      </SiteScrollReveal>

      {/* Section 3: Signature Selections (Gallery-Grade 3-Column Collection) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-28 space-y-8 sm:space-y-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 border-b border-stone-200/90 pb-7">
          <div className="space-y-2">
            <div className="font-editorial italic text-sm text-stone-500">From the kitchen</div>
            <h2 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold text-stone-950 leading-tight">
              Signature Selections
            </h2>
          </div>
          <Link
            to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
            className="group inline-flex items-center gap-2 text-sm font-semibold text-stone-900 hover:text-stone-600 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Explore all {stats.totalDishes} dishes</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {signatureDishes.length === 0 ? (
          <div className="py-14 text-center border border-stone-200 rounded-2xl bg-white space-y-2">
            <p className="font-editorial text-xl font-medium text-stone-900">
              Our seasonal menu is being prepared
            </p>
            <p className="text-sm text-stone-500">
              Dishes published in the restaurant Menu Catalog appear here automatically.
            </p>
          </div>
        ) : (
          <SiteStaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7 lg:gap-8">
            {signatureDishes.map((dish) => (
              <SiteStaggerItem key={dish.id} className="flex">
                <article
                  data-testid={`website-signature-card-${dish.id}`}
                  className="group w-full bg-white rounded-2xl border border-stone-200/80 overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-24px_rgba(20,18,16,0.22)]"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDish(dish)}
                    aria-label={`Inspect ${dish.name}`}
                    className="text-left flex-1 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-900"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECE7DE]">
                      <DishThumb item={dish} />
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/92 backdrop-blur-sm border text-[10.5px] font-semibold shadow-xs ${
                            dish.dietaryType === 'veg' || dish.dietaryType === 'vegan'
                              ? 'border-emerald-200/90 text-emerald-800'
                              : 'border-red-200/90 text-red-800'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              dish.dietaryType === 'veg' || dish.dietaryType === 'vegan'
                                ? 'bg-emerald-600'
                                : 'bg-red-600'
                            }`}
                          />
                          {getDietaryLabel(dish.dietaryType)}
                        </span>
                      </div>
                      {(topOrderedSet.has(dish.id) || dish.isBestseller) && (
                        <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-stone-950/85 backdrop-blur-sm text-white text-[10px] font-semibold tracking-wide shadow-xs">
                          {topOrderedSet.has(dish.id) ? 'Most Ordered' : 'House Favorite'}
                        </span>
                      )}
                    </div>
                    <div className="p-4 sm:p-6 flex-1 w-full flex flex-col justify-between gap-4">
                      <div className="space-y-1.5 sm:space-y-2">
                        <div className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                          {dish.categoryName}
                        </div>
                        <h3 className="font-editorial text-xl font-semibold text-stone-950 leading-snug group-hover:text-stone-700 transition-colors">
                          {dish.name}
                        </h3>
                        {dish.description && (
                          <p className="text-sm text-stone-600 leading-relaxed line-clamp-2">
                            {dish.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-4 border-t border-stone-100 flex items-center justify-between w-full">
                        {(() => {
                          const cardPricing = resolveDishCardPricing(
                            dish.priceInr,
                            dish.variants,
                            dish.offerPriceInr
                          );
                          return (
                            <div className="inline-flex items-baseline gap-1.5">
                              {cardPricing.hasOffer && cardPricing.originalDisplay && (
                                <span className="font-mono-num text-xs text-stone-400 line-through">
                                  {cardPricing.originalDisplay}
                                </span>
                              )}
                              <span
                                className={`font-mono-num text-base font-semibold ${
                                  cardPricing.hasOffer ? 'text-emerald-700' : 'text-stone-950'
                                }`}
                              >
                                {cardPricing.sellingDisplay}
                              </span>
                            </div>
                          );
                        })()}
                        <span className="text-xs font-medium text-stone-500 group-hover:text-stone-900 transition-colors inline-flex items-center gap-1">
                          <span>Details</span>
                          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                </article>
              </SiteStaggerItem>
            ))}
          </SiteStaggerGrid>
        )}
      </section>

      {/* Section 4: Live Menu Chapters Showcase */}
      <SiteScrollReveal>
        <WebsiteHomeMenuChapters site={site} />
      </SiteScrollReveal>

      {/* Section 5: Craft & Hospitality Split Feature (Warm Limestone Canvas) */}
      <section className="bg-[#F2EDE4] border-y border-stone-200/90">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-3">
                <div className="font-editorial italic text-sm text-stone-500">
                  The craft &amp; hospitality
                </div>
                <h2 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold text-stone-950 leading-[1.12]">
                  Prepared fresh to order, served with{' '}
                  <span className="italic font-normal">unhurried</span> warmth
                </h2>
              </div>

              <div className="space-y-3.5 text-base text-stone-700 leading-relaxed">
                <p>{craftDescription}</p>
                <p className="text-sm sm:text-base text-stone-600">
                  Our kitchen balances time-honored techniques with thoughtful dietary care—so
                  vegetarian, non-vegetarian, and family sharing tables all receive courses timed to
                  arrive hot and aromatic together.
                </p>
              </div>

              {/* Real Live Stats Row */}
              <div className="grid grid-cols-3 gap-6 py-6 border-y border-stone-300/80">
                <div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-semibold text-stone-950">
                    {stats.totalDishes}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">Curated dishes</div>
                </div>
                <div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-semibold text-stone-950">
                    {stats.totalSeats || stats.totalTables || '—'}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">
                    {stats.totalSeats > 0 ? 'Dining seats' : 'Dining tables'}
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-semibold text-stone-950">
                    {stats.averageRating ? `${stats.averageRating}` : stats.totalCategories}
                  </div>
                  <div className="text-xs text-stone-600 mt-1">
                    {stats.averageRating
                      ? `Avg rating (${stats.reviewCount})`
                      : 'Menu chapters'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'about')}
                  className="group inline-flex items-center gap-2 text-sm font-semibold text-stone-950 hover:text-stone-700 transition-colors"
                >
                  <span>Read our story</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'gallery')}
                  className="group inline-flex items-center gap-2 text-sm font-semibold text-stone-600 hover:text-stone-950 transition-colors"
                >
                  <span>Explore photo gallery</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>

            {/* Dual Editorial Photography Composition */}
            <div className="lg:col-span-6 grid grid-cols-12 gap-3 sm:gap-4 items-stretch">
              <div className="col-span-12 sm:col-span-8 rounded-2xl overflow-hidden bg-[#ECE7DE] border border-stone-200/70 aspect-[4/3] sm:aspect-auto sm:min-h-[380px]">
                <img
                  src={heroSrc}
                  alt={`Signature table spread at ${restaurant.name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover block"
                />
              </div>
              <div className="col-span-12 sm:col-span-4 grid grid-cols-2 sm:flex sm:flex-col gap-3 sm:gap-4">
                <div className="flex-1 rounded-2xl overflow-hidden bg-stone-200 aspect-[4/3] sm:aspect-auto">
                  <img
                    src={EDITORIAL_CHEF_IMAGE}
                    alt={`Kitchen craft at ${restaurant.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="rounded-2xl bg-[#141210] text-stone-100 p-4 sm:p-5 flex flex-col justify-between">
                  <div className="font-editorial italic text-sm sm:text-base leading-snug text-stone-100">
                    “Every course cooked fresh the moment it is ordered.”
                  </div>
                  <div className="text-[11px] text-stone-400 mt-3 pt-2.5 border-t border-stone-800">
                    {restaurant.city || restaurant.name}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 6: How Dining Works & Live Transparent Facts Ledger */}
      <SiteScrollReveal>
        <WebsiteHomeDiningStandards site={site} />
      </SiteScrollReveal>

      {/* Section 7: Real Active Offers & Guest Loyalty Rewards */}
      <SiteScrollReveal>
        <WebsiteHomePrivilegesAndRewards site={site} />
      </SiteScrollReveal>

      {/* Section 8: Dining Spaces (Live Availability), Locations & Visit Guide */}
      <SiteScrollReveal>
        <WebsiteHomeOccasionsAndVisit site={site} />
      </SiteScrollReveal>

      {/* Section 9: Live-Data Guest Dining FAQ */}
      <SiteScrollReveal>
        <WebsiteHomeFaqSection site={site} />
      </SiteScrollReveal>

      {/* Section 10: Guest Impressions & Atmospheric Evening Reservation Showcase */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28 space-y-16">
        {featuredReviews.length > 0 && (
          <div className="space-y-9">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5">
                <div className="font-editorial italic text-sm text-stone-500">Verified diners</div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950">
                  Guest Impressions
                </h2>
              </div>
              {stats.averageRating && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-700 font-mono-num">
                  <span className="inline-flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                    <span className="font-semibold text-stone-950">{stats.averageRating} / 5.0</span>
                    <span className="text-stone-500">({stats.reviewCount})</span>
                  </span>
                  {stats.averageFoodRating && (
                    <span className="text-xs text-stone-500">
                      Food <strong className="text-stone-900">{stats.averageFoodRating}</strong>
                    </span>
                  )}
                  {stats.averageServiceRating && (
                    <span className="text-xs text-stone-500">
                      Service <strong className="text-stone-900">{stats.averageServiceRating}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {featuredReviews.map((review) => (
                <blockquote
                  key={review.id}
                  className="bg-white rounded-2xl border border-stone-200/80 p-7 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`Rated ${review.rating} out of 5`}
                    >
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`w-3.5 h-3.5 ${
                            idx < Math.round(review.rating)
                              ? 'fill-amber-500 text-amber-500'
                              : 'text-stone-200'
                          }`}
                        />
                      ))}
                      <span className="ml-1.5 font-mono-num text-xs font-semibold text-stone-700">
                        {review.rating.toFixed(1)}
                      </span>
                    </div>
                    <p className="font-editorial italic text-base text-stone-800 leading-relaxed">
                      “{review.comment || 'Wonderful food and attentive service throughout our evening.'}”
                    </p>
                  </div>
                  <footer className="text-xs text-stone-500 pt-4 border-t border-stone-100 flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-900">{review.customerName}</span>
                    <span>
                      {new Date(review.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        )}

        {/* Atmospheric Dark Dining Showcase Card */}
        <SiteScrollReveal>
          <div className="relative rounded-3xl overflow-hidden bg-[#141210] text-white">
            <div className="absolute inset-0">
              <img
                src={CRAFT_LOUNGE_IMAGE}
                alt={`Evening dining lounge at ${restaurant.name}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center opacity-50"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0F0E0C]/95 via-[#0F0E0C]/82 to-[#0F0E0C]/55" />
            </div>

            <div className="relative p-8 sm:p-12 lg:p-16 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
              <div className="space-y-3.5 max-w-xl">
                <div className="font-editorial italic text-sm text-stone-300">
                  Dine with us today
                </div>
                <h2 className="font-editorial text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold text-white leading-tight">
                  Join us for lunch, dinner, or an intimate family gathering
                </h2>
                <p className="text-sm sm:text-base text-stone-300 leading-relaxed">
                  Walk-ins are warmly welcomed every day, or write to our hospitality team for private
                  celebrations{restaurant.businessHours ? ` · ${restaurant.businessHours}` : ''}.
                </p>
              </div>

              <div className="flex flex-col w-full sm:w-fit gap-2.5 shrink-0">
                {restaurant.primaryQrToken ? (
                  <>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                      className="site-cta-shimmer group relative overflow-hidden w-full sm:min-w-[260px] min-h-[54px] px-7 py-3 rounded-xl text-[15px] font-bold tracking-tight inline-flex items-center justify-center gap-2.5 ring-1 ring-inset ring-white/25 transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 whitespace-nowrap"
                      style={{
                        backgroundColor: accent,
                        color: accentText,
                        boxShadow: `0 14px 30px -10px ${accent}aa`,
                      }}
                    >
                      <QrCode className="w-5 h-5 shrink-0" />
                      <span>Order Online · Menu</span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                      className="group w-full sm:min-w-[260px] min-h-[42px] px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/20 text-stone-100 hover:text-white text-[13px] font-semibold tracking-wide inline-flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-[1px] whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0 text-stone-300" />
                      <span>Explore Full Menu</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
                      className="site-cta-shimmer group relative overflow-hidden w-full sm:min-w-[260px] min-h-[54px] px-7 py-3 rounded-xl text-[15px] font-bold inline-flex items-center justify-center gap-2 ring-1 ring-inset ring-white/25 transition-all hover:brightness-105 whitespace-nowrap"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      <span>Explore Full Menu</span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
                      className="group w-full sm:min-w-[260px] min-h-[42px] px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-sm border border-white/20 text-stone-100 hover:text-white text-[13px] font-semibold tracking-wide inline-flex items-center justify-center gap-2 transition-all duration-200 whitespace-nowrap"
                    >
                      <span>Contact Our Desk</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </SiteScrollReveal>
      </section>

      <WebsiteDishModal
        dish={selectedDish}
        site={site}
        onClose={() => setSelectedDish(null)}
      />
    </div>
  );
}

/**
 * Page 2: Full Interactive Editorial Menu Page (/site/:slug/menu)
 */
export function WebsiteMenuPage({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, categories, menuItems } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const whatsappUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: restaurant.whatsapp,
    fallbackPhone: restaurant.phone,
    restaurantName: restaurant.name,
  });

  const [searchParams] = useSearchParams();
  const initialCategoryParam = Number(searchParams.get('category'));
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>(() =>
    Number.isInteger(initialCategoryParam) &&
    categories.some((c) => c.id === initialCategoryParam)
      ? initialCategoryParam
      : 'all'
  );
  const [dietary, setDietary] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedDish, setSelectedDish] = useState<PublicSiteMenuItem | null>(null);

  useEffect(() => {
    const paramCat = Number(searchParams.get('category'));
    if (Number.isInteger(paramCat) && categories.some((c) => c.id === paramCat)) {
      setSelectedCategoryId(paramCat);
    }
  }, [searchParams, categories]);

  const filteredItems = useMemo(
    () =>
      filterPublicMenuItems(menuItems, {
        categoryId: selectedCategoryId,
        dietary,
        search,
      }),
    [menuItems, selectedCategoryId, dietary, search]
  );

  const groupedByCategory = useMemo(() => {
    const groups = new Map<string, PublicSiteMenuItem[]>();
    for (const item of filteredItems) {
      const list = groups.get(item.categoryName) || [];
      list.push(item);
      groups.set(item.categoryName, list);
    }
    return Array.from(groups.entries());
  }, [filteredItems]);

  return (
    <div data-testid="website-page-menu">
      {/* Dark Editorial Menu Masthead */}
      <section className="relative bg-[#141210] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={resolveRestaurantFrontImage(restaurant.coverImageUrl, TASTING_SPREAD_IMAGE)}
            alt={`${restaurant.name} culinary menu`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-[#141210]/75 to-[#141210]/65" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 sm:pt-32 pb-14 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="font-editorial italic text-sm text-stone-300">
              Live kitchen menu · {menuItems.length} dish{menuItems.length === 1 ? '' : 'es'}
            </div>
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-white leading-tight">
              Our Menu
            </h1>
            <p className="text-sm sm:text-base text-stone-300 leading-relaxed">
              Prepared fresh to order every day at {restaurant.name}. Prices exclude applicable taxes
              {restaurant.taxRatePercent > 0 ? ` (${restaurant.taxRatePercent}% GST)` : ''}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {restaurant.primaryQrToken && (
              <Link
                to={`/qr/${encodeURIComponent(restaurant.primaryQrToken)}`}
                className="min-h-[44px] px-5 py-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <span>Order Online / QR Menu</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ask on WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Main Menu Body */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-10">
        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-stone-200/80 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                data-testid="website-menu-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dishes, ingredients, or categories..."
                aria-label="Search menu dishes"
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-[#FAF8F4] border border-stone-200 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-900 focus:bg-white transition-colors"
              />
            </div>

            {/* Dietary Filter Buttons */}
            <div
              role="group"
              aria-label="Filter by dietary preference"
              className="flex items-center gap-1 p-1 bg-[#F2EDE4] rounded-xl overflow-x-auto"
            >
              {[
                { id: 'all', label: 'All' },
                { id: 'veg', label: 'Veg' },
                { id: 'non_veg', label: 'Non-Veg' },
                { id: 'egg', label: 'Egg' },
                { id: 'vegan', label: 'Vegan' },
              ].map((opt) => {
                const active = dietary === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`website-dietary-${opt.id}`}
                    onClick={() => setDietary(opt.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-white text-stone-950 shadow-xs'
                        : 'text-stone-600 hover:text-stone-950'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Filter Bar */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pt-1">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategoryId === 'all'
                    ? 'bg-[#141210] text-white'
                    : 'bg-[#FAF8F4] border border-stone-200 text-stone-700 hover:border-stone-400'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#141210] text-white'
                        : 'bg-[#FAF8F4] border border-stone-200 text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Grouped Dish Listings */}
        {groupedByCategory.length === 0 ? (
          <div className="py-16 text-center bg-white rounded-2xl border border-stone-200 space-y-3">
            <p className="font-editorial text-xl font-semibold text-stone-900">
              No dishes match your filter
            </p>
            <p className="text-sm text-stone-500">
              Try clearing your search or selecting a different category.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDietary('all');
                setSelectedCategoryId('all');
              }}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-[#141210] text-white text-xs font-semibold hover:bg-stone-800 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="space-y-14">
            {groupedByCategory.map(([categoryName, items], idx) => (
              <section key={categoryName} className="space-y-6">
                <div className="flex items-baseline justify-between border-b border-stone-200 pb-3.5">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono-num text-xs text-stone-400">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
                      {categoryName}
                    </h2>
                  </div>
                  <span className="font-mono-num text-xs text-stone-500">
                    {items.length} item{items.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
                  {items.map((item) => (
                    <article
                      key={item.id}
                      data-testid={`website-menu-item-${item.id}`}
                      className="group bg-white rounded-2xl border border-stone-200/80 overflow-hidden transition-all duration-200 hover:border-stone-300 hover:shadow-[0_14px_30px_-20px_rgba(20,18,16,0.2)]"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDish(item)}
                        aria-label={`View details for ${item.name}`}
                        className="w-full p-4 sm:p-5 flex gap-4 items-start text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-stone-900"
                      >
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-[#ECE7DE] shrink-0">
                          <DishThumb item={item} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <h3 className="font-editorial text-lg font-semibold text-stone-950 leading-snug group-hover:text-stone-700 transition-colors">
                              {item.name}
                            </h3>
                            {(() => {
                              const cardPricing = resolveDishCardPricing(
                                item.priceInr,
                                item.variants,
                                item.offerPriceInr
                              );
                              return (
                                <div className="text-right shrink-0 pt-0.5">
                                  <div className="inline-flex items-baseline gap-1.5">
                                    {cardPricing.hasOffer && cardPricing.originalDisplay && (
                                      <span className="font-mono-num text-xs text-stone-400 line-through">
                                        {cardPricing.originalDisplay}
                                      </span>
                                    )}
                                    <span
                                      className={`font-mono-num text-sm sm:text-[15px] font-bold ${
                                        cardPricing.hasOffer ? 'text-emerald-700' : 'text-stone-950'
                                      }`}
                                    >
                                      {cardPricing.sellingDisplay}
                                    </span>
                                  </div>
                                  {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                                    <div className="text-[10px] font-bold text-emerald-700 leading-tight">
                                      {cardPricing.maxDiscountPercent}% OFF
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                            <span
                              className={
                                item.dietaryType === 'veg' || item.dietaryType === 'vegan'
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-red-700 font-semibold'
                              }
                            >
                              {getDietaryLabel(item.dietaryType)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{item.prepTimeMins} min</span>
                            {item.isBestseller && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-stone-900">House Favorite</span>
                              </>
                            )}
                            {item.availabilityStatus !== 'available' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-medium">
                                  Currently unavailable
                                </span>
                              </>
                            )}
                          </div>

                          {item.description && (
                            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed line-clamp-2">
                              {item.description}
                            </p>
                          )}

                          {item.variants.length > 0 && (
                            <div className="pt-1 text-[11px] text-stone-500 font-mono-num truncate">
                              Portions:{' '}
                              {item.variants
                                .map(
                                  (v) =>
                                    `${v.name} (${formatInr(
                                      resolveVariantSellingPricing(item.priceInr, v).sellingPriceInr
                                    )})`
                                )
                                .join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <WebsiteDishModal
        dish={selectedDish}
        site={site}
        onClose={() => setSelectedDish(null)}
      />
    </div>
  );
}
