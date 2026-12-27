import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import {
  buildCategoryChapterSummaries,
  buildGoogleMapsDirectionsUrl,
  buildHomeExperiencePillars,
  buildRestaurantWebsitePath,
  getReadableTextOnHex,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';
import { formatInr } from '../../lib/restaurant-engine';
import { buildRestaurantPublicWhatsAppUrl } from '../../lib/whatsapp-account';

const PRIVATE_DINING_IMAGE = '/src/assets/images/site_private_dining_1797008831875.jpg';

/**
 * Editorial Manifesto & 3 Hospitality Pillars right below the Home Hero
 */
export function WebsiteHomeExperiencePillars({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant } = site;
  const pillars = useMemo(() => buildHomeExperiencePillars(site), [site]);

  return (
    <section
      data-testid="website-home-pillars"
      className="border-b border-stone-200/80 bg-[#FAF8F4]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24 space-y-8 sm:space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
          <div className="lg:col-span-7 space-y-2.5">
            <div className="font-editorial italic text-sm text-stone-500">
              Welcome to {restaurant.name}
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-[1.14]">
              Honest cooking, warm conversation, and a dining room designed to linger in
            </h2>
          </div>
          <p className="lg:col-span-5 text-sm sm:text-base text-stone-600 leading-relaxed">
            From the first aroma of whole spices to the last course on the table, every detail of
            our service is built around genuine flavor, transparent pricing, and unhurried comfort.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10 pt-8 border-t border-stone-200/90">
          {pillars.map((pillar) => (
            <div key={pillar.number} className="space-y-3">
              <div className="font-mono-num text-xs text-stone-400">{pillar.number}</div>
              <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-stone-950">
                {pillar.title}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed">{pillar.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Live Menu Chapters Index — lets guests explore every category directly from Home
 */
export function WebsiteHomeMenuChapters({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, categories, menuItems } = site;
  const chapters = useMemo(
    () => buildCategoryChapterSummaries(categories, menuItems, 6),
    [categories, menuItems]
  );

  if (chapters.length === 0) return null;

  return (
    <section
      data-testid="website-home-chapters"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-14 sm:pb-20 lg:pb-28 space-y-8 sm:space-y-10"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200/90 pb-6">
        <div className="space-y-2">
          <div className="font-editorial italic text-sm text-stone-500">Menu chapters</div>
          <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
            Explore by Course &amp; Style
          </h2>
          <p className="text-sm text-stone-600 max-w-xl">
            Browse every chapter of our live kitchen menu — select any course to jump straight to
            its dishes, dietary labels, and portion prices.
          </p>
        </div>
        <Link
          to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
          className="group inline-flex items-center gap-2 text-sm font-semibold text-stone-900 hover:text-stone-600 transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Full Menu</span>
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 lg:gap-6">
        {chapters.map((chapter, idx) => (
          <Link
            key={chapter.id}
            data-testid={`website-home-chapter-${chapter.id}`}
            to={`${buildRestaurantWebsitePath(restaurant.slug, 'menu')}?category=${chapter.id}`}
            className="group relative overflow-hidden bg-white rounded-2xl border border-stone-200/80 p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-stone-300 hover:shadow-[0_18px_36px_-22px_rgba(20,18,16,0.22)]"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              style={{ backgroundColor: sanitizeBrandHex(restaurant.brandColor) }}
            />
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-stone-400 font-mono-num">
                <span>{String(idx + 1).padStart(2, '0')}.</span>
                <span>
                  {chapter.itemCount} dish{chapter.itemCount === 1 ? '' : 'es'}
                </span>
              </div>
              <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-stone-950 group-hover:text-stone-700 transition-colors">
                {chapter.name}
              </h3>
              <p className="text-sm text-stone-600 leading-relaxed line-clamp-2">
                {chapter.description ||
                  `Featuring ${chapter.sampleDishNames.join(', ')}${chapter.itemCount > 3 ? ' and more freshly prepared plates' : ''}.`}
              </p>
            </div>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-xs">
              <span className="font-mono-num font-semibold text-stone-800">
                {chapter.startingPriceInr !== null
                  ? `From ${formatInr(chapter.startingPriceInr)}`
                  : 'Fresh daily'}
              </span>
              <span className="font-semibold text-stone-500 group-hover:text-stone-950 transition-colors inline-flex items-center gap-1">
                <span>Browse</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

/**
 * Dining Occasions, Spaces & Practical Visit Guide on Home Page
 */
export function WebsiteHomeOccasionsAndVisit({ site }: { site: PublicRestaurantSitePayload }) {
  const { restaurant, diningZones } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const mapsUrl = buildGoogleMapsDirectionsUrl(restaurant.name, restaurant.address);
  const whatsappUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: restaurant.whatsapp,
    fallbackPhone: restaurant.phone,
    restaurantName: restaurant.name,
  });
  const telHref = restaurant.phone ? `tel:${restaurant.phone.replace(/[^+\d]/g, '')}` : '';

  const describeZoneFallback = (zoneName: string, index: number): string => {
    const lower = zoneName.toLowerCase();
    if (/window|sun|daylight|corner|booth/.test(lower)) {
      return 'Natural light by afternoon and warm candlelit intimacy after dusk—ideal for quiet conversations and relaxed meals for two.';
    }
    if (/terrace|patio|outdoor|rooftop|garden|balcony|courtyard|lawn/.test(lower)) {
      return 'Open-air seating surrounded by evening breeze and soft ambient lighting for unhurried gatherings under the sky.';
    }
    if (/private|vip|banquet|cabin|celebration|family/.test(lower)) {
      return 'A secluded setting tailored for milestone dinners, family feasts, and dedicated table hosting with custom pacing.';
    }
    if (/bar|lounge|counter|chef/.test(lower)) {
      return 'Lively front-row seating with effortless energy—perfect for small plates, signature beverages, and casual catch-ups.';
    }
    const fallbacks = [
      'The vibrant heart of our dining room—thoughtfully spaced seating with attentive service for everyday lunches and family dinners.',
      'A calmer pocket of the restaurant arranged for comfortable acoustics, relaxed pacing, and unhurried conversation.',
      'Flexible table configurations designed to welcome larger groups, weekend celebrations, and shared multi-course feasts.',
    ];
    return fallbacks[index % fallbacks.length];
  };

  const occasionItems =
    diningZones.length > 0
      ? diningZones.slice(0, 4).map((zone, idx) => ({
          title: zone.name,
          meta: `${zone.tableCount} table${zone.tableCount === 1 ? '' : 's'} · ${zone.totalSeats} seats`,
          availability:
            zone.tableCount > 0
              ? zone.availableTablesNow > 0
                ? `${zone.availableTablesNow} open now`
                : 'Currently seated'
              : '',
          isOpenNow: zone.availableTablesNow > 0,
          body: zone.description || describeZoneFallback(zone.name, idx),
        }))
      : [
          {
            title: 'Everyday Lunches & Dinners',
            meta: 'Walk-in & table dining',
            availability: '',
            isOpenNow: false,
            body: 'Relaxed table service for couples, colleagues, and friends seeking freshly prepared regional favorites.',
          },
          {
            title: 'Family Feasts & Milestones',
            meta: 'Generous sharing courses',
            availability: '',
            isOpenNow: false,
            body: 'Celebrate birthdays, anniversaries, and weekend family gatherings around abundant, slow-cooked plates.',
          },
          {
            title: 'Group Dining & Private Hosting',
            meta: 'Direct hospitality desk',
            availability: '',
            isOpenNow: false,
            body: 'Coordinate larger tables, custom course pacing, or bespoke menus directly with our restaurant manager.',
          },
        ];

  const multiBranches = site.branches.length > 1 ? site.branches : [];

  return (
    <section
      data-testid="website-home-occasions"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 lg:pt-28 space-y-14"
    >
      {/* Top Split: Dining Atmosphere & Live Spaces */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
        <div className="lg:col-span-5">
          <div className="h-full min-h-[300px] rounded-2xl overflow-hidden bg-stone-200">
            <img
              src={PRIVATE_DINING_IMAGE}
              alt={`Evening dining setting at ${restaurant.name}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-center space-y-7">
          <div className="space-y-2.5">
            <div className="font-editorial italic text-sm text-stone-500">
              Spaces &amp; gatherings
            </div>
            <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              A table for quiet dinners, lively feasts, and every occasion in between
            </h2>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Every corner of {restaurant.name} is arranged for comfortable acoustics, warm
              lighting, and thoughtful pacing—whether you are dropping in for an unhurried meal or
              celebrating with everyone around one table.
            </p>
          </div>

          <div className="divide-y divide-stone-200/90 border-y border-stone-200/90">
            {occasionItems.map((occ) => (
              <div key={occ.title} className="py-4 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-editorial text-lg font-semibold text-stone-950">
                    {occ.title}
                  </h3>
                  <div className="flex items-center gap-2.5 font-mono-num text-xs">
                    <span className="text-stone-500">{occ.meta}</span>
                    {occ.availability && (
                      <>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span
                          className={
                            occ.isOpenNow
                              ? 'text-emerald-700 font-semibold'
                              : 'text-stone-500 font-medium'
                          }
                        >
                          {occ.availability}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-sm text-stone-600 leading-relaxed">{occ.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Branch Real Locations Directory (auto-shown when a restaurant operates >1 branch) */}
      {multiBranches.length > 0 && (
        <div data-testid="website-home-branches" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200/90 pb-4">
            <div className="space-y-1">
              <div className="font-editorial italic text-sm text-stone-500">Our locations</div>
              <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
                {multiBranches.length} Active Dining Rooms
              </h3>
            </div>
            <span className="text-xs text-stone-500">
              All branches synced with {restaurant.name}&apos;s live kitchen menu
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {multiBranches.map((branch) => {
              const branchMapUrl = buildGoogleMapsDirectionsUrl(
                `${restaurant.name} ${branch.name}`,
                [branch.address, branch.city].filter(Boolean).join(', ')
              );
              return (
                <div
                  key={branch.id}
                  className="bg-white rounded-2xl border border-stone-200/80 p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-stone-500">{branch.city}</div>
                    <h4 className="font-editorial text-xl font-semibold text-stone-950">
                      {branch.name}
                    </h4>
                    {branch.address && (
                      <p className="text-sm text-stone-600 leading-relaxed">{branch.address}</p>
                    )}
                  </div>
                  <div className="pt-4 border-t border-stone-100 space-y-1.5 text-xs text-stone-600">
                    {branch.openingHours && (
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{branch.openingHours}</span>
                      </div>
                    )}
                    {branch.phone && (
                      <div className="flex items-center gap-2 font-mono-num">
                        <Phone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span>{branch.phone}</span>
                      </div>
                    )}
                    {branchMapUrl && (
                      <a
                        href={branchMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 pt-1 font-semibold text-stone-900 hover:underline"
                      >
                        <span>Directions</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Practical Plan Your Visit Editorial Strip */}
      <div className="bg-white rounded-2xl border border-stone-200/80 p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-4 space-y-2">
          <div className="font-editorial italic text-sm text-stone-500">Plan your visit</div>
          <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950">
            Find Us in {restaurant.city || 'Town'}
          </h3>
          <p className="text-sm text-stone-600 leading-relaxed">
            Walk-ins are warmly welcomed every day, and our live menu is always up to date online.
          </p>
        </div>

        <div className="lg:col-span-5 space-y-3.5 text-sm text-stone-700 border-t lg:border-t-0 lg:border-l border-stone-200/80 pt-5 lg:pt-0 lg:pl-8">
          {restaurant.address && (
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-stone-400 shrink-0 mt-1" />
              <div className="space-y-1">
                <div className="font-medium text-stone-950">{restaurant.address}</div>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 hover:text-stone-950 hover:underline"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
          {restaurant.businessHours && (
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
              <span>{restaurant.businessHours}</span>
            </div>
          )}
          {restaurant.phone && (
            <div className="flex items-center gap-4 pt-1">
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 text-xs font-mono-num font-semibold text-stone-900 hover:underline"
              >
                <Phone className="w-3.5 h-3.5 text-stone-400" />
                <span>{restaurant.phone}</span>
              </a>
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 flex flex-col gap-2.5">
          <Link
            to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
            style={{ backgroundColor: accent, color: accentText }}
          >
            <span>Explore Live Menu</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-900 text-xs sm:text-sm font-semibold inline-flex items-center justify-center whitespace-nowrap transition-colors"
          >
            Contact &amp; Inquiries
          </Link>
        </div>
      </div>
    </section>
  );
}
