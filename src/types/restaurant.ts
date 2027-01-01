import type { WhatsAppAccountConfig } from '../lib/whatsapp-account';
import type { PaymentGatewaysConfig } from '../lib/payment-gateways';
import type { AutoAcceptOrdersConfig, OrderRiskAssessment } from '../lib/auto-accept';

export interface SubscriptionPlan {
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
  limitsJson?: {
    maxTables?: number;
    maxMenuItems?: number;
    maxCustomers?: number;
    maxWhatsAppAccounts?: number;
    maxGalleryPhotos?: number;
  };
  isActive: boolean;
}

export interface WebsiteGalleryItem {
  id: string;
  url: string;
  caption: string;
  category: 'Ambience' | 'Signature Dishes' | 'Kitchen' | 'Celebrations' | string;
}

export interface WebsiteSeoSettings {
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string;
  googleTagId?: string;
  googleSiteVerification?: string;
}

export interface Tenant {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  logoUrl: string;
  coverImageUrl: string;
  brandColor: string;
  email: string;
  phone: string;
  address: string;
  gstin: string;
  businessHours: string;
  currency: string;
  taxRatePercent: number;
  serviceChargePercent: number;
  status: string;
  planId: number | null;
  billingCycle: string;
  onlineOrderingEnabled: boolean;
  deliveryChargeInr: number;
  loyaltyPointsPer100Inr: number;
  loyaltyRedeemValueInr: number;
  socialLinksJson: {
    instagram?: string;
    website?: string;
    whatsapp?: string;
    upiId?: string;
    manualBillingUseUpiQr?: boolean;
    autoCleaningRequestOnComplete?: boolean;
    taxInclusive?: boolean;
    serviceChargeLabel?: string;
    websiteEnabled?: boolean;
    whatsappAccount?: WhatsAppAccountConfig;
    paymentGateways?: PaymentGatewaysConfig;
    websiteGallery?: WebsiteGalleryItem[];
    seo?: WebsiteSeoSettings;
    autoAcceptOrders?: AutoAcceptOrdersConfig;
    queuedPlans?: Array<{
      id: string;
      planId: number;
      planName: string;
      billingCycle: 'monthly' | 'yearly';
      durationDays: number;
      priceInr: number;
      startsAt: string;
      endsAt: string;
      note?: string;
    }>;
  };
}

export interface Branch {
  id: number;
  tenantId: number;
  slug: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  managerName: string;
  openingHours: string;
  isActive: boolean;
}

export interface DiningZone {
  id: number;
  tenantId: number;
  branchId: number;
  name: string;
  description: string;
  qrToken?: string | null;
  sortOrder: number;
}

export type TableShape = 'round' | 'square' | 'rectangle' | 'oval' | 'bar';

export interface DiningTable {
  id: number;
  tenantId: number;
  branchId: number;
  tableNumber: string;
  zone: string;
  capacity: number;
  shape: TableShape | string;
  status: 'available' | 'occupied' | 'reserved' | 'cleaning_required';
  qrToken: string;
  currentGuests: number;
  assignedWaiterId: number | null;
}

export interface MenuCategory {
  id: number;
  tenantId: number;
  name: string;
  description: string;
  menuPeriod: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItem {
  id: number;
  tenantId: number;
  categoryId: number;
  name: string;
  description: string;
  priceInr: number;
  offerPriceInr?: number | null;
  effectivePriceInr?: number;
  branchPricesJson: Record<string, number>;
  imageUrl: string;
  dietaryType: 'veg' | 'non_veg' | 'vegan' | 'egg';
  allergensJson: string[];
  ingredientsSummary: string;
  variantsJson: Array<{ name: string; priceDelta: number; offerPrice?: number | null }>;
  addonsJson: Array<{ name: string; price: number }>;
  availabilityStatus: 'available' | 'temporarily_unavailable' | 'out_of_stock' | 'available_soon' | 'hidden';
  isFeatured: boolean;
  isBestseller: boolean;
  prepTimeMins: number;
  requiresCooking?: boolean;
  recipes?: Array<{
    id: number;
    inventoryItemId: number;
    ingredientName: string;
    quantityRequired: number;
    unit: string;
    unitCostInr: number;
  }>;
  ingredientCostInr?: number;
  foodCostPercent?: number;
}

export interface OrderItem {
  id: number;
  orderId: number;
  menuItemId: number | null;
  itemName: string;
  variantName: string;
  addonsJson: Array<{ name: string; price: number }>;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  specialInstructions: string;
  kitchenStatus: 'queued' | 'preparing' | 'ready' | 'picked_up' | 'served' | 'cancelled';
}

export interface OrderPayment {
  id: number;
  orderId: number;
  method: string;
  amountInr: number;
  referenceNo: string;
  status: string;
  recordedByName: string;
  createdAt: string;
}

export interface OrderCustomerProfile {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  hasAccount: boolean;
  membershipTier: string;
  totalOrders: number;
  completedOrders: number;
  paidOrders: number;
  cancelledOrders: number;
  totalSpentInr: number;
  loyaltyPoints: number;
  walletBalanceInr: number;
  accessStatus: 'active' | 'blocked' | 'suspended';
  restrictionReason: string;
  lastDeviceName: string;
  memberSince: string;
}

export interface OrderRecord {
  id: number;
  tenantId: number;
  branchId: number;
  orderNumber: string;
  orderType: 'dine_in' | 'qr_table' | 'takeaway' | 'delivery' | 'waiter' | 'online';
  tableId: number | null;
  tableNumber: string | null;
  tableZone: string | null;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  status: 'new' | 'accepted' | 'preparing' | 'ready' | 'served' | 'out_for_delivery' | 'completed' | 'cancelled' | 'held';
  priority: 'normal' | 'high' | 'vip';
  subtotalInr: number;
  discountInr: number;
  couponCode: string;
  loyaltyPointsUsed: number;
  taxInr: number;
  serviceChargeInr: number;
  deliveryChargeInr: number;
  totalInr: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid' | 'refunded';
  paidInr: number;
  balanceDueInr: number;
  notes: string;
  inventoryDeducted: boolean;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payments: OrderPayment[];
  statusHistory: Array<{
    id: number;
    fromStatus: string;
    toStatus: string;
    changedByName: string;
    note: string;
    createdAt: string;
  }>;
  riskAssessment?: OrderRiskAssessment | null;
  customerProfile?: OrderCustomerProfile | null;
}

export interface ReservationRecord {
  id: number;
  branchId: number;
  tableId: number | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  guestCount: number;
  reservationDate: string;
  startTime: string;
  durationMins: number;
  status: 'confirmed' | 'seated' | 'waitlist' | 'completed' | 'cancelled' | 'no_show';
  specialRequests: string;
  estimatedWaitMins: number;
  createdAt: string;
}

export interface InventoryItem {
  id: number;
  branchId: number;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minThreshold: number;
  unitCostInr: number;
  supplierId: number | null;
  batchNumber: string;
  expiryDate: string;
  updatedAt: string;
}

export interface StaffMember {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  branchId: number | null;
  role: string;
  jobTitle: string;
  responsibilitiesJson: string[];
  status: string;
  shiftSchedule: string;
  joiningDate: string;
}

export interface TeamMember {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  avatarUrl: string;
  branchId: number | null;
  role: 'owner' | 'manager' | 'cashier' | 'chef' | 'waiter' | 'staff' | string;
  jobTitle: string;
  permissionsJson?: string[];
  effectivePermissions?: string[];
  status: 'active' | 'inactive' | 'on_leave' | string;
  joiningDate: string;
  createdAt: string;
}

export interface TeamInvitation {
  id: number;
  token: string;
  email: string;
  phone: string;
  role: 'manager' | 'cashier' | 'chef' | 'waiter' | 'staff' | string;
  permissionsJson?: string[];
  effectivePermissions?: string[];
  status: 'pending' | 'accepted' | 'revoked' | string;
  expiresAt: string;
  createdAt: string;
}

export interface StaffTask {
  id: number;
  branchId: number;
  title: string;
  category: string;
  tableId: number | null;
  assignedToUserId: number | null;
  assignedToName: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'verified';
  checklistJson: Array<{ label: string; done: boolean }>;
  dueAt: string | null;
  verifiedByName: string;
  completedAt: string | null;
  createdAt: string;
}

export interface CustomerRecord {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  isGoogleVerified?: boolean;
  walletBalanceInr?: number;
  loyaltyPoints: number;
  membershipTier: string;
  totalSpentInr: number;
  orderCount: number;
  preferences: string;
  marketingConsent: boolean;
  birthday: string;
  createdAt?: string;
  complaintsCount?: number;
  walletTxCount?: number;
  feedbackCount?: number;
  lastOrderAt?: string | null;
  orderDates?: string[];
  accessStatus?: 'active' | 'blocked' | 'suspended';
  blockScope?: '' | 'account' | 'device' | 'both';
  suspendedUntil?: string | null;
  restrictionReason?: string;
  lastDeviceId?: string;
  lastDeviceName?: string;
  restrictedAt?: string | null;
  restrictedByName?: string;
}

export interface CouponRecord {
  id: number;
  branchId: number | null;
  code: string;
  title: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderInr: number;
  maxOrderInr?: number | null;
  maxDiscountInr: number;
  usageLimit: number;
  usageCount: number;
  perUserLimit?: number;
  rewardMode?: 'direct_discount' | 'wallet_cashback';
  isActive: boolean;
  expiresAt: string;
}

export interface AppNotification {
  id: number;
  targetRole: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface ExpenseRecord {
  id: number;
  tenantId: number;
  branchId: number;
  category: string;
  title: string;
  amountInr: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'cheque' | string;
  vendorName: string;
  expenseDate: string;
  notes: string;
  recordedByName: string;
  createdAt: string;
}
