import type { PlatformFeatureFlags, PlatformSettingsDto } from '../../lib/platform-settings';
import type { TenantCustomPlan } from '../../lib/plan-features';

export type AdminTabId =
  | 'overview'
  | 'shops'
  | 'plans'
  | 'website'
  | 'inbox'
  | 'broadcasts'
  | 'connect'
  | 'logs'
  | 'notes'
  | 'account';

export type AdminNoteColor = 'default' | 'amber' | 'emerald' | 'sky' | 'rose';

export interface AdminNoteRow {
  id: number;
  title: string;
  content: string;
  isPinned: boolean;
  color: AdminNoteColor;
  createdAt: string;
  updatedAt: string;
}

export interface QueuedTenantPlan {
  id: string;
  planId: number;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  durationDays: number;
  priceInr: number;
  startsAt: string;
  endsAt: string;
  addedAt: string;
  addedByEmail?: string;
  note?: string;
}

export interface AdminTenantRow {
  id: number;
  name: string;
  slug: string;
  email: string;
  phone: string;
  status: 'active' | 'trial' | 'suspended' | 'expired';
  planId: number | null;
  planName: string;
  planSyncEnabled?: boolean;
  isCustomPlan?: boolean;
  customPlan?: TenantCustomPlan | null;
  customPlans?: Record<string, TenantCustomPlan>;
  queuedPlans?: QueuedTenantPlan[];
  billingCycle: 'monthly' | 'yearly' | string;
  mrrInr: number;
  branchCount: number;
  userCount: number;
  customerCount?: number;
  orderCount: number;
  gmvInr: number;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string;
  tagline?: string;
  description?: string;
  logoUrl?: string;
  address?: string;
  gstin?: string;
  businessHours?: string;
  currency?: string;
  taxRatePercent?: number;
  serviceChargePercent?: number;
  deliveryChargeInr?: number;
  upiId?: string;
  taxInclusive?: boolean;
  onlineOrderingEnabled: boolean;
  featureOverrides: Partial<PlatformFeatureFlags>;
  trialEndsAt: string | null;
  subscriptionRenewsAt: string | null;
  createdAt: string;
}

export interface AdminPlanRow {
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
  tenantCount: number;
  activeCount: number;
  mrrInr: number;
}

export interface AdminTicketRow {
  id: number;
  tenantId: number;
  tenantName: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  createdByName: string;
  messagesJson: Array<{ sender: string; role: string; text: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface AdminLeadRow {
  id: number;
  referenceId: string;
  fullName: string;
  email: string;
  phone: string;
  restaurantName: string;
  outletsCount: string;
  topic: string;
  message: string;
  status: 'new' | 'contacted' | 'resolved' | string;
  createdAt: string;
}

export interface AdminAnnouncementRow {
  id: number;
  title: string;
  body: string;
  severity: 'info' | 'maintenance' | 'feature' | string;
  isActive: boolean;
  createdAt: string;
}

export interface AdminAuditLogRow {
  id: number;
  tenantId: number | null;
  tenantName?: string | null;
  actorUserId?: number | null;
  actorName?: string;
  actorEmail: string;
  actorRole: string;
  category?: string;
  severity?: string;
  action: string;
  entityType: string;
  entityId: string;
  amountInr?: number | null;
  ipAddress?: string;
  deviceLabel?: string;
  metaJson?: Record<string, unknown>;
  details: string;
  createdAt: string;
}

export interface AdminUserRow {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  tenantId: number | null;
  tenantName: string;
  tenantSlug: string;
  role: string;
  jobTitle: string;
  status: 'active' | 'on_leave' | 'inactive' | string;
  isPlatformAdmin: boolean;
  createdAt: string;
}

export interface AdminOverviewPayload {
  summary: {
    totalRestaurants: number;
    activeRestaurants: number;
    trialAccounts: number;
    suspendedAccounts: number;
    totalMrrInr: number;
    arrInr: number;
    totalPlatformOrders: number;
    totalGmvInr: number;
    totalUsers: number;
    totalBranches: number;
    openSupportTickets: number;
    newLeads: number;
  };
  tenants: AdminTenantRow[];
  plans: AdminPlanRow[];
  tickets: AdminTicketRow[];
  leads: AdminLeadRow[];
  announcements: AdminAnnouncementRow[];
  auditLogs: AdminAuditLogRow[];
  settings: PlatformSettingsDto;
}

export interface AdminAccountPayload {
  admin: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    phone: string;
    avatarUrl: string;
    tenantId: number | null;
    role: string;
    jobTitle: string;
    status: string;
    shiftSchedule: string;
    joiningDate: string;
    hasPassword: boolean;
    authMethod: string;
    createdAt: string;
  };
  homeTenant: {
    id: number;
    name: string;
    slug: string;
    status: string;
  } | null;
  platformAdmins: Array<{
    id: number;
    email: string;
    fullName: string;
    phone: string;
    role: string;
    jobTitle: string;
    status: string;
    isCurrentUser: boolean;
    createdAt: string;
  }>;
  recentActivity: Array<{
    id: number;
    action: string;
    entityType: string;
    details: string;
    ipAddress: string;
    deviceLabel: string;
    createdAt: string;
  }>;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export function formatShortDate(input?: string | null): string {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatCompactDateTime(input?: string | null): string {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDateInputValue(input?: string | null): string {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function statusTextClass(status: string): string {
  switch (status) {
    case 'active':
    case 'resolved':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'trial':
    case 'in_progress':
    case 'contacted':
    case 'new':
      return 'text-amber-700 dark:text-amber-400';
    case 'suspended':
    case 'expired':
    case 'inactive':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function capitalize(value: string): string {
  if (!value) return '';
  const clean = value.replace(/_/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function formatAuditAction(action: string): string {
  if (!action) return '';
  const clean = action.replace(/[_-]+/g, ' ').trim();
  return clean
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'AD').trim();
  const parts = source.split(/[\s.@_-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function AdminToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-slate-900 dark:bg-slate-100' : 'bg-slate-200 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-slate-900 transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}
