export type TeamRoleId = 'owner' | 'manager' | 'cashier' | 'chef' | 'waiter' | 'staff';
export type AssignableTeamRoleId = Exclude<TeamRoleId, 'owner'>;

export interface TeamRoleMeta {
  id: TeamRoleId;
  label: string;
  shortLabel: string;
  description: string;
  accessSummary: string;
  allowedRoutes: string[];
  badgeClass: string;
  sortOrder: number;
}

export const TEAM_ROLES: TeamRoleMeta[] = [
  {
    id: 'owner',
    label: 'Owner',
    shortLabel: 'Owner',
    description: 'Single primary account with full control over storefront, billing plan, team, and operations.',
    accessSummary: 'Full Workspace · Team & Plan',
    allowedRoutes: [
      '/',
      '/dashboard',
      '/pos',
      '/kds',
      '/tables',
      '/menu',
      '/crm',
      '/whatsapp',
      '/ai-advisor',
      '/settings',
      '/plan',
    ],
    badgeClass:
      'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
    sortOrder: 0,
  },
  {
    id: 'manager',
    label: 'Manager',
    shortLabel: 'Manager',
    description: 'Manages daily floor operations, menu catalog, POS, kitchen, CRM, and staff accounts.',
    accessSummary: 'Operations · Menu · CRM · Team',
    allowedRoutes: [
      '/',
      '/dashboard',
      '/pos',
      '/kds',
      '/tables',
      '/menu',
      '/crm',
      '/whatsapp',
      '/ai-advisor',
      '/settings',
      '/plan',
    ],
    badgeClass:
      'bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
    sortOrder: 1,
  },
  {
    id: 'cashier',
    label: 'Cashier',
    shortLabel: 'Cashier',
    description: 'Handles POS billing, payment settlement, receipts, tables, and customer lookup.',
    accessSummary: 'POS Billing · Tables · CRM',
    allowedRoutes: ['/', '/dashboard', '/pos', '/tables', '/crm'],
    badgeClass:
      'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
    sortOrder: 2,
  },
  {
    id: 'chef',
    label: 'Chef',
    shortLabel: 'Chef',
    description: 'Operates Kitchen Display (KDS) tickets and toggles dish availability on the menu.',
    accessSummary: 'Kitchen Display · Menu',
    allowedRoutes: ['/kds', '/menu'],
    badgeClass:
      'bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
    sortOrder: 3,
  },
  {
    id: 'waiter',
    label: 'Waiter',
    shortLabel: 'Waiter',
    description: 'Takes table orders on POS, checks table seating layouts, and tracks ready dishes.',
    accessSummary: 'Tables · POS Billing · KDS',
    allowedRoutes: ['/tables', '/pos', '/kds'],
    badgeClass:
      'bg-violet-100 text-violet-900 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
    sortOrder: 4,
  },
  {
    id: 'staff',
    label: 'Staff',
    shortLabel: 'Staff',
    description: 'General restaurant team member for floor assistance, tables, and order support.',
    accessSummary: 'Tables · POS · KDS',
    allowedRoutes: ['/tables', '/pos', '/kds'],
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

export function canAccessRoute(role: string | undefined | null, pathname: string): boolean {
  const normalized = (role || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') return true;
  const meta = getRoleMeta(normalized);
  return meta.allowedRoutes.includes(pathname);
}

export function getDefaultRouteForRole(role: string | undefined | null): string {
  const meta = getRoleMeta(role);
  return meta.allowedRoutes[0] || '/';
}

/**
 * Only one Owner exists per restaurant and cannot be added or assigned via Team & Roles.
 * Owners can invite/assign Manager, Cashier, Chef, Waiter, Staff; Managers can invite/assign Cashier, Chef, Waiter, Staff.
 */
export function getAssignableRoles(actorRole: string | undefined | null): TeamRoleMeta[] {
  const normalized = (actorRole || '').trim().toLowerCase();
  if (normalized === 'super_admin' || normalized === 'owner') {
    return TEAM_ROLES.filter((r) => r.id !== 'owner');
  }
  if (normalized === 'manager') {
    return TEAM_ROLES.filter((r) => r.id !== 'owner' && r.id !== 'manager');
  }
  return [];
}

export function canManageTeam(actorRole: string | undefined | null): boolean {
  const normalized = (actorRole || '').trim().toLowerCase();
  return normalized === 'super_admin' || normalized === 'owner' || normalized === 'manager';
}

export function canEditOrRemoveTarget(params: {
  actorUserId: number;
  actorRole: string;
  targetUserId: number;
  targetRole: string;
  action: 'edit' | 'delete';
}): { allowed: boolean; reason?: string } {
  const actorNorm = params.actorRole.trim().toLowerCase();
  const targetNorm = params.targetRole.trim().toLowerCase();

  if (actorNorm !== 'super_admin' && actorNorm !== 'owner' && actorNorm !== 'manager') {
    return { allowed: false, reason: 'Only owners and managers can manage team members.' };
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

  // Managers cannot edit or remove peer managers
  if (actorNorm === 'manager' && targetNorm === 'manager') {
    return { allowed: false, reason: 'Only the restaurant owner can manage managers.' };
  }

  return { allowed: true };
}

export function validateTeamUpdateGuardrails(params: {
  actorUserId: number;
  actorRole: string;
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
    const assignable = getAssignableRoles(params.actorRole).map((r) => r.id);
    if (!assignable.includes(params.nextRole as TeamRoleId)) {
      return { ok: false, error: 'You do not have permission to assign this role.' };
    }
  }

  return { ok: true };
}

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
