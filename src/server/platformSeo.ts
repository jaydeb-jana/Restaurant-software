import { ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { tenants } from '../db/schema.ts';
import { escapeHtmlAttr } from '../lib/subdomain.ts';
import {
  buildPlatformJsonLd,
  buildPlatformSitemapXml,
  type PlatformPageSeoSpec,
} from '../lib/platform-seo.ts';

function serializeJsonLdSafe(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

import type { PlatformSettingsDto } from '../lib/platform-settings.ts';

export function injectPlatformPageSeoHtml(
  html: string,
  spec: PlatformPageSeoSpec,
  origin: string,
  liveSettings?: PlatformSettingsDto
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const canonicalUrl = `${cleanOrigin}${spec.path}`;
  const sitemapUrl = `${cleanOrigin}/sitemap.xml`;
  const ogImageUrl = `${cleanOrigin}/assets/aistudio/file_000000001ae48208871448b294b2d1f3_e81cf945.png`;

  const resolvedTitle =
    spec.path === '/' && liveSettings?.seoMetaTitle?.trim()
      ? liveSettings.seoMetaTitle.trim()
      : spec.title;
  const resolvedDesc =
    spec.path === '/' && liveSettings?.seoMetaDescription?.trim()
      ? liveSettings.seoMetaDescription.trim()
      : spec.description;
  const resolvedKeywords =
    liveSettings?.seoKeywords?.trim() || spec.keywords;
  const siteBrand = liveSettings?.brandName?.trim() || 'RestoCraft';

  const safeTitle = escapeHtmlAttr(resolvedTitle);
  const safeDesc = escapeHtmlAttr(resolvedDesc);
  const safeKeywords = escapeHtmlAttr(resolvedKeywords);
  const safeBrand = escapeHtmlAttr(siteBrand);
  const safeCanonical = escapeHtmlAttr(canonicalUrl);
  const safeSitemap = escapeHtmlAttr(sitemapUrl);
  const safeOgImage = escapeHtmlAttr(ogImageUrl);
  const jsonLd = buildPlatformJsonLd(
    { ...spec, title: resolvedTitle, description: resolvedDesc, keywords: resolvedKeywords },
    cleanOrigin
  );

  let updated = html;
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"[\s\S]*?\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"[\s\S]*?\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"[\s\S]*?\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );

  const extraHeadTags: string[] = [
    `<meta name="robots" content="${spec.robotsIndex ? 'index, follow' : 'noindex, nofollow'}" />`,
    `<meta name="keywords" content="${safeKeywords}" />`,
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<link rel="sitemap" type="application/xml" title="Sitemap" href="${safeSitemap}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:site_name" content="${safeBrand}" />`,
    `<meta property="og:image" content="${safeOgImage}" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeOgImage}" />`,
    `<script id="platform-jsonld" type="application/ld+json">${serializeJsonLdSafe(jsonLd)}</script>`,
  ];

  if (liveSettings?.googleSiteVerification?.trim()) {
    extraHeadTags.push(
      `<meta name="google-site-verification" content="${escapeHtmlAttr(
        liveSettings.googleSiteVerification.trim()
      )}" />`
    );
  }

  if (liveSettings?.googleAnalyticsId?.trim()) {
    const safeGaId = escapeHtmlAttr(liveSettings.googleAnalyticsId.trim());
    extraHeadTags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${safeGaId}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${safeGaId}');</script>`
    );
  }

  const injectedBlock = `  ${extraHeadTags.join('\n  ')}\n  `;
  if (updated.includes('</head>')) {
    updated = updated.replace('</head>', `${injectedBlock}</head>`);
  }

  return updated;
}

export async function generateRootPlatformSitemapXml(origin: string): Promise<string> {
  const activeTenants = await db
    .select({ slug: tenants.slug })
    .from(tenants)
    .where(ne(tenants.status, 'suspended'));
  const slugs = activeTenants.map((t) => t.slug).filter(Boolean);
  return buildPlatformSitemapXml(origin, slugs);
}
