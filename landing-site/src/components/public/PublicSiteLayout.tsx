import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronRight,
  Cpu,
  CreditCard,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Layers,
  Lock,
  Mail,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { RestoCraftLogo } from '../brand/RestoCraftBrand';
import {
  buildPlatformJsonLd,
  getPlatformPageSeoSpec,
  type PlatformPageKey,
} from '../../lib/platform-seo';

interface NavMenuItem {
  label: string;
  subtitle: string;
  to: string;
  key: PlatformPageKey;
  icon: LucideIcon;
}

const DESKTOP_PRIMARY_LINKS: Array<{ label: string; to: string; key: PlatformPageKey }> = [
  { label: 'Features', to: '/features', key: 'features' },
  { label: 'Solutions', to: '/solutions', key: 'solutions' },
  { label: 'Pricing', to: '/pricing', key: 'pricing' },
  { label: 'Customers', to: '/customers', key: 'customers' },
  { label: 'Contact', to: '/contact', key: 'contact' },
];

const DESKTOP_MORE_KEYS: PlatformPageKey[] = [
  'integrations',
  'security',
  'about',
  'faq',
  'customer',
  'create_shop',
  'privacy',
  'terms',
  'refund',
  'cookie',
];

const DESKTOP_MORE_ITEMS: Array<{
  label: string;
  subtitle: string;
  to: string;
  key: PlatformPageKey;
  icon: LucideIcon;
}> = [
  {
    label: 'Integrations & Hardware',
    subtitle: 'UPI QR, 80mm printers & WhatsApp',
    to: '/integrations',
    key: 'integrations',
    icon: Cpu,
  },
  {
    label: 'Security & Isolation',
    subtitle: '6-role RBAC & PostgreSQL isolation',
    to: '/security',
    key: 'security',
    icon: Lock,
  },
  {
    label: 'About RestoCraft',
    subtitle: 'Our mission & engineering standards',
    to: '/about',
    key: 'about',
    icon: Building2,
  },
  {
    label: 'Help Center & FAQ',
    subtitle: 'Answers on POS, KDS, QR & GST',
    to: '/faq',
    key: 'faq',
    icon: HelpCircle,
  },
  {
    label: 'Dining Customer Portal',
    subtitle: 'Browse restaurants & track orders',
    to: '/customer',
    key: 'customer',
    icon: Users,
  },
  {
    label: 'Shop Subdomain Studio',
    subtitle: 'Custom store URL & QR standees',
    to: '/create-shop',
    key: 'create_shop',
    icon: Globe,
  },
];

const MOBILE_PLATFORM_ITEMS: NavMenuItem[] = [
  {
    label: 'Home',
    subtitle: 'Platform overview & live preview',
    to: '/',
    key: 'home',
    icon: Home,
  },
  {
    label: 'Features & Modules',
    subtitle: 'POS, Kitchen Display, Waiter & BOM',
    to: '/features',
    key: 'features',
    icon: Layers,
  },
  {
    label: 'Hospitality Solutions',
    subtitle: 'Fine dining, cafes, cloud kitchens',
    to: '/solutions',
    key: 'solutions',
    icon: Sparkles,
  },
  {
    label: 'Pricing (INR)',
    subtitle: 'Zero-commission monthly & annual plans',
    to: '/pricing',
    key: 'pricing',
    icon: CreditCard,
  },
  {
    label: 'Integrations & Hardware',
    subtitle: 'UPI, 80mm thermal printers & Voice',
    to: '/integrations',
    key: 'integrations',
    icon: Cpu,
  },
  {
    label: 'Customer Stories',
    subtitle: 'Multi-branch results across India',
    to: '/customers',
    key: 'customers',
    icon: Users,
  },
];

const MOBILE_COMPANY_ITEMS: Array<{
  label: string;
  to: string;
  key: PlatformPageKey;
  icon: LucideIcon;
}> = [
  { label: 'About Us', to: '/about', key: 'about', icon: Building2 },
  { label: 'Security', to: '/security', key: 'security', icon: ShieldCheck },
  { label: 'Help & FAQ', to: '/faq', key: 'faq', icon: HelpCircle },
  { label: 'Contact Sales', to: '/contact', key: 'contact', icon: Mail },
];

const LEGAL_AND_PORTAL_LINKS: Array<{
  label: string;
  to: string;
  key: PlatformPageKey;
  icon: LucideIcon;
}> = [
  { label: 'Privacy Policy', to: '/privacy', key: 'privacy', icon: FileText },
  { label: 'Terms & Conditions', to: '/terms', key: 'terms', icon: FileText },
  { label: 'Refund Policy', to: '/refund-policy', key: 'refund', icon: FileText },
  { label: 'Cookie Policy', to: '/cookie-policy', key: 'cookie', icon: FileText },
];

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function usePlatformSeo(pageKey: PlatformPageKey) {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const spec = getPlatformPageSeoSpec(pageKey);
    const origin = window.location.origin;
    const canonicalUrl = `${origin}${spec.path}`;

    document.title = spec.title;
    upsertMetaTag('name', 'description', spec.description);
    upsertMetaTag('name', 'keywords', spec.keywords);
    upsertMetaTag('name', 'robots', spec.robotsIndex ? 'index, follow' : 'noindex, nofollow');
    upsertMetaTag('property', 'og:type', 'website');
    upsertMetaTag('property', 'og:title', spec.title);
    upsertMetaTag('property', 'og:description', spec.description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:site_name', 'RestoCraft');
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', spec.title);
    upsertMetaTag('name', 'twitter:description', spec.description);
    upsertLinkTag('canonical', canonicalUrl);

    const jsonLd = buildPlatformJsonLd(spec, origin);
    let scriptEl = document.head.querySelector<HTMLScriptElement>('script#platform-jsonld');
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = 'platform-jsonld';
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(jsonLd);
  }, [pageKey]);
}

export function PublicSiteLayout({
  activePage,
  sampleQrToken = 'SE-BLR-T1-A9X2',
  children,
}: {
  activePage: PlatformPageKey;
  sampleQrToken?: string;
  children: ReactNode;
}) {
  usePlatformSeo(activePage);
  const { theme, toggleTheme } = useAppStore();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<{
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    publicBannerEnabled?: boolean;
    publicBannerText?: string;
    publicBannerTone?: 'info' | 'warning' | 'feature';
  } | null>(null);
  const desktopMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/public/platform-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted && data) setPlatformConfig(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setDesktopMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setDesktopMoreOpen(false);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      if (
        desktopMoreOpen &&
        desktopMoreRef.current &&
        !desktopMoreRef.current.contains(e.target as Node)
      ) {
        setDesktopMoreOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [desktopMoreOpen]);

  const isMoreActive = DESKTOP_MORE_KEYS.includes(activePage);
  const showMaintenanceBanner = Boolean(platformConfig?.maintenanceMode);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {showMaintenanceBanner && (
        <div
          role="status"
          className="bg-amber-900 text-amber-50 text-xs font-medium px-4 py-2 text-center"
        >
          {platformConfig?.maintenanceMessage ||
            'Scheduled maintenance in progress. Please check back shortly.'}
        </div>
      )}
      {/* Unified 3-Zone Top Bar */}
      <header className="sticky top-0 z-50 bg-[#F8F7F4]/95 dark:bg-[#0F1419]/95 backdrop-blur-md border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            aria-label="RestoCraft Home"
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded-lg"
          >
            <RestoCraftLogo variant="horizontal" size="sm" />
          </Link>

          {/* Zone 2: Clean Typography Navigation Links + Desktop More Dropdown */}
          <nav
            aria-label="Primary"
            className="hidden lg:flex items-center gap-5 xl:gap-7 text-sm font-medium text-stone-600 dark:text-stone-300"
          >
            {DESKTOP_PRIMARY_LINKS.map((item) => {
              const isActive = activePage === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors underline-offset-8 ${
                    isActive
                      ? 'text-amber-800 dark:text-amber-400 font-semibold underline decoration-amber-700 dark:decoration-amber-400 decoration-2'
                      : 'hover:text-stone-900 dark:hover:text-white hover:underline decoration-stone-300 dark:decoration-stone-700'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}

            <div className="relative" ref={desktopMoreRef}>
              <button
                type="button"
                onClick={() => setDesktopMoreOpen((prev) => !prev)}
                aria-expanded={desktopMoreOpen}
                data-testid="desktop-more-btn"
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 transition-colors ${
                  isMoreActive || desktopMoreOpen
                    ? 'text-amber-800 dark:text-amber-400 font-semibold'
                    : 'hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <span>Resources</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    desktopMoreOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {desktopMoreOpen && (
                <div
                  data-testid="desktop-more-menu"
                  className="absolute right-0 mt-3 w-[560px] max-w-[calc(100vw-2rem)] rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161C23] shadow-xl p-4 space-y-3 z-50"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {DESKTOP_MORE_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const isActive = activePage === item.key;
                      return (
                        <Link
                          key={item.key}
                          to={item.to}
                          onClick={() => setDesktopMoreOpen(false)}
                          className={`flex items-start gap-3 p-2.5 rounded-xl transition-colors ${
                            isActive
                              ? 'bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                              : 'hover:bg-stone-50 dark:hover:bg-stone-800/70 text-stone-800 dark:text-stone-100'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-stone-100 dark:bg-stone-800 flex items-center justify-center shrink-0 text-amber-700 dark:text-amber-400">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold">{item.label}</div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                              {item.subtitle}
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>

                  <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-stone-500 dark:text-stone-400">
                    <span className="font-semibold uppercase tracking-[0.08em]">Legal</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        to="/privacy"
                        onClick={() => setDesktopMoreOpen(false)}
                        className="hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Privacy
                      </Link>
                      <Link
                        to="/terms"
                        onClick={() => setDesktopMoreOpen(false)}
                        className="hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Terms
                      </Link>
                      <Link
                        to="/refund-policy"
                        onClick={() => setDesktopMoreOpen(false)}
                        className="hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Refunds
                      </Link>
                      <Link
                        to="/cookie-policy"
                        onClick={() => setDesktopMoreOpen(false)}
                        className="hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Cookies
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Theme + Auth Actions + Mobile Drawer Button */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <Link
              to="/login"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs sm:text-sm font-semibold text-stone-800 dark:text-stone-100 hover:bg-white dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>

            <Link
              to="/register"
              className={`px-3 sm:px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                mobileMenuOpen ? 'hidden sm:inline-flex' : 'inline-flex'
              }`}
            >
              Register
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              data-testid="public-mobile-menu-btn"
              className={`lg:hidden w-10 h-10 rounded-xl border flex items-center justify-center transition-all shrink-0 active:scale-95 ${
                mobileMenuOpen
                  ? 'border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 shadow-xs'
                  : 'border-stone-200 dark:border-stone-700 bg-white/90 dark:bg-stone-900/80 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Full-Overlay Navigation Sheet (Native App Quality) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-16 bottom-0 z-40">
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-[#0D1B2A]/45 backdrop-blur-sm transition-opacity"
          />
          <nav
            aria-label="Mobile Navigation"
            data-testid="public-mobile-drawer"
            className="relative z-10 flex flex-col max-h-full bg-[#F7F5F0] dark:bg-[#0E1319] border-b border-stone-200/80 dark:border-stone-800 shadow-[0_24px_60px_-12px_rgba(13,27,42,0.28)]"
          >
            <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-3.5 pb-5 space-y-5">
              {/* Compact Welcome & Live Status Card */}
              <div className="rounded-2xl bg-gradient-to-r from-[#0D1B2A] via-[#152436] to-[#261B12] px-4 py-3 flex items-center justify-between gap-3 text-white shadow-sm">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-300/95">
                    RestoCraft Hospitality OS
                  </div>
                  <div className="text-xs text-stone-300 truncate mt-0.5">
                    POS · KDS · QR Ordering · 0% Commission
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-semibold text-emerald-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                  <span>Live</span>
                </span>
              </div>

              {/* Group 1: Platform & Product */}
              <div className="space-y-2">
                <div className="px-1 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                    Platform &amp; Solutions
                  </span>
                  <span className="text-[10px] font-medium text-stone-400 dark:text-stone-500">
                    6 modules
                  </span>
                </div>
                <div className="bg-white dark:bg-[#161C23] border border-stone-200/85 dark:border-stone-800 rounded-2xl divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden shadow-[0_2px_12px_-4px_rgba(13,27,42,0.06)]">
                  {MOBILE_PLATFORM_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.key;
                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`relative min-h-[58px] px-3.5 py-2.5 flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                          isActive
                            ? 'bg-gradient-to-r from-amber-50/95 via-amber-50/50 to-transparent dark:from-amber-950/45 dark:via-amber-950/20 dark:to-transparent'
                            : 'hover:bg-stone-50 dark:hover:bg-stone-800/50 active:bg-stone-100/80 dark:active:bg-stone-800/80'
                        }`}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-amber-700 dark:bg-amber-400"
                          />
                        )}
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                              isActive
                                ? 'bg-gradient-to-br from-amber-600 to-amber-800 text-white shadow-[0_4px_12px_-2px_rgba(180,83,9,0.45)]'
                                : 'bg-amber-50/80 dark:bg-stone-800/90 border border-amber-200/50 dark:border-stone-700/70 text-amber-800 dark:text-amber-400'
                            }`}
                          >
                            <Icon className="w-[18px] h-[18px]" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[14px] font-semibold tracking-[-0.01em] truncate ${
                                  isActive
                                    ? 'text-amber-950 dark:text-amber-200'
                                    : 'text-[#0D1B2A] dark:text-stone-100'
                                }`}
                              >
                                {item.label}
                              </span>
                              {item.key === 'pricing' && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-[9px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 shrink-0">
                                  0% Fee
                                </span>
                              )}
                            </div>
                            <div className="text-[11.5px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 ${
                            isActive
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-stone-300 dark:text-stone-600'
                          }`}
                        />
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Group 2: Company & Support */}
              <div className="space-y-2">
                <div className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                  Company &amp; Support
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {MOBILE_COMPANY_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.key;
                    const subHint =
                      item.key === 'about'
                        ? 'Our mission'
                        : item.key === 'security'
                          ? '6-role RBAC'
                          : item.key === 'faq'
                            ? 'Quick answers'
                            : 'Book a demo';
                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`p-3 rounded-2xl border flex items-center gap-2.5 transition-all active:scale-[0.98] shadow-[0_1px_4px_rgba(13,27,42,0.03)] ${
                          isActive
                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                            : 'bg-white dark:bg-[#161C23] border-stone-200/85 dark:border-stone-800 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-amber-700 text-white'
                              : 'bg-amber-50/90 dark:bg-stone-800 text-amber-800 dark:text-amber-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="block text-xs font-bold truncate text-[#0D1B2A] dark:text-stone-100">
                            {item.label}
                          </span>
                          <span className="block text-[10px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                            {subHint}
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Group 3: Portals & Legal Policies (Compact 2x2 Grid) */}
              <div className="space-y-2">
                <div className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                  Legal &amp; Policies
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {LEGAL_AND_PORTAL_LINKS.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.key;
                    const shortLabel = item.label.replace(' Policy', '');
                    return (
                      <Link
                        key={item.key}
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-[11.5px] font-medium transition-all active:scale-[0.98] ${
                          isActive
                            ? 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 font-semibold'
                            : 'bg-white/80 dark:bg-[#161C23]/80 border-stone-200/75 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span className="truncate">{shortLabel}</span>
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-stone-300 dark:text-stone-600 shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Auth Action Bar */}
            <div className="shrink-0 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-[#121820]/95 backdrop-blur-md border-t border-stone-200/90 dark:border-stone-800 shadow-[0_-10px_30px_-14px_rgba(13,27,42,0.16)] flex items-center gap-2.5">
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-stone-300/90 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center text-sm font-semibold text-[#0D1B2A] dark:text-stone-100 active:scale-[0.98] transition-all"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="flex-[1.45] min-h-[46px] rounded-xl bg-gradient-to-r from-amber-700 to-amber-800 hover:from-amber-800 hover:to-amber-900 text-white flex items-center justify-center gap-1.5 text-sm font-semibold shadow-[0_8px_20px_-6px_rgba(180,83,9,0.5)] active:scale-[0.98] transition-all"
              >
                <span>Register Restaurant</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Multi-Column SEO & Legal Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141A20]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-8">
            <div className="lg:col-span-4 space-y-3">
              <Link to="/" className="inline-flex items-center">
                <RestoCraftLogo variant="horizontal" size="sm" />
              </Link>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-xs">
                Multi-branch restaurant operating system connecting guest QR ordering, GST POS billing, live Kitchen Display queues, waiter service, and inventory recipes.
              </p>
              <div className="text-xs text-stone-500 dark:text-stone-400 space-y-1 pt-1">
                <div>100 Feet Road, Indiranagar · Bengaluru 560038</div>
                <div>
                  Support:{' '}
                  <a
                    href="mailto:support@restocraft.in"
                    className="font-medium text-stone-700 dark:text-stone-200 hover:underline"
                  >
                    support@restocraft.in
                  </a>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-stone-900 dark:text-stone-100">
                Platform
              </h3>
              <ul className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link to="/features" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Features &amp; Modules
                  </Link>
                </li>
                <li>
                  <Link to="/solutions" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Hospitality Solutions
                  </Link>
                </li>
                <li>
                  <Link to="/integrations" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Integrations &amp; POS
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Pricing Plans (INR)
                  </Link>
                </li>
                <li>
                  <Link to="/customers" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Customer Stories
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-stone-900 dark:text-stone-100">
                Company &amp; Portals
              </h3>
              <ul className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link to="/about" className="hover:text-stone-900 dark:hover:text-stone-100">
                    About RestoCraft
                  </Link>
                </li>
                <li>
                  <Link to="/security" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Security &amp; Isolation
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Contact &amp; Demo
                  </Link>
                </li>
                <li>
                  <Link to="/faq" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Help Center &amp; FAQ
                  </Link>
                </li>
                <li>
                  <Link to="/customer" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Dining Customer Portal
                  </Link>
                </li>
                <li>
                  <Link to="/create-shop" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Shop Subdomain &amp; QR
                  </Link>
                </li>
                <li>
                  <Link
                    to={`/qr/${sampleQrToken}`}
                    className="hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    Sample Table QR Menu
                  </Link>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-stone-900 dark:text-stone-100">
                Legal &amp; Access
              </h3>
              <ul className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link to="/privacy" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link
                    to="/refund-policy"
                    className="hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    Refund &amp; Cancellation Policy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/cookie-policy"
                    className="hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    Cookie &amp; Session Policy
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Owner &amp; Staff Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-stone-900 dark:hover:text-stone-100">
                    Register Restaurant
                  </Link>
                </li>
                <li>
                  <a href="/sitemap.xml" className="hover:text-stone-900 dark:hover:text-stone-100">
                    XML Sitemap
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-stone-500 dark:text-stone-400">
            <div>
              © {new Date().getFullYear()} RestoCraft Hospitality Technologies. All rights reserved.
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link to="/security" className="hover:text-stone-900 dark:hover:text-stone-200">
                Security
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/privacy" className="hover:text-stone-900 dark:hover:text-stone-200">
                Privacy
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/terms" className="hover:text-stone-900 dark:hover:text-stone-200">
                Terms
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/refund-policy" className="hover:text-stone-900 dark:hover:text-stone-200">
                Refunds
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/cookie-policy" className="hover:text-stone-900 dark:hover:text-stone-200">
                Cookies
              </Link>
              <span aria-hidden="true">·</span>
              <Link to="/contact" className="hover:text-stone-900 dark:hover:text-stone-200">
                Contact
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
