import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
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
} from '../../db/schema.ts';
import crypto from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AuthedRequest, hashPassword, requireRoles } from '../../middleware/auth.ts';
import {
  calculateRecipeFoodCostPercent,
  isValidDishImageUrl,
  roundInr,
  rowsToCsv,
} from '../../lib/restaurant-engine.ts';
import { isWithinDateBounds, parseQueryDateBounds } from '../../lib/date-range.ts';
import {
  ASSIGNABLE_TEAM_ROLE_IDS,
  AssignableTeamRoleId,
  canEditOrRemoveTarget,
  getAssignableRoles,
  getRoleDefaultJobTitle,
  validateTeamUpdateGuardrails,
} from '../../lib/team-roles.ts';
import { createNotification, recordAuditLog } from '../automation.ts';
import { emitTenantEvent } from '../realtime.ts';
import { computeWalletAdjustment } from '../../lib/qr-customer-auth.ts';
import { summarizeCustomerDirectory } from '../../lib/customer-directory.ts';
import QRCode from 'qrcode';
import {
  extractGoogleVerificationCode,
  normalizeGoogleTagId,
} from '../../lib/restaurant-website.ts';
import {
  buildDefaultWhatsAppGreeting,
  buildWhatsAppChatUrl,
  extractWhatsAppAccountFromSocialJson,
  normalizeWhatsAppInput,
  type WhatsAppAccountConfig,
} from '../../lib/whatsapp-account.ts';

export const managementRouter = Router();

// ---------- WORKSPACE BOOTSTRAP ----------

managementRouter.get('/bootstrap', async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const [allTenants, allPlans, tenantBranches, announcements, unreadNotifs] = await Promise.all([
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
    ]);

    const currentTenant = allTenants.find((t) => t.id === auth.tenantId) || allTenants[0];
    const currentPlan = allPlans.find((p) => p.id === currentTenant?.planId) || allPlans[0];

    res.json({
      auth,
      tenant: currentTenant,
      plan: currentPlan,
      tenants: allTenants.map((t) => ({ id: t.id, name: t.name, slug: t.slug, status: t.status })),
      branches: tenantBranches,
      plans: allPlans,
      announcements,
      unreadNotificationsCount: unreadNotifs.length,
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load workspace bootstrap.' });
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

managementRouter.post('/menu/categories', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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

managementRouter.post('/menu/items', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      categoryId: z.number().int().positive(),
      name: z.string().trim().min(1).max(120),
      description: z.string().trim().max(500).optional(),
      priceInr: z.number().positive(),
      offerPriceInr: z.number().positive().nullable().optional(),
      dietaryType: z.enum(['veg', 'non_veg', 'vegan', 'egg']).default('veg'),
      allergensJson: z.array(z.string()).optional(),
      ingredientsSummary: z.string().trim().max(300).optional(),
      prepTimeMins: z.number().int().min(1).max(180).default(15),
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
      if (!variantCheck.ok) {
        return res.status(400).json({ error: variantCheck.error });
      }
      normalizedVariants = variantCheck.value;
    }

    let normalizedAddons: Array<{ name: string; price: number }> = [];
    if (parsed.data.addonsJson && parsed.data.addonsJson.length > 0) {
      const addonCheck = validateAndNormalizeAddons(parsed.data.addonsJson);
      if (!addonCheck.ok) {
        return res.status(400).json({ error: addonCheck.error });
      }
      normalizedAddons = addonCheck.value;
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
        prepTimeMins: parsed.data.prepTimeMins,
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
managementRouter.patch('/menu/items/:id', requireRoles(['manager', 'chef']), async (req: AuthedRequest, res) => {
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
      dietaryType: z.enum(['veg', 'non_veg', 'vegan', 'egg']).optional(),
      prepTimeMins: z.number().int().min(1).max(180).optional(),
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
      if (!variantCheck.ok) {
        return res.status(400).json({ error: variantCheck.error });
      }
      normalizedVariants = variantCheck.value;
    }

    let normalizedAddons: Array<{ name: string; price: number }> | undefined;
    if (parsed.data.addonsJson !== undefined) {
      const addonCheck = validateAndNormalizeAddons(parsed.data.addonsJson);
      if (!addonCheck.ok) {
        return res.status(400).json({ error: addonCheck.error });
      }
      normalizedAddons = addonCheck.value;
    }

    const updatePayload = {
      ...parsed.data,
      ...(parsed.data.priceInr !== undefined ? { priceInr: roundInr(parsed.data.priceInr) } : {}),
      ...(normalizedOfferPrice !== undefined ? { offerPriceInr: normalizedOfferPrice } : {}),
      ...(normalizedVariants !== undefined ? { variantsJson: normalizedVariants } : {}),
      ...(normalizedAddons !== undefined ? { addonsJson: normalizedAddons } : {}),
    };

    const [updated] = await db
      .update(menuItems)
      .set(updatePayload)
      .where(and(eq(menuItems.id, id), eq(menuItems.tenantId, tenantId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Menu item not found.' });

    emitTenantEvent(tenantId, 'menu:availability_updated', updated);
    res.json(updated);
  } catch (error) {
    console.error('Update menu item failed:', error);
    res.status(500).json({ error: 'Failed to update menu item.' });
  }
});

// Delete a Menu Item cleanly (preserving historical order line items via set null)
managementRouter.delete('/menu/items/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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

    emitTenantEvent(tenantId, 'menu:availability_updated', { id: deleted.id, deleted: true });
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Delete menu item failed:', error);
    res.status(500).json({ error: 'Failed to delete menu item.' });
  }
});

// Rename or Enable/Disable an entire Menu Category (broadcasts live to POS & Guest QR Menu)
managementRouter.patch('/menu/categories/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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
managementRouter.delete('/menu/categories/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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

managementRouter.post('/menu/items/:id/recipes', requireRoles(['manager', 'chef']), async (req: AuthedRequest, res) => {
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
  requireRoles(['manager', 'inventory_manager']),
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
  requireRoles(['manager', 'inventory_manager', 'chef']),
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
  requireRoles(['manager', 'inventory_manager']),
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

managementRouter.post('/inventory/suppliers', requireRoles(['manager', 'inventory_manager']), async (req: AuthedRequest, res) => {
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
  requireRoles(['manager', 'accountant', 'cashier']),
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
  requireRoles(['manager', 'accountant', 'cashier']),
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
  requireRoles(['manager', 'accountant']),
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
  requireRoles(['manager', 'accountant', 'cashier']),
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
  requireRoles(['manager', 'cashier', 'accountant']),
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
  requireRoles(['manager', 'cashier']),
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

    const enrichedCustomers = customerRows.map((c) => ({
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
    }));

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
  requireRoles(['owner', 'manager']),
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
  requireRoles(['owner', 'manager', 'cashier']),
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
  requireRoles(['owner', 'manager', 'cashier']),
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
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: `wallet_${parsed.data.type}`,
        entityType: 'customer',
        entityId: String(customerId),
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

managementRouter.post('/crm/coupons', requireRoles(['manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      code: z.string().trim().min(3).max(30),
      title: z.string().trim().min(3).max(120),
      discountType: z.enum(['percentage', 'fixed']),
      discountValue: z.number().positive(),
      minOrderInr: z.number().min(0).default(0),
      maxDiscountInr: z.number().min(0).default(500),
      usageLimit: z.number().int().min(1).default(500),
      branchId: z.number().int().positive().nullable().optional(),
      expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid coupon details.' });

    const [created] = await db
      .insert(coupons)
      .values({
        tenantId,
        code: parsed.data.code.toUpperCase(),
        title: parsed.data.title,
        discountType: parsed.data.discountType,
        discountValue: parsed.data.discountValue,
        minOrderInr: parsed.data.minOrderInr,
        maxDiscountInr: parsed.data.maxDiscountInr,
        usageLimit: parsed.data.usageLimit,
        branchId: parsed.data.branchId ?? null,
        expiresAt: parsed.data.expiresAt,
        isActive: true,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create coupon failed:', error);
    res.status(500).json({ error: 'Failed to create coupon.' });
  }
});

managementRouter.patch('/crm/coupons/:id/toggle', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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
  status: users.status,
  joiningDate: users.joiningDate,
  createdAt: users.createdAt,
};

managementRouter.get('/team', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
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
          status: teamInvitations.status,
          expiresAt: teamInvitations.expiresAt,
          createdAt: teamInvitations.createdAt,
        })
        .from(teamInvitations)
        .where(and(eq(teamInvitations.tenantId, tenantId), eq(teamInvitations.status, 'pending')))
        .orderBy(desc(teamInvitations.createdAt)),
      db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1),
    ]);

    const currentTenant = tenantRows[0];
    let maxStaff = 25;
    if (currentTenant?.planId) {
      const [planRow] = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, currentTenant.planId))
        .limit(1);
      if (planRow?.maxStaff) {
        maxStaff = planRow.maxStaff;
      }
    }

    const now = Date.now();
    const activePendingInvites = inviteRows.filter((inv) => new Date(inv.expiresAt).getTime() > now);
    const filteredMembers = memberRows.filter((m) => m.role !== 'customer');

    res.json({
      members: filteredMembers,
      invitations: activePendingInvites,
      maxStaff,
      currentUserId: req.auth!.userId,
      currentUserRole: req.auth!.role,
    });
  } catch (error) {
    console.error('Team load failed:', error);
    res.status(500).json({ error: 'Failed to load team members.' });
  }
});

managementRouter.post('/team/invites', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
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
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter role, valid email, and phone number.' });
    }

    const assignableIds = getAssignableRoles(actor.role).map((r) => r.id);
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

    if (currentTenant?.planId) {
      const [planRow] = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, currentTenant.planId))
        .limit(1);
      const occupiedSeats =
        tenantMembers.filter((m) => m.role !== 'customer').length + activePendingInvites.length;
      if (planRow && occupiedSeats >= planRow.maxStaff) {
        return res.status(403).json({
          error: `Your ${planRow.name} plan supports up to ${planRow.maxStaff} team seats. Upgrade your plan to invite more.`,
        });
      }
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const [createdInvite] = await db
      .insert(teamInvitations)
      .values({
        tenantId,
        branchId: primaryBranch?.id ?? actor.branchId ?? null,
        token,
        email: normalizedEmail,
        phone: parsed.data.phone,
        role: parsed.data.role,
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
      details: `Invited ${createdInvite.email} (${createdInvite.phone}) as ${createdInvite.role}`,
    });

    res.status(201).json(createdInvite);
  } catch (error) {
    console.error('Create team invite failed:', error);
    res.status(500).json({ error: 'Failed to generate invitation link.' });
  }
});

managementRouter.delete('/team/invites/:id', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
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

    if (actor.role === 'manager' && existing.role === 'manager') {
      return res.status(403).json({ error: 'Only the restaurant owner can revoke a manager invitation.' });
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

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Revoke invite failed:', error);
    res.status(500).json({ error: 'Failed to revoke invitation.' });
  }
});

managementRouter.post('/team', requireRoles(['owner', 'manager']), async (_req: AuthedRequest, res) => {
  return res.status(400).json({
    error: 'Please generate a team invitation link via /api/team/invites so staff can complete registration securely.',
  });
});

managementRouter.patch('/team/:id', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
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
    if (parsed.data.phone !== undefined) updatePayload.phone = parsed.data.phone;
    if (parsed.data.status !== undefined) updatePayload.status = parsed.data.status;
    if (parsed.data.role !== undefined) {
      updatePayload.role = parsed.data.role;
      updatePayload.jobTitle = getRoleDefaultJobTitle(parsed.data.role);
      updatePayload.responsibilitiesJson = [parsed.data.role];
      updatePayload.permissionsJson = [`${parsed.data.role}:operate`];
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
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'team.member_updated',
      entityType: 'user',
      entityId: String(updated.id),
      details: `Updated ${updated.fullName} (role: ${updated.role}, status: ${updated.status})`,
    });

    res.json(updated);
  } catch (error) {
    console.error('Update team member failed:', error);
    res.status(500).json({ error: 'Failed to update team member.' });
  }
});

managementRouter.delete('/team/:id', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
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

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete team member failed:', error);
    res.status(500).json({ error: 'Failed to remove team member.' });
  }
});

managementRouter.post('/staff/members', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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

managementRouter.patch('/staff/members/:id', requireRoles(['manager']), async (req: AuthedRequest, res) => {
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

managementRouter.post('/staff/tasks', async (req: AuthedRequest, res) => {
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
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    const [plan] = tenant?.planId
      ? await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.id, tenant.planId))
      : [];
    const existingBranches = await db.select().from(branches).where(eq(branches.tenantId, tenantId));

    if (plan && existingBranches.length >= plan.maxBranches) {
      return res.status(403).json({
        error: `Branch limit reached (${plan.maxBranches} branches on ${plan.name}). Upgrade subscription plan to add more outlets.`,
      });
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

managementRouter.patch('/settings', requireRoles(['owner', 'manager']), async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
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
      phone: z.string().trim().max(30).optional(),
      address: z.string().trim().max(260).optional(),
      gstin: z.string().trim().max(30).optional(),
      businessHours: z.string().trim().max(80).optional(),
      taxRatePercent: z.number().min(0).max(28).optional(),
      serviceChargePercent: z.number().min(0).max(20).optional(),
      deliveryChargeInr: z.number().int().min(0).max(500).optional(),
      onlineOrderingEnabled: z.boolean().optional(),
      loyaltyPointsPer100Inr: z.number().int().min(0).max(100).optional(),
      planId: z.number().int().positive().optional(),
      billingCycle: z.enum(['monthly', 'yearly']).optional(),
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
        .max(24, 'You can upload up to 24 gallery photos.')
        .optional(),
      seo: z
        .object({
          metaTitle: z.string().trim().max(120).optional().default(''),
          metaDescription: z.string().trim().max(320).optional().default(''),
          keywords: z.string().trim().max(300).optional().default(''),
          googleTagId: z.string().trim().max(40).optional().default(''),
          googleSiteVerification: z.string().trim().max(320).optional().default(''),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid settings update.',
      });
    }

    if (
      (parsed.data.planId !== undefined || parsed.data.billingCycle !== undefined) &&
      req.auth!.role !== 'owner' &&
      req.auth!.role !== 'super_admin'
    ) {
      return res.status(403).json({ error: 'Only the restaurant owner can change the subscription plan.' });
    }

    const { websiteGallery, seo, ...directFields } = parsed.data;
    const updatePayload: Record<string, unknown> = { ...directFields };

    if (websiteGallery !== undefined || seo !== undefined) {
      const [existingTenant] = await db
        .select({ socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      const currentSocial = {
        ...(existingTenant?.socialLinksJson || {}),
      };

      if (websiteGallery !== undefined) {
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

    const [updated] = await db
      .update(tenants)
      .set(updatePayload)
      .where(eq(tenants.id, tenantId))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Settings update failed:', error);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

// ---------- NOTIFICATIONS, GLOBAL SEARCH, EXPORTS & SUPPORT ----------

managementRouter.get('/notifications', async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.tenantId, tenantId))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json(rows);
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
        ['Name', 'Phone', 'Email', 'Tier', 'Loyalty Points', 'Orders', 'Total Spent (INR)', 'Marketing Consent'],
        rows.map((c) => [c.fullName, c.phone, c.email, c.membershipTier, c.loyaltyPoints, c.orderCount, c.totalSpentInr, c.marketingConsent ? 'Yes' : 'No'])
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

managementRouter.get('/support', async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.tenantId, req.auth!.tenantId))
      .orderBy(desc(supportTickets.createdAt));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to load support tickets.' });
  }
});

managementRouter.post('/support', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      subject: z.string().trim().min(4).max(160),
      category: z.enum(['Billing', 'Technical', 'POS Hardware', 'Menu Setup', 'Feature Request']).default('Technical'),
      priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
      message: z.string().trim().min(4).max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please provide ticket subject and description.' });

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
            at: new Date().toISOString(),
          },
        ],
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create support ticket.' });
  }
});

// ---------- SUPER ADMIN SAAS CONTROL PANEL ----------

managementRouter.get('/super-admin/overview', requireRoles(['super_admin', 'owner']), async (_req: AuthedRequest, res) => {
  try {
    const [allTenants, allPlans, allBranches, allOrders, allTickets, allAnnouncements, logs] =
      await Promise.all([
        db.select().from(tenants).orderBy(tenants.id),
        db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceInr),
        db.select().from(branches),
        db.select().from(orders),
        db.select().from(supportTickets).orderBy(desc(supportTickets.createdAt)),
        db.select().from(platformAnnouncements).orderBy(desc(platformAnnouncements.createdAt)),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(40),
      ]);

    const planMap = new Map(allPlans.map((p) => [p.id, p]));
    const tenantMetrics = allTenants.map((t) => {
      const plan = t.planId ? planMap.get(t.planId) : undefined;
      const tBranches = allBranches.filter((b) => b.tenantId === t.id);
      const tOrders = allOrders.filter((o) => o.tenantId === t.id);
      const mrrInr =
        t.status === 'active' && plan
          ? t.billingCycle === 'yearly'
            ? Math.round(plan.yearlyPriceInr / 12)
            : plan.monthlyPriceInr
          : 0;
      return {
        ...t,
        planName: plan?.name || 'Starter',
        mrrInr,
        branchCount: tBranches.length,
        orderCount: tOrders.length,
      };
    });

    const totalMrrInr = tenantMetrics.reduce((s, t) => s + t.mrrInr, 0);

    res.json({
      summary: {
        totalRestaurants: allTenants.length,
        activeRestaurants: allTenants.filter((t) => t.status === 'active').length,
        trialAccounts: allTenants.filter((t) => t.status === 'trial').length,
        suspendedAccounts: allTenants.filter((t) => t.status === 'suspended' || t.status === 'expired').length,
        totalMrrInr,
        totalPlatformOrders: allOrders.length,
        openSupportTickets: allTickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
      },
      tenants: tenantMetrics,
      plans: allPlans,
      tickets: allTickets,
      announcements: allAnnouncements,
      auditLogs: logs,
    });
  } catch (error) {
    console.error('Super Admin overview failed:', error);
    res.status(500).json({ error: 'Failed to load platform control panel.' });
  }
});

managementRouter.patch(
  '/super-admin/tenants/:id/status',
  requireRoles(['super_admin', 'owner']),
  async (req: AuthedRequest, res) => {
    try {
      const id = Number(req.params.id);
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

      await recordAuditLog({
        tenantId: id,
        actorEmail: req.auth!.email,
        actorRole: 'super_admin',
        action: 'TENANT_STATUS_CHANGED',
        entityType: 'tenant',
        entityId: id,
        details: `Changed tenant status to ${parsed.data.status}`,
      });

      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: 'Failed to update tenant status.' });
    }
  }
);

managementRouter.post(
  '/super-admin/announcements',
  requireRoles(['super_admin', 'owner']),
  async (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        title: z.string().trim().min(3).max(160),
        body: z.string().trim().min(4).max(600),
        severity: z.enum(['info', 'maintenance', 'feature']).default('info'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid announcement.' });

      const [created] = await db
        .insert(platformAnnouncements)
        .values({ ...parsed.data, isActive: true })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({ error: 'Failed to publish announcement.' });
    }
  }
);

managementRouter.patch(
  '/super-admin/tickets/:id/reply',
  requireRoles(['super_admin', 'owner']),
  async (req: AuthedRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        reply: z.string().trim().min(2).max(1000),
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid ticket reply.' });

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
          status: parsed.data.status || existing.status,
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, id))
        .returning();
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: 'Failed to reply to ticket.' });
    }
  }
);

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
  const publicWebsiteUrl = `${origin}/site/${encodeURIComponent(tenant.slug)}`;
  const digitalMenuUrl = firstTable?.qrToken
    ? `${origin}/qr/${encodeURIComponent(firstTable.qrToken)}`
    : `${publicWebsiteUrl}/menu`;

  return {
    account,
    chatUrl,
    qrCodeDataUrl,
    restaurantName: tenant.name,
    restaurantSlug: tenant.slug,
    restaurantPhone: tenant.phone || '',
    publicWebsiteUrl,
    digitalMenuUrl,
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
  requireRoles(['super_admin', 'owner', 'manager']),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        countryCode: z.string().trim().min(1).max(6).optional().default('91'),
        phoneNumber: z.string().trim().min(1, 'Enter your WhatsApp phone number.').max(25),
        businessName: z.string().trim().max(80).optional().default(''),
        greetingMessage: z.string().trim().max(400).optional().default(''),
        showOnWebsite: z.boolean().optional().default(true),
        enableOrderUpdates: z.boolean().optional().default(true),
        enableTableBooking: z.boolean().optional().default(true),
        enableMenuSharing: z.boolean().optional().default(true),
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
      const nowIso = new Date().toISOString();
      const businessName = parsed.data.businessName.trim() || existingTenant.name;
      const greetingMessage =
        parsed.data.greetingMessage.trim() || buildDefaultWhatsAppGreeting(businessName);

      const nextAccount: WhatsAppAccountConfig = {
        connected: true,
        countryCode: normalized.countryCode,
        phoneNumber: normalized.localNumber,
        e164Digits: normalized.e164Digits,
        displayNumber: normalized.displayNumber,
        businessName,
        greetingMessage,
        showOnWebsite: parsed.data.showOnWebsite,
        enableOrderUpdates: parsed.data.enableOrderUpdates,
        enableTableBooking: parsed.data.enableTableBooking,
        enableMenuSharing: parsed.data.enableMenuSharing,
        linkedAt: previousAccount.connected && previousAccount.linkedAt ? previousAccount.linkedAt : nowIso,
        updatedAt: nowIso,
      };

      const nextSocialLinks = {
        ...(existingTenant.socialLinksJson || {}),
        whatsapp: `+${normalized.e164Digits}`,
        whatsappAccount: nextAccount,
      };

      const updateFields: Record<string, unknown> = {
        socialLinksJson: nextSocialLinks,
      };

      // If tenant has no contact phone saved yet, hydrate it cleanly from the linked WhatsApp number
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

managementRouter.delete(
  '/whatsapp',
  requireRoles(['super_admin', 'owner', 'manager']),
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
      const nowIso = new Date().toISOString();

      const nextSocialLinks = {
        ...(existingTenant.socialLinksJson || {}),
        whatsapp: '',
        whatsappAccount: {
          connected: false,
          countryCode: previousAccount.countryCode || '91',
          phoneNumber: '',
          e164Digits: '',
          displayNumber: '',
          businessName: existingTenant.name,
          greetingMessage: buildDefaultWhatsAppGreeting(existingTenant.name),
          showOnWebsite: true,
          enableOrderUpdates: true,
          enableTableBooking: true,
          enableMenuSharing: true,
          linkedAt: null,
          updatedAt: nowIso,
        },
      };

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

