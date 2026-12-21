export type BroadcastType =
  | 'info'
  | 'feature'
  | 'maintenance'
  | 'offer'
  | 'payment'
  | 'alert'
  | 'update'
  | 'welcome';

export type BroadcastChannel = 'in_app' | 'whatsapp' | 'email';

export type BroadcastAudience =
  | 'all'
  | 'active'
  | 'with_plan'
  | 'no_plan'
  | 'plan_expiring_3d'
  | 'plan_expiring_7d'
  | 'plan_expired_today'
  | 'plan_expired_3d'
  | 'plan_expired_7d_plus'
  | 'new_plan_subscribed'
  | 'new_shops_7d'
  | 'suspended'
  | 'selected';

export type BroadcastCampaignStatus = 'scheduled' | 'draft' | 'published';

export function formatTimeRemaining(targetIsoOrDate?: string | Date | null, nowMs: number = Date.now()): string {
  if (!targetIsoOrDate) return '';
  const targetMs = targetIsoOrDate instanceof Date ? targetIsoOrDate.getTime() : new Date(targetIsoOrDate).getTime();
  if (Number.isNaN(targetMs)) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'Publishing now';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hr' : 'hrs'}`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} min`);
  return parts.join(' ');
}

export type BroadcastDeliveryStatus = 'queued' | 'sent' | 'read' | 'skipped' | 'failed';

export const BROADCAST_TYPES: Array<{ value: BroadcastType; label: string }> = [
  { value: 'info', label: 'Info / General' },
  { value: 'feature', label: 'New Feature' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'offer', label: 'Offer / Promotion' },
  { value: 'payment', label: 'Payment Reminder' },
  { value: 'alert', label: 'Urgent Alert' },
  { value: 'update', label: 'System Update' },
  { value: 'welcome', label: 'Welcome / Onboarding' },
];

export const BROADCAST_CHANNELS: Array<{
  value: BroadcastChannel;
  label: string;
  description: string;
}> = [
  {
    value: 'in_app',
    label: 'In-App Notification',
    description: 'Delivered live inside every shop dashboard',
  },
  {
    value: 'whatsapp',
    label: 'WhatsApp',
    description: 'Personalized message with one-click wa.me send',
  },
  {
    value: 'email',
    label: 'Email',
    description: 'Personalized email with mailto & copy actions',
  },
];

export const BROADCAST_AUDIENCES: Array<{ value: BroadcastAudience; label: string }> = [
  { value: 'all', label: 'All Shops' },
  { value: 'active', label: 'Active Shops' },
  { value: 'with_plan', label: 'With Plan' },
  { value: 'no_plan', label: 'No Plan' },
  { value: 'plan_expiring_3d', label: 'Plan Ending in 3 Days' },
  { value: 'plan_expiring_7d', label: 'Plan Ending in 7 Days' },
  { value: 'plan_expired_today', label: 'Plan Expired Today' },
  { value: 'plan_expired_3d', label: '3 Days After Plan Expiry' },
  { value: 'plan_expired_7d_plus', label: 'Expired 7+ Days Ago' },
  { value: 'new_plan_subscribed', label: 'New Plan Subscribed (Last 7 Days)' },
  { value: 'new_shops_7d', label: 'New Shops Joined (Last 7 Days)' },
  { value: 'suspended', label: 'Suspended Shops' },
  { value: 'selected', label: 'Selected Shops' },
];

export const BROADCAST_VARIABLES: Array<{
  token: string;
  label: string;
  description: string;
}> = [
  { token: '{{owner_name}}', label: 'Owner Name', description: 'Shop owner full name' },
  { token: '{{shop_name}}', label: 'Shop Name', description: 'Restaurant / shop name' },
  { token: '{{email}}', label: 'Email', description: 'Owner or business email' },
  { token: '{{phone}}', label: 'Phone', description: 'Owner or business mobile' },
  { token: '{{balance}}', label: 'Balance', description: 'Current plan amount / due balance' },
  { token: '{{plan_name}}', label: 'Plan', description: 'Assigned plan or No Plan' },
  { token: '{{expiry_date}}', label: 'Expiry Date', description: 'Plan renewal or end date' },
  { token: '{{status}}', label: 'Status', description: 'Active, No Plan, or Suspended' },
  { token: '{{orders_count}}', label: 'Orders', description: 'Total orders placed' },
  { token: '{{gmv}}', label: 'Total Sales', description: 'Cumulative shop GMV' },
  { token: '{{date}}', label: 'Date', description: 'Today’s date' },
];

export interface BroadcastAudienceTenantInput {
  id: number;
  status: string;
  planId: number | null;
  billingCycle?: string | null;
  mrrInr: number;
  trialEndsAt?: string | Date | null;
  subscriptionRenewsAt?: string | Date | null;
  createdAt?: string | Date | null;
}

const DAY_MS = 86_400_000;

function toTimeMs(value?: string | Date | null): number | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  const t = d.getTime();
  return Number.isNaN(t) ? null : t;
}

export function getTenantPlanEndDateMs(t: BroadcastAudienceTenantInput): number | null {
  return toTimeMs(t.subscriptionRenewsAt) ?? toTimeMs(t.trialEndsAt);
}

export function matchesBroadcastAudience(
  t: BroadcastAudienceTenantInput,
  audienceType: BroadcastAudience | string,
  targetIds?: Set<number> | number[],
  nowMs: number = Date.now()
): boolean {
  const hasPaidPlan = t.status === 'active' && Boolean(t.planId) && t.mrrInr > 0;
  const endMs = getTenantPlanEndDateMs(t);
  const diffDays = endMs !== null ? (endMs - nowMs) / DAY_MS : null;
  const createdMs = toTimeMs(t.createdAt);
  const ageDays = createdMs !== null ? (nowMs - createdMs) / DAY_MS : null;

  switch (audienceType) {
    case 'active':
      return t.status === 'active';
    case 'suspended':
      return t.status === 'suspended';
    case 'with_plan':
      return hasPaidPlan;
    case 'no_plan':
      return !hasPaidPlan;
    case 'plan_expiring_3d':
      return diffDays !== null && diffDays > 0 && diffDays <= 3.5;
    case 'plan_expiring_7d':
      return diffDays !== null && diffDays > 0 && diffDays <= 7.5;
    case 'plan_expired_today':
      return diffDays !== null && diffDays > -1 && diffDays <= 0;
    case 'plan_expired_3d':
      return diffDays !== null && diffDays >= -4.5 && diffDays <= -1;
    case 'plan_expired_7d_plus':
      return (diffDays !== null && diffDays <= -7) || (t.status === 'expired' && (diffDays === null || diffDays <= -4.5));
    case 'new_plan_subscribed': {
      if (!hasPaidPlan) return false;
      if (ageDays !== null && ageDays <= 7) return true;
      if (diffDays !== null) {
        if (t.billingCycle === 'yearly') return diffDays >= 358 && diffDays <= 367;
        return diffDays >= 23 && diffDays <= 32;
      }
      return false;
    }
    case 'new_shops_7d':
      return ageDays !== null && ageDays <= 7;
    case 'selected': {
      if (!targetIds) return false;
      return targetIds instanceof Set ? targetIds.has(t.id) : targetIds.includes(t.id);
    }
    case 'all':
    default:
      return true;
  }
}

export interface BroadcastTemplateContext {
  ownerName?: string | null;
  shopName?: string | null;
  email?: string | null;
  phone?: string | null;
  balanceInr?: number | null;
  planName?: string | null;
  expiryDate?: string | Date | null;
  status?: string | null;
  orderCount?: number | null;
  gmvInr?: number | null;
  dateLabel?: string | null;
}

function formatInrSimple(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export function renderBroadcastTemplate(
  template: string,
  ctx: BroadcastTemplateContext
): string {
  const safeStatus =
    ctx.status === 'trial' || ctx.status === 'expired'
      ? 'No Plan'
      : ctx.status
      ? ctx.status.charAt(0).toUpperCase() + ctx.status.slice(1).replace(/_/g, ' ')
      : '—';

  const today =
    ctx.dateLabel ||
    new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const expiryMs = toTimeMs(ctx.expiryDate);
  const expiryLabel = expiryMs
    ? new Date(expiryMs).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  const replacements: Record<string, string> = {
    owner_name: (ctx.ownerName || 'Owner').trim() || 'Owner',
    shop_name: (ctx.shopName || 'Your Shop').trim() || 'Your Shop',
    email: (ctx.email || '').trim() || '—',
    phone: (ctx.phone || '').trim() || '—',
    balance: formatInrSimple(Number(ctx.balanceInr || 0)),
    plan_name: (ctx.planName || 'No Plan').trim() || 'No Plan',
    expiry_date: expiryLabel,
    status: safeStatus,
    orders_count: String(Number(ctx.orderCount || 0).toLocaleString('en-IN')),
    gmv: formatInrSimple(Number(ctx.gmvInr || 0)),
    date: today,
  };

  return String(template || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => {
    const normalized = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(replacements, normalized)
      ? replacements[normalized]
      : match;
  });
}

export function formatBroadcastTypeLabel(type: string): string {
  return BROADCAST_TYPES.find((t) => t.value === type)?.label || type;
}

export function formatBroadcastAudienceLabel(audience: string): string {
  return BROADCAST_AUDIENCES.find((a) => a.value === audience)?.label || audience;
}

export function formatBroadcastChannelLabel(channel: string): string {
  if (channel === 'in_app') return 'In-App';
  if (channel === 'whatsapp') return 'WhatsApp';
  if (channel === 'email') return 'Email';
  return channel;
}

export function buildWhatsAppHref(phone: string, text: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export type AutoBroadcastTriggerKey =
  | 'new_account_created'
  | 'new_plan_subscribed'
  | 'plan_expiring_7d'
  | 'plan_expiring_3d'
  | 'plan_expired_today'
  | 'plan_expired_3d'
  | 'plan_expired_7d_plus';

export type AutoBroadcastTriggerMode = 'event' | 'schedule';

export interface AutoBroadcastRuleDefinition {
  triggerKey: AutoBroadcastTriggerKey;
  mode: AutoBroadcastTriggerMode;
  name: string;
  description: string;
  defaultType: BroadcastType;
  defaultChannels: BroadcastChannel[];
  defaultTitleTemplate: string;
  defaultBodyTemplate: string;
  sortOrder: number;
}

export const AUTO_BROADCAST_DEFAULT_RULES: AutoBroadcastRuleDefinition[] = [
  {
    triggerKey: 'new_account_created',
    mode: 'event',
    name: 'New Account Created',
    description: 'Sent automatically when a new shop account registers or is created.',
    defaultType: 'welcome',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Welcome to RestoCraft, {{shop_name}}!',
    defaultBodyTemplate:
      'Hi {{owner_name}}, welcome aboard! Your restaurant account {{shop_name}} ({{email}}) is ready. Set up your menu, tables, and QR ordering to start accepting orders right away.',
    sortOrder: 1,
  },
  {
    triggerKey: 'new_plan_subscribed',
    mode: 'event',
    name: 'New Plan Subscribed',
    description: 'Sent automatically when a shop activates or upgrades to a paid plan.',
    defaultType: 'feature',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Plan activated for {{shop_name}}',
    defaultBodyTemplate:
      'Hi {{owner_name}}, thank you for subscribing! Your {{plan_name}} plan ({{balance}}) is now active for {{shop_name}}. Valid until {{expiry_date}}.',
    sortOrder: 2,
  },
  {
    triggerKey: 'plan_expiring_7d',
    mode: 'schedule',
    name: '7 Days Before Plan Expiry',
    description: 'Sent once when a shop plan is ending within 7 days.',
    defaultType: 'payment',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Your plan expires in 7 days — {{shop_name}}',
    defaultBodyTemplate:
      'Hi {{owner_name}}, your {{plan_name}} plan for {{shop_name}} will expire on {{expiry_date}}. Please renew in advance to avoid any service interruption.',
    sortOrder: 3,
  },
  {
    triggerKey: 'plan_expiring_3d',
    mode: 'schedule',
    name: '3 Days Before Plan Expiry',
    description: 'Sent once when a shop plan is ending within 3 days.',
    defaultType: 'payment',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Reminder: Plan ends in 3 days — {{shop_name}}',
    defaultBodyTemplate:
      'Hi {{owner_name}}, only 3 days remain on your {{plan_name}} plan for {{shop_name}} (expires {{expiry_date}}). Renew now to keep all features running smoothly.',
    sortOrder: 4,
  },
  {
    triggerKey: 'plan_expired_today',
    mode: 'schedule',
    name: 'Plan Expired Today',
    description: 'Sent once on the day a shop plan expires.',
    defaultType: 'alert',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Plan expired today — {{shop_name}}',
    defaultBodyTemplate:
      'Hi {{owner_name}}, your {{plan_name}} plan for {{shop_name}} has expired today ({{expiry_date}}). Renew your subscription to restore uninterrupted access.',
    sortOrder: 5,
  },
  {
    triggerKey: 'plan_expired_3d',
    mode: 'schedule',
    name: '3 Days After Plan Expiry',
    description: 'Sent once when a shop plan expired 3 days ago.',
    defaultType: 'payment',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'Renew {{shop_name}} to continue using RestoCraft',
    defaultBodyTemplate:
      'Hi {{owner_name}}, it has been 3 days since your plan for {{shop_name}} expired ({{expiry_date}}). Reactivate your plan anytime to pick up right where you left off.',
    sortOrder: 6,
  },
  {
    triggerKey: 'plan_expired_7d_plus',
    mode: 'schedule',
    name: 'Expired 7+ Days Ago',
    description: 'Sent once for shops whose plan expired 7 or more days ago.',
    defaultType: 'offer',
    defaultChannels: ['in_app'],
    defaultTitleTemplate: 'We miss you at {{shop_name}} — reactivate anytime',
    defaultBodyTemplate:
      'Hi {{owner_name}}, your {{shop_name}} account has been without an active plan since {{expiry_date}}. All your restaurant data is safe — renew whenever you are ready.',
    sortOrder: 7,
  },
];

export function getAutoBroadcastRuleMeta(triggerKey: string): AutoBroadcastRuleDefinition | undefined {
  return AUTO_BROADCAST_DEFAULT_RULES.find((r) => r.triggerKey === triggerKey);
}

