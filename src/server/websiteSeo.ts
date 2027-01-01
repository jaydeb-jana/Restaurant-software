import type { Request } from 'express';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { branches, customerFeedback, menuItems, tenants } from '../db/schema.ts';
import { escapeHtmlAttr } from '../lib/subdomain.ts';
import { injectShopBrandSplashHtml } from './shopSplashHtml.ts';
import {
  buildRestaurantJsonLd,
  buildRestaurantSeoMeta,
  extractGoogleVerificationCode,
  normalizeGoogleTagId,
  normalizeWebsitePageKey,
  sanitizeBrandHex,
  type PublicWebsiteSeoConfig,
  type WebsitePageKey,
} from '../lib/restaurant-website.ts';

const SITE_ROUTE_REGEX = /^\/(?:shop|site)\/([a-z0-9][a-z0-9-]{0,79})(?:\/([a-z0-9-]+))?\/?$/i;

export function parsePublicSiteRoutePath(
  pathname: string
): { slug: string; page: WebsitePageKey } | null {
  const cleanPath = (pathname || '').split('?')[0];
  if (cleanPath.toLowerCase().endsWith('/sitemap.xml')) return null;
  const match = cleanPath.match(SITE_ROUTE_REGEX);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  const page = normalizeWebsitePageKey(match[2] || 'home');
  return { slug, page };
}

export function getPublicRequestOrigin(req: Request): string {
  const envOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envOrigin && /^https?:\/\//i.test(envOrigin)) {
    return envOrigin;
  }
  const rawProto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString();
  const proto = rawProto.split(',')[0].trim() || 'http';
  const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').toString();
  const host = rawHost.split(',')[0].trim();
  return `${proto}://${host}`;
}

export interface RestaurantSeoSnapshot {
  restaurant: {
    id: number;
    slug: string;
    name: string;
    tagline: string;
    description: string;
    logoUrl: string;
    coverImageUrl: string;
    brandColor: string;
    phone: string;
    address: string;
    city: string;
    gstin: string;
    businessHours: string;
    currency: string;
    onlineOrderingEnabled: boolean;
    taxRatePercent: number;
    serviceChargePercent: number;
    deliveryChargeInr: number;
    loyaltyPointsPer100Inr: number;
    loyaltyRedeemValueInr: number;
    socialLinks: { instagram?: string; website?: string; whatsapp?: string };
    primaryQrToken: string | null;
    customSubdomainUrl: string | null;
    seo: PublicWebsiteSeoConfig;
  };
  stats: {
    totalDishes: number;
    totalCategories: number;
    totalTables: number;
    availableTablesNow: number;
    totalSeats: number;
    diningRoomCount: number;
    averageRating: number | null;
    averageFoodRating: number | null;
    averageServiceRating: number | null;
    reviewCount: number;
    vegDishCount: number;
    nonVegDishCount: number;
    eggDishCount: number;
    minDishPriceInr: number | null;
    maxDishPriceInr: number | null;
    avgPrepTimeMins: number | null;
    completedOrderCount: number;
    teamCount: number;
    branchCount: number;
  };
}

export function extractSeoConfigFromSocialJson(
  socialJson: unknown
): PublicWebsiteSeoConfig {
  const raw =
    socialJson && typeof socialJson === 'object' && 'seo' in socialJson
      ? (socialJson as { seo?: Record<string, unknown> }).seo
      : undefined;
  return {
    metaTitle: typeof raw?.metaTitle === 'string' ? raw.metaTitle.trim() : '',
    metaDescription: typeof raw?.metaDescription === 'string' ? raw.metaDescription.trim() : '',
    keywords: typeof raw?.keywords === 'string' ? raw.keywords.trim() : '',
    googleTagId:
      typeof raw?.googleTagId === 'string' ? normalizeGoogleTagId(raw.googleTagId) || '' : '',
    googleSiteVerification:
      typeof raw?.googleSiteVerification === 'string'
        ? extractGoogleVerificationCode(raw.googleSiteVerification) || ''
        : '',
  };
}

export async function fetchRestaurantSiteSeoSnapshot(
  slug: string
): Promise<RestaurantSeoSnapshot | null> {
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.slug, slug))
    .limit(1);

  if (!tenant || tenant.status === 'suspended' || tenant.socialLinksJson?.websiteEnabled === false) {
    return null;
  }

  const [primaryBranches, priceAggRows, reviewAggRows] = await Promise.all([
    db
      .select()
      .from(branches)
      .where(and(eq(branches.tenantId, tenant.id), eq(branches.isActive, true)))
      .orderBy(asc(branches.id))
      .limit(1),
    db
      .select({
        totalDishes: sql<number>`count(*)::int`,
        minPrice: sql<number | null>`min(${menuItems.priceInr})::float`,
        maxPrice: sql<number | null>`max(${menuItems.priceInr})::float`,
      })
      .from(menuItems)
      .where(and(eq(menuItems.tenantId, tenant.id), ne(menuItems.availabilityStatus, 'hidden'))),
    db
      .select({
        reviewCount: sql<number>`count(*)::int`,
        avgRating: sql<number | null>`avg(${customerFeedback.rating})::float`,
      })
      .from(customerFeedback)
      .where(eq(customerFeedback.tenantId, tenant.id)),
  ]);

  const primaryBranch = primaryBranches[0];
  const priceAgg = priceAggRows[0];
  const reviewAgg = reviewAggRows[0];
  const reviewCount = Number(reviewAgg?.reviewCount || 0);
  const averageRating =
    reviewCount > 0 && reviewAgg?.avgRating != null
      ? Number(Number(reviewAgg.avgRating).toFixed(1))
      : null;

  return {
    restaurant: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      tagline: tenant.tagline || '',
      description: tenant.description || '',
      logoUrl: tenant.logoUrl || '',
      coverImageUrl: tenant.coverImageUrl || '',
      brandColor: sanitizeBrandHex(tenant.brandColor),
      phone: tenant.phone || primaryBranch?.phone || '',
      address: tenant.address || primaryBranch?.address || '',
      city: primaryBranch?.city || '',
      gstin: tenant.gstin || '',
      businessHours: tenant.businessHours || primaryBranch?.openingHours || '11:00 AM – 11:00 PM',
      currency: tenant.currency || 'INR',
      onlineOrderingEnabled: tenant.onlineOrderingEnabled,
      taxRatePercent: Number(tenant.taxRatePercent) || 0,
      serviceChargePercent: Number(tenant.serviceChargePercent) || 0,
      deliveryChargeInr: Number(tenant.deliveryChargeInr) || 0,
      loyaltyPointsPer100Inr: Number(tenant.loyaltyPointsPer100Inr) || 0,
      loyaltyRedeemValueInr: Number(tenant.loyaltyRedeemValueInr) || 1,
      socialLinks: {},
      primaryQrToken: null,
      customSubdomainUrl: null,
      seo: extractSeoConfigFromSocialJson(tenant.socialLinksJson),
    },
    stats: {
      totalDishes: Number(priceAgg?.totalDishes || 0),
      totalCategories: 0,
      totalTables: 0,
      availableTablesNow: 0,
      totalSeats: 0,
      diningRoomCount: 0,
      averageRating,
      averageFoodRating: null,
      averageServiceRating: null,
      reviewCount,
      vegDishCount: 0,
      nonVegDishCount: 0,
      eggDishCount: 0,
      minDishPriceInr: priceAgg?.minPrice != null ? Number(priceAgg.minPrice) : null,
      maxDishPriceInr: priceAgg?.maxPrice != null ? Number(priceAgg.maxPrice) : null,
      avgPrepTimeMins: null,
      completedOrderCount: 0,
      teamCount: 0,
      branchCount: primaryBranch ? 1 : 0,
    },
  };
}

function serializeJsonLdSafe(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function injectRestaurantWebsiteSeoHtml(
  html: string,
  snapshot: RestaurantSeoSnapshot,
  page: WebsitePageKey,
  origin: string
): string {
  const seo = buildRestaurantSeoMeta({
    restaurant: snapshot.restaurant,
    page,
    origin,
  });
  const jsonLd = buildRestaurantJsonLd(snapshot, origin);

  const safeTitle = escapeHtmlAttr(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeKeywords = escapeHtmlAttr(seo.keywords);
  const safeCanonical = escapeHtmlAttr(seo.canonicalUrl);
  const safeSitemap = escapeHtmlAttr(seo.sitemapUrl);
  const safeSiteName = escapeHtmlAttr(snapshot.restaurant.name);
  const safeOgImage =
    seo.ogImage && !seo.ogImage.startsWith('data:') ? escapeHtmlAttr(seo.ogImage) : '';

  let updated = html;
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );

  const extraHeadTags: string[] = [
    `<meta name="robots" content="index, follow" />`,
    `<meta name="keywords" content="${safeKeywords}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<link rel="sitemap" type="application/xml" title="Sitemap" href="${safeSitemap}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  ];

  if (safeOgImage) {
    extraHeadTags.push(`<meta property="og:image" content="${safeOgImage}" />`);
    extraHeadTags.push(`<meta name="twitter:image" content="${safeOgImage}" />`);
  }

  if (seo.googleSiteVerification) {
    extraHeadTags.push(
      `<meta name="google-site-verification" content="${escapeHtmlAttr(seo.googleSiteVerification)}" />`
    );
  }

  if (seo.googleTagId) {
    const safeTagId = escapeHtmlAttr(seo.googleTagId);
    extraHeadTags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${safeTagId}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${safeTagId}');</script>`
    );
  }

  extraHeadTags.push(
    `<script id="restaurant-jsonld" type="application/ld+json">${serializeJsonLdSafe(jsonLd)}</script>`
  );

  const injectedBlock = `  ${extraHeadTags.join('\n  ')}\n  `;
  if (updated.includes('</head>')) {
    updated = updated.replace('</head>', `${injectedBlock}</head>`);
  }

  updated = injectShopBrandSplashHtml(updated, {
    slug: snapshot.restaurant.slug,
    name: snapshot.restaurant.name,
    logoUrl: snapshot.restaurant.logoUrl,
    brandColor: snapshot.restaurant.brandColor,
  });

  return updated;
}
