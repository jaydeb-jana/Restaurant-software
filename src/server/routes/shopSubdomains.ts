import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { shopSubdomains } from '../../db/schema.ts';
import {
  requirePermission,
  resolveOptionalSession,
  type AuthedRequest,
} from '../../middleware/auth.ts';
import {
  RESERVED_SUBDOMAINS,
  buildShopSubdomainUrl,
  isValidShopPhotoUrl,
  normalizeShopContactPhone,
  validateSubdomainSlug,
} from '../../lib/subdomain.ts';
import {
  fetchSubdomainStorefrontPayload,
  formatShopSubdomainPublicRecord,
  getRequestSubdomain,
  getServerDomainConfig,
} from '../subdomainRouting.ts';

export const publicShopSubdomainsRouter = Router();
export const workspaceShopSubdomainsRouter = Router();

// Lightweight in-memory rate limit for public shop creation (20 creations / 15 min per IP)
const createRateWindow = new Map<string, { count: number; resetAt: number }>();
const CREATE_LIMIT = 20;
const CREATE_WINDOW_MS = 15 * 60 * 1000;

function checkCreateRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const entry = createRateWindow.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    createRateWindow.set(ipKey, { count: 1, resetAt: now + CREATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= CREATE_LIMIT) {
    return false;
  }
  entry.count += 1;
  return true;
}

const createShopSchema = z.object({
  subdomain: z.string().trim().min(1, 'Enter a shop subdomain name').max(80),
  displayName: z.string().trim().min(2, 'Enter a shop display name (at least 2 characters)').max(120),
  photoUrl: z.string().trim().max(1_200_000).optional().default(''),
  coverImageUrl: z.string().trim().max(1_200_000).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
  offerings: z.string().trim().max(600).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  contactPhone: z.string().trim().max(30).optional().default(''),
  businessHours: z.string().trim().max(120).optional().default(''),
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Brand color must be a valid hex color')
    .optional()
    .default('#B45309'),
});

const updateShopSchema = z.object({
  displayName: z.string().trim().min(2, 'Enter a shop display name').max(120).optional(),
  photoUrl: z.string().trim().max(1_200_000).optional(),
  coverImageUrl: z.string().trim().max(1_200_000).optional(),
  description: z.string().trim().max(1000).optional(),
  offerings: z.string().trim().max(600).optional(),
  address: z.string().trim().max(300).optional(),
  contactPhone: z.string().trim().max(30).optional(),
  businessHours: z.string().trim().max(120).optional(),
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Brand color must be a valid hex color')
    .optional(),
});

async function generateShopQrDataUrl(subdomainUrl: string): Promise<string> {
  return QRCode.toDataURL(subdomainUrl, {
    width: 1024,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#1C1917',
      light: '#FFFFFF',
    },
  });
}

// 1. Domain Configuration (single source of truth from .env ROOT_DOMAIN & PROTOCOL)
publicShopSubdomainsRouter.get('/public/domain-config', (_req, res) => {
  const config = getServerDomainConfig();
  res.json({
    ...config,
    reservedSubdomains: RESERVED_SUBDOMAINS,
  });
});

// 2. Host-Based Subdomain Context Resolution (used by frontend when served on [shop].arventaventures.online)
publicShopSubdomainsRouter.get('/public/subdomain-context', async (req, res) => {
  try {
    const config = getServerDomainConfig();
    const subdomain = getRequestSubdomain(req);
    if (!subdomain) {
      return res.json({
        isSubdomain: false,
        found: false,
        subdomain: '',
        ...config,
        shop: null,
      });
    }

    const payload = await fetchSubdomainStorefrontPayload(subdomain);
    if (!payload.found) {
      return res.status(404).json(payload);
    }
    return res.json(payload);
  } catch (error) {
    console.error('Subdomain context lookup failed:', error);
    return res.status(500).json({ error: 'Failed to load shop storefront.' });
  }
});

// 3. Live Subdomain Availability Check
publicShopSubdomainsRouter.get('/public/shops/check', async (req, res) => {
  try {
    const config = getServerDomainConfig();
    const rawSlug = typeof req.query.slug === 'string' ? req.query.slug : '';
    const validation = validateSubdomainSlug(rawSlug);

    if (!validation.ok) {
      return res.json({
        available: false,
        slug: validation.slug,
        reason: validation.reason,
        message: validation.error,
        subdomainUrl: validation.slug ? buildShopSubdomainUrl(validation.slug, config) : '',
      });
    }

    const [existing] = await db
      .select({ id: shopSubdomains.id })
      .from(shopSubdomains)
      .where(eq(shopSubdomains.subdomain, validation.slug))
      .limit(1);

    if (existing) {
      return res.json({
        available: false,
        slug: validation.slug,
        reason: 'taken',
        message: `"${validation.slug}.${config.rootDomain}" is already taken. Please choose another name.`,
        subdomainUrl: buildShopSubdomainUrl(validation.slug, config),
      });
    }

    return res.json({
      available: true,
      slug: validation.slug,
      reason: 'available',
      message: `${validation.slug}.${config.rootDomain} is available!`,
      subdomainUrl: buildShopSubdomainUrl(validation.slug, config),
    });
  } catch (error) {
    console.error('Subdomain availability check failed:', error);
    return res.status(500).json({ error: 'Unable to check subdomain availability right now.' });
  }
});

// 4. Fetch Public Shop by Slug
publicShopSubdomainsRouter.get('/public/shops/:slug', async (req, res) => {
  try {
    const validation = validateSubdomainSlug(req.params.slug || '');
    if (!validation.ok) {
      return res.status(404).json({ error: 'Shop not found.' });
    }
    const payload = await fetchSubdomainStorefrontPayload(validation.slug);
    if (!payload.found || !payload.shop) {
      return res.status(404).json({ error: 'Shop not found.' });
    }
    const qrDataUrl = await generateShopQrDataUrl(payload.shop.subdomainUrl);
    return res.json({
      ...payload,
      qrDataUrl,
    });
  } catch (error) {
    console.error('Public shop lookup failed:', error);
    return res.status(500).json({ error: 'Failed to load shop profile.' });
  }
});

// 5. Create Shop Subdomain + Generate High-Resolution Scannable QR Code PNG
publicShopSubdomainsRouter.post('/public/shops', async (req, res) => {
  try {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').toString();
    if (!checkCreateRateLimit(clientIp)) {
      return res.status(429).json({
        error: 'Too many shop creations from this address. Please wait a few minutes and try again.',
      });
    }

    const parsed = createShopSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your shop details and try again.',
      });
    }

    const slugValidation = validateSubdomainSlug(parsed.data.subdomain);
    if (!slugValidation.ok) {
      return res.status(400).json({ error: slugValidation.error });
    }

    if (!isValidShopPhotoUrl(parsed.data.photoUrl)) {
      return res.status(400).json({
        error: 'Shop photo must be a valid JPG, PNG, or WEBP image.',
      });
    }
    if (!isValidShopPhotoUrl(parsed.data.coverImageUrl)) {
      return res.status(400).json({
        error: 'Shop cover photo must be a valid JPG, PNG, or WEBP image.',
      });
    }

    const phoneCheck = normalizeShopContactPhone(parsed.data.contactPhone);
    if (!phoneCheck.ok) {
      return res.status(400).json({ error: phoneCheck.error });
    }

    const config = getServerDomainConfig();

    // Prevent overwriting an existing shop's subdomain
    const [existing] = await db
      .select({ id: shopSubdomains.id })
      .from(shopSubdomains)
      .where(eq(shopSubdomains.subdomain, slugValidation.slug))
      .limit(1);

    if (existing) {
      return res.status(409).json({
        error: `"${slugValidation.slug}.${config.rootDomain}" is already registered. Choose a different subdomain.`,
      });
    }

    // Optional tenant link if created while signed in as restaurant owner/manager
    const optionalSession = await resolveOptionalSession(req, { autoProvision: false });
    const linkedTenantId =
      optionalSession && optionalSession.role !== 'customer' ? optionalSession.tenantId : null;

    const [created] = await db
      .insert(shopSubdomains)
      .values({
        tenantId: linkedTenantId,
        subdomain: slugValidation.slug,
        displayName: parsed.data.displayName,
        photoUrl: parsed.data.photoUrl || '',
        coverImageUrl: parsed.data.coverImageUrl || '',
        description: parsed.data.description || '',
        offerings: parsed.data.offerings || '',
        address: parsed.data.address || '',
        contactPhone: phoneCheck.formatted,
        businessHours: parsed.data.businessHours || '',
        brandColor: parsed.data.brandColor || '#B45309',
        isActive: true,
      })
      .returning();

    const publicRecord = formatShopSubdomainPublicRecord(created, config);
    const qrDataUrl = await generateShopQrDataUrl(publicRecord.subdomainUrl);

    return res.status(201).json({
      shop: publicRecord,
      subdomainUrl: publicRecord.subdomainUrl,
      qrDataUrl,
    });
  } catch (error: unknown) {
    const pgErr = error as { code?: string; cause?: { code?: string } };
    if (pgErr?.code === '23505' || pgErr?.cause?.code === '23505') {
      return res.status(409).json({
        error: 'This shop subdomain is already taken. Please pick another name.',
      });
    }
    console.error('Create shop subdomain failed:', error);
    return res.status(500).json({ error: 'Failed to create shop subdomain. Please try again.' });
  }
});

// 6. Authenticated Workspace Endpoints: List & Update Tenant's Own Shop Subdomains
workspaceShopSubdomainsRouter.get(
  '/shops/mine',
  requirePermission('website:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const config = getServerDomainConfig();
      const rows = await db
        .select()
        .from(shopSubdomains)
        .where(eq(shopSubdomains.tenantId, tenantId))
        .orderBy(desc(shopSubdomains.createdAt));

      const shops = await Promise.all(
        rows.map(async (row) => {
          const record = formatShopSubdomainPublicRecord(row, config);
          const qrDataUrl = await generateShopQrDataUrl(record.subdomainUrl);
          return {
            ...record,
            qrDataUrl,
          };
        })
      );

      return res.json({
        ...config,
        shops,
      });
    } catch (error) {
      console.error('Load workspace shop subdomains failed:', error);
      return res.status(500).json({ error: 'Failed to load your shop subdomains.' });
    }
  }
);

workspaceShopSubdomainsRouter.patch(
  '/shops/:id',
  requirePermission('website:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const shopId = Number(req.params.id);
      if (!Number.isInteger(shopId) || shopId <= 0) {
        return res.status(400).json({ error: 'Invalid shop ID.' });
      }

      const parsed = updateShopSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid shop update fields.',
        });
      }

      const [existing] = await db
        .select()
        .from(shopSubdomains)
        .where(
          and(eq(shopSubdomains.id, shopId), eq(shopSubdomains.tenantId, req.auth!.tenantId))
        )
        .limit(1);

      if (!existing) {
        return res.status(404).json({ error: 'Shop subdomain not found in your workspace.' });
      }

      if (parsed.data.photoUrl !== undefined && !isValidShopPhotoUrl(parsed.data.photoUrl)) {
        return res.status(400).json({ error: 'Shop photo must be a valid JPG, PNG, or WEBP image.' });
      }
      if (
        parsed.data.coverImageUrl !== undefined &&
        !isValidShopPhotoUrl(parsed.data.coverImageUrl)
      ) {
        return res.status(400).json({ error: 'Cover photo must be a valid JPG, PNG, or WEBP image.' });
      }

      let formattedPhone = existing.contactPhone;
      if (parsed.data.contactPhone !== undefined) {
        const phoneCheck = normalizeShopContactPhone(parsed.data.contactPhone);
        if (!phoneCheck.ok) {
          return res.status(400).json({ error: phoneCheck.error });
        }
        formattedPhone = phoneCheck.formatted;
      }

      const [updated] = await db
        .update(shopSubdomains)
        .set({
          displayName: parsed.data.displayName ?? existing.displayName,
          photoUrl: parsed.data.photoUrl ?? existing.photoUrl,
          coverImageUrl: parsed.data.coverImageUrl ?? existing.coverImageUrl,
          description: parsed.data.description ?? existing.description,
          offerings: parsed.data.offerings ?? existing.offerings,
          address: parsed.data.address ?? existing.address,
          contactPhone: formattedPhone,
          businessHours: parsed.data.businessHours ?? existing.businessHours,
          brandColor: parsed.data.brandColor ?? existing.brandColor,
          updatedAt: new Date(),
        })
        .where(and(eq(shopSubdomains.id, shopId), eq(shopSubdomains.tenantId, req.auth!.tenantId)))
        .returning();

      const config = getServerDomainConfig();
      const publicRecord = formatShopSubdomainPublicRecord(updated, config);
      const qrDataUrl = await generateShopQrDataUrl(publicRecord.subdomainUrl);

      return res.json({
        shop: publicRecord,
        subdomainUrl: publicRecord.subdomainUrl,
        qrDataUrl,
      });
    } catch (error) {
      console.error('Update shop subdomain failed:', error);
      return res.status(500).json({ error: 'Failed to update shop storefront.' });
    }
  }
);
