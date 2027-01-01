import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { whatsflowRouter } from './whatsflow.ts';
import { db } from '../../db/index.ts';
import {
  tenants,
  branches,
  subscriptionPlans,
  users,
  diningTables,
  menuCategories,
  menuItems,
  recipes,
  inventoryItems,
  stockMovements,
  suppliers,
  purchaseOrders,
  orders,
  orderItems,
  payments,
  expenses,
  cashRegisterShifts,
  customers,
  coupons,
  loyaltyTransactions,
  customerFeedback,
  staffTasks,
  staffAttendance,
  notifications,
  supportTickets,
  platformAnnouncements,
  auditLogs,
  reservations,
  teamInvitations,
  customerComplaints,
  customerWalletTransactions,
  customerDeviceRestrictions,
  customerQrScans,
  qrScans,
} from '../../db/schema.ts';
import crypto from 'crypto';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { fireAutoBroadcastForTenant } from '../autoBroadcastService.ts';
import { getEffectivePlanLimits, resolveEffectiveTenantPlan } from '../../lib/plan-features.ts';
import { enforcePlanFeature, enforcePlanLimit, getTenantEffectivePlan } from '../planLimits.ts';
import {
  AuthedRequest,
  hashPassword,
  requireAnyPermission,
  requirePermission,
  requireRoles,
  verifyPassword,
} from '../../middleware/auth.ts';
import { ensureCustomerQrScansTable } from '../customerAccess.ts';
import { findDuplicatePhoneAccount } from '../lib/phoneUniqueness.ts';
import {
  calculateRecipeFoodCostPercent,
  isValidDishImageUrl,
  roundInr,
  rowsToCsv,
} from '../../lib/restaurant-engine.ts';
import { isWithinDateBounds, parseQueryDateBounds } from '../../lib/date-range.ts';
import {
  ALL_PERMISSION_KEYS,
  ASSIGNABLE_TEAM_ROLE_IDS,
  AssignableTeamRoleId,
  TEAM_INVITE_TTL_MS,
  canEditOrRemoveTarget,
  getAssignableRoles,
  getDefaultPermissionsForRole,
  getRoleDefaultJobTitle,
  resolveEffectivePermissions,
  sanitizePermissionList,
  serializeCustomPermissions,
  userHasPermission,
  validateTeamUpdateGuardrails,
} from '../../lib/team-roles.ts';
import { createNotification, recordAuditLog } from '../automation.ts';
import { emitTenantEvent } from '../realtime.ts';
import { getPlatformSettings } from '../platformSettingsStore.ts';
import {
  isNotificationTypeEnabled,
  normalizeNotificationPreferences,
  type NotificationPreferencesMap,
} from '../../lib/notifications-helpers.ts';
import {
  buildUpiPayUri,
  ensurePlanRequestsTable,
  expireStalePendingPlanRequests,
  mapPlanRequestRow,
  resolvePlatformUpiConfig,
} from '../planRequests.ts';
import { computeWalletAdjustment } from '../../lib/qr-customer-auth.ts';
import { summarizeCustomerDirectory } from '../../lib/customer-directory.ts';
import QRCode from 'qrcode';
import {
  extractGoogleVerificationCode,
  normalizeGoogleTagId,
  validateWebsiteSlug,
} from '../../lib/restaurant-website.ts';
import dns from 'node:dns/promises';
import {
  DEFAULT_WHATSAPP_GATEWAY_REPO_URL,
  WHATSAPP_AUTOMATION_DEFINITIONS,
  buildDefaultQrAccounts,
  buildDefaultWhatsAppAutomations,
  buildDefaultWhatsAppGreeting,
  buildWhatsAppChatUrl,
  extractWhatsAppAccountFromSocialJson,
  isPrivateOrReservedIp,
  maskSecret,
  normalizeQrAccountsList,
  normalizeWhatsAppAutomations,
  normalizeWhatsAppInput,
  sanitizeTenantSocialLinksJson,
  syncLegacyFlagsFromAutomations,
  validateGatewayPin,
  validateWhatsAppGatewayUrl,
  type WhatsAppAccountConfig,
  type WhatsAppAutomationsMap,
  type WhatsAppQrLinkedAccount,
  type WhatsAppQrSlotNumber,
} from '../../lib/whatsapp-account.ts';
import { paymentGatewaysRouter } from './paymentGateways.ts';

function sanitizeTenantForClient<T extends { socialLinksJson?: unknown }>(tenant: T): T {
  return {
    ...tenant,
    socialLinksJson: sanitizeTenantSocialLinksJson(tenant.socialLinksJson),
  };
}

export const managementRouter = Router();
managementRouter.use(paymentGatewaysRouter);

// ---------- WORKSPACE BOOTSTRAP ----------

managementRouter.get('/bootstrap', async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const [allTenants, allPlans, tenantBranches, announcements, unreadNotifs, ownerRows, platform] = await Promise.all([
      db.select().from(tenants).orderBy(tenants.id),
      db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceInr),
      db.select().from(branches).where(eq(branches.tenantId, auth.tenantId)).orderBy(branches.id),
      db.select().from(platformAnnouncements).where(eq(platformAnnouncements.isActive, true)).orderBy(desc(platformAnnouncements.createdAt)),
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.tenantId, auth.tenantId), eq(notifications.isRead, false)))
        .orderBy(desc(notifications.createdAt))
        .limit(25),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          status: users.status,
        })
        .from(users)
        .where(and(eq(users.tenantId, auth.tenantId), eq(users.role, 'owner')))
        .limit(1),
      getPlatformSettings(),
    ]);

    const currentTenant = allTenants.find((t) => t.id === auth.tenantId) || allTenants[0];
    const catalogPlan = allPlans.find((p) => p.id === currentTenant?.planId) || allPlans[0];
    const currentPlan = resolveEffectiveTenantPlan(currentTenant, catalogPlan) || catalogPlan;
    const ownerProfile = ownerRows[0] || null;

    res.json({
      auth,
      owner: ownerProfile,
      tenant: currentTenant ? sanitizeTenantForClient(currentTenant) : currentTenant,
      plan: currentPlan,
      tenants: allTenants.map((t) => ({ id: t.id, name: t.name, slug: t.slug, status: t.status })),
      branches: tenantBranches,
      plans: allPlans,
      announcements,
      unreadNotificationsCount: unreadNotifs.length,
      platform: {
        maintenanceMode: platform.maintenanceMode,
        maintenanceMessage: platform.maintenanceMessage,
        publicBannerEnabled: platform.publicBannerEnabled,
        publicBannerText: platform.publicBannerText,
        publicBannerTone: platform.publicBannerTone,
        featureFlags: platform.featureFlagsJson,
      },
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load workspace bootstrap.' });
  }
});

// ---------- SELF-SERVICE STAFF / USER ACCOUNT PROFILE & PASSWORD ----------

managementRouter.get('/me/profile', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const [row] = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: users.role,
        jobTitle: users.jobTitle,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    res.json({
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone || '',
      avatarUrl: row.avatarUrl || '',
      role: row.role,
      jobTitle: row.jobTitle || '',
      hasPassword: Boolean(row.passwordHash),
    });
  } catch (error) {
    console.error('Load self profile failed:', error);
    res.status(500).json({ error: 'Failed to load account details.' });
  }
});

managementRouter.patch('/me/profile', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Enter your full name.').max(120).optional(),
      phone: z.string().trim().max(30).optional(),
      avatarUrl: z
        .string()
        .trim()
        .max(2_000_000, 'Profile picture is too large.')
        .refine(
          (val) => val === '' || isValidDishImageUrl(val),
          'Profile picture must be a valid PNG, JPG, or WEBP image.'
        )
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid profile details.',
      });
    }

    const updateSet: Partial<typeof users.$inferInsert> = {};
    if (parsed.data.fullName !== undefined) updateSet.fullName = parsed.data.fullName;
    if (parsed.data.avatarUrl !== undefined) updateSet.avatarUrl = parsed.data.avatarUrl;
    if (parsed.data.phone !== undefined) {
      if (parsed.data.phone.trim() !== '') {
        const dup = await findDuplicatePhoneAccount(parsed.data.phone, {
          excludeUserId: userId,
        });
        if (dup.duplicate) {
          return res.status(409).json({
            error: 'This mobile number is already registered to another account.',
          });
        }
      }
      updateSet.phone = parsed.data.phone;
    }

    if (Object.keys(updateSet).length === 0) {
      return res.status(400).json({ error: 'No changes provided.' });
    }

    const [updated] = await db
      .update(users)
      .set(updateSet)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        role: users.role,
        jobTitle: users.jobTitle,
        passwordHash: users.passwordHash,
      });

    if (!updated) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    emitTenantEvent(req.auth!.tenantId, 'team:updated', {
      type: 'profile_updated',
      userId: updated.id,
    });

    res.json({
      id: updated.id,
      fullName: updated.fullName,
      email: updated.email,
      phone: updated.phone || '',
      avatarUrl: updated.avatarUrl || '',
      role: updated.role,
      jobTitle: updated.jobTitle || '',
      hasPassword: Boolean(updated.passwordHash),
    });
  } catch (error) {
    console.error('Update self profile failed:', error);
    res.status(500).json({ error: 'Failed to update account details.' });
  }
});

managementRouter.post('/me/password', async (req: AuthedRequest, res) => {
  try {
    const userId = req.auth!.userId;
    const schema = z.object({
      currentPassword: z.string().max(128).optional().default(''),
      newPassword: z
        .string()
        .min(8, 'New password must be at least 8 characters.')
        .max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid password details.',
      });
    }

    const [existing] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (existing.passwordHash) {
      if (!parsed.data.currentPassword) {
        return res.status(400).json({ error: 'Enter your current password.' });
      }
      if (!verifyPassword(parsed.data.currentPassword, existing.passwordHash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword) })
      .where(eq(users.id, userId));

    res.json({ ok: true });
  } catch (error) {
    console.error('Self password change failed:', error);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

// ---------- PLAN UPGRADE REQUESTS (UPI QR + SCREENSHOT -> PENDING) ----------

managementRouter.get('/plan/requests', async (req: AuthedRequest, res) => {
  try {
    await expireStalePendingPlanRequests();
    const tenantId = req.auth!.tenantId;
    const [upi, result] = await Promise.all([
      resolvePlatformUpiConfig(),
      db.execute(
        sql`SELECT * FROM plan_upgrade_requests WHERE tenant_id = ${tenantId} ORDER BY created_at DESC LIMIT 25`
      ),
    ]);

    const rows = Array.isArray((result as any)?.rows)
      ? (result as any).rows
      : Array.isArray(result)
      ? result
      : [];

    res.json({
      upiId: upi.upiId,
      payeeName: upi.payeeName,
      requests: rows.map(mapPlanRequestRow),
    });
  } catch (error) {
    console.error('Load plan requests failed:', error);
    res.status(500).json({ error: 'Failed to load plan requests.' });
  }
});

managementRouter.get('/plan/upi-qr', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const planId = Number(req.query.planId);
    const billingCycle = req.query.billingCycle === 'yearly' ? 'yearly' : 'monthly';
    if (!Number.isInteger(planId) || planId <= 0) {
      return res.status(400).json({ error: 'Invalid plan ID.' });
    }

    const [[tenantRow], [catalogPlan], upi] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
      db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, planId)).limit(1),
      resolvePlatformUpiConfig(),
    ]);
    if (!catalogPlan) {
      return res.status(404).json({ error: 'Plan not found.' });
    }

    const override =
      tenantRow && tenantRow.planSyncEnabled === false
        ? tenantRow.customPlansJson?.[String(catalogPlan.id)]
        : undefined;
    const planName = override?.name || catalogPlan.name;
    const amountInr =
      billingCycle === 'yearly'
        ? override?.yearlyPriceInr ?? catalogPlan.yearlyPriceInr
        : override?.monthlyPriceInr ?? catalogPlan.monthlyPriceInr;

    const upiUri = buildUpiPayUri({
      upiId: upi.upiId,
      payeeName: upi.payeeName,
      amountInr,
      note: `${planName} ${billingCycle} plan`,
    });

    const qrCodeDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: { dark: '#1c1917', light: '#ffffff' },
    });

    res.json({
      planId: catalogPlan.id,
      planName,
      billingCycle,
      amountInr,
      durationDays: billingCycle === 'yearly' ? 365 : 30,
      upiId: upi.upiId,
      payeeName: upi.payeeName,
      upiUri,
      qrCodeDataUrl,
    });
  } catch (error) {
    console.error('Generate plan UPI QR failed:', error);
    res.status(500).json({ error: 'Failed to generate UPI QR code.' });
  }
});

managementRouter.post('/plan/requests', async (req: AuthedRequest, res) => {
  try {
    await expireStalePendingPlanRequests();
    const auth = req.auth!;
    const lowerRole = (auth.role || '').trim().toLowerCase();
    if (lowerRole !== 'owner' && lowerRole !== 'super_admin') {
      return res.status(403).json({
        error: 'Only the restaurant owner can submit a plan payment request.',
      });
    }

    const schema = z.object({
      planId: z.coerce.number().int().positive('Select a valid plan.'),
      billingCycle: z.enum(['monthly', 'yearly']),
      screenshotUrl: z
        .string()
        .trim()
        .min(10, 'Upload your payment screenshot before submitting.')
        .max(2_500_000, 'Payment screenshot is too large.')
        .refine(
          (val) => isValidDishImageUrl(val),
          'Payment screenshot must be a valid PNG, JPG, or WEBP image.'
        ),
      utrNumber: z.string().trim().max(80).optional().default(''),
      note: z.string().trim().max(240).optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid plan request details.',
      });
    }

    const [[tenantRow], [catalogPlan], upi, dupResult] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, auth.tenantId)).limit(1),
      db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, parsed.data.planId))
        .limit(1),
      resolvePlatformUpiConfig(),
      db.execute(sql`
        SELECT id FROM plan_upgrade_requests
        WHERE tenant_id = ${auth.tenantId}
          AND plan_id = ${parsed.data.planId}
          AND billing_cycle = ${parsed.data.billingCycle}
          AND status = 'pending'
        LIMIT 1
      `),
    ]);

    if (!tenantRow || !catalogPlan) {
      return res.status(404).json({ error: 'Selected plan or shop not found.' });
    }

    const dupRows = Array.isArray((dupResult as any)?.rows)
      ? (dupResult as any).rows
      : Array.isArray(dupResult)
      ? dupResult
      : [];
    if (dupRows.length > 0) {
      return res.status(409).json({
        error: 'You already have a pending request for this plan. Please wait for approval.',
      });
    }

    const override =
      tenantRow.planSyncEnabled === false
        ? tenantRow.customPlansJson?.[String(catalogPlan.id)]
        : undefined;
    const planName = override?.name || catalogPlan.name;
    const amountInr =
      parsed.data.billingCycle === 'yearly'
        ? override?.yearlyPriceInr ?? catalogPlan.yearlyPriceInr
        : override?.monthlyPriceInr ?? catalogPlan.monthlyPriceInr;
    const durationDays = parsed.data.billingCycle === 'yearly' ? 365 : 30;

    const insertedResult = await db.execute(sql`
      INSERT INTO plan_upgrade_requests (
        tenant_id,
        tenant_name,
        requested_by_user_id,
        requested_by_email,
        plan_id,
        plan_name,
        billing_cycle,
        amount_inr,
        duration_days,
        upi_id,
        screenshot_url,
        utr_number,
        note,
        status
      ) VALUES (
        ${auth.tenantId},
        ${tenantRow.name || ''},
        ${auth.userId},
        ${auth.email || ''},
        ${catalogPlan.id},
        ${planName},
        ${parsed.data.billingCycle},
        ${amountInr},
        ${durationDays},
        ${upi.upiId},
        ${parsed.data.screenshotUrl},
        ${parsed.data.utrNumber},
        ${parsed.data.note},
        'pending'
      )
      RETURNING *
    `);

    const insertedRows = Array.isArray((insertedResult as any)?.rows)
      ? (insertedResult as any).rows
      : Array.isArray(insertedResult)
      ? insertedResult
      : [];
    const created = insertedRows[0] ? mapPlanRequestRow(insertedRows[0]) : null;

    void recordAuditLog({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.fullName,
      actorEmail: auth.email,
      actorRole: auth.role,
      action: 'plan.request_submitted',
      entityType: 'plan_upgrade_request',
      entityId: String(created?.id || ''),
      details: `Submitted pending ${planName} (${parsed.data.billingCycle}, ₹${amountInr}) request with UPI payment screenshot`,
    }).catch(() => {});

    emitTenantEvent(auth.tenantId, 'tenant:settings_updated', {
      type: 'plan_request_created',
      requestId: created?.id,
    });

    res.status(201).json({ ok: true, request: created });
  } catch (error) {
    console.error('Submit plan request failed:', error);
    res.status(500).json({ error: 'Failed to submit plan request.' });
  }
});

// ---------- OPERATIONAL DASHBOARD & ANALYTICS (100% REAL POSTGRESQL DATA) ----------

managementRouter.get('/dashboard', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const { start: rangeStart, end: rangeEnd } = parseQueryDateBounds({
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      range: typeof req.query.range === 'string' ? req.query.range : undefined,
      days: typeof req.query.days === 'string' ? req.query.days : undefined,
    });
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [
      tenantBranches,
      allOrders,
      allOrderItems,
      allPayments,
      allTables,
      allInventory,
      allExpenses,
      allCustomers,
      allTasks,
      allReservations,
      allFeedback,
    ] = await Promise.all([
      db.select().from(branches).where(eq(branches.tenantId, tenantId)),
      db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems).where(eq(orderItems.tenantId, tenantId)),
      db.select().from(payments).where(eq(payments.tenantId, tenantId)),
      db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
      db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)),
      db.select().from(expenses).where(eq(expenses.tenantId, tenantId)),
      db.select().from(customers).where(eq(customers.tenantId, tenantId)),
      db.select().from(staffTasks).where(eq(staffTasks.tenantId, tenantId)),
      db.select().from(reservations).where(eq(reservations.tenantId, tenantId)),
      db.select().from(customerFeedback).where(eq(customerFeedback.tenantId, tenantId)),
    ]);

    const filterBranch = <T extends { branchId: number }>(rows: T[]) =>
      branchId && Number.isFinite(branchId) ? rows.filter((r) => r.branchId === branchId) : rows;

    const branchOrders = filterBranch(allOrders);
    const branchCompletedPayments = filterBranch(allPayments).filter(
      (p) => p.status === 'completed'
    );

    const scopedOrders = branchOrders.filter((o) =>
      isWithinDateBounds(o.createdAt, rangeStart, rangeEnd)
    );
    const scopedPayments = branchCompletedPayments.filter((p) =>
      isWithinDateBounds(p.createdAt, rangeStart, rangeEnd)
    );
    const scopedTables = filterBranch(allTables);
    const scopedInventory = filterBranch(allInventory);
    const scopedExpenses = filterBranch(allExpenses).filter((e) =>
      isWithinDateBounds(e.expenseDate || e.createdAt, rangeStart, rangeEnd)
    );
    const scopedTasks = filterBranch(allTasks);
    const scopedReservations = filterBranch(allReservations);

    const nonCancelledOrders = scopedOrders.filter((o) => o.status !== 'cancelled');
    const todayOrders = branchOrders.filter((o) => new Date(o.createdAt) >= todayStart);
    const todayRevenueInr = roundInr(
      branchCompletedPayments
        .filter((p) => new Date(p.createdAt) >= todayStart)
        .reduce((s, p) => s + p.amountInr, 0)
    );
    const periodRevenueInr = roundInr(scopedPayments.reduce((s, p) => s + p.amountInr, 0));
    const totalExpensesInr = roundInr(scopedExpenses.reduce((s, e) => s + e.amountInr, 0));

    const activeOrdersCount = scopedOrders.filter((o) =>
      ['new', 'accepted', 'preparing', 'ready', 'served', 'out_for_delivery'].includes(o.status)
    ).length;
    const pendingKitchenCount = scopedOrders.filter((o) =>
      ['new', 'accepted', 'preparing'].includes(o.status)
    ).length;
    const completedOrdersCount = scopedOrders.filter((o) => o.status === 'completed').length;
    const cancelledOrdersCount = scopedOrders.filter((o) => o.status === 'cancelled').length;

    const avgOrderValueInr =
      nonCancelledOrders.length > 0
        ? roundInr(
            nonCancelledOrders.reduce((s, o) => s + o.totalInr, 0) / nonCancelledOrders.length
          )
        : 0;

    // Payment method breakdown
    const paymentMethodMap = new Map<string, number>();
    for (const p of scopedPayments) {
      paymentMethodMap.set(p.method, roundInr((paymentMethodMap.get(p.method) || 0) + p.amountInr));
    }
    const paymentBreakdown = Array.from(paymentMethodMap.entries()).map(([method, amountInr]) => ({
      method: method.toUpperCase(),
      amountInr,
    }));

    // Order type breakdown
    const orderTypeMap = new Map<string, { count: number; revenueInr: number }>();
    for (const o of nonCancelledOrders) {
      const prev = orderTypeMap.get(o.orderType) || { count: 0, revenueInr: 0 };
      orderTypeMap.set(o.orderType, {
        count: prev.count + 1,
        revenueInr: roundInr(prev.revenueInr + o.totalInr),
      });
    }
    const orderTypeBreakdown = Array.from(orderTypeMap.entries()).map(([type, v]) => ({
      type: type.replace(/_/g, ' '),
      ...v,
    }));

    // Popular food items
    const scopedOrderIds = new Set(nonCancelledOrders.map((o) => o.id));
    const itemStats = new Map<string, { name: string; quantity: number; revenueInr: number }>();
    for (const line of allOrderItems) {
      if (!scopedOrderIds.has(line.orderId) || line.kitchenStatus === 'cancelled') continue;
      const cur = itemStats.get(line.itemName) || { name: line.itemName, quantity: 0, revenueInr: 0 };
      cur.quantity += line.quantity;
      cur.revenueInr = roundInr(cur.revenueInr + line.lineTotalInr);
      itemStats.set(line.itemName, cur);
    }
    const popularItems = Array.from(itemStats.values())
      .sort((a, b) => b.revenueInr - a.revenueInr)
      .slice(0, 6);

    // Daily sales trend
    const dailyMap = new Map<string, { date: string; revenueInr: number; orders: number }>();
    for (const o of nonCancelledOrders) {
      const dateKey = new Date(o.createdAt).toISOString().slice(0, 10);
      const cur = dailyMap.get(dateKey) || { date: dateKey, revenueInr: 0, orders: 0 };
      cur.revenueInr = roundInr(cur.revenueInr + o.totalInr);
      cur.orders += 1;
      dailyMap.set(dateKey, cur);
    }
    const salesTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // Branch performance comparison (across all branches of tenant)
    const branchPerformance = tenantBranches.map((b) => {
      const bOrders = allOrders.filter(
        (o) =>
          o.branchId === b.id &&
          o.status !== 'cancelled' &&
          isWithinDateBounds(o.createdAt, rangeStart, rangeEnd)
      );
      const bPayments = allPayments.filter(
        (p) =>
          p.branchId === b.id &&
          p.status === 'completed' &&
          isWithinDateBounds(p.createdAt, rangeStart, rangeEnd)
      );
      const bTables = allTables.filter((t) => t.branchId === b.id);
      const occupied = bTables.filter((t) => t.status === 'occupied').length;
      return {
        branchId: b.id,
        branchName: b.name,
        city: b.city,
        orders: bOrders.length,
        revenueInr: roundInr(bPayments.reduce((s, p) => s + p.amountInr, 0)),
        occupancyPercent: bTables.length > 0 ? Math.round((occupied / bTables.length) * 100) : 0,
      };
    });

    const lowStockItems = scopedInventory.filter((i) => i.currentStock <= i.minThreshold);
    const occupiedTables = scopedTables.filter((t) => t.status === 'occupied').length;
    const cleaningTables = scopedTables.filter((t) => t.status === 'cleaning_required').length;
    const repeatCustomers = allCustomers.filter((c) => c.orderCount >= 2).length;
    const avgRating =
      allFeedback.length > 0
        ? roundInr(allFeedback.reduce((s, f) => s + f.rating, 0) / allFeedback.length)
        : 0;

    res.json({
      kpis: {
        todayRevenueInr,
        periodRevenueInr,
        totalExpensesInr,
        netOperatingMarginInr: roundInr(periodRevenueInr - totalExpensesInr),
        todayOrdersCount: todayOrders.length,
        totalOrdersCount: scopedOrders.length,
        activeOrdersCount,
        pendingKitchenCount,
        completedOrdersCount,
        cancelledOrdersCount,
        avgOrderValueInr,
        totalTablesCount: scopedTables.length,
        occupiedTablesCount: occupiedTables,
        cleaningTablesCount: cleaningTables,
        occupancyRatePercent:
          scopedTables.length > 0 ? Math.round((occupiedTables / scopedTables.length) * 100) : 0,
        lowStockCount: lowStockItems.length,
        pendingTasksCount: scopedTasks.filter((t) => t.status === 'pending' || t.status === 'in_progress').length,
        upcomingReservationsCount: scopedReservations.filter((r) => r.status === 'confirmed' || r.status === 'waitlist').length,
        repeatCustomerPercent:
          allCustomers.length > 0 ? Math.round((repeatCustomers / allCustomers.length) * 100) : 0,
        totalCustomersCount: allCustomers.length,
        totalCustomerWalletInr: roundInr(
          allCustomers.reduce((s, c) => s + Number(c.walletBalanceInr || 0), 0)
        ),
        avgRating,
      },
      salesTrend,
      paymentBreakdown,
      orderTypeBreakdown,
      popularItems,
      branchPerformance,
      lowStockItems,
      recentOrders: scopedOrders.slice(0, 8),
    });
  } catch (error) {
    console.error('Dashboard aggregation failed:', error);
    res.status(500).json({ error: 'Failed to compute dashboard metrics.' });
  }
});

// ---------- PROFESSIONAL ANALYTICS & BI ENDPOINT ----------

managementRouter.get('/analytics', requirePermission('analytics:view'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const { start: rangeStart, end: rangeEnd } = parseQueryDateBounds({
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      range: typeof req.query.range === 'string' ? req.query.range : undefined,
      days: typeof req.query.days === 'string' ? req.query.days : undefined,
    });

    const [allOrders, allOrderItems, allPayments, allMenuItems, allCategories, allTables, allQrScans] =
      await Promise.all([
        db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)),
        db.select().from(orderItems).where(eq(orderItems.tenantId, tenantId)),
        db.select().from(payments).where(eq(payments.tenantId, tenantId)),
        db.select().from(menuItems).where(eq(menuItems.tenantId, tenantId)),
        db.select().from(menuCategories).where(eq(menuCategories.tenantId, tenantId)),
        db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
        db.select().from(qrScans).where(eq(qrScans.tenantId, tenantId)).catch(() => []),
      ]);

    const tableMetaById = new Map<number, { tableNumber: string; zone: string }>();
    const tableCountByZone = new Map<string, number>();
    for (const tb of allTables) {
      if (branchId && Number.isFinite(branchId) && tb.branchId !== branchId) continue;
      const zoneName = String(tb.zone || 'Main Hall').trim() || 'Main Hall';
      tableMetaById.set(tb.id, { tableNumber: String(tb.tableNumber || tb.id), zone: zoneName });
      tableCountByZone.set(zoneName, (tableCountByZone.get(zoneName) || 0) + 1);
    }

    const filterBranch = <T extends { branchId: number }>(rows: T[]) =>
      branchId && Number.isFinite(branchId) ? rows.filter((r) => r.branchId === branchId) : rows;

    const scopedOrders = filterBranch(allOrders).filter((o) =>
      isWithinDateBounds(o.createdAt, rangeStart, rangeEnd)
    );
    const nonCancelledOrders = scopedOrders.filter((o) => o.status !== 'cancelled');
    const nonCancelledOrderIds = new Set(nonCancelledOrders.map((o) => o.id));
    const scopedPayments = filterBranch(allPayments).filter(
      (p) => p.status === 'completed' && isWithinDateBounds(p.createdAt, rangeStart, rangeEnd)
    );
    const scopedQrScans = filterBranch(allQrScans).filter((s) =>
      isWithinDateBounds(s.createdAt, rangeStart, rangeEnd)
    );

    const qrScansByTable = new Map<string, number>();
    const qrScansByZone = new Map<string, number>();
    for (const sc of scopedQrScans) {
      const zName =
        (sc.tableId ? tableMetaById.get(sc.tableId)?.zone : '') ||
        String(sc.zoneName || 'Main Hall').trim() ||
        'Main Hall';
      qrScansByZone.set(zName, (qrScansByZone.get(zName) || 0) + 1);
      if (sc.tableId) {
        const meta = tableMetaById.get(sc.tableId);
        if (meta) {
          const tKey = `${meta.zone}::${meta.tableNumber}`;
          qrScansByTable.set(tKey, (qrScansByTable.get(tKey) || 0) + 1);
        }
      }
    }

    const catNameById = new Map<number, string>();
    for (const c of allCategories) catNameById.set(c.id, c.name);
    const menuCatByName = new Map<string, string>();
    const menuCatById = new Map<number, string>();
    for (const m of allMenuItems) {
      const cname = catNameById.get(m.categoryId) || 'Uncategorized';
      menuCatByName.set(m.name.trim().toLowerCase(), cname);
      menuCatById.set(m.id, cname);
    }

    const orderById = new Map<number, (typeof nonCancelledOrders)[number]>();
    for (const o of nonCancelledOrders) orderById.set(o.id, o);

    // Total items sold & item-level aggregations
    let totalItemsSold = 0;
    const dishMap = new Map<
      string,
      { name: string; category: string; quantity: number; revenueInr: number; orderIds: Set<number> }
    >();
    const categoryMap = new Map<string, { category: string; quantity: number; revenueInr: number }>();
    const dailyItemsMap = new Map<string, number>();

    // Per-customer dish favorites map
    const customerFavMap = new Map<
      string,
      {
        name: string;
        phone: string;
        ordersCount: number;
        totalSpentInr: number;
        lastOrderAt: string;
        dishCounts: Map<string, number>;
        orderTypeCounts: Map<string, number>;
      }
    >();

    for (const o of nonCancelledOrders) {
      const phoneKey = String(o.customerPhone || '').replace(/\D/g, '').slice(-10);
      const nameKey = String(o.customerName || '').trim() || 'Walk-in Guest';
      const key = phoneKey || `name:${nameKey.toLowerCase()}`;
      const existing = customerFavMap.get(key) || {
        name: nameKey,
        phone: phoneKey || '',
        ordersCount: 0,
        totalSpentInr: 0,
        lastOrderAt: new Date(o.createdAt).toISOString(),
        dishCounts: new Map<string, number>(),
        orderTypeCounts: new Map<string, number>(),
      };
      existing.ordersCount += 1;
      existing.totalSpentInr = roundInr(existing.totalSpentInr + (o.totalInr || 0));
      const iso = new Date(o.createdAt).toISOString();
      if (iso > existing.lastOrderAt) existing.lastOrderAt = iso;
      existing.orderTypeCounts.set(
        o.orderType,
        (existing.orderTypeCounts.get(o.orderType) || 0) + 1
      );
      if (existing.name === 'Walk-in Guest' && nameKey !== 'Walk-in Guest') existing.name = nameKey;
      customerFavMap.set(key, existing);
    }

    for (const line of allOrderItems) {
      if (!nonCancelledOrderIds.has(line.orderId) || line.kitchenStatus === 'cancelled') continue;
      const ord = orderById.get(line.orderId);
      if (!ord) continue;
      const qty = Math.max(1, Number(line.quantity) || 1);
      const rev = Number(line.lineTotalInr) || 0;
      totalItemsSold += qty;

      const dateKey = new Date(ord.createdAt).toISOString().slice(0, 10);
      dailyItemsMap.set(dateKey, (dailyItemsMap.get(dateKey) || 0) + qty);

      const category =
        (line.menuItemId && menuCatById.get(line.menuItemId)) ||
        menuCatByName.get(line.itemName.trim().toLowerCase()) ||
        'Other';

      const dCur = dishMap.get(line.itemName) || {
        name: line.itemName,
        category,
        quantity: 0,
        revenueInr: 0,
        orderIds: new Set<number>(),
      };
      dCur.quantity += qty;
      dCur.revenueInr = roundInr(dCur.revenueInr + rev);
      dCur.orderIds.add(line.orderId);
      dishMap.set(line.itemName, dCur);

      const cCur = categoryMap.get(category) || { category, quantity: 0, revenueInr: 0 };
      cCur.quantity += qty;
      cCur.revenueInr = roundInr(cCur.revenueInr + rev);
      categoryMap.set(category, cCur);

      // Track customer's favorite dishes
      const phoneKey = String(ord.customerPhone || '').replace(/\D/g, '').slice(-10);
      const nameKey = String(ord.customerName || '').trim() || 'Walk-in Guest';
      const custKey = phoneKey || `name:${nameKey.toLowerCase()}`;
      const custRec = customerFavMap.get(custKey);
      if (custRec) {
        custRec.dishCounts.set(line.itemName, (custRec.dishCounts.get(line.itemName) || 0) + qty);
      }
    }

    const totalRevenueInr = roundInr(nonCancelledOrders.reduce((s, o) => s + (o.totalInr || 0), 0));
    const collectedRevenueInr = roundInr(scopedPayments.reduce((s, p) => s + (p.amountInr || 0), 0));
    const completedOrders = scopedOrders.filter((o) => o.status === 'completed').length;
    const cancelledOrders = scopedOrders.filter((o) => o.status === 'cancelled').length;
    const activeOrders = Math.max(0, scopedOrders.length - completedOrders - cancelledOrders);
    const avgOrderValueInr =
      nonCancelledOrders.length > 0 ? roundInr(totalRevenueInr / nonCancelledOrders.length) : 0;
    const cancellationRatePercent =
      scopedOrders.length > 0 ? Math.round((cancelledOrders / scopedOrders.length) * 1000) / 10 : 0;

    // Daily breakdown
    const dailyMap = new Map<
      string,
      {
        date: string;
        orders: number;
        completedOrders: number;
        cancelledOrders: number;
        revenueInr: number;
        customerKeys: Set<string>;
      }
    >();
    for (const o of scopedOrders) {
      const dateKey = new Date(o.createdAt).toISOString().slice(0, 10);
      const cur = dailyMap.get(dateKey) || {
        date: dateKey,
        orders: 0,
        completedOrders: 0,
        cancelledOrders: 0,
        revenueInr: 0,
        customerKeys: new Set<string>(),
      };
      cur.orders += 1;
      if (o.status === 'completed') cur.completedOrders += 1;
      if (o.status === 'cancelled') {
        cur.cancelledOrders += 1;
      } else {
        cur.revenueInr = roundInr(cur.revenueInr + (o.totalInr || 0));
        const ck =
          String(o.customerPhone || '').replace(/\D/g, '').slice(-10) ||
          String(o.customerName || 'guest').toLowerCase();
        cur.customerKeys.add(ck);
      }
      dailyMap.set(dateKey, cur);
    }

    const dailyBreakdown = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        const validOrders = d.orders - d.cancelledOrders;
        return {
          date: d.date,
          orders: d.orders,
          completedOrders: d.completedOrders,
          cancelledOrders: d.cancelledOrders,
          revenueInr: d.revenueInr,
          itemsSold: dailyItemsMap.get(d.date) || 0,
          uniqueCustomers: d.customerKeys.size,
          avgOrderValueInr: validOrders > 0 ? roundInr(d.revenueInr / validOrders) : 0,
        };
      });

    // Always full 24-hour distribution (12 AM -> 11 PM)
    const hourlyBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label:
        hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`,
      shortLabel: hour === 0 ? '12a' : hour < 12 ? `${hour}a` : hour === 12 ? '12p' : `${hour - 12}p`,
      orders: 0,
      revenueInr: 0,
    }));

    // Determine which weekdays fall inside the selected date range
    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const activeWeekdays = new Set<number>();
    let isPartialWeek = false;
    if (rangeStart && rangeEnd) {
      const spanDays = Math.floor((rangeEnd.getTime() - rangeStart.getTime()) / 86_400_000) + 1;
      isPartialWeek = spanDays < 7;
      const cursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), rangeStart.getDate());
      const endDay = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), rangeEnd.getDate());
      let steps = 0;
      while (cursor <= endDay && steps < 7) {
        activeWeekdays.add(cursor.getDay());
        cursor.setDate(cursor.getDate() + 1);
        steps += 1;
      }
    } else {
      for (let d = 0; d < 7; d += 1) activeWeekdays.add(d);
    }

    const weekdayBuckets = weekdayNames.map((day, idx) => ({
      day,
      orders: 0,
      revenueInr: 0,
      inRange: activeWeekdays.has(idx),
    }));

    for (const o of nonCancelledOrders) {
      const dt = new Date(o.createdAt);
      const hr = dt.getHours();
      hourlyBuckets[hr].orders += 1;
      hourlyBuckets[hr].revenueInr = roundInr(hourlyBuckets[hr].revenueInr + (o.totalInr || 0));
      const wd = dt.getDay();
      weekdayBuckets[wd].orders += 1;
      weekdayBuckets[wd].revenueInr = roundInr(weekdayBuckets[wd].revenueInr + (o.totalInr || 0));
    }

    const peakHourObj = [...hourlyBuckets].sort((a, b) => b.orders - a.orders)[0];
    const peakDayObj = [...weekdayBuckets].sort((a, b) => b.revenueInr - a.revenueInr)[0];

    // Dishes ranked
    const totalDishRevenue = Array.from(dishMap.values()).reduce((s, d) => s + d.revenueInr, 0);
    const topDishes = Array.from(dishMap.values())
      .map((d) => ({
        name: d.name,
        category: d.category,
        quantity: d.quantity,
        revenueInr: d.revenueInr,
        ordersCount: d.orderIds.size,
        avgPriceInr: d.quantity > 0 ? roundInr(d.revenueInr / d.quantity) : 0,
        sharePercent: totalDishRevenue > 0 ? Math.round((d.revenueInr / totalDishRevenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenueInr - a.revenueInr);

    const categoryBreakdown = Array.from(categoryMap.values())
      .map((c) => ({
        ...c,
        sharePercent: totalDishRevenue > 0 ? Math.round((c.revenueInr / totalDishRevenue) * 100) : 0,
      }))
      .sort((a, b) => b.revenueInr - a.revenueInr);

    // Order type breakdown (exclude delivery / online_order)
    const orderTypeMap = new Map<string, { type: string; count: number; revenueInr: number }>();
    for (const o of nonCancelledOrders) {
      if (o.orderType === 'delivery' || o.orderType === 'online_order') continue;
      const label = o.orderType.replace(/_/g, ' ');
      const prev = orderTypeMap.get(label) || { type: label, count: 0, revenueInr: 0 };
      prev.count += 1;
      prev.revenueInr = roundInr(prev.revenueInr + (o.totalInr || 0));
      orderTypeMap.set(label, prev);
    }
    const orderTypeBreakdown = Array.from(orderTypeMap.values())
      .map((v) => ({
        ...v,
        sharePercent: totalRevenueInr > 0 ? Math.round((v.revenueInr / totalRevenueInr) * 100) : 0,
      }))
      .sort((a, b) => b.revenueInr - a.revenueInr);

    // Detailed Channel Breakdown for "More" tab (QR Code, Waiter, Counter / POS only)
    type ChannelKey = 'qr_code' | 'waiter' | 'counter';
    const channelMeta: Record<ChannelKey, string> = {
      qr_code: 'QR Code Orders',
      waiter: 'Waiter Orders',
      counter: 'Counter / POS',
    };
    const classifyChannel = (o: (typeof scopedOrders)[number]): ChannelKey | null => {
      if (o.orderType === 'qr_table') return 'qr_code';
      if (o.orderType === 'delivery' || o.orderType === 'online_order') return null;
      if (o.assignedWaiterId != null && o.assignedWaiterId > 0) return 'waiter';
      return 'counter';
    };
    const channelStats = new Map<
      ChannelKey,
      {
        key: ChannelKey;
        label: string;
        totalOrders: number;
        completedCount: number;
        cancelledCount: number;
        revenueInr: number;
      }
    >();
    (['qr_code', 'waiter', 'counter'] as ChannelKey[]).forEach((key) => {
      channelStats.set(key, {
        key,
        label: channelMeta[key],
        totalOrders: 0,
        completedCount: 0,
        cancelledCount: 0,
        revenueInr: 0,
      });
    });

    const cancelByTypeMap = new Map<
      string,
      { type: string; totalOrders: number; cancelledOrders: number; revenueInr: number }
    >();
    let totalDiscountInr = 0;
    let discountedOrdersCount = 0;
    let totalTaxInr = 0;
    let totalServiceChargeInr = 0;
    let totalDeliveryChargeInr = 0;
    const couponMap = new Map<string, { code: string; uses: number; totalDiscountInr: number }>();

    for (const o of scopedOrders) {
      const chKey = classifyChannel(o);
      if (chKey) {
        const ch = channelStats.get(chKey)!;
        ch.totalOrders += 1;
        if (o.status === 'completed') ch.completedCount += 1;
        if (o.status === 'cancelled') {
          ch.cancelledCount += 1;
        } else {
          ch.revenueInr = roundInr(ch.revenueInr + (o.totalInr || 0));
        }
      }
      if (o.status !== 'cancelled') {
        totalDiscountInr = roundInr(totalDiscountInr + (o.discountInr || 0));
        if ((o.discountInr || 0) > 0) discountedOrdersCount += 1;
        totalTaxInr = roundInr(totalTaxInr + (o.taxInr || 0));
        totalServiceChargeInr = roundInr(totalServiceChargeInr + (o.serviceChargeInr || 0));
        totalDeliveryChargeInr = roundInr(totalDeliveryChargeInr + (o.deliveryChargeInr || 0));
        const code = String(o.couponCode || '').trim().toUpperCase();
        if (code && (o.discountInr || 0) > 0) {
          const prevC = couponMap.get(code) || { code, uses: 0, totalDiscountInr: 0 };
          prevC.uses += 1;
          prevC.totalDiscountInr = roundInr(prevC.totalDiscountInr + (o.discountInr || 0));
          couponMap.set(code, prevC);
        }
      }

      if (o.orderType !== 'delivery' && o.orderType !== 'online_order') {
        const rawLabel = o.orderType.replace(/_/g, ' ');
        const ct = cancelByTypeMap.get(rawLabel) || {
          type: rawLabel,
          totalOrders: 0,
          cancelledOrders: 0,
          revenueInr: 0,
        };
        ct.totalOrders += 1;
        if (o.status === 'cancelled') {
          ct.cancelledOrders += 1;
        } else {
          ct.revenueInr = roundInr(ct.revenueInr + (o.totalInr || 0));
        }
        cancelByTypeMap.set(rawLabel, ct);
      }
    }

    const channelBreakdown = Array.from(channelStats.values()).map((c) => {
      const validOrders = Math.max(0, c.totalOrders - c.cancelledCount);
      return {
        key: c.key,
        label: c.label,
        totalOrders: c.totalOrders,
        completedCount: c.completedCount,
        cancelledCount: c.cancelledCount,
        cancellationRatePercent:
          c.totalOrders > 0 ? Math.round((c.cancelledCount / c.totalOrders) * 1000) / 10 : 0,
        revenueInr: c.revenueInr,
        sharePercent: totalRevenueInr > 0 ? Math.round((c.revenueInr / totalRevenueInr) * 100) : 0,
        avgOrderValueInr: validOrders > 0 ? roundInr(c.revenueInr / validOrders) : 0,
      };
    });

    const cancellationByChannel = Array.from(cancelByTypeMap.values())
      .map((c) => ({
        ...c,
        cancellationRatePercent:
          c.totalOrders > 0 ? Math.round((c.cancelledOrders / c.totalOrders) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.cancellationRatePercent - a.cancellationRatePercent);

    // ALL coupons (no slice cap)
    const topCoupons = Array.from(couponMap.values()).sort(
      (a, b) => b.totalDiscountInr - a.totalDiscountInr
    );

    // Payment method breakdown (exclude ONLINE)
    const payMap = new Map<string, { method: string; count: number; amountInr: number }>();
    for (const p of scopedPayments) {
      const method = String(p.method || 'other').toUpperCase();
      if (method === 'ONLINE') continue;
      const prev = payMap.get(method) || { method, count: 0, amountInr: 0 };
      prev.count += 1;
      prev.amountInr = roundInr(prev.amountInr + (p.amountInr || 0));
      payMap.set(method, prev);
    }
    const filteredPaymentsTotal = Array.from(payMap.values()).reduce((s, v) => s + v.amountInr, 0);
    const paymentBreakdown = Array.from(payMap.values())
      .map((v) => ({
        ...v,
        sharePercent:
          filteredPaymentsTotal > 0 ? Math.round((v.amountInr / filteredPaymentsTotal) * 100) : 0,
      }))
      .sort((a, b) => b.amountInr - a.amountInr);

    // Customer Favorites list (ALL customers, with top 3 favorite dishes each)
    const customerFavorites = Array.from(customerFavMap.values())
      .map((c) => {
        const sortedDishes = Array.from(c.dishCounts.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 3);
        const topDish = sortedDishes[0];

        let favoriteOrderType = '—';
        let maxTypeCount = 0;
        for (const [type, cnt] of c.orderTypeCounts.entries()) {
          if (type === 'delivery' || type === 'online_order') continue;
          if (cnt > maxTypeCount) {
            favoriteOrderType = type.replace(/_/g, ' ');
            maxTypeCount = cnt;
          }
        }
        return {
          name: c.name,
          phone: c.phone,
          ordersCount: c.ordersCount,
          totalSpentInr: c.totalSpentInr,
          avgOrderValueInr: c.ordersCount > 0 ? roundInr(c.totalSpentInr / c.ordersCount) : 0,
          favoriteDish: topDish?.name || '—',
          favoriteDishCount: topDish?.count || 0,
          topDishes: sortedDishes,
          favoriteOrderType,
          lastOrderAt: c.lastOrderAt,
        };
      })
      .sort((a, b) => b.totalSpentInr - a.totalSpentInr);

    const uniqueCustomers = customerFavMap.size;
    const repeatCustomers = Array.from(customerFavMap.values()).filter((c) => c.ordersCount > 1).length;

    // Table performance WITH Area/Zone & Top Selling Area breakdown
    const tableMap = new Map<
      string,
      { tableNumber: string; zone: string; ordersCount: number; revenueInr: number }
    >();
    const areaMap = new Map<
      string,
      { area: string; kind: 'zone' | 'service'; ordersCount: number; revenueInr: number }
    >();

    for (const o of nonCancelledOrders) {
      const meta = o.tableId ? tableMetaById.get(o.tableId) : null;
      const resolvedTable = meta?.tableNumber || String(o.customTableLabel || '').trim();
      const resolvedZone =
        meta?.zone ||
        String(o.customZoneName || '').trim() ||
        (resolvedTable ? 'Main Hall' : '');

      if (resolvedTable) {
        const key = `${resolvedZone}::${resolvedTable}`;
        const prev = tableMap.get(key) || {
          tableNumber: resolvedTable,
          zone: resolvedZone,
          ordersCount: 0,
          revenueInr: 0,
        };
        prev.ordersCount += 1;
        prev.revenueInr = roundInr(prev.revenueInr + (o.totalInr || 0));
        tableMap.set(key, prev);

        const prevArea = areaMap.get(resolvedZone) || {
          area: resolvedZone,
          kind: 'zone' as const,
          ordersCount: 0,
          revenueInr: 0,
        };
        prevArea.ordersCount += 1;
        prevArea.revenueInr = roundInr(prevArea.revenueInr + (o.totalInr || 0));
        areaMap.set(resolvedZone, prevArea);
      } else if (o.orderType !== 'delivery' && o.orderType !== 'online_order') {
        const svcArea = 'Takeaway Counter';
        const prevArea = areaMap.get(svcArea) || {
          area: svcArea,
          kind: 'service' as const,
          ordersCount: 0,
          revenueInr: 0,
        };
        prevArea.ordersCount += 1;
        prevArea.revenueInr = roundInr(prevArea.revenueInr + (o.totalInr || 0));
        areaMap.set(svcArea, prevArea);
      }
    }

    const tablePerformance = Array.from(tableMap.values())
      .map((t) => ({
        ...t,
        qrScans: qrScansByTable.get(`${t.zone}::${t.tableNumber}`) || 0,
        avgOrderValueInr: t.ordersCount > 0 ? roundInr(t.revenueInr / t.ordersCount) : 0,
      }))
      .sort((a, b) => b.revenueInr - a.revenueInr)
      .slice(0, 30);

    const totalAreaRevenue = Array.from(areaMap.values()).reduce((s, a) => s + a.revenueInr, 0);
    const areaBreakdown = Array.from(areaMap.values())
      .map((a) => ({
        ...a,
        tableCount: a.kind === 'zone' ? tableCountByZone.get(a.area) || 0 : 0,
        qrScans: a.kind === 'zone' ? qrScansByZone.get(a.area) || 0 : 0,
        sharePercent: totalAreaRevenue > 0 ? Math.round((a.revenueInr / totalAreaRevenue) * 100) : 0,
        avgOrderValueInr: a.ordersCount > 0 ? roundInr(a.revenueInr / a.ordersCount) : 0,
      }))
      .sort((a, b) => b.revenueInr - a.revenueInr);

    const qrScansCount = scopedQrScans.length;
    const qrChannelRow = channelStats.get('qr_code')!;
    const qrOrdersCount = qrChannelRow.totalOrders;
    const qrConversionRatePercent =
      qrScansCount > 0 ? Math.min(100, Math.round((qrOrdersCount / qrScansCount) * 100)) : 0;

    const topArea = areaBreakdown[0];
    const topPayment = paymentBreakdown[0];

    res.json({
      summary: {
        totalRevenueInr,
        collectedRevenueInr,
        totalOrders: scopedOrders.length,
        completedOrders,
        activeOrders,
        cancelledOrders,
        cancellationRatePercent,
        avgOrderValueInr,
        qrScansCount,
        qrOrdersCount,
        qrConversionRatePercent,
        totalItemsSold,
        uniqueCustomers,
        repeatCustomers,
        repeatRatePercent:
          uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 100) : 0,
        peakHourLabel: peakHourObj && peakHourObj.orders > 0 ? peakHourObj.label : '—',
        peakHourOrders: peakHourObj?.orders || 0,
        peakDayLabel: peakDayObj && peakDayObj.revenueInr > 0 ? peakDayObj.day : '—',
        topDishName: topDishes[0]?.name || '—',
        topDishQty: topDishes[0]?.quantity || 0,
        topAreaName: topArea?.area || '—',
        topAreaRevenueInr: topArea?.revenueInr || 0,
        topPaymentMethod: topPayment?.method || '—',
        topPaymentAmountInr: topPayment?.amountInr || 0,
        topPaymentSharePercent: topPayment?.sharePercent || 0,
        isPartialWeek,
      },
      dailyBreakdown,
      hourlyDistribution: hourlyBuckets,
      weekdayDistribution: weekdayBuckets,
      topDishes,
      categoryBreakdown,
      orderTypeBreakdown,
      paymentBreakdown,
      customerFavorites,
      tablePerformance,
      areaBreakdown,
      channelBreakdown,
      cancellationByChannel,
      couponSummary: {
        totalDiscountInr,
        discountedOrdersCount,
        topCoupons,
      },
      taxAndCharges: {
        taxInr: totalTaxInr,
        serviceChargeInr: totalServiceChargeInr,
        deliveryChargeInr: totalDeliveryChargeInr,
      },
    });
  } catch (error) {
    console.error('Analytics aggregation failed:', error);
    res.status(500).json({ error: 'Failed to load analytics report.' });
  }
});

// ---------- CA / GST FILING REPORT ENDPOINT ----------

managementRouter.get(
  '/analytics/gst-report',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const branchId = req.query.branchId ? Number(req.query.branchId) : null;
      const { start: rangeStart, end: rangeEnd } = parseQueryDateBounds({
        startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
        endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
        range: typeof req.query.range === 'string' ? req.query.range : undefined,
        days: typeof req.query.days === 'string' ? req.query.days : undefined,
      });

      const [[tenantRow], tenantBranches, allOrders, allPayments] = await Promise.all([
        db.select().from(tenants).where(eq(tenants.id, tenantId)),
        db.select().from(branches).where(eq(branches.tenantId, tenantId)),
        db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)),
        db.select().from(payments).where(eq(payments.tenantId, tenantId)),
      ]);

      const selectedBranch =
        branchId && Number.isFinite(branchId)
          ? tenantBranches.find((b) => b.id === branchId) || null
          : null;

      const filterBranch = <T extends { branchId: number }>(rows: T[]) =>
        branchId && Number.isFinite(branchId) ? rows.filter((r) => r.branchId === branchId) : rows;

      const scopedOrders = filterBranch(allOrders).filter((o) =>
        isWithinDateBounds(o.createdAt, rangeStart, rangeEnd)
      );
      const scopedPayments = filterBranch(allPayments).filter(
        (p) => p.status === 'completed' && isWithinDateBounds(p.createdAt, rangeStart, rangeEnd)
      );

      const payMethodsByOrder = new Map<number, Set<string>>();
      const paySummaryMap = new Map<string, { method: string; count: number; amountInr: number }>();
      let totalCollectedPaymentsInr = 0;

      for (const p of scopedPayments) {
        const method = String(p.method || 'OTHER').toUpperCase();
        const amt = roundInr(Number(p.amountInr) || 0);
        totalCollectedPaymentsInr = roundInr(totalCollectedPaymentsInr + amt);

        const prev = paySummaryMap.get(method) || { method, count: 0, amountInr: 0 };
        prev.count += 1;
        prev.amountInr = roundInr(prev.amountInr + amt);
        paySummaryMap.set(method, prev);

        if (p.orderId) {
          const set = payMethodsByOrder.get(p.orderId) || new Set<string>();
          set.add(method);
          payMethodsByOrder.set(p.orderId, set);
        }
      }

      let grossSalesInr = 0;
      let totalDiscountInr = 0;
      let taxableValueInr = 0;
      let totalTaxInr = 0;
      let cgstInr = 0;
      let sgstInr = 0;
      let otherChargesInr = 0;
      let netInvoiceTotalInr = 0;
      let completedInvoices = 0;
      let cancelledValueInr = 0;

      const dailyMap = new Map<
        string,
        {
          date: string;
          invoiceCount: number;
          taxableValueInr: number;
          cgstInr: number;
          sgstInr: number;
          totalTaxInr: number;
          invoiceTotalInr: number;
        }
      >();
      const slabMap = new Map<
        number,
        {
          ratePercent: number;
          invoiceCount: number;
          taxableValueInr: number;
          cgstInr: number;
          sgstInr: number;
          totalTaxInr: number;
          invoiceTotalInr: number;
        }
      >();

      const invoiceRegister: Array<{
        invoiceNumber: string;
        date: string;
        createdAt: string;
        orderType: string;
        customerName: string;
        customerPhone: string;
        status: string;
        paymentStatus: string;
        paymentMethod: string;
        subtotalInr: number;
        discountInr: number;
        couponCode: string;
        taxableValueInr: number;
        effectiveTaxRatePercent: number;
        cgstInr: number;
        sgstInr: number;
        totalTaxInr: number;
        otherChargesInr: number;
        totalInr: number;
      }> = [];

      const cancelledRegister: Array<{
        invoiceNumber: string;
        date: string;
        orderType: string;
        customerName: string;
        totalInr: number;
      }> = [];

      const STANDARD_SLABS = [0, 5, 12, 18, 28];
      const snapRateSlab = (rawRate: number): number => {
        if (rawRate <= 0.1) return 0;
        let closest = STANDARD_SLABS[0];
        let minDiff = Math.abs(rawRate - closest);
        for (const s of STANDARD_SLABS) {
          const diff = Math.abs(rawRate - s);
          if (diff < minDiff) {
            minDiff = diff;
            closest = s;
          }
        }
        return minDiff <= 0.75 ? closest : Math.round(rawRate * 10) / 10;
      };

      const taxInclusive = Boolean(tenantRow?.socialLinksJson?.taxInclusive);

      for (const o of scopedOrders) {
        const createdIso = new Date(o.createdAt).toISOString();
        const dateKey = createdIso.slice(0, 10);
        const orderTypeLabel = o.orderType.replace(/_/g, ' ');

        if (o.status === 'cancelled') {
          cancelledValueInr = roundInr(cancelledValueInr + (Number(o.totalInr) || 0));
          cancelledRegister.push({
            invoiceNumber: o.orderNumber,
            date: dateKey,
            orderType: orderTypeLabel,
            customerName: o.customerName || 'Walk-in Guest',
            totalInr: roundInr(Number(o.totalInr) || 0),
          });
          continue;
        }

        if (o.status === 'completed') completedInvoices += 1;

        const subtotal = roundInr(Number(o.subtotalInr) || 0);
        const discount = roundInr(Number(o.discountInr) || 0);
        const tax = roundInr(Number(o.taxInr) || 0);
        const other = roundInr(
          (Number(o.serviceChargeInr) || 0) + (Number(o.deliveryChargeInr) || 0)
        );
        const total = roundInr(Number(o.totalInr) || 0);

        const baseAfterDiscount = Math.max(0, roundInr(subtotal - discount));
        const taxable =
          taxInclusive && tax > 0 ? Math.max(0, roundInr(baseAfterDiscount - tax)) : baseAfterDiscount;
        const rowCgst = roundInr(tax / 2);
        const rowSgst = roundInr(tax - rowCgst);
        const rawRate = taxable > 0 ? (tax / taxable) * 100 : 0;
        const rateSlab = snapRateSlab(rawRate);

        grossSalesInr = roundInr(grossSalesInr + subtotal);
        totalDiscountInr = roundInr(totalDiscountInr + discount);
        taxableValueInr = roundInr(taxableValueInr + taxable);
        totalTaxInr = roundInr(totalTaxInr + tax);
        cgstInr = roundInr(cgstInr + rowCgst);
        sgstInr = roundInr(sgstInr + rowSgst);
        otherChargesInr = roundInr(otherChargesInr + other);
        netInvoiceTotalInr = roundInr(netInvoiceTotalInr + total);

        const dCur = dailyMap.get(dateKey) || {
          date: dateKey,
          invoiceCount: 0,
          taxableValueInr: 0,
          cgstInr: 0,
          sgstInr: 0,
          totalTaxInr: 0,
          invoiceTotalInr: 0,
        };
        dCur.invoiceCount += 1;
        dCur.taxableValueInr = roundInr(dCur.taxableValueInr + taxable);
        dCur.cgstInr = roundInr(dCur.cgstInr + rowCgst);
        dCur.sgstInr = roundInr(dCur.sgstInr + rowSgst);
        dCur.totalTaxInr = roundInr(dCur.totalTaxInr + tax);
        dCur.invoiceTotalInr = roundInr(dCur.invoiceTotalInr + total);
        dailyMap.set(dateKey, dCur);

        const sCur = slabMap.get(rateSlab) || {
          ratePercent: rateSlab,
          invoiceCount: 0,
          taxableValueInr: 0,
          cgstInr: 0,
          sgstInr: 0,
          totalTaxInr: 0,
          invoiceTotalInr: 0,
        };
        sCur.invoiceCount += 1;
        sCur.taxableValueInr = roundInr(sCur.taxableValueInr + taxable);
        sCur.cgstInr = roundInr(sCur.cgstInr + rowCgst);
        sCur.sgstInr = roundInr(sCur.sgstInr + rowSgst);
        sCur.totalTaxInr = roundInr(sCur.totalTaxInr + tax);
        sCur.invoiceTotalInr = roundInr(sCur.invoiceTotalInr + total);
        slabMap.set(rateSlab, sCur);

        const methods = payMethodsByOrder.get(o.id);
        invoiceRegister.push({
          invoiceNumber: o.orderNumber,
          date: dateKey,
          createdAt: createdIso,
          orderType: orderTypeLabel,
          customerName: o.customerName || 'Walk-in Guest',
          customerPhone: o.customerPhone || '',
          status: o.status,
          paymentStatus: o.paymentStatus,
          paymentMethod: methods && methods.size > 0 ? Array.from(methods).join(' + ') : '—',
          subtotalInr: subtotal,
          discountInr: discount,
          couponCode: o.couponCode || '',
          taxableValueInr: taxable,
          effectiveTaxRatePercent: rateSlab,
          cgstInr: rowCgst,
          sgstInr: rowSgst,
          totalTaxInr: tax,
          otherChargesInr: other,
          totalInr: total,
        });
      }

      const startIso = rangeStart
        ? rangeStart.toISOString().slice(0, 10)
        : invoiceRegister.length > 0
        ? invoiceRegister[invoiceRegister.length - 1].date
        : '';
      const endIso = rangeEnd
        ? rangeEnd.toISOString().slice(0, 10)
        : invoiceRegister.length > 0
        ? invoiceRegister[0].date
        : '';

      res.json({
        business: {
          name: tenantRow?.name || 'Restaurant',
          gstin: String(tenantRow?.gstin || '').trim(),
          phone: String(selectedBranch?.phone || tenantRow?.phone || '').trim(),
          email: String(tenantRow?.email || '').trim(),
          address: String(selectedBranch?.address || tenantRow?.address || '').trim(),
          branchName: selectedBranch?.name || 'All Branches',
          taxRatePercent: Number(tenantRow?.taxRatePercent ?? 0),
          taxInclusive,
          sacCode: '996331',
        },
        period: {
          startDate: startIso,
          endDate: endIso,
          generatedAt: new Date().toISOString(),
        },
        summary: {
          totalInvoices: invoiceRegister.length,
          completedInvoices,
          cancelledInvoices: cancelledRegister.length,
          cancelledValueInr,
          grossSalesInr,
          totalDiscountInr,
          taxableValueInr,
          totalTaxInr,
          cgstInr,
          sgstInr,
          otherChargesInr,
          netInvoiceTotalInr,
          totalCollectedPaymentsInr,
        },
        paymentSummary: Array.from(paySummaryMap.values()).sort((a, b) => b.amountInr - a.amountInr),
        taxSlabBreakdown: Array.from(slabMap.values()).sort((a, b) => a.ratePercent - b.ratePercent),
        dailySummary: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
        invoiceRegister: invoiceRegister.slice(0, 5000),
        cancelledRegister: cancelledRegister.slice(0, 1000),
      });
    } catch (error) {
      console.error('GST/CA report generation failed:', error);
      res.status(500).json({ error: 'Failed to generate GST / CA filing report.' });
    }
  }
);

// ---------- MENU CATALOG, LIVE AVAILABILITY & RECIPES ----------

managementRouter.get('/menu', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const [categories, items, allRecipes, invItems] = await Promise.all([
      db.select().from(menuCategories).where(eq(menuCategories.tenantId, tenantId)).orderBy(menuCategories.sortOrder),
      db.select().from(menuItems).where(eq(menuItems.tenantId, tenantId)).orderBy(menuItems.sortOrder),
      db.select().from(recipes).where(eq(recipes.tenantId, tenantId)),
      db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)),
    ]);

    const invMap = new Map(invItems.map((i) => [i.id, i]));

    const enrichedItems = items.map((item) => {
      const itemRecipes = allRecipes
        .filter((r) => r.menuItemId === item.id)
        .map((r) => {
          const inv = invMap.get(r.inventoryItemId);
          return {
            ...r,
            ingredientName: inv?.name || 'Ingredient',
            unit: inv?.unit || 'unit',
            unitCostInr: inv?.unitCostInr || 0,
          };
        });
      const costing = calculateRecipeFoodCostPercent(item.priceInr, itemRecipes);
      return {
        ...item,
        recipes: itemRecipes,
        ingredientCostInr: costing.ingredientCostInr,
        foodCostPercent: costing.foodCostPercent,
      };
    });

    res.json({ categories, items: enrichedItems });
  } catch (error) {
    console.error('Get menu failed:', error);
    res.status(500).json({ error: 'Failed to load menu catalog.' });
  }
});

managementRouter.post('/menu/categories', requirePermission('menu:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      name: z.string().trim().min(1).max(80),
      description: z.string().trim().max(240).optional(),
      menuPeriod: z.enum(['all_day', 'breakfast', 'lunch', 'dinner', 'seasonal']).default('all_day'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category data.' });

    const [created] = await db
      .insert(menuCategories)
      .values({
        tenantId,
        name: parsed.data.name,
        description: parsed.data.description || '',
        menuPeriod: parsed.data.menuPeriod,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create category failed:', error);
    res.status(500).json({ error: 'Failed to create category.' });
  }
});

const menuVariantSchema = z.object({
  name: z.string().trim().min(1, 'Portion name is required.').max(80),
  priceDelta: z.number().finite('Invalid portion price.'),
  offerPrice: z.number().finite('Invalid portion offer price.').positive().nullable().optional(),
});

const menuAddonSchema = z.object({
  name: z.string().trim().min(1, 'Add-on name is required.').max(80),
  price: z.number().finite('Invalid add-on price.').min(0, 'Add-on price cannot be negative.'),
});

function validateAndNormalizeVariants(
  basePriceInr: number,
  variants: Array<{ name: string; priceDelta: number; offerPrice?: number | null }>
):
  | { ok: true; value: Array<{ name: string; priceDelta: number; offerPrice?: number | null }> }
  | { ok: false; error: string } {
  const seen = new Set<string>();
  const normalized: Array<{ name: string; priceDelta: number; offerPrice?: number | null }> = [];
  const safeBase = roundInr(basePriceInr);

  for (const v of variants) {
    const trimmedName = v.name.trim();
    const key = trimmedName.toLowerCase();
    if (seen.has(key)) {
      return {
        ok: false,
        error: `Duplicate portion name "${trimmedName}". Each price option must be unique.`,
      };
    }
    seen.add(key);
    const delta = roundInr(v.priceDelta);
    const sellingPrice = roundInr(safeBase + delta);
    if (sellingPrice <= 0) {
      return {
        ok: false,
        error: `Selling price for "${trimmedName}" must be greater than ₹0.`,
      };
    }
    let normalizedOffer: number | undefined;
    if (typeof v.offerPrice === 'number' && Number.isFinite(v.offerPrice)) {
      const roundedOffer = roundInr(v.offerPrice);
      if (roundedOffer <= 0 || roundedOffer >= sellingPrice) {
        return {
          ok: false,
          error: `Offer price for "${trimmedName}" must be lower than ₹${sellingPrice}.`,
        };
      }
      normalizedOffer = roundedOffer;
    }
    normalized.push({
      name: trimmedName,
      priceDelta: delta,
      ...(normalizedOffer !== undefined ? { offerPrice: normalizedOffer } : {}),
    });
  }

  return { ok: true, value: normalized };
}

function validateAndNormalizeAddons(
  addons: Array<{ name: string; price: number }>
): { ok: true; value: Array<{ name: string; price: number }> } | { ok: false; error: string } {
  const seen = new Set<string>();
  const normalized: Array<{ name: string; price: number }> = [];

  for (const a of addons) {
    const trimmedName = a.name.trim();
    const key = trimmedName.toLowerCase();
    if (seen.has(key)) {
      return {
        ok: false,
        error: `Duplicate add-on name "${trimmedName}". Each add-on must be unique.`,
      };
    }
    seen.add(key);
    const safePrice = a.price === 0 ? 0 : roundInr(a.price);
    if (!Number.isFinite(safePrice) || safePrice < 0) {
      return {
        ok: false,
        error: `Add-on price for "${trimmedName}" cannot be negative.`,
      };
    }
    normalized.push({ name: trimmedName, price: safePrice });
  }

  return { ok: true, value: normalized };
}

managementRouter.post('/menu/items', requirePermission('menu:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      categoryId: z.number().int().positive(),
      name: z.string().trim().min(1).max(120),
      description: z.string().trim().max(500).optional(),
      priceInr: z.number().positive(),
      offerPriceInr: z.number().positive().nullable().optional(),
      dietaryType: z
        .enum(['veg', 'non_veg', 'vegan', 'egg'])
        .default('veg')
        .transform((v): 'veg' | 'non_veg' => (v === 'non_veg' || v === 'egg' ? 'non_veg' : 'veg')),
      allergensJson: z.array(z.string()).optional(),
      ingredientsSummary: z.string().trim().max(300).optional(),
      prepTimeMins: z.number().int().min(0).max(180).default(15),
      requiresCooking: z.boolean().default(true),
      isFeatured: z.boolean().default(false),
      isBestseller: z.boolean().default(false),
      variantsJson: z.array(menuVariantSchema).max(20).optional(),
      addonsJson: z.array(menuAddonSchema).max(20).optional(),
      imageUrl: z
        .string()
        .trim()
        .refine(isValidDishImageUrl, {
          message: 'Only JPG, PNG, or WEBP dish photos under 650 KB are supported.',
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid menu item fields.',
      });
    }

    const [ownedCategory] = await db
      .select({ id: menuCategories.id })
      .from(menuCategories)
      .where(
        and(
          eq(menuCategories.id, parsed.data.categoryId),
          eq(menuCategories.tenantId, tenantId)
        )
      )
      .limit(1);

    if (!ownedCategory) {
      return res.status(400).json({
        error: 'Please select a valid category from your restaurant account.',
      });
    }

    const normalizedPrice = roundInr(parsed.data.priceInr);
    let normalizedOfferPrice: number | null = null;
    if (parsed.data.offerPriceInr !== undefined && parsed.data.offerPriceInr !== null) {
      const roundedOffer = roundInr(parsed.data.offerPriceInr);
      if (roundedOffer <= 0 || roundedOffer >= normalizedPrice) {
        return res.status(400).json({
          error: `Offer price (₹${roundedOffer}) must be lower than base price (₹${normalizedPrice}).`,
        });
      }
      normalizedOfferPrice = roundedOffer;
    }

    let normalizedVariants: Array<{ name: string; priceDelta: number; offerPrice?: number | null }> = [];
    if (parsed.data.variantsJson && parsed.data.variantsJson.length > 0) {
      const variantCheck = validateAndNormalizeVariants(normalizedPrice, parsed.data.variantsJson);
      if ('error' in variantCheck) {
        return res.status(400).json({ error: variantCheck.error });
      }
      normalizedVariants = variantCheck.value;
    }

    let normalizedAddons: Array<{ name: string; price: number }> = [];
    if (parsed.data.addonsJson && parsed.data.addonsJson.length > 0) {
      const addonCheck = validateAndNormalizeAddons(parsed.data.addonsJson);
      if ('error' in addonCheck) {
        return res.status(400).json({ error: addonCheck.error });
      }
      normalizedAddons = addonCheck.value;
    }

    const featureCheck = await enforcePlanFeature(tenantId, 'menuCatalog');
    if (!featureCheck.ok) {
      return res.status(featureCheck.status).json({ error: featureCheck.error });
    }
    const existingMenuCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(menuItems)
      .where(eq(menuItems.tenantId, tenantId));
    const menuLimitCheck = await enforcePlanLimit({
      tenantId,
      limitKey: 'maxMenuItems',
      currentCount: existingMenuCountRows[0]?.count ?? 0,
      resourceLabel: 'menu items',
    });
    if (!menuLimitCheck.ok) {
      return res.status(menuLimitCheck.status).json({ error: menuLimitCheck.error });
    }

    const [created] = await db
      .insert(menuItems)
      .values({
        tenantId,
        categoryId: parsed.data.categoryId,
        name: parsed.data.name,
        description: parsed.data.description || '',
        priceInr: normalizedPrice,
        offerPriceInr: normalizedOfferPrice,
        dietaryType: parsed.data.dietaryType,
        allergensJson: parsed.data.allergensJson || [],
        ingredientsSummary: parsed.data.ingredientsSummary || '',
        prepTimeMins: parsed.data.requiresCooking ? Math.max(1, parsed.data.prepTimeMins) : 0,
        requiresCooking: parsed.data.requiresCooking,
        isFeatured: parsed.data.isFeatured,
        isBestseller: parsed.data.isBestseller,
        variantsJson: normalizedVariants,
        addonsJson: normalizedAddons,
        imageUrl: parsed.data.imageUrl || '',
        availabilityStatus: 'available',
      })
      .returning();

    emitTenantEvent(tenantId, 'menu:availability_updated', created);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create menu item failed:', error);
    res.status(500).json({ error: 'Failed to create menu item.' });
  }
});

// Live Edit, Availability, Photo & Price Update (broadcasts immediately to Customer QR Menu & POS!)
managementRouter.patch(
  '/menu/items/:id',
  requireAnyPermission(['menu:manage', 'menu:availability']),
  async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid menu item ID.' });
    }

    const schema = z.object({
      categoryId: z.number().int().positive().optional(),
      name: z.string().trim().min(1, 'Dish name is required').max(120).optional(),
      description: z.string().trim().max(500).optional(),
      dietaryType: z
        .enum(['veg', 'non_veg', 'vegan', 'egg'])
        .transform((v): 'veg' | 'non_veg' => (v === 'non_veg' || v === 'egg' ? 'non_veg' : 'veg'))
        .optional(),
      prepTimeMins: z.number().int().min(0).max(180).optional(),
      requiresCooking: z.boolean().optional(),
      availabilityStatus: z
        .enum(['available', 'temporarily_unavailable', 'out_of_stock', 'available_soon', 'hidden'])
        .optional(),
      priceInr: z.number().positive('Price must be greater than zero').optional(),
      offerPriceInr: z.number().positive('Offer price must be greater than zero').nullable().optional(),
      isFeatured: z.boolean().optional(),
      isBestseller: z.boolean().optional(),
      branchPricesJson: z.record(z.string(), z.number().positive()).optional(),
      variantsJson: z.array(menuVariantSchema).max(20).optional(),
      addonsJson: z.array(menuAddonSchema).max(20).optional(),
      imageUrl: z
        .string()
        .trim()
        .refine(isValidDishImageUrl, {
          message: 'Only JPG, PNG, or WEBP dish photos under 650 KB are supported.',
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid menu update.',
      });
    }

    const nonAvailabilityKeys = Object.keys(parsed.data).filter(
      (k) => k !== 'availabilityStatus' && parsed.data[k as keyof typeof parsed.data] !== undefined
    );
    if (
      nonAvailabilityKeys.length > 0 &&
      !userHasPermission(req.auth!.role, req.auth!.permissions, 'menu:manage')
    ) {
      return res.status(403).json({
        error: 'You can only update dish availability. Editing dish details requires Manage menu permission.',
      });
    }

    if (parsed.data.categoryId !== undefined) {
      const [ownedCategory] = await db
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .where(
          and(
            eq(menuCategories.id, parsed.data.categoryId),
            eq(menuCategories.tenantId, tenantId)
          )
        )
        .limit(1);
      if (!ownedCategory) {
        return res.status(400).json({
          error: 'Please select a valid category from your restaurant account.',
        });
      }
    }

    let existingPriceInr: number | undefined;
    if (
      (parsed.data.variantsJson !== undefined || parsed.data.offerPriceInr !== undefined) &&
      parsed.data.priceInr === undefined
    ) {
      const [existingItem] = await db
        .select({ priceInr: menuItems.priceInr })
        .from(menuItems)
        .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)))
        .limit(1);
      if (!existingItem) {
        return res.status(404).json({ error: 'Menu item not found.' });
      }
      existingPriceInr = existingItem.priceInr;
    }

    const effectiveBasePrice = roundInr(parsed.data.priceInr ?? existingPriceInr ?? 0);

    let normalizedOfferPrice: number | null | undefined;
    if (parsed.data.offerPriceInr !== undefined) {
      if (parsed.data.offerPriceInr === null) {
        normalizedOfferPrice = null;
      } else {
        const roundedOffer = roundInr(parsed.data.offerPriceInr);
        if (roundedOffer <= 0 || roundedOffer >= effectiveBasePrice) {
          return res.status(400).json({
            error: `Offer price (₹${roundedOffer}) must be lower than base price (₹${effectiveBasePrice}).`,
          });
        }
        normalizedOfferPrice = roundedOffer;
      }
    }

    let normalizedVariants:
      | Array<{ name: string; priceDelta: number; offerPrice?: number | null }>
      | undefined;
    if (parsed.data.variantsJson !== undefined) {
      const variantCheck = validateAndNormalizeVariants(effectiveBasePrice, parsed.data.variantsJson);
      if ('error' in variantCheck) {
        return res.status(400).json({ error: variantCheck.error });
      }
      normalizedVariants = variantCheck.value;
    }

    let normalizedAddons: Array<{ name: string; price: number }> | undefined;
    if (parsed.data.addonsJson !== undefined) {
      const addonCheck = validateAndNormalizeAddons(parsed.data.addonsJson);
      if ('error' in addonCheck) {
        return res.status(400).json({ error: addonCheck.error });
      }
      normalizedAddons = addonCheck.value;
    }

    const updatePayload = {
      ...parsed.data,
      ...(parsed.data.requiresCooking === false
        ? { prepTimeMins: 0 }
        : parsed.data.requiresCooking === true && parsed.data.prepTimeMins === 0
        ? { prepTimeMins: 15 }
        : {}),
      ...(parsed.data.priceInr !== undefined ? { priceInr: roundInr(parsed.data.priceInr) } : {}),
      ...(normalizedOfferPrice !== undefined ? { offerPriceInr: normalizedOfferPrice } : {}),
      ...(normalizedVariants !== undefined ? { variantsJson: normalizedVariants } : {}),
      ...(normalizedAddons !== undefined ? { addonsJson: normalizedAddons } : {}),
    };

    const [beforeItem] = await db
      .select({ name: menuItems.name, priceInr: menuItems.priceInr, offerPriceInr: menuItems.offerPriceInr })
      .from(menuItems)
      .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)))
      .limit(1);

    const [updated] = await db
      .update(menuItems)
      .set(updatePayload)
      .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Menu item not found.' });

    if (
      beforeItem &&
      (beforeItem.priceInr !== updated.priceInr || (beforeItem.offerPriceInr ?? null) !== (updated.offerPriceInr ?? null))
    ) {
      const priceParts: string[] = [];
      if (beforeItem.priceInr !== updated.priceInr) {
        priceParts.push(`price ₹${beforeItem.priceInr} → ₹${updated.priceInr}`);
      }
      if ((beforeItem.offerPriceInr ?? null) !== (updated.offerPriceInr ?? null)) {
        priceParts.push(`offer ${beforeItem.offerPriceInr != null ? `₹${beforeItem.offerPriceInr}` : 'none'} → ${updated.offerPriceInr != null ? `₹${updated.offerPriceInr}` : 'none'}`);
      }
      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'MENU_ITEM_PRICE_CHANGED',
        entityType: 'menu_item',
        entityId: updated.id,
        amountInr: roundInr(updated.priceInr - beforeItem.priceInr),
        req,
        meta: {
          itemName: updated.name,
          beforePrice: beforeItem.priceInr,
          afterPrice: updated.priceInr,
          beforeOfferPrice: beforeItem.offerPriceInr ?? null,
          afterOfferPrice: updated.offerPriceInr ?? null,
        },
        details: `Changed ${updated.name}: ${priceParts.join(' · ')}`,
      });
    }

    emitTenantEvent(tenantId, 'menu:availability_updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Update menu item failed:', error);
    res.status(500).json({ error: 'Failed to update menu item.' });
  }
});

// Delete a Menu Item cleanly (preserving historical order line items via set null)
managementRouter.delete('/menu/items/:id', requirePermission('menu:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid menu item ID.' });
    }

    const [deleted] = await db
      .delete(menuItems)
      .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)))
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: 'Menu item not found.' });
    }

    void recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'MENU_ITEM_DELETED',
      entityType: 'menu_item',
      entityId: deleted.id,
      amountInr: deleted.priceInr,
      req,
      meta: { itemName: deleted.name, priceInr: deleted.priceInr },
      details: `Deleted menu item "${deleted.name}" (₹${deleted.priceInr})`,
    });

    emitTenantEvent(tenantId, 'menu:availability_updated', { id: deleted.id, deleted: true });
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Delete menu item failed:', error);
    res.status(500).json({ error: 'Failed to delete menu item.' });
  }
});

// Rename or Enable/Disable an entire Menu Category (broadcasts live to POS & Guest QR Menu)
managementRouter.patch('/menu/categories/:id', requirePermission('menu:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }

    const schema = z
      .object({
        name: z.string().trim().min(1, 'Category name is required').max(80).optional(),
        isActive: z.boolean().optional(),
      })
      .refine((data) => data.name !== undefined || data.isActive !== undefined, {
        message: 'Provide a new category name or availability status.',
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid category update.',
      });
    }

    const [updated] = await db
      .update(menuCategories)
      .set(parsed.data)
      .where(and(eq(menuCategories.id, id), eq(menuCategories.tenantId, tenantId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    emitTenantEvent(tenantId, 'menu:availability_updated', {
      categoryId: updated.id,
      isActive: updated.isActive,
    });
    res.json(updated);
  } catch (error) {
    console.error('Update category failed:', error);
    res.status(500).json({ error: 'Failed to update category.' });
  }
});

// Delete a Menu Category and cascade-delete all dishes belonging to it
managementRouter.delete('/menu/categories/:id', requirePermission('menu:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }

    const [existingCat] = await db
      .select()
      .from(menuCategories)
      .where(and(eq(menuCategories.id, id), eq(menuCategories.tenantId, tenantId)))
      .limit(1);

    if (!existingCat) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const deletedDishes = await db
      .delete(menuItems)
      .where(and(eq(menuItems.categoryId, id), eq(menuItems.tenantId, tenantId)))
      .returning({ id: menuItems.id });

    await db
      .delete(menuCategories)
      .where(and(eq(menuCategories.id, id), eq(menuCategories.tenantId, tenantId)));

    emitTenantEvent(tenantId, 'menu:availability_updated', {
      categoryId: existingCat.id,
      deleted: true,
    });
    res.json({
      ok: true,
      id: existingCat.id,
      deletedItemsCount: deletedDishes.length,
    });
  } catch (error) {
    console.error('Delete category failed:', error);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

managementRouter.post('/menu/items/:id/recipes', requireAnyPermission(['menu:manage', 'kitchen:cook']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const menuItemId = Number(req.params.id);
    const schema = z.object({
      inventoryItemId: z.number().int().positive(),
      quantityRequired: z.number().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid recipe ingredient.' });

    const [created] = await db
      .insert(recipes)
      .values({
        tenantId,
        menuItemId,
        inventoryItemId: parsed.data.inventoryItemId,
        quantityRequired: parsed.data.quantityRequired,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Add recipe failed:', error);
    res.status(500).json({ error: 'Failed to save recipe mapping.' });
  }
});

// ---------- INVENTORY, SUPPLIERS & PURCHASE ORDERS ----------

managementRouter.get('/inventory', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;

    const [items, movements, supplierRows, poRows] = await Promise.all([
      db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)).orderBy(inventoryItems.name),
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.tenantId, tenantId))
        .orderBy(desc(stockMovements.createdAt))
        .limit(80),
      db.select().from(suppliers).where(eq(suppliers.tenantId, tenantId)).orderBy(suppliers.name),
      db
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.tenantId, tenantId))
        .orderBy(desc(purchaseOrders.createdAt)),
    ]);

    const scopedItems =
      branchId && Number.isFinite(branchId) ? items.filter((i) => i.branchId === branchId) : items;
    const scopedMovements =
      branchId && Number.isFinite(branchId) ? movements.filter((m) => m.branchId === branchId) : movements;
    const scopedPOs =
      branchId && Number.isFinite(branchId) ? poRows.filter((p) => p.branchId === branchId) : poRows;

    const totalValuationInr = roundInr(
      scopedItems.reduce((sum, i) => sum + i.currentStock * i.unitCostInr, 0)
    );

    res.json({
      items: scopedItems,
      movements: scopedMovements,
      suppliers: supplierRows,
      purchaseOrders: scopedPOs,
      summary: {
        totalSkus: scopedItems.length,
        lowStockCount: scopedItems.filter((i) => i.currentStock > 0 && i.currentStock <= i.minThreshold).length,
        outOfStockCount: scopedItems.filter((i) => i.currentStock <= 0).length,
        totalValuationInr,
      },
    });
  } catch (error) {
    console.error('Inventory load failed:', error);
    res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

managementRouter.post(
  '/inventory/items',
  requireAnyPermission(['menu:manage', 'kitchen:cook']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        branchId: z.number().int().positive(),
        name: z.string().trim().min(1).max(120),
        category: z.string().trim().min(1).max(60),
        unit: z.enum(['kg', 'g', 'L', 'ml', 'pcs', 'packets']),
        currentStock: z.number().min(0),
        minThreshold: z.number().min(0),
        unitCostInr: z.number().min(0),
        supplierId: z.number().int().positive().nullable().optional(),
        batchNumber: z.string().trim().max(40).optional(),
        expiryDate: z.string().trim().max(20).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid inventory item details.' });

      const [created] = await db
        .insert(inventoryItems)
        .values({
          tenantId,
          branchId: parsed.data.branchId,
          name: parsed.data.name,
          category: parsed.data.category,
          unit: parsed.data.unit,
          currentStock: parsed.data.currentStock,
          minThreshold: parsed.data.minThreshold,
          unitCostInr: parsed.data.unitCostInr,
          supplierId: parsed.data.supplierId ?? null,
          batchNumber: parsed.data.batchNumber || '',
          expiryDate: parsed.data.expiryDate || '',
        })
        .returning();

      await db.insert(stockMovements).values({
        tenantId,
        branchId: parsed.data.branchId,
        inventoryItemId: created.id,
        type: 'purchase',
        quantityDelta: parsed.data.currentStock,
        unitCostInr: parsed.data.unitCostInr,
        referenceNote: 'Initial stock onboarding',
        performedByName: req.auth!.fullName,
      });

      emitTenantEvent(tenantId, 'inventory:updated', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('Create inventory item failed:', error);
      res.status(500).json({ error: 'Failed to add inventory item.' });
    }
  }
);

// Auditable Stock Adjustment / Purchase Receive / Wastage
managementRouter.post(
  '/inventory/items/:id/adjust',
  requireAnyPermission(['menu:manage', 'kitchen:cook']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const id = Number(req.params.id);
      const schema = z.object({
        type: z.enum(['purchase', 'adjustment', 'wastage', 'transfer_in', 'transfer_out']),
        quantityDelta: z.number().refine((v) => v !== 0, 'Quantity change must be non-zero'),
        referenceNote: z.string().trim().min(2).max(240),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment.' });
      }

      const [existing] = await db
        .select()
        .from(inventoryItems)
        .where(and(eq(inventoryItems.id, id), eq(inventoryItems.tenantId, tenantId)));
      if (!existing) return res.status(404).json({ error: 'Inventory item not found.' });

      const signedDelta =
        parsed.data.type === 'wastage' || parsed.data.type === 'transfer_out'
          ? -Math.abs(parsed.data.quantityDelta)
          : parsed.data.type === 'purchase' || parsed.data.type === 'transfer_in'
          ? Math.abs(parsed.data.quantityDelta)
          : parsed.data.quantityDelta;

      const nextStock = roundInr(Math.max(0, existing.currentStock + signedDelta));

      const [updated] = await db
        .update(inventoryItems)
        .set({ currentStock: nextStock, updatedAt: new Date() })
        .where(eq(inventoryItems.id, id))
        .returning();

      await db.insert(stockMovements).values({
        tenantId,
        branchId: existing.branchId,
        inventoryItemId: existing.id,
        type: parsed.data.type,
        quantityDelta: signedDelta,
        unitCostInr: existing.unitCostInr,
        referenceNote: parsed.data.referenceNote,
        performedByName: req.auth!.fullName,
      });

      if (parsed.data.type !== 'purchase') {
        const valueImpact = roundInr(Math.abs(signedDelta) * (existing.unitCostInr || 0));
        void recordAuditLog({
          tenantId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          actorEmail: req.auth!.email,
          actorRole: req.auth!.role,
          action: parsed.data.type === 'wastage' ? 'STOCK_WASTAGE_LOGGED' : 'STOCK_ADJUSTED',
          entityType: 'inventory',
          entityId: existing.id,
          amountInr: valueImpact > 0 ? valueImpact : null,
          req,
          meta: {
            itemName: existing.name,
            type: parsed.data.type,
            unit: existing.unit,
            beforeStock: existing.currentStock,
            afterStock: nextStock,
            delta: signedDelta,
            reason: parsed.data.referenceNote,
          },
          details: `${parsed.data.type.replace(/_/g, ' ')} on ${existing.name}: ${existing.currentStock} → ${nextStock} ${existing.unit}${valueImpact > 0 ? ` (~₹${valueImpact})` : ''} — ${parsed.data.referenceNote}`,
        });
      }

      emitTenantEvent(tenantId, 'inventory:updated', updated);
      res.json(updated);
    } catch (error) {
      console.error('Stock adjustment failed:', error);
      res.status(500).json({ error: 'Failed to adjust stock.' });
    }
  }
);

managementRouter.post(
  '/inventory/purchase-orders/:id/receive',
  requireAnyPermission(['menu:manage', 'kitchen:cook']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const poId = Number(req.params.id);
      const [po] = await db
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.tenantId, tenantId)));
      if (!po) return res.status(404).json({ error: 'Purchase order not found.' });
      if (po.status === 'received') return res.status(400).json({ error: 'PO already received.' });

      for (const line of po.itemsJson || []) {
        const [inv] = await db
          .select()
          .from(inventoryItems)
          .where(and(eq(inventoryItems.id, line.inventoryItemId), eq(inventoryItems.tenantId, tenantId)));
        if (!inv) continue;

        await db
          .update(inventoryItems)
          .set({ currentStock: roundInr(inv.currentStock + line.quantity), updatedAt: new Date() })
          .where(eq(inventoryItems.id, inv.id));

        await db.insert(stockMovements).values({
          tenantId,
          branchId: po.branchId,
          inventoryItemId: inv.id,
          type: 'purchase',
          quantityDelta: line.quantity,
          unitCostInr: line.unitCostInr,
          referenceNote: `Received ${po.poNumber}`,
          performedByName: req.auth!.fullName,
        });
      }

      const [updatedPO] = await db
        .update(purchaseOrders)
        .set({ status: 'received', receivedAt: new Date() })
        .where(eq(purchaseOrders.id, poId))
        .returning();

      emitTenantEvent(tenantId, 'inventory:updated', { poId });
      res.json(updatedPO);
    } catch (error) {
      console.error('Receive PO failed:', error);
      res.status(500).json({ error: 'Failed to receive purchase order.' });
    }
  }
);

managementRouter.post('/inventory/suppliers', requireAnyPermission(['menu:manage', 'kitchen:cook']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      contactPerson: z.string().trim().max(100).default(''),
      phone: z.string().trim().min(6).max(30),
      email: z.string().trim().max(120).default(''),
      category: z.string().trim().max(80).default('Ingredients'),
      gstin: z.string().trim().max(30).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid supplier details.' });

    const [created] = await db
      .insert(suppliers)
      .values({ tenantId, ...parsed.data })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create supplier failed:', error);
    res.status(500).json({ error: 'Failed to add supplier.' });
  }
});

// ---------- FINANCIAL MANAGEMENT, EXPENSES & CASH REGISTER ----------

managementRouter.get('/financials', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;

    const [allOrders, allPayments, allExpenses, allShifts] = await Promise.all([
      db.select().from(orders).where(eq(orders.tenantId, tenantId)),
      db.select().from(payments).where(eq(payments.tenantId, tenantId)).orderBy(desc(payments.createdAt)),
      db.select().from(expenses).where(eq(expenses.tenantId, tenantId)).orderBy(desc(expenses.createdAt)),
      db
        .select()
        .from(cashRegisterShifts)
        .where(eq(cashRegisterShifts.tenantId, tenantId))
        .orderBy(desc(cashRegisterShifts.openedAt)),
    ]);

    const filterBranch = <T extends { branchId: number }>(rows: T[]) =>
      branchId && Number.isFinite(branchId) ? rows.filter((r) => r.branchId === branchId) : rows;

    const scopedOrders = filterBranch(allOrders);
    const scopedPayments = filterBranch(allPayments);
    const scopedExpenses = filterBranch(allExpenses);
    const scopedShifts = filterBranch(allShifts);

    const activeOrders = scopedOrders.filter((o) => o.status !== 'cancelled');
    const grossSalesInr = roundInr(activeOrders.reduce((s, o) => s + o.subtotalInr, 0));
    const totalDiscountsInr = roundInr(activeOrders.reduce((s, o) => s + o.discountInr, 0));
    const totalTaxInr = roundInr(activeOrders.reduce((s, o) => s + o.taxInr, 0));
    const totalServiceChargeInr = roundInr(activeOrders.reduce((s, o) => s + o.serviceChargeInr, 0));
    const collectedRevenueInr = roundInr(
      scopedPayments.filter((p) => p.status === 'completed').reduce((s, p) => s + p.amountInr, 0)
    );
    const refundedInr = roundInr(
      scopedPayments.filter((p) => p.status === 'refunded').reduce((s, p) => s + p.amountInr, 0)
    );
    const totalExpensesInr = roundInr(scopedExpenses.reduce((s, e) => s + e.amountInr, 0));
    const netProfitInr = roundInr(collectedRevenueInr - totalExpensesInr);

    const expenseByCategoryMap = new Map<string, number>();
    for (const e of scopedExpenses) {
      expenseByCategoryMap.set(e.category, roundInr((expenseByCategoryMap.get(e.category) || 0) + e.amountInr));
    }

    res.json({
      summary: {
        grossSalesInr,
        totalDiscountsInr,
        netSalesInr: roundInr(grossSalesInr - totalDiscountsInr),
        totalTaxInr,
        totalServiceChargeInr,
        collectedRevenueInr,
        refundedInr,
        totalExpensesInr,
        netProfitInr,
      },
      expenseBreakdown: Array.from(expenseByCategoryMap.entries()).map(([category, amountInr]) => ({
        category,
        amountInr,
      })),
      expenses: scopedExpenses,
      payments: scopedPayments.slice(0, 60),
      cashRegisterShifts: scopedShifts,
    });
  } catch (error) {
    console.error('Financials error:', error);
    res.status(500).json({ error: 'Failed to load financial reports.' });
  }
});

const expenseWriteSchema = z.object({
  branchId: z.number().int().positive(),
  category: z.string().trim().min(2, 'Please select a category').max(80),
  title: z.string().trim().min(2, 'Please enter an expense title').max(160),
  amountInr: z.number().positive('Amount must be greater than zero'),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque']).default('upi'),
  vendorName: z.string().trim().max(120).default(''),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid expense date'),
  notes: z.string().trim().max(300).default(''),
});

managementRouter.get('/expenses', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;
    const conditions = [eq(expenses.tenantId, tenantId)];
    if (branchId && Number.isInteger(branchId) && branchId > 0) {
      conditions.push(eq(expenses.branchId, branchId));
    }

    const rows = await db
      .select()
      .from(expenses)
      .where(and(...conditions))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt));

    res.json(rows);
  } catch (error) {
    console.error('List expenses failed:', error);
    res.status(500).json({ error: 'Failed to load expenses.' });
  }
});

managementRouter.post(
  '/expenses',
  requireAnyPermission(['payments:collect', 'payments:refund', 'analytics:view']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const parsed = expenseWriteSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense entry.' });
      }

      const [branch] = await db
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, parsed.data.branchId), eq(branches.tenantId, tenantId)));
      if (!branch) return res.status(400).json({ error: 'Selected branch not found.' });

      const [created] = await db
        .insert(expenses)
        .values({
          tenantId,
          ...parsed.data,
          amountInr: roundInr(parsed.data.amountInr),
          recordedByName: req.auth!.fullName,
        })
        .returning();

      emitTenantEvent(tenantId, 'expense:updated', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('Create expense failed:', error);
      res.status(500).json({ error: 'Failed to record expense.' });
    }
  }
);

managementRouter.patch(
  '/expenses/:id',
  requireAnyPermission(['payments:collect', 'payments:refund', 'analytics:view']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const expenseId = Number(req.params.id);
      if (!Number.isInteger(expenseId) || expenseId <= 0) {
        return res.status(400).json({ error: 'Invalid expense ID.' });
      }

      const parsed = expenseWriteSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense update.' });
      }

      const [existing] = await db
        .select()
        .from(expenses)
        .where(and(eq(expenses.id, expenseId), eq(expenses.tenantId, tenantId)));
      if (!existing) return res.status(404).json({ error: 'Expense record not found.' });

      const updateValues: Partial<typeof expenses.$inferInsert> = {};
      if (parsed.data.category !== undefined) updateValues.category = parsed.data.category;
      if (parsed.data.title !== undefined) updateValues.title = parsed.data.title;
      if (parsed.data.amountInr !== undefined) updateValues.amountInr = roundInr(parsed.data.amountInr);
      if (parsed.data.paymentMethod !== undefined) updateValues.paymentMethod = parsed.data.paymentMethod;
      if (parsed.data.vendorName !== undefined) updateValues.vendorName = parsed.data.vendorName;
      if (parsed.data.expenseDate !== undefined) updateValues.expenseDate = parsed.data.expenseDate;
      if (parsed.data.notes !== undefined) updateValues.notes = parsed.data.notes;
      if (parsed.data.branchId !== undefined) {
        const [branch] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.id, parsed.data.branchId), eq(branches.tenantId, tenantId)));
        if (!branch) return res.status(400).json({ error: 'Selected branch not found.' });
        updateValues.branchId = parsed.data.branchId;
      }

      const [updated] = await db
        .update(expenses)
        .set(updateValues)
        .where(and(eq(expenses.id, expenseId), eq(expenses.tenantId, tenantId)))
        .returning();

      emitTenantEvent(tenantId, 'expense:updated', updated);
      res.json(updated);
    } catch (error) {
      console.error('Update expense failed:', error);
      res.status(500).json({ error: 'Failed to update expense.' });
    }
  }
);

managementRouter.delete(
  '/expenses/:id',
  requireAnyPermission(['payments:refund', 'analytics:view']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const expenseId = Number(req.params.id);
      if (!Number.isInteger(expenseId) || expenseId <= 0) {
        return res.status(400).json({ error: 'Invalid expense ID.' });
      }

      const [deleted] = await db
        .delete(expenses)
        .where(and(eq(expenses.id, expenseId), eq(expenses.tenantId, tenantId)))
        .returning({ id: expenses.id });

      if (!deleted) return res.status(404).json({ error: 'Expense record not found.' });

      emitTenantEvent(tenantId, 'expense:updated', { id: expenseId, deleted: true });
      res.json({ ok: true, id: deleted.id });
    } catch (error) {
      console.error('Delete expense failed:', error);
      res.status(500).json({ error: 'Failed to delete expense.' });
    }
  }
);

managementRouter.post(
  '/financials/expenses',
  requireAnyPermission(['payments:collect', 'payments:refund', 'analytics:view']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const parsed = expenseWriteSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid expense entry.' });

      const [created] = await db
        .insert(expenses)
        .values({
          tenantId,
          ...parsed.data,
          amountInr: roundInr(parsed.data.amountInr),
          recordedByName: req.auth!.fullName,
        })
        .returning();

      emitTenantEvent(tenantId, 'expense:updated', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('Add expense failed:', error);
      res.status(500).json({ error: 'Failed to record expense.' });
    }
  }
);

managementRouter.post(
  '/financials/cash-register/close',
  requireAnyPermission(['payments:collect', 'payments:refund']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        shiftId: z.number().int().positive(),
        closingBalanceInr: z.number().min(0),
        notes: z.string().trim().max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid closing cash amount.' });

      const [updated] = await db
        .update(cashRegisterShifts)
        .set({
          closingBalanceInr: roundInr(parsed.data.closingBalanceInr),
          status: 'closed',
          notes: parsed.data.notes || 'Shift reconciled and closed',
          closedAt: new Date(),
        })
        .where(and(eq(cashRegisterShifts.id, parsed.data.shiftId), eq(cashRegisterShifts.tenantId, tenantId)))
        .returning();

      res.json(updated);
    } catch (error) {
      console.error('Close cash shift failed:', error);
      res.status(500).json({ error: 'Failed to close cash register shift.' });
    }
  }
);

managementRouter.post(
  '/financials/cash-register/open',
  requireAnyPermission(['payments:collect', 'payments:refund']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        branchId: z.number().int().positive(),
        openingBalanceInr: z.number().min(0),
        notes: z.string().trim().max(250).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid opening balance.' });

      const [created] = await db
        .insert(cashRegisterShifts)
        .values({
          tenantId,
          branchId: parsed.data.branchId,
          openedByName: req.auth!.fullName,
          openingBalanceInr: roundInr(parsed.data.openingBalanceInr),
          expectedBalanceInr: roundInr(parsed.data.openingBalanceInr),
          status: 'open',
          notes: parsed.data.notes || '',
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('Open shift failed:', error);
      res.status(500).json({ error: 'Failed to open cash shift.' });
    }
  }
);

// ---------- CRM, LOYALTY & COUPONS ----------

managementRouter.get('/crm', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const [
      customerRows,
      couponRows,
      loyaltyRows,
      feedbackRows,
      complaintRows,
      walletRows,
      orderRows,
      allOrderDateRows,
      tableRows,
    ] = await Promise.all([
      db
        .select()
        .from(customers)
        .where(eq(customers.tenantId, tenantId))
        .orderBy(desc(customers.createdAt)),
      db
        .select()
        .from(coupons)
        .where(eq(coupons.tenantId, tenantId))
        .orderBy(desc(coupons.createdAt)),
      db
        .select()
        .from(loyaltyTransactions)
        .where(eq(loyaltyTransactions.tenantId, tenantId))
        .orderBy(desc(loyaltyTransactions.createdAt))
        .limit(50),
      db
        .select()
        .from(customerFeedback)
        .where(eq(customerFeedback.tenantId, tenantId))
        .orderBy(desc(customerFeedback.createdAt))
        .limit(40),
      db
        .select()
        .from(customerComplaints)
        .where(eq(customerComplaints.tenantId, tenantId))
        .orderBy(desc(customerComplaints.createdAt))
        .limit(100),
      db
        .select()
        .from(customerWalletTransactions)
        .where(eq(customerWalletTransactions.tenantId, tenantId))
        .orderBy(desc(customerWalletTransactions.createdAt))
        .limit(120),
      db
        .select()
        .from(orders)
        .where(eq(orders.tenantId, tenantId))
        .orderBy(desc(orders.createdAt))
        .limit(80),
      db
        .select({
          customerId: orders.customerId,
          status: orders.status,
          totalInr: orders.totalInr,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(eq(orders.tenantId, tenantId)),
      db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
    ]);

    const orderIds = orderRows.map((o) => o.id);
    const orderItemRows =
      orderIds.length > 0
        ? await db
            .select()
            .from(orderItems)
            .where(and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, orderIds)))
        : [];

    const itemsByOrder = new Map<number, typeof orderItemRows>();
    for (const item of orderItemRows) {
      const list = itemsByOrder.get(item.orderId) || [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    const tableById = new Map(tableRows.map((t) => [t.id, t]));
    const customerById = new Map(customerRows.map((c) => [c.id, c]));
    const orderById = new Map(orderRows.map((o) => [o.id, o]));
    const orderNumberById = new Map(orderRows.map((o) => [o.id, o.orderNumber]));

    const customerByLowerName = new Map<string, (typeof customerRows)[number]>();
    for (const c of customerRows) {
      const key = (c.fullName || '').trim().toLowerCase();
      if (key && !customerByLowerName.has(key)) {
        customerByLowerName.set(key, c);
      }
    }

    const enrichedFeedback = feedbackRows.map((fb) => {
      const linkedOrder = fb.orderId ? orderById.get(fb.orderId) : undefined;
      const resolvedCustomerId =
        linkedOrder?.customerId ??
        customerByLowerName.get((fb.customerName || '').trim().toLowerCase())?.id ??
        null;
      const cust = resolvedCustomerId ? customerById.get(resolvedCustomerId) : undefined;
      return {
        ...fb,
        customerId: resolvedCustomerId,
        customerName: fb.customerName || cust?.fullName || 'Guest',
        customerPhone: cust?.phone || linkedOrder?.customerPhone || '',
        customerEmail: cust?.email || '',
        orderNumber: linkedOrder?.orderNumber || '',
      };
    });

    const complaintsByCustomer = new Map<number, number>();
    for (const row of complaintRows) {
      complaintsByCustomer.set(row.customerId, (complaintsByCustomer.get(row.customerId) || 0) + 1);
    }

    const walletTxByCustomer = new Map<number, number>();
    for (const row of walletRows) {
      walletTxByCustomer.set(row.customerId, (walletTxByCustomer.get(row.customerId) || 0) + 1);
    }

    const feedbackByCustomer = new Map<number, number>();
    for (const fb of enrichedFeedback) {
      if (fb.customerId) {
        feedbackByCustomer.set(fb.customerId, (feedbackByCustomer.get(fb.customerId) || 0) + 1);
      }
    }

    const orderDatesByCustomer = new Map<number, Set<string>>();
    const lastOrderAtByCustomer = new Map<number, Date>();
    const orderCountLiveByCustomer = new Map<number, number>();
    const orderSpendLiveByCustomer = new Map<number, number>();

    const toIstDate = (d: Date) => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(d);
      } catch {
        return d.toISOString().slice(0, 10);
      }
    };

    for (const o of allOrderDateRows) {
      if (!o.customerId || o.status === 'cancelled') continue;
      const dt = o.createdAt instanceof Date ? o.createdAt : new Date(o.createdAt);
      if (!Number.isNaN(dt.getTime())) {
        const set = orderDatesByCustomer.get(o.customerId) || new Set<string>();
        set.add(toIstDate(dt));
        orderDatesByCustomer.set(o.customerId, set);
        const prev = lastOrderAtByCustomer.get(o.customerId);
        if (!prev || dt > prev) {
          lastOrderAtByCustomer.set(o.customerId, dt);
        }
      }
      orderCountLiveByCustomer.set(
        o.customerId,
        (orderCountLiveByCustomer.get(o.customerId) || 0) + 1
      );
      orderSpendLiveByCustomer.set(
        o.customerId,
        (orderSpendLiveByCustomer.get(o.customerId) || 0) + Number(o.totalInr || 0)
      );
    }

    const nowMs = Date.now();
    const enrichedCustomers = customerRows.map((c) => {
      const isExpiredSuspend =
        c.accessStatus === 'suspended' &&
        c.suspendedUntil != null &&
        new Date(c.suspendedUntil).getTime() <= nowMs;
      const effectiveAccessStatus = isExpiredSuspend
        ? 'active'
        : c.accessStatus === 'blocked' || c.accessStatus === 'suspended'
        ? c.accessStatus
        : 'active';
      return {
        id: c.id,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        avatarUrl: c.avatarUrl || '',
        isGoogleVerified: Boolean(c.userUid && c.userUid.trim().length > 0),
        walletBalanceInr: roundInr(Number(c.walletBalanceInr || 0)),
        loyaltyPoints: c.loyaltyPoints,
        membershipTier: c.membershipTier,
        totalSpentInr: roundInr(
          Math.max(Number(c.totalSpentInr || 0), orderSpendLiveByCustomer.get(c.id) || 0)
        ),
        orderCount: Math.max(c.orderCount || 0, orderCountLiveByCustomer.get(c.id) || 0),
        preferences: c.preferences,
        marketingConsent: c.marketingConsent,
        birthday: c.birthday,
        createdAt: c.createdAt,
        complaintsCount: complaintsByCustomer.get(c.id) || 0,
        walletTxCount: walletTxByCustomer.get(c.id) || 0,
        feedbackCount: feedbackByCustomer.get(c.id) || 0,
        lastOrderAt: lastOrderAtByCustomer.get(c.id)?.toISOString() || null,
        orderDates: Array.from(orderDatesByCustomer.get(c.id) || []),
        accessStatus: effectiveAccessStatus,
        blockScope: effectiveAccessStatus === 'active' ? '' : c.blockScope || 'account',
        suspendedUntil:
          effectiveAccessStatus === 'suspended' && c.suspendedUntil
            ? new Date(c.suspendedUntil).toISOString()
            : null,
        restrictionReason: effectiveAccessStatus === 'active' ? '' : c.restrictionReason || '',
        lastDeviceId: c.lastDeviceId || '',
        lastDeviceName: c.lastDeviceName || '',
        restrictedAt:
          effectiveAccessStatus !== 'active' && c.restrictedAt
            ? new Date(c.restrictedAt).toISOString()
            : null,
        restrictedByName: effectiveAccessStatus === 'active' ? '' : c.restrictedByName || '',
      };
    });

    const summary = summarizeCustomerDirectory(enrichedCustomers);

    const enrichedComplaints = complaintRows.map((cmp) => {
      const cust = customerById.get(cmp.customerId);
      return {
        id: cmp.id,
        customerId: cmp.customerId,
        orderId: cmp.orderId,
        orderNumber: cmp.orderId ? orderNumberById.get(cmp.orderId) || '' : '',
        customerName: cmp.customerName || cust?.fullName || 'Guest',
        customerEmail: cmp.customerEmail || cust?.email || '',
        customerPhone: cmp.customerPhone || cust?.phone || '',
        category: cmp.category,
        subject: cmp.subject,
        description: cmp.description,
        status: cmp.status,
        resolutionNote: cmp.resolutionNote || '',
        createdAt: cmp.createdAt,
        updatedAt: cmp.updatedAt,
      };
    });

    const enrichedOrders = orderRows.map((o) => {
      const cust = o.customerId ? customerById.get(o.customerId) : undefined;
      const tbl = o.tableId ? tableById.get(o.tableId) : undefined;
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        customerId: o.customerId,
        customerName: o.customerName || cust?.fullName || 'Walk-in Guest',
        customerPhone: o.customerPhone || cust?.phone || '',
        customerEmail: cust?.email || '',
        orderType: o.orderType,
        status: o.status,
        paymentStatus: o.paymentStatus,
        totalInr: roundInr(Number(o.totalInr || 0)),
        tableLabel: tbl?.tableNumber || o.customTableLabel || '',
        zoneName: tbl?.zone || o.customZoneName || '',
        createdAt: o.createdAt,
        items: (itemsByOrder.get(o.id) || []).map((line) => ({
          id: line.id,
          itemName: line.itemName,
          variantName: line.variantName,
          quantity: line.quantity,
          lineTotalInr: roundInr(Number(line.lineTotalInr || 0)),
        })),
      };
    });

    const enrichedWalletTransactions = walletRows.map((tx) => {
      const cust = customerById.get(tx.customerId);
      return {
        id: tx.id,
        customerId: tx.customerId,
        customerName: cust?.fullName || `User #${tx.customerId}`,
        customerPhone: cust?.phone || '',
        customerEmail: cust?.email || '',
        orderId: tx.orderId,
        type: tx.type,
        amountInr: roundInr(Number(tx.amountInr || 0)),
        balanceAfterInr: roundInr(Number(tx.balanceAfterInr || 0)),
        description: tx.description,
        performedByName: tx.performedByName,
        createdAt: tx.createdAt,
      };
    });

    res.json({
      summary,
      customers: enrichedCustomers,
      complaints: enrichedComplaints,
      orders: enrichedOrders,
      walletTransactions: enrichedWalletTransactions,
      coupons: couponRows,
      loyaltyTransactions: loyaltyRows,
      feedback: enrichedFeedback,
    });
  } catch (error) {
    console.error('CRM load failed:', error);
    res.status(500).json({ error: 'Failed to load CRM data.' });
  }
});

managementRouter.patch(
  '/crm/complaints/:id',
  requirePermission('crm:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const complaintId = Number(req.params.id);
      if (!Number.isInteger(complaintId) || complaintId <= 0) {
        return res.status(400).json({ error: 'Invalid complaint ID.' });
      }

      const schema = z.object({
        status: z.enum(['open', 'in_progress', 'resolved']),
        resolutionNote: z.string().trim().max(500).default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please select a valid status and resolution note.' });
      }

      const [existing] = await db
        .select()
        .from(customerComplaints)
        .where(
          and(eq(customerComplaints.id, complaintId), eq(customerComplaints.tenantId, tenantId))
        );

      if (!existing) {
        return res.status(404).json({ error: 'Complaint not found in this restaurant.' });
      }

      const [updated] = await db
        .update(customerComplaints)
        .set({
          status: parsed.data.status,
          resolutionNote: parsed.data.resolutionNote,
          updatedAt: new Date(),
        })
        .where(
          and(eq(customerComplaints.id, complaintId), eq(customerComplaints.tenantId, tenantId))
        )
        .returning();

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'complaint_updated',
        entityType: 'customer_complaint',
        entityId: String(complaintId),
        details: `Updated complaint #${complaintId} (${existing.subject}) to ${parsed.data.status}${
          parsed.data.resolutionNote ? ` — ${parsed.data.resolutionNote}` : ''
        }`,
      });

      emitTenantEvent(tenantId, 'complaint:updated', {
        complaintId,
        status: updated.status,
      });

      res.json(updated);
    } catch (error) {
      console.error('Update complaint failed:', error);
      res.status(500).json({ error: 'Failed to update complaint.' });
    }
  }
);

managementRouter.get(
  '/crm/customers/:id/details',
  requirePermission('crm:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const [customer] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)));

      if (!customer) {
        return res.status(404).json({ error: 'Customer not found in this restaurant.' });
      }

      const [orderRows, walletRows, complaintRows, loyaltyRows] = await Promise.all([
        db
          .select()
          .from(orders)
          .where(and(eq(orders.tenantId, tenantId), eq(orders.customerId, customerId)))
          .orderBy(desc(orders.createdAt))
          .limit(30),
        db
          .select()
          .from(customerWalletTransactions)
          .where(
            and(
              eq(customerWalletTransactions.tenantId, tenantId),
              eq(customerWalletTransactions.customerId, customerId)
            )
          )
          .orderBy(desc(customerWalletTransactions.createdAt))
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
          .orderBy(desc(customerComplaints.createdAt))
          .limit(30),
        db
          .select()
          .from(loyaltyTransactions)
          .where(
            and(
              eq(loyaltyTransactions.tenantId, tenantId),
              eq(loyaltyTransactions.customerId, customerId)
            )
          )
          .orderBy(desc(loyaltyTransactions.createdAt))
          .limit(30),
      ]);

      const orderIds = orderRows.map((o) => o.id);
      const itemRows =
        orderIds.length > 0
          ? await db
              .select()
              .from(orderItems)
              .where(
                and(eq(orderItems.tenantId, tenantId), inArray(orderItems.orderId, orderIds))
              )
          : [];

      const itemsByOrder = new Map<number, typeof itemRows>();
      for (const item of itemRows) {
        const list = itemsByOrder.get(item.orderId) || [];
        list.push(item);
        itemsByOrder.set(item.orderId, list);
      }

      res.json({
        canEditDetails: false,
        canUpdateWallet: ['owner', 'manager', 'cashier'].includes(req.auth!.role),
        customer: {
          id: customer.id,
          fullName: customer.fullName,
          email: customer.email,
          phone: customer.phone,
          avatarUrl: customer.avatarUrl || '',
          isGoogleVerified: Boolean(customer.userUid && customer.userUid.trim().length > 0),
          walletBalanceInr: roundInr(Number(customer.walletBalanceInr || 0)),
          loyaltyPoints: customer.loyaltyPoints,
          membershipTier: customer.membershipTier,
          totalSpentInr: roundInr(Number(customer.totalSpentInr || 0)),
          orderCount: customer.orderCount,
          preferences: customer.preferences,
          marketingConsent: customer.marketingConsent,
          birthday: customer.birthday,
          createdAt: customer.createdAt,
        },
        orders: orderRows.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          orderType: o.orderType,
          status: o.status,
          paymentStatus: o.paymentStatus,
          totalInr: roundInr(Number(o.totalInr || 0)),
          tableLabel: o.customTableLabel || '',
          zoneName: o.customZoneName || '',
          createdAt: o.createdAt,
          items: (itemsByOrder.get(o.id) || []).map((line) => ({
            id: line.id,
            itemName: line.itemName,
            variantName: line.variantName,
            quantity: line.quantity,
            lineTotalInr: roundInr(Number(line.lineTotalInr || 0)),
          })),
        })),
        walletTransactions: walletRows,
        complaints: complaintRows,
        loyaltyTransactions: loyaltyRows,
      });
    } catch (error) {
      console.error('Load customer details failed:', error);
      res.status(500).json({ error: 'Failed to load customer details.' });
    }
  }
);

// Customer profile details are strictly read-only for restaurant owners/staff; only wallet updates are permitted.
const readOnlyCustomerDetailsGuard = (_req: AuthedRequest, res: import('express').Response) => {
  res.status(403).json({
    error:
      'Customer personal details are read-only for restaurant owners. Only wallet balance can be updated.',
  });
};

// GET /api/crm/customers/:id/qr-scans — full date-grouped QR scan history per customer & device
managementRouter.get(
  '/crm/customers/:id/qr-scans',
  requireAnyPermission(['crm:manage', 'analytics:view']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const customerId = Number(req.params.id);
      if (!Number.isFinite(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const [cust] = await db
        .select({
          id: customers.id,
          lastDeviceId: customers.lastDeviceId,
        })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
        .limit(1);

      if (!cust) {
        return res.status(404).json({ error: 'Customer not found.' });
      }

      await ensureCustomerQrScansTable();

      const devId = (cust.lastDeviceId || '').trim();
      const rows = await db
        .select()
        .from(customerQrScans)
        .where(
          and(
            eq(customerQrScans.tenantId, tenantId),
            devId
              ? sql`(${customerQrScans.customerId} = ${customerId} OR ${customerQrScans.deviceId} = ${devId})`
              : eq(customerQrScans.customerId, customerId)
          )
        )
        .orderBy(desc(customerQrScans.createdAt))
        .limit(200);

      const tableCounts = new Map<
        string,
        { tableLabel: string; zoneName: string; qrMode: string; count: number; lastScannedAt: string }
      >();
      const deviceCounts = new Map<
        string,
        { deviceId: string; deviceName: string; count: number; lastScannedAt: string }
      >();

      for (const r of rows) {
        const createdIso = new Date(r.createdAt).toISOString();
        const tKey = `${r.tableLabel || 'Area'}::${r.zoneName || ''}`;
        const tPrev = tableCounts.get(tKey) || {
          tableLabel: r.tableLabel || 'Area QR',
          zoneName: r.zoneName || '',
          qrMode: r.qrMode || 'table',
          count: 0,
          lastScannedAt: createdIso,
        };
        tPrev.count += 1;
        if (createdIso > tPrev.lastScannedAt) tPrev.lastScannedAt = createdIso;
        tableCounts.set(tKey, tPrev);

        const dKey = r.deviceId || r.deviceName || 'unknown';
        const dPrev = deviceCounts.get(dKey) || {
          deviceId: r.deviceId || '',
          deviceName: r.deviceName || 'Unknown Device',
          count: 0,
          lastScannedAt: createdIso,
        };
        dPrev.count += 1;
        if (createdIso > dPrev.lastScannedAt) dPrev.lastScannedAt = createdIso;
        deviceCounts.set(dKey, dPrev);
      }

      res.json({
        totalScans: rows.length,
        uniqueTablesCount: tableCounts.size,
        uniqueDevicesCount: deviceCounts.size,
        tableStats: Array.from(tableCounts.values()).sort((a, b) => b.count - a.count),
        deviceStats: Array.from(deviceCounts.values()).sort((a, b) => b.count - a.count),
        scans: rows.map((r) => ({
          id: r.id,
          qrToken: r.qrToken,
          qrMode: r.qrMode,
          tableId: r.tableId,
          tableLabel: r.tableLabel,
          zoneName: r.zoneName,
          deviceId: r.deviceId,
          deviceName: r.deviceName,
          ipAddress: r.ipAddress,
          createdAt: new Date(r.createdAt).toISOString(),
        })),
      });
    } catch (error) {
      console.error('Failed to load customer QR scans:', error);
      res.status(500).json({ error: 'Failed to load QR scan history.' });
    }
  }
);

managementRouter.patch('/crm/customers/:id', readOnlyCustomerDetailsGuard);
managementRouter.put('/crm/customers/:id', readOnlyCustomerDetailsGuard);
managementRouter.delete('/crm/customers/:id', readOnlyCustomerDetailsGuard);

managementRouter.post('/crm/customers', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(6).max(30),
      email: z.string().trim().max(120).default(''),
      preferences: z.string().trim().max(240).default(''),
      birthday: z.string().trim().max(20).default(''),
      marketingConsent: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid customer profile.' });

    const featureCheck = await enforcePlanFeature(tenantId, 'crmCustomers');
    if (!featureCheck.ok) {
      return res.status(featureCheck.status).json({ error: featureCheck.error });
    }
    const existingCustomerCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));
    const customerLimitCheck = await enforcePlanLimit({
      tenantId,
      limitKey: 'maxCustomers',
      currentCount: existingCustomerCountRows[0]?.count ?? 0,
      resourceLabel: 'CRM customers',
    });
    if (!customerLimitCheck.ok) {
      return res.status(customerLimitCheck.status).json({ error: customerLimitCheck.error });
    }

    const [created] = await db
      .insert(customers)
      .values({ tenantId, ...parsed.data })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create customer failed:', error);
    res.status(500).json({ error: 'Failed to save customer.' });
  }
});

managementRouter.post(
  '/crm/customers/:id/wallet',
  requirePermission('crm:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const schema = z.object({
        type: z.enum(['credit', 'debit', 'refund', 'cashback']),
        amountInr: z.number().finite().positive().max(100000),
        description: z.string().trim().min(2).max(200),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Please enter a valid transaction type, positive amount (up to ₹1,00,000), and note.',
        });
      }

      const [existing] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)));

      if (!existing) {
        return res.status(404).json({ error: 'Customer not found in this restaurant.' });
      }

      const adjustment = computeWalletAdjustment({
        currentBalanceInr: Number(existing.walletBalanceInr || 0),
        type: parsed.data.type,
        amountInr: parsed.data.amountInr,
      });

      if (!adjustment.ok) {
        return res.status(400).json({ error: adjustment.error });
      }

      const { updatedCustomer, createdTx } = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(customers)
          .set({ walletBalanceInr: adjustment.nextBalanceInr })
          .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
          .returning();

        const [txRow] = await tx
          .insert(customerWalletTransactions)
          .values({
            tenantId,
            customerId,
            type: parsed.data.type,
            amountInr: roundInr(parsed.data.amountInr),
            balanceAfterInr: adjustment.nextBalanceInr,
            description: parsed.data.description,
            performedByName: req.auth!.fullName || req.auth!.email || 'Staff',
          })
          .returning();

        return { updatedCustomer: updated, createdTx: txRow };
      });

      await recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: `wallet_${parsed.data.type}`,
        entityType: 'customer',
        entityId: String(customerId),
        amountInr: roundInr(parsed.data.amountInr),
        req,
        meta: {
          customerName: existing.fullName,
          txType: parsed.data.type,
          amountInr: roundInr(parsed.data.amountInr),
          balanceAfterInr: adjustment.nextBalanceInr,
          reason: parsed.data.description,
        },
        details: `${parsed.data.type.toUpperCase()} ₹${roundInr(parsed.data.amountInr)} for ${existing.fullName} (New balance: ₹${adjustment.nextBalanceInr}) — ${parsed.data.description}`,
      });

      emitTenantEvent(tenantId, 'customer:wallet_updated', {
        customerId,
        walletBalanceInr: adjustment.nextBalanceInr,
      });

      res.json({
        customer: {
          ...updatedCustomer,
          isGoogleVerified: Boolean(
            updatedCustomer.userUid && updatedCustomer.userUid.trim().length > 0
          ),
        },
        transaction: createdTx,
      });
    } catch (error) {
      console.error('Customer wallet adjustment failed:', error);
      res.status(500).json({ error: 'Failed to update customer wallet balance.' });
    }
  }
);

managementRouter.patch(
  '/crm/customers/:id/rank',
  requirePermission('crm:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const schema = z.object({
        rank: z.enum(['regular', 'good', 'premium', 'vip']),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Choose a valid customer rank.' });
      }

      const rankToDbValue: Record<'regular' | 'good' | 'premium' | 'vip', string> = {
        regular: 'Normal',
        good: 'Good',
        premium: 'Premium',
        vip: 'VIP',
      };
      const rankToLabel: Record<'regular' | 'good' | 'premium' | 'vip', string> = {
        regular: 'Normal',
        good: 'Good Customer',
        premium: 'Premium Customer',
        vip: 'VIP Customer',
      };

      const [existing] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Customer not found.' });
      }

      const nextDbValue = rankToDbValue[parsed.data.rank];
      const [updated] = await db
        .update(customers)
        .set({ membershipTier: nextDbValue })
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
        .returning();

      await recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'customer_rank_updated',
        entityType: 'customer',
        entityId: String(customerId),
        req,
        meta: {
          customerName: existing.fullName,
          previousRank: existing.membershipTier,
          nextRank: nextDbValue,
        },
        details: `Updated customer rank for ${existing.fullName} to ${rankToLabel[parsed.data.rank]}`,
      });

      emitTenantEvent(tenantId, 'customer:rank_updated', {
        customerId,
        membershipTier: nextDbValue,
      });

      res.json({
        customer: {
          ...updated,
          isGoogleVerified: Boolean(updated.userUid && updated.userUid.trim().length > 0),
        },
      });
    } catch (error) {
      console.error('Update customer rank failed:', error);
      res.status(500).json({ error: 'Failed to update customer ranking.' });
    }
  }
);

managementRouter.patch(
  '/crm/customers/:id/access',
  requirePermission('crm:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const schema = z.object({
        action: z.enum(['block', 'suspend', 'unblock']),
        scope: z.enum(['account', 'device', 'both']).optional(),
        durationHours: z.number().finite().positive().max(24 * 365).optional(),
        suspendedUntil: z.string().trim().max(64).optional(),
        reason: z.string().trim().max(240).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid access restriction request.' });
      }

      const { action, reason } = parsed.data;
      const scope = parsed.data.scope || 'account';

      let computedUntil: Date | null = null;
      if (action === 'suspend') {
        if (parsed.data.suspendedUntil) {
          const parsedDate = new Date(parsed.data.suspendedUntil);
          if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() + 30_000) {
            return res.status(400).json({ error: 'Choose a valid future date and time.' });
          }
          computedUntil = parsedDate;
        } else if (parsed.data.durationHours) {
          computedUntil = new Date(Date.now() + parsed.data.durationHours * 3600_000);
        } else {
          return res.status(400).json({ error: 'Select a suspension duration.' });
        }
      }

      const [existing] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Customer not found.' });
      }

      const actorName = req.auth!.fullName || req.auth!.email || 'Owner';
      const now = new Date();

      const updated = await db.transaction(async (tx) => {
        if (action === 'unblock') {
          await tx
            .delete(customerDeviceRestrictions)
            .where(
              and(
                eq(customerDeviceRestrictions.tenantId, tenantId),
                eq(customerDeviceRestrictions.customerId, customerId)
              )
            );
          const [row] = await tx
            .update(customers)
            .set({
              accessStatus: 'active',
              blockScope: '',
              suspendedUntil: null,
              restrictionReason: '',
              restrictedAt: null,
              restrictedByName: '',
            })
            .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
            .returning();
          return row;
        }

        // Sync device restriction rows cleanly
        await tx
          .delete(customerDeviceRestrictions)
          .where(
            and(
              eq(customerDeviceRestrictions.tenantId, tenantId),
              eq(customerDeviceRestrictions.customerId, customerId)
            )
          );

        if ((scope === 'device' || scope === 'both') && existing.lastDeviceId) {
          await tx.insert(customerDeviceRestrictions).values({
            tenantId,
            customerId,
            deviceId: existing.lastDeviceId,
            deviceName: existing.lastDeviceName || '',
            status: action === 'suspend' ? 'suspended' : 'blocked',
            suspendedUntil: action === 'suspend' ? computedUntil : null,
            reason,
            createdByName: actorName,
            createdAt: now,
            updatedAt: now,
          });
        }

        const [row] = await tx
          .update(customers)
          .set({
            accessStatus: action === 'suspend' ? 'suspended' : 'blocked',
            blockScope: scope,
            suspendedUntil: action === 'suspend' ? computedUntil : null,
            restrictionReason: reason,
            restrictedAt: now,
            restrictedByName: actorName,
          })
          .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
          .returning();
        return row;
      });

      const scopeLabel =
        scope === 'both' ? 'Account & Device' : scope === 'device' ? 'Device' : 'Account';
      await recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action:
          action === 'unblock'
            ? 'customer_unblocked'
            : action === 'suspend'
            ? 'customer_suspended'
            : 'customer_blocked',
        entityType: 'customer',
        entityId: String(customerId),
        req,
        meta: {
          customerName: existing.fullName,
          action,
          scope: action === 'unblock' ? '' : scope,
          suspendedUntil: computedUntil ? computedUntil.toISOString() : null,
          reason,
        },
        details:
          action === 'unblock'
            ? `Restored access for ${existing.fullName}`
            : action === 'suspend'
            ? `Temporarily suspended ${existing.fullName} (${scopeLabel}) until ${computedUntil?.toLocaleString('en-IN')}`
            : `Blocked ${existing.fullName} (${scopeLabel})${reason ? ` — ${reason}` : ''}`,
      });

      emitTenantEvent(tenantId, 'customer:access_updated', {
        customerId,
        accessStatus: updated.accessStatus,
        blockScope: updated.blockScope,
        suspendedUntil: updated.suspendedUntil ? new Date(updated.suspendedUntil).toISOString() : null,
      });

      res.json({
        customer: {
          ...updated,
          isGoogleVerified: Boolean(updated.userUid && updated.userUid.trim().length > 0),
          accessStatus: updated.accessStatus,
          blockScope: updated.blockScope,
          suspendedUntil: updated.suspendedUntil
            ? new Date(updated.suspendedUntil).toISOString()
            : null,
          restrictedAt: updated.restrictedAt ? new Date(updated.restrictedAt).toISOString() : null,
        },
      });
    } catch (error) {
      console.error('Update customer access failed:', error);
      res.status(500).json({ error: 'Failed to update customer access.' });
    }
  }
);

managementRouter.post('/crm/coupons', requirePermission('crm:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      code: z
        .string()
        .trim()
        .min(2, 'Coupon code must be at least 2 characters.')
        .max(30, 'Coupon code must be 30 characters or less.'),
      title: z
        .string()
        .trim()
        .min(2, 'Campaign title must be at least 2 characters.')
        .max(120, 'Campaign title must be 120 characters or less.'),
      discountType: z.enum(['percentage', 'fixed']),
      discountValue: z.coerce.number().positive('Discount value must be greater than 0.'),
      minOrderInr: z.coerce.number().min(0, 'Min order cannot be negative.').default(0),
      maxOrderInr: z.coerce.number().min(0).nullable().optional(),
      maxDiscountInr: z.coerce.number().min(0).default(0),
      usageLimit: z.coerce.number().int().min(1).default(500),
      perUserLimit: z.coerce.number().int().min(0).max(1000).default(0),
      rewardMode: z.enum(['direct_discount', 'wallet_cashback']).default('direct_discount'),
      branchId: z.number().int().positive().nullable().optional(),
      expiresAt: z
        .string()
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Please pick a valid expiry date.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid coupon details.',
      });
    }

    const codeUpper = parsed.data.code.replace(/\s+/g, '').toUpperCase();
    if (codeUpper.length < 2) {
      return res.status(400).json({ error: 'Coupon code must be at least 2 characters.' });
    }

    if (parsed.data.discountType === 'percentage' && parsed.data.discountValue > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    const [duplicate] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(and(eq(coupons.tenantId, tenantId), eq(coupons.code, codeUpper)))
      .limit(1);
    if (duplicate) {
      return res.status(400).json({
        error: `Coupon code "${codeUpper}" already exists. Please use a different code.`,
      });
    }

    const normalizedMaxOrder =
      parsed.data.maxOrderInr != null && parsed.data.maxOrderInr > 0
        ? roundInr(parsed.data.maxOrderInr)
        : null;
    if (normalizedMaxOrder !== null && normalizedMaxOrder < parsed.data.minOrderInr) {
      return res.status(400).json({
        error: 'Max Order (₹) must be greater than or equal to Min Order (₹).',
      });
    }

    const [created] = await db
      .insert(coupons)
      .values({
        tenantId,
        code: codeUpper,
        title: parsed.data.title,
        discountType: parsed.data.discountType,
        discountValue: roundInr(parsed.data.discountValue),
        minOrderInr: roundInr(parsed.data.minOrderInr),
        maxOrderInr: normalizedMaxOrder,
        maxDiscountInr:
          parsed.data.discountType === 'percentage'
            ? roundInr(parsed.data.maxDiscountInr || 0)
            : 0,
        usageLimit: parsed.data.usageLimit,
        perUserLimit: parsed.data.perUserLimit,
        rewardMode: parsed.data.rewardMode,
        branchId: parsed.data.branchId ?? null,
        expiresAt: parsed.data.expiresAt,
        isActive: true,
      })
      .returning();
    void recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'COUPON_CREATED',
      entityType: 'coupon',
      entityId: created.id,
      amountInr: created.discountValue,
      req,
      meta: { code: created.code, discountType: created.discountType, discountValue: created.discountValue },
      details: `Created coupon ${created.code} (${created.discountType === 'percentage' ? `${created.discountValue}%` : `₹${created.discountValue}`} off)`,
    });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create coupon failed:', error);
    res.status(500).json({ error: 'Failed to create coupon.' });
  }
});

managementRouter.patch('/crm/coupons/:id/toggle', requirePermission('crm:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    const [existing] = await db
      .select()
      .from(coupons)
      .where(and(eq(coupons.id, id), eq(coupons.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Coupon not found.' });

    const [updated] = await db
      .update(coupons)
      .set({ isActive: !existing.isActive })
      .where(eq(coupons.id, id))
      .returning();
    void recordAuditLog({
      tenantId,
      actorUserId: req.auth!.userId,
      actorName: req.auth!.fullName,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'COUPON_TOGGLED',
      entityType: 'coupon',
      entityId: updated.id,
      req,
      meta: { code: updated.code, isActive: updated.isActive },
      details: `${updated.isActive ? 'Enabled' : 'Disabled'} coupon ${updated.code}`,
    });
    res.json(updated);
  } catch (error) {
    console.error('Toggle coupon failed:', error);
    res.status(500).json({ error: 'Failed to update coupon.' });
  }
});

// ---------- STAFF, MULTI-RESPONSIBILITY RBAC, TASKS & CLEANING AUTOMATION ----------

managementRouter.get('/staff', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const branchId = req.query.branchId ? Number(req.query.branchId) : null;

    const [staffRows, taskRows, attendanceRows] = await Promise.all([
      db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          avatarUrl: users.avatarUrl,
          tenantId: users.tenantId,
          branchId: users.branchId,
          role: users.role,
          jobTitle: users.jobTitle,
          responsibilitiesJson: users.responsibilitiesJson,
          status: users.status,
          shiftSchedule: users.shiftSchedule,
          joiningDate: users.joiningDate,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.tenantId, tenantId))
        .orderBy(users.fullName),
      db.select().from(staffTasks).where(eq(staffTasks.tenantId, tenantId)).orderBy(desc(staffTasks.createdAt)),
      db
        .select()
        .from(staffAttendance)
        .where(eq(staffAttendance.tenantId, tenantId))
        .orderBy(desc(staffAttendance.createdAt))
        .limit(60),
    ]);

    const filterBranch = <T extends { branchId: number | null }>(rows: T[]) =>
      branchId && Number.isFinite(branchId) ? rows.filter((r) => !r.branchId || r.branchId === branchId) : rows;

    res.json({
      staff: filterBranch(staffRows),
      tasks: filterBranch(taskRows),
      attendance: filterBranch(attendanceRows),
    });
  } catch (error) {
    console.error('Staff load failed:', error);
    res.status(500).json({ error: 'Failed to load staff workspace.' });
  }
});

// ---------- TEAM & ROLES MANAGEMENT (SETTINGS) ----------

const safeTeamColumns = {
  id: users.id,
  uid: users.uid,
  email: users.email,
  fullName: users.fullName,
  phone: users.phone,
  avatarUrl: users.avatarUrl,
  branchId: users.branchId,
  role: users.role,
  jobTitle: users.jobTitle,
  permissionsJson: users.permissionsJson,
  status: users.status,
  joiningDate: users.joiningDate,
  createdAt: users.createdAt,
};

function sanitizeAssignablePermissionsForActor(
  actorRole: string,
  actorPermissions: string[],
  requested: string[] | undefined,
  fallbackRole: string
): string[] {
  const base =
    requested !== undefined ? sanitizePermissionList(requested) : getDefaultPermissionsForRole(fallbackRole);
  const actorLower = actorRole.trim().toLowerCase();
  if (actorLower === 'owner' || actorLower === 'super_admin') {
    return base;
  }
  const allowed = new Set(resolveEffectivePermissions(actorRole, actorPermissions));
  return base.filter((perm) => allowed.has(perm));
}

managementRouter.get('/team', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const [memberRows, inviteRows, tenantRows] = await Promise.all([
      db
        .select(safeTeamColumns)
        .from(users)
        .where(eq(users.tenantId, tenantId))
        .orderBy(users.createdAt),
      db
        .select({
          id: teamInvitations.id,
          token: teamInvitations.token,
          email: teamInvitations.email,
          phone: teamInvitations.phone,
          role: teamInvitations.role,
          permissionsJson: teamInvitations.permissionsJson,
          status: teamInvitations.status,
          expiresAt: teamInvitations.expiresAt,
          createdAt: teamInvitations.createdAt,
        })
        .from(teamInvitations)
        .where(and(eq(teamInvitations.tenantId, tenantId), eq(teamInvitations.status, 'pending')))
        .orderBy(desc(teamInvitations.createdAt)),
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    ]);

    const effectivePlan = await getTenantEffectivePlan(tenantId);
    const maxStaff = effectivePlan ? getEffectivePlanLimits(effectivePlan).maxStaff : 25;

    const now = Date.now();
    const activePendingInvites = inviteRows
      .filter((inv) => new Date(inv.expiresAt).getTime() > now)
      .map((inv) => ({
        ...inv,
        effectivePermissions: resolveEffectivePermissions(inv.role, inv.permissionsJson),
      }));
    const filteredMembers = memberRows
      .filter((m) => m.role !== 'customer')
      .map((m) => ({
        ...m,
        effectivePermissions: resolveEffectivePermissions(m.role, m.permissionsJson),
      }));

    res.json({
      members: filteredMembers,
      invitations: activePendingInvites,
      maxStaff,
      currentUserId: req.auth!.userId,
      currentUserRole: req.auth!.role,
      currentUserPermissions: req.auth!.permissions,
    });
  } catch (error) {
    console.error('Team load failed:', error);
    res.status(500).json({ error: 'Failed to load team members.' });
  }
});

managementRouter.post('/team/invites', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const actor = req.auth!;
    const schema = z.object({
      role: z.enum(ASSIGNABLE_TEAM_ROLE_IDS as [AssignableTeamRoleId, ...AssignableTeamRoleId[]]),
      email: z.string().trim().email('Enter a valid email address').max(140),
      phone: z
        .string()
        .trim()
        .min(7, 'Enter a valid mobile number')
        .max(30)
        .refine((val) => val.replace(/\D/g, '').length >= 7, 'Enter a valid mobile number with at least 7 digits'),
      permissions: z.array(z.string().max(60)).max(ALL_PERMISSION_KEYS.length).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter role, valid email, and phone number.' });
    }

    const assignableIds = getAssignableRoles(actor.role, actor.permissions).map((r) => r.id);
    if (!assignableIds.includes(parsed.data.role)) {
      return res.status(403).json({
        error: 'Only the restaurant owner can invite a Manager. Owner role cannot be invited.',
      });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existingEmail.length > 0) {
      return res.status(409).json({
        error: 'An account with this email is already registered.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error:
          duplicatePhone.source === 'invite'
            ? 'A pending invitation already exists for this mobile number. One mobile number cannot be used twice.'
            : 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const [tenantMembers, pendingInvites, [currentTenant], [primaryBranch]] = await Promise.all([
      db.select({ id: users.id, role: users.role }).from(users).where(eq(users.tenantId, tenantId)),
      db
        .select()
        .from(teamInvitations)
        .where(and(eq(teamInvitations.tenantId, tenantId), eq(teamInvitations.status, 'pending'))),
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
      db.select().from(branches).where(eq(branches.tenantId, tenantId)).orderBy(branches.id).limit(1),
    ]);

    const now = Date.now();
    const activePendingInvites = pendingInvites.filter((inv) => new Date(inv.expiresAt).getTime() > now);

    if (activePendingInvites.some((inv) => inv.email.toLowerCase() === normalizedEmail)) {
      return res.status(409).json({
        error: 'A pending invite link already exists for this email. Copy or revoke it from Pending Invitations.',
      });
    }

    const occupiedSeats =
      tenantMembers.filter((m) => m.role !== 'customer').length + activePendingInvites.length;
    const staffLimitCheck = await enforcePlanLimit({
      tenantId,
      limitKey: 'maxStaff',
      currentCount: occupiedSeats,
      resourceLabel: 'team seats',
    });
    if (!staffLimitCheck.ok) {
      return res.status(staffLimitCheck.status).json({ error: staffLimitCheck.error });
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + TEAM_INVITE_TTL_MS);
    const chosenPermissions = sanitizeAssignablePermissionsForActor(
      actor.role,
      actor.permissions,
      parsed.data.permissions,
      parsed.data.role
    );
    const storedPermissions = serializeCustomPermissions(chosenPermissions);

    const [createdInvite] = await db
      .insert(teamInvitations)
      .values({
        tenantId,
        branchId: primaryBranch?.id ?? actor.branchId ?? null,
        token,
        email: normalizedEmail,
        phone: parsed.data.phone,
        role: parsed.data.role,
        permissionsJson: storedPermissions,
        status: 'pending',
        invitedByUserId: actor.userId,
        expiresAt,
      })
      .returning({
        id: teamInvitations.id,
        token: teamInvitations.token,
        email: teamInvitations.email,
        phone: teamInvitations.phone,
        role: teamInvitations.role,
        permissionsJson: teamInvitations.permissionsJson,
        status: teamInvitations.status,
        expiresAt: teamInvitations.expiresAt,
        createdAt: teamInvitations.createdAt,
      });

    await recordAuditLog({
      tenantId,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'team.invite_created',
      entityType: 'team_invitation',
      entityId: String(createdInvite.id),
      details: `Invited ${createdInvite.email} (${createdInvite.phone}) as ${createdInvite.role} with ${chosenPermissions.length} permission(s)`,
    });

    emitTenantEvent(tenantId, 'team:updated', {
      type: 'invite_created',
      inviteId: createdInvite.id,
    });

    res.status(201).json({
      ...createdInvite,
      effectivePermissions: chosenPermissions,
    });
  } catch (error) {
    console.error('Create team invite failed:', error);
    res.status(500).json({ error: 'Failed to generate invitation link.' });
  }
});

managementRouter.delete('/team/invites/:id', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const actor = req.auth!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid invitation ID.' });
    }

    const [existing] = await db
      .select()
      .from(teamInvitations)
      .where(and(eq(teamInvitations.id, id), eq(teamInvitations.tenantId, tenantId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Invitation not found.' });
    }

    await db
      .update(teamInvitations)
      .set({ status: 'revoked' })
      .where(and(eq(teamInvitations.id, id), eq(teamInvitations.tenantId, tenantId)));

    await recordAuditLog({
      tenantId,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'team.invite_revoked',
      entityType: 'team_invitation',
      entityId: String(id),
      details: `Revoked invite for ${existing.email}`,
    });

    emitTenantEvent(tenantId, 'team:updated', {
      type: 'invite_revoked',
      inviteId: id,
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Revoke invite failed:', error);
    res.status(500).json({ error: 'Failed to revoke invitation.' });
  }
});

managementRouter.post('/team', requirePermission('team:manage'), async (_req: AuthedRequest, res) => {
  return res.status(400).json({
    error: 'Please generate a team invitation link via /api/team/invites so staff can complete registration securely.',
  });
});

managementRouter.patch('/team/:id', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const actor = req.auth!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid team member ID.' });
    }

    const schema = z.object({
      fullName: z.string().trim().min(2, 'Enter full name').max(120).optional(),
      phone: z.string().trim().max(30).optional(),
      role: z.enum(ASSIGNABLE_TEAM_ROLE_IDS as [AssignableTeamRoleId, ...AssignableTeamRoleId[]]).optional(),
      status: z.enum(['active', 'inactive']).optional(),
      permissions: z.array(z.string().max(60)).max(ALL_PERMISSION_KEYS.length).optional(),
      newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128).optional().or(z.literal('')),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team member update.' });
    }

    const tenantUsers = await db
      .select()
      .from(users)
      .where(eq(users.tenantId, tenantId));

    const target = tenantUsers.find((u) => u.id === id && u.role !== 'customer');
    if (!target) {
      return res.status(404).json({ error: 'Team member not found.' });
    }

    const activeOwnerCount = tenantUsers.filter(
      (u) => u.role === 'owner' && u.status !== 'inactive'
    ).length;

    const guardrail = validateTeamUpdateGuardrails({
      actorUserId: actor.userId,
      actorRole: actor.role,
      actorPermissions: actor.permissions,
      targetUserId: target.id,
      targetCurrentRole: target.role,
      targetCurrentStatus: target.status,
      nextRole: parsed.data.role,
      nextStatus: parsed.data.status,
      activeOwnerCount,
    });
    if (!guardrail.ok) {
      return res.status(403).json({ error: guardrail.error || 'Action not permitted.' });
    }

    const updatePayload: Partial<typeof users.$inferInsert> = {};
    if (parsed.data.fullName !== undefined) updatePayload.fullName = parsed.data.fullName;
    if (parsed.data.phone !== undefined) {
      if (parsed.data.phone.trim() !== '') {
        const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone, {
          excludeUserId: id,
        });
        if (duplicatePhone.duplicate) {
          return res.status(409).json({
            error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
          });
        }
      }
      updatePayload.phone = parsed.data.phone;
    }
    if (parsed.data.status !== undefined) updatePayload.status = parsed.data.status;
    if (parsed.data.role !== undefined) {
      updatePayload.role = parsed.data.role;
      updatePayload.jobTitle = getRoleDefaultJobTitle(parsed.data.role);
      updatePayload.responsibilitiesJson = [parsed.data.role];
      if (parsed.data.permissions === undefined) {
        updatePayload.permissionsJson = serializeCustomPermissions(
          getDefaultPermissionsForRole(parsed.data.role)
        );
      }
    }
    if (parsed.data.permissions !== undefined && target.id !== actor.userId) {
      const nextRole = parsed.data.role || target.role;
      const sanitized = sanitizeAssignablePermissionsForActor(
        actor.role,
        actor.permissions,
        parsed.data.permissions,
        nextRole
      );
      updatePayload.permissionsJson = serializeCustomPermissions(sanitized);
    }
    if (parsed.data.newPassword && parsed.data.newPassword.length >= 8) {
      updatePayload.passwordHash = hashPassword(parsed.data.newPassword);
    }

    const [updated] = await db
      .update(users)
      .set(updatePayload)
      .where(and(eq(users.id, id), eq(users.tenantId, tenantId)))
      .returning(safeTeamColumns);

    await recordAuditLog({
      tenantId,
      actorUserId: actor.userId,
      actorName: actor.fullName,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'team.member_updated',
      entityType: 'user',
      entityId: String(updated.id),
      req,
      meta: {
        targetName: updated.fullName,
        beforeRole: target.role,
        afterRole: updated.role,
        beforeStatus: target.status,
        afterStatus: updated.status,
        permissionsChanged: parsed.data.permissions !== undefined,
        passwordReset: Boolean(parsed.data.newPassword && parsed.data.newPassword.length >= 8),
      },
      details: `Updated ${updated.fullName}: role ${target.role} → ${updated.role}, status ${target.status} → ${updated.status}${parsed.data.permissions !== undefined ? ' · permissions edited' : ''}${parsed.data.newPassword ? ' · password reset' : ''}`,
    });

    const effectivePermissions = resolveEffectivePermissions(
      updated.role,
      updated.permissionsJson
    );

    emitTenantEvent(tenantId, 'team:member_updated', {
      userId: updated.id,
      role: updated.role,
      status: updated.status,
      effectivePermissions,
    });

    res.json({
      ...updated,
      effectivePermissions,
    });
  } catch (error) {
    console.error('Update team member failed:', error);
    res.status(500).json({ error: 'Failed to update team member.' });
  }
});

managementRouter.delete('/team/:id', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const actor = req.auth!;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid team member ID.' });
    }

    const tenantUsers = await db
      .select()
      .from(users)
      .where(eq(users.tenantId, tenantId));

    const target = tenantUsers.find((u) => u.id === id && u.role !== 'customer');
    if (!target) {
      return res.status(404).json({ error: 'Team member not found.' });
    }

    const check = canEditOrRemoveTarget({
      actorUserId: actor.userId,
      actorRole: actor.role,
      actorPermissions: actor.permissions,
      targetUserId: target.id,
      targetRole: target.role,
      action: 'delete',
    });
    if (!check.allowed) {
      return res.status(403).json({ error: check.reason || 'Action not permitted.' });
    }

    await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.tenantId, tenantId)));

    await recordAuditLog({
      tenantId,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'team.member_deleted',
      entityType: 'user',
      entityId: String(id),
      details: `Removed ${target.fullName} (${target.email})`,
    });

    emitTenantEvent(tenantId, 'team:member_deleted', {
      userId: id,
    });

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete team member failed:', error);
    res.status(500).json({ error: 'Failed to remove team member.' });
  }
});

managementRouter.post('/staff/members', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email(),
      phone: z.string().trim().min(6).max(30),
      branchId: z.number().int().positive(),
      role: z.string().trim().min(2).max(40),
      jobTitle: z.string().trim().min(2).max(80),
      responsibilitiesJson: z.array(z.string()).min(1),
      shiftSchedule: z.string().trim().max(80).default('11:00 AM – 09:00 PM'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff details.' });

    const existingEmail = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()))
      .limit(1);
    if (existingEmail.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: `staff-${tenantId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantId,
        ...parsed.data,
        permissionsJson: parsed.data.responsibilitiesJson.map((r) => `${r}:operate`),
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10),
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create staff failed:', error);
    res.status(500).json({ error: 'Failed to add staff member.' });
  }
});

managementRouter.patch('/staff/members/:id', requirePermission('team:manage'), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    const schema = z.object({
      responsibilitiesJson: z.array(z.string()).min(1).optional(),
      status: z.enum(['active', 'on_leave', 'inactive']).optional(),
      shiftSchedule: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid staff update.' });

    const [updated] = await db
      .update(users)
      .set(parsed.data)
      .where(and(eq(users.id, id), eq(users.tenantId, tenantId)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Staff member not found.' });

    res.json(updated);
  } catch (error) {
    console.error('Update staff failed:', error);
    res.status(500).json({ error: 'Failed to update staff member.' });
  }
});

managementRouter.post(
  '/staff/tasks',
  requireAnyPermission(['tables:clean', 'guest:calls', 'waiter:serve', 'tables:view', 'tables:manage', 'team:manage']),
  async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      branchId: z.number().int().positive(),
      title: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(40),
      tableId: z.number().int().positive().nullable().optional(),
      assignedToUserId: z.number().int().positive().nullable().optional(),
      assignedToName: z.string().trim().max(100).default('Housekeeping Team'),
      priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
      checklistJson: z
        .array(z.object({ label: z.string(), done: z.boolean() }))
        .default([
          { label: 'Complete primary sanitization', done: false },
          { label: 'Inspect area for readiness', done: false },
        ]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid task payload.' });

    const [created] = await db
      .insert(staffTasks)
      .values({
        tenantId,
        branchId: parsed.data.branchId,
        title: parsed.data.title,
        category: parsed.data.category,
        tableId: parsed.data.tableId ?? null,
        assignedToUserId: parsed.data.assignedToUserId ?? null,
        assignedToName: parsed.data.assignedToName,
        priority: parsed.data.priority,
        status: 'pending',
        checklistJson: parsed.data.checklistJson,
        dueAt: new Date(Date.now() + 30 * 60000),
      })
      .returning();

    emitTenantEvent(tenantId, 'task:created', created);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create task failed:', error);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

// Update Task Checklist or Status -> Auto-unlocks Table from cleaning_required to available!
managementRouter.patch('/staff/tasks/:id', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['pending', 'in_progress', 'completed', 'verified']).optional(),
      checklistJson: z.array(z.object({ label: z.string(), done: z.boolean() })).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid task update.' });

    const [existing] = await db
      .select()
      .from(staffTasks)
      .where(and(eq(staffTasks.id, id), eq(staffTasks.tenantId, tenantId)));
    if (!existing) return res.status(404).json({ error: 'Task not found.' });

    const actorRole = req.auth!.role;
    const actorPermissions = req.auth!.permissions;
    const allowedForTask =
      existing.category === 'table_cleaning'
        ? ['tables:clean', 'waiter:serve', 'tables:manage'] as const
        : existing.category === 'guest_call' || existing.category === 'service_call'
        ? ['guest:calls', 'waiter:serve', 'tables:manage'] as const
        : ['tables:clean', 'guest:calls', 'waiter:serve', 'tables:view', 'tables:manage', 'team:manage'] as const;

    if (!allowedForTask.some((perm) => userHasPermission(actorRole, actorPermissions, perm))) {
      return res.status(403).json({
        error: 'You do not have permission to update this task. Ask the restaurant owner or manager to update your permissions.',
      });
    }

    const nextStatus = parsed.data.status || existing.status;
    const nextChecklist = parsed.data.checklistJson || existing.checklistJson;
    const isFinished = nextStatus === 'completed' || nextStatus === 'verified';

    const [updated] = await db
      .update(staffTasks)
      .set({
        status: nextStatus,
        checklistJson: isFinished
          ? nextChecklist.map((c) => ({ ...c, done: true }))
          : nextChecklist,
        verifiedByName: nextStatus === 'verified' ? req.auth!.fullName : existing.verifiedByName,
        completedAt: isFinished ? new Date() : existing.completedAt,
      })
      .where(eq(staffTasks.id, id))
      .returning();

    // Critical Automation Loop: Table becomes Available ONLY when cleaning task completes!
    if (isFinished && existing.tableId && existing.category === 'table_cleaning') {
      const [updatedTable] = await db
        .update(diningTables)
        .set({ status: 'available', currentGuests: 0 })
        .where(
          and(
            eq(diningTables.id, existing.tableId),
            eq(diningTables.tenantId, tenantId),
            eq(diningTables.status, 'cleaning_required')
          )
        )
        .returning();

      if (updatedTable) {
        emitTenantEvent(tenantId, 'table:updated', updatedTable);
        await createNotification({
          tenantId,
          branchId: existing.branchId,
          targetRole: 'waiter',
          title: `Table ${updatedTable.tableNumber} Ready for Guests`,
          message: `Sanitization completed by ${req.auth!.fullName}. Table is now available.`,
          type: 'cleaning',
        });
      }
    }

    emitTenantEvent(tenantId, 'task:updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Update task failed:', error);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

managementRouter.post('/staff/attendance', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      branchId: z.number().int().positive(),
      userId: z.number().int().positive(),
      staffName: z.string().trim().min(1),
      status: z.enum(['present', 'late', 'leave_requested', 'leave_approved', 'absent']),
      leaveReason: z.string().trim().max(240).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid attendance payload.' });

    const [created] = await db
      .insert(staffAttendance)
      .values({
        tenantId,
        branchId: parsed.data.branchId,
        userId: parsed.data.userId,
        staffName: parsed.data.staffName,
        attendanceDate: new Date().toISOString().slice(0, 10),
        checkInTime: new Date().toTimeString().slice(0, 5),
        status: parsed.data.status,
        leaveReason: parsed.data.leaveReason,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Attendance error:', error);
    res.status(500).json({ error: 'Failed to record attendance.' });
  }
});

// ---------- BRANCHES, STOREFRONT CUSTOMIZATION & SETTINGS ----------

managementRouter.post('/branches', requireRoles(['owner']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      city: z.string().trim().min(2).max(80),
      address: z.string().trim().min(5).max(240),
      phone: z.string().trim().max(30).default(''),
      managerName: z.string().trim().max(80).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid branch details.' });

    // Enforce Subscription Plan Branch Limits
    const existingBranches = await db.select().from(branches).where(eq(branches.tenantId, tenantId));
    const branchLimitCheck = await enforcePlanLimit({
      tenantId,
      limitKey: 'maxBranches',
      currentCount: existingBranches.length,
      resourceLabel: 'branches',
    });
    if (!branchLimitCheck.ok) {
      return res.status(branchLimitCheck.status).json({ error: branchLimitCheck.error });
    }

    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const [created] = await db
      .insert(branches)
      .values({ tenantId, slug, ...parsed.data })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create branch failed:', error);
    res.status(500).json({ error: 'Failed to create branch.' });
  }
});

managementRouter.patch('/settings', requireAnyPermission(['website:manage', 'team:manage']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      slug: z.string().trim().max(80).optional(),
      tagline: z.string().trim().max(180).optional(),
      description: z.string().trim().max(500).optional(),
      logoUrl: z
        .string()
        .trim()
        .refine(
          (val) => val === '' || isValidDishImageUrl(val),
          'Logo must be a valid PNG, JPG, or WEBP image.'
        )
        .optional(),
      coverImageUrl: z
        .string()
        .trim()
        .refine(
          (val) => val === '' || isValidDishImageUrl(val),
          'Cover photo must be a valid PNG, JPG, or WEBP image.'
        )
        .optional(),
      brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      email: z.string().trim().email('Enter a valid business email').max(140).optional().or(z.literal('')),
      phone: z.string().trim().max(30).optional(),
      address: z.string().trim().max(260).optional(),
      state: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      gstin: z.string().trim().max(30).optional(),
      businessHours: z.string().trim().max(80).optional(),
      taxRatePercent: z.number().min(0).max(28).optional(),
      taxInclusive: z.boolean().optional(),
      serviceChargePercent: z.number().min(0).max(20).optional(),
      serviceChargeLabel: z.string().trim().max(40).optional(),
      deliveryChargeInr: z.number().int().min(0).max(500).optional(),
      onlineOrderingEnabled: z.boolean().optional(),
      loyaltyPointsPer100Inr: z.number().int().min(0).max(100).optional(),
      planId: z.number().int().positive().optional(),
      billingCycle: z.enum(['monthly', 'yearly']).optional(),
      instagram: z.string().trim().max(160).optional(),
      websiteGallery: z
        .array(
          z.object({
            id: z.string().trim().min(1).max(80),
            url: z
              .string()
              .trim()
              .refine((val) => isValidDishImageUrl(val), 'Each gallery photo must be a valid JPG, PNG, or WEBP image.'),
            caption: z.string().trim().max(140).optional().default(''),
            category: z.string().trim().max(40).optional().default('Ambience'),
          })
        )
        .max(500, 'You can upload up to 500 gallery photos.')
        .optional(),
      websiteEnabled: z.boolean().optional(),
      seo: z
        .object({
          metaTitle: z.string().trim().max(120).optional().default(''),
          metaDescription: z.string().trim().max(320).optional().default(''),
          keywords: z.string().trim().max(300).optional().default(''),
          googleTagId: z.string().trim().max(40).optional().default(''),
          googleSiteVerification: z.string().trim().max(320).optional().default(''),
        })
        .optional(),
      upiId: z
        .string()
        .trim()
        .max(120)
        .refine(
          (val) => val === '' || /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(val),
          'Enter a valid UPI ID (for example: restaurant@okaxis or 9876543210@ybl).'
        )
        .optional(),
      manualBillingUseUpiQr: z.boolean().optional(),
      autoCleaningRequestOnComplete: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid settings update.',
      });
    }

    const isOwner = req.auth!.role === 'owner' || req.auth!.role === 'super_admin';
    const websiteOnlyKeys = new Set([
      'slug',
      'tagline',
      'brandColor',
      'coverImageUrl',
      'websiteGallery',
      'seo',
      'websiteEnabled',
    ]);
    const submittedKeys = Object.keys(parsed.data).filter(
      (k) => parsed.data[k as keyof typeof parsed.data] !== undefined
    );
    const hasBusinessKey = submittedKeys.some((k) => !websiteOnlyKeys.has(k));

    if (!isOwner) {
      if (hasBusinessKey) {
        return res.status(403).json({
          error: 'Only the restaurant owner can update business details, billing settings, or subscription plans.',
        });
      }
      if (!userHasPermission(req.auth!.role, req.auth!.permissions, 'website:manage')) {
        return res.status(403).json({
          error: 'You do not have permission to update website settings.',
        });
      }
    }

    const { websiteGallery, seo, websiteEnabled, upiId, manualBillingUseUpiQr, autoCleaningRequestOnComplete, taxInclusive, serviceChargeLabel, instagram, slug, state, city, ...directFields } = parsed.data;
    const updatePayload: Record<string, unknown> = { ...directFields };

    if (slug !== undefined) {
      const slugCheck = validateWebsiteSlug(slug);
      if (!slugCheck.ok) {
        return res.status(400).json({ error: slugCheck.error || 'Invalid website link slug.' });
      }
      const conflict = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(and(eq(tenants.slug, slugCheck.slug), ne(tenants.id, tenantId)))
        .limit(1);
      if (conflict.length > 0) {
        return res.status(409).json({
          error: `The shop link "/shop/${slugCheck.slug}" is already used by another restaurant. Please choose a different link.`,
        });
      }
      updatePayload.slug = slugCheck.slug;
    }

    if (
      websiteGallery !== undefined ||
      seo !== undefined ||
      websiteEnabled !== undefined ||
      upiId !== undefined ||
      manualBillingUseUpiQr !== undefined ||
      autoCleaningRequestOnComplete !== undefined ||
      taxInclusive !== undefined ||
      serviceChargeLabel !== undefined ||
      instagram !== undefined
    ) {
      const [existingTenant] = await db
        .select({ socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      const currentSocial = {
        ...(existingTenant?.socialLinksJson || {}),
      } as Record<string, unknown>;

      if (websiteEnabled !== undefined) {
        currentSocial.websiteEnabled = websiteEnabled;
      }

      if (upiId !== undefined) {
        currentSocial.upiId = upiId.trim().toLowerCase();
      }

      if (manualBillingUseUpiQr !== undefined) {
        currentSocial.manualBillingUseUpiQr = manualBillingUseUpiQr;
      }

      if (autoCleaningRequestOnComplete !== undefined) {
        currentSocial.autoCleaningRequestOnComplete = autoCleaningRequestOnComplete;
      }

      if (taxInclusive !== undefined) {
        currentSocial.taxInclusive = taxInclusive;
      }

      if (serviceChargeLabel !== undefined) {
        const cleanLabel = serviceChargeLabel.trim();
        if (cleanLabel) {
          currentSocial.serviceChargeLabel = cleanLabel;
        } else {
          delete currentSocial.serviceChargeLabel;
        }
      }

      if (instagram !== undefined) {
        const cleanIg = instagram.trim();
        if (cleanIg) {
          currentSocial.instagram = cleanIg;
        } else {
          delete currentSocial.instagram;
        }
      }

      if (websiteGallery !== undefined) {
        if (websiteGallery.length > 0) {
          const galleryLimitCheck = await enforcePlanLimit({
            tenantId,
            limitKey: 'maxGalleryPhotos',
            currentCount: 0,
            incomingCount: websiteGallery.length,
            resourceLabel: 'gallery photos',
          });
          if (!galleryLimitCheck.ok) {
            return res.status(galleryLimitCheck.status).json({ error: galleryLimitCheck.error });
          }
        }
        currentSocial.websiteGallery = websiteGallery.map((img) => ({
          id: img.id,
          url: img.url,
          caption: img.caption || '',
          category: img.category || 'Ambience',
        }));
      }

      if (seo !== undefined) {
        const cleanTagId = normalizeGoogleTagId(seo.googleTagId);
        if (cleanTagId === null) {
          return res.status(400).json({
            error: 'Enter a valid Google Tag ID (for example G-XXXXXXXXXX or AW-XXXXXXXXX).',
          });
        }
        const cleanVerification = extractGoogleVerificationCode(seo.googleSiteVerification);
        if (cleanVerification === null) {
          return res.status(400).json({
            error: 'Enter a valid Google Search Console verification code or meta tag.',
          });
        }
        currentSocial.seo = {
          metaTitle: seo.metaTitle || '',
          metaDescription: seo.metaDescription || '',
          keywords: seo.keywords || '',
          googleTagId: cleanTagId,
          googleSiteVerification: cleanVerification,
        };
      }

      updatePayload.socialLinksJson = currentSocial;
    }

    if (
      upiId !== undefined ||
      manualBillingUseUpiQr !== undefined ||
      directFields.taxRatePercent !== undefined ||
      directFields.serviceChargePercent !== undefined ||
      serviceChargeLabel !== undefined ||
      directFields.deliveryChargeInr !== undefined ||
      taxInclusive !== undefined
    ) {
      const changed: string[] = [];
      if (upiId !== undefined) changed.push(`UPI → ${upiId.trim().toLowerCase() || 'cleared'}`);
      if (manualBillingUseUpiQr !== undefined) changed.push(`manualUpiQr → ${manualBillingUseUpiQr ? 'on' : 'off'}`);
      if (directFields.taxRatePercent !== undefined) changed.push(`tax → ${directFields.taxRatePercent}%`);
      if (directFields.serviceChargePercent !== undefined) changed.push(`service → ${directFields.serviceChargePercent}%`);
      if (serviceChargeLabel !== undefined) changed.push(`serviceLabel → ${serviceChargeLabel.trim() || 'Service Charge'}`);
      if (directFields.deliveryChargeInr !== undefined) changed.push(`delivery → ₹${directFields.deliveryChargeInr}`);
      if (taxInclusive !== undefined) changed.push(`taxInclusive → ${taxInclusive ? 'yes' : 'no'}`);
      void recordAuditLog({
        tenantId,
        actorUserId: req.auth!.userId,
        actorName: req.auth!.fullName,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: upiId !== undefined ? 'UPI_ID_CHANGED' : 'SHOP_SETTINGS_UPDATED',
        entityType: 'tenant_settings',
        entityId: tenantId,
        req,
        meta: {
          upiChanged: upiId !== undefined,
          taxRatePercent: directFields.taxRatePercent,
          serviceChargePercent: directFields.serviceChargePercent,
          deliveryChargeInr: directFields.deliveryChargeInr,
        },
        details: `Updated billing settings: ${changed.join(' · ')}`,
      });
    }

    const isLightResponse = req.query.light === '1' || req.query.light === 'true';

    let updated: typeof tenants.$inferSelect | undefined;
    if (isLightResponse) {
      await db
        .update(tenants)
        .set(updatePayload)
        .where(eq(tenants.id, tenantId));
    } else {
      const [row] = await db
        .update(tenants)
        .set(updatePayload)
        .where(eq(tenants.id, tenantId))
        .returning();
      updated = row;
    }

    if (state !== undefined || city !== undefined || directFields.address !== undefined || directFields.phone !== undefined || directFields.businessHours !== undefined) {
      const branchPatch: Record<string, unknown> = {};
      if (city?.trim()) {
        branchPatch.city = city.trim();
        branchPatch.name = `${city.trim()} Main Outlet`;
      } else if (state?.trim()) {
        branchPatch.city = state.trim();
        branchPatch.name = `${state.trim()} Main Outlet`;
      }
      if (directFields.address !== undefined) branchPatch.address = directFields.address;
      if (directFields.phone !== undefined) branchPatch.phone = directFields.phone;
      if (directFields.businessHours !== undefined) branchPatch.openingHours = directFields.businessHours;
      if (Object.keys(branchPatch).length > 0) {
        await db
          .update(branches)
          .set(branchPatch)
          .where(and(eq(branches.tenantId, tenantId), eq(branches.slug, 'main-outlet')))
          .catch(() => {});
      }
    }

    if (parsed.data.planId !== undefined) {
      void fireAutoBroadcastForTenant({
        triggerKey: 'new_plan_subscribed',
        tenantId,
      }).catch((err) => console.error('Auto broadcast (new_plan_subscribed) failed:', err));
    }

    if (isLightResponse) {
      return res.json({ ok: true, id: tenantId, slug: updatePayload.slug });
    }
    res.json(updated ? sanitizeTenantForClient(updated) : updated);
  } catch (error) {
    console.error('Settings update failed:', error);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

// ---------- NOTIFICATIONS, GLOBAL SEARCH, EXPORTS & SUPPORT ----------

let notificationPrefsTableEnsured = false;

async function ensureNotificationPreferencesTable(): Promise<void> {
  if (notificationPrefsTableEnsured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INTEGER PRIMARY KEY,
      tenant_id INTEGER NOT NULL,
      prefs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  notificationPrefsTableEnsured = true;
}

async function getUserNotificationPreferences(userId: number): Promise<NotificationPreferencesMap> {
  await ensureNotificationPreferencesTable();
  const result = await db.execute(
    sql`SELECT prefs_json FROM notification_preferences WHERE user_id = ${userId} LIMIT 1`
  );
  const rows = Array.isArray((result as any)?.rows)
    ? (result as any).rows
    : Array.isArray(result)
    ? result
    : [];
  return normalizeNotificationPreferences(rows[0]?.prefs_json);
}

managementRouter.get('/notifications/preferences', async (req: AuthedRequest, res) => {
  try {
    const preferences = await getUserNotificationPreferences(req.auth!.userId);
    res.json({ preferences });
  } catch (error) {
    console.error('Load notification preferences failed:', error);
    res.status(500).json({ error: 'Failed to load notification settings.' });
  }
});

managementRouter.patch('/notifications/preferences', async (req: AuthedRequest, res) => {
  try {
    await ensureNotificationPreferencesTable();
    const userId = req.auth!.userId;
    const tenantId = req.auth!.tenantId;
    const current = await getUserNotificationPreferences(userId);
    const incoming = req.body?.preferences ?? req.body;
    const merged = normalizeNotificationPreferences({
      ...current,
      ...(incoming && typeof incoming === 'object' ? incoming : {}),
    });

    await db.execute(sql`
      INSERT INTO notification_preferences (user_id, tenant_id, prefs_json, updated_at)
      VALUES (${userId}, ${tenantId}, ${JSON.stringify(merged)}::jsonb, NOW())
      ON CONFLICT (user_id) DO UPDATE
        SET prefs_json = EXCLUDED.prefs_json,
            tenant_id = EXCLUDED.tenant_id,
            updated_at = NOW()
    `);

    res.json({ ok: true, preferences: merged });
  } catch (error) {
    console.error('Update notification preferences failed:', error);
    res.status(500).json({ error: 'Failed to save notification settings.' });
  }
});

managementRouter.get('/notifications', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const [rows, preferences] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.tenantId, tenantId))
        .orderBy(desc(notifications.createdAt))
        .limit(60),
      getUserNotificationPreferences(req.auth!.userId).catch(() =>
        normalizeNotificationPreferences(null)
      ),
    ]);
    const filtered = rows
      .filter((row) => isNotificationTypeEnabled(row.type, preferences))
      .slice(0, 40);
    res.json(filtered);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

managementRouter.post('/notifications/mark-all-read', async (req: AuthedRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.tenantId, req.auth!.tenantId));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

managementRouter.delete('/notifications/:id', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const notifId = Number(req.params.id);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }

    const [deleted] = await db
      .delete(notifications)
      .where(and(eq(notifications.id, notifId), eq(notifications.tenantId, tenantId)))
      .returning({ id: notifications.id });

    if (!deleted) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    emitTenantEvent(tenantId, 'notification:created', { deletedId: deleted.id });
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete notification.' });
  }
});

managementRouter.get('/search', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) {
      return res.json({ orders: [], menuItems: [], customers: [], inventory: [], tables: [] });
    }

    const [ordRows, menuRows, custRows, invRows, tblRows] = await Promise.all([
      db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)).limit(50),
      db.select().from(menuItems).where(eq(menuItems.tenantId, tenantId)),
      db.select().from(customers).where(eq(customers.tenantId, tenantId)),
      db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)),
      db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
    ]);

    res.json({
      orders: ordRows
        .filter((o) => o.orderNumber.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q))
        .slice(0, 6),
      menuItems: menuRows.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 6),
      customers: custRows
        .filter((c) => c.fullName.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q))
        .slice(0, 6),
      inventory: invRows.filter((i) => i.name.toLowerCase().includes(q)).slice(0, 6),
      tables: tblRows
        .filter((t) => t.tableNumber.toLowerCase().includes(q) || t.zone.toLowerCase().includes(q))
        .slice(0, 6),
    });
  } catch (error) {
    res.status(500).json({ error: 'Search failed.' });
  }
});

managementRouter.get('/export/:report', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const report = req.params.report;

    if (report === 'sales') {
      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.tenantId, tenantId))
        .orderBy(desc(orders.createdAt));
      const csv = rowsToCsv(
        ['Order Number', 'Date', 'Type', 'Customer', 'Status', 'Payment', 'Subtotal (INR)', 'Discount (INR)', 'GST (INR)', 'Service Charge (INR)', 'Total (INR)'],
        rows.map((o) => [
          o.orderNumber,
          new Date(o.createdAt).toISOString(),
          o.orderType,
          o.customerName,
          o.status,
          o.paymentStatus,
          o.subtotalInr,
          o.discountInr,
          o.taxInr,
          o.serviceChargeInr,
          o.totalInr,
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="restocraft-sales-report.csv"');
      return res.send(csv);
    }

    if (report === 'inventory') {
      const rows = await db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.tenantId, tenantId));
      const csv = rowsToCsv(
        ['Ingredient', 'Category', 'Current Stock', 'Unit', 'Min Threshold', 'Unit Cost (INR)', 'Valuation (INR)', 'Batch', 'Expiry'],
        rows.map((i) => [
          i.name,
          i.category,
          i.currentStock,
          i.unit,
          i.minThreshold,
          i.unitCostInr,
          roundInr(i.currentStock * i.unitCostInr),
          i.batchNumber,
          i.expiryDate,
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="restocraft-inventory-report.csv"');
      return res.send(csv);
    }

    if (report === 'expenses') {
      const rows = await db
        .select()
        .from(expenses)
        .where(eq(expenses.tenantId, tenantId))
        .orderBy(desc(expenses.createdAt));
      const csv = rowsToCsv(
        ['Date', 'Category', 'Title', 'Vendor', 'Method', 'Amount (INR)', 'Recorded By'],
        rows.map((e) => [e.expenseDate, e.category, e.title, e.vendorName, e.paymentMethod, e.amountInr, e.recordedByName])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="restocraft-expenses-report.csv"');
      return res.send(csv);
    }

    if (report === 'customers') {
      const rows = await db
        .select()
        .from(customers)
        .where(eq(customers.tenantId, tenantId));
      const csv = rowsToCsv(
        ['Name', 'Phone', 'Email', 'Orders', 'Total Spent (INR)', 'Wallet Balance (INR)', 'Marketing Consent'],
        rows.map((c) => [c.fullName, c.phone, c.email, c.orderCount, c.totalSpentInr, c.walletBalanceInr, c.marketingConsent ? 'Yes' : 'No'])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="restocraft-customers-report.csv"');
      return res.send(csv);
    }

    return res.status(400).json({ error: 'Unknown export report type.' });
  } catch (error) {
    console.error('Export failed:', error);
    res.status(500).json({ error: 'Failed to export report.' });
  }
});

function parseTicketId(raw: string): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

managementRouter.get('/support', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.tenantId, req.auth!.tenantId))
      .orderBy(desc(supportTickets.updatedAt), desc(supportTickets.createdAt));
    res.json(rows);
  } catch (error) {
    console.error('Support tickets fetch failed:', error);
    res.status(500).json({ error: 'Failed to load support tickets.' });
  }
});

managementRouter.get('/support/:id', async (req: AuthedRequest, res) => {
  try {
    const id = parseTicketId(String(req.params.id || ''));
    if (!id) return res.status(400).json({ error: 'Invalid ticket ID.' });

    const [ticket] = await db
      .select()
      .from(supportTickets)
      .where(
        and(eq(supportTickets.id, id), eq(supportTickets.tenantId, req.auth!.tenantId))
      )
      .limit(1);

    if (!ticket) return res.status(404).json({ error: 'Support ticket not found.' });
    res.json(ticket);
  } catch (error) {
    console.error('Support ticket fetch failed:', error);
    res.status(500).json({ error: 'Failed to load support ticket.' });
  }
});

managementRouter.post('/support', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      subject: z
        .string()
        .trim()
        .min(4, 'Subject must be at least 4 characters.')
        .max(160, 'Subject cannot exceed 160 characters.'),
      category: z
        .enum(['Billing', 'Technical', 'POS Hardware', 'Menu Setup', 'Feature Request'])
        .default('Technical'),
      priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
      message: z
        .string()
        .trim()
        .min(4, 'Please describe your issue in at least 4 characters.')
        .max(2000, 'Description cannot exceed 2000 characters.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please provide ticket subject and description.',
      });
    }

    const now = new Date();
    const [created] = await db
      .insert(supportTickets)
      .values({
        tenantId: req.auth!.tenantId,
        subject: parsed.data.subject,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: 'open',
        createdByName: req.auth!.fullName,
        messagesJson: [
          {
            sender: req.auth!.fullName,
            role: req.auth!.role,
            text: parsed.data.message,
            at: now.toISOString(),
          },
        ],
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'SUPPORT_TICKET_CREATED',
      entityType: 'support_ticket',
      entityId: created.id,
      details: `Created ticket #${created.id}: ${created.subject} (${created.category}, ${created.priority})`,
    });

    emitTenantEvent(req.auth!.tenantId, 'support:updated', { ticketId: created.id, action: 'created' });
    res.status(201).json(created);
  } catch (error) {
    console.error('Support ticket create failed:', error);
    res.status(500).json({ error: 'Failed to create support ticket.' });
  }
});

managementRouter.delete(
  '/support/:id',
  requireRoles(['owner', 'manager']),
  async (req: AuthedRequest, res) => {
    try {
      const id = parseTicketId(String(req.params.id || ''));
      if (!id) return res.status(400).json({ error: 'Invalid ticket ID.' });

      const [deleted] = await db
        .delete(supportTickets)
        .where(
          and(eq(supportTickets.id, id), eq(supportTickets.tenantId, req.auth!.tenantId))
        )
        .returning();

      if (!deleted) return res.status(404).json({ error: 'Support ticket not found.' });

      await recordAuditLog({
        tenantId: req.auth!.tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'SUPPORT_TICKET_DELETED',
        entityType: 'support_ticket',
        entityId: deleted.id,
        details: `Deleted ticket #${deleted.id}: ${deleted.subject}`,
      });

      emitTenantEvent(req.auth!.tenantId, 'support:updated', { ticketId: deleted.id, action: 'deleted' });
      res.json({ ok: true, id: deleted.id });
    } catch (error) {
      console.error('Support ticket delete failed:', error);
      res.status(500).json({ error: 'Failed to delete support ticket.' });
    }
  }
);

// Platform Admin routes are mounted via src/server/routes/superAdmin.ts (strictly requirePlatformAdmin).


// ---------- AI BUSINESS INTELLIGENCE ASSISTANT (SERVER-SIDE GEMINI 4 HYDROGEN) ----------

managementRouter.post('/ai/assistant', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const question = String(req.body?.question || '').trim();
    if (question.length < 2) {
      return res.status(400).json({ error: 'Please ask a question about your restaurant operations.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API key is not configured in server secrets. Please configure GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    // Gather live, strictly tenant-scoped operational snapshot from PostgreSQL
    const [
      tenantRows,
      branchRows,
      orderRows,
      orderItemRows,
      paymentRows,
      inventoryRows,
      expenseRows,
      feedbackRows,
      menuRows,
      recipeRows,
    ] = await Promise.all([
      db.select().from(tenants).where(eq(tenants.id, tenantId)),
      db.select().from(branches).where(eq(branches.tenantId, tenantId)),
      db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)).limit(100),
      db.select().from(orderItems).where(eq(orderItems.tenantId, tenantId)),
      db.select().from(payments).where(eq(payments.tenantId, tenantId)),
      db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)),
      db.select().from(expenses).where(eq(expenses.tenantId, tenantId)),
      db.select().from(customerFeedback).where(eq(customerFeedback.tenantId, tenantId)),
      db.select().from(menuItems).where(eq(menuItems.tenantId, tenantId)),
      db.select().from(recipes).where(eq(recipes.tenantId, tenantId)),
    ]);

    const invMap = new Map(inventoryRows.map((i) => [i.id, i]));
    const itemSales = new Map<string, { qty: number; revenueInr: number }>();
    for (const oi of orderItemRows) {
      if (oi.kitchenStatus === 'cancelled') continue;
      const cur = itemSales.get(oi.itemName) || { qty: 0, revenueInr: 0 };
      cur.qty += oi.quantity;
      cur.revenueInr = roundInr(cur.revenueInr + oi.lineTotalInr);
      itemSales.set(oi.itemName, cur);
    }

    const foodCosts = menuRows.map((m) => {
      const recs = recipeRows.filter((r) => r.menuItemId === m.id);
      const c = calculateRecipeFoodCostPercent(
        m.priceInr,
        recs.map((r) => ({
          quantityRequired: r.quantityRequired,
          unitCostInr: invMap.get(r.inventoryItemId)?.unitCostInr || 0,
        }))
      );
      return { name: m.name, priceInr: m.priceInr, ingredientCostInr: c.ingredientCostInr, foodCostPercent: c.foodCostPercent };
    });

    const businessSnapshot = {
      restaurant: tenantRows[0]?.name,
      branches: branchRows.map((b) => ({
        name: b.name,
        city: b.city,
        orders: orderRows.filter((o) => o.branchId === b.id && o.status !== 'cancelled').length,
        revenueInr: roundInr(
          paymentRows
            .filter((p) => p.branchId === b.id && p.status === 'completed')
            .reduce((s, p) => s + p.amountInr, 0)
        ),
      })),
      totalCollectedRevenueInr: roundInr(
        paymentRows.filter((p) => p.status === 'completed').reduce((s, p) => s + p.amountInr, 0)
      ),
      totalExpensesInr: roundInr(expenseRows.reduce((s, e) => s + e.amountInr, 0)),
      topSellingItems: Array.from(itemSales.entries())
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.revenueInr - a.revenueInr)
        .slice(0, 8),
      lowStockIngredients: inventoryRows
        .filter((i) => i.currentStock <= i.minThreshold)
        .map((i) => ({ name: i.name, currentStock: i.currentStock, minThreshold: i.minThreshold, unit: i.unit })),
      recipeFoodCosts: foodCosts.filter((f) => f.ingredientCostInr > 0),
      recentFeedback: feedbackRows.slice(0, 6).map((f) => ({ rating: f.rating, comment: f.comment })),
    };

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Authorized Restaurant Database Snapshot (INR):\n${JSON.stringify(
        businessSnapshot,
        null,
        2
      )}\n\nRestaurant Owner Question: ${question}`,
      config: {
        systemInstruction:
          'You are the RestoCraft Business Intelligence Advisor for an Indian hospitality organization. Answer strictly using the provided authorized database snapshot in INR (₹). Always separate Recorded Facts from Actionable Recommendations. Be concise, precise, executive-ready, and never claim you modified prices, inventory, or financial records.',
      },
    });

    res.json({
      answer: response.text || 'Unable to generate insight for this query.',
      generatedAt: new Date().toISOString(),
      model: 'gemini-4-hydrogen',
    });
  } catch (error: unknown) {
    console.error('AI assistant error:', error);
    const msg = error instanceof Error ? error.message : 'AI assistant request failed.';
    res.status(502).json({ error: msg });
  }
});

// ---------- WHATSAPP ACCOUNT LINKING & INTEGRATION ----------

// WhatsFlow Pro Headless WhatsApp REST API Proxy (server-side PIN protection)
managementRouter.use('/whatsflow', requirePermission('whatsapp:manage'), whatsflowRouter);

function getTenantWhatsAppSecrets(socialJson: unknown): {
  officialAccessToken: string;
  officialWebhookVerifyToken: string;
  qrGatewayPin: string;
} {
  const raw =
    socialJson && typeof socialJson === 'object'
      ? ((socialJson as Record<string, unknown>).whatsappSecrets as Record<string, unknown> | undefined)
      : undefined;
  return {
    officialAccessToken:
      typeof raw?.officialAccessToken === 'string' ? raw.officialAccessToken.trim() : '',
    officialWebhookVerifyToken:
      typeof raw?.officialWebhookVerifyToken === 'string'
        ? raw.officialWebhookVerifyToken.trim()
        : '',
    qrGatewayPin: typeof raw?.qrGatewayPin === 'string' ? raw.qrGatewayPin.trim() : '',
  };
}

function parseQrSlot(raw: string): WhatsAppQrSlotNumber | null {
  if (raw === '1') return 1;
  if (raw === '2') return 2;
  return null;
}

async function assertGatewayHostIsPublic(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  error?: string;
}> {
  const parsed = validateWhatsAppGatewayUrl(rawUrl);
  if (!parsed.ok || !parsed.hostname) {
    return { ok: false, url: '', error: parsed.error || 'Invalid gateway URL.' };
  }

  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records.length) {
      return { ok: false, url: '', error: 'Gateway hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          url: '',
          error: 'Gateway hostname resolves to a private or reserved IP address, which is blocked.',
        };
      }
    }
  } catch {
    return {
      ok: false,
      url: '',
      error: 'Could not reach the gateway hostname. Verify the URL and DNS setup.',
    };
  }

  return { ok: true, url: parsed.url };
}

async function checkGatewayHostIfResolvable(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  error?: string;
}> {
  const parsed = validateWhatsAppGatewayUrl(rawUrl);
  if (!parsed.ok || !parsed.hostname) {
    return { ok: false, url: '', error: parsed.error || 'Invalid gateway URL.' };
  }

  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          url: '',
          error: 'Gateway hostname resolves to a private or reserved IP address, which is blocked.',
        };
      }
    }
  } catch {
    // Allow saving a valid public hostname before DNS propagation completes; outbound proxy checks strictly.
  }

  return { ok: true, url: parsed.url };
}

function isSafeDataImageUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[a-zA-Z0-9+/=\s]+$/.test(value.trim())
  );
}

async function buildWhatsAppApiResponse(req: AuthedRequest, tenantId: number) {
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  if (!tenant) {
    return null;
  }

  const [firstTable] = await db
    .select({ qrToken: diningTables.qrToken })
    .from(diningTables)
    .where(eq(diningTables.tenantId, tenantId))
    .orderBy(diningTables.id)
    .limit(1);

  const account = extractWhatsAppAccountFromSocialJson(tenant.socialLinksJson, tenant.name);
  const chatUrl = account.connected
    ? buildWhatsAppChatUrl(account.e164Digits, account.greetingMessage)
    : '';

  let qrCodeDataUrl = '';
  if (chatUrl) {
    try {
      qrCodeDataUrl = await QRCode.toDataURL(chatUrl, {
        width: 320,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
    } catch {
      qrCodeDataUrl = '';
    }
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.trim()
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  const origin = `${proto}://${host}`;
  const publicWebsiteUrl = `${origin}/shop/${encodeURIComponent(tenant.slug)}`;
  const digitalMenuUrl = firstTable?.qrToken
    ? `${origin}/qr/${encodeURIComponent(firstTable.qrToken)}`
    : `${publicWebsiteUrl}/menu`;

  return {
    account,
    chatUrl,
    qrCodeDataUrl,
    gatewayRepoUrl:
      process.env.WHATSAPP_GATEWAY_REPO_URL?.trim() || DEFAULT_WHATSAPP_GATEWAY_REPO_URL,
    restaurantName: tenant.name,
    restaurantSlug: tenant.slug,
    restaurantPhone: tenant.phone || '',
    publicWebsiteUrl,
    digitalMenuUrl,
  };
}

function buildUpdatedWhatsAppSocialJson(params: {
  existingSocial: unknown;
  account: WhatsAppAccountConfig;
  secrets: {
    officialAccessToken: string;
    officialWebhookVerifyToken: string;
    qrGatewayPin: string;
  };
  whatsappString?: string;
}) {
  const base =
    params.existingSocial && typeof params.existingSocial === 'object'
      ? { ...(params.existingSocial as Record<string, unknown>) }
      : {};

  return {
    ...base,
    ...(params.whatsappString !== undefined ? { whatsapp: params.whatsappString } : {}),
    whatsappAccount: params.account,
    whatsappSecrets: params.secrets,
  };
}

managementRouter.get('/whatsapp', async (req: AuthedRequest, res) => {
  try {
    const payload = await buildWhatsAppApiResponse(req, req.auth!.tenantId);
    if (!payload) {
      return res.status(404).json({ error: 'Restaurant workspace not found.' });
    }
    res.json(payload);
  } catch (error) {
    console.error('WhatsApp settings load failed:', error);
    res.status(500).json({ error: 'Failed to load WhatsApp account settings.' });
  }
});

managementRouter.put(
  '/whatsapp',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        countryCode: z.string().trim().min(1).max(6).optional().default('91'),
        phoneNumber: z.string().trim().min(1, 'Enter your WhatsApp phone number.').max(25),
        businessName: z.string().trim().max(80).optional().default(''),
        greetingMessage: z.string().trim().max(400).optional().default(''),
        connectionMode: z.enum(['official_api', 'qr_gateway']).optional(),
        showOnWebsite: z.boolean().optional(),
        enableOrderUpdates: z.boolean().optional(),
        enableTableBooking: z.boolean().optional(),
        enableMenuSharing: z.boolean().optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid WhatsApp account details.',
        });
      }

      const normalized = normalizeWhatsAppInput({
        countryCode: parsed.data.countryCode,
        phoneNumber: parsed.data.phoneNumber,
      });

      if (!normalized.ok) {
        return res.status(400).json({ error: normalized.error || 'Invalid WhatsApp phone number.' });
      }

      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const secrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);
      const nowIso = new Date().toISOString();
      const businessName = parsed.data.businessName.trim() || existingTenant.name;
      const greetingMessage =
        parsed.data.greetingMessage.trim() || buildDefaultWhatsAppGreeting(businessName);

      const automations = normalizeWhatsAppAutomations(previousAccount.automations, {
        showOnWebsite:
          parsed.data.showOnWebsite !== undefined
            ? parsed.data.showOnWebsite
            : previousAccount.showOnWebsite,
        enableOrderUpdates:
          parsed.data.enableOrderUpdates !== undefined
            ? parsed.data.enableOrderUpdates
            : previousAccount.enableOrderUpdates,
        enableTableBooking:
          parsed.data.enableTableBooking !== undefined
            ? parsed.data.enableTableBooking
            : previousAccount.enableTableBooking,
        enableMenuSharing:
          parsed.data.enableMenuSharing !== undefined
            ? parsed.data.enableMenuSharing
            : previousAccount.enableMenuSharing,
      });
      const legacyFlags = syncLegacyFlagsFromAutomations(automations);

      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        connected: true,
        countryCode: normalized.countryCode,
        phoneNumber: normalized.localNumber,
        e164Digits: normalized.e164Digits,
        displayNumber: normalized.displayNumber,
        businessName,
        greetingMessage,
        ...legacyFlags,
        connectionMode: parsed.data.connectionMode || previousAccount.connectionMode || 'official_api',
        automations,
        linkedAt: previousAccount.connected && previousAccount.linkedAt ? previousAccount.linkedAt : nowIso,
        updatedAt: nowIso,
      };

      const nextSocialLinks = buildUpdatedWhatsAppSocialJson({
        existingSocial: existingTenant.socialLinksJson,
        account: nextAccount,
        secrets,
        whatsappString: `+${normalized.e164Digits}`,
      });

      const updateFields: Record<string, unknown> = {
        socialLinksJson: nextSocialLinks,
      };

      if (!existingTenant.phone || !existingTenant.phone.trim()) {
        updateFields.phone = normalized.displayNumber;
      }

      await db.update(tenants).set(updateFields).where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: previousAccount.connected ? 'whatsapp_updated' : 'whatsapp_linked',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `WhatsApp ${normalized.displayNumber} (${businessName}, website=${nextAccount.showOnWebsite ? 'on' : 'off'})`,
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp link update failed:', error);
      res.status(500).json({ error: 'Failed to link WhatsApp account.' });
    }
  }
);

managementRouter.put(
  '/whatsapp/official-api',
  requirePermission('whatsapp:manage'),
  async (_req: AuthedRequest, res) => {
    return res.status(403).json({
      error: 'Official WhatsApp API Key setup is currently disabled.',
    });
  }
);

managementRouter.delete(
  '/whatsapp/official-api',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);
      const nowIso = new Date().toISOString();

      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        updatedAt: nowIso,
        officialApi: {
          enabled: false,
          phoneNumberId: '',
          wabaId: '',
          displayNumber: '',
          hasAccessToken: false,
          accessTokenMasked: '',
          hasWebhookVerifyToken: false,
          webhookVerifyTokenMasked: '',
          updatedAt: nowIso,
        },
      };

      const nextSocialLinks = buildUpdatedWhatsAppSocialJson({
        existingSocial: existingTenant.socialLinksJson,
        account: nextAccount,
        secrets: {
          ...existingSecrets,
          officialAccessToken: '',
          officialWebhookVerifyToken: '',
        },
      });

      await db.update(tenants).set({ socialLinksJson: nextSocialLinks }).where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_official_api_removed',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: 'Cleared Official WhatsApp API credentials',
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('Official WhatsApp API remove failed:', error);
      res.status(500).json({ error: 'Failed to remove Official WhatsApp API credentials.' });
    }
  }
);

managementRouter.put(
  '/whatsapp/qr-gateway',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        gatewayUrl: z.string().trim().min(1, 'Enter your hosted WhatsApp gateway URL.').max(300),
        pin: z.string().trim().max(12).optional().default(''),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid QR gateway details.',
        });
      }

      const urlCheck = await checkGatewayHostIfResolvable(parsed.data.gatewayUrl);
      if (!urlCheck.ok) {
        return res.status(400).json({ error: urlCheck.error || 'Invalid gateway URL.' });
      }

      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);

      let nextPin = existingSecrets.qrGatewayPin;
      if (parsed.data.pin) {
        const pinCheck = validateGatewayPin(parsed.data.pin);
        if (!pinCheck.ok) {
          return res.status(400).json({ error: pinCheck.error });
        }
        nextPin = pinCheck.pin;
      }

      if (!nextPin) {
        return res.status(400).json({
          error: 'Enter an exact 6-digit numeric PIN for your hosted QR gateway.',
        });
      }

      const nowIso = new Date().toISOString();
      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        connectionMode: 'qr_gateway',
        updatedAt: nowIso,
        qrGateway: {
          configured: true,
          gatewayUrl: urlCheck.url,
          hasPin: true,
          pinMasked: maskSecret(nextPin, 2),
          updatedAt: nowIso,
        },
        qrAccounts: normalizeQrAccountsList(previousAccount.qrAccounts),
      };

      const nextSocialLinks = buildUpdatedWhatsAppSocialJson({
        existingSocial: existingTenant.socialLinksJson,
        account: nextAccount,
        secrets: {
          ...existingSecrets,
          qrGatewayPin: nextPin,
        },
      });

      await db.update(tenants).set({ socialLinksJson: nextSocialLinks }).where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_qr_gateway_saved',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Configured QR gateway ${urlCheck.url}`,
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp QR gateway save failed:', error);
      res.status(500).json({ error: 'Failed to save QR gateway settings.' });
    }
  }
);

managementRouter.delete(
  '/whatsapp/qr-gateway',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);
      const nowIso = new Date().toISOString();

      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        updatedAt: nowIso,
        qrGateway: {
          configured: false,
          gatewayUrl: '',
          hasPin: false,
          pinMasked: '',
          updatedAt: nowIso,
        },
        qrAccounts: buildDefaultQrAccounts(),
      };

      const nextSocialLinks = buildUpdatedWhatsAppSocialJson({
        existingSocial: existingTenant.socialLinksJson,
        account: nextAccount,
        secrets: {
          ...existingSecrets,
          qrGatewayPin: '',
        },
      });

      await db.update(tenants).set({ socialLinksJson: nextSocialLinks }).where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_qr_gateway_removed',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: 'Cleared self-hosted WhatsApp QR gateway settings',
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp QR gateway remove failed:', error);
      res.status(500).json({ error: 'Failed to remove QR gateway settings.' });
    }
  }
);

managementRouter.post(
  '/whatsapp/qr-gateway/accounts/:slot/connect',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const slot = parseQrSlot(String(req.params.slot || ''));
      if (!slot) {
        return res.status(400).json({ error: 'Only 2 WhatsApp QR accounts are allowed (slot 1 or 2).' });
      }

      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);

      const gatewayUrl = previousAccount.qrGateway?.gatewayUrl || '';
      const gatewayPin = existingSecrets.qrGatewayPin || '';
      if (!gatewayUrl || !gatewayPin) {
        return res.status(400).json({
          error: 'Save your hosted QR gateway URL and 6-digit PIN first.',
        });
      }

      const hostCheck = await assertGatewayHostIsPublic(gatewayUrl);
      if (!hostCheck.ok) {
        return res.status(400).json({ error: hostCheck.error });
      }

      const labelInput =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim().slice(0, 40)
          : undefined;

      const targetUrl = `${hostCheck.url}/api/sessions/slot-${slot}/qr`;
      const nowIso = new Date().toISOString();
      const accounts = normalizeQrAccountsList(previousAccount.qrAccounts);

      const updateSlot = (patch: Partial<WhatsAppQrLinkedAccount>) =>
        accounts.map((acc) =>
          acc.slot === slot
            ? {
                ...acc,
                ...(labelInput ? { label: labelInput } : {}),
                ...patch,
                lastCheckedAt: nowIso,
              }
            : acc
        );

      let gatewayRes: Response;
      try {
        gatewayRes = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-gateway-pin': gatewayPin,
            Authorization: `Bearer ${gatewayPin}`,
          },
          body: JSON.stringify({
            slot,
            sessionId: `slot-${slot}`,
            tenantSlug: existingTenant.slug,
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        const nextAccounts = updateSlot({
          status: 'error',
          lastError: 'Unable to reach your hosted WhatsApp gateway server. Check that it is running and accessible.',
        });
        await db
          .update(tenants)
          .set({
            socialLinksJson: buildUpdatedWhatsAppSocialJson({
              existingSocial: existingTenant.socialLinksJson,
              account: { ...previousAccount, qrAccounts: nextAccounts, updatedAt: nowIso },
              secrets: existingSecrets,
            }),
          })
          .where(eq(tenants.id, tenantId));
        return res.status(502).json({
          error:
            'Could not reach your hosted WhatsApp gateway server. Confirm the server URL is online and allows HTTPS requests.',
        });
      }

      const data = (await gatewayRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!gatewayRes.ok) {
        const remoteErr =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim().slice(0, 180)
            : `Gateway returned HTTP ${gatewayRes.status}. Check your 6-digit PIN and gateway logs.`;
        const nextAccounts = updateSlot({ status: 'error', lastError: remoteErr });
        await db
          .update(tenants)
          .set({
            socialLinksJson: buildUpdatedWhatsAppSocialJson({
              existingSocial: existingTenant.socialLinksJson,
              account: { ...previousAccount, qrAccounts: nextAccounts, updatedAt: nowIso },
              secrets: existingSecrets,
            }),
          })
          .where(eq(tenants.id, tenantId));
        return res.status(gatewayRes.status === 401 || gatewayRes.status === 403 ? 401 : 502).json({
          error: remoteErr,
        });
      }

      const remoteStatus = typeof data.status === 'string' ? data.status.toLowerCase() : '';
      let qrImageUrl = '';
      if (isSafeDataImageUrl(data.qrDataUrl)) {
        qrImageUrl = data.qrDataUrl;
      } else if (isSafeDataImageUrl(data.qrCode)) {
        qrImageUrl = data.qrCode;
      } else if (typeof data.qr === 'string' && data.qr.trim()) {
        qrImageUrl = await QRCode.toDataURL(data.qr.trim(), { width: 320, margin: 2 });
      }

      const isNowConnected = remoteStatus === 'connected' || remoteStatus === 'open';
      const phoneNumber = typeof data.phoneNumber === 'string' ? data.phoneNumber.trim().slice(0, 32) : '';
      const displayName = typeof data.displayName === 'string' ? data.displayName.trim().slice(0, 64) : '';

      const nextAccounts = updateSlot({
        status: isNowConnected ? 'connected' : 'qr_pending',
        phoneNumber: isNowConnected ? phoneNumber : '',
        displayName: isNowConnected ? displayName : '',
        connectedAt: isNowConnected ? nowIso : null,
        lastError: '',
      });

      await db
        .update(tenants)
        .set({
          socialLinksJson: buildUpdatedWhatsAppSocialJson({
            existingSocial: existingTenant.socialLinksJson,
            account: {
              ...previousAccount,
              connectionMode: 'qr_gateway',
              qrAccounts: nextAccounts,
              updatedAt: nowIso,
            },
            secrets: existingSecrets,
          }),
        })
        .where(eq(tenants.id, tenantId));

      res.json({
        slot,
        status: isNowConnected ? 'connected' : 'qr_pending',
        qrDataUrl: qrImageUrl,
        phoneNumber,
        displayName,
        qrAccounts: nextAccounts,
      });
    } catch (error) {
      console.error('WhatsApp QR slot connect failed:', error);
      res.status(500).json({ error: 'Failed to request QR code from gateway.' });
    }
  }
);

managementRouter.get(
  '/whatsapp/qr-gateway/accounts/:slot/status',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const slot = parseQrSlot(String(req.params.slot || ''));
      if (!slot) {
        return res.status(400).json({ error: 'Only 2 WhatsApp QR accounts are allowed (slot 1 or 2).' });
      }

      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);

      const gatewayUrl = previousAccount.qrGateway?.gatewayUrl || '';
      const gatewayPin = existingSecrets.qrGatewayPin || '';
      if (!gatewayUrl || !gatewayPin) {
        return res.status(400).json({ error: 'QR gateway URL and 6-digit PIN are not configured.' });
      }

      const hostCheck = await assertGatewayHostIsPublic(gatewayUrl);
      if (!hostCheck.ok) {
        return res.status(400).json({ error: hostCheck.error });
      }

      const nowIso = new Date().toISOString();
      const targetUrl = `${hostCheck.url}/api/sessions/slot-${slot}/status`;
      let gatewayRes: Response;
      try {
        gatewayRes = await fetch(targetUrl, {
          method: 'GET',
          headers: {
            'x-gateway-pin': gatewayPin,
            Authorization: `Bearer ${gatewayPin}`,
          },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        return res.status(502).json({
          error: 'Could not reach your hosted WhatsApp gateway server.',
        });
      }

      const data = (await gatewayRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!gatewayRes.ok) {
        const remoteErr =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim().slice(0, 180)
            : `Gateway returned HTTP ${gatewayRes.status}.`;
        return res.status(502).json({ error: remoteErr });
      }

      const remoteStatus = typeof data.status === 'string' ? data.status.toLowerCase() : 'disconnected';
      const mappedStatus: WhatsAppQrLinkedAccount['status'] =
        remoteStatus === 'connected' || remoteStatus === 'open'
          ? 'connected'
          : remoteStatus === 'qr_pending' || remoteStatus === 'qr'
          ? 'qr_pending'
          : remoteStatus === 'error'
          ? 'error'
          : 'disconnected';

      const accounts = normalizeQrAccountsList(previousAccount.qrAccounts);
      const nextAccounts = accounts.map((acc) => {
        if (acc.slot !== slot) return acc;
        return {
          ...acc,
          status: mappedStatus,
          phoneNumber:
            typeof data.phoneNumber === 'string'
              ? data.phoneNumber.trim().slice(0, 32)
              : mappedStatus === 'connected'
              ? acc.phoneNumber
              : '',
          displayName:
            typeof data.displayName === 'string'
              ? data.displayName.trim().slice(0, 64)
              : mappedStatus === 'connected'
              ? acc.displayName
              : '',
          connectedAt:
            mappedStatus === 'connected' ? acc.connectedAt || nowIso : null,
          lastCheckedAt: nowIso,
          lastError: '',
        };
      });

      await db
        .update(tenants)
        .set({
          socialLinksJson: buildUpdatedWhatsAppSocialJson({
            existingSocial: existingTenant.socialLinksJson,
            account: { ...previousAccount, qrAccounts: nextAccounts, updatedAt: nowIso },
            secrets: existingSecrets,
          }),
        })
        .where(eq(tenants.id, tenantId));

      res.json({
        slot,
        status: mappedStatus,
        qrAccounts: nextAccounts,
      });
    } catch (error) {
      console.error('WhatsApp QR status check failed:', error);
      res.status(500).json({ error: 'Failed to check QR account status.' });
    }
  }
);

managementRouter.delete(
  '/whatsapp/qr-gateway/accounts/:slot',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const slot = parseQrSlot(String(req.params.slot || ''));
      if (!slot) {
        return res.status(400).json({ error: 'Only 2 WhatsApp QR accounts are allowed (slot 1 or 2).' });
      }

      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);

      const gatewayUrl = previousAccount.qrGateway?.gatewayUrl || '';
      const gatewayPin = existingSecrets.qrGatewayPin || '';
      if (gatewayUrl && gatewayPin) {
        const hostCheck = await assertGatewayHostIsPublic(gatewayUrl);
        if (hostCheck.ok) {
          await fetch(`${hostCheck.url}/api/sessions/slot-${slot}/logout`, {
            method: 'POST',
            headers: {
              'x-gateway-pin': gatewayPin,
              Authorization: `Bearer ${gatewayPin}`,
            },
            redirect: 'error',
            signal: AbortSignal.timeout(4000),
          }).catch(() => {});
        }
      }

      const nowIso = new Date().toISOString();
      const accounts = normalizeQrAccountsList(previousAccount.qrAccounts);
      const nextAccounts = accounts.map((acc) =>
        acc.slot === slot
          ? {
              ...acc,
              status: 'disconnected' as const,
              phoneNumber: '',
              displayName: '',
              connectedAt: null,
              lastCheckedAt: nowIso,
              lastError: '',
            }
          : acc
      );

      await db
        .update(tenants)
        .set({
          socialLinksJson: buildUpdatedWhatsAppSocialJson({
            existingSocial: existingTenant.socialLinksJson,
            account: { ...previousAccount, qrAccounts: nextAccounts, updatedAt: nowIso },
            secrets: existingSecrets,
          }),
        })
        .where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_qr_account_unlinked',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Disconnected WhatsApp QR account slot ${slot}`,
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp QR slot disconnect failed:', error);
      res.status(500).json({ error: 'Failed to disconnect QR WhatsApp account.' });
    }
  }
);

managementRouter.patch(
  '/whatsapp/automations',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const incoming = req.body?.automations;
      if (!incoming || typeof incoming !== 'object') {
        return res.status(400).json({ error: 'Invalid automation toggle payload.' });
      }

      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);
      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);

      const allowedKeys = new Set(WHATSAPP_AUTOMATION_DEFINITIONS.map((d) => d.key));
      const baseAutomations: WhatsAppAutomationsMap = {
        ...buildDefaultWhatsAppAutomations(),
        ...(previousAccount.automations || {}),
      };
      for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
        if (allowedKeys.has(k as keyof WhatsAppAutomationsMap) && typeof v === 'boolean') {
          baseAutomations[k as keyof WhatsAppAutomationsMap] = v;
        }
      }

      const legacyFlags = syncLegacyFlagsFromAutomations(baseAutomations);
      const nowIso = new Date().toISOString();

      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        ...legacyFlags,
        automations: baseAutomations,
        updatedAt: nowIso,
      };

      await db
        .update(tenants)
        .set({
          socialLinksJson: buildUpdatedWhatsAppSocialJson({
            existingSocial: existingTenant.socialLinksJson,
            account: nextAccount,
            secrets: existingSecrets,
          }),
        })
        .where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_automations_updated',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: 'Updated WhatsApp message automation toggles',
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp automations update failed:', error);
      res.status(500).json({ error: 'Failed to save WhatsApp automation toggles.' });
    }
  }
);

managementRouter.delete(
  '/whatsapp',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const previousAccount = extractWhatsAppAccountFromSocialJson(
        existingTenant.socialLinksJson,
        existingTenant.name
      );
      const existingSecrets = getTenantWhatsAppSecrets(existingTenant.socialLinksJson);
      const nowIso = new Date().toISOString();

      const nextAccount: WhatsAppAccountConfig = {
        ...previousAccount,
        connected: false,
        countryCode: previousAccount.countryCode || '91',
        phoneNumber: '',
        e164Digits: '',
        displayNumber: '',
        businessName: existingTenant.name,
        greetingMessage: buildDefaultWhatsAppGreeting(existingTenant.name),
        linkedAt: null,
        updatedAt: nowIso,
      };

      const nextSocialLinks = buildUpdatedWhatsAppSocialJson({
        existingSocial: existingTenant.socialLinksJson,
        account: nextAccount,
        secrets: existingSecrets,
        whatsappString: '',
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocialLinks })
        .where(eq(tenants.id, tenantId));

      await recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'whatsapp_unlinked',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Disconnected WhatsApp ${previousAccount.displayNumber || ''}`.trim(),
      });

      const payload = await buildWhatsAppApiResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('WhatsApp disconnect failed:', error);
      res.status(500).json({ error: 'Failed to disconnect WhatsApp account.' });
    }
  }
);


