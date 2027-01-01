import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  X,
  Plus,
  Minus,
  Trash2,
  UtensilsCrossed,
  ShoppingBag,
  Check,
  CheckCircle2,
  Printer,
  ChevronDown,
  ChevronUp,
  Grid2x2,
  User,
  Users,
  Banknote,
  Smartphone,
  CreditCard,
  Clock,
  Tag,
  MessageSquare,
  ArrowRight,
  Store,
  ChefHat,
  SlidersHorizontal,
  QrCode,
  ShieldCheck,
  Loader2,
  Lock,
  Phone,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  calculateOrderTotals,
  formatInr,
  formatTableDisplayName,
  groupTablesByZones,
  roundInr,
} from '../lib/restaurant-engine';
import {
  formatAddonPriceLabel,
  resolveDishCardPricing,
  resolveVariantSellingPricing,
} from '../lib/menu-variants';
import {
  buildUpiPaymentUri,
  buildUpiQrSvgData,
  isValidUpiId,
  normalizeUpiId,
} from '../lib/upi-qr';
import { userHasPermission } from '../lib/team-roles';
import { OrderPrintReceipt } from '../components/orders/OrderPrintReceipt';
import { EmptyState, ModalDialog } from '../components/ui/Primitives';
import type {
  Branch,
  CouponRecord,
  DiningTable,
  DiningZone,
  MenuCategory,
  MenuItem,
  OrderRecord,
  Tenant,
} from '../types/restaurant';

interface NewOrderViewProps {
  tenant?: Tenant;
  branches: Branch[];
  userRole: string;
  userPermissions?: string[] | null;
}

type OrderTypeChoice = 'dine_in' | 'takeaway';
type PaymentChoice = 'pay_later' | 'cash' | 'upi' | 'card';
type DietaryFilter = 'all' | 'veg' | 'non_veg';

function normalizeDietaryType(type?: MenuItem['dietaryType'] | string): 'veg' | 'non_veg' {
  return type === 'non_veg' || type === 'egg' ? 'non_veg' : 'veg';
}

function getDietaryLabel(type: MenuItem['dietaryType']): string {
  return normalizeDietaryType(type) === 'non_veg' ? 'Non-Veg' : 'Veg';
}

interface CartLine {
  key: string;
  menuItemId: number;
  itemName: string;
  dietaryType: MenuItem['dietaryType'];
  variantName: string;
  addons: Array<{ name: string; price: number }>;
  unitBasePriceInr: number;
  addonsTotalInr: number;
  unitPriceInr: number;
  quantity: number;
  specialInstructions: string;
}

function DietaryMark({ type }: { type: MenuItem['dietaryType'] }) {
  const isNonVeg = normalizeDietaryType(type) === 'non_veg';
  const borderClass = isNonVeg ? 'border-red-600' : 'border-emerald-600';
  const fillClass = isNonVeg ? 'bg-red-600' : 'bg-emerald-600';

  return (
    <span
      title={isNonVeg ? 'Non-Veg' : 'Veg'}
      className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-[3px] border ${borderClass} shrink-0`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${fillClass}`} />
    </span>
  );
}

function DishThumbnail({
  item,
  className = '',
  unavailable = false,
}: {
  item: MenuItem;
  className?: string;
  unavailable?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (!item.imageUrl || failed) {
    return (
      <div
        className={`bg-stone-100 dark:bg-stone-800/70 flex flex-col items-center justify-center text-stone-400 dark:text-stone-500 ${
          unavailable ? 'opacity-70 grayscale-[0.5]' : ''
        } ${className}`}
      >
        <UtensilsCrossed className="w-5 h-5 opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={item.imageUrl}
      alt={item.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-stone-100 dark:bg-stone-800 ${
        unavailable ? 'grayscale-[0.65] opacity-75' : ''
      } ${className}`}
    />
  );
}

function resolveCompactDishPrice(
  item: MenuItem,
  branchId: number
): {
  priceLabel: string;
  originalLabel: string | null;
  hasMultiplePrices: boolean;
} {
  const basePrice = getEffectiveItemBasePrice(item, branchId);
  if (!Array.isArray(item.variantsJson) || item.variantsJson.length === 0) {
    const pricing = resolveDishCardPricing(basePrice, [], item.offerPriceInr);
    return {
      priceLabel: pricing.sellingDisplay,
      originalLabel: pricing.originalDisplay,
      hasMultiplePrices: false,
    };
  }
  const pairs = item.variantsJson.map((v) => resolveVariantSellingPricing(basePrice, v));
  const minPair = pairs.reduce((best, cur) =>
    cur.sellingPriceInr < best.sellingPriceInr ? cur : best
  );
  const distinctPrices = new Set(pairs.map((p) => p.sellingPriceInr)).size;
  return {
    priceLabel: formatInr(minPair.sellingPriceInr),
    originalLabel: minPair.hasOffer ? formatInr(minPair.originalPriceInr) : null,
    hasMultiplePrices: distinctPrices > 1,
  };
}

function buildCartKey(
  menuItemId: number,
  variantName: string,
  addonNames: string[],
  specialInstructions: string
): string {
  const sortedAddons = [...addonNames].sort().join(',');
  return `${menuItemId}__${variantName}__${sortedAddons}__${specialInstructions.trim()}`;
}

function getEffectiveItemBasePrice(item: MenuItem, branchId: number): number {
  const override = item.branchPricesJson?.[String(branchId)];
  return typeof override === 'number' && Number.isFinite(override) && override > 0
    ? override
    : item.priceInr;
}

function hasCustomOptions(item: MenuItem): boolean {
  return (
    (Array.isArray(item.variantsJson) && item.variantsJson.length > 0) ||
    (Array.isArray(item.addonsJson) && item.addonsJson.length > 0)
  );
}

function getTableStatusText(status: DiningTable['status']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'available':
      return {
        label: 'Available',
        className: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'occupied':
      return {
        label: 'Occupied',
        className: 'text-amber-700 dark:text-amber-400',
      };
    case 'reserved':
      return {
        label: 'Reserved',
        className: 'text-sky-700 dark:text-sky-400',
      };
    case 'cleaning_required':
    default:
      return {
        label: 'Cleaning',
        className: 'text-stone-500 dark:text-stone-400',
      };
  }
}

export function NewOrderView({
  tenant,
  branches,
  userRole,
  userPermissions,
}: NewOrderViewProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();

  const effectiveBranchId = useMemo(() => {
    if (activeBranchId && branches.some((b) => b.id === activeBranchId)) {
      return activeBranchId;
    }
    return branches[0]?.id || 0;
  }, [activeBranchId, branches]);

  const branchId = effectiveBranchId;

  const canAcceptOrders = userHasPermission(userRole, userPermissions, 'orders:accept');

  // Order header & metadata state
  const [searchParams] = useSearchParams();
  const appliedUrlTableRef = useRef<number | null>(null);
  const [orderType, setOrderType] = useState<OrderTypeChoice>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [matchedCustomer, setMatchedCustomer] = useState<{
    id: number;
    fullName: string;
    phone: string;
    email: string;
    walletBalanceInr: number;
    loyaltyPoints?: number;
    totalSpentInr?: number;
    orderCount: number;
    membershipTier: string;
    preferences?: string;
    birthday?: string;
    accessStatus?: string;
    lastOrderAt?: string | null;
    lastOrderTotalInr?: number | null;
  } | null>(null);
  const [customerLookupStatus, setCustomerLookupStatus] = useState<
    'idle' | 'loading' | 'found' | 'not_found'
  >('idle');
  const [manualNameOnly, setManualNameOnly] = useState(false);
  const [priority, setPriority] = useState<'normal' | 'high' | 'vip'>('normal');
  const [orderNotes, setOrderNotes] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [couponCashbackInr, setCouponCashbackInr] = useState(0);
  const [couponError, setCouponError] = useState('');
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('pay_later');
  const [collectAmountInput, setCollectAmountInput] = useState('');
  const [shortfallMode, setShortfallMode] = useState<'waive' | 'due'>('waive');
  const [upiQrModalOpen, setUpiQrModalOpen] = useState(false);
  const [upiPaymentConfirmed, setUpiPaymentConfirmed] = useState(false);
  const [upiUndoConfirmOpen, setUpiUndoConfirmOpen] = useState(false);
  const [upiTempIdInput, setUpiTempIdInput] = useState('');

  // Menu browsing state
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');
  const [dietFilter, setDietFilter] = useState<DietaryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Cart & UI drawer/modal state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [expandedNoteKey, setExpandedNoteKey] = useState<string | null>(null);
  const [showGuestSection, setShowGuestSection] = useState(false);
  const [showDiscountSection, setShowDiscountSection] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [draftTableId, setDraftTableId] = useState<number | null>(null);
  const [pendingPlaceAfterTableModal, setPendingPlaceAfterTableModal] = useState(false);
  const [tableZoneFilter, setTableZoneFilter] = useState<string>('all');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [validationError, setValidationError] = useState('');

  // Dish customization modal state
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [customVariantName, setCustomVariantName] = useState('');
  const [customAddonNames, setCustomAddonNames] = useState<string[]>([]);
  const [customQty, setCustomQty] = useState(1);
  const [customNote, setCustomNote] = useState('');
  const [customHeroFailed, setCustomHeroFailed] = useState(false);

  useEffect(() => {
    if (!customizingItem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCustomizingItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [customizingItem]);

  // Post-order confirmation & printing
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);
  const [printingOrder, setPrintingOrder] = useState<OrderRecord | null>(null);

  // Queries
  const { data: menuData, isLoading: menuLoading } = useQuery<{
    categories: MenuCategory[];
    items: MenuItem[];
  }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
  });

  const { data: tablesData, isLoading: tablesLoading } = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId, branchId],
    queryFn: () => apiFetch(`/api/tables${branchId ? `?branchId=${branchId}` : ''}`),
    enabled: Boolean(branchId),
  });

  const { data: zonesData } = useQuery<DiningZone[]>({
    queryKey: ['table-zones', activeTenantId, branchId],
    queryFn: () => apiFetch(`/api/table-zones${branchId ? `?branchId=${branchId}` : ''}`),
    enabled: Boolean(branchId),
  });

  const { data: posCouponsData } = useQuery<CouponRecord[]>({
    queryKey: ['pos-coupons', activeTenantId, branchId],
    queryFn: () => apiFetch(`/api/pos/coupons${branchId ? `?branchId=${branchId}` : ''}`),
    enabled: Boolean(activeTenantId),
  });

  const availableCoupons = useMemo(
    () => (Array.isArray(posCouponsData) ? posCouponsData : []),
    [posCouponsData]
  );

  const activeCategories = useMemo(
    () => (menuData?.categories || []).filter((c) => c.isActive !== false),
    [menuData?.categories]
  );

  const activeCategoryIds = useMemo(
    () => new Set(activeCategories.map((c) => c.id)),
    [activeCategories]
  );

  const catalogItems = useMemo(
    () =>
      (menuData?.items || []).filter(
        (item) =>
          item.availabilityStatus !== 'hidden' &&
          (activeCategoryIds.size === 0 || activeCategoryIds.has(item.categoryId))
      ),
    [menuData?.items, activeCategoryIds]
  );

  const categoryItemCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of catalogItems) {
      counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
    }
    return counts;
  }, [catalogItems]);

  const categoryNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of activeCategories) map.set(c.id, c.name);
    return map;
  }, [activeCategories]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (selectedCat !== 'all' && item.categoryId !== selectedCat) return false;
      if (dietFilter !== 'all' && normalizeDietaryType(item.dietaryType) !== dietFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.description || ''} ${item.ingredientsSummary || ''} ${
          categoryNameById.get(item.categoryId) || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogItems, selectedCat, dietFilter, searchQuery, categoryNameById]);

  const groupedVisibleItems = useMemo(() => {
    const groups: Array<{ id: number; name: string; items: MenuItem[] }> = [];
    const byCatId = new Map<number, MenuItem[]>();

    for (const item of visibleItems) {
      const list = byCatId.get(item.categoryId);
      if (list) {
        list.push(item);
      } else {
        byCatId.set(item.categoryId, [item]);
      }
    }

    for (const cat of activeCategories) {
      const items = byCatId.get(cat.id);
      if (items && items.length > 0) {
        groups.push({ id: cat.id, name: cat.name, items });
        byCatId.delete(cat.id);
      }
    }

    for (const [catId, items] of byCatId.entries()) {
      groups.push({
        id: catId,
        name: categoryNameById.get(catId) || 'Other Dishes',
        items,
      });
    }

    return groups;
  }, [visibleItems, activeCategories, categoryNameById]);

  const tables = useMemo(() => (Array.isArray(tablesData) ? tablesData : []), [tablesData]);
  const zones = useMemo(() => (Array.isArray(zonesData) ? zonesData : []), [zonesData]);

  const zoneGroups = useMemo(
    () => groupTablesByZones(zones, tables),
    [zones, tables]
  );

  const filteredZoneGroups = useMemo(() => {
    if (tableZoneFilter === 'all') return zoneGroups;
    return zoneGroups.filter((g) => g.name === tableZoneFilter);
  }, [zoneGroups, tableZoneFilter]);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) || null,
    [tables, selectedTableId]
  );

  // Auto-select table when navigated from Table Details modal (/new-order?tableId=...)
  useEffect(() => {
    const rawTableId = searchParams.get('tableId');
    if (!rawTableId) return;
    const parsedId = Number(rawTableId);
    if (!Number.isInteger(parsedId) || parsedId <= 0) return;
    if (appliedUrlTableRef.current === parsedId) return;
    if (tables.length === 0) return;
    const exists = tables.some((t) => t.id === parsedId);
    if (exists) {
      appliedUrlTableRef.current = parsedId;
      setOrderType('dine_in');
      setSelectedTableId(parsedId);
    }
  }, [searchParams, tables]);

  const simpleItemQtyMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.menuItemId, (map.get(line.menuItemId) || 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const rawSubtotalInr = useMemo(
    () => roundInr(cart.reduce((sum, line) => sum + line.unitPriceInr * line.quantity, 0)),
    [cart]
  );

  const totals = useMemo(
    () =>
      calculateOrderTotals({
        items: cart.map((line) => ({
          unitPriceInr: line.unitBasePriceInr,
          addonsTotalInr: line.addonsTotalInr,
          quantity: line.quantity,
        })),
        orderType,
        taxRatePercent: tenant?.taxRatePercent || 0,
        taxInclusive: Boolean(tenant?.socialLinksJson?.taxInclusive),
        serviceChargePercent: tenant?.serviceChargePercent || 0,
        deliveryChargeInr: tenant?.deliveryChargeInr || 0,
        loyaltyPointsToRedeem: 0,
        coupon: appliedCoupon
          ? {
              discountType: appliedCoupon.discountType,
              discountValue: appliedCoupon.discountValue,
              minOrderInr: appliedCoupon.minOrderInr,
              maxOrderInr: appliedCoupon.maxOrderInr ?? null,
              maxDiscountInr: appliedCoupon.maxDiscountInr,
              isActive: appliedCoupon.isActive,
              usageLimit: appliedCoupon.usageLimit,
              usageCount: appliedCoupon.usageCount,
              perUserLimit: appliedCoupon.perUserLimit ?? 0,
              rewardMode:
                appliedCoupon.rewardMode === 'wallet_cashback'
                  ? 'wallet_cashback'
                  : 'direct_discount',
              expiresAt: appliedCoupon.expiresAt,
            }
          : null,
        manualDiscountInr: 0,
      }),
    [cart, orderType, tenant, appliedCoupon]
  );

  const totalItemsCount = useMemo(
    () => cart.reduce((sum, line) => sum + line.quantity, 0),
    [cart]
  );

  // Editable collection amount (e.g. bill ₹960, collect ₹950)
  const parsedCollectAmount = useMemo(() => {
    const cleaned = collectAmountInput.trim();
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? roundInr(n) : null;
  }, [collectAmountInput]);

  const effectiveCollectAmount = useMemo(() => {
    if (totals.totalInr <= 0) return 0;
    if (parsedCollectAmount === null) return roundInr(totals.totalInr);
    return roundInr(Math.min(totals.totalInr, Math.max(0, parsedCollectAmount)));
  }, [parsedCollectAmount, totals.totalInr]);

  const collectDiffInr = useMemo(
    () => roundInr(Math.max(0, totals.totalInr - effectiveCollectAmount)),
    [totals.totalInr, effectiveCollectAmount]
  );

  const extraWaiveDiscountInr = useMemo(() => {
    if (paymentChoice === 'pay_later' || collectDiffInr <= 0.01 || shortfallMode !== 'waive') {
      return 0;
    }
    const servicePct = orderType === 'dine_in' ? Math.max(0, tenant?.serviceChargePercent || 0) : 0;
    const taxPct = totals.taxInclusive ? 0 : Math.max(0, tenant?.taxRatePercent || 0);
    const factor = 1 + servicePct / 100 + taxPct / 100;
    return roundInr(collectDiffInr / (factor > 0 ? factor : 1));
  }, [paymentChoice, collectDiffInr, shortfallMode, orderType, tenant, totals.taxInclusive]);

  const roundedDownTarget = useMemo(() => {
    if (totals.totalInr < 11) return null;
    const floor10 = Math.floor(totals.totalInr / 10) * 10;
    if (floor10 > 0 && floor10 < totals.totalInr - 0.01) return floor10;
    const minus10 = Math.floor(totals.totalInr) - 10;
    return minus10 > 0 ? minus10 : null;
  }, [totals.totalInr]);

  // Customer phone lookup helper (auto-runs once 10 digits typed, or on button tap)
  async function lookupCustomerByPhone(phoneToCheck: string) {
    const cleaned = phoneToCheck.trim();
    const digits = cleaned.replace(/\D/g, '');
    if (digits.length < 6) {
      setMatchedCustomer(null);
      setCustomerLookupStatus('idle');
      return;
    }
    setCustomerLookupStatus('loading');
    try {
      const res = await apiFetch<{
        found: boolean;
        customer: {
          id: number;
          fullName: string;
          phone: string;
          email: string;
          walletBalanceInr: number;
          loyaltyPoints?: number;
          totalSpentInr?: number;
          orderCount: number;
          membershipTier: string;
          preferences?: string;
          birthday?: string;
          accessStatus?: string;
          lastOrderAt?: string | null;
          lastOrderTotalInr?: number | null;
        } | null;
      }>(`/api/pos/customers/lookup?phone=${encodeURIComponent(cleaned)}`);
      if (res.found && res.customer) {
        setMatchedCustomer(res.customer);
        setCustomerName(res.customer.fullName);
        setCustomerLookupStatus('found');
      } else {
        setMatchedCustomer(null);
        setCustomerLookupStatus('not_found');
      }
    } catch {
      setMatchedCustomer(null);
      setCustomerLookupStatus('not_found');
    }
  }

  useEffect(() => {
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      if (matchedCustomer && customerPhone.replace(/\D/g, '') !== matchedCustomer.phone.replace(/\D/g, '')) {
        setMatchedCustomer(null);
      }
      if (customerLookupStatus !== 'idle' && digits.length < 6) {
        setCustomerLookupStatus('idle');
      }
      return;
    }
    if (
      matchedCustomer &&
      matchedCustomer.phone.replace(/\D/g, '').slice(-10) === digits.slice(-10)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void lookupCustomerByPhone(customerPhone);
    }, 80);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerPhone]);

  async function applyCoupon(overrideCode?: string) {
    if (upiPaymentConfirmed) return;
    const codeToCheck = (overrideCode ?? couponCode).trim().toUpperCase();
    if (!codeToCheck) {
      setCouponError('Enter a coupon code first.');
      return;
    }
    if (rawSubtotalInr <= 0) {
      setCouponError('Add items to the order before applying a coupon.');
      return;
    }
    setCouponError('');
    setValidatingCoupon(true);
    try {
      const res = await apiFetch<{
        valid: boolean;
        reason?: string;
        discountInr?: number;
        cashbackInr?: number;
        rewardMode?: 'direct_discount' | 'wallet_cashback';
        coupon?: CouponRecord;
      }>('/api/pos/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({
          code: codeToCheck,
          subtotalInr: rawSubtotalInr,
          branchId: branchId || null,
          customerId: matchedCustomer?.id || null,
          customerPhone: customerPhone.trim() || undefined,
        }),
      });
      if (res.valid && res.coupon) {
        setAppliedCoupon(res.coupon);
        setCouponCode(res.coupon.code);
        setCouponCashbackInr(Number(res.cashbackInr || 0));
        setCouponError('');
        addToast({
          type: 'success',
          title: `Coupon ${res.coupon.code} applied`,
          description:
            res.rewardMode === 'wallet_cashback'
              ? `${formatInr(res.cashbackInr || 0)} wallet cashback on order completion.`
              : `You saved ${formatInr(res.discountInr || 0)} on this bill.`,
        });
      } else {
        setAppliedCoupon(null);
        setCouponCashbackInr(0);
        setCouponError(res.reason || 'Coupon is not valid for this order.');
      }
    } catch (err) {
      setAppliedCoupon(null);
      setCouponCashbackInr(0);
      setCouponError(err instanceof Error ? err.message : 'Could not validate coupon.');
    } finally {
      setValidatingCoupon(false);
    }
  }

  // Clear applied coupon if cart subtotal drops below minimum order (only when payment is not locked)
  useEffect(() => {
    if (!appliedCoupon || upiPaymentConfirmed) return;
    if (cart.length === 0 || (appliedCoupon.minOrderInr > 0 && rawSubtotalInr < appliedCoupon.minOrderInr)) {
      setCouponError(
        cart.length > 0
          ? `Coupon ${appliedCoupon.code} requires a minimum order of ${formatInr(appliedCoupon.minOrderInr)}.`
          : ''
      );
      setAppliedCoupon(null);
      setCouponCashbackInr(0);
    }
  }, [rawSubtotalInr, cart.length, appliedCoupon, upiPaymentConfirmed]);

  // Note: UPI QR modal intentionally ignores backdrop clicks and Escape key so staff MUST choose "Not Paid" or "Payment Received".
  // Once "Payment Received" is confirmed, payment state stays locked until order placement or full cart clear.

  // UPI QR data locked to exact collect amount (only when enabled in Settings → Billing & ordering)
  const manualBillingUseUpiQr = tenant?.socialLinksJson?.manualBillingUseUpiQr !== false;
  const savedUpiId = normalizeUpiId(tenant?.socialLinksJson?.upiId);
  const activeUpiId = !manualBillingUseUpiQr
    ? ''
    : isValidUpiId(savedUpiId)
    ? savedUpiId
    : isValidUpiId(upiTempIdInput)
    ? normalizeUpiId(upiTempIdInput)
    : '';

  const upiUri = useMemo(() => {
    if (!manualBillingUseUpiQr || !activeUpiId || effectiveCollectAmount <= 0) return null;
    return buildUpiPaymentUri({
      upiId: activeUpiId,
      merchantName: tenant?.name || 'Restaurant',
      amountInr: effectiveCollectAmount,
      orderNumber: selectedTable
        ? formatTableDisplayName(selectedTable.tableNumber)
        : 'NEW ORDER',
    });
  }, [manualBillingUseUpiQr, activeUpiId, effectiveCollectAmount, tenant?.name, selectedTable]);

  const upiQrSvg = useMemo(() => buildUpiQrSvgData(upiUri, 1), [upiUri]);

  function addSimpleItem(item: MenuItem) {
    if (upiPaymentConfirmed) {
      addToast({
        type: 'info',
        title: 'Payment already confirmed',
        description: 'Place the current order first before adding new items.',
      });
      return;
    }
    if (item.availabilityStatus !== 'available') return;
    if (hasCustomOptions(item)) {
      openCustomizeModal(item);
      return;
    }

    const basePrice = getEffectiveItemBasePrice(item, branchId);
    const pricing = resolveVariantSellingPricing(basePrice, null, item.offerPriceInr);
    const key = buildCartKey(item.id, '', [], '');

    setCart((prev) => {
      const idx = prev.findIndex((l) => l.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: Math.min(99, next[idx].quantity + 1) };
        return next;
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item.id,
          itemName: item.name,
          dietaryType: item.dietaryType,
          variantName: '',
          addons: [],
          unitBasePriceInr: pricing.sellingPriceInr,
          addonsTotalInr: 0,
          unitPriceInr: pricing.sellingPriceInr,
          quantity: 1,
          specialInstructions: '',
        },
      ];
    });
    setValidationError('');
  }

  function decrementSimpleItem(item: MenuItem) {
    setCart((prev) => {
      // Decrement the last matching line for this dish
      let idx = -1;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        if (prev[i].menuItemId === item.id) {
          idx = i;
          break;
        }
      }
      if (idx < 0) return prev;
      if (prev[idx].quantity <= 1) {
        return prev.filter((_, i) => i !== idx);
      }
      const next = [...prev];
      next[idx] = { ...next[idx], quantity: next[idx].quantity - 1 };
      return next;
    });
  }

  function openCustomizeModal(item: MenuItem) {
    const defaultVariant =
      Array.isArray(item.variantsJson) && item.variantsJson.length > 0
        ? item.variantsJson[0].name
        : '';
    setCustomizingItem(item);
    setCustomVariantName(defaultVariant);
    setCustomAddonNames([]);
    setCustomQty(1);
    setCustomNote('');
    setCustomHeroFailed(false);
  }

  function toggleCustomAddon(addonName: string) {
    setCustomAddonNames((prev) =>
      prev.includes(addonName) ? prev.filter((n) => n !== addonName) : [...prev, addonName]
    );
  }

  const customizingPriceInfo = useMemo(() => {
    if (!customizingItem) return null;
    const basePrice = getEffectiveItemBasePrice(customizingItem, branchId);
    const matchedVariant = (customizingItem.variantsJson || []).find(
      (v) => v.name === customVariantName
    );
    const pair = resolveVariantSellingPricing(
      basePrice,
      matchedVariant || null,
      customizingItem.offerPriceInr
    );
    const addonsTotal = roundInr(
      (customizingItem.addonsJson || [])
        .filter((a) => customAddonNames.includes(a.name))
        .reduce((sum, a) => sum + Math.max(0, Number(a.price) || 0), 0)
    );
    return {
      variantSellingPrice: pair.sellingPriceInr,
      variantOriginalPrice: pair.originalPriceInr,
      hasOffer: pair.hasOffer,
      addonsTotal,
      unitTotal: roundInr(pair.sellingPriceInr + addonsTotal),
      lineTotal: roundInr((pair.sellingPriceInr + addonsTotal) * customQty),
    };
  }, [customizingItem, branchId, customVariantName, customAddonNames, customQty]);

  function confirmCustomizedItem() {
    if (!customizingItem || !customizingPriceInfo) return;
    const selectedAddons = (customizingItem.addonsJson || [])
      .filter((a) => customAddonNames.includes(a.name))
      .map((a) => ({
        name: a.name,
        price: Number.isFinite(a.price) && a.price > 0 ? roundInr(a.price) : 0,
      }));
    const noteClean = customNote.trim();
    const key = buildCartKey(
      customizingItem.id,
      customVariantName,
      selectedAddons.map((a) => a.name),
      noteClean
    );

    setCart((prev) => {
      const idx = prev.findIndex((l) => l.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(99, next[idx].quantity + customQty),
        };
        return next;
      }
      return [
        ...prev,
        {
          key,
          menuItemId: customizingItem.id,
          itemName: customizingItem.name,
          dietaryType: customizingItem.dietaryType,
          variantName: customVariantName,
          addons: selectedAddons,
          unitBasePriceInr: customizingPriceInfo.variantSellingPrice,
          addonsTotalInr: customizingPriceInfo.addonsTotal,
          unitPriceInr: customizingPriceInfo.unitTotal,
          quantity: customQty,
          specialInstructions: noteClean,
        },
      ];
    });
    setCustomizingItem(null);
    setValidationError('');
  }

  function updateLineQty(key: string, delta: number) {
    if (upiPaymentConfirmed) return;
    setCart((prev) =>
      prev
        .map((line) =>
          line.key === key
            ? { ...line, quantity: Math.min(99, line.quantity + delta) }
            : line
        )
        .filter((line) => line.quantity > 0)
    );
  }

  function updateLineNote(key: string, note: string) {
    setCart((prev) =>
      prev.map((line) => (line.key === key ? { ...line, specialInstructions: note } : line))
    );
  }

  function removeLine(key: string) {
    if (upiPaymentConfirmed) return;
    setCart((prev) => prev.filter((line) => line.key !== key));
  }

  function resetDraft() {
    setCart([]);
    setSelectedTableId(null);
    setCustomerName('');
    setCustomerPhone('');
    setMatchedCustomer(null);
    setCustomerLookupStatus('idle');
    setManualNameOnly(false);
    setPriority('normal');
    setOrderNotes('');
    setCouponCode('');
    setAppliedCoupon(null);
    setCouponCashbackInr(0);
    setCouponError('');
    setPaymentChoice('pay_later');
    setCollectAmountInput('');
    setShortfallMode('waive');
    setUpiPaymentConfirmed(false);
    setUpiUndoConfirmOpen(false);
    setUpiQrModalOpen(false);
    setExpandedNoteKey(null);
    setValidationError('');
    setMobileCartOpen(false);
  }

  const placeOrderMutation = useMutation({
    mutationFn: async (tableIdOverride?: number | null) => {
      const resolvedTableId =
        tableIdOverride !== undefined ? tableIdOverride : selectedTableId;
      const payload: Record<string, unknown> = {
        branchId,
        orderType,
        priority,
        items: cart.map((line) => ({
          menuItemId: line.menuItemId,
          variantName: line.variantName || undefined,
          addonNames: line.addons.map((a) => a.name),
          quantity: line.quantity,
          specialInstructions: line.specialInstructions.trim() || undefined,
        })),
      };

      if (orderType === 'dine_in' && resolvedTableId) {
        payload.tableId = resolvedTableId;
      }
      if (matchedCustomer?.id) {
        payload.customerId = matchedCustomer.id;
      }
      if (customerName.trim()) {
        payload.customerName = customerName.trim();
      }
      if (customerPhone.trim()) {
        payload.customerPhone = customerPhone.trim();
      }
      if (orderNotes.trim()) {
        payload.notes = orderNotes.trim();
      }
      if (appliedCoupon?.code) {
        payload.couponCode = appliedCoupon.code;
      }
      if (extraWaiveDiscountInr > 0) {
        payload.manualDiscountInr = extraWaiveDiscountInr;
      }
      if (
        paymentChoice !== 'pay_later' &&
        effectiveCollectAmount > 0 &&
        (paymentChoice !== 'upi' || upiPaymentConfirmed || !manualBillingUseUpiQr)
      ) {
        payload.payment = {
          method: paymentChoice,
          amountInr: roundInr(effectiveCollectAmount),
        };
      }

      let created = await apiFetch<OrderRecord>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      // Immediately accept & push to Kitchen Display if staff chose to dispatch now
      if (canAcceptOrders && created.status === 'new') {
        try {
          created = await apiFetch<OrderRecord>(`/api/orders/${created.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({
              status: 'accepted',
              note: 'Sent straight to Kitchen from New Order POS',
            }),
          });
        } catch {
          // Order itself is created; keep it as 'new' if auto-accept step failed
        }
      }

      return created;
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['kds-orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['staff-workspace'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['bootstrap'] });

      setPlacedOrder(created);
      setMobileCartOpen(false);
      resetDraft();

      const tableInfo = created.tableNumber
        ? ` · ${formatTableDisplayName(created.tableNumber)}`
        : ` · ${created.orderType.replace(/_/g, ' ')}`;
      addToast({
        type: 'success',
        title: `Order #${created.orderNumber} placed`,
        description: `${formatInr(created.totalInr)}${tableInfo}${
          created.status === 'accepted' ? ' · Sent to Kitchen' : ''
        }`,
      });
    },
    onError: (err: Error) => {
      setValidationError(err.message);
      addToast({
        type: 'error',
        title: 'Could not place order',
        description: err.message,
      });
    },
  });

  function proceedPlaceOrder(tableIdOverride?: number | null) {
    if (
      manualBillingUseUpiQr &&
      paymentChoice === 'upi' &&
      effectiveCollectAmount > 0 &&
      !upiPaymentConfirmed
    ) {
      setUpiQrModalOpen(true);
      return;
    }
    placeOrderMutation.mutate(tableIdOverride);
  }

  function handlePlaceOrder() {
    setValidationError('');
    if (!branchId) {
      setValidationError('No active branch found for this restaurant.');
      return;
    }
    if (cart.length === 0) {
      setValidationError('Add at least one menu item to place an order.');
      return;
    }
    const phoneDigits = customerPhone.replace(/\D/g, '');
    const trimmedName = (matchedCustomer?.fullName || customerName).trim();
    if (manualNameOnly) {
      if (!trimmedName) {
        setShowGuestSection(true);
        setValidationError('Please enter the customer name to place this order.');
        return;
      }
    } else if (phoneDigits.length < 10 || !trimmedName) {
      setShowGuestSection(true);
      if (phoneDigits.length < 10) {
        setValidationError(
          'Enter a 10-digit mobile number and customer name, or choose "Continue with name".'
        );
      } else {
        setValidationError('Please enter the customer name for this mobile number.');
      }
      return;
    }
    if (orderType === 'dine_in' && !selectedTableId) {
      setDraftTableId(null);
      setPendingPlaceAfterTableModal(true);
      setTableModalOpen(true);
      return;
    }
    proceedPlaceOrder();
  }

  function handlePrintOrder(ord: OrderRecord) {
    setPrintingOrder(ord);
    setTimeout(() => {
      window.print();
    }, 80);
  }

  const renderOrderSummaryPanel = (showCloseButton: boolean) => (
    <div className="flex flex-col flex-1 min-h-0 h-full overflow-hidden">
      {/* Slim Sticky Header */}
      <div className="px-4 sm:px-5 pt-2.5 pb-3 border-b border-stone-100 dark:border-stone-800/90 shrink-0 bg-white dark:bg-[#181F26]">
        {showCloseButton && (
          <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700 mx-auto mb-2.5" />
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-tight text-stone-900 dark:text-stone-100 leading-tight">
              Current Order
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
              {orderType === 'dine_in'
                ? selectedTable
                  ? `${formatTableDisplayName(selectedTable.tableNumber)} · ${selectedTable.zone}`
                  : 'Dine-In'
                : 'Takeaway pickup'}
              {totalItemsCount > 0 ? ` · ${totalItemsCount} item${totalItemsCount === 1 ? '' : 's'}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={resetDraft}
                className="h-8 px-2.5 rounded-lg text-xs font-medium text-stone-500 hover:text-red-600 hover:bg-red-50/80 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap"
              >
                Clear
              </button>
            )}
            {showCloseButton && (
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close order drawer"
                className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 inline-flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Spacious Scrollable Body: Order Type + Table + Dishes + Customer + Coupon + Bill + Payment */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-4">
        {/* Order Type Segmented Control */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/60 w-full">
          {(
            [
              { value: 'dine_in', label: 'Dine-In', icon: UtensilsCrossed },
              { value: 'takeaway', label: 'Takeaway', icon: ShoppingBag },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = orderType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOrderType(opt.value);
                  setValidationError('');
                }}
                data-testid={`order-type-${opt.value}`}
                className={`h-9 inline-flex items-center justify-center gap-2 px-3 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-amber-700 text-white shadow-[0_1px_2px_rgba(120,53,15,0.28)]'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-stone-700/50 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {orderType === 'dine_in' && (
          <button
            type="button"
            onClick={() => {
              setDraftTableId(selectedTableId);
              setPendingPlaceAfterTableModal(false);
              setTableModalOpen(true);
            }}
            data-testid="new-order-select-table-btn"
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all ${
              selectedTable
                ? 'border-amber-600/45 dark:border-amber-500/45 bg-amber-50/70 dark:bg-amber-950/30'
                : 'border-dashed border-stone-300 dark:border-stone-700 bg-stone-50/80 dark:bg-stone-900/50 hover:border-amber-600/60'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-white dark:bg-stone-900 border border-amber-200/80 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                <Grid2x2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {selectedTable
                    ? formatTableDisplayName(selectedTable.tableNumber)
                    : 'Choose dining table'}
                </span>
                <span className="block text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {selectedTable
                    ? `${selectedTable.zone} · ${selectedTable.capacity} seats`
                    : 'Optional · tap to assign a table'}
                </span>
              </span>
            </span>
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
              {selectedTable ? 'Change' : 'Select'}
            </span>
          </button>
        )}

        {cart.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <UtensilsCrossed className="w-6 h-6 mx-auto text-stone-300 dark:text-stone-600" />
            <div className="text-sm font-medium text-stone-700 dark:text-stone-300">
              Order is empty
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-[240px] mx-auto">
              Select dishes from the category menu to start building this order.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100 dark:divide-stone-800/80">
            {cart.map((line) => {
              const lineTotal = roundInr(line.unitPriceInr * line.quantity);
              const noteOpen = expandedNoteKey === line.key;
              return (
                <li key={line.key} className="py-3 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start gap-2">
                        <span className="mt-1 shrink-0">
                          <DietaryMark type={line.dietaryType} />
                        </span>
                        <span className="text-[13.5px] font-semibold leading-snug text-stone-900 dark:text-stone-100">
                          {line.itemName}
                        </span>
                      </div>
                      {(line.variantName || line.addons.length > 0) && (
                        <div className="pl-5 text-[11.5px] text-stone-500 dark:text-stone-400 leading-snug">
                          {[
                            line.variantName,
                            ...line.addons.map(
                              (a) => `${a.name}${a.price > 0 ? ` (+${formatInr(a.price)})` : ''}`
                            ),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {line.specialInstructions && !noteOpen && (
                        <div className="pl-5 text-[11.5px] font-medium text-amber-800 dark:text-amber-300">
                          Note: {line.specialInstructions}
                        </div>
                      )}
                    </div>
                    <div className="text-[13.5px] font-bold font-mono-num text-stone-900 dark:text-stone-100 shrink-0 pt-0.5">
                      {formatInr(lineTotal)}
                    </div>
                  </div>

                  <div className="pl-5 flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedNoteKey(noteOpen ? null : line.key)}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 transition-colors whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>{line.specialInstructions ? 'Edit note' : 'Add note'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={upiPaymentConfirmed}
                        onClick={() => removeLine(line.key)}
                        aria-label={`Delete ${line.itemName}`}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-red-200/80 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs font-medium text-red-600 dark:text-red-400 transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Delete</span>
                      </button>
                    </div>

                    <div
                      className={`inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900 p-0.5 ${
                        upiPaymentConfirmed ? 'opacity-60' : ''
                      }`}
                    >
                      <button
                        type="button"
                        disabled={upiPaymentConfirmed}
                        onClick={() => updateLineQty(line.key, -1)}
                        aria-label={`Decrease quantity of ${line.itemName}`}
                        className="w-7 h-7 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-800 rounded-lg transition-colors active:scale-95 disabled:pointer-events-none"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="min-w-[26px] text-center text-xs font-bold font-mono-num text-stone-900 dark:text-stone-100">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={upiPaymentConfirmed}
                        onClick={() => updateLineQty(line.key, 1)}
                        aria-label={`Increase quantity of ${line.itemName}`}
                        className="w-7 h-7 inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-800 rounded-lg transition-colors active:scale-95 disabled:pointer-events-none"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {noteOpen && (
                    <div className="pl-5">
                      <input
                        type="text"
                        value={line.specialInstructions}
                        onChange={(e) => updateLineNote(line.key, e.target.value)}
                        placeholder="Kitchen note (e.g. less spicy, no onion)"
                        maxLength={200}
                        className="w-full h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-stone-900 focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Customer Phone Lookup & Coupon Code */}
        <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 divide-y divide-stone-200/70 dark:divide-stone-800 overflow-hidden">
          <div>
            <div className="w-full min-h-[40px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-stone-800 dark:text-stone-200">
              <span className="inline-flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-stone-400 shrink-0" />
                <span className="truncate">
                  {matchedCustomer
                    ? `${matchedCustomer.fullName} · ${matchedCustomer.phone}`
                    : customerName.trim()
                    ? `${customerName.trim()}${customerPhone.trim() ? ` · ${customerPhone.trim()}` : ''}`
                    : customerPhone.trim()
                    ? `Mobile · ${customerPhone.trim()}`
                    : 'Customer details'}
                </span>
              </span>
            </div>

            {true && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5">
                {/* Mobile number first — hidden when continuing with customer name only */}
                {!manualNameOnly && (
                  <div className="relative">
                    <Phone className="pointer-events-none w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomerPhone(val);
                        if (matchedCustomer) {
                          setMatchedCustomer(null);
                          setCustomerName('');
                        }
                        if (customerLookupStatus !== 'idle') {
                          setCustomerLookupStatus('idle');
                        }
                      }}
                      placeholder="Enter 10-digit mobile number"
                      maxLength={20}
                      data-testid="new-order-customer-phone"
                      className="w-full h-10 pl-8 pr-14 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                    />
                    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[10.5px] font-mono-num">
                      {customerLookupStatus === 'loading' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700 dark:text-amber-400" />
                      ) : customerPhone.replace(/\D/g, '').length > 0 &&
                        customerPhone.replace(/\D/g, '').length < 10 ? (
                        <span className="text-stone-400 dark:text-stone-500">
                          {customerPhone.replace(/\D/g, '').length}/10
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}

                {/* Found Existing Account Card */}
                {matchedCustomer && customerLookupStatus === 'found' ? (
                  <div
                    data-testid="new-order-customer-found-card"
                    className="rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 flex-wrap">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{matchedCustomer.fullName}</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                            {matchedCustomer.membershipTier}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-600 dark:text-stone-400 font-mono-num flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                          <span className="whitespace-nowrap">{matchedCustomer.phone}</span>
                          {matchedCustomer.email && (
                            <>
                              <span className="text-stone-400">·</span>
                              <span className="break-all">{matchedCustomer.email}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="rounded-lg bg-white/85 dark:bg-stone-900/70 border border-emerald-200/60 dark:border-emerald-900/40 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-500 dark:text-stone-400">Orders</div>
                        <div className="text-xs font-bold font-mono-num text-stone-900 dark:text-stone-100">
                          {matchedCustomer.orderCount}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/85 dark:bg-stone-900/70 border border-emerald-200/60 dark:border-emerald-900/40 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-500 dark:text-stone-400">Spent</div>
                        <div className="text-xs font-bold font-mono-num text-stone-900 dark:text-stone-100 truncate">
                          {formatInr(matchedCustomer.totalSpentInr || 0)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/85 dark:bg-stone-900/70 border border-emerald-200/60 dark:border-emerald-900/40 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-500 dark:text-stone-400">Wallet</div>
                        <div className="text-xs font-bold font-mono-num text-emerald-700 dark:text-emerald-400 truncate">
                          {formatInr(matchedCustomer.walletBalanceInr || 0)}
                        </div>
                      </div>
                    </div>

                    {(matchedCustomer.lastOrderAt || matchedCustomer.preferences || matchedCustomer.birthday) && (
                      <div className="pt-1 border-t border-emerald-200/60 dark:border-emerald-900/40 text-[10.5px] text-stone-600 dark:text-stone-400 space-y-0.5">
                        {matchedCustomer.lastOrderAt && (
                          <div className="font-mono-num">
                            Last order:{' '}
                            {new Date(matchedCustomer.lastOrderAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                            {matchedCustomer.lastOrderTotalInr != null
                              ? ` (${formatInr(matchedCustomer.lastOrderTotalInr)})`
                              : ''}
                          </div>
                        )}
                        {matchedCustomer.preferences && (
                          <div className="truncate">Pref: {matchedCustomer.preferences}</div>
                        )}
                        {matchedCustomer.birthday && (
                          <div>Birthday: {matchedCustomer.birthday}</div>
                        )}
                      </div>
                    )}
                  </div>
                ) : customerLookupStatus === 'not_found' || manualNameOnly ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        {customerLookupStatus === 'not_found'
                          ? 'No existing account found. Enter customer name:'
                          : 'Continue with customer name only:'}
                      </p>
                      {manualNameOnly && customerLookupStatus !== 'not_found' && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualNameOnly(false);
                            setCustomerName('');
                          }}
                          className="text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-400 whitespace-nowrap"
                        >
                          Use phone number
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Customer name"
                      maxLength={120}
                      data-testid="new-order-customer-name"
                      className="w-full h-10 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                    />
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="new-order-name-only-btn"
                      onClick={() => {
                        setManualNameOnly(true);
                        setCustomerPhone('');
                        setMatchedCustomer(null);
                        setCustomerLookupStatus('idle');
                      }}
                      className="text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      No phone number? Continue with name
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/60">
                  {(
                    [
                      { value: 'normal', label: 'Normal', dot: 'bg-stone-400' },
                      { value: 'high', label: 'High Priority', dot: 'bg-amber-500' },
                      { value: 'vip', label: 'VIP', dot: 'bg-rose-500' },
                    ] as const
                  ).map((opt) => {
                    const active = priority === opt.value;
                    const activeClass =
                      opt.value === 'high'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : opt.value === 'vip'
                        ? 'bg-stone-900 dark:bg-amber-700 text-white shadow-xs'
                        : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs';
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPriority(opt.value)}
                        className={`h-8 px-2 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                          active
                            ? activeClass
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-white/50 dark:hover:bg-stone-900/40'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            active ? 'bg-white/90' : opt.dot
                          }`}
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Pre-created Coupon Codes Only (with Apply button, no manual flat discount) */}
          <div>
            <button
              type="button"
              onClick={() => setShowDiscountSection((v) => !v)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-stone-800 dark:text-stone-200 hover:bg-stone-100/70 dark:hover:bg-stone-800/40 transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Tag className="w-4 h-4 text-stone-400 shrink-0" />
                <span className="truncate">
                  {appliedCoupon
                    ? totals.totalDiscountInr > 0
                      ? `Coupon ${appliedCoupon.code} · −${formatInr(totals.totalDiscountInr)}`
                      : `Coupon ${appliedCoupon.code} applied`
                    : 'Apply coupon code'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                <span>
                  {showDiscountSection ? 'Hide' : appliedCoupon ? 'Change' : 'Apply'}
                </span>
                {showDiscountSection ? (
                  <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
                )}
              </span>
            </button>

            {showDiscountSection && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5">
                {appliedCoupon ? (
                  <div
                    data-testid="new-order-applied-coupon"
                    className="rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold font-mono-num text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{appliedCoupon.code}</span>
                      </div>
                      <div className="text-[11px] text-stone-600 dark:text-stone-400 truncate">
                        {appliedCoupon.rewardMode === 'wallet_cashback'
                          ? `${formatInr(couponCashbackInr)} wallet cashback`
                          : `Saving ${formatInr(totals.totalDiscountInr)} on this order`}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={upiPaymentConfirmed}
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponCode('');
                        setCouponCashbackInr(0);
                        setCouponError('');
                      }}
                      className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      disabled={upiPaymentConfirmed}
                      value={couponCode}
                      onChange={(e) => {
                        setCouponCode(e.target.value.toUpperCase());
                        if (couponError) setCouponError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void applyCoupon();
                        }
                      }}
                      placeholder="Enter coupon code"
                      maxLength={40}
                      data-testid="new-order-coupon-input"
                      className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num uppercase text-stone-900 dark:text-stone-100 placeholder:font-sans placeholder:normal-case placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      disabled={upiPaymentConfirmed || validatingCoupon || !couponCode.trim()}
                      onClick={() => void applyCoupon()}
                      data-testid="new-order-coupon-apply-btn"
                      className="h-10 px-4 rounded-lg bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors"
                    >
                      {validatingCoupon && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Apply</span>
                    </button>
                  </div>
                )}

                {couponError && (
                  <p
                    role="alert"
                    data-testid="new-order-coupon-error"
                    className="text-[11px] font-medium text-red-600 dark:text-red-400"
                  >
                    {couponError}
                  </p>
                )}

                {/* Pre-created active coupons list for quick 1-tap apply */}
                {!appliedCoupon && availableCoupons.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      Available coupons
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {availableCoupons.map((cpn) => {
                        const offerText =
                          cpn.discountType === 'percentage'
                            ? `${cpn.discountValue}% off${
                                cpn.maxDiscountInr > 0 ? ` up to ${formatInr(cpn.maxDiscountInr)}` : ''
                              }`
                            : `${formatInr(cpn.discountValue)} off`;
                        return (
                          <div
                            key={cpn.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-stone-200/80 dark:border-stone-700/80 bg-white dark:bg-stone-900/70"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold font-mono-num text-stone-900 dark:text-stone-100">
                                {cpn.code}
                              </div>
                              <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                                {offerText}
                                {cpn.minOrderInr > 0 ? ` · Min ${formatInr(cpn.minOrderInr)}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={upiPaymentConfirmed || validatingCoupon}
                              onClick={() => void applyCoupon(cpn.code)}
                              className="h-7 px-2.5 rounded-md border border-amber-700/30 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-700 hover:text-white text-[11px] font-semibold text-amber-800 dark:text-amber-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
                            >
                              Apply
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!appliedCoupon && availableCoupons.length === 0 && (
                  <p className="text-[11px] text-stone-400 dark:text-stone-500">
                    No active coupons yet. Create coupons in CRM &amp; Loyalty.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bill Breakdown, Payment Mode, Collect Amount & Kitchen Dispatch (inside scroll area so dishes & options stay roomy) */}
        {cart.length > 0 && (
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#141A20] px-3.5 py-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-stone-500 dark:text-stone-400">
              <span>Subtotal</span>
              <span className="font-mono-num text-stone-700 dark:text-stone-300">
                {formatInr(totals.subtotalInr)}
              </span>
            </div>
            {totals.totalDiscountInr > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                <span>
                  Coupon discount{appliedCoupon ? ` (${appliedCoupon.code})` : ''}
                </span>
                <span className="font-mono-num">−{formatInr(totals.totalDiscountInr)}</span>
              </div>
            )}
            {appliedCoupon?.rewardMode === 'wallet_cashback' && couponCashbackInr > 0 && (
              <div className="flex justify-between text-sky-700 dark:text-sky-400 font-medium">
                <span>Wallet cashback ({appliedCoupon.code})</span>
                <span className="font-mono-num">+{formatInr(couponCashbackInr)}</span>
              </div>
            )}
            {totals.serviceChargeInr > 0 && (
              <div className="flex justify-between text-stone-500 dark:text-stone-400">
                <span>
                  {tenant?.socialLinksJson?.serviceChargeLabel?.trim() || 'Service Charge'} ({tenant?.serviceChargePercent}%)
                </span>
                <span className="font-mono-num text-stone-700 dark:text-stone-300">
                  {formatInr(totals.serviceChargeInr)}
                </span>
              </div>
            )}
            {totals.deliveryChargeInr > 0 && (
              <div className="flex justify-between text-stone-500 dark:text-stone-400">
                <span>Delivery Charge</span>
                <span className="font-mono-num text-stone-700 dark:text-stone-300">
                  {formatInr(totals.deliveryChargeInr)}
                </span>
              </div>
            )}
            {totals.taxInr > 0 && (
              <div className="flex justify-between text-stone-500 dark:text-stone-400">
                <span>
                  {totals.taxInclusive
                    ? `Includes Tax (${tenant?.taxRatePercent || 0}%)`
                    : `Tax (${tenant?.taxRatePercent || 0}%)`}
                </span>
                <span className="font-mono-num text-stone-700 dark:text-stone-300">
                  {totals.taxInclusive
                    ? formatInr(totals.taxInr)
                    : `+${formatInr(totals.taxInr)}`}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-stone-100 dark:border-stone-800 text-sm font-bold text-stone-900 dark:text-stone-100">
              <span>Bill Total</span>
              <span className="font-mono-num text-[15px]">{formatInr(totals.totalInr)}</span>
            </div>
          </div>
        )}

        {/* Payment Mode Selector (locked once UPI payment is confirmed) */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-stone-800/90">
          {(
            [
              { value: 'pay_later', label: 'Pay Later', icon: Clock },
              { value: 'cash', label: 'Cash', icon: Banknote },
              { value: 'upi', label: 'UPI', icon: Smartphone },
              { value: 'card', label: 'Card', icon: CreditCard },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = paymentChoice === opt.value;
            const isUpiVerified = opt.value === 'upi' && active && upiPaymentConfirmed;
            const lockedOther = upiPaymentConfirmed && opt.value !== 'upi';
            return (
              <button
                key={opt.value}
                type="button"
                disabled={lockedOther}
                data-testid={`payment-mode-${opt.value}`}
                onClick={() => {
                  if (upiPaymentConfirmed) {
                    if (isUpiVerified) {
                      setUpiUndoConfirmOpen(true);
                    }
                    return;
                  }
                  if (opt.value === 'upi') {
                    setPaymentChoice('upi');
                    if (cart.length > 0 && totals.totalInr > 0) {
                      setUpiQrModalOpen(true);
                    }
                  } else {
                    setPaymentChoice(opt.value);
                  }
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                  active
                    ? isUpiVerified
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : lockedOther
                    ? 'text-stone-400 dark:text-stone-600 opacity-50 cursor-not-allowed'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                {isUpiVerified ? <Lock className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                <span>{isUpiVerified ? 'UPI Paid' : opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Adjustable Collect Amount (locked once UPI payment is confirmed) */}
        {cart.length > 0 && paymentChoice !== 'pay_later' && (
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] px-3 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <label
                  htmlFor="new-order-collect-amount"
                  className="block text-[11.5px] font-semibold text-stone-800 dark:text-stone-200"
                >
                  {upiPaymentConfirmed ? 'Amount received (locked)' : 'Collect from customer'}
                </label>
                {!upiPaymentConfirmed &&
                  roundedDownTarget !== null &&
                  effectiveCollectAmount !== roundedDownTarget && (
                    <button
                      type="button"
                      onClick={() => setCollectAmountInput(String(roundedDownTarget))}
                      className="text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline mt-0.5"
                    >
                      Round to {formatInr(roundedDownTarget)}
                    </button>
                  )}
              </div>

              <div className="relative w-[112px] shrink-0">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-400">
                  ₹
                </span>
                <input
                  id="new-order-collect-amount"
                  type="number"
                  min={0}
                  max={totals.totalInr}
                  step="1"
                  disabled={upiPaymentConfirmed}
                  readOnly={upiPaymentConfirmed}
                  data-testid="new-order-collect-amount-input"
                  value={
                    collectAmountInput !== ''
                      ? collectAmountInput
                      : Number.isInteger(roundInr(totals.totalInr))
                      ? String(roundInr(totals.totalInr))
                      : roundInr(totals.totalInr).toFixed(2)
                  }
                  onChange={(e) => setCollectAmountInput(e.target.value)}
                  className="w-full h-9 pl-6 pr-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-right text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:bg-white dark:focus:bg-stone-900 focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 disabled:opacity-75 disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
            </div>

            {collectDiffInr > 0.01 && (
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-[11px]">
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  Discount given:{' '}
                  <strong className="font-mono-num">{formatInr(collectDiffInr)}</strong>
                </span>
                {!upiPaymentConfirmed && (
                  <button
                    type="button"
                    onClick={() => setCollectAmountInput('')}
                    className="font-medium text-amber-700 dark:text-amber-400 hover:underline"
                  >
                    Reset full
                  </button>
                )}
              </div>
            )}

            {paymentChoice === 'upi' && (
              !manualBillingUseUpiQr ? (
                <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                  Manual UPI QR is turned off in Settings → Billing &amp; ordering. Use Payment Gateway or place order to record this UPI payment directly.
                </div>
              ) : upiPaymentConfirmed ? (
                <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Payment received &amp; locked</span>
                    </div>
                    {!upiUndoConfirmOpen && (
                      <button
                        type="button"
                        data-testid="upi-unlock-request-btn"
                        onClick={() => setUpiUndoConfirmOpen(true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-300 dark:hover:border-amber-800 text-[11px] font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Undo</span>
                      </button>
                    )}
                  </div>

                  {upiUndoConfirmOpen && (
                    <div
                      data-testid="upi-unlock-confirm-box"
                      className="rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 space-y-2"
                    >
                      <div className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                        <span className="font-semibold">Marked paid by mistake?</span>{' '}
                        Unlock to change payment mode, amount, or edit items.
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          data-testid="upi-unlock-cancel-btn"
                          onClick={() => setUpiUndoConfirmOpen(false)}
                          className="h-8 px-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-[11px] font-semibold text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                        >
                          Keep Paid
                        </button>
                        <button
                          type="button"
                          data-testid="upi-unlock-confirm-btn"
                          onClick={() => {
                            setUpiPaymentConfirmed(false);
                            setUpiUndoConfirmOpen(false);
                            addToast({
                              type: 'info',
                              title: 'UPI payment unlocked',
                              description: 'You can now switch payment mode, change amount, or edit items.',
                            });
                          }}
                          className="h-8 px-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          Yes, Unlock
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setUpiQrModalOpen(true)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 flex items-center justify-between gap-2 text-left transition-colors group"
                >
                  <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    Verify UPI QR payment to mark paid
                  </span>
                  <span className="h-7 px-2.5 rounded-lg bg-amber-700 group-hover:bg-amber-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs transition-colors">
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Show QR</span>
                  </span>
                </button>
              )
            )}
          </div>
        )}

        {/* Fixed Info Notice: Orders Placed Here Always Go Directly to Kitchen */}
        {canAcceptOrders && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-300">
            <ChefHat className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Orders placed here go directly to Kitchen (KDS).</span>
          </div>
        )}
      </div>

      {/* Slim Sticky Action Footer */}
      <div className="shrink-0 px-4 sm:px-5 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] space-y-2">
        {validationError && (
          <div className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {validationError}
          </div>
        )}

        <button
          type="button"
          onClick={handlePlaceOrder}
          disabled={placeOrderMutation.isPending || cart.length === 0}
          data-testid="new-order-submit-btn"
          className="w-full h-12 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.985] disabled:bg-stone-300 dark:disabled:bg-stone-700 disabled:text-stone-500 dark:disabled:text-stone-400 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_2px_8px_rgba(120,53,15,0.28)]"
        >
          <span>
            {placeOrderMutation.isPending
              ? 'Placing Order...'
              : cart.length > 0
              ? manualBillingUseUpiQr && paymentChoice === 'upi' && !upiPaymentConfirmed
                ? `Verify UPI & Place · ${formatInr(effectiveCollectAmount)}`
                : `Place Order · ${formatInr(
                    paymentChoice !== 'pay_later' ? effectiveCollectAmount : totals.totalInr
                  )}`
              : 'Place Order'}
          </span>
          {!placeOrderMutation.isPending && cart.length > 0 && (
            <ArrowRight className="w-4 h-4 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div
        className={`no-print lg:h-[calc(100vh-5.5rem)] lg:flex lg:flex-col lg:overflow-hidden ${
          cart.length > 0 ? 'pb-24 lg:pb-0' : 'pb-6 lg:pb-0'
        }`}
      >
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3.5 border-b border-stone-200/80 dark:border-stone-800 mb-4 shrink-0">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
              New Order
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Select dishes by category, assign a dining table, and send straight to Live Orders and Kitchen.
            </p>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex flex-col lg:flex-row gap-5 items-start lg:items-stretch lg:flex-1 lg:min-h-0">
          {/* Left: Category Menu + Dish Grid */}
          <div className="flex-1 min-w-0 w-full lg:h-full lg:overflow-y-auto lg:pr-1.5 space-y-4">
            {/* Search + Dietary Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dish name, category, or ingredient..."
                  aria-label="Search menu items"
                  data-testid="new-order-search-input"
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] text-xs sm:text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/15 focus:border-amber-600/70 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/60 shrink-0">
                {(
                  [
                    { value: 'all', label: 'All' },
                    { value: 'veg', label: 'Veg' },
                    { value: 'non_veg', label: 'Non-Veg' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDietFilter(d.value)}
                    className={`h-8 inline-flex items-center justify-center px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap ${
                      dietFilter === d.value
                        ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-xs font-semibold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sticky Category Filter Bar */}
            {activeCategories.length > 0 && (
              <div className="sticky top-14 lg:top-0 z-20 -mx-4 px-4 sm:mx-0 sm:px-0 py-2.5 bg-[#F8F7F4]/95 dark:bg-[#0F1419]/95 backdrop-blur-md border-b border-stone-200/70 dark:border-stone-800/80">
                <div className="relative">
                  <div
                    role="tablist"
                    aria-label="Menu categories"
                    className="flex items-center gap-2 overflow-x-auto sm:overflow-visible sm:flex-wrap no-scrollbar pr-6 sm:pr-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedCat === 'all'}
                      onClick={() => setSelectedCat('all')}
                      className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                        selectedCat === 'all'
                          ? 'bg-stone-900 dark:bg-amber-700 text-white shadow-xs'
                          : 'bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-300 border border-stone-200/90 dark:border-stone-700/80 hover:border-stone-300 dark:hover:border-stone-600 hover:text-stone-900 dark:hover:text-stone-100'
                      }`}
                    >
                      <span>All Dishes</span>
                      <span
                        className={`font-mono-num text-[11px] ${
                          selectedCat === 'all'
                            ? 'text-white/75'
                            : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        {catalogItems.length}
                      </span>
                    </button>

                    {activeCategories.map((cat) => {
                      const count = categoryItemCounts.get(cat.id) || 0;
                      const active = selectedCat === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedCat(cat.id)}
                          className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                            active
                              ? 'bg-stone-900 dark:bg-amber-700 text-white shadow-xs'
                              : 'bg-white dark:bg-[#181F26] text-stone-700 dark:text-stone-300 border border-stone-200/90 dark:border-stone-700/80 hover:border-stone-300 dark:hover:border-stone-600 hover:text-stone-900 dark:hover:text-stone-100'
                          }`}
                        >
                          <span>{cat.name}</span>
                          <span
                            className={`font-mono-num text-[11px] ${
                              active
                                ? 'text-white/75'
                                : 'text-stone-400 dark:text-stone-500'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none sm:hidden absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#F8F7F4] dark:from-[#0F1419] to-transparent"
                  />
                </div>
              </div>
            )}

            {/* Grouped Professional Menu Sections */}
            {menuLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-28 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] animate-pulse"
                  />
                ))}
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl">
                <EmptyState
                  title="No menu items yet"
                  description="Add categories and dishes in Menu Catalog so your staff can take orders here."
                  action={
                    <button
                      type="button"
                      onClick={() => navigate('/menu')}
                      className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors"
                    >
                      Open Menu Catalog
                    </button>
                  }
                />
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl">
                <EmptyState
                  title="No matching dishes"
                  description="Try a different category, dietary filter, or search term."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCat('all');
                        setDietFilter('all');
                        setSearchQuery('');
                      }}
                      className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      Clear Filters
                    </button>
                  }
                />
              </div>
            ) : (
              <div className="space-y-6">
                {groupedVisibleItems.map((group) => (
                  <section key={group.id} className="space-y-3">
                    {/* Clean Category Section Header */}
                    <div className="flex items-baseline justify-between gap-2 px-0.5">
                      <h2 className="text-[15px] sm:text-base font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                        {group.name}
                      </h2>
                      <span className="text-xs font-medium text-stone-400 dark:text-stone-500 font-mono-num shrink-0">
                        {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                      </span>
                    </div>

                    {/* Mobile: Spacious Single-Column Editorial Menu Rows */}
                    <div className="md:hidden rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] divide-y divide-stone-100 dark:divide-stone-800/80 overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
                      {group.items.map((item) => {
                        const isAvailable = item.availabilityStatus === 'available';
                        const priceInfo = resolveCompactDishPrice(item, branchId);
                        const inCartQty = simpleItemQtyMap.get(item.id) || 0;
                        const customizable = hasCustomOptions(item);

                        return (
                          <article
                            key={item.id}
                            data-testid={`new-order-dish-mobile-${item.id}`}
                            className="p-3.5 flex items-start justify-between gap-3.5"
                          >
                            <div className="min-w-0 flex-1 flex flex-col justify-between space-y-1.5">
                              {/* Dietary + Bestseller line */}
                              <div className="flex items-center gap-2">
                                <DietaryMark type={item.dietaryType} />
                                {item.isBestseller && (
                                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    Bestseller
                                  </span>
                                )}
                                {!isAvailable && (
                                  <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                                    Out of stock
                                  </span>
                                )}
                              </div>

                              {/* Full Dish Name */}
                              <h3
                                className={`text-[15px] font-semibold leading-snug ${
                                  isAvailable
                                    ? 'text-stone-900 dark:text-stone-100'
                                    : 'text-stone-500 dark:text-stone-400'
                                }`}
                              >
                                {item.name}
                              </h3>

                              {/* Price Row */}
                              <div className="flex items-baseline gap-1.5 flex-wrap">
                                <span
                                  className={`text-[15px] font-bold font-mono-num ${
                                    isAvailable
                                      ? 'text-stone-900 dark:text-stone-100'
                                      : 'text-stone-500 dark:text-stone-400'
                                  }`}
                                >
                                  {priceInfo.priceLabel}
                                </span>
                                {priceInfo.originalLabel && (
                                  <span className="text-xs font-mono-num text-stone-400 line-through">
                                    {priceInfo.originalLabel}
                                  </span>
                                )}
                                {priceInfo.hasMultiplePrices && (
                                  <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                                    onwards
                                  </span>
                                )}
                              </div>

                              {/* Quiet Description / Prep Metadata */}
                              {item.description ? (
                                <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                                  {item.description}
                                </p>
                              ) : null}

                              {(item.prepTimeMins > 0 || customizable) && (
                                <div className="flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-stone-500 pt-0.5">
                                  {item.prepTimeMins > 0 && (
                                    <span className="tabular-nums">{item.prepTimeMins} min</span>
                                  )}
                                  {item.prepTimeMins > 0 && customizable && (
                                    <span aria-hidden="true">·</span>
                                  )}
                                  {customizable && <span>Customizable</span>}
                                </div>
                              )}
                            </div>

                            {/* Right Square Photo + Anchored Add Control */}
                            <div className="w-[104px] shrink-0 flex flex-col items-center">
                              <DishThumbnail
                                item={item}
                                unavailable={!isAvailable}
                                className="w-[104px] h-[96px] rounded-xl border border-stone-200/60 dark:border-stone-700/60"
                              />
                              <div className="-mt-4 z-10 flex flex-col items-center">
                                {!isAvailable ? (
                                  <span className="h-7 px-2.5 rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-[11px] font-medium text-stone-500 dark:text-stone-400 inline-flex items-center justify-center whitespace-nowrap shadow-xs">
                                    Unavailable
                                  </span>
                                ) : inCartQty > 0 && !customizable ? (
                                  <div className="h-8 inline-flex items-center rounded-lg bg-amber-700 text-white shadow-sm">
                                    <button
                                      type="button"
                                      onClick={() => decrementSimpleItem(item)}
                                      aria-label={`Remove one ${item.name}`}
                                      className="w-8 h-8 inline-flex items-center justify-center hover:bg-amber-800 rounded-l-lg"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="min-w-[20px] text-center text-xs font-bold font-mono-num">
                                      {inCartQty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => addSimpleItem(item)}
                                      aria-label={`Add one more ${item.name}`}
                                      className="w-8 h-8 inline-flex items-center justify-center hover:bg-amber-800 rounded-r-lg"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => addSimpleItem(item)}
                                    data-testid={`new-order-add-mobile-${item.id}`}
                                    className="h-8 min-w-[78px] px-3 rounded-lg border border-amber-700/35 dark:border-amber-500/40 bg-white dark:bg-[#181F26] hover:bg-amber-700 hover:text-white dark:hover:bg-amber-700 text-amber-700 dark:text-amber-400 text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shadow-sm"
                                  >
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                    <span>{inCartQty > 0 ? `${inCartQty} added` : 'Add'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {/* Tablet & Desktop: Spacious Full-Bleed Photo Card Grid */}
                    <div className="hidden md:grid md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
                      {group.items.map((item) => {
                        const isAvailable = item.availabilityStatus === 'available';
                        const priceInfo = resolveCompactDishPrice(item, branchId);
                        const inCartQty = simpleItemQtyMap.get(item.id) || 0;
                        const customizable = hasCustomOptions(item);

                        return (
                          <article
                            key={item.id}
                            data-testid={`new-order-dish-${item.id}`}
                            className={`rounded-2xl border bg-white dark:bg-[#181F26] overflow-hidden flex flex-col justify-between transition-all shadow-[0_1px_2px_rgba(28,25,23,0.03)] ${
                              !isAvailable
                                ? 'border-stone-200/70 dark:border-stone-800/80'
                                : inCartQty > 0
                                ? 'border-amber-600/60 dark:border-amber-500/60 ring-1 ring-amber-600/15'
                                : 'border-stone-200/80 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:shadow-[0_4px_12px_rgba(28,25,23,0.06)]'
                            }`}
                          >
                            <div>
                              <DishThumbnail
                                item={item}
                                unavailable={!isAvailable}
                                className="w-full aspect-[16/10]"
                              />

                              <div className="p-3.5 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <DietaryMark type={item.dietaryType} />
                                    {item.isBestseller && (
                                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                        Bestseller
                                      </span>
                                    )}
                                  </div>
                                  {item.prepTimeMins > 0 && (
                                    <span className="text-[11px] text-stone-400 dark:text-stone-500 tabular-nums shrink-0">
                                      {item.prepTimeMins} min
                                    </span>
                                  )}
                                </div>

                                <h3
                                  className={`text-[14px] font-semibold leading-snug line-clamp-2 min-h-[2.45rem] ${
                                    isAvailable
                                      ? 'text-stone-900 dark:text-stone-100'
                                      : 'text-stone-500 dark:text-stone-400'
                                  }`}
                                >
                                  {item.name}
                                </h3>

                                {customizable && (
                                  <div className="text-[11px] text-stone-400 dark:text-stone-500 inline-flex items-center gap-1">
                                    <SlidersHorizontal className="w-3 h-3 shrink-0" />
                                    <span>
                                      {[
                                        item.variantsJson?.length
                                          ? `${item.variantsJson.length} sizes`
                                          : '',
                                        item.addonsJson?.length
                                          ? `${item.addonsJson.length} add-ons`
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="px-3.5 pb-3.5 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-baseline gap-1.5">
                                  <span
                                    className={`text-[15px] font-bold font-mono-num ${
                                      isAvailable
                                        ? 'text-stone-900 dark:text-stone-100'
                                        : 'text-stone-500 dark:text-stone-400'
                                    }`}
                                  >
                                    {priceInfo.priceLabel}
                                  </span>
                                  {priceInfo.originalLabel && (
                                    <span className="text-[11px] font-mono-num text-stone-400 line-through">
                                      {priceInfo.originalLabel}
                                    </span>
                                  )}
                                </div>
                                {priceInfo.hasMultiplePrices && (
                                  <div className="text-[11px] text-stone-400 dark:text-stone-500 leading-none mt-0.5">
                                    onwards
                                  </div>
                                )}
                              </div>

                              {!isAvailable ? (
                                <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500 whitespace-nowrap">
                                  Unavailable
                                </span>
                              ) : inCartQty > 0 && !customizable ? (
                                <div className="h-8 inline-flex items-center rounded-lg bg-amber-700 text-white shrink-0 shadow-xs">
                                  <button
                                    type="button"
                                    onClick={() => decrementSimpleItem(item)}
                                    aria-label={`Remove one ${item.name}`}
                                    className="w-8 h-8 inline-flex items-center justify-center hover:bg-amber-800 rounded-l-lg"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="min-w-[20px] text-center text-xs font-bold font-mono-num">
                                    {inCartQty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => addSimpleItem(item)}
                                    aria-label={`Add one more ${item.name}`}
                                    className="w-8 h-8 inline-flex items-center justify-center hover:bg-amber-800 rounded-r-lg"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addSimpleItem(item)}
                                  data-testid={`new-order-add-${item.id}`}
                                  className="h-8 px-3.5 rounded-lg border border-amber-700/30 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-700 hover:text-white dark:hover:bg-amber-700 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                                >
                                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>{inCartQty > 0 ? `Add (${inCartQty})` : 'Add'}</span>
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>

          {/* Right: Desktop Fixed Order Cart Panel */}
          <aside
            aria-label="Order summary"
            className="hidden lg:flex flex-col min-h-0 w-[390px] xl:w-[440px] 2xl:w-[470px] shrink-0 lg:h-full rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden shadow-[0_4px_20px_-6px_rgba(28,25,23,0.08)] dark:shadow-[0_4px_24px_-6px_rgba(0,0,0,0.4)]"
          >
            {renderOrderSummaryPanel(false)}
          </aside>
        </div>
      </div>

      {/* Mobile Compact Bottom Order Bar — only shown once at least 1 item is added */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-14 inset-x-0 z-20 px-3 pb-2 pointer-events-none no-print">
          <div className="pointer-events-auto rounded-xl bg-stone-900 dark:bg-[#181F26] border border-stone-800 dark:border-stone-700 text-white shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <span className="font-mono-num">
                  {totalItemsCount} item{totalItemsCount === 1 ? '' : 's'}
                </span>
                <span aria-hidden="true" className="opacity-50">
                  ·
                </span>
                <span className="font-mono-num font-bold">
                  {formatInr(totals.totalInr)}
                </span>
              </div>
              <div className="text-[11px] text-stone-300 truncate">
                {orderType === 'dine_in'
                  ? selectedTable
                    ? `${formatTableDisplayName(selectedTable.tableNumber)} · ${selectedTable.zone}`
                    : 'Tap to review & choose order type'
                  : 'Takeaway order'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              data-testid="mobile-view-order-btn"
              className="h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <span>Review Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Slide-Up Order Drawer (slim header + spacious scroll body + slim CTA footer) */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end no-print">
          <div
            className="fixed inset-0 bg-stone-950/60 backdrop-blur-[2px] site-backdrop-enter"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="relative z-10 bg-white dark:bg-[#181F26] rounded-t-3xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden rc-sheet-enter">
            {renderOrderSummaryPanel(true)}
          </div>
        </div>
      )}

      {/* Select Dining Table Modal */}
      <ModalDialog
        open={tableModalOpen}
        onClose={() => {
          setTableModalOpen(false);
          setPendingPlaceAfterTableModal(false);
        }}
        title="Select Dining Table"
        subtitle="Choose which table the guests are seated at. Occupied tables can also accept additional orders."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {tablesLoading ? (
            <div className="grid grid-cols-3 gap-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-20 rounded-xl bg-stone-100 dark:bg-stone-800 animate-pulse" />
              ))}
            </div>
          ) : tables.length === 0 ? (
            <div className="py-6 text-center space-y-3">
              <Store className="w-7 h-7 mx-auto text-stone-400" />
              <div>
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  No tables configured yet
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Add dining tables in Tables &amp; Areas, or switch this order to Takeaway.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(false);
                    navigate('/tables');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                >
                  Open Tables &amp; Areas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('takeaway');
                    setTableModalOpen(false);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800"
                >
                  Switch to Takeaway
                </button>
              </div>
            </div>
          ) : (
            <>
              {zoneGroups.length > 1 && (
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700/60">
                  <button
                    type="button"
                    onClick={() => setTableZoneFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      tableZoneFilter === 'all'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    All Areas ({tables.length})
                  </button>
                  {zoneGroups.map((g) => (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => setTableZoneFilter(g.name)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                        tableZoneFilter === g.name
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                      }`}
                    >
                      {g.name} ({g.tables.length})
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
                {filteredZoneGroups.map((group) => (
                  <div key={group.name} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-stone-100 dark:border-stone-800">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-500 dark:text-stone-400">
                        {group.name}
                      </span>
                      <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                        {group.availableCount} available · {group.occupiedCount} occupied
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {group.tables.map((tbl) => {
                        const isSelected = draftTableId === tbl.id;
                        const statusMeta = getTableStatusText(tbl.status);
                        const cardTone = isSelected
                          ? 'border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 ring-2 ring-amber-700/25'
                          : tbl.status === 'available'
                          ? 'border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/35 dark:bg-emerald-950/15 hover:border-emerald-400 dark:hover:border-emerald-700'
                          : tbl.status === 'occupied'
                          ? 'border-amber-200/80 dark:border-amber-900/50 bg-amber-50/35 dark:bg-amber-950/15 hover:border-amber-400 dark:hover:border-amber-700'
                          : tbl.status === 'reserved'
                          ? 'border-sky-200/80 dark:border-sky-900/50 bg-sky-50/35 dark:bg-sky-950/15 hover:border-sky-400 dark:hover:border-sky-700'
                          : 'border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/50 hover:border-stone-300 dark:hover:border-stone-600';
                        const dotTone =
                          tbl.status === 'available'
                            ? 'bg-emerald-500'
                            : tbl.status === 'occupied'
                            ? 'bg-amber-500'
                            : tbl.status === 'reserved'
                            ? 'bg-sky-500'
                            : 'bg-stone-400';
                        return (
                          <button
                            key={tbl.id}
                            type="button"
                            onClick={() =>
                              setDraftTableId((prev) => (prev === tbl.id ? null : tbl.id))
                            }
                            data-testid={`pick-table-${tbl.id}`}
                            className={`p-3 rounded-xl border text-left transition-all space-y-2 ${cardTone}`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {formatTableDisplayName(tbl.tableNumber)}
                              </span>
                              {isSelected ? (
                                <span className="w-4 h-4 rounded-full bg-amber-700 text-white inline-flex items-center justify-center shrink-0">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              ) : (
                                <span className={`w-2 h-2 rounded-full shrink-0 ${dotTone}`} />
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="inline-flex items-center gap-1 text-stone-500 dark:text-stone-400 tabular-nums">
                                <Users className="w-3 h-3 shrink-0" />
                                <span>{tbl.capacity}</span>
                              </span>
                              <span className={`font-semibold ${statusMeta.className}`}>
                                {statusMeta.label}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {(() => {
                const draftTable = tables.find((t) => t.id === draftTableId) || null;
                return (
                  <div className="pt-3 border-t border-stone-200/80 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                      {draftTable ? (
                        <>
                          <span>
                            Selected:{' '}
                            <strong className="font-semibold text-stone-900 dark:text-stone-100">
                              {formatTableDisplayName(draftTable.tableNumber)}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => setDraftTableId(null)}
                            className="text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline"
                          >
                            Clear
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          No table selected — optional for Dine-In
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      {draftTable && (
                        <button
                          type="button"
                          data-testid="pick-no-table-btn"
                          onClick={() => {
                            setSelectedTableId(null);
                            setDraftTableId(null);
                            setValidationError('');
                            setTableModalOpen(false);
                            if (pendingPlaceAfterTableModal) {
                              setPendingPlaceAfterTableModal(false);
                              proceedPlaceOrder(null);
                            }
                          }}
                          className="h-9 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 whitespace-nowrap transition-colors"
                        >
                          Without Table
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="table-modal-continue-btn"
                        onClick={() => {
                          setSelectedTableId(draftTableId);
                          setValidationError('');
                          setTableModalOpen(false);
                          if (pendingPlaceAfterTableModal) {
                            setPendingPlaceAfterTableModal(false);
                            proceedPlaceOrder(draftTableId);
                          }
                        }}
                        className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs transition-colors"
                      >
                        <span>
                          {draftTable
                            ? `Continue (${formatTableDisplayName(draftTable.tableNumber)})`
                            : 'Continue without table'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </div>
      </ModalDialog>

      {/* Customize Dish (Variants & Add-ons) Sheet / Dialog */}
      {customizingItem && customizingPriceInfo && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-dish-title"
          data-testid="customize-dish-modal"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-stone-950/60 backdrop-blur-[2px] site-backdrop-enter"
            onClick={() => setCustomizingItem(null)}
          />

          {/* Sheet Container */}
          <div className="relative z-10 w-full sm:max-w-[460px] max-h-[90dvh] flex flex-col bg-white dark:bg-[#181F26] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden rc-sheet-enter">
            {/* Compact Hero Photo Header (when image available) */}
            {customizingItem.imageUrl && !customHeroFailed ? (
              <div className="relative h-44 sm:h-48 w-full shrink-0 bg-stone-100 dark:bg-stone-800 overflow-hidden">
                <img
                  src={customizingItem.imageUrl}
                  alt={customizingItem.name}
                  referrerPolicy="no-referrer"
                  onError={() => setCustomHeroFailed(true)}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 via-black/20 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/35 to-transparent"
                />
                {/* Mobile Drag Handle inside top edge */}
                <div
                  aria-hidden="true"
                  className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-white/75 shadow-xs"
                />
                {/* Floating Close Button */}
                <button
                  type="button"
                  onClick={() => setCustomizingItem(null)}
                  aria-label="Close customization"
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 dark:bg-stone-900/90 hover:bg-white dark:hover:bg-stone-900 text-stone-800 dark:text-stone-100 shadow-md inline-flex items-center justify-center transition-transform active:scale-95"
                >
                  <X className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>
            ) : (
              <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700" />
              </div>
            )}

            {/* Scrollable Content */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {/* Dish Title, Unboxed Metadata & Full Description */}
              <div className="px-4 sm:px-5 pt-4 pb-4 border-b border-stone-100 dark:border-stone-800/80">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      <DietaryMark type={customizingItem.dietaryType} />
                      <span>{getDietaryLabel(customizingItem.dietaryType)}</span>
                      {customizingItem.isBestseller && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            Bestseller
                          </span>
                        </>
                      )}
                      {customizingItem.prepTimeMins > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{customizingItem.prepTimeMins} min</span>
                        </>
                      )}
                    </div>

                    <h2
                      id="customize-dish-title"
                      className="text-lg sm:text-[19px] font-semibold tracking-tight leading-snug text-stone-900 dark:text-stone-100"
                    >
                      {customizingItem.name}
                    </h2>
                  </div>

                  {(!customizingItem.imageUrl || customHeroFailed) && (
                    <button
                      type="button"
                      onClick={() => setCustomizingItem(null)}
                      aria-label="Close customization"
                      className="w-9 h-9 -mt-0.5 -mr-1 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {customizingItem.description && (
                  <p className="mt-1.5 text-[13px] leading-relaxed text-stone-500 dark:text-stone-400">
                    {customizingItem.description}
                  </p>
                )}
              </div>

              {/* Customization Options Body */}
              <div className="px-4 sm:px-5 py-4 space-y-5">
                {/* Portion / Size (Radio group) */}
                {Array.isArray(customizingItem.variantsJson) &&
                  customizingItem.variantsJson.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                          Choose portion or size
                        </h3>
                        <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 shrink-0">
                          Required · Select 1
                        </span>
                      </div>

                      <div className="space-y-2" role="radiogroup" aria-label="Portion or size">
                        {customizingItem.variantsJson.map((v) => {
                          const base = getEffectiveItemBasePrice(customizingItem, branchId);
                          const pair = resolveVariantSellingPricing(base, v);
                          const checked = customVariantName === v.name;
                          return (
                            <label
                              key={v.name}
                              className={`min-h-[50px] flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border cursor-pointer transition-all select-none ${
                                checked
                                  ? 'border-amber-600/70 dark:border-amber-500/70 bg-amber-50/75 dark:bg-amber-950/35 shadow-[0_1px_2px_rgba(180,83,9,0.08)]'
                                  : 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#1E2630]/55 hover:border-stone-300 dark:hover:border-stone-700'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="radio"
                                  name="variant"
                                  checked={checked}
                                  onChange={() => setCustomVariantName(v.name)}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`w-[18px] h-[18px] rounded-full border-2 inline-flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'border-amber-700 dark:border-amber-500 bg-white dark:bg-stone-900'
                                      : 'border-stone-300 dark:border-stone-600 bg-transparent'
                                  }`}
                                >
                                  {checked && (
                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-700 dark:bg-amber-500" />
                                  )}
                                </span>
                                <span
                                  className={`text-[13px] truncate ${
                                    checked
                                      ? 'font-semibold text-stone-900 dark:text-stone-100'
                                      : 'font-medium text-stone-700 dark:text-stone-300'
                                  }`}
                                >
                                  {v.name}
                                </span>
                              </div>

                              <div className="text-[13px] font-mono-num shrink-0 text-right">
                                {pair.hasOffer && (
                                  <span className="mr-1.5 text-[11px] text-stone-400 line-through">
                                    {formatInr(pair.originalPriceInr)}
                                  </span>
                                )}
                                <span
                                  className={
                                    checked
                                      ? 'font-bold text-stone-900 dark:text-stone-100'
                                      : 'font-semibold text-stone-700 dark:text-stone-300'
                                  }
                                >
                                  {formatInr(pair.sellingPriceInr)}
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* Add-ons & Extras (Checkbox group) */}
                {Array.isArray(customizingItem.addonsJson) &&
                  customizingItem.addonsJson.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                          Add-ons &amp; extras
                        </h3>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            customAddonNames.length > 0
                              ? 'text-amber-700 dark:text-amber-400 font-semibold tabular-nums'
                              : 'text-stone-400 dark:text-stone-500'
                          }`}
                        >
                          {customAddonNames.length > 0
                            ? `${customAddonNames.length} selected`
                            : 'Optional'}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {customizingItem.addonsJson.map((addon) => {
                          const checked = customAddonNames.includes(addon.name);
                          return (
                            <label
                              key={addon.name}
                              className={`min-h-[48px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-all select-none ${
                                checked
                                  ? 'border-amber-600/70 dark:border-amber-500/70 bg-amber-50/75 dark:bg-amber-950/35 shadow-[0_1px_2px_rgba(180,83,9,0.08)]'
                                  : 'border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#1E2630]/55 hover:border-stone-300 dark:hover:border-stone-700'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCustomAddon(addon.name)}
                                  className="sr-only"
                                />
                                <span
                                  aria-hidden="true"
                                  className={`w-[18px] h-[18px] rounded-[5px] border-2 inline-flex items-center justify-center shrink-0 transition-colors ${
                                    checked
                                      ? 'border-amber-700 dark:border-amber-600 bg-amber-700 dark:bg-amber-600 text-white'
                                      : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                                <span
                                  className={`text-[13px] truncate ${
                                    checked
                                      ? 'font-semibold text-stone-900 dark:text-stone-100'
                                      : 'font-medium text-stone-700 dark:text-stone-300'
                                  }`}
                                >
                                  {addon.name}
                                </span>
                              </div>
                              <span
                                className={`text-[13px] font-mono-num shrink-0 ${
                                  checked
                                    ? 'font-bold text-amber-800 dark:text-amber-300'
                                    : 'font-medium text-stone-500 dark:text-stone-400'
                                }`}
                              >
                                {formatAddonPriceLabel(addon.price)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* Kitchen Instructions Note (without quick preset buttons) */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="customize-dish-note"
                      className="text-[13px] font-semibold text-stone-900 dark:text-stone-100"
                    >
                      Kitchen instructions
                    </label>
                    <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                      Optional
                    </span>
                  </div>

                  <div className="relative">
                    <textarea
                      id="customize-dish-note"
                      rows={2}
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="Add cooking preference or allergy note..."
                      maxLength={200}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200/90 dark:border-stone-700/80 bg-stone-50/70 dark:bg-[#1E2630]/60 text-[13px] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-[#1E2630] focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 resize-none transition-colors"
                    />
                    {customNote.length > 0 && (
                      <span className="absolute right-2.5 bottom-2 text-[10px] font-mono-num text-stone-400 dark:text-stone-500">
                        {customNote.length}/200
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Bottom Quantity + Primary Action Footer */}
            <div className="shrink-0 px-4 sm:px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-stone-200/80 dark:border-stone-800 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-md flex items-center gap-3">
              <div className="h-12 inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#1E2630] px-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                  disabled={customQty <= 1}
                  aria-label="Decrease quantity"
                  className="w-9 h-10 inline-flex items-center justify-center rounded-lg text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-800 disabled:opacity-35 disabled:hover:bg-transparent transition-colors active:scale-95"
                >
                  <Minus className="w-4 h-4 stroke-[2.2]" />
                </button>
                <span className="min-w-[28px] text-center text-sm font-bold font-mono-num text-stone-900 dark:text-stone-100">
                  {customQty}
                </span>
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => Math.min(99, q + 1))}
                  aria-label="Increase quantity"
                  className="w-9 h-10 inline-flex items-center justify-center rounded-lg text-stone-700 dark:text-stone-200 hover:bg-white dark:hover:bg-stone-800 transition-colors active:scale-95"
                >
                  <Plus className="w-4 h-4 stroke-[2.2]" />
                </button>
              </div>

              <button
                type="button"
                onClick={confirmCustomizedItem}
                data-testid="customize-dish-confirm-btn"
                className="flex-1 h-12 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 active:scale-[0.985] text-white text-sm font-semibold transition-all shadow-[0_2px_8px_rgba(120,53,15,0.28)] flex items-center justify-between gap-2 whitespace-nowrap"
              >
                <span>Add item</span>
                <span className="font-mono-num font-bold tabular-nums flex items-baseline gap-1.5">
                  {customizingPriceInfo.hasOffer && (
                    <span className="text-[11px] font-normal text-white/65 line-through">
                      {formatInr(
                        roundInr(
                          (customizingPriceInfo.variantOriginalPrice +
                            customizingPriceInfo.addonsTotal) *
                            customQty
                        )
                      )}
                    </span>
                  )}
                  <span>{formatInr(customizingPriceInfo.lineTotal)}</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Placed Confirmation Modal */}
      <ModalDialog
        open={Boolean(placedOrder)}
        onClose={() => setPlacedOrder(null)}
        title={placedOrder ? `Order #${placedOrder.orderNumber} Placed` : 'Order Placed'}
        subtitle={
          placedOrder?.status === 'accepted'
            ? 'Table updated and order sent straight to the Kitchen Display.'
            : placedOrder?.status === 'held'
            ? 'Order created and placed in Pending Verification queue.'
            : 'Order created and added to Live Orders.'
        }
        maxWidth="max-w-md"
      >
        {placedOrder && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <div className="text-xs space-y-0.5 min-w-0">
                <div className="font-semibold text-stone-900 dark:text-stone-100">
                  {placedOrder.tableNumber
                    ? `${formatTableDisplayName(placedOrder.tableNumber)}${
                        placedOrder.tableZone ? ` · ${placedOrder.tableZone}` : ''
                      }`
                    : placedOrder.orderType.replace(/_/g, ' ')}
                </div>
                <div className="text-stone-600 dark:text-stone-400 font-mono-num">
                  {placedOrder.items.length} item{placedOrder.items.length === 1 ? '' : 's'} ·{' '}
                  {formatInr(placedOrder.totalInr)} ·{' '}
                  {placedOrder.paymentStatus === 'paid' ? 'Paid' : 'Unpaid (Pay Later)'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handlePrintOrder(placedOrder)}
                className="h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  navigate('/orders');
                }}
                className="h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-1.5"
              >
                <span>View Live Orders</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPlacedOrder(null)}
              className="w-full h-10 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors"
            >
              Take Another Order
            </button>
          </div>
        )}
      </ModalDialog>

      {/* UPI QR Payment Confirmation Popup (intentionally non-dismissible by backdrop/X/Escape) */}
      {upiQrModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upi-qr-modal-title"
          data-testid="upi-qr-payment-modal"
        >
          <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-[2px] site-backdrop-enter" />
          <div className="relative z-10 w-full sm:max-w-[368px] bg-white dark:bg-[#181F26] rounded-t-3xl sm:rounded-2xl shadow-2xl border border-stone-200/80 dark:border-stone-800 overflow-hidden rc-sheet-enter">
            {/* Mobile Sheet Handle */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700" />
            </div>

            {/* Header */}
            <div className="px-5 pt-3 pb-3.5 sm:pt-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <QrCode className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="upi-qr-modal-title"
                    className="text-[15px] font-semibold tracking-tight text-stone-900 dark:text-stone-100 leading-tight"
                  >
                    UPI QR Payment
                  </h2>
                  <p className="text-[11.5px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                    Scan &amp; confirm payment below
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 pl-2 border-l border-stone-100 dark:border-stone-800">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-stone-400 dark:text-stone-500">
                  Payable
                </div>
                <div className="text-xl font-bold font-mono-num tracking-tight text-amber-800 dark:text-amber-400 leading-tight tabular-nums">
                  {formatInr(effectiveCollectAmount)}
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-3 bg-stone-50/60 dark:bg-stone-950/30">
              {collectDiffInr > 0.01 && (
                <div className="w-full px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-300 font-medium flex items-center justify-between gap-2">
                  <span>Original bill {formatInr(totals.totalInr)}</span>
                  <span className="font-mono-num font-semibold">
                    {formatInr(collectDiffInr)} {shortfallMode === 'waive' ? 'discount' : 'due'}
                  </span>
                </div>
              )}

              {upiQrSvg && upiUri ? (
                <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#1E262E] shadow-xs overflow-hidden">
                  {/* Top merchant + verified strip */}
                  <div className="px-4 py-2.5 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2 bg-stone-50/70 dark:bg-stone-900/40">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 truncate">
                      {tenant?.name || 'Counter Payment'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Exact amount</span>
                    </span>
                  </div>

                  {/* Crisp framed QR code */}
                  <div className="px-4 pt-5 pb-4 flex flex-col items-center">
                    <div className="relative p-3 rounded-2xl bg-white border border-stone-200/80 shadow-[0_4px_16px_-4px_rgba(28,25,23,0.08)]">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-px -left-px w-5 h-5 border-t-[3px] border-l-[3px] border-amber-600 rounded-tl-2xl"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-px -right-px w-5 h-5 border-t-[3px] border-r-[3px] border-amber-600 rounded-tr-2xl"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-px -left-px w-5 h-5 border-b-[3px] border-l-[3px] border-amber-600 rounded-bl-2xl"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-px -right-px w-5 h-5 border-b-[3px] border-r-[3px] border-amber-600 rounded-br-2xl"
                      />
                      <svg
                        width={204}
                        height={204}
                        viewBox={`0 0 ${upiQrSvg.viewBoxSize} ${upiQrSvg.viewBoxSize}`}
                        role="img"
                        aria-label={`UPI Payment QR for ${formatInr(effectiveCollectAmount)}`}
                        shapeRendering="crispEdges"
                        className="block"
                      >
                        <rect
                          width={upiQrSvg.viewBoxSize}
                          height={upiQrSvg.viewBoxSize}
                          fill="#FFFFFF"
                        />
                        <path d={upiQrSvg.pathData} fill="#1C1917" />
                      </svg>
                    </div>

                    <div className="mt-4 flex items-center gap-1.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      <Smartphone className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>GPay · PhonePe · Paytm · BHIM</span>
                    </div>
                  </div>

                  {/* Clean UPI ID footer row inside the same card */}
                  <div className="px-4 py-2.5 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-3 bg-stone-50/50 dark:bg-stone-900/30">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500 shrink-0">
                      UPI ID
                    </span>
                    <span className="text-xs font-semibold font-mono-num text-stone-800 dark:text-stone-100 truncate">
                      {activeUpiId}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="w-full rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1E262E] p-5 text-center space-y-3">
                  <div className="w-11 h-11 mx-auto rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed max-w-[260px] mx-auto">
                    No UPI ID is saved yet. Enter one below to generate a QR now, or save it in Settings.
                  </p>
                  <input
                    type="text"
                    value={upiTempIdInput}
                    onChange={(e) => setUpiTempIdInput(e.target.value)}
                    placeholder="e.g. restaurant@okaxis"
                    className="w-full h-10 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-xs font-mono-num text-center text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                  />
                </div>
              )}
            </div>

            {/* Two Clear Decision Buttons: Not Paid vs Payment Received */}
            <div className="px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-stone-200/70 dark:border-stone-800 bg-white dark:bg-[#181F26] grid grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="upi-not-paid-btn"
                onClick={() => {
                  setUpiPaymentConfirmed(false);
                  setPaymentChoice('pay_later');
                  setUpiQrModalOpen(false);
                  addToast({
                    type: 'info',
                    title: 'Payment not received',
                    description: 'Order switched to Pay Later (unpaid).',
                  });
                }}
                className="h-11.5 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Not Paid
              </button>

              <button
                type="button"
                data-testid="upi-payment-received-btn"
                onClick={() => {
                  setPaymentChoice('upi');
                  setUpiPaymentConfirmed(true);
                  setUpiUndoConfirmOpen(false);
                  setUpiQrModalOpen(false);
                  addToast({
                    type: 'success',
                    title: 'UPI payment confirmed',
                    description: `${formatInr(effectiveCollectAmount)} will be marked as paid. Tap Undo if pressed by mistake.`,
                  });
                }}
                className="h-11.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.985] text-white text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap shadow-[0_2px_8px_rgba(5,150,105,0.28)]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Payment Received</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Thermal Print Receipt */}
      <OrderPrintReceipt order={printingOrder} tenant={tenant} />
    </>
  );
}
