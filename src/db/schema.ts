import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';

// 1. SaaS Subscription Plans
export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  monthlyPriceInr: integer('monthly_price_inr').notNull(),
  yearlyPriceInr: integer('yearly_price_inr').notNull(),
  maxBranches: integer('max_branches').notNull(),
  maxStaff: integer('max_staff').notNull(),
  maxOrdersPerMonth: integer('max_orders_per_month').notNull(),
  featuresJson: jsonb('features_json').$type<string[]>().notNull().default([]),
  featureKeysJson: jsonb('feature_keys_json').$type<string[]>().notNull().default([]),
  limitsJson: jsonb('limits_json').$type<Record<string, number>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Multi-Tenant Restaurant Organizations
export const tenants = pgTable('tenants', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull().default(''),
  description: text('description').notNull().default(''),
  logoUrl: text('logo_url').notNull().default(''),
  coverImageUrl: text('cover_image_url').notNull().default(''),
  brandColor: text('brand_color').notNull().default('#B45309'),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  businessHours: text('business_hours').notNull().default(''),
  currency: text('currency').notNull().default('INR'),
  taxRatePercent: doublePrecision('tax_rate_percent').notNull().default(0),
  serviceChargePercent: doublePrecision('service_charge_percent').notNull().default(0),
  status: text('status').notNull().default('active'), // active | trial | suspended | expired
  planId: integer('plan_id').references(() => subscriptionPlans.id),
  planSyncEnabled: boolean('plan_sync_enabled').notNull().default(true),
  customPlanJson: jsonb('custom_plan_json')
    .$type<{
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
    } | null>()
    .default(null),
  customPlansJson: jsonb('custom_plans_json')
    .$type<
      Record<
        string,
        {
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
      >
    >()
    .notNull()
    .default({}),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | yearly
  trialEndsAt: timestamp('trial_ends_at'),
  subscriptionRenewsAt: timestamp('subscription_renews_at'),
  onlineOrderingEnabled: boolean('online_ordering_enabled').notNull().default(false),
  deliveryChargeInr: integer('delivery_charge_inr').notNull().default(0),
  loyaltyPointsPer100Inr: integer('loyalty_points_per_100_inr').notNull().default(0),
  loyaltyRedeemValueInr: doublePrecision('loyalty_redeem_value_inr').notNull().default(0),
  socialLinksJson: jsonb('social_links_json')
    .$type<{
      instagram?: string;
      website?: string;
      whatsapp?: string;
      upiId?: string;
      manualBillingUseUpiQr?: boolean;
      autoCleaningRequestOnComplete?: boolean;
      taxInclusive?: boolean;
      serviceChargeLabel?: string;
      websiteEnabled?: boolean;
      whatsappAccount?: {
        connected: boolean;
        countryCode: string;
        phoneNumber: string;
        e164Digits: string;
        displayNumber: string;
        businessName: string;
        greetingMessage: string;
        showOnWebsite: boolean;
        enableOrderUpdates: boolean;
        enableTableBooking: boolean;
        enableMenuSharing: boolean;
        linkedAt: string | null;
        updatedAt: string | null;
        connectionMode?: 'official_api' | 'qr_gateway';
        officialApi?: {
          enabled: boolean;
          phoneNumberId: string;
          wabaId: string;
          displayNumber: string;
          hasAccessToken: boolean;
          accessTokenMasked: string;
          hasWebhookVerifyToken: boolean;
          webhookVerifyTokenMasked: string;
          updatedAt: string | null;
        };
        qrGateway?: {
          configured: boolean;
          gatewayUrl: string;
          hasPin: boolean;
          pinMasked: string;
          updatedAt: string | null;
        };
        qrAccounts?: Array<{
          slot: 1 | 2;
          label: string;
          status: 'disconnected' | 'qr_pending' | 'connected' | 'error';
          phoneNumber: string;
          displayName: string;
          connectedAt: string | null;
          lastCheckedAt: string | null;
          lastError: string;
        }>;
        automations?: Record<string, boolean>;
      };
      whatsappSecrets?: {
        officialAccessToken?: string;
        officialWebhookVerifyToken?: string;
        qrGatewayPin?: string;
      };
      paymentGateways?: {
        defaultProvider?: 'none' | 'razorpay' | 'pay0';
        razorpay?: {
          configured: boolean;
          enabled: boolean;
          mode: 'test' | 'live';
          keyId: string;
          hasKeySecret: boolean;
          keySecretMasked: string;
          hasWebhookSecret: boolean;
          webhookSecretMasked: string;
          autoCapture: boolean;
          lastTestedAt: string | null;
          lastTestStatus: 'ok' | 'error' | null;
          lastTestMessage: string;
          updatedAt: string | null;
        };
        pay0?: {
          configured: boolean;
          enabled: boolean;
          baseUrl: string;
          merchantLabel: string;
          redirectUrl: string;
          hasUserToken: boolean;
          userTokenMasked: string;
          lastTestedAt: string | null;
          lastTestStatus: 'ok' | 'error' | null;
          lastTestMessage: string;
          updatedAt: string | null;
        };
      };
      paymentGatewaySecrets?: {
        razorpayKeySecret?: string;
        razorpayWebhookSecret?: string;
        pay0UserToken?: string;
      };
      websiteGallery?: Array<{
        id: string;
        url: string;
        caption: string;
        category: string;
      }>;
      seo?: {
        metaTitle?: string;
        metaDescription?: string;
        keywords?: string;
        googleTagId?: string;
        googleSiteVerification?: string;
      };
      featureOverrides?: {
        onlineOrdering?: boolean;
        qrOrdering?: boolean;
        whatsappIntegration?: boolean;
        customSubdomains?: boolean;
        aiAdvisor?: boolean;
        loyaltyWallets?: boolean;
      };
      autoAcceptOrders?: {
        enabled: boolean;
        delaySeconds: number;
        autoSendPaidToKitchen?: boolean;
        autoFilter?: {
          enabled: boolean;
          rateLimitEnabled: boolean;
          cooldownSeconds: number;
          maxOrdersPerCooldown: number;
          valueThresholdEnabled: boolean;
          maxOrderValueInr: number;
        };
        updatedAt?: string;
        updatedByName?: string;
      };
    }>()
    .notNull()
    .default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Restaurant Branches
export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull().default(''),
  managerName: text('manager_name').notNull().default(''),
  openingHours: text('opening_hours').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Users & Staff (linked to Firebase Auth UID)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull().default(''),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  role: text('role').notNull().default('owner'), // super_admin | owner | manager | chef | waiter | cashier | cleaner | inventory_manager | accountant | delivery | customer
  jobTitle: text('job_title').notNull().default('Restaurant Owner'),
  responsibilitiesJson: jsonb('responsibilities_json').$type<string[]>().notNull().default([]),
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('active'), // active | on_leave | inactive
  shiftSchedule: text('shift_schedule').notNull().default('10:00 AM – 07:00 PM'),
  joiningDate: text('joining_date').notNull().default('2025-01-15'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4b. Dining Areas / Rooms / Floor Zones
export const diningZones = pgTable('dining_zones', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  qrToken: text('qr_token').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Dining Tables & Floor Plan
export const diningTables = pgTable('dining_tables', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  tableNumber: text('table_number').notNull(),
  zone: text('zone').notNull().default('Main Hall'),
  capacity: integer('capacity').notNull().default(4),
  shape: text('shape').notNull().default('rectangle'), // round | square | rectangle | oval | bar
  status: text('status').notNull().default('available'), // available | occupied | reserved | cleaning_required
  qrToken: text('qr_token').notNull().unique(),
  currentGuests: integer('current_guests').notNull().default(0),
  assignedWaiterId: integer('assigned_waiter_id').references(() => users.id, { onDelete: 'set null' }),
  posX: integer('pos_x').notNull().default(0),
  posY: integer('pos_y').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Menu Categories
export const menuCategories = pgTable('menu_categories', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  menuPeriod: text('menu_period').notNull().default('all_day'), // all_day | breakfast | lunch | dinner | seasonal
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Menu Items
export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  categoryId: integer('category_id')
    .references(() => menuCategories.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceInr: doublePrecision('price_inr').notNull(),
  offerPriceInr: doublePrecision('offer_price_inr'),
  branchPricesJson: jsonb('branch_prices_json').$type<Record<string, number>>().notNull().default({}),
  imageUrl: text('image_url').notNull().default(''),
  dietaryType: text('dietary_type').notNull().default('veg'), // veg | non_veg | vegan | egg
  allergensJson: jsonb('allergens_json').$type<string[]>().notNull().default([]),
  ingredientsSummary: text('ingredients_summary').notNull().default(''),
  variantsJson: jsonb('variants_json')
    .$type<Array<{ name: string; priceDelta: number; offerPrice?: number | null }>>()
    .notNull()
    .default([]),
  addonsJson: jsonb('addons_json')
    .$type<Array<{ name: string; price: number }>>()
    .notNull()
    .default([]),
  availabilityStatus: text('availability_status').notNull().default('available'), // available | temporarily_unavailable | out_of_stock | available_soon | hidden
  isFeatured: boolean('is_featured').notNull().default(false),
  isBestseller: boolean('is_bestseller').notNull().default(false),
  prepTimeMins: integer('prep_time_mins').notNull().default(15),
  requiresCooking: boolean('requires_cooking').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Suppliers
export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  contactPerson: text('contact_person').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  category: text('category').notNull().default('Produce & Spices'),
  gstin: text('gstin').notNull().default(''),
  outstandingBalanceInr: doublePrecision('outstanding_balance_inr').notNull().default(0),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Inventory Items (Branch-level raw materials & ingredients)
export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('Ingredients'),
  unit: text('unit').notNull().default('kg'), // kg | g | L | ml | pcs | packets
  currentStock: doublePrecision('current_stock').notNull().default(0),
  minThreshold: doublePrecision('min_threshold').notNull().default(5),
  unitCostInr: doublePrecision('unit_cost_inr').notNull().default(0),
  supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  batchNumber: text('batch_number').notNull().default(''),
  expiryDate: text('expiry_date').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. Recipes (Menu Item -> Inventory Ingredient Mapping)
export const recipes = pgTable('recipes', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id')
    .references(() => menuItems.id, { onDelete: 'cascade' })
    .notNull(),
  inventoryItemId: integer('inventory_item_id')
    .references(() => inventoryItems.id, { onDelete: 'cascade' })
    .notNull(),
  quantityRequired: doublePrecision('quantity_required').notNull(),
});

// 11. Auditable Stock Movement Ledger
export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  inventoryItemId: integer('inventory_item_id')
    .references(() => inventoryItems.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // purchase | order_deduction | adjustment | wastage | transfer_in | transfer_out
  quantityDelta: doublePrecision('quantity_delta').notNull(),
  unitCostInr: doublePrecision('unit_cost_inr').notNull().default(0),
  referenceNote: text('reference_note').notNull().default(''),
  performedByName: text('performed_by_name').notNull().default('System'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Purchase Orders
export const purchaseOrders = pgTable('purchase_orders', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id, { onDelete: 'cascade' })
    .notNull(),
  poNumber: text('po_number').notNull(),
  itemsJson: jsonb('items_json')
    .$type<Array<{ inventoryItemId: number; name: string; quantity: number; unit: string; unitCostInr: number }>>()
    .notNull()
    .default([]),
  totalAmountInr: doublePrecision('total_amount_inr').notNull().default(0),
  status: text('status').notNull().default('ordered'), // draft | ordered | received | cancelled
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  receivedAt: timestamp('received_at'),
});

// 13. Customers (CRM & Loyalty)
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid'),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  walletBalanceInr: doublePrecision('wallet_balance_inr').notNull().default(0),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  membershipTier: text('membership_tier').notNull().default('Bronze'), // Bronze | Silver | Gold | Platinum
  totalSpentInr: doublePrecision('total_spent_inr').notNull().default(0),
  orderCount: integer('order_count').notNull().default(0),
  favoritesJson: jsonb('favorites_json').$type<number[]>().notNull().default([]),
  preferences: text('preferences').notNull().default(''),
  marketingConsent: boolean('marketing_consent').notNull().default(true),
  birthday: text('birthday').notNull().default(''),
  accessStatus: text('access_status').notNull().default('active'), // active | blocked | suspended
  blockScope: text('block_scope').notNull().default(''), // '' | account | device | both
  suspendedUntil: timestamp('suspended_until'),
  restrictionReason: text('restriction_reason').notNull().default(''),
  lastDeviceId: text('last_device_id').notNull().default(''),
  lastDeviceName: text('last_device_name').notNull().default(''),
  lastIp: text('last_ip').notNull().default(''),
  restrictedAt: timestamp('restricted_at'),
  restrictedByName: text('restricted_by_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Coupons & Promotional Offers
export const coupons = pgTable('coupons', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  code: text('code').notNull(),
  title: text('title').notNull(),
  discountType: text('discount_type').notNull().default('percentage'), // percentage | fixed
  discountValue: doublePrecision('discount_value').notNull(),
  minOrderInr: doublePrecision('min_order_inr').notNull().default(0),
  maxOrderInr: doublePrecision('max_order_inr'),
  maxDiscountInr: doublePrecision('max_discount_inr').notNull().default(500),
  usageLimit: integer('usage_limit').notNull().default(500),
  usageCount: integer('usage_count').notNull().default(0),
  perUserLimit: integer('per_user_limit').notNull().default(0), // 0 = multiple/unlimited, 1 = once per user, >1 = max N per user
  rewardMode: text('reward_mode').notNull().default('direct_discount'), // direct_discount | wallet_cashback
  isFirstOrderOnly: boolean('is_first_order_only').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: text('expires_at').notNull().default('2027-12-31'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Orders
export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  orderNumber: text('order_number').notNull().unique(),
  orderType: text('order_type').notNull().default('dine_in'), // dine_in | qr_table | takeaway | delivery | waiter | online
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  customTableLabel: text('custom_table_label').notNull().default(''),
  customZoneName: text('custom_zone_name').notNull().default(''),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull().default('Walk-in Guest'),
  customerPhone: text('customer_phone').notNull().default(''),
  deliveryAddress: text('delivery_address').notNull().default(''),
  deliveryInstructions: text('delivery_instructions').notNull().default(''),
  assignedWaiterId: integer('assigned_waiter_id').references(() => users.id, { onDelete: 'set null' }),
  assignedDeliveryId: integer('assigned_delivery_id').references(() => users.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('new'), // new | accepted | preparing | ready | served | out_for_delivery | completed | cancelled | held
  priority: text('priority').notNull().default('normal'), // normal | high | vip
  subtotalInr: doublePrecision('subtotal_inr').notNull().default(0),
  discountInr: doublePrecision('discount_inr').notNull().default(0),
  couponCode: text('coupon_code').notNull().default(''),
  loyaltyPointsUsed: integer('loyalty_points_used').notNull().default(0),
  taxInr: doublePrecision('tax_inr').notNull().default(0),
  serviceChargeInr: doublePrecision('service_charge_inr').notNull().default(0),
  deliveryChargeInr: doublePrecision('delivery_charge_inr').notNull().default(0),
  totalInr: doublePrecision('total_inr').notNull().default(0),
  paymentStatus: text('payment_status').notNull().default('unpaid'), // unpaid | partial | paid | refunded
  notes: text('notes').notNull().default(''),
  inventoryDeducted: boolean('inventory_deducted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. Order Line Items
export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
  itemName: text('item_name').notNull(),
  variantName: text('variant_name').notNull().default(''),
  addonsJson: jsonb('addons_json')
    .$type<Array<{ name: string; price: number }>>()
    .notNull()
    .default([]),
  quantity: integer('quantity').notNull().default(1),
  unitPriceInr: doublePrecision('unit_price_inr').notNull(),
  lineTotalInr: doublePrecision('line_total_inr').notNull(),
  specialInstructions: text('special_instructions').notNull().default(''),
  kitchenStatus: text('kitchen_status').notNull().default('queued'), // queued | preparing | ready | picked_up | served | cancelled
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16b. Order Fraud / Strike Risk Profiles (Phone, Device, IP)
export const orderRiskProfiles = pgTable(
  'order_risk_profiles',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(), // phone | device | ip
    targetKey: text('target_key').notNull(),
    riskScore: integer('risk_score').notNull().default(0),
    strikeCount: integer('strike_count').notNull().default(0),
    lastReason: text('last_reason').notNull().default(''),
    lastOrderNumber: text('last_order_number').notNull().default(''),
    lastStrikeAt: timestamp('last_strike_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_order_risk_profiles_lookup').on(table.tenantId, table.targetType, table.targetKey),
  ]
);

// 16c. Per-Order Risk Assessment & Verification Log
export const orderRiskAssessments = pgTable(
  'order_risk_assessments',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    riskScore: integer('risk_score').notNull().default(0),
    verdict: text('verdict').notNull().default('clean'), // clean | flagged
    reasonsJson: jsonb('reasons_json')
      .$type<Array<{ code: string; label: string; detail: string; score: number }>>()
      .notNull()
      .default([]),
    deviceId: text('device_id').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    sessionKey: text('session_key').notNull().default(''),
    phoneNormalized: text('phone_normalized').notNull().default(''),
    tableKey: text('table_key').notNull().default(''),
    autoAccepted: boolean('auto_accepted').notNull().default(false),
    verifiedAt: timestamp('verified_at'),
    verifiedByName: text('verified_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_order_risk_assessments_order').on(table.tenantId, table.orderId),
    index('idx_order_risk_assessments_recent').on(table.tenantId, table.createdAt),
    index('idx_order_risk_assessments_table').on(table.tenantId, table.tableKey, table.createdAt),
  ]
);

// 17. Order Status Audit History
export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  fromStatus: text('from_status').notNull().default(''),
  toStatus: text('to_status').notNull(),
  changedByName: text('changed_by_name').notNull().default('System'),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. Payments & Refunds
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  method: text('method').notNull().default('upi'), // cash | upi | card | wallet
  amountInr: doublePrecision('amount_inr').notNull(),
  referenceNo: text('reference_no').notNull().default(''),
  status: text('status').notNull().default('completed'), // completed | refunded
  recordedByName: text('recorded_by_name').notNull().default('Cashier'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 19. Table Reservations & Waitlist
export const reservations = pgTable('reservations', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  guestCount: integer('guest_count').notNull().default(2),
  reservationDate: text('reservation_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:MM
  durationMins: integer('duration_mins').notNull().default(90),
  status: text('status').notNull().default('confirmed'), // confirmed | seated | waitlist | completed | cancelled | no_show
  specialRequests: text('special_requests').notNull().default(''),
  estimatedWaitMins: integer('estimated_wait_mins').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 20. Expenses
export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull(),
  title: text('title').notNull(),
  amountInr: doublePrecision('amount_inr').notNull(),
  paymentMethod: text('payment_method').notNull().default('upi'),
  vendorName: text('vendor_name').notNull().default(''),
  expenseDate: text('expense_date').notNull(),
  notes: text('notes').notNull().default(''),
  recordedByName: text('recorded_by_name').notNull().default('Accountant'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Cash Register Shifts
export const cashRegisterShifts = pgTable('cash_register_shifts', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  openedByName: text('opened_by_name').notNull(),
  openingBalanceInr: doublePrecision('opening_balance_inr').notNull().default(0),
  cashSalesInr: doublePrecision('cash_sales_inr').notNull().default(0),
  cashInInr: doublePrecision('cash_in_inr').notNull().default(0),
  cashOutInr: doublePrecision('cash_out_inr').notNull().default(0),
  closingBalanceInr: doublePrecision('closing_balance_inr'),
  expectedBalanceInr: doublePrecision('expected_balance_inr').notNull().default(0),
  status: text('status').notNull().default('open'), // open | closed
  notes: text('notes').notNull().default(''),
  openedAt: timestamp('opened_at').defaultNow().notNull(),
  closedAt: timestamp('closed_at'),
});

// 22. Staff Tasks & Cleaning Automation
export const staffTasks = pgTable('staff_tasks', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull().default('table_cleaning'),
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  assignedToUserId: integer('assigned_to_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedToName: text('assigned_to_name').notNull().default('Housekeeping Team'),
  priority: text('priority').notNull().default('high'), // low | medium | high | urgent
  status: text('status').notNull().default('pending'), // pending | in_progress | completed | verified
  checklistJson: jsonb('checklist_json')
    .$type<Array<{ label: string; done: boolean }>>()
    .notNull()
    .default([]),
  dueAt: timestamp('due_at'),
  verifiedByName: text('verified_by_name').notNull().default(''),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 23. Staff Attendance & Leave Requests
export const staffAttendance = pgTable('staff_attendance', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  staffName: text('staff_name').notNull(),
  attendanceDate: text('attendance_date').notNull(),
  checkInTime: text('check_in_time').notNull().default(''),
  checkOutTime: text('check_out_time').notNull().default(''),
  status: text('status').notNull().default('present'), // present | late | leave_requested | leave_approved | absent
  overtimeMins: integer('overtime_mins').notNull().default(0),
  leaveReason: text('leave_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 24. Loyalty Points Ledger
export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  type: text('type').notNull(), // earned | redeemed | bonus | expired
  points: integer('points').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 25. Customer Feedback
export const customerFeedback = pgTable('customer_feedback', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  rating: integer('rating').notNull(),
  foodRating: integer('food_rating').notNull().default(5),
  serviceRating: integer('service_rating').notNull().default(5),
  comment: text('comment').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 26. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  targetRole: text('target_role').notNull().default('all'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('order'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 27. SaaS Support Tickets
export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('Technical'),
  priority: text('priority').notNull().default('medium'),
  status: text('status').notNull().default('open'),
  createdByName: text('created_by_name').notNull(),
  messagesJson: jsonb('messages_json')
    .$type<Array<{ sender: string; role: string; text: string; at: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 28. Platform Announcements (Super Admin)
export const platformAnnouncements = pgTable('platform_announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  severity: text('severity').notNull().default('info'), // info | maintenance | feature
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 29. Audit Logs (append-only, indexed for day/hour anti-theft forensics)
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
    actorUserId: integer('actor_user_id'),
    actorName: text('actor_name').notNull().default(''),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    category: text('category').notNull().default('platform'), // billing | orders | inventory | menu | staff | wallet | auth | settings | platform | support
    severity: text('severity').notNull().default('info'), // info | medium | high | critical
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    amountInr: doublePrecision('amount_inr'),
    ipAddress: text('ip_address').notNull().default(''),
    deviceLabel: text('device_label').notNull().default(''),
    metaJson: jsonb('meta_json').$type<Record<string, unknown>>().notNull().default({}),
    details: text('details').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_created_at_idx').on(table.createdAt),
    index('audit_logs_tenant_created_idx').on(table.tenantId, table.createdAt),
    index('audit_logs_severity_created_idx').on(table.severity, table.createdAt),
    index('audit_logs_category_created_idx').on(table.category, table.createdAt),
    index('audit_logs_action_created_idx').on(table.action, table.createdAt),
  ]
);

// 30. Team Member Invitations (single-use invite links with locked email, phone & role)
export const teamInvitations = pgTable('team_invitations', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  token: text('token').notNull().unique(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  role: text('role').notNull(), // manager | cashier | chef | waiter | staff
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('pending'), // pending | accepted | revoked
  invitedByUserId: integer('invited_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  acceptedUserId: integer('accepted_user_id').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 31. Customer Complaints (submitted from QR Guest Account modal)
export const customerComplaints = pgTable('customer_complaints', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  customerPhone: text('customer_phone').notNull().default(''),
  category: text('category').notNull().default('Food Quality'), // Food Quality | Service | Order Delay | Billing | Hygiene | Other
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // open | in_progress | resolved
  resolutionNote: text('resolution_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 32. Custom Shop Subdomains (*.arventaventures.online) & Scannable QR Storefronts
export const shopSubdomains = pgTable('shop_subdomains', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  subdomain: text('subdomain').notNull().unique(),
  displayName: text('display_name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  coverImageUrl: text('cover_image_url').notNull().default(''),
  description: text('description').notNull().default(''),
  offerings: text('offerings').notNull().default(''),
  address: text('address').notNull().default(''),
  contactPhone: text('contact_phone').notNull().default(''),
  businessHours: text('business_hours').notNull().default(''),
  brandColor: text('brand_color').notNull().default('#B45309'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 33. Customer Account Wallet Ledger (credits, cashback, refunds, debits)
export const customerWalletTransactions = pgTable('customer_wallet_transactions', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
  type: text('type').notNull(), // credit | debit | refund | cashback
  amountInr: doublePrecision('amount_inr').notNull(),
  balanceAfterInr: doublePrecision('balance_after_inr').notNull(),
  description: text('description').notNull(),
  performedByName: text('performed_by_name').notNull().default('Restaurant'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 34. Public Website Contact & Demo Requests
export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  referenceId: text('reference_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  restaurantName: text('restaurant_name').notNull().default(''),
  outletsCount: text('outlets_count').notNull().default('1'),
  topic: text('topic').notNull().default('Sales & Demo'),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // new | contacted | resolved
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 35. Global Platform Settings & Website Controls (Single-row id=1)
export const platformSettings = pgTable('platform_settings', {
  id: integer('id').primaryKey().default(1),
  brandName: text('brand_name').notNull().default('RestoCraft'),
  tagline: text('tagline').notNull().default('Restaurant Management & Automation'),
  supportEmail: text('support_email').notNull().default('help.ecomart01@gmail.com'),
  supportPhone: text('support_phone').notNull().default(''),
  defaultCurrency: text('default_currency').notNull().default('INR'),
  defaultTrialDays: integer('default_trial_days').notNull().default(14),
  registrationsEnabled: boolean('registrations_enabled').notNull().default(true),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  maintenanceMessage: text('maintenance_message')
    .notNull()
    .default('Scheduled maintenance in progress. Please check back shortly.'),
  publicBannerEnabled: boolean('public_banner_enabled').notNull().default(false),
  publicBannerText: text('public_banner_text').notNull().default(''),
  publicBannerTone: text('public_banner_tone').notNull().default('info'), // info | warning | feature
  featureFlagsJson: jsonb('feature_flags_json')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({
      onlineOrdering: true,
      qrOrdering: true,
      kitchenDisplay: true,
      waiterService: true,
      menuCatalog: true,
      restaurantWebsite: true,
      whatsappIntegration: true,
      aiAdvisor: true,
    }),
  seoMetaTitle: text('seo_meta_title').notNull().default(''),
  seoMetaDescription: text('seo_meta_description').notNull().default(''),
  seoKeywords: text('seo_keywords').notNull().default(''),
  googleAnalyticsId: text('google_analytics_id').notNull().default(''),
  googleSiteVerification: text('google_site_verification').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 34. Broadcast Message Templates (Super Admin reusable templates with dynamic variables)
export const broadcastTemplates = pgTable('broadcast_templates', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull().default('info'), // info | feature | maintenance | offer | payment | alert | update | welcome
  titleTemplate: text('title_template').notNull(),
  bodyTemplate: text('body_template').notNull(),
  defaultChannelsJson: jsonb('default_channels_json')
    .$type<Array<'in_app' | 'whatsapp' | 'email'>>()
    .notNull()
    .default(['in_app']),
  createdByEmail: text('created_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 35. Broadcast Campaigns (Super Admin multi-channel broadcasts)
export const broadcastCampaigns = pgTable('broadcast_campaigns', {
  id: serial('id').primaryKey(),
  announcementId: integer('announcement_id').references(() => platformAnnouncements.id, {
    onDelete: 'set null',
  }),
  templateId: integer('template_id').references(() => broadcastTemplates.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull().default('info'), // info | feature | maintenance | offer | payment | alert | update | welcome
  channelsJson: jsonb('channels_json')
    .$type<Array<'in_app' | 'whatsapp' | 'email'>>()
    .notNull()
    .default(['in_app']),
  audienceType: text('audience_type').notNull().default('all'), // all | active | with_plan | no_plan | suspended | selected
  targetTenantIdsJson: jsonb('target_tenant_ids_json').$type<number[]>().notNull().default([]),
  totalRecipients: integer('total_recipients').notNull().default(0),
  status: text('status').notNull().default('published'), // scheduled | draft | published
  scheduledAt: timestamp('scheduled_at'),
  createdByEmail: text('created_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 36. Broadcast Deliveries (Step-by-step per-shop, per-channel tracking)
export const broadcastDeliveries = pgTable('broadcast_deliveries', {
  id: serial('id').primaryKey(),
  campaignId: integer('campaign_id')
    .references(() => broadcastCampaigns.id, { onDelete: 'cascade' })
    .notNull(),
  tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  tenantName: text('tenant_name').notNull(),
  ownerName: text('owner_name').notNull().default(''),
  recipientEmail: text('recipient_email').notNull().default(''),
  recipientPhone: text('recipient_phone').notNull().default(''),
  channel: text('channel').notNull(), // in_app | whatsapp | email
  renderedTitle: text('rendered_title').notNull(),
  renderedBody: text('rendered_body').notNull(),
  notificationId: integer('notification_id').references(() => notifications.id, {
    onDelete: 'set null',
  }),
  status: text('status').notNull().default('queued'), // queued | sent | read | skipped | failed
  statusNote: text('status_note').notNull().default(''),
  sentAt: timestamp('sent_at'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 37. Auto Broadcast Rules (Event & plan-lifecycle automatic broadcast templates)
export const autoBroadcastRules = pgTable('auto_broadcast_rules', {
  id: serial('id').primaryKey(),
  triggerKey: text('trigger_key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  isEnabled: boolean('is_enabled').notNull().default(false),
  type: text('type').notNull().default('info'), // info | feature | maintenance | offer | payment | alert | update | welcome
  titleTemplate: text('title_template').notNull(),
  bodyTemplate: text('body_template').notNull(),
  channelsJson: jsonb('channels_json')
    .$type<Array<'in_app' | 'whatsapp' | 'email'>>()
    .notNull()
    .default(['in_app']),
  totalSentCount: integer('total_sent_count').notNull().default(0),
  lastTriggeredAt: timestamp('last_triggered_at'),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 38. Auto Broadcast Deduplication Logs (Prevents duplicate sends per shop & cycle)
export const autoBroadcastLogs = pgTable('auto_broadcast_logs', {
  id: serial('id').primaryKey(),
  ruleId: integer('rule_id')
    .references(() => autoBroadcastRules.id, { onDelete: 'cascade' })
    .notNull(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  triggerKey: text('trigger_key').notNull(),
  dedupeKey: text('dedupe_key').notNull().unique(),
  campaignId: integer('campaign_id').references(() => broadcastCampaigns.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 39. Platform Messaging Settings & External Connections (Singleton id = 1)
export const platformMessagingSettings = pgTable('platform_messaging_settings', {
  id: integer('id').primaryKey(),
  // Broadcast delivery pacing & anti-ban typing simulation
  inAppDelaySeconds: integer('in_app_delay_seconds').notNull().default(1),
  emailDelaySeconds: integer('email_delay_seconds').notNull().default(3),
  whatsappIntervalMinutes: integer('whatsapp_interval_minutes').notNull().default(10),
  whatsappTypingMode: text('whatsapp_typing_mode').notNull().default('auto'), // auto | manual
  whatsappTypingSeconds: integer('whatsapp_typing_seconds').notNull().default(4),
  // Resend Email API credentials (secrets never sent back raw to browser)
  resendEnabled: boolean('resend_enabled').notNull().default(false),
  resendApiKey: text('resend_api_key').notNull().default(''),
  resendFromEmail: text('resend_from_email').notNull().default(''),
  resendFromName: text('resend_from_name').notNull().default('RestoCraft'),
  resendReplyTo: text('resend_reply_to').notNull().default(''),
  resendLastTestAt: timestamp('resend_last_test_at'),
  resendLastStatus: text('resend_last_status').notNull().default(''),
  // Third-Party WhatsApp QR Code API Gateway (Evolution API / custom HTTP QR API)
  waEnabled: boolean('wa_enabled').notNull().default(false),
  waProviderType: text('wa_provider_type').notNull().default('evolution'), // evolution | custom_qr
  waGatewayUrl: text('wa_gateway_url').notNull().default(''),
  waGatewayApiKey: text('wa_gateway_api_key').notNull().default(''),
  waInstanceName: text('wa_instance_name').notNull().default('default'),
  waConnectionState: text('wa_connection_state').notNull().default('disconnected'), // disconnected | connecting | open
  waConnectedPhone: text('wa_connected_phone').notNull().default(''),
  waLastCheckedAt: timestamp('wa_last_checked_at'),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 40. Customer Device Restrictions (Blocks or temporarily suspends specific customer devices per tenant)
export const customerDeviceRestrictions = pgTable('customer_device_restrictions', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
  deviceId: text('device_id').notNull(),
  deviceName: text('device_name').notNull().default(''),
  status: text('status').notNull().default('blocked'), // blocked | suspended
  suspendedUntil: timestamp('suspended_until'),
  reason: text('reason').notNull().default(''),
  createdByName: text('created_by_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customerQrScans = pgTable('customer_qr_scans', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  qrToken: text('qr_token').notNull(),
  qrMode: text('qr_mode').notNull().default('table'), // table | zone
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  tableLabel: text('table_label').notNull().default(''),
  zoneName: text('zone_name').notNull().default(''),
  deviceId: text('device_id').notNull().default(''),
  deviceName: text('device_name').notNull().default(''),
  ipAddress: text('ip_address').notNull().default(''),
  userAgent: text('user_agent').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 41. Super Admin Private Notes
export const adminNotes = pgTable('admin_notes', {
  id: serial('id').primaryKey(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull().default(''),
  content: text('content').notNull().default(''),
  isPinned: boolean('is_pinned').notNull().default(false),
  color: text('color').notNull().default('default'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 42. QR Menu Scans (Analytics conversion tracking)
export const qrScans = pgTable('qr_scans', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  branchId: integer('branch_id')
    .references(() => branches.id, { onDelete: 'cascade' })
    .notNull(),
  tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
  zoneName: text('zone_name').notNull().default(''),
  scanKind: text('scan_kind').notNull().default('table'),
  deviceId: text('device_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 43. Saved Custom Reports & AI-Combined Reports
export const customReports = pgTable(
  'custom_reports',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('custom'),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    createdByAi: boolean('created_by_ai').notNull().default(false),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull().default('Owner'),
    isFavorite: boolean('is_favorite').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('custom_reports_tenant_idx').on(table.tenantId, table.updatedAt)]
);

// 44. AI Report Chat Sessions (Persistent multi-turn history)
export const aiReportSessions = pgTable(
  'ai_report_sessions',
  {
    id: serial('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull().default('New report chat'),
    messagesJson: jsonb('messages_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    lastReportContextJson: jsonb('last_report_context_json').$type<Record<string, unknown> | null>().default(null),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ai_report_sessions_tenant_idx').on(table.tenantId, table.lastMessageAt)]
);

// 45. Guest Wi-Fi Configuration (Password-free time-limited access per tenant)
export const guestWifiConfigs = pgTable('guest_wifi_configs', {
  tenantId: integer('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  autoGrantOnOrder: boolean('auto_grant_on_order').notNull().default(true),
  ssid: text('ssid').notNull().default('Guest-WiFi'),
  defaultDurationMinutes: integer('default_duration_minutes').notNull().default(60),
  maxDevicesPerOrder: integer('max_devices_per_order').notNull().default(2),
  controllerType: text('controller_type').notNull().default('webhook'),
  authorizeUrl: text('authorize_url').notNull().default(''),
  disconnectUrl: text('disconnect_url').notNull().default(''),
  encryptedApiSecret: text('encrypted_api_secret').notNull().default(''),
  hasApiSecret: boolean('has_api_secret').notNull().default(false),
  welcomeMessage: text('welcome_message')
    .notNull()
    .default('Enjoy complimentary time-limited Wi-Fi with your order.'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 46. Guest Wi-Fi Sessions (Per-order / per-guest time-limited tokens)
export const guestWifiSessions = pgTable(
  'guest_wifi_sessions',
  {
    id: text('id').primaryKey(),
    tenantId: integer('tenant_id')
      .references(() => tenants.id, { onDelete: 'cascade' })
      .notNull(),
    branchId: integer('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    orderId: integer('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderNumber: text('order_number'),
    tableId: integer('table_id').references(() => diningTables.id, { onDelete: 'set null' }),
    tableNumber: text('table_number'),
    tableZone: text('table_zone'),
    customerName: text('customer_name').notNull().default('Guest'),
    customerPhone: text('customer_phone').notNull().default(''),
    token: text('token').notNull().unique(),
    ssid: text('ssid').notNull().default('Guest-WiFi'),
    durationMinutes: integer('duration_minutes').notNull().default(60),
    maxDevices: integer('max_devices').notNull().default(2),
    status: text('status').notNull().default('pending'),
    clientIp: text('client_ip').notNull().default(''),
    clientUserAgent: text('client_user_agent').notNull().default(''),
    clientDeviceLabel: text('client_device_label').notNull().default(''),
    grantedBy: text('granted_by').notNull().default('Auto (Order)'),
    routerSynced: boolean('router_synced').notNull().default(false),
    routerSyncNote: text('router_sync_note').notNull().default(''),
    connectedAt: timestamp('connected_at'),
    expiresAt: timestamp('expires_at').notNull(),
    disconnectedAt: timestamp('disconnected_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_guest_wifi_sessions_tenant_status').on(
      table.tenantId,
      table.status,
      table.expiresAt
    ),
    index('idx_guest_wifi_sessions_tenant_created').on(table.tenantId, table.createdAt),
  ]
);


