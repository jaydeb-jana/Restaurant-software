import { roundInr } from './restaurant-engine.ts';

export interface CustomerDirectoryItem {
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
  createdAt?: string | Date;
}

export interface CustomerDirectorySummary {
  totalUsers: number;
  verifiedGoogleUsers: number;
  usersWithWalletBalance: number;
  totalWalletBalanceInr: number;
  totalOrders: number;
  totalLifetimeSpendInr: number;
}

export type CustomerDirectoryFilter = 'all' | 'google' | 'wallet_funded';

export function summarizeCustomerDirectory(
  items: CustomerDirectoryItem[]
): CustomerDirectorySummary {
  let verifiedGoogleUsers = 0;
  let usersWithWalletBalance = 0;
  let totalWalletBalanceInr = 0;
  let totalOrders = 0;
  let totalLifetimeSpendInr = 0;

  for (const item of items) {
    if (item.isGoogleVerified) verifiedGoogleUsers += 1;
    const balance = Number(item.walletBalanceInr || 0);
    if (balance > 0) usersWithWalletBalance += 1;
    totalWalletBalanceInr += balance;
    totalOrders += Number(item.orderCount || 0);
    totalLifetimeSpendInr += Number(item.totalSpentInr || 0);
  }

  return {
    totalUsers: items.length,
    verifiedGoogleUsers,
    usersWithWalletBalance,
    totalWalletBalanceInr: roundInr(totalWalletBalanceInr),
    totalOrders,
    totalLifetimeSpendInr: roundInr(totalLifetimeSpendInr),
  };
}

export function filterCustomerDirectory<T extends CustomerDirectoryItem>(
  items: T[],
  options: {
    search?: string;
    filter?: CustomerDirectoryFilter;
  }
): T[] {
  const query = (options.search || '').trim().toLowerCase();
  const filter = options.filter || 'all';

  return items.filter((item) => {
    if (filter === 'google' && !item.isGoogleVerified) {
      return false;
    }
    if (filter === 'wallet_funded' && Number(item.walletBalanceInr || 0) <= 0) {
      return false;
    }
    if (!query) return true;
    return (
      item.fullName.toLowerCase().includes(query) ||
      item.phone.toLowerCase().includes(query) ||
      item.email.toLowerCase().includes(query)
    );
  });
}

export function isSafeCustomerAvatarUrl(url?: string | null): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (/^https:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export type ComplaintStatusValue = 'open' | 'in_progress' | 'resolved';

export interface OwnerComplaintItem {
  id: number;
  customerId: number;
  orderId: number | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  resolutionNote: string;
  createdAt: string;
  updatedAt?: string;
}

export function filterOwnerComplaints<T extends OwnerComplaintItem>(
  items: T[],
  options: {
    status?: 'all' | ComplaintStatusValue;
    search?: string;
  }
): T[] {
  const status = options.status || 'all';
  const query = (options.search || '').trim().toLowerCase();

  return items.filter((item) => {
    if (status !== 'all' && item.status !== status) {
      return false;
    }
    if (!query) return true;
    return (
      item.customerName.toLowerCase().includes(query) ||
      item.customerPhone.toLowerCase().includes(query) ||
      item.customerEmail.toLowerCase().includes(query) ||
      item.subject.toLowerCase().includes(query) ||
      item.category.toLowerCase().includes(query) ||
      item.description.toLowerCase().includes(query)
    );
  });
}

export function previewWalletBalanceAfter(params: {
  currentBalanceInr: number;
  type: 'credit' | 'debit' | 'refund' | 'cashback';
  rawAmount: string;
}): { valid: boolean; nextBalanceInr: number; error?: string } {
  const current = roundInr(Math.max(0, Number(params.currentBalanceInr || 0)));
  const trimmed = (params.rawAmount || '').trim();
  if (!trimmed) {
    return { valid: false, nextBalanceInr: current };
  }
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, nextBalanceInr: current, error: 'Enter a valid amount greater than ₹0.' };
  }
  if (amount > 100000) {
    return { valid: false, nextBalanceInr: current, error: 'Maximum single adjustment is ₹1,00,000.' };
  }
  if (params.type === 'debit') {
    if (amount > current) {
      return {
        valid: false,
        nextBalanceInr: current,
        error: `Cannot deduct more than current balance (₹${current}).`,
      };
    }
    return { valid: true, nextBalanceInr: roundInr(current - amount) };
  }
  return { valid: true, nextBalanceInr: roundInr(current + amount) };
}

export interface ActivityActorLike {
  customerId?: number | null;
  customerName?: string | null;
  customerPhone?: string | null;
}

function normalizePhoneDigits(phone?: string | null): string {
  const digits = (phone || '').replace(/\D+/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function matchesSelectedCustomer(
  record: ActivityActorLike,
  customer: Pick<CustomerDirectoryItem, 'id' | 'fullName' | 'phone'> | null | undefined
): boolean {
  if (!customer) return true;
  if (typeof record.customerId === 'number' && record.customerId > 0) {
    return record.customerId === customer.id;
  }
  const recPhone = normalizePhoneDigits(record.customerPhone);
  const custPhone = normalizePhoneDigits(customer.phone);
  if (recPhone && custPhone && recPhone === custPhone) {
    return true;
  }
  const recName = (record.customerName || '').trim().toLowerCase();
  const custName = (customer.fullName || '').trim().toLowerCase();
  return Boolean(recName && custName && recName === custName);
}

export function buildPerUserActivityCounts(params: {
  customer: Pick<CustomerDirectoryItem, 'id' | 'fullName' | 'phone'>;
  orders: ActivityActorLike[];
  complaints: ActivityActorLike[];
  walletTransactions: ActivityActorLike[];
  feedback: ActivityActorLike[];
}): { orders: number; complaints: number; walletTransactions: number; feedback: number } {
  return {
    orders: params.orders.filter((item) => matchesSelectedCustomer(item, params.customer)).length,
    complaints: params.complaints.filter((item) => matchesSelectedCustomer(item, params.customer))
      .length,
    walletTransactions: params.walletTransactions.filter((item) =>
      matchesSelectedCustomer(item, params.customer)
    ).length,
    feedback: params.feedback.filter((item) => matchesSelectedCustomer(item, params.customer))
      .length,
  };
}

export type UserFilterTarget = 'registered' | 'dined';

export type UserDateRangePeriod =
  | 'all'
  | 'today'
  | 'last_7_days'
  | 'last_1_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'last_1_year'
  | 'custom';

export interface CustomerWithDiningDates extends CustomerDirectoryItem {
  orderDates?: string[];
  lastOrderAt?: string | Date | null;
}

export function toIstDateKey(value?: string | Date | null): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utc.toISOString().slice(0, 10);
}

export function shiftDateKeyMonths(dateKey: string, deltaMonths: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const lastDayOfMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfMonth);
  const result = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), clampedDay));
  return result.toISOString().slice(0, 10);
}

export function resolvePeriodStartKey(
  period: UserDateRangePeriod,
  todayKey: string
): string {
  switch (period) {
    case 'today':
      return todayKey;
    case 'last_7_days':
      return shiftDateKeyDays(todayKey, -6);
    case 'last_1_month':
      return shiftDateKeyMonths(todayKey, -1);
    case 'last_3_months':
      return shiftDateKeyMonths(todayKey, -3);
    case 'last_6_months':
      return shiftDateKeyMonths(todayKey, -6);
    case 'last_1_year':
      return shiftDateKeyMonths(todayKey, -12);
    default:
      return '';
  }
}

export function filterUsersByDateAndDining<T extends CustomerWithDiningDates>(
  items: T[],
  options: {
    target?: UserFilterTarget;
    period?: UserDateRangePeriod;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    referenceNow?: Date;
  }
): T[] {
  const target = options.target || 'registered';
  const period = options.period || 'all';
  const fromKey = (options.dateFrom || '').trim();
  const toKey = (options.dateTo || '').trim();
  const query = (options.search || '').trim().toLowerCase();
  const todayKey = toIstDateKey(options.referenceNow || new Date());

  const inRange = (dateKey: string, minKey: string, maxKey: string): boolean => {
    if (!dateKey) return false;
    if (minKey && dateKey < minKey) return false;
    if (maxKey && dateKey > maxKey) return false;
    return true;
  };

  return items.filter((item) => {
    if (query) {
      const matchedQuery =
        item.fullName.toLowerCase().includes(query) ||
        item.phone.toLowerCase().includes(query) ||
        item.email.toLowerCase().includes(query);
      if (!matchedQuery) return false;
    }

    const joinedKey = toIstDateKey(item.createdAt);
    const dinedKeys = (item.orderDates || [])
      .map((d) => toIstDateKey(d))
      .filter(Boolean);
    if (dinedKeys.length === 0 && item.lastOrderAt) {
      const lastKey = toIstDateKey(item.lastOrderAt);
      if (lastKey) dinedKeys.push(lastKey);
    }

    if (period === 'all') {
      if (target === 'dined') {
        return dinedKeys.length > 0 || Number(item.orderCount || 0) > 0;
      }
      return true;
    }

    if (period === 'custom') {
      if (!fromKey && !toKey) {
        return target === 'dined'
          ? dinedKeys.length > 0 || Number(item.orderCount || 0) > 0
          : true;
      }
      if (target === 'dined') {
        return dinedKeys.some((k) => inRange(k, fromKey, toKey));
      }
      return inRange(joinedKey, fromKey, toKey);
    }

    const startKey = resolvePeriodStartKey(period, todayKey);
    if (target === 'dined') {
      return dinedKeys.some((k) => inRange(k, startKey, todayKey));
    }
    return inRange(joinedKey, startKey, todayKey);
  });
}


