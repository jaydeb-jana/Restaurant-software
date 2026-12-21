export type AuditCategory =
  | 'billing'
  | 'orders'
  | 'inventory'
  | 'menu'
  | 'staff'
  | 'wallet'
  | 'auth'
  | 'settings'
  | 'platform'
  | 'support';

export type AuditSeverity = 'info' | 'medium' | 'high' | 'critical';

export interface AuditCategoryOption {
  value: AuditCategory;
  label: string;
}

export const AUDIT_CATEGORIES: AuditCategoryOption[] = [
  { value: 'billing', label: 'Cash & Billing' },
  { value: 'orders', label: 'Orders & Voids' },
  { value: 'inventory', label: 'Inventory & Wastage' },
  { value: 'menu', label: 'Menu & Prices' },
  { value: 'staff', label: 'Staff & Access' },
  { value: 'wallet', label: 'Customer Wallet' },
  { value: 'auth', label: 'Logins & Security' },
  { value: 'settings', label: 'UPI & Shop Settings' },
  { value: 'platform', label: 'Platform Admin' },
  { value: 'support', label: 'Support & Tickets' },
];

export const AUDIT_SEVERITIES: Array<{ value: AuditSeverity; label: string }> = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High Risk' },
  { value: 'medium', label: 'Medium' },
  { value: 'info', label: 'Normal' },
];

export const AUDIT_ROLES: Array<{ value: string; label: string }> = [
  { value: 'owner', label: 'Owner' },
  { value: 'manager', label: 'Manager' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'accountant', label: 'Accountant' },
  { value: 'chef', label: 'Chef' },
  { value: 'waiter', label: 'Waiter' },
  { value: 'inventory_manager', label: 'Inventory' },
  { value: 'staff', label: 'Staff' },
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'customer', label: 'Customer' },
  { value: 'system', label: 'System' },
];

export const WATCHLIST_ACTIONS = new Set<string>([
  'ORDER_DELETED',
  'ORDER_REFUNDED',
  'ORDER_CANCELLED',
  'ORDER_MODIFIED',
  'ORDER_ITEM_CANCELLED',
  'ORDER_DISCOUNT_APPLIED',
  'PAYMENT_DISCOUNT_APPLIED',
  'TABLE_TRANSFERRED',
  'MENU_ITEM_PRICE_CHANGED',
  'MENU_ITEM_DELETED',
  'STOCK_WASTAGE_LOGGED',
  'STOCK_ADJUSTED',
  'COUPON_CREATED',
  'COUPON_TOGGLED',
  'wallet_debit',
  'wallet_credit',
  'CUSTOMER_WALLET_ORDER_DEBIT',
  'team.member_deleted',
  'team.member_updated',
  'team.invite_created',
  'team.invite_revoked',
  'OWNER_PASSWORD_RESET',
  'SHOP_SETTINGS_UPDATED',
  'UPI_ID_CHANGED',
  'LOGIN_FAILED',
  'ADMIN_LOGIN_FAILED',
  'CUSTOMER_ACCOUNT_DELETED',
  'TENANT_STATUS_CHANGED',
  'PLATFORM_SETTINGS_UPDATED',
]);

export function classifyAuditAction(
  action: string,
  entityType = ''
): { category: AuditCategory; severity: AuditSeverity } {
  const act = (action || '').toUpperCase();
  const ent = (entityType || '').toLowerCase();

  // Critical anti-theft / destructive / security events
  if (
    act === 'ORDER_DELETED' ||
    act === 'ORDER_REFUNDED' ||
    act === 'UPI_ID_CHANGED' ||
    act === 'ADMIN_LOGIN_FAILED' ||
    act === 'TENANT_DELETED' ||
    act === 'PLAN_DELETED' ||
    act === 'CUSTOMER_ACCOUNT_DELETED'
  ) {
    const category: AuditCategory =
      act.includes('UPI')
        ? 'settings'
        : act.includes('LOGIN')
        ? 'auth'
        : act.includes('REFUND')
        ? 'billing'
        : act.includes('ORDER')
        ? 'orders'
        : act.includes('CUSTOMER')
        ? 'wallet'
        : 'platform';
    return { category, severity: 'critical' };
  }

  // High-risk financial / access / stock / void events
  if (
    act === 'ORDER_CANCELLED' ||
    act === 'ORDER_ITEM_CANCELLED' ||
    act === 'ORDER_DISCOUNT_APPLIED' ||
    act === 'PAYMENT_DISCOUNT_APPLIED' ||
    act === 'ORDER_MODIFIED' ||
    act === 'MENU_ITEM_PRICE_CHANGED' ||
    act === 'MENU_ITEM_DELETED' ||
    act === 'STOCK_WASTAGE_LOGGED' ||
    act === 'STOCK_ADJUSTED' ||
    act === 'LOGIN_FAILED' ||
    act === 'OWNER_PASSWORD_RESET' ||
    act === 'ADMIN_PASSWORD_CLAIMED' ||
    act === 'TEAM.MEMBER_DELETED' ||
    act === 'WALLET_DEBIT' ||
    act === 'WALLET_CREDIT' ||
    act === 'TENANT_STATUS_CHANGED' ||
    act === 'PLATFORM_SETTINGS_UPDATED'
  ) {
    const category: AuditCategory = act.includes('MENU')
      ? 'menu'
      : act.includes('STOCK')
      ? 'inventory'
      : act.includes('LOGIN') || act.includes('PASSWORD')
      ? 'auth'
      : act.includes('TEAM')
      ? 'staff'
      : act.includes('WALLET')
      ? 'wallet'
      : act.includes('DISCOUNT') || act.includes('PAYMENT')
      ? 'billing'
      : act.includes('ORDER')
      ? 'orders'
      : 'platform';
    return { category, severity: 'high' };
  }

  // Medium operational events
  if (
    act === 'PAYMENT_RECORDED' ||
    act === 'TABLE_TRANSFERRED' ||
    act === 'SHOP_SETTINGS_UPDATED' ||
    act === 'COUPON_CREATED' ||
    act === 'COUPON_TOGGLED' ||
    act === 'TEAM.MEMBER_UPDATED' ||
    act === 'TEAM.INVITE_CREATED' ||
    act === 'TEAM.INVITE_REVOKED' ||
    act === 'TEAM.INVITE_ACCEPTED' ||
    act === 'PASSWORD_RESET_OTP' ||
    act === 'ADMIN_LOGIN_SUCCESS' ||
    act === 'USER_UPDATED' ||
    act === 'PLAN_UPDATED' ||
    act === 'PLAN_CREATED' ||
    act === 'TENANT_CREATED' ||
    act === 'TENANT_UPDATED' ||
    act === 'CUSTOMER_WALLET_ORDER_DEBIT' ||
    act.startsWith('WHATSAPP_')
  ) {
    const category: AuditCategory =
      act.includes('PAYMENT')
        ? 'billing'
        : act.includes('ORDER') || act.includes('TABLE')
        ? 'orders'
        : act.includes('COUPON')
        ? 'menu'
        : act.includes('SETTINGS')
        ? 'settings'
        : act.includes('TEAM')
        ? 'staff'
        : act.includes('LOGIN') || act.includes('PASSWORD')
        ? 'auth'
        : act.includes('WALLET')
        ? 'wallet'
        : 'platform';
    return { category, severity: 'medium' };
  }

  // Fallback categorization for normal info logs
  if (ent.includes('order') || act.includes('ORDER')) return { category: 'orders', severity: 'info' };
  if (ent.includes('payment') || act.includes('PAYMENT')) return { category: 'billing', severity: 'info' };
  if (ent.includes('inventory') || act.includes('STOCK')) return { category: 'inventory', severity: 'info' };
  if (ent.includes('menu') || act.includes('MENU')) return { category: 'menu', severity: 'info' };
  if (ent.includes('user') || ent.includes('team') || act.includes('TEAM')) return { category: 'staff', severity: 'info' };
  if (ent.includes('customer') || act.includes('WALLET')) return { category: 'wallet', severity: 'info' };
  if (ent.includes('ticket') || ent.includes('complaint') || ent.includes('lead') || act.includes('TICKET')) {
    return { category: 'support', severity: 'info' };
  }
  if (act.includes('LOGIN') || act.includes('AUTH') || act.includes('PASSWORD')) {
    return { category: 'auth', severity: 'info' };
  }
  return { category: 'platform', severity: 'info' };
}

export function formatAuditCategoryLabel(category: string): string {
  return AUDIT_CATEGORIES.find((c) => c.value === category)?.label || category;
}

export function formatAuditSeverityLabel(severity: string): string {
  switch (severity) {
    case 'critical':
      return 'Critical';
    case 'high':
      return 'High Risk';
    case 'medium':
      return 'Medium';
    default:
      return 'Normal';
  }
}

export function formatAuditHourShort(hour: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${period}`;
}

export function formatAuditHourRange(hour: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${period} – ${h12}:59 ${period}`;
}

export function formatAuditHourAxisLabel(hour: number): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h > 12 ? `${h - 12}p` : `${h}a`;
}

export function formatAuditActionLabel(action: string): string {
  const raw = String(action || '').trim();
  if (!raw) return 'Event';
  return raw
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export interface ClientDeviceInfo {
  model?: string;
  os?: string;
  browser?: string;
  type?: string;
  screen?: string;
  viewport?: string;
  arch?: string;
  cores?: number;
  memoryGb?: number;
  network?: string;
  lang?: string;
  tz?: string;
  mode?: string;
  touch?: boolean;
}

export function parseCompactDeviceLabel(
  userAgent?: string | null,
  hints?: Partial<ClientDeviceInfo>
): string {
  const hintModel =
    hints?.model && hints.model.trim().toUpperCase() !== 'K' ? hints.model.trim() : '';
  const hintOs = hints?.os?.trim() || '';
  const hintBrowser = hints?.browser?.trim() || '';

  let browser = hintBrowser;
  let os = hintOs;
  let model = hintModel;

  if (userAgent) {
    const ua = userAgent;
    const lower = ua.toLowerCase();

    if (!browser) {
      const edge = ua.match(/EdgA?\/([\d]+)/i);
      const opr = ua.match(/OPR\/([\d]+)/i);
      const samsung = ua.match(/SamsungBrowser\/([\d]+)/i);
      const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d]+)/i);
      const chrome = ua.match(/(?:Chrome|CriOS)\/([\d]+)/i);
      const safari = ua.match(/Version\/([\d]+).*Safari\//i);

      if (edge) browser = `Edge ${edge[1]}`;
      else if (opr) browser = `Opera ${opr[1]}`;
      else if (samsung) browser = `Samsung ${samsung[1]}`;
      else if (firefox) browser = `Firefox ${firefox[1]}`;
      else if (chrome) browser = `Chrome ${chrome[1]}`;
      else if (safari) browser = `Safari ${safari[1]}`;
      else browser = 'App';
    }

    if (!os) {
      if (lower.includes('iphone')) {
        const m = ua.match(/OS ([\d_]+) like Mac OS X/i);
        os = m ? `iOS ${m[1].replace(/_/g, '.').split('.')[0]}` : 'iOS';
      } else if (lower.includes('ipad')) {
        const m = ua.match(/OS ([\d_]+) like Mac OS X/i);
        os = m ? `iPadOS ${m[1].replace(/_/g, '.').split('.')[0]}` : 'iPadOS';
      } else if (lower.includes('android')) {
        const m = ua.match(/Android ([\d.]+)/i);
        os = m ? `Android ${m[1]}` : 'Android';
      } else if (lower.includes('windows')) {
        os = 'Windows';
      } else if (lower.includes('mac os')) {
        os = 'macOS';
      } else if (lower.includes('cros')) {
        os = 'ChromeOS';
      } else if (lower.includes('linux')) {
        os = 'Linux';
      }
    }

    if (!model) {
      if (lower.includes('iphone')) model = 'iPhone';
      else if (lower.includes('ipad')) model = 'iPad';
      else if (lower.includes('android')) {
        const m = ua.match(/Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i);
        const candidate = m ? m[1].trim() : '';
        if (candidate && candidate.toUpperCase() !== 'K' && candidate.length > 1) {
          model = candidate.replace(/^wv\b/i, '').trim().slice(0, 40);
        }
      } else if (lower.includes('windows')) model = 'Windows PC';
      else if (lower.includes('mac os')) model = 'Mac';
      else if (lower.includes('cros')) model = 'Chromebook';
    }
  }

  const parts = [model, os, browser].filter(Boolean);
  return parts.join(' · ').slice(0, 96);
}

