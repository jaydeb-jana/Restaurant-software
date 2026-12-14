import { roundInr } from './restaurant-engine';

export interface QrAuthUserLike {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  idToken?: string | null;
  authProvider?: string | null;
}

/**
 * Returns true strictly when the guest is authenticated via Google (Firebase Google Auth)
 * with a verified email and active ID token.
 */
export function isGoogleSignedInCustomer(user: QrAuthUserLike | null | undefined): boolean {
  if (!user) return false;
  return Boolean(
    user.authProvider === 'google' &&
      user.uid &&
      user.email &&
      user.email.trim().length > 3 &&
      user.idToken &&
      user.idToken.trim().length > 10
  );
}

export interface OrderHistorySummaryInput {
  id: number;
  orderNumber: string;
  status: string;
  totalInr: number;
  createdAt: string;
}

export interface CustomerOrderHistorySummary<T extends OrderHistorySummaryInput> {
  totalOrders: number;
  totalSpentInr: number;
  activeOrder: T | null;
  pastOrders: T[];
}

const ACTIVE_ORDER_STATUSES = new Set(['new', 'accepted', 'preparing', 'ready', 'served']);

/**
 * Summarizes a customer's saved restaurant order history:
 * - Excludes cancelled orders from spend/count totals
 * - Identifies the most recent active live order (if any) so returning guests see live status immediately
 */
export function summarizeCustomerOrderHistory<T extends OrderHistorySummaryInput>(
  orders: T[]
): CustomerOrderHistorySummary<T> {
  const validOrders = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'held');
  const totalOrders = validOrders.length;
  const totalSpentInr = roundInr(
    validOrders.reduce((acc, o) => acc + (Number.isFinite(o.totalInr) ? o.totalInr : 0), 0)
  );

  const activeOrder = orders.find((o) => ACTIVE_ORDER_STATUSES.has(o.status)) || null;
  const pastOrders = orders;

  return {
    totalOrders,
    totalSpentInr,
    activeOrder,
    pastOrders,
  };
}

export interface StoredQrCartLine {
  menuItemId: number;
  variantName: string;
  addonNames: string[];
  quantity: number;
  specialInstructions: string;
}

export interface RestorableMenuItem {
  id: number;
  availabilityStatus: string;
  variantsJson?: Array<{ name: string; priceDelta: number }>;
  addonsJson?: Array<{ name: string; price: number }>;
}

export interface HydratedQrCartLine<TItem extends RestorableMenuItem> {
  key: string;
  item: TItem;
  variantName: string;
  variantDeltaInr: number;
  addons: Array<{ name: string; price: number }>;
  quantity: number;
  specialInstructions: string;
}

export function serializeQrCartLines<TItem extends RestorableMenuItem>(
  lines: Array<HydratedQrCartLine<TItem>>
): string {
  const compact: StoredQrCartLine[] = lines
    .filter((l) => l.quantity > 0)
    .map((l) => ({
      menuItemId: l.item.id,
      variantName: l.variantName || '',
      addonNames: (l.addons || []).map((a) => a.name),
      quantity: Math.min(99, Math.max(1, Math.floor(l.quantity))),
      specialInstructions: (l.specialInstructions || '').slice(0, 200),
    }));
  return JSON.stringify(compact);
}

/**
 * Safely restores a customer's saved QR cart against live available menu items,
 * refreshing variant deltas & addon prices while dropping removed or unavailable dishes.
 */
export function restoreQrCartLines<TItem extends RestorableMenuItem>(
  rawJson: string | null | undefined,
  liveMenuItems: TItem[]
): Array<HydratedQrCartLine<TItem>> {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const itemById = new Map(liveMenuItems.map((m) => [m.id, m]));
    const merged = new Map<string, HydratedQrCartLine<TItem>>();

    for (const raw of parsed) {
      if (!raw || typeof raw.menuItemId !== 'number') continue;
      const item = itemById.get(raw.menuItemId);
      if (!item || item.availabilityStatus !== 'available') continue;

      const qty = Math.min(99, Math.max(1, Math.floor(Number(raw.quantity) || 1)));
      const variantObj = raw.variantName
        ? (item.variantsJson || []).find((v) => v.name === raw.variantName)
        : (item.variantsJson || [])[0];
      const variantName = variantObj?.name || '';
      const variantDeltaInr = variantObj?.priceDelta || 0;

      const requestedAddons = Array.isArray(raw.addonNames) ? raw.addonNames : [];
      const addons = (item.addonsJson || []).filter((a) => requestedAddons.includes(a.name));
      const specialInstructions =
        typeof raw.specialInstructions === 'string' ? raw.specialInstructions.slice(0, 200) : '';

      const key = `${item.id}|${variantName}|${addons.map((a) => a.name).sort().join(',')}|${specialInstructions}`;
      const existing = merged.get(key);
      if (existing) {
        existing.quantity = Math.min(99, existing.quantity + qty);
      } else {
        merged.set(key, {
          key,
          item,
          variantName,
          variantDeltaInr,
          addons,
          quantity: qty,
          specialInstructions,
        });
      }
    }

    return Array.from(merged.values());
  } catch {
    return [];
  }
}

/**
 * Validates and normalizes an optional mobile number entered inside Account Details.
 * Allows empty string (clearing phone), or 7-15 digits with optional leading '+' and spaces/hyphens.
 */
export function normalizeCustomerPhoneInput(raw: string): { valid: boolean; phone: string; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, phone: '' };
  }
  if (!/^[+\d][\d\s\-()]{6,24}$/.test(trimmed)) {
    return { valid: false, phone: '', error: 'Please enter a valid WhatsApp number (e.g. +91 98765 43210).' };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, phone: '', error: 'WhatsApp number must be between 7 and 15 digits.' };
  }
  return { valid: true, phone: trimmed };
}

/**
 * Validates a customer's editable full name (email stays locked to Google).
 */
export function normalizeCustomerNameInput(raw: string): { valid: boolean; name: string; error?: string } {
  const trimmed = (raw || '').replace(/\s+/g, ' ').trim();
  if (trimmed.length < 2) {
    return { valid: false, name: '', error: 'Please enter at least 2 characters for your name.' };
  }
  if (trimmed.length > 100) {
    return { valid: false, name: '', error: 'Name must be 100 characters or fewer.' };
  }
  return { valid: true, name: trimmed };
}

export const MAX_CUSTOMER_AVATAR_DATA_URL_LENGTH = 300_000;

/**
 * Validates a custom profile photo payload: allows empty string (reset to Google avatar)
 * or strictly raster base64 data URIs (JPEG/PNG/WEBP) within size cap. Blocks SVG & unsafe schemes.
 */
export function isValidCustomerAvatarUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_CUSTOMER_AVATAR_DATA_URL_LENGTH) return false;
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed);
}

export const CUSTOMER_COMPLAINT_CATEGORIES = [
  'Food Quality',
  'Service',
  'Order Delay',
  'Billing',
  'Hygiene',
  'Other',
] as const;

export type CustomerComplaintCategory = (typeof CUSTOMER_COMPLAINT_CATEGORIES)[number];

export function validateCustomerComplaintInput(input: {
  category: string;
  subject: string;
  description: string;
}): {
  valid: boolean;
  category?: CustomerComplaintCategory;
  subject?: string;
  description?: string;
  error?: string;
} {
  const category = input.category as CustomerComplaintCategory;
  if (!CUSTOMER_COMPLAINT_CATEGORIES.includes(category)) {
    return { valid: false, error: 'Please select a complaint category.' };
  }
  const subject = (input.subject || '').trim();
  if (subject.length < 3 || subject.length > 140) {
    return { valid: false, error: 'Please enter a short subject (3 to 140 characters).' };
  }
  const description = (input.description || '').trim();
  if (description.length < 5 || description.length > 1000) {
    return { valid: false, error: 'Please describe the issue in at least 5 characters.' };
  }
  return { valid: true, category, subject, description };
}

/**
 * Requires explicit multi-step permission + exact typed "DELETE" confirmation
 * before permanent customer account deletion is permitted.
 */
export function canConfirmAccountDeletion(input: {
  understandDataLoss: boolean;
  grantPermission: boolean;
  confirmText: string;
}): boolean {
  return (
    input.understandDataLoss === true &&
    input.grantPermission === true &&
    (input.confirmText || '').trim().toUpperCase() === 'DELETE'
  );
}

export type CustomerWalletTransactionType = 'credit' | 'debit' | 'refund' | 'cashback';

export function formatCompactRupeeBalance(amountInr: number): string {
  const safe = Number.isFinite(amountInr) && amountInr > 0 ? Math.round(amountInr * 100) / 100 : 0;
  const hasPaise = Math.abs(safe - Math.round(safe)) > 0.001;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  });
}

export function computeWalletAdjustment(params: {
  currentBalanceInr: number;
  type: CustomerWalletTransactionType;
  amountInr: number;
}): {
  ok: boolean;
  nextBalanceInr: number;
  signedDeltaInr: number;
  error?: string;
} {
  const current = Number.isFinite(params.currentBalanceInr) ? params.currentBalanceInr : 0;
  const amount = Number(params.amountInr);
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      ok: false,
      nextBalanceInr: current,
      signedDeltaInr: 0,
      error: 'Enter an amount greater than ₹0.',
    };
  }
  if (amount > 100_000) {
    return {
      ok: false,
      nextBalanceInr: current,
      signedDeltaInr: 0,
      error: 'Single wallet adjustment cannot exceed ₹1,00,000.',
    };
  }
  const roundedAmount = Math.round(amount * 100) / 100;
  const isDebit = params.type === 'debit';
  if (isDebit && roundedAmount > current + 0.001) {
    return {
      ok: false,
      nextBalanceInr: current,
      signedDeltaInr: 0,
      error: `Insufficient wallet balance (available ₹${formatCompactRupeeBalance(current)}).`,
    };
  }
  const nextBalanceInr = Math.max(
    0,
    Math.round((isDebit ? current - roundedAmount : current + roundedAmount) * 100) / 100
  );
  return {
    ok: true,
    nextBalanceInr,
    signedDeltaInr: isDebit ? -roundedAmount : roundedAmount,
  };
}

export interface QrWalletCheckoutSplit {
  valid: boolean;
  maxUsableInr: number;
  appliedWalletInr: number;
  remainingPayableInr: number;
  fullyPaidByWallet: boolean;
  error?: string;
}

/**
 * Computes exact wallet deduction and remaining payable total for QR guest checkout.
 * - When useWallet is false or balance is 0, applies ₹0.
 * - When useWallet is true and requestedAmountRaw is blank, defaults to max usable (min(balance, orderTotal)).
 * - Rejects negative, zero, over-balance, or over-total custom wallet amounts with clear messages.
 */
export function computeQrWalletCheckoutSplit(params: {
  orderTotalInr: number;
  walletBalanceInr: number;
  useWallet: boolean;
  requestedAmountRaw?: string | number | null;
}): QrWalletCheckoutSplit {
  const safeTotal = roundInr(Math.max(0, Number(params.orderTotalInr) || 0));
  const safeBalance = roundInr(Math.max(0, Number(params.walletBalanceInr) || 0));
  const maxUsableInr = roundInr(Math.min(safeTotal, safeBalance));

  if (!params.useWallet || maxUsableInr <= 0) {
    return {
      valid: true,
      maxUsableInr,
      appliedWalletInr: 0,
      remainingPayableInr: safeTotal,
      fullyPaidByWallet: false,
    };
  }

  const rawStr =
    params.requestedAmountRaw === undefined || params.requestedAmountRaw === null
      ? ''
      : String(params.requestedAmountRaw).trim();

  if (!rawStr) {
    const remainingPayableInr = roundInr(Math.max(0, safeTotal - maxUsableInr));
    return {
      valid: true,
      maxUsableInr,
      appliedWalletInr: maxUsableInr,
      remainingPayableInr,
      fullyPaidByWallet: remainingPayableInr <= 0.001 && maxUsableInr > 0,
    };
  }

  const parsed = Number(rawStr);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      valid: false,
      maxUsableInr,
      appliedWalletInr: 0,
      remainingPayableInr: safeTotal,
      fullyPaidByWallet: false,
      error: 'Enter a wallet amount greater than ₹0.',
    };
  }

  const requested = roundInr(parsed);
  if (requested > safeBalance + 0.001) {
    return {
      valid: false,
      maxUsableInr,
      appliedWalletInr: 0,
      remainingPayableInr: safeTotal,
      fullyPaidByWallet: false,
      error: `Exceeds your wallet balance (₹${formatCompactRupeeBalance(safeBalance)} available).`,
    };
  }

  if (requested > safeTotal + 0.001) {
    return {
      valid: false,
      maxUsableInr,
      appliedWalletInr: 0,
      remainingPayableInr: safeTotal,
      fullyPaidByWallet: false,
      error: `Cannot exceed the order total (₹${formatCompactRupeeBalance(safeTotal)}).`,
    };
  }

  const appliedWalletInr = roundInr(Math.min(requested, maxUsableInr));
  const remainingPayableInr = roundInr(Math.max(0, safeTotal - appliedWalletInr));
  return {
    valid: true,
    maxUsableInr,
    appliedWalletInr,
    remainingPayableInr,
    fullyPaidByWallet: remainingPayableInr <= 0.001 && appliedWalletInr > 0,
  };
}




