import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  branches,
  coupons,
  customerFeedback,
  diningTables,
  diningZones,
  menuCategories,
  menuItems,
  notifications,
  orderItems,
  orders,
  reservations,
  shopSubdomains,
  tenants,
  users,
} from '../../db/schema.ts';
import { emitTenantEvent } from '../realtime.ts';
import { buildShopSubdomainUrl } from '../../lib/subdomain.ts';
import { getServerDomainConfig } from '../subdomainRouting.ts';
import {
  buildRestaurantSitemapXml,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
  type PublicSiteZoneSummary,
  type PublicWebsiteGalleryItem,
} from '../../lib/restaurant-website.ts';
import { extractSeoConfigFromSocialJson, getPublicRequestOrigin } from '../websiteSeo.ts';
import { extractWhatsAppAccountFromSocialJson } from '../../lib/whatsapp-account.ts';
import { getPlatformSettings } from '../platformSettingsStore.ts';

export const publicWebsiteRouter = Router();

// Lightweight per-IP rate limiting for public website forms (reservations & contact)
const formRateWindow = new Map<string, { count: number; resetAt: number }>();
const FORM_LIMIT = 15;
const FORM_WINDOW_MS = 15 * 60 * 1000;

function checkFormRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const entry = formRateWindow.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    formRateWindow.set(ipKey, { count: 1, resetAt: now + FORM_WINDOW_MS });
    return true;
  }
  if (entry.count >= FORM_LIMIT) return false;
  entry.count += 1;
  return true;
}

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,79}$/;

function parsePublicSlug(raw: string | undefined): string | null {
  const cleaned = (raw || '').trim().toLowerCase();
  if (!SLUG_REGEX.test(cleaned)) return null;
  return cleaned;
}

const reservationBodySchema = z.object({
  customerName: z.string().trim().min(2, 'Enter your full name').max(100),
  customerPhone: z.string().trim().min(7, 'Enter a valid phone number').max(25),
  customerEmail: z
    .string()
    .trim()
    .max(140)
    .optional()
    .default('')
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address'),
  guestCount: z.coerce.number().int().min(1).max(20),
  reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid date'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Choose a valid time'),
  preferredZone: z.string().trim().max(80).optional().default(''),
  specialRequests: z.string().trim().max(400).optional().default(''),
});

const contactBodySchema = z.object({
  senderName: z.string().trim().min(2, 'Enter your name').max(100),
  senderContact: z.string().trim().min(5, 'Enter your phone number or email').max(120),
  topic: z
    .enum(['General Inquiry', 'Private Events & Catering', 'Group Dining', 'Feedback'])
    .optional()
    .default('General Inquiry'),
  message: z.string().trim().min(5, 'Write a short message (at least 5 characters)').max(800),
});

/**
 * GET /api/public/site/:slug
 * Automatically serves the live 5-page website payload for ANY restaurant
 * directly from its Storefront profile, Menu Catalog, Dining Rooms, Orders,
 * Active Offers, Branches, and Verified Reviews.
 */
publicWebsiteRouter.get('/public/site/:slug', async (req, res) => {
  try {
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        found: false,
        code: 'MAINTENANCE',
        error: platform.maintenanceMessage || 'Scheduled maintenance in progress. Please check back shortly.',
      });
    }
    if (!platform.featureFlagsJson.restaurantWebsite) {
      return res.status(503).json({
        found: false,
        code: 'MODULE_DISABLED',
        error: 'Shop Websites are temporarily disabled by the administrator.',
      });
    }

    const slug = parsePublicSlug(req.params.slug);
    if (!slug) {
      return res.status(404).json({ found: false, error: 'Restaurant website not found.' });
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (!tenant || tenant.status === 'suspended') {
      return res.status(404).json({ found: false, error: 'Restaurant website not found.' });
    }

    if (tenant.socialLinksJson?.websiteEnabled === false) {
      return res.status(503).json({
        found: false,
        code: 'WEBSITE_PAUSED',
        restaurantName: tenant.name,
        logoUrl: tenant.logoUrl || '',
        error: `${tenant.name}'s website is temporarily closed. Please check back soon.`,
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);

    const [
      branchRows,
      categoryRows,
      itemRows,
      zoneRows,
      tableRows,
      reviewRows,
      reviewAggRows,
      subdomainRows,
      couponRows,
      orderCountRows,
      topDishRows,
      teamCountRows,
    ] = await Promise.all([
      db
        .select()
        .from(branches)
        .where(and(eq(branches.tenantId, tenant.id), eq(branches.isActive, true)))
        .orderBy(asc(branches.id)),
      db
        .select()
        .from(menuCategories)
        .where(and(eq(menuCategories.tenantId, tenant.id), eq(menuCategories.isActive, true)))
        .orderBy(asc(menuCategories.sortOrder), asc(menuCategories.id)),
      db
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.tenantId, tenant.id),
            ne(menuItems.availabilityStatus, 'hidden')
          )
        )
        .orderBy(asc(menuItems.sortOrder), asc(menuItems.id)),
      db
        .select()
        .from(diningZones)
        .where(eq(diningZones.tenantId, tenant.id))
        .orderBy(asc(diningZones.sortOrder), asc(diningZones.id)),
      db
        .select()
        .from(diningTables)
        .where(eq(diningTables.tenantId, tenant.id))
        .orderBy(asc(diningTables.id)),
      db
        .select()
        .from(customerFeedback)
        .where(eq(customerFeedback.tenantId, tenant.id))
        .orderBy(desc(customerFeedback.createdAt))
        .limit(12),
      db
        .select({
          totalCount: sql<number>`count(*)::int`,
          avgRating: sql<number | null>`avg(${customerFeedback.rating})::float`,
          avgFood: sql<number | null>`avg(${customerFeedback.foodRating})::float`,
          avgService: sql<number | null>`avg(${customerFeedback.serviceRating})::float`,
        })
        .from(customerFeedback)
        .where(eq(customerFeedback.tenantId, tenant.id)),
      db
        .select()
        .from(shopSubdomains)
        .where(and(eq(shopSubdomains.tenantId, tenant.id), eq(shopSubdomains.isActive, true)))
        .orderBy(desc(shopSubdomains.createdAt))
        .limit(1),
      db
        .select()
        .from(coupons)
        .where(and(eq(coupons.tenantId, tenant.id), eq(coupons.isActive, true)))
        .orderBy(desc(coupons.createdAt))
        .limit(8),
      db
        .select({
          totalCount: sql<number>`count(*)::int`,
        })
        .from(orders)
        .where(and(eq(orders.tenantId, tenant.id), ne(orders.status, 'cancelled'))),
      db
        .select({
          menuItemId: orderItems.menuItemId,
          name: orderItems.itemName,
          totalQty: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(and(eq(orders.tenantId, tenant.id), ne(orders.status, 'cancelled')))
        .groupBy(orderItems.menuItemId, orderItems.itemName)
        .orderBy(desc(sql`coalesce(sum(${orderItems.quantity}), 0)`))
        .limit(6),
      db
        .select({
          totalCount: sql<number>`count(*)::int`,
        })
        .from(users)
        .where(
          and(
            eq(users.tenantId, tenant.id),
            eq(users.status, 'active'),
            ne(users.role, 'customer')
          )
        ),
    ]);

    const primaryBranch = branchRows[0];
    const categoryNameMap = new Map(categoryRows.map((c) => [c.id, c.name]));

    // Aggregate dining rooms, seating counts, and real-time open tables cleanly
    const zoneMap = new Map<string, PublicSiteZoneSummary>();
    for (const zRow of zoneRows) {
      const key = zRow.name.trim().toLowerCase();
      zoneMap.set(key, {
        name: zRow.name.trim(),
        description: zRow.description || '',
        tableCount: 0,
        availableTablesNow: 0,
        totalSeats: 0,
      });
    }
    let totalSeats = 0;
    let availableTablesNow = 0;
    for (const tRow of tableRows) {
      const zoneName = (tRow.zone || 'Main Hall').trim();
      const key = zoneName.toLowerCase();
      const isOpen = (tRow.status || '').toLowerCase() === 'available';
      totalSeats += tRow.capacity || 0;
      if (isOpen) availableTablesNow += 1;
      const existing = zoneMap.get(key);
      if (existing) {
        existing.tableCount += 1;
        if (isOpen) existing.availableTablesNow += 1;
        existing.totalSeats += tRow.capacity || 0;
      } else {
        zoneMap.set(key, {
          name: zoneName,
          description: '',
          tableCount: 1,
          availableTablesNow: isOpen ? 1 : 0,
          totalSeats: tRow.capacity || 0,
        });
      }
    }

    const diningZoneSummaries = Array.from(zoneMap.values());

    const reviewAgg = reviewAggRows[0];
    const reviewCount = Number(reviewAgg?.totalCount || 0);
    const averageRating =
      reviewCount > 0 && reviewAgg?.avgRating != null
        ? Number(Number(reviewAgg.avgRating).toFixed(1))
        : null;
    const averageFoodRating =
      reviewCount > 0 && reviewAgg?.avgFood != null
        ? Number(Number(reviewAgg.avgFood).toFixed(1))
        : null;
    const averageServiceRating =
      reviewCount > 0 && reviewAgg?.avgService != null
        ? Number(Number(reviewAgg.avgService).toFixed(1))
        : null;

    // Real menu dietary, price range & prep time aggregates
    let vegDishCount = 0;
    let nonVegDishCount = 0;
    let eggDishCount = 0;
    let minDishPriceInr: number | null = null;
    let maxDishPriceInr: number | null = null;
    let prepSum = 0;
    let prepCount = 0;

    for (const item of itemRows) {
      const dt = (item.dietaryType || 'veg').toLowerCase();
      if (dt === 'veg' || dt === 'vegan') vegDishCount += 1;
      else if (dt === 'non_veg' || dt === 'egg') nonVegDishCount += 1;

      const price = Number(item.priceInr);
      if (Number.isFinite(price) && price > 0) {
        if (minDishPriceInr === null || price < minDishPriceInr) minDishPriceInr = price;
        if (maxDishPriceInr === null || price > maxDishPriceInr) maxDishPriceInr = price;
      }

      const prep = Number(item.prepTimeMins);
      if (Number.isFinite(prep) && prep > 0) {
        prepSum += prep;
        prepCount += 1;
      }
    }
    const avgPrepTimeMins = prepCount > 0 ? Math.round(prepSum / prepCount) : null;

    // Filter active, non-expired, remaining-quota public coupons
    const activeCoupons = couponRows
      .filter((c) => {
        if (!c.isActive) return false;
        if (c.usageLimit > 0 && c.usageCount >= c.usageLimit) return false;
        if (c.expiresAt && c.expiresAt < todayIso) return false;
        return true;
      })
      .slice(0, 4)
      .map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        discountType: c.discountType,
        discountValue: Number(c.discountValue) || 0,
        minOrderInr: Number(c.minOrderInr) || 0,
        maxOrderInr:
          typeof c.maxOrderInr === 'number' && Number.isFinite(c.maxOrderInr) && c.maxOrderInr > 0
            ? c.maxOrderInr
            : null,
        maxDiscountInr: Number(c.maxDiscountInr) || 0,
        perUserLimit: Number(c.perUserLimit) || 0,
        rewardMode: c.rewardMode === 'wallet_cashback' ? 'wallet_cashback' : 'direct_discount',
        isFirstOrderOnly: Boolean(c.isFirstOrderOnly),
        expiresAt: c.expiresAt || '',
      }));

    const topOrderedDishes = topDishRows
      .filter((d) => Number(d.totalQty) > 0 && d.menuItemId != null)
      .map((d) => ({
        menuItemId: Number(d.menuItemId),
        name: d.name,
        orderCount: Number(d.totalQty),
      }));

    const domainConfig = getServerDomainConfig();
    const customSubdomainUrl = subdomainRows[0]
      ? buildShopSubdomainUrl(subdomainRows[0].subdomain, domainConfig)
      : null;

    const primaryQrToken =
      tenant.onlineOrderingEnabled && tableRows[0]?.qrToken ? tableRows[0].qrToken : null;

    const rawSocial = (tenant.socialLinksJson || {}) as Record<string, unknown>;
    const rawGallery = Array.isArray(rawSocial.websiteGallery) ? rawSocial.websiteGallery : [];
    const galleryImages: PublicWebsiteGalleryItem[] = rawGallery
      .filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry && typeof entry === 'object' && typeof (entry as { url?: unknown }).url === 'string')
      )
      .map((entry, idx) => ({
        id: typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `gal-${idx + 1}`,
        url: String(entry.url).trim(),
        caption: typeof entry.caption === 'string' ? entry.caption.trim() : '',
        category: typeof entry.category === 'string' && entry.category.trim() ? entry.category.trim() : 'Ambience',
      }))
      .filter((entry) => entry.url.length > 0);
    const seoConfig = extractSeoConfigFromSocialJson(rawSocial);
    const whatsappAccount = extractWhatsAppAccountFromSocialJson(rawSocial, tenant.name);

    const payload: PublicRestaurantSitePayload = {
      found: true,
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
        businessHours: tenant.businessHours || primaryBranch?.openingHours || '11:00 AM – 11:30 PM',
        currency: tenant.currency || 'INR',
        onlineOrderingEnabled: tenant.onlineOrderingEnabled,
        taxRatePercent: Number(tenant.taxRatePercent) || 0,
        taxInclusive: Boolean(rawSocial.taxInclusive),
        serviceChargePercent: Number(tenant.serviceChargePercent) || 0,
        deliveryChargeInr: Number(tenant.deliveryChargeInr) || 0,
        loyaltyPointsPer100Inr: Number(tenant.loyaltyPointsPer100Inr) || 0,
        loyaltyRedeemValueInr: Number(tenant.loyaltyRedeemValueInr) || 1,
        socialLinks: {
          instagram: typeof rawSocial.instagram === 'string' ? rawSocial.instagram : undefined,
          website: typeof rawSocial.website === 'string' ? rawSocial.website : undefined,
          whatsapp: whatsappAccount.connected
            ? `+${whatsappAccount.e164Digits}`
            : typeof rawSocial.whatsapp === 'string'
            ? rawSocial.whatsapp
            : undefined,
        },
        whatsapp: {
          connected: whatsappAccount.connected,
          showOnWebsite: whatsappAccount.showOnWebsite,
          e164Digits: whatsappAccount.e164Digits,
          displayNumber: whatsappAccount.displayNumber,
          greetingMessage: whatsappAccount.greetingMessage,
        },
        primaryQrToken,
        customSubdomainUrl,
        galleryImages,
        seo: seoConfig,
      },
      stats: {
        totalDishes: itemRows.length,
        totalCategories: categoryRows.length,
        totalTables: tableRows.length,
        availableTablesNow,
        totalSeats,
        diningRoomCount: diningZoneSummaries.length,
        averageRating,
        averageFoodRating,
        averageServiceRating,
        reviewCount,
        vegDishCount,
        nonVegDishCount,
        eggDishCount,
        minDishPriceInr,
        maxDishPriceInr,
        avgPrepTimeMins,
        completedOrderCount: Number(orderCountRows[0]?.totalCount || 0),
        teamCount: Number(teamCountRows[0]?.totalCount || 0),
        branchCount: branchRows.length,
      },
      branches: branchRows.map((b) => ({
        id: b.id,
        name: b.name,
        city: b.city,
        address: b.address,
        phone: b.phone || tenant.phone || '',
        openingHours: b.openingHours || tenant.businessHours || '11:00 AM – 11:00 PM',
        managerName: b.managerName || '',
      })),
      categories: categoryRows.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description || '',
        menuPeriod: c.menuPeriod || 'all_day',
      })),
      menuItems: itemRows.map((i) => ({
        id: i.id,
        categoryId: i.categoryId,
        categoryName: categoryNameMap.get(i.categoryId) || 'Menu',
        name: i.name,
        description: i.description || '',
        priceInr: Number(i.priceInr) || 0,
        offerPriceInr:
          typeof i.offerPriceInr === 'number' && Number.isFinite(i.offerPriceInr)
            ? i.offerPriceInr
            : null,
        imageUrl: i.imageUrl || '',
        dietaryType: i.dietaryType || 'veg',
        allergens: Array.isArray(i.allergensJson) ? i.allergensJson : [],
        ingredientsSummary: i.ingredientsSummary || '',
        variants: Array.isArray(i.variantsJson) ? i.variantsJson : [],
        addons: Array.isArray(i.addonsJson) ? i.addonsJson : [],
        isFeatured: Boolean(i.isFeatured),
        isBestseller: Boolean(i.isBestseller),
        prepTimeMins:
          Number.isFinite(Number(i.prepTimeMins)) && Number(i.prepTimeMins) >= 0
            ? Number(i.prepTimeMins)
            : 15,
        requiresCooking: i.requiresCooking !== false,
        availabilityStatus: i.availabilityStatus || 'available',
      })),
      diningZones: diningZoneSummaries,
      activeCoupons,
      topOrderedDishes,
      reviews: reviewRows.map((r) => ({
        id: r.id,
        customerName: r.customerName,
        rating: Number(r.rating) || 5,
        foodRating: Number(r.foodRating) || 5,
        serviceRating: Number(r.serviceRating) || 5,
        comment: r.comment || '',
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      })),
    };

    res.setHeader('Cache-Control', 'no-store');
    return res.json(payload);
  } catch (error) {
    console.error('Public restaurant website lookup failed:', error);
    return res.status(500).json({ found: false, error: 'Failed to load restaurant website.' });
  }
});

/**
 * GET /api/public/site/:slug/sitemap.xml
 * Automatically generates a standards-compliant XML Sitemap 0.9 for every restaurant website.
 */
publicWebsiteRouter.get('/public/site/:slug/sitemap.xml', async (req, res) => {
  try {
    const slug = parsePublicSlug(req.params.slug);
    if (!slug) {
      return res.status(404).type('text/plain').send('Sitemap not found');
    }

    const [tenant] = await db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        status: tenants.status,
        socialLinksJson: tenants.socialLinksJson,
      })
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (!tenant || tenant.status === 'suspended') {
      return res.status(404).type('text/plain').send('Sitemap not found');
    }

    if (tenant.socialLinksJson?.websiteEnabled === false) {
      res.setHeader('Retry-After', '3600');
      return res.status(503).type('text/plain').send('Website temporarily closed');
    }

    const origin = getPublicRequestOrigin(req);
    const xml = buildRestaurantSitemapXml(tenant.slug, origin);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.send(xml);
  } catch (error) {
    console.error('Sitemap generation failed:', error);
    return res.status(500).type('text/plain').send('Failed to generate sitemap');
  }
});

/**
 * POST /api/public/site/:slug/reservations
 * Creates a real table reservation for the restaurant & alerts the owner in real time.
 */
publicWebsiteRouter.post('/public/site/:slug/reservations', async (req, res) => {
  try {
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        error: platform.maintenanceMessage || 'Scheduled maintenance in progress. Please check back shortly.',
      });
    }
    if (!platform.featureFlagsJson.restaurantWebsite) {
      return res.status(503).json({
        error: 'Shop Websites are temporarily disabled by the administrator.',
      });
    }

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').toString();
    if (!checkFormRateLimit(`res:${clientIp}`)) {
      return res
        .status(429)
        .json({ error: 'Too many reservation requests. Please wait a few minutes and try again.' });
    }

    const slug = parsePublicSlug(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const parsed = reservationBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your reservation details.',
      });
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (!tenant || tenant.status === 'suspended') {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    if (tenant.socialLinksJson?.websiteEnabled === false) {
      return res.status(503).json({
        error: 'This website is temporarily closed. Reservations are paused right now.',
      });
    }

    const [primaryBranch] = await db
      .select()
      .from(branches)
      .where(and(eq(branches.tenantId, tenant.id), eq(branches.isActive, true)))
      .orderBy(asc(branches.id))
      .limit(1);

    if (!primaryBranch) {
      return res.status(400).json({ error: 'Reservations are currently unavailable for this restaurant.' });
    }

    const combinedNotes = [
      parsed.data.preferredZone ? `Preferred area: ${parsed.data.preferredZone}` : '',
      parsed.data.specialRequests,
    ]
      .filter(Boolean)
      .join(' · ');

    const [created] = await db
      .insert(reservations)
      .values({
        tenantId: tenant.id,
        branchId: primaryBranch.id,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: parsed.data.customerEmail || '',
        guestCount: parsed.data.guestCount,
        reservationDate: parsed.data.reservationDate,
        startTime: parsed.data.startTime,
        durationMins: 90,
        status: 'confirmed',
        specialRequests: combinedNotes,
        estimatedWaitMins: 0,
      })
      .returning();

    const referenceCode = `RES-${created.id.toString().padStart(4, '0')}`;

    await db.insert(notifications).values({
      tenantId: tenant.id,
      branchId: primaryBranch.id,
      targetRole: 'all',
      type: 'reservation',
      title: `Website Table Booking ${referenceCode}`,
      message: `${parsed.data.customerName} (${parsed.data.customerPhone}) booked a table for ${parsed.data.guestCount} guest(s) on ${parsed.data.reservationDate} at ${parsed.data.startTime}.${combinedNotes ? ` Notes: ${combinedNotes}` : ''}`,
      isRead: false,
    });

    emitTenantEvent(tenant.id, 'notification:created', { type: 'reservation' });
    emitTenantEvent(tenant.id, 'table:updated', { reservationId: created.id });

    return res.status(201).json({
      id: created.id,
      referenceCode,
      customerName: created.customerName,
      guestCount: created.guestCount,
      reservationDate: created.reservationDate,
      startTime: created.startTime,
      status: created.status,
    });
  } catch (error) {
    console.error('Website reservation submission failed:', error);
    return res.status(500).json({ error: 'Could not confirm reservation right now. Please try again.' });
  }
});

/**
 * POST /api/public/site/:slug/contact
 * Sends a direct guest inquiry straight to the restaurant's live Notifications Center.
 */
publicWebsiteRouter.post('/public/site/:slug/contact', async (req, res) => {
  try {
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        error: platform.maintenanceMessage || 'Scheduled maintenance in progress. Please check back shortly.',
      });
    }
    if (!platform.featureFlagsJson.restaurantWebsite) {
      return res.status(503).json({
        error: 'Shop Websites are temporarily disabled by the administrator.',
      });
    }

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').toString();
    if (!checkFormRateLimit(`msg:${clientIp}`)) {
      return res
        .status(429)
        .json({ error: 'Too many messages sent recently. Please wait a few minutes.' });
    }

    const slug = parsePublicSlug(req.params.slug);
    if (!slug) {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    const parsed = contactBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please complete all required fields.',
      });
    }

    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, slug))
      .limit(1);

    if (!tenant || tenant.status === 'suspended') {
      return res.status(404).json({ error: 'Restaurant not found.' });
    }

    if (tenant.socialLinksJson?.websiteEnabled === false) {
      return res.status(503).json({
        error: 'This website is temporarily closed right now. Please try again later.',
      });
    }

    await db.insert(notifications).values({
      tenantId: tenant.id,
      targetRole: 'all',
      type: 'system',
      title: `Website Inquiry · ${parsed.data.topic}`,
      message: `From ${parsed.data.senderName} (${parsed.data.senderContact}): ${parsed.data.message}`,
      isRead: false,
    });

    emitTenantEvent(tenant.id, 'notification:created', { type: 'system' });

    return res.status(201).json({
      ok: true,
      receivedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Website contact inquiry failed:', error);
    return res.status(500).json({ error: 'Failed to send your message. Please try again.' });
  }
});
