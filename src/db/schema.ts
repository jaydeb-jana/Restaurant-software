import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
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
  businessHours: text('business_hours').notNull().default('11:00 AM – 11:30 PM'),
  currency: text('currency').notNull().default('INR'),
  taxRatePercent: doublePrecision('tax_rate_percent').notNull().default(5),
  serviceChargePercent: doublePrecision('service_charge_percent').notNull().default(5),
  status: text('status').notNull().default('active'), // active | trial | suspended | expired
  planId: integer('plan_id').references(() => subscriptionPlans.id),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | yearly
  trialEndsAt: timestamp('trial_ends_at'),
  subscriptionRenewsAt: timestamp('subscription_renews_at'),
  onlineOrderingEnabled: boolean('online_ordering_enabled').notNull().default(true),
  deliveryChargeInr: integer('delivery_charge_inr').notNull().default(40),
  loyaltyPointsPer100Inr: integer('loyalty_points_per_100_inr').notNull().default(10),
  loyaltyRedeemValueInr: doublePrecision('loyalty_redeem_value_inr').notNull().default(1),
  socialLinksJson: jsonb('social_links_json')
    .$type<{
      instagram?: string;
      website?: string;
      whatsapp?: string;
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
  openingHours: text('opening_hours').notNull().default('11:00 AM – 11:30 PM'),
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
  maxDiscountInr: doublePrecision('max_discount_inr').notNull().default(500),
  usageLimit: integer('usage_limit').notNull().default(500),
  usageCount: integer('usage_count').notNull().default(0),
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
  kitchenStatus: text('kitchen_status').notNull().default('queued'), // queued | preparing | ready | served | cancelled
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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

// 29. Audit Logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => tenants.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull().default(''),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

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


