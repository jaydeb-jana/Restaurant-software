import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  MapPin,
  Menu,
  Phone,
  Store,
  X,
} from 'lucide-react';
import {
  WEBSITE_PAGES,
  buildRestaurantSitemapPath,
  buildRestaurantWebsitePath,
  getReadableTextOnHex,
  sanitizeBrandHex,
  sanitizePublicWebsiteDescription,
  type PublicRestaurantSitePayload,
  type WebsitePageKey,
} from '../../lib/restaurant-website';
import { buildRestaurantPublicWhatsAppUrl } from '../../lib/whatsapp-account';
import { WebsiteAccountControls } from './WebsiteAccountControls';

function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

interface WebsiteShellProps {
  site: PublicRestaurantSitePayload;
  activePage: WebsitePageKey;
  children: React.ReactNode;
}

const DRAWER_SUBTITLES: Record<WebsitePageKey, string> = {
  home: 'Welcome & signature highlights',
  menu: 'Live dishes, dietary filters & prices',
  gallery: 'Dining room, kitchen & plates',
  about: 'Heritage, craft & dining spaces',
  contact: 'Location, hours & direct desk',
  privacy: 'Guest data protection charter',
};

export function WebsiteShell({ site, activePage, children }: WebsiteShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const { restaurant } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const whatsappUrl = buildRestaurantPublicWhatsAppUrl({
    whatsapp: restaurant.whatsapp,
    fallbackPhone: restaurant.phone,
    restaurantName: restaurant.name,
  });
  const telHref = restaurant.phone ? `tel:${restaurant.phone.replace(/[^+\d]/g, '')}` : '';

  const primaryCtaPage: WebsitePageKey = activePage === 'menu' ? 'contact' : 'menu';
  const primaryCtaLabel = activePage === 'menu' ? 'Contact Us' : 'Explore Menu';

  // Pages that begin with a dark editorial masthead use transparent white-ink navbar until scrolled
  const hasDarkMasthead =
    activePage === 'menu' || activePage === 'about' || activePage === 'contact';

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 36);
      if (progressBarRef.current) {
        const maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const progress = Math.min(1, Math.max(0, y / maxScroll));
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [activePage]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activePage, restaurant.slug]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const overDarkHero = hasDarkMasthead && !scrolled && !mobileMenuOpen;

  return (
    <div
      data-testid="restaurant-website-shell"
      className="min-h-screen bg-[#FAF8F4] text-stone-900 flex flex-col selection:bg-stone-900 selection:text-white"
    >
      {/* Top Bar Contract: Exact 3 Zones separated by gap-8 */}
      <header
        className={`fixed top-0 inset-x-0 z-40 h-16 lg:h-[76px] transition-colors duration-300 ${
          overDarkHero
            ? 'bg-gradient-to-b from-[#0E0D0B]/70 to-transparent border-b border-white/10 text-white'
            : 'bg-[#FAF8F4]/95 backdrop-blur-md border-b border-stone-200/80 text-stone-950 shadow-[0_1px_16px_rgba(20,18,16,0.04)]'
        }`}
      >
        <div className="max-w-7xl mx-auto h-full px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to={buildRestaurantWebsitePath(restaurant.slug, 'home')}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-stone-500 rounded-md"
          >
            {restaurant.logoUrl ? (
              <img
                src={restaurant.logoUrl}
                alt={restaurant.name}
                referrerPolicy="no-referrer"
                className={`w-8 h-8 rounded-lg object-contain p-0.5 shrink-0 transition-colors ${
                  overDarkHero
                    ? 'bg-white/95 border border-white/25'
                    : 'bg-white border border-stone-200/90'
                }`}
              />
            ) : (
              <span
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <Store className="w-4 h-4" />
              </span>
            )}
            <span
              data-testid="website-brand-name"
              className={`font-editorial text-base sm:text-lg xl:text-xl font-semibold tracking-tight max-w-[160px] sm:max-w-[260px] lg:max-w-none truncate lg:overflow-visible lg:whitespace-nowrap transition-colors ${
                overDarkHero ? 'text-white' : 'text-stone-950'
              }`}
            >
              {restaurant.name}
            </span>
          </Link>

          {/* Zone 2: Clean Single-Line Text Navigation Links (Desktop) */}
          <nav
            aria-label="Website pages"
            className="hidden md:flex items-center gap-4 lg:gap-5 xl:gap-7 text-sm font-medium"
          >
            {WEBSITE_PAGES.map((page) => {
              const isActive = activePage === page.key;
              return (
                <Link
                  key={page.key}
                  to={buildRestaurantWebsitePath(restaurant.slug, page.key)}
                  data-testid={`website-nav-${page.key}`}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    overDarkHero
                      ? isActive
                        ? 'text-white font-semibold'
                        : 'text-stone-200/85 hover:text-white'
                      : isActive
                        ? 'text-stone-950 font-semibold'
                        : 'text-stone-600 hover:text-stone-950'
                  }`}
                >
                  {page.shortLabel}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 bottom-0 h-[1.5px] transition-transform duration-200 origin-left ${
                      isActive ? 'scale-x-100' : 'scale-x-0'
                    }`}
                    style={{ backgroundColor: overDarkHero ? '#F5EFE6' : accent }}
                  />
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Customer Wallet Balance, Profile Icon, Primary CTA & Mobile Drawer Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <WebsiteAccountControls restaurant={restaurant} overDarkHero={overDarkHero} />

            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, primaryCtaPage)}
              data-testid="website-header-cta"
              className="hidden lg:inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4.5 py-2 rounded-xl text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 transition-all duration-200 hover:-translate-y-[1px] hover:brightness-105 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-stone-900"
              style={{
                backgroundColor: accent,
                color: accentText,
                boxShadow: `0 6px 18px -6px ${accent}80`,
              }}
            >
              <span>{primaryCtaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Link>

            <button
              type="button"
              data-testid="website-mobile-menu-btn"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className={`md:hidden w-10 h-10 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                overDarkHero
                  ? 'text-white hover:bg-white/10'
                  : 'text-stone-900 hover:bg-stone-200/60'
              }`}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {/* Ultra-thin GPU-composited reading progress hairline */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 h-[2px] pointer-events-none overflow-hidden"
        >
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left will-change-transform"
            style={{
              backgroundColor: overDarkHero ? '#F5EFE6' : accent,
              transform: 'scaleX(0)',
              opacity: scrolled ? 0.85 : 0,
              transition: 'opacity 200ms ease',
            }}
          />
        </div>
      </header>

      {/* Editorial Full-Height Mobile Navigation Sheet (Portaled cleanly above page) */}
      {mobileMenuOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
            className="fixed inset-0 z-50 md:hidden flex justify-end"
          >
            {/* Dimmed Backdrop */}
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="site-backdrop-enter fixed inset-0 bg-[#0D0C0A]/55 backdrop-blur-[2px]"
            />

            {/* Slide-Over Hospitality Drawer */}
            <aside
              data-testid="website-mobile-drawer"
              className="site-drawer-enter relative z-10 w-[88vw] max-w-[360px] h-full bg-[#FAF8F4] text-stone-900 shadow-2xl border-l border-stone-200/80 flex flex-col overflow-hidden"
            >
              {/* Brand Accent Top Hairline */}
              <div className="h-[2px] w-full shrink-0" style={{ backgroundColor: accent }} />

              {/* Drawer Header */}
              <div className="px-6 py-4 border-b border-stone-200/80 flex items-center justify-between gap-3 shrink-0 bg-white/70">
                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, 'home')}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 min-w-0"
                >
                  {restaurant.logoUrl ? (
                    <img
                      src={restaurant.logoUrl}
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-contain bg-white border border-stone-200/90 p-0.5 shrink-0"
                    />
                  ) : (
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      <Store className="w-4 h-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="font-editorial text-lg font-semibold text-stone-950 truncate leading-tight">
                      {restaurant.name}
                    </div>
                    {restaurant.city && (
                      <div className="text-[11px] text-stone-500 truncate">{restaurant.city}</div>
                    )}
                  </div>
                </Link>

                <button
                  type="button"
                  data-testid="website-mobile-drawer-close"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-10 h-10 rounded-full border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Refined Numbered Editorial Links */}
              <nav
                aria-label="Mobile website pages"
                className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-stone-200/75"
              >
                {WEBSITE_PAGES.map((page, index) => {
                  const isActive = activePage === page.key;
                  return (
                    <Link
                      key={page.key}
                      to={buildRestaurantWebsitePath(restaurant.slug, page.key)}
                      data-testid={`website-mobile-nav-${page.key}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className="group relative flex items-center justify-between gap-4 py-4 min-h-[58px] transition-colors"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className="font-mono-num text-[11px] pt-1.5 shrink-0 transition-colors"
                          style={{ color: isActive ? accent : '#A8A29E' }}
                        >
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`font-editorial text-[20px] leading-snug transition-colors ${
                              isActive
                                ? 'font-semibold text-stone-950'
                                : 'font-medium text-stone-700 group-hover:text-stone-950'
                            }`}
                          >
                            {page.label}
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5 truncate">
                            {DRAWER_SUBTITLES[page.key]}
                          </div>
                        </div>
                      </div>

                      {isActive ? (
                        <span
                          className="text-[11px] font-medium tracking-wide shrink-0"
                          style={{ color: accent }}
                        >
                          Active
                        </span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                      )}
                    </Link>
                  );
                })}
              </nav>

              {/* Hospitality Footer & Primary Action */}
              <div className="px-6 py-5 bg-white border-t border-stone-200/80 space-y-4 shrink-0">
                {(restaurant.businessHours || telHref || whatsappUrl) && (
                  <div className="space-y-2 text-xs text-stone-600">
                    {restaurant.businessHours && (
                      <div className="flex items-center gap-2 text-stone-500">
                        <Clock className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                        <span className="truncate">{restaurant.businessHours}</span>
                      </div>
                    )}
                    {(telHref || whatsappUrl) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                        {telHref && (
                          <a
                            href={telHref}
                            className="inline-flex items-center gap-1.5 font-mono-num font-semibold text-stone-900 hover:underline"
                          >
                            <Phone className="w-3.5 h-3.5 text-stone-400" />
                            <span>{restaurant.phone}</span>
                          </a>
                        )}
                        {whatsappUrl && (
                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <Link
                  to={buildRestaurantWebsitePath(restaurant.slug, primaryCtaPage)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-between transition-opacity hover:opacity-92"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  <span>{primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </div>
            </aside>
          </div>,
          document.body
        )}

      {/* Active Page Content with subtle page-switch entrance settle */}
      <main key={`${restaurant.slug}:${activePage}`} className="flex-1 site-page-enter">
        {children}
      </main>

      {/* Luxury Hospitality Architectural Footer */}
      <footer className="bg-[#11100E] text-stone-300 border-t border-stone-800/80">
        {/* Subtle brand accent hairline */}
        <div className="h-[2px] w-full opacity-80" style={{ backgroundColor: accent }} />

        <div className={`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-16 lg:py-20 ${activePage === 'home' ? 'pb-28 md:pb-16 lg:pb-20' : 'pb-14 sm:pb-16 lg:pb-20'}`}>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-12 pb-14 border-b border-stone-800/80">
            {/* Brand Signature */}
            <div className="md:col-span-5 space-y-5">
              <div className="flex items-center gap-3.5">
                {restaurant.logoUrl && (
                  <img
                    src={restaurant.logoUrl}
                    alt={restaurant.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-contain bg-white p-1 shrink-0"
                  />
                )}
                <div>
                  <div className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-50 leading-none">
                    {restaurant.name}
                  </div>
                  {restaurant.city && (
                    <div className="text-xs text-stone-400 mt-1.5">{restaurant.city}</div>
                  )}
                </div>
              </div>
              <p className="text-sm text-stone-400 leading-relaxed max-w-md">
                {restaurant.tagline ||
                  sanitizePublicWebsiteDescription(
                    restaurant.description,
                    `Seasonally inspired recipes, gracious table hospitality, and memorable evenings at ${restaurant.name}.`
                  )}
              </p>
              {restaurant.gstin && (
                <p className="text-xs font-mono-num text-stone-500">GSTIN · {restaurant.gstin}</p>
              )}
            </div>

            {/* 6 Website Pages Directory */}
            <div className="md:col-span-3 space-y-4">
              <div className="font-editorial text-base font-medium text-stone-100">The House</div>
              <ul className="space-y-3 text-sm">
                {WEBSITE_PAGES.map((page) => (
                  <li key={page.key}>
                    <Link
                      to={buildRestaurantWebsitePath(restaurant.slug, page.key)}
                      className="text-stone-400 hover:text-white transition-colors inline-flex items-center gap-1.5"
                    >
                      <span>{page.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Visit & Hospitality Desk */}
            <div className="md:col-span-4 space-y-4 text-sm">
              <div className="font-editorial text-base font-medium text-stone-100">
                Dining Desk &amp; Hours
              </div>
              {restaurant.address && (
                <div className="flex items-start gap-2.5 text-stone-400 leading-relaxed">
                  <MapPin className="w-4 h-4 text-stone-500 shrink-0 mt-1" />
                  <span>{restaurant.address}</span>
                </div>
              )}
              {restaurant.businessHours && (
                <div className="flex items-start gap-2.5 text-stone-400">
                  <Clock className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" />
                  <span>{restaurant.businessHours}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4 pt-2">
                {telHref && (
                  <a
                    href={telHref}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-200 hover:text-white transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span className="font-mono-num">{restaurant.phone}</span>
                  </a>
                )}
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>WhatsApp Concierge</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="pt-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
            <div>
              © {new Date().getFullYear()} {restaurant.name}. All rights reserved.
            </div>
            <div className="flex flex-wrap items-center gap-5">
              {restaurant.primaryQrToken && (
                <Link
                  to={`/qr/${encodeURIComponent(restaurant.primaryQrToken)}`}
                  className="text-stone-300 hover:text-white transition-colors"
                >
                  Digital Table Menu
                </Link>
              )}
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'gallery')}
                className="text-stone-300 hover:text-white transition-colors"
              >
                Photo Gallery
              </Link>
              <Link
                to={buildRestaurantWebsitePath(restaurant.slug, 'privacy')}
                data-testid="website-footer-privacy"
                className="text-stone-300 hover:text-white transition-colors"
              >
                Privacy Policy
              </Link>
              <a
                href={buildRestaurantSitemapPath(restaurant.slug)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="website-footer-sitemap"
                className="text-stone-400 hover:text-white transition-colors"
              >
                Sitemap
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Sticky Mobile Quick-Action Bar (appears cleanly once scrolled past hero) */}
      {activePage === 'home' && scrolled && !mobileMenuOpen && (
        <div
          className="md:hidden fixed bottom-0 inset-x-0 z-30 px-3 pt-2.5 bg-[#FAF8F4]/95 backdrop-blur-md border-t border-stone-200/90 shadow-[0_-10px_30px_-14px_rgba(20,18,16,0.18)]"
          style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
        >
          <div className="flex items-center gap-2 max-w-md mx-auto">
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'menu')}
              className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-xs font-bold tracking-tight transition-transform active:scale-[0.98] shadow-sm"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <span>Order Menu</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Link>
            {telHref && (
              <a
                href={telHref}
                aria-label={`Call ${restaurant.name}`}
                className="w-11 h-11 rounded-xl border border-stone-200 bg-white text-stone-800 inline-flex items-center justify-center shrink-0 active:scale-[0.97]"
              >
                <Phone className="w-4 h-4" />
              </a>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp ${restaurant.name}`}
                className="w-11 h-11 rounded-xl border border-[#25D366] bg-[#25D366] hover:bg-[#1fb959] text-white inline-flex items-center justify-center shrink-0 shadow-sm active:scale-[0.97] transition-colors"
              >
                <WhatsAppIcon className="w-5 h-5" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
