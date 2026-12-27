export type TeamRoleId = 'owner' | 'manager' | 'cashier' | 'chef' | 'waiter' | 'staff';
export type AssignableTeamRoleId = Exclude<TeamRoleId, 'owner'>;

export type PermissionKey =
  | 'orders:place'
  | 'orders:accept'
  | 'orders:cancel'
  | 'kitchen:cook'
  | 'menu:availability'
  | 'menu:manage'
  | 'waiter:serve'
  | 'tables:clean'
  | 'guest:calls'
  | 'tables:view'
  | 'tables:manage'
  | 'payments:collect'
  | 'payments:refund'
  | 'crm:manage'
  | 'website:manage'
  | 'team:manage'
  | 'whatsapp:manage'
  | 'analytics:view';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  group: 'Orders & Floor' | 'Kitchen & Menu' | 'Billing & Guests' | 'Workspace';
}

export const CUSTOM_PERMISSIONS_SENTINEL = '__custom__';

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  {
    key: 'orders:place',
    label: 'Place new orders',
    description: 'Create new dine-in, table, and takeaway orders.',
    group: 'Orders & Floor',
  },
  {
    key: 'orders:accept',
    label: 'Accept incoming orders',
    description: 'Approve new QR or online orders and send them to the kitchen.',
    group: 'Orders & Floor',
  },
  {
    key: 'orders:cancel',
    label: 'Reject / Cancel orders',
    description: 'Reject new orders, cancel active orders, or block spam orders.',
    group: 'Orders & Floor',
  },
  {
    key: 'waiter:serve',
    label: 'Serve food & pickups',
    description: 'Get kitchen-ready alerts and deliver food to tables.',
    group: 'Orders & Floor',
  },
  {
    key: 'tables:clean',
    label: 'Table cleaning',
    description: 'Handle table cleaning tasks and mark tables ready.',
    group: 'Orders & Floor',
  },
  {
    key: 'guest:calls',
    label: 'Guest call assistance',
    description: 'Respond when seated guests call for help.',
    group: 'Orders & Floor',
  },
  {
    key: 'tables:view',
    label: 'View floor & seat guests',
    description: 'See table status, seat guests, and move orders between tables.',
    group: 'Orders & Floor',
  },
  {
    key: 'tables:manage',
    label: 'Edit tables & floor setup',
    description: 'Add, edit, or delete dining tables, seat counts, and floor areas.',
    group: 'Orders & Floor',
  },
  {
    key: 'kitchen:cook',
    label: 'Kitchen cooking (KDS)',
    description: 'Prepare and cook orders approved for the kitchen.',
    group: 'Kitchen & Menu',
  },
  {
    key: 'menu:availability',
    label: 'Dish availability',
    description: 'Mark menu items as available or out of stock.',
    group: 'Kitchen & Menu',
  },
  {
    key: 'menu:manage',
    label: 'Manage menu',
    description: 'Add, edit, or delete menu items and categories.',
    group: 'Kitchen & Menu',
  },
  {
    key: 'payments:collect',
    label: 'Collect payments & bills',
    description: 'Take cash, UPI, card, or wallet payments and print customer bills.',
    group: 'Billing & Guests',
  },
  {
    key: 'payments:refund',
    label: 'Refunds, discounts & void bills',
    description: 'Give discounts, refund paid orders, or void/delete bills.',
    group: 'Billing & Guests',
  },
  {
    key: 'crm:manage',
    label: 'Customers & CRM',
    description: 'View customer profiles, wallets, loyalty, and complaints.',
    group: 'Billing & Guests',
  },
  {
    key: 'whatsapp:manage',
    label: 'Integrations & gateways',
    description: 'Manage WhatsApp messaging and payment gateways (Razorpay & Pay0 UPI).',
    group: 'Billing & Guests',
  },
  {
    key: 'team:manage',
    label: 'Manage staff & roles',
    description: 'Add, edit, and remove staff (cannot change the Owner).',
    group: 'Workspace',
  },
  {
    key: 'website:manage',
    label: 'Website & gallery',
    description: 'Manage the public website link, photos, gallery, and SEO.',
    group: 'Workspace',
  },
  {
    key: 'analytics:view',
    label: 'Dashboard & insights',
    description: 'View dashboard summaries and reports.',
    group: 'Workspace',
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);
const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

export const PERMISSION_GROUPS: Array<PermissionDefinition['group']> = [
  'Orders & Floor',
  'Kitchen & Menu',
  'Billing & Guests',
  'Workspace',
];

export interface TeamRoleMeta {
  id: TeamRoleId;
  label: string;
  shortLabel: string;
  description: string;
  accessSummary: string;
  allowedRoutes: string[];
  defaultPermissions: PermissionKey[];
  badgeClass: string;
  sortOrder: number;
}

export const TEAM_ROLES: TeamRoleMeta[] = [
  {
    id: 'owner',
    label: 'Owner',
    shortLabel: 'Owner',
    description:
      'Full access to everything — business details, billing plan, website, ownership controls, team, menu, orders, kitchen, payments, and operations.',
    accessSummary: 'Full Control · Everything',
    allowedRoutes: [
      '/',
      '/dashboard',
      '/pos',
      '/orders',
      '/kds',
      '/waiter',
      '/tables',
      '/menu',
      '/crm',
      '/analytics',
      '/whatsapp',
      '/integrations',
      '/ai-advisor',
      '/website',
      '/settings',
      '/plan',
    ],
    defaultPermissions: [...ALL_PERMISSION_KEYS],
    badgeClass:
      'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    sortOrder: 0,
  },
  {
    id: 'manager',
    label: 'Manager',
    shortLabel: 'Manager',
    description:
      'Can do everything except update business details or change the Owner. Adds staff and menus, takes and approves orders, manages kitchen, tables, and collects payments.',
    accessSummary: 'All Operations · No Business or Owner Changes',
    allowedRoutes: [
      '/',
      '/dashboard',
      '/pos',
      '/orders',
      '/kds',
      '/waiter',
      '/tables',
      '/menu',
      '/crm',
      '/analytics',
      '/whatsapp',
      '/integrations',
      '/ai-advisor',
      '/website',
      '/settings',
    ],
    defaultPermissions: [...ALL_PERMISSION_KEYS],
    badgeClass:
      'bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    sortOrder: 1,
  },
  {
    id: 'cashier',
    label: 'Cashier',
    shortLabel: 'Cashier',
    description:
      'Takes new orders, handles POS billing, collects payments, issues receipts, and manages tables and customers.',
    accessSummary: 'Take Orders · Payments · POS',
    allowedRoutes: ['/', '/dashboard', '/pos', '/orders', '/tables', '/crm'],
    defaultPermissions: [
      'orders:place',
      'orders:accept',
      'tables:view',
      'payments:collect',
      'crm:manage',
      'analytics:view',
    ],
    badgeClass:
      'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    sortOrder: 2,
  },
  {
    id: 'chef',
    label: 'Chef',
    shortLabel: 'Chef',
    description:
      'Prepares and cooks dishes after orders are approved for the kitchen (KDS), and updates dish availability.',
    accessSummary: 'Kitchen Cooking · Dish Availability',
    allowedRoutes: ['/kds', '/menu'],
    defaultPermissions: ['kitchen:cook', 'menu:availability'],
    badgeClass:
      'bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
    sortOrder: 3,
  },
  {
    id: 'waiter',
    label: 'Waiter',
    shortLabel: 'Waiter',
    description:
      'Places new orders, receives kitchen pickup alerts, delivers food to tables, and collects payments.',
    accessSummary: 'Place Orders · Serve Food · Payments',
    allowedRoutes: ['/waiter', '/tables', '/pos', '/orders'],
    defaultPermissions: ['orders:place', 'waiter:serve', 'tables:view', 'payments:collect'],
    badgeClass:
      'bg-violet-100 text-violet-900 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
    sortOrder: 4,
  },
  {
    id: 'staff',
    label: 'Staff',
    shortLabel: 'Staff',
    description:
      'Handles table cleaning, keeps the dining floor ready, and responds when customers call for assistance.',
    accessSummary: 'Cleaning · Guest Calls',
    allowedRoutes: ['/waiter', '/tables'],
    defaultPermissions: ['tables:clean', 'guest:calls'],
    badgeClass:
      'bg-stone-100 text-stone-800 border-stone-200 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-700',
    sortOrder: 5,
  },
];

const ROLE_MAP = new Map<string, TeamRoleMeta>(TEAM_ROLES.map((r) => [r.id, r]));

export const VALID_TEAM_ROLE_IDS: TeamRoleId[] = TEAM_ROLES.map((r) => r.id);
export const ASSIGNABLE_TEAM_ROLE_IDS: AssignableTeamRoleId[] = [
  'manager',
  'cashier',
  'chef',
  'waiter',
  'staff',
];

export function normalizeRoleId(role: string | undefined | null): TeamRoleId {
  const lower = (role || '').trim().toLowerCase();
  if (ROLE_MAP.has(lower)) return lower as TeamRoleId;
  if (lower === 'super_admin') return 'owner';
  if (lower === 'cleaner' || lower === 'delivery' || lower === 'accountant' || lower === 'inventory_manager') {
    return 'staff';
  }
  return 'staff';
}

export function getRoleMeta(role: string | undefined | null): TeamRoleMeta {
  return ROLE_MAP.get(normalizeRoleId(role)) || TEAM_ROLES[TEAM_ROLES.length - 1];
}

export function getDefaultPermissionsForRole(role: string | undefined | null): PermissionKey[] {
  const meta = getRoleMeta(role);
  return [...meta.defaultPermissions];
}

export function sanitizePermissionList(input: unknown): PermissionKey[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<PermissionKey>();
  for (const item of input) {
    if (typeof item === 'string' && VALID_PERMISSION_SET.has(item)) {
      seen.add(item as PermissionKey);
    }
  }
  return ALL_PERMISSION_KEYS.filter((k) => seen.has(k));
}

/**
 * Resolves effective permissions for a user.
 * - Owner / super_admin always hold every permission.
 * - If stored permissions include valid PermissionKeys or the __custom__ sentinel,
 *   that exact list is respected (allowing both extra grants and revoked defaults).
 * - Legacy records (empty or old "<role>:operate" strings) fall back to role defaults.
 */
export function resolveEffectivePermissions(
  role: string | undefined | null,
  storedPermissions?: string[] | null
): PermissionKey[] {
  const lower = (role || '').trim().toLowerCase();
  if (lower === 'super_admin' || lower === 'owner') {
    return [...ALL_PERMISSION_KEYS];
  }

  if (Array.isArray(storedPermissions)) {
    if (storedPermissions.includes('*')) {
      return [...ALL_PERMISSION_KEYS];
    }
    const hasCustomSentinel = storedPermissions.includes(CUSTOM_PERMISSIONS_SENTINEL);
    const recognized = sanitizePermissionList(storedPermissions);
    if (hasCustomSentinel || recognized.length > 0) {
      return recognized;
    }
  }

  return getDefaultPermissionsForRole(role);
}

/**
 * Encodes a user-chosen permission array for PostgreSQL storage.
 * Adds __custom__ sentinel so even an intentionally empty permission list persists cleanly.
 */
export function serializeCustomPermissions(permissions: string[]): string[] {
  const clean = sanitizePermissionList(permissions);
  return [CUSTOM_PERMISSIONS_SENTINEL, ...clean];
}

export function hasCustomPermissionsOverride(
  role: string | undefined | null,
  storedPermissions?: string[] | null
): boolean {
  const lower = (role || '').trim().toLowerCase();
  if (lower === 'super_admin' || lower === 'owner') return false;
  const effective = resolveEffectivePermissions(role, storedPermissions);
  const defaults = getDefaultPermissionsForRole(role);
  if (effective.length !== defaults.length) return true;
  const defaultSet = new Set(defaults);
  return effective.some((p) => !defaultSet.has(p));
}

export function userHasPermission(
  role: string | undefined | null,
  permissions: string[] | null | undefined,
  permission: PermissionKey
): boolean {
  const lower = (role || '').trim().toLowerCase();
  if (lower === 'super_admin' || lower === 'owner') return true;
  const effective = resolveEffectivePermissions(role, permissions);
  return effective.includes(permission);
}

export function userHasAnyPermission(
  role: string | undefined | null,
  permissions: string[] | null | undefined,
  required: PermissionKey[]
): boolean {
  const lower = (role || '').trim().toLowerCase();
  if (lower === 'super_admin' || lower === 'owner') return true;
  const effective = new Set(resolveEffectivePermissions(role, permissions));
  return required.some((p) => effective.has(p));
}

export function getRoleDefaultJobTitle(role: TeamRoleId): string {
  switch (role) {
    case 'owner':
      return 'Restaurant Owner';
    case 'manager':
      return 'Restaurant Manager';
    case 'cashier':
      return 'POS Cashier';
    case 'chef':
      return 'Kitchen Chef';
    case 'waiter':
      return 'Floor Waiter';
    case 'staff':
    default:
      return 'Restaurant Staff';
  }
}

export function canAccessRoute(
  role: string | undefined | null,
  pathname: string,
  permissions?: string[] | null
): boolean {
  const normalized = (role || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') return true;

  // Normalize pathname matching (supports nested subpaths like /settings/team)
  const cleanPath = pathname.split('?')[0];
  const matches = (base: string) => cleanPath === base || (base !== '/' && cleanPath.startsWith(`${base}/`));

  // Billing plan & subscription ownership controls are strictly Owner-only
  if (matches('/plan')) {
    return false;
  }

  // If explicit custom permissions are supplied, evaluate routes dynamically from effective permissions
  const effective = resolveEffectivePermissions(normalized, permissions);
  const permSet = new Set<PermissionKey>(effective);

  if (cleanPath === '/' || matches('/dashboard')) {
    return permSet.has('analytics:view');
  }
  if (matches('/pos')) {
    return permSet.has('orders:place') || permSet.has('orders:accept') || permSet.has('payments:collect');
  }
  if (matches('/orders')) {
    return (
      permSet.has('orders:accept') ||
      permSet.has('orders:place') ||
      permSet.has('orders:cancel') ||
      permSet.has('payments:collect') ||
      permSet.has('payments:refund')
    );
  }
  if (matches('/kds')) {
    return permSet.has('kitchen:cook');
  }
  if (matches('/waiter')) {
    return permSet.has('waiter:serve') || permSet.has('tables:clean') || permSet.has('guest:calls');
  }
  if (matches('/tables')) {
    return (
      permSet.has('tables:view') ||
      permSet.has('tables:manage') ||
      permSet.has('tables:clean') ||
      permSet.has('guest:calls') ||
      permSet.has('waiter:serve') ||
      permSet.has('orders:place') ||
      permSet.has('orders:accept')
    );
  }
  if (matches('/menu')) {
    return permSet.has('menu:manage') || permSet.has('menu:availability');
  }
  if (matches('/crm')) {
    return permSet.has('crm:manage');
  }
  if (matches('/whatsapp') || matches('/integrations')) {
    return permSet.has('whatsapp:manage');
  }
  if (matches('/ai-advisor') || matches('/analytics')) {
    return permSet.has('analytics:view');
  }
  if (matches('/website')) {
    return permSet.has('website:manage');
  }
  if (matches('/settings')) {
    return permSet.has('team:manage');
  }

  const meta = getRoleMeta(normalized);
  return meta.allowedRoutes.some((route) => matches(route));
}

export function getDefaultRouteForRole(
  role: string | undefined | null,
  permissions?: string[] | null
): string {
  const normalized = (role || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') return '/';
  const meta = getRoleMeta(normalized);
  const candidateOrder = [
    ...meta.allowedRoutes,
    '/',
    '/pos',
    '/orders',
    '/kds',
    '/waiter',
    '/tables',
    '/menu',
    '/crm',
    '/whatsapp',
    '/website',
    '/settings/team',
  ];
  for (const route of candidateOrder) {
    if (canAccessRoute(normalized, route, permissions)) {
      return route;
    }
  }
  return '/tables';
}

/**
 * Only one Owner exists per restaurant and cannot be added or assigned via Team & Roles.
 * Owners can invite/assign Manager, Cashier, Chef, Waiter, Staff; Managers (and staff explicitly granted
 * `team:manage`) can invite/assign Cashier, Chef, Waiter, Staff.
 */
export function getAssignableRoles(
  actorRole: string | undefined | null,
  actorPermissions?: string[] | null
): TeamRoleMeta[] {
  const normalized = (actorRole || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') {
    return TEAM_ROLES.filter((r) => r.id !== 'owner');
  }
  if (normalized === 'manager') {
    return TEAM_ROLES.filter((r) => r.id !== 'owner' && r.id !== 'manager');
  }
  if (Array.isArray(actorPermissions) && userHasPermission(normalized, actorPermissions, 'team:manage')) {
    return TEAM_ROLES.filter((r) => r.id !== 'owner' && r.id !== 'manager');
  }
  return [];
}

export function canManageTeam(
  actorRole: string | undefined | null,
  permissions?: string[] | null
): boolean {
  const normalized = (actorRole || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') return true;
  return userHasPermission(normalized, permissions, 'team:manage');
}

export function canEditOrRemoveTarget(params: {
  actorUserId: number;
  actorRole: string;
  actorPermissions?: string[] | null;
  targetUserId: number;
  targetRole: string;
  action: 'edit' | 'delete';
}): { allowed: boolean; reason?: string } {
  const actorNorm = params.actorRole.trim().toLowerCase();
  const targetNorm = params.targetRole.trim().toLowerCase();

  const isPrivilegedRole =
    actorNorm === 'super_admin' || actorNorm === 'owner' || actorNorm === 'manager';
  const hasDelegatedTeamManage =
    Array.isArray(params.actorPermissions) &&
    userHasPermission(actorNorm, params.actorPermissions, 'team:manage');

  if (!isPrivilegedRole && !hasDelegatedTeamManage) {
    return { allowed: false, reason: 'Only owners, managers, or staff with team management access can manage team members.' };
  }

  // Strictly protect the single Owner account from being edited or removed in Team & Roles
  if (targetNorm === 'owner' || targetNorm === 'super_admin') {
    return {
      allowed: false,
      reason: 'The restaurant owner account is locked and cannot be edited or removed.',
    };
  }

  if (params.action === 'delete' && params.actorUserId === params.targetUserId) {
    return { allowed: false, reason: 'You cannot remove your own account.' };
  }

  // Non-owners (managers or delegated team:manage staff) cannot edit or remove managers
  if (actorNorm !== 'super_admin' && actorNorm !== 'owner' && targetNorm === 'manager') {
    return { allowed: false, reason: 'Only the restaurant owner can manage managers.' };
  }

  return { allowed: true };
}

export function validateTeamUpdateGuardrails(params: {
  actorUserId: number;
  actorRole: string;
  actorPermissions?: string[] | null;
  targetUserId: number;
  targetCurrentRole: string;
  targetCurrentStatus: string;
  nextRole?: string;
  nextStatus?: string;
  activeOwnerCount: number;
}): { ok: boolean; error?: string } {
  const baseCheck = canEditOrRemoveTarget({
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    actorPermissions: params.actorPermissions,
    targetUserId: params.targetUserId,
    targetRole: params.targetCurrentRole,
    action: 'edit',
  });
  if (!baseCheck.allowed) {
    return { ok: false, error: baseCheck.reason };
  }

  const isSelf = params.actorUserId === params.targetUserId;
  if (isSelf && params.nextRole && params.nextRole !== params.targetCurrentRole) {
    return { ok: false, error: 'You cannot change your own role directly.' };
  }
  if (isSelf && params.nextStatus && params.nextStatus !== 'active') {
    return { ok: false, error: 'You cannot deactivate your own account.' };
  }

  if (params.nextRole) {
    if (params.nextRole === 'owner') {
      return { ok: false, error: 'Only one restaurant owner is allowed per workspace.' };
    }
    const assignable = getAssignableRoles(params.actorRole, params.actorPermissions).map((r) => r.id);
    if (!assignable.includes(params.nextRole as TeamRoleId)) {
      return { ok: false, error: 'You do not have permission to assign this role.' };
    }
  }

  return { ok: true };
}

export const TEAM_INVITE_TTL_HOURS = 48;
export const TEAM_INVITE_TTL_MS = TEAM_INVITE_TTL_HOURS * 60 * 60 * 1000;

export function buildInviteUrl(origin: string, token: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/invite/${encodeURIComponent(token)}`;
}

export function formatWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppInviteUrl(params: {
  phone: string;
  restaurantName: string;
  roleLabel: string;
  inviteUrl: string;
}): string {
  const waDigits = formatWhatsAppPhone(params.phone);
  const message = `You are invited to join ${params.restaurantName} on RestoCraft as ${params.roleLabel}.\n\nTap this link to complete your registration:\n${params.inviteUrl}`;
  const encoded = encodeURIComponent(message);
  if (waDigits.length >= 7) {
    return `https://wa.me/${waDigits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export interface PermissionChangeSummary {
  changed: boolean;
  roleChanged: boolean;
  added: number;
  removed: number;
  total: number;
  title: string;
  description: string;
}

export function summarizePermissionChange(
  prev: { role?: string | null; permissions?: string[] | null },
  next: { role?: string | null; permissions?: string[] | null }
): PermissionChangeSummary | null {
  const prevRole = (prev.role || '').trim().toLowerCase();
  const nextRole = (next.role || '').trim().toLowerCase();
  const prevSet = new Set(resolveEffectivePermissions(prevRole, prev.permissions));
  const nextList = resolveEffectivePermissions(nextRole, next.permissions);
  const nextSet = new Set(nextList);

  let added = 0;
  let removed = 0;
  for (const key of nextSet) {
    if (!prevSet.has(key)) added += 1;
  }
  for (const key of prevSet) {
    if (!nextSet.has(key)) removed += 1;
  }

  const roleChanged = Boolean(prevRole && nextRole && prevRole !== nextRole);
  if (!roleChanged && added === 0 && removed === 0) {
    return null;
  }

  const nextRoleLabel = getRoleMeta(nextRole).label;
  if (roleChanged) {
    return {
      changed: true,
      roleChanged: true,
      added,
      removed,
      total: nextList.length,
      title: `Role updated to ${nextRoleLabel}`,
      description: `Your workspace now has ${nextList.length} permission${nextList.length === 1 ? '' : 's'} enabled.`,
    };
  }

  const deltaParts: string[] = [];
  if (added > 0) deltaParts.push(`+${added} added`);
  if (removed > 0) deltaParts.push(`-${removed} removed`);

  return {
    changed: true,
    roleChanged: false,
    added,
    removed,
    total: nextList.length,
    title: 'Your permissions were updated',
    description: `${deltaParts.join(', ')} · ${nextList.length} enabled now.`,
  };
}

