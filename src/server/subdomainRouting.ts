import type { Request } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { diningTables, menuCategories, menuItems, shopSubdomains } from '../db/schema.ts';
import {
  buildDomainConfig,
  buildShopSubdomainUrl,
  escapeHtmlAttr,
  extractSubdomainFromHost,
  serializeForInlineScript,
  type ShopSubdomainPublicRecord,
  type SubdomainBootstrapPayload,
  type SubdomainDomainConfig,
} from '../lib/subdomain.ts';
import { injectShopBrandSplashHtml } from './shopSplashHtml.ts';

export function getServerDomainConfig(): SubdomainDomainConfig {
  return buildDomainConfig({
    rootDomain: process.env.ROOT_DOMAIN,
    protocol: process.env.PROTOCOL,
  });
}

export function getRequestSubdomain(req: Request): string | null {
  const config = getServerDomainConfig();
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || req.hostname;
  return extractSubdomainFromHost(rawHost, config.rootDomain);
}

const STATIC_ASSET_EXT_REGEX =
  /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|json|xml|txt|pdf|webm|mp4)$/i;

export function isSubdomainHtmlPageRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  const pathname = req.path || '/';
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/socket.io') ||
    pathname.startsWith('/assets') ||
    pathname.startsWith('/src') ||
    pathname.startsWith('/node_modules') ||
    pathname.startsWith('/@')
  ) {
    return false;
  }
  if (STATIC_ASSET_EXT_REGEX.test(pathname)) {
    return false;
  }
  const accept = (req.headers.accept || '').toLowerCase();
  return accept.includes('text/html') || accept.includes('*/*') || accept === '';
}

export function formatShopSubdomainPublicRecord(
  row: typeof shopSubdomains.$inferSelect,
  config: SubdomainDomainConfig
): ShopSubdomainPublicRecord {
  return {
    id: row.id,
    tenantId: row.tenantId ?? null,
    subdomain: row.subdomain,
    displayName: row.displayName,
    photoUrl: row.photoUrl || '',
    coverImageUrl: row.coverImageUrl || '',
    description: row.description || '',
    offerings: row.offerings || '',
    address: row.address || '',
    contactPhone: row.contactPhone || '',
    businessHours: row.businessHours || '',
    brandColor: /^#[0-9A-Fa-f]{6}$/.test(row.brandColor || '') ? row.brandColor : '#B45309',
    subdomainUrl: buildShopSubdomainUrl(row.subdomain, config),
    createdAt: row.createdAt ? row.createdAt.toISOString() : new Date().toISOString(),
  };
}

export async function fetchSubdomainStorefrontPayload(
  subdomainSlug: string
): Promise<SubdomainBootstrapPayload> {
  const config = getServerDomainConfig();
  const cleanSlug = subdomainSlug.trim().toLowerCase();

  const [shopRow] = await db
    .select()
    .from(shopSubdomains)
    .where(and(eq(shopSubdomains.subdomain, cleanSlug), eq(shopSubdomains.isActive, true)))
    .limit(1);

  if (!shopRow) {
    return {
      isSubdomain: true,
      found: false,
      subdomain: cleanSlug,
      rootDomain: config.rootDomain,
      protocol: config.protocol,
      mainSiteUrl: config.mainSiteUrl,
      shop: null,
    };
  }

  const publicShop = formatShopSubdomainPublicRecord(shopRow, config);

  let linkedMenu: SubdomainBootstrapPayload['linkedMenu'] = [];
  let linkedQrToken: string | null = null;

  if (shopRow.tenantId) {
    const [categories, items, tables] = await Promise.all([
      db
        .select()
        .from(menuCategories)
        .where(and(eq(menuCategories.tenantId, shopRow.tenantId), eq(menuCategories.isActive, true)))
        .orderBy(asc(menuCategories.sortOrder)),
      db
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.tenantId, shopRow.tenantId),
            eq(menuItems.availabilityStatus, 'available')
          )
        )
        .orderBy(asc(menuItems.sortOrder))
        .limit(24),
      db
        .select({ qrToken: diningTables.qrToken })
        .from(diningTables)
        .where(eq(diningTables.tenantId, shopRow.tenantId))
        .limit(1),
    ]);

    const categoryMap = new Map<number, string>(categories.map((c) => [c.id, c.name]));
    linkedMenu = items.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      priceInr: item.priceInr,
      dietaryType: item.dietaryType,
      imageUrl: item.imageUrl,
      categoryName: categoryMap.get(item.categoryId) || 'Menu',
    }));
    linkedQrToken = tables[0]?.qrToken || null;
  }

  return {
    isSubdomain: true,
    found: true,
    subdomain: shopRow.subdomain,
    rootDomain: config.rootDomain,
    protocol: config.protocol,
    mainSiteUrl: config.mainSiteUrl,
    shop: publicShop,
    linkedMenu,
    linkedQrToken,
  };
}

export function injectSubdomainHtmlBootstrap(
  html: string,
  payload: SubdomainBootstrapPayload
): string {
  const pageTitle =
    payload.found && payload.shop
      ? `${payload.shop.displayName} — Official Shop Storefront`
      : `Shop Not Found — ${payload.rootDomain}`;
  const pageDescription =
    payload.found && payload.shop
      ? payload.shop.description ||
        payload.shop.offerings ||
        `Visit ${payload.shop.displayName} on ${payload.shop.subdomain}.${payload.rootDomain}`
      : `The shop subdomain "${payload.subdomain}.${payload.rootDomain}" was not found.`;

  const safeTitle = escapeHtmlAttr(pageTitle);
  const safeDesc = escapeHtmlAttr(pageDescription.slice(0, 220));
  const bootstrapScript = `<script>window.__SHOP_SUBDOMAIN_CONTEXT__=${serializeForInlineScript(
    payload
  )};</script>`;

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

  if (updated.includes('</head>')) {
    updated = updated.replace('</head>', `  ${bootstrapScript}\n  </head>`);
  } else {
    updated = `${bootstrapScript}${updated}`;
  }

  if (payload.found && payload.shop) {
    updated = injectShopBrandSplashHtml(updated, {
      slug: payload.shop.subdomain,
      name: payload.shop.displayName,
      logoUrl: payload.shop.logoUrl,
      brandColor: payload.shop.accentColor,
    });
  }

  return updated;
}
