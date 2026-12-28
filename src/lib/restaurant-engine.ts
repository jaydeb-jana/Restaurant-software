export interface OrderLineInput {
  unitPriceInr: number;
  variantDeltaInr?: number;
  addonsTotalInr?: number;
  quantity: number;
}

export interface CouponInput {
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderInr: number;
  maxOrderInr?: number | null;
  maxDiscountInr: number;
  isActive: boolean;
  usageLimit: number;
  usageCount: number;
  perUserLimit?: number;
  rewardMode?: 'direct_discount' | 'wallet_cashback';
  expiresAt?: string;
}

export interface OrderPricingBreakdown {
  subtotalInr: number;
  couponDiscountInr: number;
  couponCashbackInr?: number;
  loyaltyDiscountInr: number;
  totalDiscountInr: number;
  taxableAmountInr: number;
  taxInr: number;
  taxInclusive?: boolean;
  serviceChargeInr: number;
  deliveryChargeInr: number;
  totalInr: number;
}

export function roundInr(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatInr(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function calculateCouponDiscount(
  subtotalInr: number,
  coupon: CouponInput | null | undefined,
  nowIsoDate?: string
): { valid: boolean; discountInr: number; reason?: string } {
  if (!coupon) {
    return { valid: true, discountInr: 0 };
  }
  if (!coupon.isActive) {
    return { valid: false, discountInr: 0, reason: 'Coupon is currently inactive.' };
  }
  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, discountInr: 0, reason: 'Coupon usage limit reached.' };
  }
  const today = nowIsoDate || new Date().toISOString().slice(0, 10);
  if (coupon.expiresAt && coupon.expiresAt < today) {
    return { valid: false, discountInr: 0, reason: 'Coupon has expired.' };
  }
  if (subtotalInr < coupon.minOrderInr) {
    return {
      valid: false,
      discountInr: 0,
      reason: `Minimum order of ${formatInr(coupon.minOrderInr)} required.`,
    };
  }
  if (
    typeof coupon.maxOrderInr === 'number' &&
    Number.isFinite(coupon.maxOrderInr) &&
    coupon.maxOrderInr > 0 &&
    subtotalInr > coupon.maxOrderInr
  ) {
    return {
      valid: false,
      discountInr: 0,
      reason: `Maximum order of ${formatInr(coupon.maxOrderInr)} allowed for this coupon.`,
    };
  }
  let rawDiscount =
    coupon.discountType === 'percentage'
      ? (subtotalInr * coupon.discountValue) / 100
      : coupon.discountValue;
  if (coupon.discountType === 'percentage' && coupon.maxDiscountInr > 0) {
    rawDiscount = Math.min(rawDiscount, coupon.maxDiscountInr);
  }
  rawDiscount = Math.min(rawDiscount, subtotalInr);
  return { valid: true, discountInr: roundInr(Math.max(0, rawDiscount)) };
}

export function calculateOrderTotals(params: {
  items: OrderLineInput[];
  orderType: string;
  taxRatePercent: number;
  taxInclusive?: boolean;
  serviceChargePercent: number;
  deliveryChargeInr: number;
  coupon?: CouponInput | null;
  loyaltyPointsToRedeem?: number;
  loyaltyRedeemValueInr?: number;
  manualDiscountInr?: number;
}): OrderPricingBreakdown {
  const subtotalInr = roundInr(
    params.items.reduce((sum, item) => {
      const unit =
        item.unitPriceInr + (item.variantDeltaInr || 0) + (item.addonsTotalInr || 0);
      return sum + unit * Math.max(1, item.quantity);
    }, 0)
  );

  const couponEval = calculateCouponDiscount(subtotalInr, params.coupon);
  const isWalletCashback = params.coupon?.rewardMode === 'wallet_cashback';
  const couponDiscountInr =
    couponEval.valid && !isWalletCashback ? couponEval.discountInr : 0;
  const couponCashbackInr =
    couponEval.valid && isWalletCashback ? couponEval.discountInr : 0;

  const pointsValue = roundInr(
    Math.max(0, params.loyaltyPointsToRedeem || 0) * (params.loyaltyRedeemValueInr ?? 1)
  );
  const loyaltyDiscountInr = Math.min(
    pointsValue,
    Math.max(0, subtotalInr - couponDiscountInr)
  );
  const manualDiscount = Math.min(
    Math.max(0, params.manualDiscountInr || 0),
    Math.max(0, subtotalInr - couponDiscountInr - loyaltyDiscountInr)
  );

  const totalDiscountInr = roundInr(couponDiscountInr + loyaltyDiscountInr + manualDiscount);
  const taxableAmountInr = roundInr(Math.max(0, subtotalInr - totalDiscountInr));

  const isDineIn =
    params.orderType === 'dine_in' ||
    params.orderType === 'qr_table' ||
    params.orderType === 'waiter';
  const serviceChargeInr = isDineIn
    ? roundInr((taxableAmountInr * Math.max(0, params.serviceChargePercent)) / 100)
    : 0;

  const deliveryChargeInr =
    params.orderType === 'delivery' ? roundInr(Math.max(0, params.deliveryChargeInr)) : 0;

  const safeTaxRate = Math.max(0, params.taxRatePercent);
  const isTaxInclusive = Boolean(params.taxInclusive);
  const taxInr =
    safeTaxRate <= 0
      ? 0
      : isTaxInclusive
      ? roundInr(taxableAmountInr - taxableAmountInr / (1 + safeTaxRate / 100))
      : roundInr((taxableAmountInr * safeTaxRate) / 100);
  const totalInr = isTaxInclusive
    ? roundInr(taxableAmountInr + serviceChargeInr + deliveryChargeInr)
    : roundInr(taxableAmountInr + serviceChargeInr + deliveryChargeInr + taxInr);

  return {
    subtotalInr,
    couponDiscountInr,
    couponCashbackInr,
    loyaltyDiscountInr,
    totalDiscountInr,
    taxableAmountInr,
    taxInr,
    taxInclusive: isTaxInclusive,
    serviceChargeInr,
    deliveryChargeInr,
    totalInr,
  };
}

export function deriveOrderTaxMeta(
  order: {
    subtotalInr: number;
    discountInr: number;
    taxInr: number;
    deliveryChargeInr: number;
    serviceChargeInr: number;
    totalInr: number;
  },
  fallbackTaxInclusive?: boolean
): { isInclusive: boolean; effectiveRatePercent: number; baseExTaxInr: number } {
  const taxable = Math.max(0, roundInr((order.subtotalInr || 0) - (order.discountInr || 0)));
  const tax = Math.max(0, Number(order.taxInr) || 0);
  const baseWithCharges =
    taxable + (Number(order.deliveryChargeInr) || 0) + (Number(order.serviceChargeInr) || 0);
  const diffInclusive = Math.abs((Number(order.totalInr) || 0) - baseWithCharges);
  const diffExclusive = Math.abs((Number(order.totalInr) || 0) - (baseWithCharges + tax));

  const isInclusive =
    tax > 0
      ? diffInclusive <= 0.5 && diffInclusive < diffExclusive
      : Boolean(fallbackTaxInclusive);

  const baseExTaxInr = isInclusive ? Math.max(0, roundInr(taxable - tax)) : taxable;
  const effectiveRatePercent =
    tax > 0 && baseExTaxInr > 0
      ? Math.round((tax / baseExTaxInr) * 1000) / 10
      : 0;

  return { isInclusive, effectiveRatePercent, baseExTaxInr };
}

export function timeStringToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function hasReservationOverlap(
  existing: Array<{
    id?: number;
    tableId: number | null;
    reservationDate: string;
    startTime: string;
    durationMins: number;
    status: string;
  }>,
  candidate: {
    tableId: number | null;
    reservationDate: string;
    startTime: string;
    durationMins: number;
    excludeId?: number;
  }
): boolean {
  if (!candidate.tableId) return false;
  const candStart = timeStringToMinutes(candidate.startTime);
  const candEnd = candStart + Math.max(15, candidate.durationMins);

  return existing.some((res) => {
    if (candidate.excludeId && res.id === candidate.excludeId) return false;
    if (res.tableId !== candidate.tableId) return false;
    if (res.reservationDate !== candidate.reservationDate) return false;
    if (res.status === 'cancelled' || res.status === 'completed' || res.status === 'no_show') {
      return false;
    }
    const start = timeStringToMinutes(res.startTime);
    const end = start + Math.max(15, res.durationMins);
    return candStart < end && start < candEnd;
  });
}

export function calculateLoyaltyPointsEarned(
  totalPaidInr: number,
  pointsPer100Inr: number
): number {
  if (totalPaidInr <= 0 || pointsPer100Inr <= 0) return 0;
  return Math.floor((totalPaidInr / 100) * pointsPer100Inr);
}

export function determineMembershipTier(totalSpentInr: number): 'Bronze' | 'Silver' | 'Gold' | 'Platinum' {
  if (totalSpentInr >= 25000) return 'Platinum';
  if (totalSpentInr >= 10000) return 'Gold';
  if (totalSpentInr >= 3500) return 'Silver';
  return 'Bronze';
}

export function calculateRecipeFoodCostPercent(
  sellingPriceInr: number,
  ingredients: Array<{ quantityRequired: number; unitCostInr: number }>
): { ingredientCostInr: number; foodCostPercent: number } {
  const ingredientCostInr = roundInr(
    ingredients.reduce((acc, ing) => acc + ing.quantityRequired * ing.unitCostInr, 0)
  );
  if (sellingPriceInr <= 0) {
    return { ingredientCostInr, foodCostPercent: 0 };
  }
  return {
    ingredientCostInr,
    foodCostPercent: roundInr((ingredientCostInr / sellingPriceInr) * 100),
  };
}

export function rowsToCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escape = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export const MAX_DISH_IMAGE_DATA_URL_LENGTH = 900_000;

export function isValidDishImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed === '') return true;

  // Allow bundled static local assets without path traversal
  if (
    trimmed.length <= 400 &&
    !trimmed.includes('..') &&
    /^\/src\/assets\/[A-Za-z0-9._/-]+$/.test(trimmed)
  ) {
    return true;
  }

  // Strictly allow raster base64 data URIs (JPEG, PNG, WEBP) within size limit; block SVG/HTML/scripts
  if (
    trimmed.length <= MAX_DISH_IMAGE_DATA_URL_LENGTH &&
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return true;
  }

  return false;
}

export interface ZoneGroupingSummary<
  TZone extends { id: number; name: string; description?: string },
  TTable extends { id: number; zone: string; capacity: number; status: string }
> {
  zone: TZone | null;
  name: string;
  description: string;
  tables: TTable[];
  totalSeats: number;
  availableCount: number;
  occupiedCount: number;
  cleaningCount: number;
}

export function groupTablesByZones<
  TZone extends { id: number; name: string; description?: string },
  TTable extends { id: number; zone: string; capacity: number; status: string }
>(zones: TZone[], tables: TTable[]): Array<ZoneGroupingSummary<TZone, TTable>> {
  const groups: Array<ZoneGroupingSummary<TZone, TTable>> = [];
  const keyToIndex = new Map<string, number>();

  for (const zone of zones) {
    const key = zone.name.trim().toLowerCase();
    if (keyToIndex.has(key)) continue;
    keyToIndex.set(key, groups.length);
    groups.push({
      zone,
      name: zone.name,
      description: zone.description || '',
      tables: [],
      totalSeats: 0,
      availableCount: 0,
      occupiedCount: 0,
      cleaningCount: 0,
    });
  }

  for (const tbl of tables) {
    const cleanZone = (tbl.zone || 'Unassigned').trim() || 'Unassigned';
    const key = cleanZone.toLowerCase();
    let idx = keyToIndex.get(key);
    if (idx === undefined) {
      idx = groups.length;
      keyToIndex.set(key, idx);
      groups.push({
        zone: null,
        name: cleanZone,
        description: '',
        tables: [],
        totalSeats: 0,
        availableCount: 0,
        occupiedCount: 0,
        cleaningCount: 0,
      });
    }
    const target = groups[idx];
    target.tables.push(tbl);
    target.totalSeats += Math.max(0, tbl.capacity || 0);
    if (tbl.status === 'available') target.availableCount += 1;
    else if (tbl.status === 'occupied') target.occupiedCount += 1;
    else if (tbl.status === 'cleaning_required') target.cleaningCount += 1;
  }

  return groups;
}

export function formatTableDisplayName(rawName: string): string {
  const clean = (rawName || '').trim();
  if (!clean) return 'Table';
  if (/^table\b/i.test(clean)) return clean;
  if (/^[A-Za-z]{0,2}\d+[A-Za-z]?$/.test(clean)) {
    return `Table ${clean}`;
  }
  return clean;
}

export function filterTablesBySearchAndStatus<
  TTable extends { tableNumber: string; zone: string; status: string }
>(
  tables: TTable[],
  searchQuery: string,
  statusFilter: 'all' | 'available' | 'occupied' | 'cleaning_required'
): TTable[] {
  const q = searchQuery.trim().toLowerCase();
  return tables.filter((t) => {
    if (statusFilter !== 'all') {
      const normalizedStatus = t.status === 'reserved' ? 'occupied' : t.status;
      if (normalizedStatus !== statusFilter) return false;
    }
    if (!q) return true;
    const displayName = formatTableDisplayName(t.tableNumber).toLowerCase();
    return (
      t.tableNumber.toLowerCase().includes(q) ||
      displayName.includes(q) ||
      t.zone.toLowerCase().includes(q)
    );
  });
}

/**
 * Strictly validates that a table number contains digits only (1 to 9999)
 * and strips leading zeros so "01" and "1" normalize identically.
 */
export function normalizeStrictTableNumber(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(num) || num < 1 || num > 9999) return null;
  return String(num);
}

/**
 * Returns true if another table in the branch already uses the same canonical table number.
 */
export function isDuplicateTableNumber<
  TTable extends { id: number; tableNumber: string }
>(existingTables: TTable[], candidateRaw: string, excludeTableId?: number): boolean {
  const normalizedCandidate = normalizeStrictTableNumber(candidateRaw);
  if (!normalizedCandidate) return false;

  return existingTables.some((tbl) => {
    if (excludeTableId !== undefined && tbl.id === excludeTableId) return false;
    const existingNormalized = normalizeStrictTableNumber(tbl.tableNumber);
    if (existingNormalized) {
      return existingNormalized === normalizedCandidate;
    }
    return tbl.tableNumber.trim().toLowerCase() === normalizedCandidate.toLowerCase();
  });
}

export const EXPENSE_CATEGORIES = [
  'Raw Materials & Groceries',
  'Vegetables, Meat & Dairy',
  'Gas, Electricity & Utilities',
  'Staff Salaries & Wages',
  'Rent & Lease',
  'Packaging & Disposables',
  'Kitchen Equipment & Maintenance',
  'Marketing & Advertising',
  'Delivery & Transport',
  'Licenses, Taxes & Fees',
  'Miscellaneous',
] as const;

export type ExpenseDatePreset = 'all' | 'today' | 'last_7_days' | 'this_month';

export interface ExpenseFilterCriteria {
  searchQuery: string;
  category: string; // 'all' or exact category string
  paymentMethod: string; // 'all' or payment method key
  datePreset: ExpenseDatePreset;
  fromDate: string; // YYYY-MM-DD or ''
  toDate: string; // YYYY-MM-DD or ''
  todayIso: string; // YYYY-MM-DD reference date
}

export interface ExpenseFilterable {
  title: string;
  category: string;
  amountInr: number;
  paymentMethod: string;
  vendorName: string;
  expenseDate: string;
  notes: string;
}

function shiftIsoDateDays(todayIso: string, deltaDays: number): string {
  const [y, m, d] = todayIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function filterExpenses<T extends ExpenseFilterable>(
  items: T[],
  criteria: ExpenseFilterCriteria
): T[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  const catFilter = criteria.category.trim().toLowerCase();
  const methodFilter = criteria.paymentMethod.trim().toLowerCase();
  const monthPrefix = criteria.todayIso.slice(0, 7);
  const sevenDaysAgo = shiftIsoDateDays(criteria.todayIso, -6);

  return items.filter((item) => {
    if (catFilter && catFilter !== 'all' && item.category.trim().toLowerCase() !== catFilter) {
      return false;
    }
    if (
      methodFilter &&
      methodFilter !== 'all' &&
      item.paymentMethod.trim().toLowerCase() !== methodFilter
    ) {
      return false;
    }

    const d = (item.expenseDate || '').slice(0, 10);
    if (criteria.datePreset === 'today' && d !== criteria.todayIso) {
      return false;
    }
    if (criteria.datePreset === 'last_7_days' && (d < sevenDaysAgo || d > criteria.todayIso)) {
      return false;
    }
    if (criteria.datePreset === 'this_month' && !d.startsWith(monthPrefix)) {
      return false;
    }
    if (criteria.fromDate && d < criteria.fromDate) {
      return false;
    }
    if (criteria.toDate && d > criteria.toDate) {
      return false;
    }

    if (q) {
      const haystack = `${item.title} ${item.category} ${item.vendorName} ${item.notes}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function summarizeExpenses<T extends Pick<ExpenseFilterable, 'category' | 'amountInr' | 'expenseDate'>>(
  allItems: T[],
  filteredItems: T[],
  todayIso: string
): {
  filteredTotalInr: number;
  filteredCount: number;
  todayTotalInr: number;
  thisMonthTotalInr: number;
  categoryBreakdown: Array<{ category: string; totalInr: number; count: number; sharePercent: number }>;
} {
  const monthPrefix = todayIso.slice(0, 7);
  let todayTotalInr = 0;
  let thisMonthTotalInr = 0;

  for (const item of allItems) {
    const amt = Number(item.amountInr) || 0;
    const d = (item.expenseDate || '').slice(0, 10);
    if (d === todayIso) todayTotalInr += amt;
    if (d.startsWith(monthPrefix)) thisMonthTotalInr += amt;
  }

  let filteredTotalInr = 0;
  const catMap = new Map<string, { totalInr: number; count: number }>();

  for (const item of filteredItems) {
    const amt = Number(item.amountInr) || 0;
    filteredTotalInr += amt;
    const cat = item.category.trim() || 'Miscellaneous';
    const prev = catMap.get(cat) || { totalInr: 0, count: 0 };
    prev.totalInr += amt;
    prev.count += 1;
    catMap.set(cat, prev);
  }

  const categoryBreakdown = Array.from(catMap.entries())
    .map(([category, info]) => ({
      category,
      totalInr: roundInr(info.totalInr),
      count: info.count,
      sharePercent: filteredTotalInr > 0 ? roundInr((info.totalInr / filteredTotalInr) * 100) : 0,
    }))
    .sort((a, b) => b.totalInr - a.totalInr);

  return {
    filteredTotalInr: roundInr(filteredTotalInr),
    filteredCount: filteredItems.length,
    todayTotalInr: roundInr(todayTotalInr),
    thisMonthTotalInr: roundInr(thisMonthTotalInr),
    categoryBreakdown,
  };
}




