export type PlanFeatureCategoryId =
  | 'operations'
  | 'menu_inventory'
  | 'online_website'
  | 'crm_growth'
  | 'payments_integrations'
  | 'analytics_team';

export interface PlanFeatureDefinition {
  key: string;
  label: string;
  description: string;
  category: PlanFeatureCategoryId;
  keywords?: string[];
}

export interface PlanFeatureCategory {
  id: PlanFeatureCategoryId;
  title: string;
  description: string;
}

export const PLAN_FEATURE_CATEGORIES: PlanFeatureCategory[] = [
  {
    id: 'operations',
    title: 'Core Operations & POS',
    description: 'Day-to-day billing, live order flow, kitchen & floor tools',
  },
  {
    id: 'menu_inventory',
    title: 'Menu & Inventory',
    description: 'Catalog management, stock tracking, recipes & suppliers',
  },
  {
    id: 'online_website',
    title: 'Online Ordering & Website',
    description: 'Guest QR menu, branded website, subdomain & SEO',
  },
  {
    id: 'crm_growth',
    title: 'Customers, Wallets & Growth',
    description: 'CRM profiles, wallet balance, coupons, reviews & complaints',
  },
  {
    id: 'payments_integrations',
    title: 'Payments & Integrations',
    description: 'Payment gateways and WhatsApp messaging tools',
  },
  {
    id: 'analytics_team',
    title: 'Analytics, AI & Team',
    description: 'Reporting, AI insights, role-based access & support',
  },
];

export const PLAN_FEATURE_DEFINITIONS: PlanFeatureDefinition[] = [
  // 1. Core Operations & POS
  {
    key: 'posBilling',
    label: 'GST POS Billing',
    description: 'Fast dine-in, takeaway, and delivery billing with GST calculation.',
    category: 'operations',
    keywords: ['pos', 'billing', 'gst', 'invoice'],
  },
  {
    key: 'liveOrders',
    label: 'Live Orders Management',
    description: 'Real-time order queue tracking across dine-in, QR, and takeaway.',
    category: 'operations',
    keywords: ['order', 'live orders', 'queue'],
  },
  {
    key: 'kitchenDisplay',
    label: 'Kitchen Display System (KDS)',
    description: 'Live chef ticket screen with instant Socket.IO order updates.',
    category: 'operations',
    keywords: ['kds', 'kitchen'],
  },
  {
    key: 'waiterService',
    label: 'Waiter Service App',
    description: 'Serve alerts, ready-dish pickups, and guest call notifications.',
    category: 'operations',
    keywords: ['waiter', 'serve', 'bell'],
  },
  {
    key: 'tablesFloorPlan',
    label: 'Tables & Floor Plan',
    description: 'Visual table layout, floor areas, status tracking & table transfers.',
    category: 'operations',
    keywords: ['table', 'floor'],
  },
  {
    key: 'reservations',
    label: 'Table Reservations',
    description: 'Accept and manage guest advance table bookings.',
    category: 'operations',
    keywords: ['reservation', 'booking'],
  },
  {
    key: 'thermalKotPrinting',
    label: '80mm Thermal KOT & Bills',
    description: 'Print kitchen order tickets and GST customer receipts.',
    category: 'operations',
    keywords: ['kot', 'thermal', 'print', 'receipt'],
  },
  {
    key: 'splitBillingDiscounts',
    label: 'Split Billing, Refunds & Discounts',
    description: 'Bill discounts, refunds, voids, and cash/UPI/card split payments.',
    category: 'operations',
    keywords: ['split', 'refund', 'discount', 'void'],
  },

  // 2. Menu & Inventory
  {
    key: 'menuCatalog',
    label: 'Menu Catalog & Categories',
    description: 'Unlimited categories, variants, add-ons, and dish availability toggle.',
    category: 'menu_inventory',
    keywords: ['menu', 'catalog', 'dish'],
  },
  {
    key: 'inventoryTracking',
    label: 'Inventory & Stock Tracking',
    description: 'Raw material stock levels, low-stock alerts, and stock movements.',
    category: 'menu_inventory',
    keywords: ['inventory', 'stock'],
  },
  {
    key: 'recipesBom',
    label: 'Recipe / BOM Costing',
    description: 'Map dishes to ingredient quantities for auto-deduction & food cost.',
    category: 'menu_inventory',
    keywords: ['recipe', 'bom', 'cost'],
  },
  {
    key: 'suppliersPurchaseOrders',
    label: 'Suppliers & Purchase Orders',
    description: 'Vendor directory, purchase orders, and incoming stock logging.',
    category: 'menu_inventory',
    keywords: ['supplier', 'purchase', 'vendor'],
  },

  // 3. Online Ordering & Website
  {
    key: 'qrSelfOrdering',
    label: 'QR Table Self-Ordering',
    description: 'Guests scan table QR codes to browse menu and place orders directly.',
    category: 'online_website',
    keywords: ['qr', 'self-order', 'scan'],
  },
  {
    key: 'customWebsite',
    label: 'Branded Restaurant Website',
    description: 'Public 5-page storefront (Home, Menu, About, Contact, Privacy).',
    category: 'online_website',
    keywords: ['website', 'storefront', 'public site'],
  },
  {
    key: 'customSubdomain',
    label: 'Custom Subdomain Studio',
    description: 'Publish your restaurant on yourname.arventaventures.online.',
    category: 'online_website',
    keywords: ['subdomain', 'domain'],
  },
  {
    key: 'websiteSeoGallery',
    label: 'SEO, Sitemap & Photo Gallery',
    description: 'Google verification, auto sitemap.xml, cover photo & ambience gallery.',
    category: 'online_website',
    keywords: ['seo', 'sitemap', 'gallery'],
  },

  // 4. Customers, Wallets & Growth
  {
    key: 'crmCustomers',
    label: 'Customer CRM & Profiles',
    description: 'Customer directory with order history, lifetime spend & search.',
    category: 'crm_growth',
    keywords: ['crm', 'customer', 'users'],
  },
  {
    key: 'walletsCashback',
    label: 'Customer Wallets & Cashback',
    description: 'Credit/debit wallet balances with full transaction audit ledger.',
    category: 'crm_growth',
    keywords: ['wallet', 'cashback', 'loyalty'],
  },
  {
    key: 'couponsPromotions',
    label: 'Coupons & Promo Codes',
    description: 'Percentage/flat discounts, cashback coupons & per-user usage limits.',
    category: 'crm_growth',
    keywords: ['coupon', 'promo', 'offer'],
  },
  {
    key: 'feedbackReviews',
    label: 'Ratings & Dining Reviews',
    description: 'Collect verified food, service, and overall star ratings from guests.',
    category: 'crm_growth',
    keywords: ['feedback', 'review', 'rating'],
  },
  {
    key: 'complaintsCenter',
    label: 'Complaints Control Center',
    description: 'Track, manage, and reply to customer complaints directly.',
    category: 'crm_growth',
    keywords: ['complaint', 'resolution'],
  },

  // 5. Payments & Integrations
  {
    key: 'razorpayGateway',
    label: 'Razorpay Payment Gateway',
    description: 'Online UPI, cards, netbanking, and wallets with webhook verification.',
    category: 'payments_integrations',
    keywords: ['razorpay', 'gateway', 'card'],
  },
  {
    key: 'pay0UpiGateway',
    label: 'Pay0 UPI Gateway',
    description: 'Instant UPI QR & intent checkout links with callback verification.',
    category: 'payments_integrations',
    keywords: ['pay0', 'upi'],
  },
  {
    key: 'whatsappIntegration',
    label: 'WhatsApp Connect (WhatsFlow Pro)',
    description: 'QR / 8-digit pairing, multi-sender support & message history.',
    category: 'payments_integrations',
    keywords: ['whatsapp', 'whatsflow'],
  },
  {
    key: 'whatsappAutomation',
    label: 'WhatsApp Alerts & Broadcasts',
    description: 'Automated order updates, booking confirmations & bulk messages.',
    category: 'payments_integrations',
    keywords: ['broadcast', 'automation', 'alert'],
  },

  // 6. Analytics, AI & Team
  {
    key: 'dashboardAnalytics',
    label: 'Dashboard & Revenue Analytics',
    description: 'Live sales KPIs, trends, peak hours, and date-range filtering.',
    category: 'analytics_team',
    keywords: ['analytics', 'dashboard', 'report'],
  },
  {
    key: 'aiAdvisor',
    label: 'AI Business Advisor',
    description: 'AI-powered menu, sales, and operational insights powered by Gemini.',
    category: 'analytics_team',
    keywords: ['ai', 'gemini', 'advisor'],
  },
  {
    key: 'teamRolesPermissions',
    label: 'Team Roles & Custom Permissions',
    description: '6-role access control (Owner, Manager, Cashier, Chef, Waiter, Cleaner).',
    category: 'analytics_team',
    keywords: ['role', 'team', 'permission', 'rbac'],
  },
  {
    key: 'auditLogs',
    label: 'Activity & Audit Logs',
    description: 'Track staff actions, bill edits, logins, and security events.',
    category: 'analytics_team',
    keywords: ['audit', 'log', 'security'],
  },
  {
    key: 'prioritySupport',
    label: 'Priority Support Tickets',
    description: 'Dedicated support ticket inbox with faster SLA response.',
    category: 'analytics_team',
    keywords: ['support', 'priority', 'sla'],
  },
];

export const ALL_PLAN_FEATURE_KEYS: string[] = PLAN_FEATURE_DEFINITIONS.map((f) => f.key);
export const PLAN_FEATURE_KEY_SET = new Set<string>(ALL_PLAN_FEATURE_KEYS);

export interface PlanLimits {
  maxTables: number; // -1 = unlimited
  maxMenuItems: number; // -1 = unlimited
  maxCustomers: number; // -1 = unlimited
  maxWhatsAppAccounts: number; // -1 = unlimited
  maxGalleryPhotos: number; // -1 = unlimited
}

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  maxTables: 20,
  maxMenuItems: 150,
  maxCustomers: 1000,
  maxWhatsAppAccounts: 1,
  maxGalleryPhotos: 12,
};

export interface PlanLimitDefinition {
  key: keyof PlanLimits;
  label: string;
  hint: string;
  defaultValue: number;
}

export const PLAN_EXTRA_LIMIT_DEFINITIONS: PlanLimitDefinition[] = [
  {
    key: 'maxTables',
    label: 'Dining Tables',
    hint: 'Max tables across floor areas',
    defaultValue: 20,
  },
  {
    key: 'maxMenuItems',
    label: 'Menu Items',
    hint: 'Max active dishes in catalog',
    defaultValue: 150,
  },
  {
    key: 'maxCustomers',
    label: 'CRM Customers',
    hint: 'Max stored customer profiles',
    defaultValue: 1000,
  },
  {
    key: 'maxWhatsAppAccounts',
    label: 'WhatsApp Numbers',
    hint: 'Max linked sender sessions',
    defaultValue: 1,
  },
  {
    key: 'maxGalleryPhotos',
    label: 'Gallery Photos',
    hint: 'Max website gallery images',
    defaultValue: 12,
  },
];

export function normalizePlanLimits(raw?: Partial<PlanLimits> | null): PlanLimits {
  const cleanLimit = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (n <= -1) return -1;
    return Math.max(0, Math.round(n));
  };

  return {
    maxTables: cleanLimit(raw?.maxTables, DEFAULT_PLAN_LIMITS.maxTables),
    maxMenuItems: cleanLimit(raw?.maxMenuItems, DEFAULT_PLAN_LIMITS.maxMenuItems),
    maxCustomers: cleanLimit(raw?.maxCustomers, DEFAULT_PLAN_LIMITS.maxCustomers),
    maxWhatsAppAccounts: cleanLimit(raw?.maxWhatsAppAccounts, DEFAULT_PLAN_LIMITS.maxWhatsAppAccounts),
    maxGalleryPhotos: cleanLimit(raw?.maxGalleryPhotos, DEFAULT_PLAN_LIMITS.maxGalleryPhotos),
  };
}

export function formatPlanLimit(value: number | undefined | null): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 'Unlimited';
  return n.toLocaleString('en-IN');
}

export function getPlanFeatureLabel(key: string): string {
  return PLAN_FEATURE_DEFINITIONS.find((f) => f.key === key)?.label || key;
}

export function buildFeaturesJsonFromSelection(
  selectedKeys: string[],
  customLines: string[] = []
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const key of ALL_PLAN_FEATURE_KEYS) {
    if (selectedKeys.includes(key)) {
      const label = getPlanFeatureLabel(key);
      if (!seen.has(label.toLowerCase())) {
        seen.add(label.toLowerCase());
        out.push(label);
      }
    }
  }

  for (const raw of customLines) {
    const cleaned = raw.trim();
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      out.push(cleaned);
    }
  }

  return out;
}

/**
 * Given a plan's existing `featureKeysJson` and legacy `featuresJson`,
 * returns { featureKeys, customLines } so editing legacy plans feels seamless.
 */
export function resolvePlanFeatureSelection(plan: {
  featureKeysJson?: string[] | null;
  featuresJson?: string[] | null;
}): { featureKeys: string[]; customLines: string[] } {
  const explicitKeys = Array.isArray(plan.featureKeysJson)
    ? plan.featureKeysJson.filter((k) => PLAN_FEATURE_KEY_SET.has(k))
    : [];
  const rawFeatures = Array.isArray(plan.featuresJson) ? plan.featuresJson : [];

  if (explicitKeys.length > 0) {
    const knownLabels = new Set(explicitKeys.map((k) => getPlanFeatureLabel(k).toLowerCase()));
    const customLines = rawFeatures.filter(
      (line) => line.trim() && !knownLabels.has(line.trim().toLowerCase())
    );
    return { featureKeys: explicitKeys, customLines };
  }

  // Fallback for legacy plans seeded with text-only featuresJson
  const matched = new Set<string>();
  const customLines: string[] = [];

  for (const line of rawFeatures) {
    const lower = line.trim().toLowerCase();
    if (!lower) continue;
    let foundMatch = false;
    for (const def of PLAN_FEATURE_DEFINITIONS) {
      if (
        lower === def.label.toLowerCase() ||
        (def.keywords && def.keywords.some((kw) => lower.includes(kw)))
      ) {
        matched.add(def.key);
        foundMatch = true;
      }
    }
    if (!foundMatch) {
      customLines.push(line.trim());
    }
  }

  return {
    featureKeys: ALL_PLAN_FEATURE_KEYS.filter((k) => matched.has(k)),
    customLines,
  };
}

export interface TenantCustomPlan {
  name: string;
  tagline?: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  maxBranches: number;
  maxStaff: number;
  maxOrdersPerMonth: number;
  featuresJson: string[];
  featureKeysJson: string[];
  limitsJson: Record<string, number>;
  sourcePlanId?: number | null;
  sourcePlanName?: string;
  detachedAt?: string;
}

export interface CatalogPlanLike {
  id: number;
  code: string;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  maxBranches: number;
  maxStaff: number;
  maxOrdersPerMonth: number;
  featuresJson: string[];
  featureKeysJson?: string[];
  limitsJson?: Record<string, number>;
  isActive?: boolean;
}

/**
 * Resolves the effective plan for a tenant:
 * - When `planSyncEnabled === false` and `customPlanJson` exists, the tenant
 *   uses its detached, shop-specific custom plan (ignoring catalog changes).
 * - Otherwise it stays synced with the public catalog plan.
 */
export function resolveEffectiveTenantPlan<T extends CatalogPlanLike>(
  tenant: {
    planSyncEnabled?: boolean | null;
    customPlanJson?: TenantCustomPlan | null;
    customPlansJson?: Record<string, TenantCustomPlan> | null;
    planId?: number | null;
  } | null | undefined,
  catalogPlan: T | null | undefined
): (T & { isCustomPlan: boolean; planSyncEnabled: boolean }) | null {
  const perPlanOverride =
    catalogPlan && tenant?.customPlansJson
      ? tenant.customPlansJson[String(catalogPlan.id)]
      : undefined;
  const custom = perPlanOverride || tenant?.customPlanJson;
  if (tenant?.planSyncEnabled === false && custom && custom.name) {
    return {
      ...(catalogPlan || {
        id: custom.sourcePlanId ?? -1,
        code: 'custom',
        isActive: true,
      }),
      id: catalogPlan?.id ?? custom.sourcePlanId ?? -1,
      code: catalogPlan?.code ?? 'custom',
      name: custom.name,
      tagline: custom.tagline ?? catalogPlan?.tagline ?? 'Custom shop-specific plan',
      monthlyPriceInr: Number(custom.monthlyPriceInr) || 0,
      yearlyPriceInr: Number(custom.yearlyPriceInr) || 0,
      maxBranches: Number(custom.maxBranches) || 1,
      maxStaff: Number(custom.maxStaff) || 1,
      maxOrdersPerMonth: Number(custom.maxOrdersPerMonth) || 1,
      featuresJson: Array.isArray(custom.featuresJson) ? custom.featuresJson : [],
      featureKeysJson: Array.isArray(custom.featureKeysJson) ? custom.featureKeysJson : [],
      limitsJson: custom.limitsJson && typeof custom.limitsJson === 'object' ? custom.limitsJson : {},
      isCustomPlan: true,
      planSyncEnabled: false,
    } as T & { isCustomPlan: boolean; planSyncEnabled: boolean };
  }

  if (!catalogPlan) return null;
  return {
    ...catalogPlan,
    isCustomPlan: false,
    planSyncEnabled: true,
  };
}

export interface EffectiveAllPlanLimits extends PlanLimits {
  maxBranches: number;
  maxStaff: number;
  maxOrdersPerMonth: number;
}

export function getEffectivePlanLimits(
  plan?: Partial<CatalogPlanLike> | null
): EffectiveAllPlanLimits {
  const extra = normalizePlanLimits(plan?.limitsJson);
  const cleanCore = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (n <= -1) return -1;
    return Math.max(1, Math.round(n));
  };
  return {
    maxBranches: cleanCore(plan?.maxBranches, 1),
    maxStaff: cleanCore(plan?.maxStaff, 12),
    maxOrdersPerMonth: cleanCore(plan?.maxOrdersPerMonth, 2500),
    ...extra,
  };
}

export function hasPlanFeature(
  plan: { featureKeysJson?: string[] | null; featuresJson?: string[] | null } | null | undefined,
  featureKey: string
): boolean {
  if (!plan) return true;
  if (!PLAN_FEATURE_KEY_SET.has(featureKey)) return true;

  const explicitKeys = Array.isArray(plan.featureKeysJson)
    ? plan.featureKeysJson.filter((k) => PLAN_FEATURE_KEY_SET.has(k))
    : [];
  if (explicitKeys.length > 0) {
    return explicitKeys.includes(featureKey);
  }

  const rawFeatures = Array.isArray(plan.featuresJson) ? plan.featuresJson : [];
  if (rawFeatures.length === 0) {
    return false;
  }
  if (rawFeatures.some((line) => /^everything in /i.test(line.trim()))) {
    return true;
  }

  const { featureKeys } = resolvePlanFeatureSelection(plan);
  return featureKeys.includes(featureKey);
}

const ROUTE_TO_PLAN_FEATURE: Record<string, string> = {
  '/pos': 'posBilling',
  '/orders': 'liveOrders',
  '/kds': 'kitchenDisplay',
  '/waiter': 'waiterService',
  '/tables': 'tablesFloorPlan',
  '/menu': 'menuCatalog',
  '/crm': 'crmCustomers',
  '/analytics': 'analyticsReports',
  '/ai-advisor': 'aiAdvisor',
  '/website': 'restaurantWebsite',
};

export function getRequiredPlanFeatureForRoute(pathname: string): string | null {
  return ROUTE_TO_PLAN_FEATURE[pathname] || null;
}
