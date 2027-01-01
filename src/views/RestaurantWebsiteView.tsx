import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Store } from 'lucide-react';
import {
  buildRestaurantJsonLd,
  buildRestaurantSeoMeta,
  normalizeWebsitePageKey,
  type PublicRestaurantSitePayload,
} from '../lib/restaurant-website';
import { WebsiteShell } from '../components/website/WebsiteShell';
import { WebsiteHomePage, WebsiteMenuPage } from '../components/website/WebsiteHomeAndMenu';
import { WebsiteGalleryPage } from '../components/website/WebsiteGalleryPage';
import { WebsiteAboutPage } from '../components/website/WebsiteStoryReserveContact';
import {
  WebsiteContactPage,
  WebsitePrivacyPage,
} from '../components/website/WebsiteContactAndPrivacy';
import { QrCustomerView } from './QrCustomerView';
import {
  MaintenanceNoticeScreen,
  ModuleDisabledNoticeScreen,
} from '../components/ui/PlatformNotices';
import { ShopBrandLoader, saveCachedShopBrand } from '../components/website/ShopBrandLoader';

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string) {
  let tag = document.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!content) {
    if (tag && tag.dataset.rasoiosDynamic === '1') {
      tag.remove();
    }
    return;
  }
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    tag.dataset.rasoiosDynamic = '1';
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertLinkTag(rel: string, href: string, extraAttrs?: Record<string, string>) {
  let tag = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!tag) {
    tag = document.createElement('link');
    tag.setAttribute('rel', rel);
    tag.dataset.rasoiosDynamic = '1';
    document.head.appendChild(tag);
  }
  tag.setAttribute('href', href);
  if (extraAttrs) {
    for (const [k, v] of Object.entries(extraAttrs)) {
      tag.setAttribute(k, v);
    }
  }
}

export function RestaurantWebsiteView() {
  const { slug = '', page } = useParams<{ slug: string; page?: string }>();
  const activePage = normalizeWebsitePageKey(page);

  const {
    data: site,
    isLoading,
    isError,
    error,
  } = useQuery<PublicRestaurantSitePayload>({
    queryKey: ['public-restaurant-site', slug],
    queryFn: async () => {
      const res = await fetch(`/api/public/site/${encodeURIComponent(slug)}`);
      const body = await res.json();
      if (!res.ok || !body?.found) {
        const err = new Error(body?.error || 'Restaurant website not found') as Error & {
          code?: string;
          restaurantName?: string;
          logoUrl?: string;
        };
        err.code = body?.code;
        err.restaurantName = body?.restaurantName;
        err.logoUrl = body?.logoUrl;
        throw err;
      }
      return body as PublicRestaurantSitePayload;
    },
    enabled: Boolean(slug),
    staleTime: 0,
    retry: false,
  });

  // Scroll cleanly to top across page transitions
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [slug, activePage]);

  // Synchronize complete SEO metadata, canonical link, sitemap link, Google verification, Google Tag & Schema.org JSON-LD
  useEffect(() => {
    if (!site?.restaurant) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const seo = buildRestaurantSeoMeta({
      restaurant: site.restaurant,
      page: activePage,
      origin,
    });
    const jsonLd = buildRestaurantJsonLd(site, origin);

    document.title = seo.title;
    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'keywords', seo.keywords);
    upsertMetaTag('name', 'robots', 'index, follow');
    upsertMetaTag('property', 'og:type', 'website');
    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag('property', 'og:url', seo.canonicalUrl);
    upsertMetaTag('property', 'og:site_name', site.restaurant.name);
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', seo.title);
    upsertMetaTag('name', 'twitter:description', seo.description);

    if (seo.ogImage && !seo.ogImage.startsWith('data:')) {
      upsertMetaTag('property', 'og:image', seo.ogImage);
      upsertMetaTag('name', 'twitter:image', seo.ogImage);
    }

    upsertMetaTag('name', 'google-site-verification', seo.googleSiteVerification);
    upsertLinkTag('canonical', seo.canonicalUrl);
    upsertLinkTag('sitemap', seo.sitemapUrl, { type: 'application/xml', title: 'Sitemap' });

    // Upsert Schema.org Restaurant JSON-LD
    let ldScript = document.getElementById('restaurant-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'restaurant-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(jsonLd);

    // Load validated Google Tag (GA4 / Google Ads) dynamically if configured by the restaurant owner
    if (seo.googleTagId) {
      const existingGtag = document.querySelector(
        `script[data-rasoios-gtag="${seo.googleTagId}"]`
      );
      if (!existingGtag) {
        const script = document.createElement('script');
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(seo.googleTagId)}`;
        script.setAttribute('data-rasoios-gtag', seo.googleTagId);
        document.head.appendChild(script);

        const win = window as unknown as {
          dataLayer?: unknown[];
          gtag?: (...args: unknown[]) => void;
        };
        win.dataLayer = win.dataLayer || [];
        win.gtag = function gtag(...args: unknown[]) {
          win.dataLayer?.push(args);
        };
        win.gtag('js', new Date());
        win.gtag('config', seo.googleTagId);
      }
    }
  }, [site, activePage]);

  // Cache lightweight shop branding so repeat visits show the shop's own logo immediately
  useEffect(() => {
    if (!site?.restaurant || !slug) return;
    saveCachedShopBrand(slug, {
      name: site.restaurant.name,
      logoUrl: site.restaurant.logoUrl,
      brandColor: site.restaurant.brandColor,
    });
  }, [site?.restaurant, slug]);

  if (isLoading) {
    return <ShopBrandLoader slug={slug} />;
  }

  if (isError || !site || !site.found) {
    const errCode = (error as (Error & { code?: string }) | null)?.code;
    if (errCode === 'MAINTENANCE') {
      return (
        <MaintenanceNoticeScreen
          message={error instanceof Error ? error.message : undefined}
        />
      );
    }
    if (errCode === 'MODULE_DISABLED') {
      return (
        <ModuleDisabledNoticeScreen
          fullScreen
          moduleName="Shop Websites"
          description={error instanceof Error ? error.message : undefined}
          backTo="/"
          backLabel="Return Home"
        />
      );
    }
    if (errCode === 'WEBSITE_PAUSED') {
      const pausedErr = error as (Error & { restaurantName?: string; logoUrl?: string }) | null;
      const pausedName = pausedErr?.restaurantName?.trim() || 'This restaurant';
      return (
        <div
          data-testid="restaurant-website-paused"
          className="min-h-screen bg-[#FAF9F6] text-stone-900 flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-5">
            {pausedErr?.logoUrl ? (
              <img
                src={pausedErr.logoUrl}
                alt={pausedName}
                className="w-14 h-14 rounded-xl object-cover mx-auto border border-stone-200"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center mx-auto">
                <Store className="w-6 h-6" />
              </div>
            )}
            <div className="space-y-2">
              <h1 className="font-editorial text-2xl font-semibold text-stone-950">
                Temporarily Closed
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                {pausedErr?.message ||
                  `${pausedName}'s website is temporarily closed. Please check back shortly.`}
              </p>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div
        data-testid="restaurant-website-404"
        className="min-h-screen bg-[#FAF9F6] text-stone-900 flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-stone-100 text-stone-600 flex items-center justify-center mx-auto">
            <Store className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-editorial text-2xl font-semibold text-stone-950">
              Restaurant website not found
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">
              We couldn’t find an active restaurant page for “{slug}”. Please check the link and try
              again.
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return Home</span>
          </Link>
        </div>
      </div>
    );
  }

  // Dedicated /shop/:slug/menu ordering route: render the complete live ordering menu right on /shop/:slug/menu
  if (activePage === 'menu' && site.restaurant.primaryQrToken) {
    return <QrCustomerView tokenOverride={site.restaurant.primaryQrToken} />;
  }

  return (
    <WebsiteShell site={site} activePage={activePage}>
      {activePage === 'home' && <WebsiteHomePage site={site} />}
      {activePage === 'menu' && <WebsiteMenuPage site={site} />}
      {activePage === 'gallery' && <WebsiteGalleryPage site={site} />}
      {activePage === 'about' && <WebsiteAboutPage site={site} />}
      {activePage === 'contact' && <WebsiteContactPage site={site} />}
      {activePage === 'privacy' && <WebsitePrivacyPage site={site} />}
    </WebsiteShell>
  );
}
