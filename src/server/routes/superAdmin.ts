import crypto from 'crypto';
import { isIP } from 'net';
import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, ilike, inArray, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminNotes,
  auditLogs,
  branches,
  broadcastCampaigns,
  broadcastDeliveries,
  broadcastTemplates,
  contactInquiries,
  customerComplaints,
  customers,
  customerWalletTransactions,
  diningTables,
  menuItems,
  notifications,
  orderItems,
  orders,
  platformAnnouncements,
  platformMessagingSettings,
  platformSettings,
  shopSubdomains,
  subscriptionPlans,
  supportTickets,
  tenants,
  users,
} from '../../db/schema.ts';
import {
  AuthedRequest,
  hashPassword,
  requirePlatformAdmin,
  verifyPassword,
} from '../../middleware/auth.ts';
import { recordAuditLog } from '../automation.ts';
import { emitGlobalEvent, emitTenantEvent } from '../realtime.ts';
import { getSystemHealthSnapshot } from '../systemMetrics.ts';
import { getPlatformSettings } from '../platformSettingsStore.ts';
import { normalizePlatformFeatureFlags } from '../../lib/platform-settings.ts';
import { resolveEffectiveTenantPlan } from '../../lib/plan-features.ts';
import {
  ensurePlanRequestsTable,
  expireStalePendingPlanRequests,
  mapPlanRequestRow,
  resolvePlatformUpiConfig,
  savePlatformUpiConfig,
} from '../planRequests.ts';
import { isValidDishImageUrl } from '../../lib/restaurant-engine.ts';
import { findDuplicatePhoneAccount } from '../lib/phoneUniqueness.ts';
import {
  extractGoogleVerificationCode,
  normalizeGoogleTagId,
} from '../../lib/restaurant-website.ts';
import {
  matchesBroadcastAudience,
  renderBroadcastTemplate,
} from '../../lib/broadcast-templates.ts';
import {
  formatAuditActionLabel,
  formatAuditCategoryLabel,
  formatAuditHourShort,
  formatAuditSeverityLabel,
  WATCHLIST_ACTIONS,
} from '../../lib/audit-meta.ts';
import {
  fireAutoBroadcastForTenant,
  listAutoBroadcastRules,
  runScheduledAutoBroadcastCheck,
  updateAutoBroadcastRule,
} from '../autoBroadcastService.ts';
import {
  armEmailDeliveryWorker,
  armNextScheduledBroadcastWakeup,
  dispatchBroadcastDeliveries,
  publishScheduledOrDraftCampaign,
  resolveBroadcastRecipients,
} from '../broadcastDispatch.ts';
import {
  checkWhatsAppGatewayStatus,
  disconnectWhatsAppGateway,
  fetchWhatsAppGatewayQr,
  getPlatformMessagingSettingsPublic,
  getPlatformMessagingSettingsRaw,
  sendViaResend,
  sendViaWhatsAppGateway,
  validateExternalGatewayUrl,
} from '../platformMessaging.ts';

export const superAdminRouter = Router();

// Strictly protect every route under /super-admin/* for verified Platform Admins only.
superAdminRouter.use('/super-admin', requirePlatformAdmin);

const slugRegex = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

const featureOverridesSchema = z.record(z.string(), z.boolean()).optional();

function computeTenantMrr(
  status: string,
  billingCycle: string,
  plan?: { monthlyPriceInr: number; yearlyPriceInr: number }
): number {
  if (status !== 'active' || !plan) return 0;
  return billingCycle === 'yearly'
    ? Math.round(plan.yearlyPriceInr / 12)
    : plan.monthlyPriceInr;
}

// ---------- OVERVIEW ----------

superAdminRouter.get('/super-admin/overview', async (_req: AuthedRequest, res) => {
  try {
    const [
      allTenants,
      allPlans,
      allBranches,
      allUsers,
      allOrders,
      allTickets,
      allLeads,
      allAnnouncements,
      logs,
      settings,
      customerCountsRows,
    ] = await Promise.all([
      db
        .select({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          tagline: tenants.tagline,
          description: tenants.description,
          logoUrl: tenants.logoUrl,
          email: tenants.email,
          phone: tenants.phone,
          address: tenants.address,
          gstin: tenants.gstin,
          businessHours: tenants.businessHours,
          currency: tenants.currency,
          taxRatePercent: tenants.taxRatePercent,
          serviceChargePercent: tenants.serviceChargePercent,
          deliveryChargeInr: tenants.deliveryChargeInr,
          status: tenants.status,
          planId: tenants.planId,
          planSyncEnabled: tenants.planSyncEnabled,
          customPlanJson: tenants.customPlanJson,
          customPlansJson: tenants.customPlansJson,
          billingCycle: tenants.billingCycle,
          onlineOrderingEnabled: tenants.onlineOrderingEnabled,
          socialLinksJson: tenants.socialLinksJson,
          trialEndsAt: tenants.trialEndsAt,
          subscriptionRenewsAt: tenants.subscriptionRenewsAt,
          createdAt: tenants.createdAt,
        })
        .from(tenants)
        .orderBy(desc(tenants.id)),
      db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceInr),
      db.select({ id: branches.id, tenantId: branches.tenantId }).from(branches),
      db
        .select({
          id: users.id,
          tenantId: users.tenantId,
          role: users.role,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          status: users.status,
        })
        .from(users),
      db
        .select({
          id: orders.id,
          tenantId: orders.tenantId,
          status: orders.status,
          totalInr: orders.totalInr,
        })
        .from(orders),
      db.select().from(supportTickets).orderBy(desc(supportTickets.updatedAt)),
      db.select().from(contactInquiries).orderBy(desc(contactInquiries.createdAt)),
      db.select().from(platformAnnouncements).orderBy(desc(platformAnnouncements.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
      getPlatformSettings(),
      db
        .select({
          tenantId: customers.tenantId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(customers)
        .groupBy(customers.tenantId),
    ]);

    const planMap = new Map(allPlans.map((p) => [p.id, p]));
    const tenantNameMap = new Map(allTenants.map((t) => [t.id, t.name]));

    const branchCountByTenant = new Map<number, number>();
    for (const b of allBranches) {
      branchCountByTenant.set(b.tenantId, (branchCountByTenant.get(b.tenantId) || 0) + 1);
    }

    const userCountByTenant = new Map<number, number>();
    const ownerByTenant = new Map<number, { fullName: string; email: string; phone: string }>();
    for (const u of allUsers) {
      if (u.tenantId) {
        userCountByTenant.set(u.tenantId, (userCountByTenant.get(u.tenantId) || 0) + 1);
        if (u.role === 'owner' && !ownerByTenant.has(u.tenantId)) {
          ownerByTenant.set(u.tenantId, { fullName: u.fullName, email: u.email, phone: u.phone });
        }
      }
    }

    const orderStatsByTenant = new Map<number, { count: number; gmvInr: number }>();
    let totalGmvInr = 0;
    for (const o of allOrders) {
      const prev = orderStatsByTenant.get(o.tenantId) || { count: 0, gmvInr: 0 };
      prev.count += 1;
      if (o.status !== 'cancelled') {
        const amt = Number(o.totalInr) || 0;
        prev.gmvInr += amt;
        totalGmvInr += amt;
      }
      orderStatsByTenant.set(o.tenantId, prev);
    }

    const customerCountByTenant = new Map<number, number>();
    for (const row of customerCountsRows) {
      customerCountByTenant.set(row.tenantId, Number(row.cnt || 0));
    }

    const tenantMetrics = allTenants.map((t) => {
      const catalogPlan = t.planId ? planMap.get(t.planId) : undefined;
      const effectivePlan = resolveEffectiveTenantPlan(t, catalogPlan);
      const oStats = orderStatsByTenant.get(t.id) || { count: 0, gmvInr: 0 };
      const owner = ownerByTenant.get(t.id);
      const mrrInr = computeTenantMrr(t.status, t.billingCycle, effectivePlan ?? undefined);
      const isCustomPlan = Boolean(effectivePlan?.isCustomPlan);
      return {
        id: t.id,
        name: t.name,
        slug: t.slug,
        email: t.email,
        phone: t.phone,
        status: t.status,
        planId: t.planId,
        planName: effectivePlan?.name || (isCustomPlan ? 'Custom Plan' : 'Starter'),
        planSyncEnabled: t.planSyncEnabled !== false,
        isCustomPlan,
        customPlan: t.customPlanJson || null,
        customPlans: t.customPlansJson || {},
        queuedPlans: Array.isArray((t.socialLinksJson as any)?.queuedPlans)
          ? (t.socialLinksJson as any).queuedPlans
          : [],
        billingCycle: t.billingCycle,
        mrrInr,
        branchCount: branchCountByTenant.get(t.id) || 0,
        userCount: userCountByTenant.get(t.id) || 0,
        customerCount: customerCountByTenant.get(t.id) || 0,
        orderCount: oStats.count,
        gmvInr: Math.round(oStats.gmvInr),
        ownerName: owner?.fullName || '',
        ownerEmail: owner?.email || t.email,
        ownerPhone: owner?.phone || '',
        tagline: t.tagline || '',
        description: t.description || '',
        logoUrl: t.logoUrl || '',
        address: t.address || '',
        gstin: t.gstin || '',
        businessHours: t.businessHours || '',
        currency: t.currency || 'INR',
        taxRatePercent: t.taxRatePercent ?? 0,
        serviceChargePercent: t.serviceChargePercent ?? 0,
        deliveryChargeInr: t.deliveryChargeInr ?? 0,
        upiId: t.socialLinksJson?.upiId || '',
        taxInclusive: t.socialLinksJson?.taxInclusive ?? true,
        onlineOrderingEnabled: t.onlineOrderingEnabled,
        featureOverrides: t.socialLinksJson?.featureOverrides || {},
        trialEndsAt: t.trialEndsAt,
        subscriptionRenewsAt: t.subscriptionRenewsAt,
        createdAt: t.createdAt,
      };
    });

    const totalMrrInr = tenantMetrics.reduce((sum, t) => sum + t.mrrInr, 0);

    const planBreakdown = allPlans.map((p) => {
      const matched = tenantMetrics.filter((t) => t.planId === p.id);
      const activeMatched = matched.filter((t) => t.status === 'active');
      return {
        ...p,
        tenantCount: matched.length,
        activeCount: activeMatched.length,
        mrrInr: activeMatched.reduce((sum, t) => sum + t.mrrInr, 0),
      };
    });

    res.json({
      summary: {
        totalRestaurants: allTenants.length,
        activeRestaurants: allTenants.filter((t) => t.status === 'active').length,
        trialAccounts: allTenants.filter((t) => t.status === 'trial').length,
        suspendedAccounts: allTenants.filter(
          (t) => t.status === 'suspended' || t.status === 'expired'
        ).length,
        totalMrrInr,
        arrInr: totalMrrInr * 12,
        totalPlatformOrders: allOrders.length,
        totalGmvInr: Math.round(totalGmvInr),
        totalUsers: allUsers.length,
        totalBranches: allBranches.length,
        openSupportTickets: allTickets.filter(
          (t) => t.status === 'open' || t.status === 'in_progress'
        ).length,
        newLeads: allLeads.filter((l) => l.status === 'new').length,
      },
      tenants: tenantMetrics,
      plans: planBreakdown,
      tickets: allTickets.map((t) => ({
        ...t,
        tenantName: tenantNameMap.get(t.tenantId) || `Shop #${t.tenantId}`,
      })),
      leads: allLeads,
      announcements: allAnnouncements,
      auditLogs: logs,
      settings,
    });
  } catch (error) {
    console.error('Super Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load platform control panel.' });
  }
});

// ---------- TENANTS / SHOPS ----------

superAdminRouter.post('/super-admin/tenants', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      // Owner Account (no mobile OTP verification required from Admin)
      ownerName: z.string().trim().min(2, 'Enter owner full name.').max(100),
      ownerEmail: z.string().trim().email('Enter a valid owner email address.').max(140),
      ownerPhone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
          'Enter a valid 10-digit owner mobile number.'
        ),
      password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
      confirmPassword: z.string().min(8, 'Confirm the owner password.').max(128),

      // Business / Shop Profile (strictly separate from owner contact)
      name: z.string().trim().min(2, 'Enter the restaurant or shop name.').max(120),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(slugRegex, 'Slug must use lowercase letters, numbers, and hyphens only.')
        .optional()
        .or(z.literal('')),
      businessPhone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
          'Enter a valid 10-digit business public mobile number.'
        ),
      businessEmail: z
        .string()
        .trim()
        .email('Enter a valid business public email address.')
        .max(140)
        .optional()
        .or(z.literal('')),
      state: z.string().trim().min(2, 'Select the business state.').max(80),
      city: z.string().trim().max(80).optional().default(''),
      address: z.string().trim().min(5, 'Enter the complete business address.').max(260),
      businessHours: z.string().trim().max(80).optional().default('11:00 AM – 11:30 PM'),
      description: z.string().trim().max(500).optional().default(''),
      logoUrl: z
        .string()
        .trim()
        .refine(
          (val) => val === '' || isValidDishImageUrl(val),
          'Logo must be a valid PNG, JPG, or WEBP image.'
        )
        .optional()
        .default(''),

      // Tax, Payment & Subscription Plan
      taxRatePercent: z.coerce.number().min(0).max(28).optional().default(5),
      taxInclusive: z.boolean().optional().default(true),
      gstin: z.string().trim().max(30).optional().default(''),
      upiId: z
        .string()
        .trim()
        .max(120)
        .refine(
          (val) => val === '' || /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(val),
          'Enter a valid UPI ID (for example: restaurant@okaxis).'
        )
        .optional()
        .default(''),
      planId: z.coerce.number().int().positive().nullable().optional(),
      billingCycle: z.enum(['monthly', 'yearly']).default('monthly'),
      status: z.enum(['active', 'trial', 'suspended', 'expired']).default('trial'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Complete all required shop and owner details.',
      });
    }

    if (parsed.data.password !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const normalizedOwnerEmail = parsed.data.ownerEmail.toLowerCase();
    const normalizedBusinessEmail = (parsed.data.businessEmail || '').trim().toLowerCase();

    let resolvedSlug = (parsed.data.slug || '').trim().toLowerCase();
    if (resolvedSlug) {
      const [existingSlug] = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(eq(tenants.slug, resolvedSlug))
        .limit(1);
      if (existingSlug) {
        return res.status(400).json({ error: `Slug "${resolvedSlug}" is already taken.` });
      }
    } else {
      const baseSlug =
        parsed.data.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 56)
          .replace(/-+$/g, '') || 'shop';
      const normalizedBase = baseSlug.length >= 3 ? baseSlug : `${baseSlug}-shop`;
      let candidate = normalizedBase;
      for (let attempt = 0; attempt < 6; attempt++) {
        const [existingSlug] = await db
          .select({ id: tenants.id })
          .from(tenants)
          .where(eq(tenants.slug, candidate))
          .limit(1);
        if (!existingSlug) {
          resolvedSlug = candidate;
          break;
        }
        candidate = `${normalizedBase}-${crypto.randomBytes(2).toString('hex')}`;
      }
      if (!resolvedSlug) {
        resolvedSlug = `${normalizedBase}-${crypto.randomBytes(3).toString('hex')}`;
      }
    }

    const [existingOwnerEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedOwnerEmail))
      .limit(1);
    if (existingOwnerEmail) {
      return res.status(409).json({
        error: 'An account with this owner email already exists.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.ownerPhone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error:
          duplicatePhone.source === 'invite'
            ? 'This owner mobile number already has an active team invitation.'
            : 'This owner mobile number is already registered to another account.',
      });
    }

    const settings = await getPlatformSettings();
    const trialEndsAt =
      parsed.data.status === 'trial'
        ? new Date(Date.now() + settings.defaultTrialDays * 86400000)
        : null;

    let resolvedPlanId = parsed.data.planId ?? null;
    if (!resolvedPlanId) {
      const [defaultPlan] = await db
        .select({ id: subscriptionPlans.id })
        .from(subscriptionPlans)
        .orderBy(subscriptionPlans.monthlyPriceInr)
        .limit(1);
      resolvedPlanId = defaultPlan?.id ?? null;
    }

    const resolvedState = parsed.data.state.trim();
    const resolvedCity = (parsed.data.city || '').trim();
    const rawAddress = parsed.data.address.trim();
    const resolvedAddress = [rawAddress, resolvedCity, resolvedState]
      .filter(
        (part, idx) => Boolean(part) && (idx === 0 || !rawAddress.toLowerCase().includes(part.toLowerCase()))
      )
      .filter(Boolean)
      .join(', ');

    const initialSocial: { upiId?: string; taxInclusive: boolean } = {
      taxInclusive: parsed.data.taxInclusive,
    };
    if (parsed.data.upiId) {
      initialSocial.upiId = parsed.data.upiId.toLowerCase();
    }

    const [createdTenant] = await db
      .insert(tenants)
      .values({
        name: parsed.data.name,
        slug: resolvedSlug,
        tagline: resolvedCity
          ? `${resolvedCity} Culinary Hospitality`
          : `${resolvedState} Culinary Hospitality`,
        description:
          parsed.data.description || `Official RestoCraft workspace for ${parsed.data.name}.`,
        logoUrl: parsed.data.logoUrl || '',
        coverImageUrl: '/src/assets/images/hero_restaurant_interior_1796816384229.jpg',
        brandColor: '#B45309',
        email: normalizedBusinessEmail,
        phone: parsed.data.businessPhone.trim(),
        address: resolvedAddress,
        gstin: parsed.data.gstin.toUpperCase(),
        businessHours: parsed.data.businessHours || '11:00 AM – 11:30 PM',
        currency: settings.defaultCurrency || 'INR',
        taxRatePercent: parsed.data.taxRatePercent,
        serviceChargePercent: 5,
        status: parsed.data.status,
        planId: resolvedPlanId,
        billingCycle: parsed.data.billingCycle,
        trialEndsAt,
        onlineOrderingEnabled: true,
        deliveryChargeInr: 40,
        loyaltyPointsPer100Inr: 0,
        loyaltyRedeemValueInr: 1,
        socialLinksJson: initialSocial,
      })
      .returning();

    const [mainBranch] = await db
      .insert(branches)
      .values({
        tenantId: createdTenant.id,
        slug: 'main-outlet',
        name: `${resolvedCity || resolvedState} Main Outlet`,
        city: resolvedCity || resolvedState,
        address: resolvedAddress,
        phone: parsed.data.businessPhone.trim(),
        managerName: parsed.data.ownerName,
        openingHours: parsed.data.businessHours || '11:00 AM – 11:30 PM',
      })
      .returning();

    const prefix = createdTenant.slug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'R');
    await db.insert(diningTables).values([
      {
        tenantId: createdTenant.id,
        branchId: mainBranch.id,
        tableNumber: 'T1',
        zone: 'Main Hall',
        capacity: 4,
        status: 'available',
        qrToken: `${prefix}-T1-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      },
      {
        tenantId: createdTenant.id,
        branchId: mainBranch.id,
        tableNumber: 'T2',
        zone: 'Main Hall',
        capacity: 4,
        status: 'available',
        qrToken: `${prefix}-T2-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      },
      {
        tenantId: createdTenant.id,
        branchId: mainBranch.id,
        tableNumber: 'T3',
        zone: 'Window',
        capacity: 2,
        status: 'available',
        qrToken: `${prefix}-T3-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      },
    ]);

    await db.insert(users).values({
      uid: `owner-${crypto.randomUUID()}`,
      email: normalizedOwnerEmail,
      passwordHash: hashPassword(parsed.data.password),
      fullName: parsed.data.ownerName,
      phone: parsed.data.ownerPhone.trim(),
      avatarUrl: '',
      tenantId: createdTenant.id,
      branchId: mainBranch.id,
      role: 'owner',
      jobTitle: 'Founder & Owner',
      responsibilitiesJson: ['owner', 'manager'],
      permissionsJson: ['*'],
      status: 'active',
    });

    await recordAuditLog({
      tenantId: createdTenant.id,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TENANT_CREATED',
      entityType: 'tenant',
      entityId: createdTenant.id,
      details: `Created shop "${createdTenant.name}" (${createdTenant.slug}) for owner ${normalizedOwnerEmail}`,
    });

    void fireAutoBroadcastForTenant({
      triggerKey: 'new_account_created',
      tenantId: createdTenant.id,
    }).catch((err) => console.error('Auto broadcast (new_account_created) failed:', err));

    if (createdTenant.status === 'active' && createdTenant.planId) {
      void fireAutoBroadcastForTenant({
        triggerKey: 'new_plan_subscribed',
        tenantId: createdTenant.id,
      }).catch((err) => console.error('Auto broadcast (new_plan_subscribed) failed:', err));
    }

    res.status(201).json(createdTenant);
  } catch (error) {
    console.error('Create tenant failed:', error);
    res.status(500).json({ error: 'Failed to create shop.' });
  }
});

superAdminRouter.patch('/super-admin/tenants/:id/status', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }
    const schema = z.object({
      status: z.enum(['active', 'trial', 'suspended', 'expired']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid tenant status.' });

    const [updated] = await db
      .update(tenants)
      .set({ status: parsed.data.status })
      .where(eq(tenants.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Shop not found.' });

    res.json(updated);

    void recordAuditLog({
      tenantId: id,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TENANT_STATUS_CHANGED',
      entityType: 'tenant',
      entityId: id,
      details: `Changed ${updated.name} status to ${parsed.data.status}`,
    }).catch((err) => console.error('Tenant status audit log failed:', err));
  } catch (error) {
    console.error('Tenant status update failed:', error);
    res.status(500).json({ error: 'Failed to update tenant status.' });
  }
});

superAdminRouter.patch('/super-admin/tenants/:id/password', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }

    const schema = z.object({
      newPassword: z.string().min(8, 'Password must be at least 8 characters.').max(128),
      confirmPassword: z.string().min(8, 'Confirm the new password.').max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter a valid new password (min 8 characters).',
      });
    }
    if (
      parsed.data.confirmPassword !== undefined &&
      parsed.data.newPassword !== parsed.data.confirmPassword
    ) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const [existingTenant] = await db
      .select({ id: tenants.id, name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, id))
      .limit(1);
    if (!existingTenant) {
      return res.status(404).json({ error: 'Shop not found.' });
    }

    let [targetUser] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
      })
      .from(users)
      .where(and(eq(users.tenantId, id), eq(users.role, 'owner')))
      .limit(1);

    if (!targetUser) {
      [targetUser] = await db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
        })
        .from(users)
        .where(and(eq(users.tenantId, id), ne(users.role, 'customer')))
        .limit(1);
    }

    if (!targetUser) {
      return res.status(404).json({ error: 'No owner account found for this shop.' });
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword) })
      .where(eq(users.id, targetUser.id));

    res.json({
      ok: true,
      userId: targetUser.id,
      email: targetUser.email,
      fullName: targetUser.fullName,
    });

    void recordAuditLog({
      tenantId: id,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'OWNER_PASSWORD_RESET',
      entityType: 'user',
      entityId: targetUser.id,
      details: `Admin reset password for ${targetUser.email} (${existingTenant.name})`,
    }).catch((err) => console.error('Password reset audit log failed:', err));
  } catch (error) {
    console.error('Owner password reset failed:', error);
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

superAdminRouter.patch('/super-admin/tenants/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }

    const schema = z.object({
      // Owner Account fields
      ownerName: z.string().trim().min(2, 'Enter owner full name.').max(100).optional(),
      ownerEmail: z.string().trim().email('Enter a valid owner email address.').max(140).optional(),
      ownerPhone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => val === '' || val.replace(/\D/g, '').length >= 10,
          'Enter a valid 10-digit owner mobile number.'
        )
        .optional(),

      // Business profile fields
      name: z.string().trim().min(2, 'Enter the restaurant or shop name.').max(120).optional(),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(slugRegex, 'Slug must use lowercase letters, numbers, and hyphens only.')
        .optional(),
      email: z
        .string()
        .trim()
        .email('Enter a valid business email address.')
        .max(140)
        .optional()
        .or(z.literal('')),
      phone: z.string().trim().max(25).optional(),
      address: z.string().trim().max(260).optional(),
      businessHours: z.string().trim().max(80).optional(),
      description: z.string().trim().max(500).optional(),
      logoUrl: z
        .string()
        .trim()
        .refine(
          (val) => val === '' || isValidDishImageUrl(val),
          'Logo must be a valid PNG, JPG, or WEBP image.'
        )
        .optional(),
      taxRatePercent: z.coerce.number().min(0).max(28).optional(),
      taxInclusive: z.boolean().optional(),
      gstin: z.string().trim().max(30).optional(),
      upiId: z
        .string()
        .trim()
        .max(120)
        .refine(
          (val) => val === '' || /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(val),
          'Enter a valid UPI ID (for example: restaurant@okaxis).'
        )
        .optional(),

      // Subscription & platform controls (used by Plan modal)
      status: z.enum(['active', 'trial', 'suspended', 'expired']).optional(),
      planId: z.coerce.number().int().positive().nullable().optional(),
      planSyncEnabled: z.boolean().optional(),
      customPlans: z
        .record(
          z.string(),
          z.object({
            name: z.string().trim().min(1, 'Plan name is required.').max(100),
            tagline: z.string().trim().max(240).optional().default(''),
            monthlyPriceInr: z.coerce.number().min(0).max(10000000),
            yearlyPriceInr: z.coerce.number().min(0).max(100000000),
            maxBranches: z.coerce.number().int().min(1).max(10000),
            maxStaff: z.coerce.number().int().min(1).max(100000),
            maxOrdersPerMonth: z.coerce.number().int().min(1).max(100000000),
            featuresJson: z.array(z.string().trim().max(200)).max(100).optional().default([]),
            featureKeysJson: z.array(z.string().trim().max(80)).max(100).optional().default([]),
            limitsJson: z.record(z.string(), z.coerce.number().int().min(0)).optional().default({}),
            sourcePlanId: z.coerce.number().int().positive().nullable().optional(),
            sourcePlanName: z.string().trim().max(100).optional(),
          })
        )
        .optional(),
      customPlan: z
        .object({
          name: z.string().trim().min(1, 'Custom plan name is required.').max(100),
          tagline: z.string().trim().max(240).optional().default(''),
          monthlyPriceInr: z.coerce.number().min(0).max(10000000),
          yearlyPriceInr: z.coerce.number().min(0).max(100000000),
          maxBranches: z.coerce.number().int().min(1).max(10000),
          maxStaff: z.coerce.number().int().min(1).max(100000),
          maxOrdersPerMonth: z.coerce.number().int().min(1).max(100000000),
          featuresJson: z.array(z.string().trim().max(200)).max(100).optional().default([]),
          featureKeysJson: z.array(z.string().trim().max(80)).max(100).optional().default([]),
          limitsJson: z.record(z.string(), z.coerce.number().int().min(0)).optional().default({}),
          sourcePlanId: z.coerce.number().int().positive().nullable().optional(),
          sourcePlanName: z.string().trim().max(100).optional(),
        })
        .nullable()
        .optional(),
      billingCycle: z.enum(['monthly', 'yearly']).optional(),
      trialEndsAt: z.string().nullable().optional(),
      subscriptionRenewsAt: z.string().nullable().optional(),
      onlineOrderingEnabled: z.boolean().optional(),
      featureOverrides: featureOverridesSchema,
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid update details.',
      });
    }

    const [existing] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Shop not found.' });

    if (parsed.data.slug && parsed.data.slug !== existing.slug) {
      const [collision] = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(and(eq(tenants.slug, parsed.data.slug), ne(tenants.id, id)))
        .limit(1);
      if (collision) {
        return res.status(400).json({ error: `Slug "${parsed.data.slug}" is already used.` });
      }
    }

    // Update owner account details if provided
    const hasOwnerUpdate =
      parsed.data.ownerName !== undefined ||
      parsed.data.ownerEmail !== undefined ||
      parsed.data.ownerPhone !== undefined;

    if (hasOwnerUpdate) {
      let [ownerRow] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(and(eq(users.tenantId, id), eq(users.role, 'owner')))
        .limit(1);

      if (!ownerRow) {
        [ownerRow] = await db
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(and(eq(users.tenantId, id), ne(users.role, 'customer')))
          .limit(1);
      }

      if (ownerRow) {
        const ownerPatch: Record<string, unknown> = {};
        if (parsed.data.ownerName !== undefined) ownerPatch.fullName = parsed.data.ownerName;
        if (parsed.data.ownerPhone !== undefined) ownerPatch.phone = parsed.data.ownerPhone;
        if (parsed.data.ownerEmail !== undefined) {
          const nextEmail = parsed.data.ownerEmail.toLowerCase();
          if (nextEmail !== ownerRow.email.toLowerCase()) {
            const [emailConflict] = await db
              .select({ id: users.id })
              .from(users)
              .where(and(eq(users.email, nextEmail), ne(users.id, ownerRow.id)))
              .limit(1);
            if (emailConflict) {
              return res.status(409).json({
                error: 'An account with this owner email already exists.',
              });
            }
          }
          ownerPatch.email = nextEmail;
        }
        if (Object.keys(ownerPatch).length > 0) {
          await db.update(users).set(ownerPatch).where(eq(users.id, ownerRow.id));
        }
      }
    }

    const updateSet: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateSet.name = parsed.data.name;
    if (parsed.data.slug !== undefined) updateSet.slug = parsed.data.slug;
    if (parsed.data.email !== undefined) updateSet.email = parsed.data.email.toLowerCase();
    if (parsed.data.phone !== undefined) updateSet.phone = parsed.data.phone;
    if (parsed.data.address !== undefined) updateSet.address = parsed.data.address;
    if (parsed.data.businessHours !== undefined) updateSet.businessHours = parsed.data.businessHours;
    if (parsed.data.description !== undefined) updateSet.description = parsed.data.description;
    if (parsed.data.logoUrl !== undefined) updateSet.logoUrl = parsed.data.logoUrl;
    if (parsed.data.gstin !== undefined) updateSet.gstin = parsed.data.gstin.toUpperCase();
    if (parsed.data.taxRatePercent !== undefined) {
      updateSet.taxRatePercent = parsed.data.taxRatePercent;
    }
    if (parsed.data.status !== undefined) updateSet.status = parsed.data.status;
    if (parsed.data.planId !== undefined) updateSet.planId = parsed.data.planId;
    if (parsed.data.planSyncEnabled !== undefined) {
      updateSet.planSyncEnabled = parsed.data.planSyncEnabled;
    }
    if (parsed.data.customPlans !== undefined) {
      const nowIso = new Date().toISOString();
      const nextMap: Record<string, any> = {};
      for (const [k, v] of Object.entries(parsed.data.customPlans)) {
        nextMap[k] = { ...v, detachedAt: nowIso };
      }
      updateSet.customPlansJson = nextMap;
    }
    if (parsed.data.customPlan !== undefined) {
      updateSet.customPlanJson = parsed.data.customPlan
        ? {
            ...parsed.data.customPlan,
            detachedAt: new Date().toISOString(),
          }
        : null;
    }
    if (parsed.data.billingCycle !== undefined) updateSet.billingCycle = parsed.data.billingCycle;
    if (parsed.data.onlineOrderingEnabled !== undefined) {
      updateSet.onlineOrderingEnabled = parsed.data.onlineOrderingEnabled;
    }
    if (parsed.data.trialEndsAt !== undefined) {
      updateSet.trialEndsAt = parsed.data.trialEndsAt ? new Date(parsed.data.trialEndsAt) : null;
    }
    if (parsed.data.subscriptionRenewsAt !== undefined) {
      updateSet.subscriptionRenewsAt = parsed.data.subscriptionRenewsAt
        ? new Date(parsed.data.subscriptionRenewsAt)
        : null;
    }
    if (
      parsed.data.featureOverrides !== undefined ||
      parsed.data.taxInclusive !== undefined ||
      parsed.data.upiId !== undefined
    ) {
      const nextSocial = { ...(existing.socialLinksJson || {}) };
      if (parsed.data.featureOverrides !== undefined) {
        nextSocial.featureOverrides = {
          ...(existing.socialLinksJson?.featureOverrides || {}),
          ...parsed.data.featureOverrides,
        };
      }
      if (parsed.data.taxInclusive !== undefined) {
        nextSocial.taxInclusive = parsed.data.taxInclusive;
      }
      if (parsed.data.upiId !== undefined) {
        nextSocial.upiId = parsed.data.upiId.toLowerCase();
      }
      updateSet.socialLinksJson = nextSocial;
    }

    let updated = existing;
    if (Object.keys(updateSet).length > 0) {
      [updated] = await db
        .update(tenants)
        .set(updateSet)
        .where(eq(tenants.id, id))
        .returning();
    }

    res.json(updated);

    const becameActivePaidPlan =
      updated.status === 'active' &&
      Boolean(updated.planId) &&
      (existing.status !== 'active' || existing.planId !== updated.planId);
    if (becameActivePaidPlan) {
      void fireAutoBroadcastForTenant({
        triggerKey: 'new_plan_subscribed',
        tenantId: id,
      }).catch((err) => console.error('Auto broadcast (new_plan_subscribed) failed:', err));
    }

    void recordAuditLog({
      tenantId: id,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TENANT_UPDATED',
      entityType: 'tenant',
      entityId: id,
      details: `Updated ${updated.name} (${[
        ...Object.keys(updateSet),
        ...(hasOwnerUpdate ? ['ownerAccount'] : []),
      ].join(', ')})`,
    }).catch((err) => console.error('Tenant update audit log failed:', err));
  } catch (error) {
    console.error('Tenant update failed:', error);
    res.status(500).json({ error: 'Failed to update shop.' });
  }
});

// Assign a New Plan to a shop: activates immediately if no active unexpired plan, otherwise stores in Queue
superAdminRouter.post('/super-admin/tenants/:id/plans/assign', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }

    const schema = z.object({
      planId: z.coerce.number().int().positive('Select a valid plan.'),
      billingCycle: z.enum(['monthly', 'yearly']),
      durationDays: z.coerce
        .number()
        .int()
        .min(1, 'Duration must be at least 1 day.')
        .max(3650, 'Duration cannot exceed 3650 days.'),
      note: z.string().trim().max(240).optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid plan assignment details.',
      });
    }

    const [[existing], [catalogPlan]] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, id)).limit(1),
      db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, parsed.data.planId))
        .limit(1),
    ]);

    if (!existing) {
      return res.status(404).json({ error: 'Shop not found.' });
    }
    if (!catalogPlan) {
      return res.status(404).json({ error: 'Selected plan not found.' });
    }

    const override =
      existing.planSyncEnabled === false
        ? existing.customPlansJson?.[String(catalogPlan.id)]
        : undefined;
    const planName = override?.name || catalogPlan.name;
    const priceInr =
      parsed.data.billingCycle === 'yearly'
        ? override?.yearlyPriceInr ?? catalogPlan.yearlyPriceInr
        : override?.monthlyPriceInr ?? catalogPlan.monthlyPriceInr;

    const nowMs = Date.now();
    const durationMs = parsed.data.durationDays * 86_400_000;
    const hasActiveUnexpiredPlan =
      existing.status === 'active' &&
      Boolean(existing.planId) &&
      (!existing.subscriptionRenewsAt ||
        new Date(existing.subscriptionRenewsAt).getTime() > nowMs);

    const existingSocial = (existing.socialLinksJson || {}) as Record<string, any>;
    const existingQueue: any[] = Array.isArray(existingSocial.queuedPlans)
      ? [...existingSocial.queuedPlans]
      : [];

    if (!hasActiveUnexpiredPlan) {
      const renewsAt = new Date(nowMs + durationMs);
      const [updated] = await db
        .update(tenants)
        .set({
          status: 'active',
          planId: catalogPlan.id,
          billingCycle: parsed.data.billingCycle,
          trialEndsAt: null,
          subscriptionRenewsAt: renewsAt,
          customPlanJson:
            existing.planSyncEnabled === false && override ? override : null,
        })
        .where(eq(tenants.id, id))
        .returning();

      void recordAuditLog({
        tenantId: id,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'TENANT_PLAN_ACTIVATED',
        entityType: 'tenant',
        entityId: id,
        details: `Activated ${planName} (${parsed.data.billingCycle}, ${parsed.data.durationDays} days) for ${existing.name}`,
      }).catch((err) => console.error('Plan activation audit log failed:', err));

      emitTenantEvent(id, 'tenant:settings_updated', { type: 'plan_activated', planId: catalogPlan.id });

      return res.json({
        mode: 'activated',
        tenant: updated,
        queuedPlans: existingQueue,
      });
    }

    // Active plan exists → store new plan in Queue right after current/last queued plan
    let startAnchorMs = existing.subscriptionRenewsAt
      ? Math.max(nowMs, new Date(existing.subscriptionRenewsAt).getTime())
      : nowMs;
    if (existingQueue.length > 0) {
      const lastEndsMs = new Date(existingQueue[existingQueue.length - 1].endsAt).getTime();
      if (Number.isFinite(lastEndsMs) && lastEndsMs > startAnchorMs) {
        startAnchorMs = lastEndsMs;
      }
    }

    const queuedPlan = {
      id: `qp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      planId: catalogPlan.id,
      planName,
      billingCycle: parsed.data.billingCycle,
      durationDays: parsed.data.durationDays,
      priceInr,
      startsAt: new Date(startAnchorMs).toISOString(),
      endsAt: new Date(startAnchorMs + durationMs).toISOString(),
      addedAt: new Date(nowMs).toISOString(),
      addedByEmail: req.auth!.email,
      ...(parsed.data.note ? { note: parsed.data.note } : {}),
    };

    const nextQueue = [...existingQueue, queuedPlan];
    const [updated] = await db
      .update(tenants)
      .set({
        socialLinksJson: {
          ...existingSocial,
          queuedPlans: nextQueue,
        } as any,
      })
      .where(eq(tenants.id, id))
      .returning();

    void recordAuditLog({
      tenantId: id,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TENANT_PLAN_QUEUED',
      entityType: 'tenant',
      entityId: id,
      details: `Queued ${planName} (${parsed.data.billingCycle}, ${parsed.data.durationDays} days) for ${existing.name}`,
    }).catch((err) => console.error('Plan queue audit log failed:', err));

    emitTenantEvent(id, 'tenant:settings_updated', { type: 'plan_queued', planId: catalogPlan.id });

    return res.json({
      mode: 'queued',
      queuedPlan,
      queuedPlans: nextQueue,
      tenant: updated,
    });
  } catch (error) {
    console.error('Assign/queue tenant plan failed:', error);
    return res.status(500).json({ error: 'Failed to assign plan.' });
  }
});

// Remove a queued plan and recalculate sequential dates for remaining queue items
superAdminRouter.delete(
  '/super-admin/tenants/:id/plans/queue/:queueId',
  async (req: AuthedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const queueId = String(req.params.queueId || '').trim();
      if (!Number.isInteger(id) || id <= 0 || !queueId) {
        return res.status(400).json({ error: 'Invalid request.' });
      }

      const [existing] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Shop not found.' });
      }

      const existingSocial = (existing.socialLinksJson || {}) as Record<string, any>;
      const existingQueue: any[] = Array.isArray(existingSocial.queuedPlans)
        ? existingSocial.queuedPlans
        : [];
      const removed = existingQueue.find((q) => q.id === queueId);
      if (!removed) {
        return res.status(404).json({ error: 'Queued plan not found.' });
      }

      const remaining = existingQueue.filter((q) => q.id !== queueId);
      let cursorMs = existing.subscriptionRenewsAt
        ? Math.max(Date.now(), new Date(existing.subscriptionRenewsAt).getTime())
        : Date.now();
      const recalculated = remaining.map((item) => {
        const durMs = Math.max(1, Number(item.durationDays) || 30) * 86_400_000;
        const nextItem = {
          ...item,
          startsAt: new Date(cursorMs).toISOString(),
          endsAt: new Date(cursorMs + durMs).toISOString(),
        };
        cursorMs += durMs;
        return nextItem;
      });

      await db
        .update(tenants)
        .set({
          socialLinksJson: {
            ...existingSocial,
            queuedPlans: recalculated,
          } as any,
        })
        .where(eq(tenants.id, id));

      void recordAuditLog({
        tenantId: id,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'TENANT_PLAN_QUEUE_REMOVED',
        entityType: 'tenant',
        entityId: id,
        details: `Removed queued plan ${removed.planName} (${removed.durationDays} days) from ${existing.name}`,
      }).catch((err) => console.error('Plan queue remove audit log failed:', err));

      emitTenantEvent(id, 'tenant:settings_updated', { type: 'plan_queue_removed' });

      return res.json({ ok: true, queuedPlans: recalculated });
    } catch (error) {
      console.error('Remove queued plan failed:', error);
      return res.status(500).json({ error: 'Failed to remove queued plan.' });
    }
  }
);

// Delete the current active plan; immediately promotes the next queued plan if one exists
superAdminRouter.delete(
  '/super-admin/tenants/:id/plans/active',
  async (req: AuthedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid shop ID.' });
      }

      const [existing] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Shop not found.' });
      }

      const existingSocial = (existing.socialLinksJson || {}) as Record<string, any>;
      const existingQueue: any[] = Array.isArray(existingSocial.queuedPlans)
        ? [...existingSocial.queuedPlans]
        : [];

      if (existingQueue.length > 0) {
        const [nextPlan, ...rest] = existingQueue;
        const nowMs = Date.now();
        const nextDurMs = Math.max(1, Number(nextPlan.durationDays) || 30) * 86_400_000;
        const nextRenewsAtMs = nowMs + nextDurMs;

        let cursorMs = nextRenewsAtMs;
        const recalculated = rest.map((item) => {
          const durMs = Math.max(1, Number(item.durationDays) || 30) * 86_400_000;
          const updatedItem = {
            ...item,
            startsAt: new Date(cursorMs).toISOString(),
            endsAt: new Date(cursorMs + durMs).toISOString(),
          };
          cursorMs += durMs;
          return updatedItem;
        });

        const override =
          existing.planSyncEnabled === false
            ? existing.customPlansJson?.[String(nextPlan.planId)] || null
            : null;

        const [updated] = await db
          .update(tenants)
          .set({
            status: 'active',
            planId: Number(nextPlan.planId),
            billingCycle: nextPlan.billingCycle === 'yearly' ? 'yearly' : 'monthly',
            trialEndsAt: null,
            subscriptionRenewsAt: new Date(nextRenewsAtMs),
            customPlanJson: override,
            socialLinksJson: {
              ...existingSocial,
              queuedPlans: recalculated,
            } as any,
          })
          .where(eq(tenants.id, id))
          .returning();

        void recordAuditLog({
          tenantId: id,
          actorEmail: req.auth!.email,
          actorRole: 'super_admin',
          action: 'TENANT_ACTIVE_PLAN_DELETED_PROMOTED',
          entityType: 'tenant',
          entityId: id,
          details: `Deleted active plan on ${existing.name} and immediately activated queued plan ${nextPlan.planName} (${nextPlan.billingCycle}, ${nextPlan.durationDays} days)`,
        }).catch((err) => console.error('Active plan promote audit log failed:', err));

        emitTenantEvent(id, 'tenant:settings_updated', {
          type: 'plan_promoted',
          planId: Number(nextPlan.planId),
        });

        return res.json({
          ok: true,
          promotedPlan: nextPlan,
          tenant: updated,
          queuedPlans: recalculated,
        });
      }

      // No queued plans → clear active plan to No Plan
      const [updated] = await db
        .update(tenants)
        .set({
          status: 'trial',
          planId: null,
          billingCycle: 'monthly',
          trialEndsAt: null,
          subscriptionRenewsAt: null,
          customPlanJson: null,
        })
        .where(eq(tenants.id, id))
        .returning();

      void recordAuditLog({
        tenantId: id,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'TENANT_ACTIVE_PLAN_DELETED',
        entityType: 'tenant',
        entityId: id,
        details: `Deleted active plan on ${existing.name} (no queued plan available)`,
      }).catch((err) => console.error('Active plan delete audit log failed:', err));

      emitTenantEvent(id, 'tenant:settings_updated', { type: 'plan_deleted' });

      return res.json({
        ok: true,
        promotedPlan: null,
        tenant: updated,
        queuedPlans: [],
      });
    } catch (error) {
      console.error('Delete active plan failed:', error);
      return res.status(500).json({ error: 'Failed to delete active plan.' });
    }
  }
);

// ---------- SUPER ADMIN PLAN UPGRADE REQUESTS & UPI CONFIG ----------

superAdminRouter.get('/super-admin/plan-requests', async (_req: AuthedRequest, res) => {
  try {
    await expireStalePendingPlanRequests();
    const [upi, result] = await Promise.all([
      resolvePlatformUpiConfig(),
      db.execute(sql`
        SELECT * FROM plan_upgrade_requests
        ORDER BY
          CASE WHEN status = 'pending' THEN 0 ELSE 1 END,
          created_at DESC
        LIMIT 100
      `),
    ]);

    const rawRows = Array.isArray((result as any)?.rows)
      ? (result as any).rows
      : Array.isArray(result)
      ? result
      : [];
    const requests = rawRows.map(mapPlanRequestRow);
    const pendingCount = requests.filter((r) => r.status === 'pending').length;

    return res.json({
      upiId: upi.upiId,
      payeeName: upi.payeeName,
      pendingCount,
      requests,
    });
  } catch (error) {
    console.error('Load super-admin plan requests failed:', error);
    return res.status(500).json({ error: 'Failed to load plan requests.' });
  }
});

superAdminRouter.patch('/super-admin/plan-upi', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      upiId: z
        .string()
        .trim()
        .min(3, 'Enter a valid UPI ID.')
        .max(120)
        .regex(/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/, 'Enter a valid UPI ID (e.g. name@okaxis).'),
      payeeName: z.string().trim().min(2, 'Enter a payee name.').max(100).default('RestoCraft'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid UPI settings.',
      });
    }

    const saved = await savePlatformUpiConfig(parsed.data);

    void recordAuditLog({
      tenantId: req.auth!.homeTenantId || 1,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLATFORM_UPI_UPDATED',
      entityType: 'platform_upi_config',
      entityId: '1',
      details: `Updated platform UPI ID to ${saved.upiId} (${saved.payeeName})`,
    }).catch(() => {});

    return res.json({ ok: true, ...saved });
  } catch (error) {
    console.error('Save platform UPI failed:', error);
    return res.status(500).json({ error: 'Failed to save UPI settings.' });
  }
});

superAdminRouter.post(
  '/super-admin/plan-requests/:id/approve',
  async (req: AuthedRequest, res) => {
    try {
      await expireStalePendingPlanRequests();
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid request ID.' });
      }
      const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);

      const reqResult = await db.execute(
        sql`SELECT * FROM plan_upgrade_requests WHERE id = ${requestId} LIMIT 1`
      );
      const reqRows = Array.isArray((reqResult as any)?.rows)
        ? (reqResult as any).rows
        : Array.isArray(reqResult)
        ? reqResult
        : [];
      if (!reqRows[0]) {
        return res.status(404).json({ error: 'Plan request not found.' });
      }

      const planReq = mapPlanRequestRow(reqRows[0]);
      if (planReq.status !== 'pending') {
        return res.status(409).json({
          error: `This request is already ${planReq.status}.`,
        });
      }

      const [[tenantRow], [catalogPlan]] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.id, planReq.tenantId)).limit(1),
        db
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.id, planReq.planId))
          .limit(1),
      ]);

      if (!tenantRow || !catalogPlan) {
        return res.status(404).json({ error: 'Shop or plan no longer exists.' });
      }

      const nowMs = Date.now();
      const durationDays = Math.max(1, Number(planReq.durationDays) || (planReq.billingCycle === 'yearly' ? 365 : 30));
      const durationMs = durationDays * 86_400_000;
      const hasActiveUnexpiredPlan =
        tenantRow.status === 'active' &&
        Boolean(tenantRow.planId) &&
        (!tenantRow.subscriptionRenewsAt ||
          new Date(tenantRow.subscriptionRenewsAt).getTime() > nowMs);

      const override =
        tenantRow.planSyncEnabled === false
          ? tenantRow.customPlansJson?.[String(catalogPlan.id)]
          : undefined;
      let mode: 'activated' | 'queued' = 'activated';

      if (!hasActiveUnexpiredPlan) {
        await db
          .update(tenants)
          .set({
            status: 'active',
            planId: catalogPlan.id,
            billingCycle: planReq.billingCycle,
            trialEndsAt: null,
            subscriptionRenewsAt: new Date(nowMs + durationMs),
            customPlanJson: override || null,
          })
          .where(eq(tenants.id, tenantRow.id));
      } else {
        mode = 'queued';
        const existingSocial = (tenantRow.socialLinksJson || {}) as Record<string, any>;
        const existingQueue: any[] = Array.isArray(existingSocial.queuedPlans)
          ? [...existingSocial.queuedPlans]
          : [];
        let startAnchorMs = tenantRow.subscriptionRenewsAt
          ? Math.max(nowMs, new Date(tenantRow.subscriptionRenewsAt).getTime())
          : nowMs;
        if (existingQueue.length > 0) {
          const lastEndsMs = new Date(existingQueue[existingQueue.length - 1].endsAt).getTime();
          if (Number.isFinite(lastEndsMs) && lastEndsMs > startAnchorMs) {
            startAnchorMs = lastEndsMs;
          }
        }
        const queuedPlan = {
          id: `qp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          planId: catalogPlan.id,
          planName: override?.name || catalogPlan.name,
          billingCycle: planReq.billingCycle,
          durationDays,
          priceInr: planReq.amountInr,
          startsAt: new Date(startAnchorMs).toISOString(),
          endsAt: new Date(startAnchorMs + durationMs).toISOString(),
          addedAt: new Date(nowMs).toISOString(),
          addedByEmail: req.auth!.email,
          note: planReq.utrNumber ? `UPI UTR: ${planReq.utrNumber}` : 'Approved from UPI request',
        };
        await db
          .update(tenants)
          .set({
            socialLinksJson: {
              ...existingSocial,
              queuedPlans: [...existingQueue, queuedPlan],
            } as any,
          })
          .where(eq(tenants.id, tenantRow.id));
      }

      await db.execute(sql`
        UPDATE plan_upgrade_requests
        SET status = 'approved',
            admin_note = ${adminNote},
            reviewed_at = NOW()
        WHERE id = ${requestId}
      `);

      emitTenantEvent(tenantRow.id, 'tenant:settings_updated', {
        type: mode === 'queued' ? 'plan_request_approved_queued' : 'plan_request_approved',
        requestId,
        planId: catalogPlan.id,
      });

      void recordAuditLog({
        tenantId: tenantRow.id,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'PLAN_REQUEST_APPROVED',
        entityType: 'plan_upgrade_request',
        entityId: String(requestId),
        details: `Approved ${planReq.planName} (${planReq.billingCycle}, ₹${planReq.amountInr}) for ${tenantRow.name} — ${mode}`,
      }).catch(() => {});

      return res.json({ ok: true, mode });
    } catch (error) {
      console.error('Approve plan request failed:', error);
      return res.status(500).json({ error: 'Failed to approve plan request.' });
    }
  }
);

superAdminRouter.post(
  '/super-admin/plan-requests/:id/reject',
  async (req: AuthedRequest, res) => {
    try {
      await expireStalePendingPlanRequests();
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid request ID.' });
      }
      const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);

      const reqResult = await db.execute(
        sql`SELECT * FROM plan_upgrade_requests WHERE id = ${requestId} LIMIT 1`
      );
      const reqRows = Array.isArray((reqResult as any)?.rows)
        ? (reqResult as any).rows
        : Array.isArray(reqResult)
        ? reqResult
        : [];
      if (!reqRows[0]) {
        return res.status(404).json({ error: 'Plan request not found.' });
      }

      const planReq = mapPlanRequestRow(reqRows[0]);
      if (planReq.status !== 'pending') {
        return res.status(409).json({
          error: `This request is already ${planReq.status}.`,
        });
      }

      await db.execute(sql`
        UPDATE plan_upgrade_requests
        SET status = 'rejected',
            admin_note = ${adminNote},
            reviewed_at = NOW()
        WHERE id = ${requestId}
      `);

      emitTenantEvent(planReq.tenantId, 'tenant:settings_updated', {
        type: 'plan_request_rejected',
        requestId,
      });

      void recordAuditLog({
        tenantId: planReq.tenantId,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'PLAN_REQUEST_REJECTED',
        entityType: 'plan_upgrade_request',
        entityId: String(requestId),
        details: `Rejected ${planReq.planName} (${planReq.billingCycle}, ₹${planReq.amountInr}) for ${planReq.tenantName}${adminNote ? ` · ${adminNote}` : ''}`,
      }).catch(() => {});

      return res.json({ ok: true });
    } catch (error) {
      console.error('Reject plan request failed:', error);
      return res.status(500).json({ error: 'Failed to reject plan request.' });
    }
  }
);

superAdminRouter.delete('/super-admin/tenants/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }

    const confirmSlug = String(req.body?.confirmSlug || '').trim().toLowerCase();
    const [[existing], [fallbackTenant]] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, id)).limit(1),
      db.select({ id: tenants.id }).from(tenants).where(ne(tenants.id, id)).limit(1),
    ]);
    if (!existing) return res.status(404).json({ error: 'Shop not found.' });
    if (!fallbackTenant) {
      return res.status(400).json({
        error: 'Cannot delete the only remaining shop on the platform.',
      });
    }

    if (confirmSlug !== existing.slug.toLowerCase()) {
      return res.status(400).json({
        error: `Please type "${existing.slug}" to confirm permanent deletion.`,
      });
    }

    await db.transaction(async (tx) => {
      // Remove subdomains linked to this tenant (or matching its slug)
      await tx
        .delete(shopSubdomains)
        .where(
          or(
            eq(shopSubdomains.tenantId, id),
            eq(shopSubdomains.subdomain, existing.slug.toLowerCase())
          )
        );

      // Remove all audit logs belonging to this tenant or referencing it directly
      await tx
        .delete(auditLogs)
        .where(
          or(
            eq(auditLogs.tenantId, id),
            and(eq(auditLogs.entityType, 'tenant'), eq(auditLogs.entityId, String(id)))
          )
        );

      // Protect the currently logged-in admin and any platform admin accounts from accidental deletion;
      // permanently delete every owner, manager, staff, and customer user belonging to this shop.
      const tenantUsers = await tx
        .select({
          id: users.id,
          role: users.role,
          responsibilitiesJson: users.responsibilitiesJson,
        })
        .from(users)
        .where(eq(users.tenantId, id));

      for (const u of tenantUsers) {
        const isProtectedAdmin =
          u.id === req.auth!.userId ||
          u.role === 'super_admin' ||
          (u.responsibilitiesJson || []).includes('super_admin');
        if (isProtectedAdmin) {
          await tx
            .update(users)
            .set({ tenantId: fallbackTenant.id, branchId: null })
            .where(eq(users.id, u.id));
        } else {
          await tx.delete(users).where(eq(users.id, u.id));
        }
      }

      // Deleting the tenant cascades across all 28 operational tables
      // (branches, zones, tables, menu, suppliers, inventory, recipes, stock, POs,
      // customers, coupons, orders, order items, status history, payments, reservations,
      // expenses, cash shifts, tasks, attendance, loyalty, feedback, notifications,
      // tickets, invitations, complaints, wallet transactions).
      await tx.delete(tenants).where(eq(tenants.id, id));
    });

    res.json({ ok: true, id, permanentlyDeleted: true });
  } catch (error) {
    console.error('Delete tenant failed:', error);
    res.status(500).json({ error: 'Failed to delete shop.' });
  }
});

// ---------- CROSS-PLATFORM USERS ----------

superAdminRouter.get('/super-admin/users', async (_req: AuthedRequest, res) => {
  try {
    const [allUsers, allTenants] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          tenantId: users.tenantId,
          role: users.role,
          jobTitle: users.jobTitle,
          responsibilitiesJson: users.responsibilitiesJson,
          status: users.status,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt)),
      db.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants),
    ]);

    const tenantMap = new Map(allTenants.map((t) => [t.id, t]));
    const rows = allUsers.map((u) => {
      const t = u.tenantId ? tenantMap.get(u.tenantId) : undefined;
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        tenantId: u.tenantId,
        tenantName: t?.name || 'Unassigned',
        tenantSlug: t?.slug || '',
        role: u.role,
        jobTitle: u.jobTitle,
        status: u.status,
        isPlatformAdmin:
          u.role === 'super_admin' || (u.responsibilitiesJson || []).includes('super_admin'),
        createdAt: u.createdAt,
      };
    });

    res.json({ users: rows });
  } catch (error) {
    console.error('Super Admin users fetch failed:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

superAdminRouter.patch('/super-admin/users/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const schema = z.object({
      status: z.enum(['active', 'on_leave', 'inactive']).optional(),
      role: z
        .enum(['owner', 'manager', 'cashier', 'chef', 'waiter', 'staff', 'customer'])
        .optional(),
      isPlatformAdmin: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user update.' });
    }

    const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'User not found.' });

    if (id === req.auth!.userId) {
      if (parsed.data.status && parsed.data.status !== 'active') {
        return res.status(400).json({ error: 'Cannot deactivate your own account.' });
      }
      if (parsed.data.isPlatformAdmin === false) {
        return res.status(400).json({ error: 'Cannot revoke your own admin access.' });
      }
    }

    if (parsed.data.isPlatformAdmin === true && id !== req.auth!.userId) {
      return res.status(403).json({
        error: 'Only one platform administrator account is allowed.',
      });
    }

    const updateSet: Record<string, unknown> = {};
    if (parsed.data.status !== undefined) updateSet.status = parsed.data.status;
    if (parsed.data.role !== undefined) updateSet.role = parsed.data.role;
    if (parsed.data.isPlatformAdmin === false) {
      const current = new Set(existing.responsibilitiesJson || []);
      current.delete('super_admin');
      updateSet.responsibilitiesJson = Array.from(current);
    }

    const [updated] = await db
      .update(users)
      .set(updateSet)
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        status: users.status,
        responsibilitiesJson: users.responsibilitiesJson,
      });

    res.json({
      ...updated,
      isPlatformAdmin:
        updated.role === 'super_admin' ||
        (updated.responsibilitiesJson || []).includes('super_admin'),
    });

    void recordAuditLog({
      tenantId: existing.tenantId,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: id,
      details: `Updated ${existing.email} (${Object.keys(updateSet).join(', ')})`,
    }).catch((err) => console.error('User update audit log failed:', err));
  } catch (error) {
    console.error('Super Admin user update failed:', error);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

// ---------- SUBSCRIPTION PLANS ----------

const planLimitsSchema = z
  .object({
    maxTables: z.coerce.number().int().min(-1).max(100000).optional(),
    maxMenuItems: z.coerce.number().int().min(-1).max(100000).optional(),
    maxCustomers: z.coerce.number().int().min(-1).max(10000000).optional(),
    maxWhatsAppAccounts: z.coerce.number().int().min(-1).max(1000).optional(),
    maxGalleryPhotos: z.coerce.number().int().min(-1).max(10000).optional(),
  })
  .default({});

const planSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,40}$/, 'Code must be 2-40 lowercase letters/numbers.')
    .optional(),
  name: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(160).default(''),
  monthlyPriceInr: z.coerce.number().int().min(0).max(1000000),
  yearlyPriceInr: z.coerce.number().int().min(0).max(10000000),
  maxBranches: z.coerce.number().int().min(1).max(10000),
  maxStaff: z.coerce.number().int().min(1).max(100000),
  maxOrdersPerMonth: z.coerce.number().int().min(1).max(100000000),
  featuresJson: z.array(z.string().trim().min(1).max(140)).max(60).default([]),
  featureKeysJson: z.array(z.string().trim().min(1).max(80)).max(60).default([]),
  limitsJson: planLimitsSchema,
  isActive: z.boolean().default(true),
});

superAdminRouter.post('/super-admin/plans', async (req: AuthedRequest, res) => {
  try {
    const parsed = planSchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.code) {
      return res.status(400).json({
        error: parsed.error?.issues[0]?.message || 'Plan code and valid details are required.',
      });
    }
    const [exists] = await db
      .select({ id: subscriptionPlans.id })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, parsed.data.code))
      .limit(1);
    if (exists) {
      return res.status(400).json({ error: `Plan code "${parsed.data.code}" already exists.` });
    }
    const [created] = await db
      .insert(subscriptionPlans)
      .values({
        code: parsed.data.code,
        name: parsed.data.name,
        tagline: parsed.data.tagline,
        monthlyPriceInr: parsed.data.monthlyPriceInr,
        yearlyPriceInr: parsed.data.yearlyPriceInr,
        maxBranches: parsed.data.maxBranches,
        maxStaff: parsed.data.maxStaff,
        maxOrdersPerMonth: parsed.data.maxOrdersPerMonth,
        featuresJson: parsed.data.featuresJson,
        featureKeysJson: parsed.data.featureKeysJson,
        limitsJson: parsed.data.limitsJson,
        isActive: parsed.data.isActive,
      })
      .returning();

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLAN_CREATED',
      entityType: 'plan',
      entityId: created.id,
      details: `Created plan "${created.name}" (₹${created.monthlyPriceInr}/mo)`,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create plan failed:', error);
    res.status(500).json({ error: 'Failed to create plan.' });
  }
});

superAdminRouter.patch('/super-admin/plans/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid plan ID.' });
    }
    const parsed = planSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid plan update.',
      });
    }
    const updateSet: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateSet.name = parsed.data.name;
    if (parsed.data.tagline !== undefined) updateSet.tagline = parsed.data.tagline;
    if (parsed.data.monthlyPriceInr !== undefined) {
      updateSet.monthlyPriceInr = parsed.data.monthlyPriceInr;
    }
    if (parsed.data.yearlyPriceInr !== undefined) {
      updateSet.yearlyPriceInr = parsed.data.yearlyPriceInr;
    }
    if (parsed.data.maxBranches !== undefined) updateSet.maxBranches = parsed.data.maxBranches;
    if (parsed.data.maxStaff !== undefined) updateSet.maxStaff = parsed.data.maxStaff;
    if (parsed.data.maxOrdersPerMonth !== undefined) {
      updateSet.maxOrdersPerMonth = parsed.data.maxOrdersPerMonth;
    }
    if (parsed.data.featuresJson !== undefined) updateSet.featuresJson = parsed.data.featuresJson;
    if (parsed.data.featureKeysJson !== undefined) updateSet.featureKeysJson = parsed.data.featureKeysJson;
    if (parsed.data.limitsJson !== undefined) updateSet.limitsJson = parsed.data.limitsJson;
    if (parsed.data.isActive !== undefined) updateSet.isActive = parsed.data.isActive;

    const [updated] = await db
      .update(subscriptionPlans)
      .set(updateSet)
      .where(eq(subscriptionPlans.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Plan not found.' });

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLAN_UPDATED',
      entityType: 'plan',
      entityId: id,
      details: `Updated plan "${updated.name}" (₹${updated.monthlyPriceInr}/mo)`,
    });

    res.json(updated);
  } catch (error) {
    console.error('Update plan failed:', error);
    res.status(500).json({ error: 'Failed to update plan.' });
  }
});

superAdminRouter.delete('/super-admin/plans/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid plan ID.' });
    }
    const [assigned] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.planId, id))
      .limit(1);
    if (assigned) {
      return res.status(400).json({
        error: 'Cannot delete a plan that still has subscribed shops. Move those shops first.',
      });
    }
    const [deleted] = await db
      .delete(subscriptionPlans)
      .where(eq(subscriptionPlans.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Plan not found.' });

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLAN_DELETED',
      entityType: 'plan',
      entityId: id,
      details: `Deleted plan "${deleted.name}"`,
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete plan failed:', error);
    res.status(500).json({ error: 'Failed to delete plan.' });
  }
});

// ---------- PLATFORM WEBSITE & GLOBAL SETTINGS ----------

superAdminRouter.get('/super-admin/system-health', async (_req: AuthedRequest, res) => {
  try {
    const snapshot = await getSystemHealthSnapshot();
    res.setHeader('Cache-Control', 'no-store');
    res.json(snapshot);
  } catch (error) {
    console.error('System health snapshot failed:', error);
    res.status(500).json({ error: 'Failed to collect system metrics.' });
  }
});

superAdminRouter.get('/super-admin/settings', async (_req: AuthedRequest, res) => {
  const settings = await getPlatformSettings();
  res.json(settings);
});

superAdminRouter.patch('/super-admin/settings', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      brandName: z.string().trim().min(2).max(80).optional(),
      tagline: z.string().trim().max(160).optional(),
      supportEmail: z.string().trim().email().max(140).or(z.literal('')).optional(),
      supportPhone: z.string().trim().max(30).optional(),
      defaultCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED', 'PKR', 'BDT']).optional(),
      defaultTrialDays: z.coerce.number().int().min(1).max(90).optional(),
      registrationsEnabled: z.boolean().optional(),
      maintenanceMode: z.boolean().optional(),
      maintenanceMessage: z.string().trim().max(300).optional(),
      publicBannerEnabled: z.boolean().optional(),
      publicBannerText: z.string().trim().max(240).optional(),
      publicBannerTone: z.enum(['info', 'warning', 'feature']).optional(),
      featureFlagsJson: z.record(z.string(), z.boolean()).optional(),
      seoMetaTitle: z.string().trim().max(160).optional(),
      seoMetaDescription: z.string().trim().max(320).optional(),
      seoKeywords: z.string().trim().max(400).optional(),
      googleAnalyticsId: z.string().trim().max(80).optional(),
      googleSiteVerification: z.string().trim().max(200).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid platform settings.',
      });
    }

    const current = await getPlatformSettings();
    const nextValues = {
      id: 1,
      brandName: parsed.data.brandName ?? current.brandName,
      tagline: parsed.data.tagline ?? current.tagline,
      supportEmail: parsed.data.supportEmail ?? current.supportEmail,
      supportPhone: parsed.data.supportPhone ?? current.supportPhone,
      defaultCurrency: parsed.data.defaultCurrency ?? current.defaultCurrency,
      defaultTrialDays: parsed.data.defaultTrialDays ?? current.defaultTrialDays,
      registrationsEnabled: parsed.data.registrationsEnabled ?? current.registrationsEnabled,
      maintenanceMode: parsed.data.maintenanceMode ?? current.maintenanceMode,
      maintenanceMessage: parsed.data.maintenanceMessage ?? current.maintenanceMessage,
      publicBannerEnabled: parsed.data.publicBannerEnabled ?? current.publicBannerEnabled,
      publicBannerText: parsed.data.publicBannerText ?? current.publicBannerText,
      publicBannerTone: parsed.data.publicBannerTone ?? current.publicBannerTone,
      featureFlagsJson: normalizePlatformFeatureFlags(
        parsed.data.featureFlagsJson
          ? { ...current.featureFlagsJson, ...parsed.data.featureFlagsJson }
          : current.featureFlagsJson
      ),
      seoMetaTitle: parsed.data.seoMetaTitle ?? current.seoMetaTitle,
      seoMetaDescription: parsed.data.seoMetaDescription ?? current.seoMetaDescription,
      seoKeywords: parsed.data.seoKeywords ?? current.seoKeywords,
      googleAnalyticsId:
        parsed.data.googleAnalyticsId !== undefined
          ? normalizeGoogleTagId(parsed.data.googleAnalyticsId) || ''
          : current.googleAnalyticsId,
      googleSiteVerification:
        parsed.data.googleSiteVerification !== undefined
          ? extractGoogleVerificationCode(parsed.data.googleSiteVerification) || ''
          : current.googleSiteVerification,
      updatedByEmail: req.auth!.email,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(platformSettings)
      .values(nextValues)
      .onConflictDoUpdate({
        target: platformSettings.id,
        set: {
          brandName: nextValues.brandName,
          tagline: nextValues.tagline,
          supportEmail: nextValues.supportEmail,
          supportPhone: nextValues.supportPhone,
          defaultCurrency: nextValues.defaultCurrency,
          defaultTrialDays: nextValues.defaultTrialDays,
          registrationsEnabled: nextValues.registrationsEnabled,
          maintenanceMode: nextValues.maintenanceMode,
          maintenanceMessage: nextValues.maintenanceMessage,
          publicBannerEnabled: nextValues.publicBannerEnabled,
          publicBannerText: nextValues.publicBannerText,
          publicBannerTone: nextValues.publicBannerTone,
          featureFlagsJson: nextValues.featureFlagsJson,
          seoMetaTitle: nextValues.seoMetaTitle,
          seoMetaDescription: nextValues.seoMetaDescription,
          seoKeywords: nextValues.seoKeywords,
          googleAnalyticsId: nextValues.googleAnalyticsId,
          googleSiteVerification: nextValues.googleSiteVerification,
          updatedByEmail: nextValues.updatedByEmail,
          updatedAt: nextValues.updatedAt,
        },
      })
      .returning();

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'platform_settings',
      entityId: 1,
      details: `Updated platform config (${Object.keys(parsed.data).join(', ')})`,
    });

    emitGlobalEvent('platform:settings_updated', {
      maintenanceMode: saved.maintenanceMode,
      registrationsEnabled: saved.registrationsEnabled,
      featureFlags: normalizePlatformFeatureFlags(saved.featureFlagsJson),
    });

    res.json(saved);
  } catch (error) {
    console.error('Platform settings update failed:', error);
    res.status(500).json({ error: 'Failed to save platform settings.' });
  }
});

// ---------- SUPPORT TICKETS & CONTACT LEADS ----------

superAdminRouter.patch('/super-admin/tickets/:id/status', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const schema = z.object({
      status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
      note: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid status update payload.' });
    }

    const { status, note } = parsed.data;
    const trimmedNote = (note || '').trim();
    const canAttachNote = status === 'resolved' || status === 'closed';

    if (trimmedNote && !canAttachNote) {
      return res.status(400).json({
        error: 'A message can only be added when resolving or closing a ticket.',
      });
    }

    const [existing] = await db.select().from(supportTickets).where(eq(supportTickets.id, id));
    if (!existing) return res.status(404).json({ error: 'Ticket not found.' });

    const nextMessages =
      trimmedNote && canAttachNote
        ? [
            ...(existing.messagesJson || []),
            {
              sender: req.auth!.fullName,
              role: 'super_admin',
              text: trimmedNote,
              at: new Date().toISOString(),
            },
          ]
        : existing.messagesJson || [];

    const [updated] = await db
      .update(supportTickets)
      .set({
        status,
        messagesJson: nextMessages,
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, id))
      .returning();

    emitTenantEvent(existing.tenantId, 'support:updated', {
      ticketId: updated.id,
      action: 'status_updated',
      status: updated.status,
    });

    void recordAuditLog({
      tenantId: existing.tenantId,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TICKET_STATUS_UPDATED',
      entityType: 'support_ticket',
      entityId: id,
      details: trimmedNote
        ? `Set status to ${updated.status} with note`
        : `Set status to ${updated.status}`,
    }).catch((err) => console.error('Non-blocking audit log error:', err));

    res.json(updated);
  } catch (error) {
    console.error('Ticket status update failed:', error);
    res.status(500).json({ error: 'Failed to update ticket status.' });
  }
});

superAdminRouter.patch('/super-admin/tickets/:id/reply', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      reply: z.string().trim().min(2).max(1000),
      status: z.enum(['resolved', 'closed']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'A message can only be added when resolving or closing a ticket.',
      });
    }

    const [existing] = await db.select().from(supportTickets).where(eq(supportTickets.id, id));
    if (!existing) return res.status(404).json({ error: 'Ticket not found.' });

    const nextMessages = [
      ...(existing.messagesJson || []),
      {
        sender: req.auth!.fullName,
        role: 'super_admin',
        text: parsed.data.reply,
        at: new Date().toISOString(),
      },
    ];

    const [updated] = await db
      .update(supportTickets)
      .set({
        messagesJson: nextMessages,
        status: parsed.data.status,
        updatedAt: new Date(),
      })
      .where(eq(supportTickets.id, id))
      .returning();

    emitTenantEvent(existing.tenantId, 'support:updated', {
      ticketId: updated.id,
      action: 'admin_replied',
      status: updated.status,
    });

    void recordAuditLog({
      tenantId: existing.tenantId,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TICKET_REPLIED',
      entityType: 'support_ticket',
      entityId: id,
      details: `Set status to ${updated.status} with resolution note`,
    }).catch((err) => console.error('Non-blocking audit log error:', err));

    res.json(updated);
  } catch (error) {
    console.error('Ticket reply failed:', error);
    res.status(500).json({ error: 'Failed to update ticket.' });
  }
});

superAdminRouter.delete('/super-admin/tickets/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(supportTickets)
      .where(eq(supportTickets.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Ticket not found.' });

    emitTenantEvent(deleted.tenantId, 'support:updated', {
      ticketId: deleted.id,
      action: 'deleted',
    });

    void recordAuditLog({
      tenantId: deleted.tenantId,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'TICKET_DELETED',
      entityType: 'support_ticket',
      entityId: id,
      details: `Deleted ticket "${deleted.subject}"`,
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Ticket delete failed:', error);
    res.status(500).json({ error: 'Failed to delete ticket.' });
  }
});

superAdminRouter.patch('/super-admin/leads/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['new', 'contacted', 'resolved']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid lead status.' });

    const [updated] = await db
      .update(contactInquiries)
      .set({ status: parsed.data.status })
      .where(eq(contactInquiries.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Lead not found.' });

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'LEAD_STATUS_CHANGED',
      entityType: 'contact_inquiry',
      entityId: updated.referenceId,
      details: `Marked ${updated.email} as ${parsed.data.status}`,
    });

    res.json(updated);
  } catch (error) {
    console.error('Lead update failed:', error);
    res.status(500).json({ error: 'Failed to update lead.' });
  }
});

superAdminRouter.delete('/super-admin/leads/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(contactInquiries)
      .where(eq(contactInquiries.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Lead not found.' });
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Lead delete failed:', error);
    res.status(500).json({ error: 'Failed to delete lead.' });
  }
});

// ---------- ANNOUNCEMENTS ----------

superAdminRouter.post('/super-admin/announcements', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(2).max(160),
      body: z.string().trim().min(4).max(600),
      severity: z.enum(['info', 'maintenance', 'feature']).default('info'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid announcement.' });

    const [created] = await db
      .insert(platformAnnouncements)
      .values({ ...parsed.data, isActive: true })
      .returning();

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'ANNOUNCEMENT_PUBLISHED',
      entityType: 'announcement',
      entityId: created.id,
      details: `Published "${created.title}"`,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Publish announcement failed:', error);
    res.status(500).json({ error: 'Failed to publish announcement.' });
  }
});

superAdminRouter.patch('/super-admin/announcements/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      title: z.string().trim().min(2).max(160).optional(),
      body: z.string().trim().min(4).max(600).optional(),
      severity: z.enum(['info', 'maintenance', 'feature']).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid announcement update.' });

    const [updated] = await db
      .update(platformAnnouncements)
      .set(parsed.data)
      .where(eq(platformAnnouncements.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Announcement not found.' });

    res.json(updated);
  } catch (error) {
    console.error('Update announcement failed:', error);
    res.status(500).json({ error: 'Failed to update announcement.' });
  }
});

superAdminRouter.delete('/super-admin/announcements/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(platformAnnouncements)
      .where(eq(platformAnnouncements.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Announcement not found.' });

    await recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'ANNOUNCEMENT_DELETED',
      entityType: 'announcement',
      entityId: id,
      details: `Deleted "${deleted.title}"`,
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete announcement failed:', error);
    res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

// ---------- BROADCAST TEMPLATES, CAMPAIGNS & STEP-BY-STEP TRACKING ----------

const broadcastTypeEnum = z.enum([
  'info',
  'feature',
  'maintenance',
  'offer',
  'payment',
  'alert',
  'update',
  'welcome',
]);

const broadcastChannelEnum = z.enum(['in_app', 'whatsapp', 'email']);

const broadcastAudienceEnum = z.enum([
  'all',
  'active',
  'with_plan',
  'no_plan',
  'plan_expiring_3d',
  'plan_expiring_7d',
  'plan_expired_today',
  'plan_expired_3d',
  'plan_expired_7d_plus',
  'new_plan_subscribed',
  'new_shops_7d',
  'suspended',
  'selected',
]);

async function syncInAppDeliveryReadStates(campaignId?: number) {
  const cond = campaignId
    ? and(
        eq(broadcastDeliveries.campaignId, campaignId),
        eq(broadcastDeliveries.channel, 'in_app'),
        eq(broadcastDeliveries.status, 'sent')
      )
    : and(
        eq(broadcastDeliveries.channel, 'in_app'),
        eq(broadcastDeliveries.status, 'sent')
      );

  const pendingInApp = await db
    .select({
      id: broadcastDeliveries.id,
      notificationId: broadcastDeliveries.notificationId,
    })
    .from(broadcastDeliveries)
    .where(cond);

  const notifIds = pendingInApp
    .map((d) => d.notificationId)
    .filter((id): id is number => typeof id === 'number' && id > 0);

  if (notifIds.length === 0) return;

  const readNotifs = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(inArray(notifications.id, notifIds), eq(notifications.isRead, true)));

  if (readNotifs.length === 0) return;
  const readSet = new Set(readNotifs.map((n) => n.id));
  const deliveryIdsToMark = pendingInApp
    .filter((d) => d.notificationId && readSet.has(d.notificationId))
    .map((d) => d.id);

  if (deliveryIdsToMark.length > 0) {
    const now = new Date();
    await db
      .update(broadcastDeliveries)
      .set({ status: 'read', readAt: now, updatedAt: now })
      .where(inArray(broadcastDeliveries.id, deliveryIdsToMark));
  }
}

superAdminRouter.get('/super-admin/broadcasts', async (_req: AuthedRequest, res) => {
  try {
    await syncInAppDeliveryReadStates();

    const [templates, campaigns, allDeliveries] = await Promise.all([
      db.select().from(broadcastTemplates).orderBy(desc(broadcastTemplates.updatedAt)),
      db.select().from(broadcastCampaigns).orderBy(desc(broadcastCampaigns.createdAt)),
      db
        .select({
          campaignId: broadcastDeliveries.campaignId,
          channel: broadcastDeliveries.channel,
          status: broadcastDeliveries.status,
        })
        .from(broadcastDeliveries),
    ]);

    const statsMap = new Map<
      number,
      {
        totalDeliveries: number;
        queued: number;
        sent: number;
        read: number;
        skipped: number;
        failed: number;
        byChannel: Record<
          string,
          { total: number; queued: number; sent: number; read: number; skipped: number; failed: number }
        >;
      }
    >();

    for (const d of allDeliveries) {
      let agg = statsMap.get(d.campaignId);
      if (!agg) {
        agg = {
          totalDeliveries: 0,
          queued: 0,
          sent: 0,
          read: 0,
          skipped: 0,
          failed: 0,
          byChannel: {},
        };
        statsMap.set(d.campaignId, agg);
      }
      agg.totalDeliveries += 1;
      if (d.status === 'queued') agg.queued += 1;
      else if (d.status === 'sent') agg.sent += 1;
      else if (d.status === 'read') agg.read += 1;
      else if (d.status === 'skipped') agg.skipped += 1;
      else if (d.status === 'failed') agg.failed += 1;

      if (!agg.byChannel[d.channel]) {
        agg.byChannel[d.channel] = {
          total: 0,
          queued: 0,
          sent: 0,
          read: 0,
          skipped: 0,
          failed: 0,
        };
      }
      const ch = agg.byChannel[d.channel];
      ch.total += 1;
      if (d.status === 'queued') ch.queued += 1;
      else if (d.status === 'sent') ch.sent += 1;
      else if (d.status === 'read') ch.read += 1;
      else if (d.status === 'skipped') ch.skipped += 1;
      else if (d.status === 'failed') ch.failed += 1;
    }

    res.json({
      templates,
      campaigns: campaigns.map((c) => ({
        ...c,
        stats: statsMap.get(c.id) || {
          totalDeliveries: 0,
          queued: 0,
          sent: 0,
          read: 0,
          skipped: 0,
          failed: 0,
          byChannel: {},
        },
      })),
    });
  } catch (error) {
    console.error('Load broadcasts failed:', error);
    res.status(500).json({ error: 'Failed to load broadcasts.' });
  }
});

superAdminRouter.post('/super-admin/broadcast-templates', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      type: broadcastTypeEnum.default('info'),
      titleTemplate: z.string().trim().min(2).max(200),
      bodyTemplate: z.string().trim().min(4).max(2000),
      defaultChannels: z.array(broadcastChannelEnum).min(1).max(3).default(['in_app']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid template fields.',
      });
    }

    const [created] = await db
      .insert(broadcastTemplates)
      .values({
        name: parsed.data.name,
        type: parsed.data.type,
        titleTemplate: parsed.data.titleTemplate,
        bodyTemplate: parsed.data.bodyTemplate,
        defaultChannelsJson: Array.from(new Set(parsed.data.defaultChannels)),
        createdByEmail: req.auth!.email,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create broadcast template failed:', error);
    res.status(500).json({ error: 'Failed to create template.' });
  }
});

superAdminRouter.patch('/super-admin/broadcast-templates/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      type: broadcastTypeEnum.optional(),
      titleTemplate: z.string().trim().min(2).max(200).optional(),
      bodyTemplate: z.string().trim().min(4).max(2000).optional(),
      defaultChannels: z.array(broadcastChannelEnum).min(1).max(3).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid template update.' });
    }

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updateSet.name = parsed.data.name;
    if (parsed.data.type !== undefined) updateSet.type = parsed.data.type;
    if (parsed.data.titleTemplate !== undefined) updateSet.titleTemplate = parsed.data.titleTemplate;
    if (parsed.data.bodyTemplate !== undefined) updateSet.bodyTemplate = parsed.data.bodyTemplate;
    if (parsed.data.defaultChannels !== undefined) {
      updateSet.defaultChannelsJson = Array.from(new Set(parsed.data.defaultChannels));
    }

    const [updated] = await db
      .update(broadcastTemplates)
      .set(updateSet)
      .where(eq(broadcastTemplates.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Template not found.' });

    res.json(updated);
  } catch (error) {
    console.error('Update broadcast template failed:', error);
    res.status(500).json({ error: 'Failed to update template.' });
  }
});

superAdminRouter.delete('/super-admin/broadcast-templates/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(broadcastTemplates)
      .where(eq(broadcastTemplates.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Template not found.' });
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete broadcast template failed:', error);
    res.status(500).json({ error: 'Failed to delete template.' });
  }
});

superAdminRouter.post('/super-admin/broadcasts', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(2).max(200),
      body: z.string().trim().min(4).max(2000),
      type: broadcastTypeEnum.default('info'),
      channels: z.array(broadcastChannelEnum).min(1).max(3).default(['in_app']),
      audienceType: broadcastAudienceEnum.default('all'),
      targetTenantIds: z.array(z.number().int().positive()).optional(),
      templateId: z.number().int().positive().nullable().optional(),
      status: z.enum(['scheduled', 'draft', 'published']).default('published'),
      scheduledAt: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid broadcast payload.',
      });
    }

    const channels = Array.from(new Set(parsed.data.channels));
    const audienceType = parsed.data.audienceType;
    const targetIds = parsed.data.targetTenantIds || [];
    const targetStatus = parsed.data.status;
    const isScheduled = targetStatus === 'scheduled';
    const isPublishNow = targetStatus === 'published';

    let scheduledDate: Date | null = null;
    if (isScheduled) {
      if (!parsed.data.scheduledAt) {
        return res.status(400).json({ error: 'Choose a future date and time to schedule.' });
      }
      const parsedDate = new Date(parsed.data.scheduledAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid schedule date and time.' });
      }
      if (parsedDate.getTime() <= Date.now() + 10_000) {
        return res.status(400).json({ error: 'Schedule time must be in the future.' });
      }
      scheduledDate = parsedDate;
    }

    if ((isPublishNow || isScheduled) && audienceType === 'selected' && targetIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one shop for targeted broadcast.' });
    }

    const { recipients, planMap, orderStats, ownerByTenant } = await resolveBroadcastRecipients(
      audienceType,
      targetIds
    );

    if ((isPublishNow || isScheduled) && recipients.length === 0) {
      return res.status(400).json({ error: 'No shops match the selected audience.' });
    }

    let announcementId: number | null = null;
    if (isPublishNow && channels.includes('in_app')) {
      const mappedSeverity =
        parsed.data.type === 'maintenance' || parsed.data.type === 'alert'
          ? 'maintenance'
          : parsed.data.type === 'feature' || parsed.data.type === 'offer'
          ? 'feature'
          : 'info';
      const [ann] = await db
        .insert(platformAnnouncements)
        .values({
          title: parsed.data.title,
          body: parsed.data.body.slice(0, 600),
          severity: mappedSeverity,
          isActive: true,
        })
        .returning({ id: platformAnnouncements.id });
      announcementId = ann?.id ?? null;
    }

    const [campaign] = await db
      .insert(broadcastCampaigns)
      .values({
        announcementId,
        templateId: parsed.data.templateId ?? null,
        title: parsed.data.title,
        body: parsed.data.body,
        type: parsed.data.type,
        channelsJson: channels,
        audienceType,
        targetTenantIdsJson: audienceType === 'selected' ? targetIds : [],
        totalRecipients: recipients.length,
        status: targetStatus,
        scheduledAt: scheduledDate,
        createdByEmail: req.auth!.email,
      })
      .returning();

    let deliveryCount = 0;
    if (isPublishNow) {
      deliveryCount = await dispatchBroadcastDeliveries({
        campaign,
        channels,
        recipients,
        planMap,
        orderStats,
        ownerByTenant,
      });

      void recordAuditLog({
        tenantId: null,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'BROADCAST_PUBLISHED',
        entityType: 'broadcast',
        entityId: campaign.id,
        details: `Published "${campaign.title}" via ${channels.join(', ')} to ${recipients.length} shops`,
      }).catch((err) => console.error('Non-blocking audit log error:', err));
    } else if (isScheduled) {
      void armNextScheduledBroadcastWakeup();
      void recordAuditLog({
        tenantId: null,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'BROADCAST_SCHEDULED',
        entityType: 'broadcast',
        entityId: campaign.id,
        details: `Scheduled "${campaign.title}" for ${scheduledDate!.toISOString()} (${recipients.length} shops)`,
      }).catch((err) => console.error('Non-blocking audit log error:', err));
    }

    res.status(201).json({
      campaign,
      deliveryCount,
    });
  } catch (error) {
    console.error('Publish broadcast failed:', error);
    res.status(500).json({ error: 'Failed to save broadcast.' });
  }
});

superAdminRouter.patch('/super-admin/broadcasts/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid broadcast ID.' });
    }
    const [existing] = await db
      .select()
      .from(broadcastCampaigns)
      .where(eq(broadcastCampaigns.id, id));
    if (!existing) return res.status(404).json({ error: 'Broadcast not found.' });
    if (existing.status === 'published') {
      return res.status(400).json({ error: 'Only scheduled broadcasts can be edited.' });
    }

    const schema = z.object({
      title: z.string().trim().min(2).max(200),
      body: z.string().trim().min(4).max(2000),
      type: broadcastTypeEnum.default('info'),
      channels: z.array(broadcastChannelEnum).min(1).max(3).default(['in_app']),
      audienceType: broadcastAudienceEnum.default('all'),
      targetTenantIds: z.array(z.number().int().positive()).optional(),
      templateId: z.number().int().positive().nullable().optional(),
      status: z.enum(['scheduled', 'draft', 'published']).default('scheduled'),
      scheduledAt: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid broadcast payload.',
      });
    }

    const channels = Array.from(new Set(parsed.data.channels));
    const audienceType = parsed.data.audienceType;
    const targetIds = parsed.data.targetTenantIds || [];
    const publishNow = parsed.data.status === 'published';
    const isScheduled = parsed.data.status === 'scheduled';

    let scheduledDate: Date | null = null;
    if (isScheduled) {
      if (!parsed.data.scheduledAt) {
        return res.status(400).json({ error: 'Choose a future date and time to schedule.' });
      }
      const parsedDate = new Date(parsed.data.scheduledAt);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid schedule date and time.' });
      }
      if (parsedDate.getTime() <= Date.now() + 10_000) {
        return res.status(400).json({ error: 'Schedule time must be in the future.' });
      }
      scheduledDate = parsedDate;
    }

    if ((publishNow || isScheduled) && audienceType === 'selected' && targetIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one shop for targeted broadcast.' });
    }

    const { recipients } = await resolveBroadcastRecipients(audienceType, targetIds);
    if ((publishNow || isScheduled) && recipients.length === 0) {
      return res.status(400).json({ error: 'No shops match the selected audience.' });
    }

    const [updated] = await db
      .update(broadcastCampaigns)
      .set({
        templateId: parsed.data.templateId ?? null,
        title: parsed.data.title,
        body: parsed.data.body,
        type: parsed.data.type,
        channelsJson: channels,
        audienceType,
        targetTenantIdsJson: audienceType === 'selected' ? targetIds : [],
        totalRecipients: recipients.length,
        status: publishNow ? 'scheduled' : parsed.data.status,
        scheduledAt: publishNow ? null : scheduledDate,
      })
      .where(eq(broadcastCampaigns.id, id))
      .returning();

    if (publishNow) {
      const result = await publishScheduledOrDraftCampaign(id, req.auth!.email);
      void armNextScheduledBroadcastWakeup();
      if (!result.campaign) {
        return res.status(400).json({ error: 'This broadcast was already published.' });
      }
      return res.json({ campaign: result.campaign, deliveryCount: result.deliveryCount });
    }

    void armNextScheduledBroadcastWakeup();
    res.json({ campaign: updated, deliveryCount: 0 });
  } catch (error) {
    console.error('Update scheduled broadcast failed:', error);
    res.status(500).json({ error: 'Failed to update broadcast.' });
  }
});

superAdminRouter.post('/super-admin/broadcasts/:id/publish', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid broadcast ID.' });
    }

    const result = await publishScheduledOrDraftCampaign(id, req.auth!.email);
    void armNextScheduledBroadcastWakeup();

    if (result.skipped === 'not_found') {
      return res.status(404).json({ error: 'Broadcast not found.' });
    }
    if (result.skipped === 'already_published') {
      return res.status(400).json({ error: 'This broadcast is already published.' });
    }
    if (result.skipped === 'no_recipients') {
      return res.status(400).json({ error: 'No shops match the selected audience.' });
    }

    res.json({ campaign: result.campaign, deliveryCount: result.deliveryCount });
  } catch (error) {
    console.error('Publish scheduled broadcast failed:', error);
    res.status(500).json({ error: 'Failed to publish scheduled broadcast.' });
  }
});

superAdminRouter.get('/super-admin/broadcasts/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid broadcast ID.' });
    }

    await syncInAppDeliveryReadStates(id);

    const [campaign] = await db
      .select()
      .from(broadcastCampaigns)
      .where(eq(broadcastCampaigns.id, id));
    if (!campaign) return res.status(404).json({ error: 'Broadcast not found.' });

    const deliveries = await db
      .select()
      .from(broadcastDeliveries)
      .where(eq(broadcastDeliveries.campaignId, id))
      .orderBy(broadcastDeliveries.channel, broadcastDeliveries.tenantName);

    res.json({ campaign, deliveries });
  } catch (error) {
    console.error('Load broadcast detail failed:', error);
    res.status(500).json({ error: 'Failed to load broadcast tracking details.' });
  }
});

superAdminRouter.patch(
  '/super-admin/broadcasts/deliveries/:deliveryId',
  async (req: AuthedRequest, res) => {
    try {
      const deliveryId = Number(req.params.deliveryId);
      const schema = z.object({
        status: z.enum(['queued', 'sent', 'read', 'skipped', 'failed']),
        statusNote: z.string().trim().max(240).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid delivery status update.' });
      }

      const now = new Date();
      const updateSet: Record<string, unknown> = {
        status: parsed.data.status,
        updatedAt: now,
      };
      if (parsed.data.statusNote !== undefined) {
        updateSet.statusNote = parsed.data.statusNote;
      } else if (parsed.data.status === 'sent') {
        updateSet.statusNote = 'Marked sent by admin';
      } else if (parsed.data.status === 'read') {
        updateSet.statusNote = 'Marked confirmed / read by admin';
      }
      if (parsed.data.status === 'sent') {
        updateSet.sentAt = now;
      } else if (parsed.data.status === 'read') {
        updateSet.readAt = now;
      }

      const [updated] = await db
        .update(broadcastDeliveries)
        .set(updateSet)
        .where(eq(broadcastDeliveries.id, deliveryId))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Delivery record not found.' });

      res.json(updated);
    } catch (error) {
      console.error('Update delivery status failed:', error);
      res.status(500).json({ error: 'Failed to update delivery status.' });
    }
  }
);

superAdminRouter.delete('/super-admin/broadcasts/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(broadcastCampaigns)
      .where(eq(broadcastCampaigns.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Broadcast not found.' });

    if (deleted.status === 'scheduled') {
      void armNextScheduledBroadcastWakeup();
    }

    if (deleted.announcementId) {
      await db
        .delete(platformAnnouncements)
        .where(eq(platformAnnouncements.id, deleted.announcementId));
    }

    void recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'BROADCAST_DELETED',
      entityType: 'broadcast',
      entityId: id,
      details: `Deleted broadcast "${deleted.title}"`,
    }).catch((err) => console.error('Non-blocking audit log error:', err));

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete broadcast failed:', error);
    res.status(500).json({ error: 'Failed to delete broadcast.' });
  }
});

// ---------- AUTO BROADCAST RULES ----------

superAdminRouter.get('/super-admin/auto-broadcasts', async (_req: AuthedRequest, res) => {
  try {
    const rules = await listAutoBroadcastRules();
    res.json({ rules });
  } catch (error) {
    console.error('Load auto broadcast rules failed:', error);
    res.status(500).json({ error: 'Failed to load auto broadcast rules.' });
  }
});

superAdminRouter.patch('/super-admin/auto-broadcasts/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid rule ID.' });
    }
    const schema = z.object({
      isEnabled: z.boolean().optional(),
      type: broadcastTypeEnum.optional(),
      titleTemplate: z.string().trim().min(2).max(200).optional(),
      bodyTemplate: z.string().trim().min(4).max(2000).optional(),
      channels: z.array(broadcastChannelEnum).min(1).max(3).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid auto broadcast rule update.',
      });
    }

    const updated = await updateAutoBroadcastRule(id, parsed.data, req.auth!.email);
    if (!updated) return res.status(404).json({ error: 'Auto broadcast rule not found.' });

    void recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'AUTO_BROADCAST_RULE_UPDATED',
      entityType: 'auto_broadcast_rule',
      entityId: id,
      details: `Updated auto broadcast "${updated.name}" (${updated.isEnabled ? 'enabled' : 'disabled'})`,
    }).catch((err) => console.error('Non-blocking audit log error:', err));

    res.json({ rule: updated });
  } catch (error) {
    console.error('Update auto broadcast rule failed:', error);
    res.status(500).json({ error: 'Failed to update auto broadcast rule.' });
  }
});

superAdminRouter.post('/super-admin/auto-broadcasts/run', async (req: AuthedRequest, res) => {
  try {
    const result = await runScheduledAutoBroadcastCheck();
    void recordAuditLog({
      tenantId: null,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'AUTO_BROADCAST_CHECK_RUN',
      entityType: 'auto_broadcast_rule',
      entityId: 'scheduler',
      details: `Checked ${result.checkedRules} rules · sent ${result.triggeredCount} · skipped ${result.skippedDuplicates} duplicates`,
    }).catch((err) => console.error('Non-blocking audit log error:', err));
    res.json(result);
  } catch (error) {
    console.error('Manual auto broadcast check failed:', error);
    res.status(500).json({ error: 'Failed to run auto broadcast check.' });
  }
});

// ---------- AUDIT LOGS (INDEXED DAY/HOUR & ANTI-THEFT FORENSICS) ----------

const WATCHLIST_ACTION_LIST = Array.from(WATCHLIST_ACTIONS);

function parseYmdDate(raw: unknown): { year: number; month: number; day: number } | null {
  const s = String(raw || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function parseAuditQueryFilters(query: Record<string, unknown>) {
  const rawTz = Number(query.tzOffsetMin);
  const tzOffsetMin = Number.isFinite(rawTz) ? Math.max(-840, Math.min(840, Math.round(rawTz))) : 0;

  const search = String(query.search || '').trim().slice(0, 120);
  const action = String(query.action || 'ALL').trim();
  const category = String(query.category || 'ALL').trim().toLowerCase();
  const severity = String(query.severity || 'ALL').trim().toLowerCase();
  const role = String(query.role || 'ALL').trim().toLowerCase();
  const tenantIdRaw = String(query.tenantId || 'ALL').trim().toUpperCase();
  const watchlist = query.watchlist === '1' || query.watchlist === 'true';

  const fromDate = parseYmdDate(query.fromDate);
  const toDate = parseYmdDate(query.toDate);

  const fromHourRaw = query.fromHour !== undefined && query.fromHour !== '' ? Number(query.fromHour) : null;
  const toHourRaw = query.toHour !== undefined && query.toHour !== '' ? Number(query.toHour) : null;
  const fromHour =
    fromHourRaw !== null && Number.isFinite(fromHourRaw)
      ? Math.max(0, Math.min(23, Math.floor(fromHourRaw)))
      : null;
  const toHour =
    toHourRaw !== null && Number.isFinite(toHourRaw)
      ? Math.max(0, Math.min(23, Math.floor(toHourRaw)))
      : null;

  const conditions: SQL[] = [];

  if (fromDate) {
    const startUtc = new Date(
      Date.UTC(fromDate.year, fromDate.month - 1, fromDate.day, 0, 0, 0, 0) + tzOffsetMin * 60_000
    );
    conditions.push(gte(auditLogs.createdAt, startUtc));
  }
  if (toDate) {
    const endUtc = new Date(
      Date.UTC(toDate.year, toDate.month - 1, toDate.day, 23, 59, 59, 999) + tzOffsetMin * 60_000
    );
    conditions.push(lte(auditLogs.createdAt, endUtc));
  }

  // Local hour expression using parameterized interval with explicit int cast
  const localHourExpr = sql<number>`EXTRACT(HOUR FROM (${auditLogs.createdAt} - make_interval(mins => ${tzOffsetMin}::int)))::int`;
  if (fromHour !== null && toHour !== null) {
    if (fromHour <= toHour) {
      conditions.push(sql`${localHourExpr} >= ${fromHour} AND ${localHourExpr} <= ${toHour}`);
    } else {
      // Overnight shift range (e.g. 22:00 to 04:00)
      conditions.push(sql`(${localHourExpr} >= ${fromHour} OR ${localHourExpr} <= ${toHour})`);
    }
  } else if (fromHour !== null) {
    conditions.push(sql`${localHourExpr} >= ${fromHour}`);
  } else if (toHour !== null) {
    conditions.push(sql`${localHourExpr} <= ${toHour}`);
  }

  if (tenantIdRaw === 'PLATFORM') {
    conditions.push(isNull(auditLogs.tenantId));
  } else if (tenantIdRaw && tenantIdRaw !== 'ALL') {
    const tid = Number(tenantIdRaw);
    if (Number.isInteger(tid) && tid > 0) {
      conditions.push(eq(auditLogs.tenantId, tid));
    }
  }

  if (category && category !== 'all') {
    conditions.push(eq(auditLogs.category, category));
  }
  if (severity && severity !== 'all') {
    conditions.push(eq(auditLogs.severity, severity));
  }
  if (role && role !== 'all') {
    conditions.push(eq(auditLogs.actorRole, role));
  }
  if (action && action.toUpperCase() !== 'ALL') {
    conditions.push(eq(auditLogs.action, action));
  }
  if (watchlist) {
    conditions.push(
      or(
        inArray(auditLogs.severity, ['high', 'critical']),
        inArray(auditLogs.action, WATCHLIST_ACTION_LIST)
      )!
    );
  }
  if (search) {
    const pattern = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
    conditions.push(
      or(
        ilike(auditLogs.action, pattern),
        ilike(auditLogs.actorEmail, pattern),
        ilike(auditLogs.actorName, pattern),
        ilike(auditLogs.details, pattern),
        ilike(auditLogs.entityId, pattern),
        ilike(auditLogs.entityType, pattern),
        ilike(auditLogs.ipAddress, pattern),
        ilike(tenants.name, pattern)
      )!
    );
  }

  return {
    tzOffsetMin,
    rawFilters: {
      fromDate: query.fromDate ? String(query.fromDate) : '',
      toDate: query.toDate ? String(query.toDate) : '',
      fromHour: fromHour !== null ? fromHour : null,
      toHour: toHour !== null ? toHour : null,
      tenantId: tenantIdRaw || 'ALL',
      category: category || 'all',
      role: role || 'all',
      action: action || 'ALL',
      watchlist,
      search,
    },
    localHourExpr,
    whereClause: conditions.length > 0 ? and(...conditions) : undefined,
    hasHourFilter: fromHour !== null || toHour !== null,
    // For hourly chart buckets we omit hour filtering so users can click any hour bar seamlessly
    conditionsWithoutHour: (() => {
      const copy = [...conditions];
      if (fromHour !== null || toHour !== null) {
        const noHour: SQL[] = [];
        if (fromDate) {
          noHour.push(
            gte(
              auditLogs.createdAt,
              new Date(
                Date.UTC(fromDate.year, fromDate.month - 1, fromDate.day, 0, 0, 0, 0) +
                  tzOffsetMin * 60_000
              )
            )
          );
        }
        if (toDate) {
          noHour.push(
            lte(
              auditLogs.createdAt,
              new Date(
                Date.UTC(toDate.year, toDate.month - 1, toDate.day, 23, 59, 59, 999) +
                  tzOffsetMin * 60_000
              )
            )
          );
        }
        if (tenantIdRaw === 'PLATFORM') {
          noHour.push(isNull(auditLogs.tenantId));
        } else if (tenantIdRaw && tenantIdRaw !== 'ALL') {
          const tid = Number(tenantIdRaw);
          if (Number.isInteger(tid) && tid > 0) noHour.push(eq(auditLogs.tenantId, tid));
        }
        if (category && category !== 'all') noHour.push(eq(auditLogs.category, category));
        if (severity && severity !== 'all') noHour.push(eq(auditLogs.severity, severity));
        if (role && role !== 'all') noHour.push(eq(auditLogs.actorRole, role));
        if (action && action.toUpperCase() !== 'ALL') noHour.push(eq(auditLogs.action, action));
        if (watchlist) {
          noHour.push(
            or(
              inArray(auditLogs.severity, ['high', 'critical']),
              inArray(auditLogs.action, WATCHLIST_ACTION_LIST)
            )!
          );
        }
        if (search) {
          const pattern = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
          noHour.push(
            or(
              ilike(auditLogs.action, pattern),
              ilike(auditLogs.actorEmail, pattern),
              ilike(auditLogs.actorName, pattern),
              ilike(auditLogs.details, pattern),
              ilike(auditLogs.entityId, pattern),
              ilike(auditLogs.entityType, pattern),
              ilike(auditLogs.ipAddress, pattern),
              ilike(tenants.name, pattern)
            )!
          );
        }
        return noHour.length > 0 ? and(...noHour) : undefined;
      }
      return copy.length > 0 ? and(...copy) : undefined;
    })(),
  };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLocalDateTime12h(createdAt: Date | string, tzOffsetMin: number): {
  datePart: string;
  timePart: string;
  displayDate: string;
} {
  const shifted = new Date(new Date(createdAt).getTime() - tzOffsetMin * 60_000);
  const iso = shifted.toISOString();
  const datePart = iso.slice(0, 10);
  const h24 = shifted.getUTCHours();
  const m = String(shifted.getUTCMinutes()).padStart(2, '0');
  const s = String(shifted.getUTCSeconds()).padStart(2, '0');
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const timePart = `${String(h12).padStart(2, '0')}:${m}:${s} ${period}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const displayDate = `${String(shifted.getUTCDate()).padStart(2, '0')} ${months[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}`;
  return { datePart, timePart, displayDate };
}

const IP_INFO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const IP_INFO_CACHE_MAX = 500;
interface CachedIpInfo {
  expiresAt: number;
  data: {
    ip: string;
    isPrivate: boolean;
    city: string;
    region: string;
    country: string;
    postal: string;
    isp: string;
    timezone: string;
    label: string;
  };
}
const ipInfoCache = new Map<string, CachedIpInfo>();

function isPrivateOrReservedIp(ip: string): boolean {
  const version = isIP(ip);
  if (!version) return true;
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  return false;
}

superAdminRouter.get('/super-admin/audit-logs/ip-info', async (req: AuthedRequest, res) => {
  try {
    const rawIp = String(req.query.ip || '').trim().replace(/^::ffff:/, '');
    if (!rawIp || !isIP(rawIp)) {
      return res.json({
        ip: rawIp,
        isPrivate: true,
        city: '',
        region: '',
        country: '',
        postal: '',
        isp: '',
        timezone: '',
        label: 'No public IP recorded',
      });
    }

    if (isPrivateOrReservedIp(rawIp)) {
      return res.json({
        ip: rawIp,
        isPrivate: true,
        city: '',
        region: '',
        country: '',
        postal: '',
        isp: '',
        timezone: '',
        label: 'Local / Internal Network',
      });
    }

    const cached = ipInfoCache.get(rawIp);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json(cached.data);
    }

    let payload = {
      ip: rawIp,
      isPrivate: false,
      city: '',
      region: '',
      country: '',
      postal: '',
      isp: '',
      timezone: '',
      label: 'Location unavailable',
    };

    try {
      const resp = await fetch(`https://ipwho.is/${encodeURIComponent(rawIp)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        if (json.success !== false) {
          const city = String(json.city || '').trim();
          const region = String(json.region || '').trim();
          const country = String(json.country || '').trim();
          const postal = String(json.postal || '').trim();
          const conn = (json.connection || {}) as Record<string, unknown>;
          const tz = (json.timezone || {}) as Record<string, unknown>;
          const isp = String(conn.isp || conn.org || '').trim();
          const timezone = String(tz.id || '').trim();
          const parts = [city, region, country].filter(Boolean);
          payload = {
            ip: rawIp,
            isPrivate: false,
            city,
            region,
            country,
            postal,
            isp,
            timezone,
            label: parts.join(', ') || 'Location unavailable',
          };
        }
      }
    } catch {
      // Keep graceful fallback payload when lookup times out
    }

    if (ipInfoCache.size >= IP_INFO_CACHE_MAX) {
      const firstKey = ipInfoCache.keys().next().value;
      if (firstKey) ipInfoCache.delete(firstKey);
    }
    ipInfoCache.set(rawIp, { expiresAt: Date.now() + IP_INFO_CACHE_TTL_MS, data: payload });
    res.json(payload);
  } catch (error) {
    console.error('IP info lookup failed:', error);
    res.status(500).json({ error: 'Failed to look up IP location.' });
  }
});

superAdminRouter.get('/super-admin/audit-logs', async (req: AuthedRequest, res) => {
  try {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.max(10, Math.min(100, Math.floor(rawLimit))) : 20;
    const rawOffset = Number(req.query.offset);
    const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
    const skipMeta = req.query.skipMeta === '1' || req.query.skipMeta === 'true';

    // Keyset cursor for O(1) fast infinite scrolling without SQL OFFSET scans
    const cursorCreatedAtRaw = String(req.query.cursorCreatedAt || '').trim();
    const cursorIdRaw = Number(req.query.cursorId);
    const cursorDate = cursorCreatedAtRaw ? new Date(cursorCreatedAtRaw) : null;
    const hasCursor =
      Boolean(cursorDate && !Number.isNaN(cursorDate.getTime())) &&
      Number.isInteger(cursorIdRaw) &&
      cursorIdRaw > 0;

    const { localHourExpr, whereClause, conditionsWithoutHour } = parseAuditQueryFilters(
      req.query as Record<string, unknown>
    );

    const listWhereClause = hasCursor
      ? and(
          whereClause,
          or(
            lt(auditLogs.createdAt, cursorDate!),
            and(eq(auditLogs.createdAt, cursorDate!), lt(auditLogs.id, cursorIdRaw))
          )
        )
      : whereClause;

    const rowsQuery = db
      .select({
        id: auditLogs.id,
        tenantId: auditLogs.tenantId,
        tenantName: tenants.name,
        actorUserId: auditLogs.actorUserId,
        actorName: auditLogs.actorName,
        actorEmail: auditLogs.actorEmail,
        actorRole: auditLogs.actorRole,
        category: auditLogs.category,
        severity: auditLogs.severity,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        amountInr: auditLogs.amountInr,
        ipAddress: auditLogs.ipAddress,
        deviceLabel: auditLogs.deviceLabel,
        metaJson: auditLogs.metaJson,
        details: auditLogs.details,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
      .where(listWhereClause)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit + 1);

    if (!hasCursor && offset > 0) {
      rowsQuery.offset(offset);
    }

    if (skipMeta) {
      const rows = await rowsQuery;
      const hasMore = rows.length > limit;
      const logs = hasMore ? rows.slice(0, limit) : rows;
      const last = logs[logs.length - 1];
      return res.json({
        logs,
        hasMore,
        nextCursor:
          hasMore && last
            ? { createdAt: new Date(last.createdAt).toISOString(), id: last.id }
            : null,
        nextOffset: hasMore ? offset + logs.length : null,
      });
    }

    const [rows, summaryRows, hourlyRows, actionRows] = await Promise.all([
      rowsQuery,

      db
        .select({
          totalEvents: sql<number>`count(*)::int`,
          criticalCount: sql<number>`count(*) filter (where ${auditLogs.severity} = 'critical')::int`,
          highRiskCount: sql<number>`count(*) filter (where ${auditLogs.severity} in ('high', 'critical'))::int`,
          financialImpactInr: sql<number>`coalesce(sum(abs(${auditLogs.amountInr})) filter (where ${auditLogs.severity} in ('high', 'critical')), 0)::double precision`,
          activeShopsCount: sql<number>`count(distinct ${auditLogs.tenantId})::int`,
        })
        .from(auditLogs)
        .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
        .where(whereClause),

      db
        .select({
          hour: localHourExpr,
          count: sql<number>`count(*)::int`,
          riskCount: sql<number>`count(*) filter (where ${auditLogs.severity} in ('high', 'critical'))::int`,
          amountInr: sql<number>`coalesce(sum(abs(${auditLogs.amountInr})) filter (where ${auditLogs.severity} in ('high', 'critical')), 0)::double precision`,
        })
        .from(auditLogs)
        .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
        .where(conditionsWithoutHour)
        .groupBy(sql`1`),

      db
        .selectDistinct({ action: auditLogs.action })
        .from(auditLogs)
        .orderBy(auditLogs.action)
        .limit(120),
    ]);

    const hasMore = rows.length > limit;
    const logs = hasMore ? rows.slice(0, limit) : rows;
    const last = logs[logs.length - 1];

    const bucketMap = new Map<number, { count: number; riskCount: number; amountInr: number }>();
    for (const hr of hourlyRows) {
      bucketMap.set(Number(hr.hour), {
        count: Number(hr.count || 0),
        riskCount: Number(hr.riskCount || 0),
        amountInr: Math.round(Number(hr.amountInr || 0) * 100) / 100,
      });
    }
    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => {
      const b = bucketMap.get(hour);
      return {
        hour,
        count: b?.count || 0,
        riskCount: b?.riskCount || 0,
        amountInr: b?.amountInr || 0,
      };
    });

    const summary = summaryRows[0] || {
      totalEvents: 0,
      criticalCount: 0,
      highRiskCount: 0,
      financialImpactInr: 0,
      activeShopsCount: 0,
    };

    res.json({
      logs,
      totalCount: Number(summary.totalEvents || 0),
      hasMore,
      nextCursor:
        hasMore && last
          ? { createdAt: new Date(last.createdAt).toISOString(), id: last.id }
          : null,
      nextOffset: hasMore ? offset + logs.length : null,
      summary: {
        totalEvents: Number(summary.totalEvents || 0),
        criticalCount: Number(summary.criticalCount || 0),
        highRiskCount: Number(summary.highRiskCount || 0),
        financialImpactInr: Math.round(Number(summary.financialImpactInr || 0) * 100) / 100,
        activeShopsCount: Number(summary.activeShopsCount || 0),
      },
      hourlyBuckets,
      availableActions: actionRows.map((a) => a.action).filter(Boolean),
    });
  } catch (error) {
    console.error('Audit logs fetch failed:', error);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

superAdminRouter.get('/super-admin/audit-logs/export', async (req: AuthedRequest, res) => {
  try {
    const rawFormat = String(req.query.format || 'csv').trim().toLowerCase();
    const format: 'csv' | 'html' | 'json' =
      rawFormat === 'html' ? 'html' : rawFormat === 'json' ? 'json' : 'csv';

    const { tzOffsetMin, rawFilters, whereClause } = parseAuditQueryFilters(
      req.query as Record<string, unknown>
    );
    const rows = await db
      .select({
        id: auditLogs.id,
        createdAt: auditLogs.createdAt,
        severity: auditLogs.severity,
        category: auditLogs.category,
        tenantId: auditLogs.tenantId,
        tenantName: tenants.name,
        actorName: auditLogs.actorName,
        actorEmail: auditLogs.actorEmail,
        actorRole: auditLogs.actorRole,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        amountInr: auditLogs.amountInr,
        ipAddress: auditLogs.ipAddress,
        deviceLabel: auditLogs.deviceLabel,
        metaJson: auditLogs.metaJson,
        details: auditLogs.details,
      })
      .from(auditLogs)
      .leftJoin(tenants, eq(auditLogs.tenantId, tenants.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(5000);

    const generated = formatLocalDateTime12h(new Date(), tzOffsetMin);
    const fileDate = generated.datePart;

    const filterSummaryParts: string[] = [];
    if (rawFilters.fromDate || rawFilters.toDate) {
      filterSummaryParts.push(
        `Date: ${rawFilters.fromDate || 'Any'} to ${rawFilters.toDate || 'Any'}`
      );
    } else {
      filterSummaryParts.push('Date: All Days');
    }
    if (rawFilters.fromHour !== null || rawFilters.toHour !== null) {
      filterSummaryParts.push(
        `Hours: ${rawFilters.fromHour !== null ? formatAuditHourShort(rawFilters.fromHour) : '12:00 AM'} – ${rawFilters.toHour !== null ? formatAuditHourShort(rawFilters.toHour) : '11:59 PM'}`
      );
    }
    if (rawFilters.tenantId !== 'ALL') {
      filterSummaryParts.push(
        rawFilters.tenantId === 'PLATFORM' ? 'Shop: Platform Only' : `Shop ID: ${rawFilters.tenantId}`
      );
    }
    if (rawFilters.category && rawFilters.category !== 'all') {
      filterSummaryParts.push(`Category: ${formatAuditCategoryLabel(rawFilters.category)}`);
    }
    if (rawFilters.role && rawFilters.role !== 'all') {
      filterSummaryParts.push(`Role: ${rawFilters.role}`);
    }
    if (rawFilters.action && rawFilters.action.toUpperCase() !== 'ALL') {
      filterSummaryParts.push(`Action: ${formatAuditActionLabel(rawFilters.action)}`);
    }
    if (rawFilters.watchlist) {
      filterSummaryParts.push('Anti-Theft Watch: ON');
    }
    if (rawFilters.search) {
      filterSummaryParts.push(`Search: "${rawFilters.search}"`);
    }

    const totalEvents = rows.length;
    let criticalCount = 0;
    let highRiskCount = 0;
    let flaggedValueInr = 0;
    const shopSet = new Set<string>();
    const categoryCounts: Record<string, number> = {};
    const actionCounts: Record<string, number> = {};
    const actorCounts: Record<string, { name: string; email: string; role: string; count: number; riskCount: number }> = {};

    const normalizedEvents = rows.map((r) => {
      const dt = formatLocalDateTime12h(r.createdAt, tzOffsetMin);
      const sev = r.severity || 'info';
      const isRisk = sev === 'high' || sev === 'critical';
      if (sev === 'critical') criticalCount += 1;
      if (isRisk) {
        highRiskCount += 1;
        if (typeof r.amountInr === 'number') {
          flaggedValueInr += Math.abs(r.amountInr);
        }
      }
      const shopLabel = r.tenantName || 'Platform Admin';
      if (r.tenantId) shopSet.add(shopLabel);

      const catLabel = formatAuditCategoryLabel(r.category || 'platform');
      categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + 1;

      const actLabel = formatAuditActionLabel(r.action);
      actionCounts[actLabel] = (actionCounts[actLabel] || 0) + 1;

      const actorKey = r.actorEmail || r.actorName || 'system';
      if (!actorCounts[actorKey]) {
        actorCounts[actorKey] = {
          name: r.actorName || '',
          email: r.actorEmail,
          role: r.actorRole,
          count: 0,
          riskCount: 0,
        };
      }
      actorCounts[actorKey].count += 1;
      if (isRisk) actorCounts[actorKey].riskCount += 1;

      return {
        id: r.id,
        date: dt.datePart,
        displayDate: dt.displayDate,
        time12h: dt.timePart,
        severity: sev,
        riskLabel: formatAuditSeverityLabel(sev),
        category: r.category || 'platform',
        categoryLabel: catLabel,
        shop: shopLabel,
        actorName: r.actorName || '',
        actorEmail: r.actorEmail,
        actorRole: r.actorRole,
        action: r.action,
        actionLabel: actLabel,
        entityType: r.entityType,
        entityId: r.entityId || '',
        amountInr: typeof r.amountInr === 'number' ? Math.round(r.amountInr * 100) / 100 : null,
        ipAddress: r.ipAddress || '',
        deviceLabel: r.deviceLabel || '',
        details: r.details || '',
        metadata: r.metaJson && typeof r.metaJson === 'object' ? r.metaJson : {},
      };
    });

    flaggedValueInr = Math.round(flaggedValueInr * 100) / 100;

    if (format === 'json') {
      const topActors = Object.values(actorCounts)
        .sort((a, b) => b.riskCount - a.riskCount || b.count - a.count)
        .slice(0, 15);
      const payload = {
        reportMeta: {
          title: 'RestoCraft Audit & Anti-Theft Activity Report',
          formatVersion: '1.0',
          generatedAt: `${generated.displayDate} ${generated.timePart}`,
          timezoneOffsetMinutes: tzOffsetMin,
          exportedEventCount: totalEvents,
        },
        appliedFilters: {
          summary: filterSummaryParts,
          raw: rawFilters,
        },
        summary: {
          totalEvents,
          riskAlerts: highRiskCount,
          criticalAlerts: criticalCount,
          flaggedValueInr,
          shopsTracked: shopSet.size,
          breakdownByCategory: categoryCounts,
          breakdownByAction: actionCounts,
          topActors,
        },
        aiAnalysisPrompt: [
          'You are analyzing a restaurant SaaS audit log JSON report for business owners and platform administrators.',
          'Please inspect the summary and events arrays and provide:',
          '1. A clear executive summary of what happened during this period.',
          '2. Any suspicious or anti-theft patterns (order voids, deletions, refunds, repeated discounts, price edits, UPI changes, stock wastage, or unusual late-night hours).',
          '3. Which staff accounts or shops account for the highest risk or unusual activity.',
          '4. Practical follow-up checks the owner should take right away.',
          'Keep explanations simple, accurate, and cite exact timestamps (12-hour AM/PM), amounts in INR, actor names, and event IDs from the data.',
        ].join('\n'),
        events: normalizedEvents,
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${fileDate}.json"`);
      res.send(JSON.stringify(payload, null, 2));
      return;
    }

    if (format === 'html') {
      const filterBadgesHtml = filterSummaryParts
        .map((part) => `<span class="chip">${escapeHtml(part)}</span>`)
        .join('');

      const rowsHtml = normalizedEvents
        .map((ev) => {
          const sevClass =
            ev.severity === 'critical'
              ? 'sev-critical'
              : ev.severity === 'high'
                ? 'sev-high'
                : ev.severity === 'medium'
                  ? 'sev-medium'
                  : 'sev-info';
          const amtDisplay =
            ev.amountInr !== null && ev.amountInr !== 0
              ? `₹${Math.abs(ev.amountInr).toLocaleString('en-IN')}`
              : '—';
          const entityText = ev.entityId ? `${ev.entityType} #${ev.entityId}` : ev.entityType;
          const actorTitle = ev.actorName
            ? `${escapeHtml(ev.actorName)}<div class="sub">${escapeHtml(ev.actorEmail)}</div>`
            : escapeHtml(ev.actorEmail);
          return `
            <tr class="${ev.severity === 'critical' || ev.severity === 'high' ? 'row-risk' : ''}">
              <td class="nowrap">
                <div class="date">${escapeHtml(ev.displayDate)}</div>
                <div class="sub mono">${escapeHtml(ev.time12h)}</div>
              </td>
              <td><span class="badge ${sevClass}">${escapeHtml(ev.riskLabel)}</span></td>
              <td>
                <div class="strong">${escapeHtml(ev.actionLabel)}</div>
                <div class="sub">${escapeHtml(ev.categoryLabel)}</div>
              </td>
              <td>${escapeHtml(ev.shop)}</td>
              <td>
                ${actorTitle}
                <div class="sub cap">${escapeHtml(ev.actorRole.replace(/_/g, ' '))}</div>
              </td>
              <td class="num mono">${escapeHtml(amtDisplay)}</td>
              <td>
                <div class="details">${escapeHtml(ev.details || '—')}</div>
                <div class="sub mono">${escapeHtml(entityText)}${ev.ipAddress ? ` · IP: ${escapeHtml(ev.ipAddress)}` : ''}${ev.deviceLabel ? ` · ${escapeHtml(ev.deviceLabel)}` : ''}</div>
              </td>
            </tr>`;
        })
        .join('');

      const htmlDoc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Audit Logs Report — ${escapeHtml(fileDate)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.45; }
  .wrap { max-width: 1320px; margin: 0 auto; padding: 24px 16px 48px; }
  .header { background: #0f172a; color: #f8fafc; border-radius: 14px; padding: 24px; margin-bottom: 16px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: flex-end; }
  .header h1 { margin: 0 0 4px; font-size: 22px; letter-spacing: -0.02em; }
  .header p { margin: 0; color: #cbd5e1; font-size: 13px; }
  .header .meta { font-size: 12px; color: #94a3b8; text-align: right; }
  .print-btn { margin-top: 8px; padding: 7px 14px; border: 1px solid #475569; border-radius: 8px; background: #1e293b; color: #f8fafc; font-size: 12px; font-weight: 600; cursor: pointer; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
  .chip { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px 10px; font-size: 12px; color: #334155; font-weight: 500; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px; }
  .stat { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
  .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; font-weight: 600; }
  .stat-value { font-size: 22px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .stat-value.risk { color: #dc2626; }
  .stat-value.amt { color: #b45309; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; min-width: 900px; }
  thead th { background: #f1f5f9; color: #475569; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; padding: 11px 12px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
  tbody td { padding: 10px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
  tbody tr:hover { background: #f8fafc; }
  tbody tr.row-risk { background: #fef2f240; }
  .nowrap { white-space: nowrap; }
  .num { text-align: right; white-space: nowrap; font-weight: 600; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11.5px; }
  .date { font-weight: 600; color: #0f172a; }
  .strong { font-weight: 600; color: #0f172a; }
  .sub { font-size: 11px; color: #64748b; margin-top: 2px; word-break: break-word; }
  .cap { text-transform: capitalize; }
  .details { color: #334155; max-width: 380px; word-break: break-word; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; white-space: nowrap; border: 1px solid transparent; }
  .sev-critical { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
  .sev-high { background: #fffbeb; color: #b45309; border-color: #fde68a; }
  .sev-medium { background: #f0f9ff; color: #0369a1; border-color: #bae6fd; }
  .sev-info { background: #f1f5f9; color: #475569; border-color: #e2e8f0; }
  .empty { text-align: center; padding: 48px 16px; color: #64748b; }
  .footer { margin-top: 16px; font-size: 11.5px; color: #64748b; text-align: center; }
  @media print {
    body { background: #fff; }
    .wrap { max-width: none; padding: 0; }
    .print-btn { display: none; }
    .header { background: #0f172a !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .badge, .stat, thead th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div>
        <h1>RestoCraft Audit &amp; Activity Report</h1>
        <p>Formatted day-by-day &amp; 12-hour timestamp export for easy review and printing</p>
      </div>
      <div class="meta">
        <div>Generated: ${escapeHtml(generated.displayDate)} at ${escapeHtml(generated.timePart)}</div>
        <div>Total Exported: ${escapeHtml(totalEvents.toLocaleString('en-IN'))} events</div>
        <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
      </div>
    </div>

    <div class="chips">${filterBadgesHtml}</div>

    <div class="stats">
      <div class="stat">
        <div class="stat-label">Total Events</div>
        <div class="stat-value">${escapeHtml(totalEvents.toLocaleString('en-IN'))}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Risk Alerts</div>
        <div class="stat-value ${highRiskCount > 0 ? 'risk' : ''}">${escapeHtml(highRiskCount.toLocaleString('en-IN'))}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Critical Events</div>
        <div class="stat-value ${criticalCount > 0 ? 'risk' : ''}">${escapeHtml(criticalCount.toLocaleString('en-IN'))}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Flagged Value</div>
        <div class="stat-value amt">₹${escapeHtml(flaggedValueInr.toLocaleString('en-IN'))}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Shops Tracked</div>
        <div class="stat-value">${escapeHtml(shopSet.size.toLocaleString('en-IN'))}</div>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        ${
          rowsHtml
            ? `<table>
          <thead>
            <tr>
              <th>Date &amp; Time</th>
              <th>Risk</th>
              <th>Action</th>
              <th>Shop</th>
              <th>Actor</th>
              <th style="text-align:right">Amount</th>
              <th>Details &amp; Reference</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`
            : `<div class="empty">No audit events matched the selected filters.</div>`
        }
      </div>
    </div>
    <div class="footer">RestoCraft Platform Audit Export · Generated securely from filtered database records</div>
  </div>
</body>
</html>`;

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${fileDate}.html"`);
      res.send(htmlDoc);
      return;
    }

    // Beautiful, Excel-friendly UTF-8 BOM CSV
    const metaRows = [
      ['RestoCraft Audit & Activity Report', `Generated: ${generated.displayDate} ${generated.timePart}`, `Total Events: ${totalEvents}`, `Risk Alerts: ${highRiskCount}`, `Flagged Value (INR): ${flaggedValueInr}`],
      ['Applied Filters', ...filterSummaryParts],
      [],
    ]
      .map((cols) => cols.map(escapeCsvCell).join(','))
      .join('\n');

    const header = [
      'Event ID',
      'Date',
      'Time (12h AM/PM)',
      'Risk Level',
      'Category',
      'Shop / Account',
      'Actor Name',
      'Actor Email',
      'Actor Role',
      'Action',
      'Entity Reference',
      'Amount (INR)',
      'IP Address',
      'Device / Browser',
      'Details',
    ]
      .map(escapeCsvCell)
      .join(',');

    const csvLines = normalizedEvents.map((ev) =>
      [
        ev.id,
        ev.displayDate,
        ev.time12h,
        ev.riskLabel,
        ev.categoryLabel,
        ev.shop,
        ev.actorName,
        ev.actorEmail,
        ev.actorRole.replace(/_/g, ' '),
        ev.actionLabel,
        ev.entityId ? `${ev.entityType} #${ev.entityId}` : ev.entityType,
        ev.amountInr !== null ? ev.amountInr : '',
        ev.ipAddress,
        ev.deviceLabel,
        ev.details,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csv = `\uFEFF${metaRows}\n${header}\n${csvLines.join('\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${fileDate}.csv"`);
    res.send(csv);
  } catch (error) {
    console.error('Audit logs export failed:', error);
    res.status(500).json({ error: 'Failed to export audit logs.' });
  }
});

// ---------- CONNECT & BROADCAST MESSAGING SETTINGS (RESEND + WHATSAPP QR API) ----------

superAdminRouter.get('/super-admin/messaging-settings', async (_req: AuthedRequest, res) => {
  try {
    const settings = await getPlatformMessagingSettingsPublic();
    res.json({ settings });
  } catch (error) {
    console.error('Failed to load messaging settings:', error);
    res.status(500).json({ error: 'Failed to load messaging settings.' });
  }
});

superAdminRouter.patch('/super-admin/messaging-settings', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      inAppDelaySeconds: z.number().int().min(0).max(300).optional(),
      emailDelaySeconds: z.number().int().min(1).max(600).optional(),
      whatsappIntervalMinutes: z.number().int().min(1).max(120).optional(),
      whatsappTypingMode: z.enum(['auto', 'manual']).optional(),
      whatsappTypingSeconds: z.number().int().min(0).max(60).optional(),
      resendEnabled: z.boolean().optional(),
      resendApiKey: z.string().trim().max(240).optional(),
      resendFromEmail: z.string().trim().max(180).optional(),
      resendFromName: z.string().trim().max(100).optional(),
      resendReplyTo: z.string().trim().max(180).optional(),
      waEnabled: z.boolean().optional(),
      waProviderType: z.enum(['evolution', 'custom_qr']).optional(),
      waGatewayUrl: z.string().trim().max(320).optional(),
      waGatewayApiKey: z.string().trim().max(240).optional(),
      waInstanceName: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid messaging settings.',
      });
    }

    const current = await getPlatformMessagingSettingsRaw();
    const d = parsed.data;

    if (d.waGatewayUrl !== undefined && d.waGatewayUrl.trim() !== '') {
      const urlCheck = validateExternalGatewayUrl(d.waGatewayUrl);
      if (!urlCheck.ok) {
        return res.status(400).json({ error: urlCheck.error });
      }
    }

    if (d.resendFromEmail && !d.resendFromEmail.includes('@')) {
      return res.status(400).json({ error: 'Enter a valid From Email address for Resend.' });
    }
    if (d.resendReplyTo && d.resendReplyTo.trim() !== '' && !d.resendReplyTo.includes('@')) {
      return res.status(400).json({ error: 'Enter a valid Reply-To email address.' });
    }

    const nextWaUrl =
      d.waGatewayUrl !== undefined
        ? d.waGatewayUrl.trim().replace(/\/+$/, '')
        : current.waGatewayUrl;

    await db
      .update(platformMessagingSettings)
      .set({
        inAppDelaySeconds: d.inAppDelaySeconds ?? current.inAppDelaySeconds,
        emailDelaySeconds: d.emailDelaySeconds ?? current.emailDelaySeconds,
        whatsappIntervalMinutes: d.whatsappIntervalMinutes ?? current.whatsappIntervalMinutes,
        whatsappTypingMode: d.whatsappTypingMode ?? current.whatsappTypingMode,
        whatsappTypingSeconds: d.whatsappTypingSeconds ?? current.whatsappTypingSeconds,
        resendEnabled: d.resendEnabled ?? current.resendEnabled,
        resendApiKey:
          d.resendApiKey !== undefined && d.resendApiKey.length > 0
            ? d.resendApiKey
            : current.resendApiKey,
        resendFromEmail: d.resendFromEmail ?? current.resendFromEmail,
        resendFromName: d.resendFromName ?? current.resendFromName,
        resendReplyTo: d.resendReplyTo ?? current.resendReplyTo,
        waEnabled: d.waEnabled ?? current.waEnabled,
        waProviderType: d.waProviderType ?? current.waProviderType,
        waGatewayUrl: nextWaUrl,
        waGatewayApiKey:
          d.waGatewayApiKey !== undefined && d.waGatewayApiKey.length > 0
            ? d.waGatewayApiKey
            : current.waGatewayApiKey,
        waInstanceName:
          d.waInstanceName !== undefined && d.waInstanceName.trim() !== ''
            ? d.waInstanceName.trim()
            : current.waInstanceName,
        updatedByEmail: req.auth!.email,
        updatedAt: new Date(),
      })
      .where(eq(platformMessagingSettings.id, 1));

    void recordAuditLog({
      tenantId: null,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: 'super_admin',
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'messaging_settings',
      entityId: '1',
      req,
      details: 'Updated broadcast pacing / Resend / WhatsApp gateway settings',
    });

    const settings = await getPlatformMessagingSettingsPublic();
    if (settings.resendEnabled && settings.resendHasApiKey && settings.resendFromEmail) {
      armEmailDeliveryWorker(500);
    }
    res.json({ settings });
  } catch (error) {
    console.error('Update messaging settings failed:', error);
    res.status(500).json({ error: 'Failed to save messaging settings.' });
  }
});

superAdminRouter.post('/super-admin/messaging-settings/resend/test', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      toEmail: z.string().trim().email(),
      resendApiKey: z.string().trim().max(240).optional(),
      resendFromEmail: z.string().trim().max(180).optional(),
      resendFromName: z.string().trim().max(100).optional(),
      resendReplyTo: z.string().trim().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid destination email address.' });
    }

    const d = parsed.data;
    const hasOverride = Boolean(
      (d.resendApiKey && d.resendApiKey.length > 0) ||
        (d.resendFromEmail && d.resendFromEmail.length > 0) ||
        d.resendFromName !== undefined ||
        d.resendReplyTo !== undefined
    );

    const result = await sendViaResend({
      to: d.toEmail,
      subject: 'RestoCraft — Resend Email Connection Verified',
      text: `Your Resend email integration is connected and working properly.\n\nSent at: ${new Date().toISOString()}`,
      override: hasOverride
        ? {
            apiKey: d.resendApiKey || undefined,
            fromEmail: d.resendFromEmail || undefined,
            fromName: d.resendFromName,
            replyTo: d.resendReplyTo,
          }
        : undefined,
    });

    await db
      .update(platformMessagingSettings)
      .set({
        resendLastTestAt: new Date(),
        resendLastStatus: result.ok ? 'Connected & verified' : result.error.slice(0, 180),
        resendEnabled: result.ok ? true : undefined,
        updatedAt: new Date(),
      })
      .where(eq(platformMessagingSettings.id, 1));

    const settings = await getPlatformMessagingSettingsPublic();
    if (!result.ok) {
      return res.status(400).json({ error: result.error, settings });
    }
    armEmailDeliveryWorker(500);
    res.json({ ok: true, id: result.id, settings });
  } catch (error) {
    console.error('Resend test email failed:', error);
    res.status(500).json({ error: 'Failed to send test email.' });
  }
});

superAdminRouter.delete('/super-admin/messaging-settings/resend', async (req: AuthedRequest, res) => {
  try {
    await db
      .update(platformMessagingSettings)
      .set({
        resendEnabled: false,
        resendApiKey: '',
        resendLastStatus: 'Disconnected',
        updatedByEmail: req.auth!.email,
        updatedAt: new Date(),
      })
      .where(eq(platformMessagingSettings.id, 1));
    const settings = await getPlatformMessagingSettingsPublic();
    res.json({ settings });
  } catch (error) {
    console.error('Disconnect Resend failed:', error);
    res.status(500).json({ error: 'Failed to disconnect Resend.' });
  }
});

superAdminRouter.post('/super-admin/messaging-settings/whatsapp/qr', async (_req: AuthedRequest, res) => {
  try {
    const result = await fetchWhatsAppGatewayQr();
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const settings = await getPlatformMessagingSettingsPublic();
    res.json({ ...result, settings });
  } catch (error) {
    console.error('WhatsApp QR fetch failed:', error);
    res.status(500).json({ error: 'Failed to fetch WhatsApp QR code.' });
  }
});

superAdminRouter.get('/super-admin/messaging-settings/whatsapp/status', async (_req: AuthedRequest, res) => {
  try {
    const result = await checkWhatsAppGatewayStatus();
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    const settings = await getPlatformMessagingSettingsPublic();
    res.json({ ...result, settings });
  } catch (error) {
    console.error('WhatsApp status check failed:', error);
    res.status(500).json({ error: 'Failed to check WhatsApp gateway status.' });
  }
});

superAdminRouter.post('/super-admin/messaging-settings/whatsapp/test', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      phone: z.string().trim().min(10).max(20),
      message: z.string().trim().min(2).max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid mobile number (at least 10 digits).' });
    }
    const text =
      parsed.data.message || 'RestoCraft test message — WhatsApp QR gateway is connected.';
    const result = await sendViaWhatsAppGateway({ phone: parsed.data.phone, text });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ ok: true, typingMs: result.typingMs });
  } catch (error) {
    console.error('WhatsApp test message failed:', error);
    res.status(500).json({ error: 'Failed to send test WhatsApp message.' });
  }
});

superAdminRouter.post('/super-admin/messaging-settings/whatsapp/disconnect', async (_req: AuthedRequest, res) => {
  try {
    await disconnectWhatsAppGateway();
    const settings = await getPlatformMessagingSettingsPublic();
    res.json({ settings });
  } catch (error) {
    console.error('WhatsApp disconnect failed:', error);
    res.status(500).json({ error: 'Failed to disconnect WhatsApp gateway.' });
  }
});

// Super Admin: View all customers belonging to a specific shop (strictly read-only)
superAdminRouter.get('/super-admin/tenants/:tenantId/customers', async (req: AuthedRequest, res) => {
  try {
    const tenantId = Number(req.params.tenantId);
    if (!Number.isInteger(tenantId) || tenantId <= 0) {
      return res.status(400).json({ error: 'Invalid shop ID.' });
    }

    const [tenant] = await db
      .select({ id: tenants.id, name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    if (!tenant) {
      return res.status(404).json({ error: 'Shop not found.' });
    }

    const rawSearch = String(req.query.search || '').trim().slice(0, 100);
    const limitParam = Number(req.query.limit || 30);
    const offsetParam = Number(req.query.offset || 0);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, Math.floor(limitParam))) : 30;
    const offset = Number.isFinite(offsetParam) ? Math.max(0, Math.floor(offsetParam)) : 0;

    const conditions: SQL[] = [eq(customers.tenantId, tenantId)];
    if (rawSearch) {
      const pattern = `%${rawSearch}%`;
      const searchCond = or(
        ilike(customers.fullName, pattern),
        ilike(customers.email, pattern),
        ilike(customers.phone, pattern)
      );
      if (searchCond) conditions.push(searchCond);
    }

    const whereClause = and(...conditions);

    const [rows, countRows, summaryRows] = await Promise.all([
      db
        .select({
          id: customers.id,
          tenantId: customers.tenantId,
          userUid: customers.userUid,
          fullName: customers.fullName,
          email: customers.email,
          phone: customers.phone,
          avatarUrl: customers.avatarUrl,
          walletBalanceInr: customers.walletBalanceInr,
          totalSpentInr: customers.totalSpentInr,
          orderCount: customers.orderCount,
          favoritesJson: customers.favoritesJson,
          preferences: customers.preferences,
          marketingConsent: customers.marketingConsent,
          birthday: customers.birthday,
          createdAt: customers.createdAt,
        })
        .from(customers)
        .where(whereClause)
        .orderBy(desc(customers.createdAt), desc(customers.id))
        .limit(limit + 1)
        .offset(offset),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(customers)
        .where(whereClause),
      db
        .select({
          totalCustomers: sql<number>`count(*)::int`,
          verifiedCount: sql<number>`count(*) filter (where coalesce(${customers.userUid}, '') <> '')::int`,
          marketingOptInCount: sql<number>`count(*) filter (where ${customers.marketingConsent} = true)::int`,
          totalWalletInr: sql<number>`coalesce(sum(${customers.walletBalanceInr}), 0)::double precision`,
          totalSpentInr: sql<number>`coalesce(sum(${customers.totalSpentInr}), 0)::double precision`,
          totalOrders: sql<number>`coalesce(sum(${customers.orderCount}), 0)::int`,
        })
        .from(customers)
        .where(eq(customers.tenantId, tenantId)),
    ]);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const totalCount = Number(countRows[0]?.total || 0);
    const s = summaryRows[0];

    res.json({
      shop: tenant,
      summary: {
        totalCustomers: Number(s?.totalCustomers || 0),
        verifiedCount: Number(s?.verifiedCount || 0),
        marketingOptInCount: Number(s?.marketingOptInCount || 0),
        totalWalletInr: Math.round(Number(s?.totalWalletInr || 0) * 100) / 100,
        totalSpentInr: Math.round(Number(s?.totalSpentInr || 0) * 100) / 100,
        totalOrders: Number(s?.totalOrders || 0),
      },
      totalCount,
      hasMore,
      nextOffset: hasMore ? offset + sliced.length : null,
      customers: sliced.map((c) => ({
        id: c.id,
        tenantId: c.tenantId,
        isGoogleVerified: Boolean(c.userUid && c.userUid.trim().length > 0),
        userUid: c.userUid ? `${c.userUid.slice(0, 10)}…` : '',
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        avatarUrl: c.avatarUrl || '',
        walletBalanceInr: Math.round(Number(c.walletBalanceInr || 0) * 100) / 100,
        totalSpentInr: Math.round(Number(c.totalSpentInr || 0) * 100) / 100,
        orderCount: Number(c.orderCount || 0),
        favoritesCount: Array.isArray(c.favoritesJson) ? c.favoritesJson.length : 0,
        preferences: c.preferences || '',
        marketingConsent: Boolean(c.marketingConsent),
        birthday: c.birthday || '',
        createdAt: c.createdAt,
      })),
    });
  } catch (error) {
    console.error('Load shop customers failed:', error);
    res.status(500).json({ error: 'Failed to load shop customers.' });
  }
});

// Super Admin: View complete customer profile + orders, wallet, loyalty, complaints (strictly read-only)
superAdminRouter.get(
  '/super-admin/tenants/:tenantId/customers/:customerId/details',
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = Number(req.params.tenantId);
      const customerId = Number(req.params.customerId);
      if (!Number.isInteger(tenantId) || tenantId <= 0 || !Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid shop or customer ID.' });
      }

      const [customer] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
        .limit(1);

      if (!customer) {
        return res.status(404).json({ error: 'Customer not found in this shop.' });
      }

      const favIds = Array.isArray(customer.favoritesJson)
        ? customer.favoritesJson.filter((n): n is number => Number.isInteger(n) && n > 0).slice(0, 50)
        : [];

      const [orderRows, walletRows, complaintRows, favItems] = await Promise.all([
        db
          .select()
          .from(orders)
          .where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId)))
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(50),
        db
          .select()
          .from(customerWalletTransactions)
          .where(
            and(
              eq(customerWalletTransactions.tenantId, tenantId),
              eq(customerWalletTransactions.customerId, customerId)
            )
          )
          .orderBy(desc(customerWalletTransactions.createdAt), desc(customerWalletTransactions.id))
          .limit(50),
        db
          .select()
          .from(customerComplaints)
          .where(
            and(
              eq(customerComplaints.tenantId, tenantId),
              eq(customerComplaints.customerId, customerId)
            )
          )
          .orderBy(desc(customerComplaints.createdAt), desc(customerComplaints.id))
          .limit(30),
        favIds.length > 0
          ? db
              .select({ id: menuItems.id, name: menuItems.name, priceInr: menuItems.priceInr })
              .from(menuItems)
              .where(and(eq(menuItems.tenantId, tenantId), inArray(menuItems.id, favIds)))
          : Promise.resolve([]),
      ]);

      const orderIds = orderRows.map((o) => o.id);
      const itemRows =
        orderIds.length > 0
          ? await db
              .select()
              .from(orderItems)
              .where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, orderIds)))
          : [];

      const itemsByOrder = new Map<number, typeof itemRows>();
      for (const item of itemRows) {
        const list = itemsByOrder.get(item.orderId) || [];
        list.push(item);
        itemsByOrder.set(item.orderId, list);
      }

      res.json({
        customer: {
          id: customer.id,
          tenantId: customer.tenantId,
          isGoogleVerified: Boolean(customer.userUid && customer.userUid.trim().length > 0),
          fullName: customer.fullName,
          email: customer.email,
          phone: customer.phone,
          avatarUrl: customer.avatarUrl || '',
          walletBalanceInr: Math.round(Number(customer.walletBalanceInr || 0) * 100) / 100,
          totalSpentInr: Math.round(Number(customer.totalSpentInr || 0) * 100) / 100,
          orderCount: Number(customer.orderCount || 0),
          preferences: customer.preferences || '',
          marketingConsent: Boolean(customer.marketingConsent),
          birthday: customer.birthday || '',
          favorites: favItems.map((f) => ({
            id: f.id,
            name: f.name,
            priceInr: Math.round(Number(f.priceInr || 0) * 100) / 100,
          })),
          createdAt: customer.createdAt,
        },
        orders: orderRows.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          orderType: o.orderType,
          status: o.status,
          paymentStatus: o.paymentStatus,
          totalInr: Math.round(Number(o.totalInr || 0) * 100) / 100,
          tableLabel: o.customTableLabel || '',
          zoneName: o.customZoneName || '',
          createdAt: o.createdAt,
          items: (itemsByOrder.get(o.id) || []).map((line) => ({
            id: line.id,
            itemName: line.itemName,
            variantName: line.variantName,
            quantity: line.quantity,
            lineTotalInr: Math.round(Number(line.lineTotalInr || 0) * 100) / 100,
          })),
        })),
        walletTransactions: walletRows.map((w) => ({
          id: w.id,
          type: w.type,
          amountInr: Math.round(Number(w.amountInr || 0) * 100) / 100,
          balanceAfterInr: Math.round(Number(w.balanceAfterInr || 0) * 100) / 100,
          description: w.description,
          performedByName: w.performedByName,
          createdAt: w.createdAt,
        })),
        complaints: complaintRows.map((c) => ({
          id: c.id,
          category: c.category,
          subject: c.subject,
          description: c.description,
          status: c.status,
          createdAt: c.createdAt,
        })),
      });
    } catch (error) {
      console.error('Load shop customer details failed:', error);
      res.status(500).json({ error: 'Failed to load customer details.' });
    }
  }
);

// ---------- ADMIN ACCOUNT (CURRENT PLATFORM ADMIN PROFILE & SECURITY) ----------

async function buildAdminAccountPayload(userId: number) {
  const [adminUser] = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      passwordHash: users.passwordHash,
      fullName: users.fullName,
      phone: users.phone,
      avatarUrl: users.avatarUrl,
      tenantId: users.tenantId,
      role: users.role,
      jobTitle: users.jobTitle,
      responsibilitiesJson: users.responsibilitiesJson,
      status: users.status,
      shiftSchedule: users.shiftSchedule,
      joiningDate: users.joiningDate,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!adminUser) return null;

  const recentLogs = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      details: auditLogs.details,
      ipAddress: auditLogs.ipAddress,
      deviceLabel: auditLogs.deviceLabel,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(
      or(
        eq(auditLogs.actorUserId, adminUser.id),
        eq(auditLogs.actorEmail, adminUser.email)
      )
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(8);

  return {
    admin: {
      id: adminUser.id,
      uid: adminUser.uid,
      email: adminUser.email,
      fullName: adminUser.fullName,
      phone: adminUser.phone,
      avatarUrl: adminUser.avatarUrl,
      tenantId: adminUser.tenantId,
      role: adminUser.role,
      jobTitle: adminUser.jobTitle,
      status: adminUser.status,
      shiftSchedule: adminUser.shiftSchedule,
      joiningDate: adminUser.joiningDate,
      hasPassword: Boolean(adminUser.passwordHash && adminUser.passwordHash.trim().length > 0),
      authMethod:
        adminUser.passwordHash && adminUser.passwordHash.trim().length > 0
          ? 'Email & Password'
          : 'Google / SSO',
      createdAt: adminUser.createdAt,
    },
    homeTenant: null,
    platformAdmins: [],
    recentActivity: recentLogs,
  };
}

superAdminRouter.get('/super-admin/account', async (req: AuthedRequest, res) => {
  try {
    const payload = await buildAdminAccountPayload(req.auth!.userId);
    if (!payload) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }
    return res.json(payload);
  } catch (error) {
    console.error('Load admin account failed:', error);
    return res.status(500).json({ error: 'Failed to load admin account details.' });
  }
});

superAdminRouter.patch('/super-admin/account', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120).optional(),
      phone: z.string().trim().max(24).optional(),
      avatarUrl: z
        .string()
        .trim()
        .max(1_500_000, 'Profile photo is too large. Please choose a smaller image.')
        .refine(
          (val) => {
            if (!val) return true;
            if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) return true;
            try {
              const parsedUrl = new URL(val);
              return parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:';
            } catch {
              return false;
            }
          },
          { message: 'Please upload a valid PNG, JPG, or WebP image.' }
        )
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid profile update details.',
      });
    }

    const updateSet: Record<string, unknown> = {};
    if (parsed.data.fullName !== undefined) updateSet.fullName = parsed.data.fullName;
    if (parsed.data.phone !== undefined) updateSet.phone = parsed.data.phone;
    if (parsed.data.avatarUrl !== undefined) updateSet.avatarUrl = parsed.data.avatarUrl;

    if (Object.keys(updateSet).length === 0) {
      return res.status(400).json({ error: 'No profile fields provided to update.' });
    }

    await db
      .update(users)
      .set(updateSet)
      .where(eq(users.id, req.auth!.userId));

    const payload = await buildAdminAccountPayload(req.auth!.userId);
    if (!payload) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    void recordAuditLog({
      tenantId: payload.admin.tenantId,
      actorEmail: payload.admin.email,
      actorRole: 'super_admin',
      action: 'ADMIN_ACCOUNT_UPDATED',
      entityType: 'user',
      entityId: payload.admin.id,
      details: `Updated admin profile (${Object.keys(updateSet).join(', ')})`,
    }).catch((err) => console.error('Admin account audit log failed:', err));

    return res.json(payload);
  } catch (error) {
    console.error('Update admin account failed:', error);
    return res.status(500).json({ error: 'Failed to update admin profile.' });
  }
});

superAdminRouter.patch('/super-admin/account/password', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      currentPassword: z.string().optional(),
      newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
      confirmPassword: z.string().min(1, 'Please confirm your new password.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid password input.',
      });
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'New password and confirmation do not match.' });
    }

    const [existing] = await db
      .select({
        id: users.id,
        email: users.email,
        tenantId: users.tenantId,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, req.auth!.userId))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const hasExistingPassword = Boolean(existing.passwordHash && existing.passwordHash.trim().length > 0);
    if (hasExistingPassword) {
      const current = parsed.data.currentPassword || '';
      if (!current || !verifyPassword(current, existing.passwordHash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword) })
      .where(eq(users.id, existing.id));

    void recordAuditLog({
      tenantId: existing.tenantId,
      actorEmail: existing.email,
      actorRole: 'super_admin',
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'user',
      entityId: existing.id,
      details: hasExistingPassword
        ? 'Admin updated login password'
        : 'Admin set login password for account',
    }).catch((err) => console.error('Admin password audit log failed:', err));

    return res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Admin password update failed:', error);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

// ============================================================
// Admin Personal Notes (private CRUD for platform admin)
// ============================================================
const NOTE_COLORS = ['default', 'amber', 'emerald', 'sky', 'rose'] as const;

const createNoteSchema = z
  .object({
    title: z.string().trim().max(160, 'Title must be 160 characters or fewer.').default(''),
    content: z.string().trim().max(10000, 'Note is too long (max 10,000 characters).').default(''),
    isPinned: z.boolean().optional().default(false),
    color: z.enum(NOTE_COLORS).optional().default('default'),
  })
  .refine((v) => v.title.length > 0 || v.content.length > 0, {
    message: 'Please enter a title or note text before saving.',
  });

const updateNoteSchema = z
  .object({
    title: z.string().trim().max(160, 'Title must be 160 characters or fewer.').optional(),
    content: z.string().trim().max(10000, 'Note is too long (max 10,000 characters).').optional(),
    isPinned: z.boolean().optional(),
    color: z.enum(NOTE_COLORS).optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.content !== undefined ||
      v.isPinned !== undefined ||
      v.color !== undefined,
    { message: 'No changes provided.' }
  );

superAdminRouter.get('/super-admin/notes', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select({
        id: adminNotes.id,
        title: adminNotes.title,
        content: adminNotes.content,
        isPinned: adminNotes.isPinned,
        color: adminNotes.color,
        createdAt: adminNotes.createdAt,
        updatedAt: adminNotes.updatedAt,
      })
      .from(adminNotes)
      .where(eq(adminNotes.ownerUserId, req.auth!.userId))
      .orderBy(desc(adminNotes.isPinned), desc(adminNotes.updatedAt), desc(adminNotes.id));

    return res.json({
      notes: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('Load admin notes failed:', error);
    return res.status(500).json({ error: 'Failed to load notes.' });
  }
});

superAdminRouter.post('/super-admin/notes', async (req: AuthedRequest, res) => {
  try {
    const parsed = createNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid note input.',
      });
    }

    const now = new Date();
    const [created] = await db
      .insert(adminNotes)
      .values({
        ownerUserId: req.auth!.userId,
        title: parsed.data.title,
        content: parsed.data.content,
        isPinned: parsed.data.isPinned,
        color: parsed.data.color,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: adminNotes.id,
        title: adminNotes.title,
        content: adminNotes.content,
        isPinned: adminNotes.isPinned,
        color: adminNotes.color,
        createdAt: adminNotes.createdAt,
        updatedAt: adminNotes.updatedAt,
      });

    return res.status(201).json({
      note: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Create admin note failed:', error);
    return res.status(500).json({ error: 'Failed to save note.' });
  }
});

superAdminRouter.patch('/super-admin/notes/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }

    const parsed = updateNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid note update.',
      });
    }

    const [existing] = await db
      .select({
        id: adminNotes.id,
        title: adminNotes.title,
        content: adminNotes.content,
      })
      .from(adminNotes)
      .where(and(eq(adminNotes.id, id), eq(adminNotes.ownerUserId, req.auth!.userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Note not found.' });
    }

    const nextTitle = parsed.data.title !== undefined ? parsed.data.title : existing.title;
    const nextContent = parsed.data.content !== undefined ? parsed.data.content : existing.content;
    if (!nextTitle.trim() && !nextContent.trim()) {
      return res.status(400).json({ error: 'Note cannot be completely empty.' });
    }

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.title !== undefined) updateSet.title = parsed.data.title;
    if (parsed.data.content !== undefined) updateSet.content = parsed.data.content;
    if (parsed.data.isPinned !== undefined) updateSet.isPinned = parsed.data.isPinned;
    if (parsed.data.color !== undefined) updateSet.color = parsed.data.color;

    const [updated] = await db
      .update(adminNotes)
      .set(updateSet)
      .where(and(eq(adminNotes.id, id), eq(adminNotes.ownerUserId, req.auth!.userId)))
      .returning({
        id: adminNotes.id,
        title: adminNotes.title,
        content: adminNotes.content,
        isPinned: adminNotes.isPinned,
        color: adminNotes.color,
        createdAt: adminNotes.createdAt,
        updatedAt: adminNotes.updatedAt,
      });

    return res.json({
      note: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Update admin note failed:', error);
    return res.status(500).json({ error: 'Failed to update note.' });
  }
});

superAdminRouter.delete('/super-admin/notes/:id', async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }

    const deleted = await db
      .delete(adminNotes)
      .where(and(eq(adminNotes.id, id), eq(adminNotes.ownerUserId, req.auth!.userId)))
      .returning({ id: adminNotes.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Note not found.' });
    }

    return res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete admin note failed:', error);
    return res.status(500).json({ error: 'Failed to delete note.' });
  }
});


