import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_INVITE_TTL_HOURS,
  TEAM_INVITE_TTL_MS,
  buildInviteUrl,
  buildWhatsAppInviteUrl,
  canAccessRoute,
  canEditOrRemoveTarget,
  formatWhatsAppPhone,
  getAssignableRoles,
  getDefaultPermissionsForRole,
  getDefaultRouteForRole,
  getRoleMeta,
  hasCustomPermissionsOverride,
  resolveEffectivePermissions,
  serializeCustomPermissions,
  summarizePermissionChange,
  userHasPermission,
  validateTeamUpdateGuardrails,
} from './team-roles';

test('assignable roles exclude owner and respect owner vs manager hierarchy', () => {
  const ownerRoles = getAssignableRoles('owner').map((r) => r.id);
  assert.deepEqual(ownerRoles, ['manager', 'cashier', 'chef', 'waiter', 'staff']);
  assert.equal(ownerRoles.includes('owner'), false);

  const managerRoles = getAssignableRoles('manager').map((r) => r.id);
  assert.deepEqual(managerRoles, ['manager', 'cashier', 'chef', 'waiter', 'staff']);
  assert.equal(managerRoles.includes('owner'), false);

  assert.deepEqual(getAssignableRoles('cashier'), []);
  assert.deepEqual(getAssignableRoles('chef'), []);
});

test('route access aligns with each operational role', () => {
  assert.equal(canAccessRoute('owner', '/website'), true);
  assert.equal(canAccessRoute('owner', '/settings'), true);
  assert.equal(canAccessRoute('owner', '/plan'), true);
  assert.equal(canAccessRoute('manager', '/website'), true);
  assert.equal(canAccessRoute('manager', '/settings'), true);
  assert.equal(canAccessRoute('manager', '/plan'), false);
  assert.equal(canAccessRoute('cashier', '/pos'), true);
  assert.equal(canAccessRoute('cashier', '/website'), false);
  assert.equal(canAccessRoute('cashier', '/settings'), false);
  assert.equal(canAccessRoute('cashier', '/plan'), false);
  assert.equal(canAccessRoute('chef', '/kds'), true);
  assert.equal(canAccessRoute('chef', '/menu'), true);
  assert.equal(canAccessRoute('chef', '/pos'), false);
  assert.equal(canAccessRoute('chef', '/website'), false);
  assert.equal(canAccessRoute('chef', '/settings'), false);
  assert.equal(canAccessRoute('chef', '/plan'), false);
  assert.equal(getDefaultRouteForRole('chef'), '/kds');
  assert.equal(getDefaultRouteForRole('waiter'), '/waiter');
  assert.equal(canAccessRoute('waiter', '/waiter'), true);
  assert.equal(canAccessRoute('waiter', '/tables'), true);
  assert.equal(getRoleMeta('unknown_role').id, 'staff');
});

test('single owner account is strictly immutable and cannot be edited, deleted, or newly assigned', () => {
  // Owner cannot edit owner
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 10,
      actorRole: 'owner',
      targetUserId: 10,
      targetRole: 'owner',
      action: 'edit',
    }).allowed,
    false
  );

  // Owner cannot delete owner
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 10,
      actorRole: 'owner',
      targetUserId: 10,
      targetRole: 'owner',
      action: 'delete',
    }).allowed,
    false
  );

  // Manager cannot edit owner
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 20,
      actorRole: 'manager',
      targetUserId: 10,
      targetRole: 'owner',
      action: 'edit',
    }).allowed,
    false
  );

  // Owner cannot promote staff to owner (single owner only)
  const promoteToOwner = validateTeamUpdateGuardrails({
    actorUserId: 10,
    actorRole: 'owner',
    targetUserId: 30,
    targetCurrentRole: 'manager',
    targetCurrentStatus: 'active',
    nextRole: 'owner',
    activeOwnerCount: 1,
  });
  assert.equal(promoteToOwner.ok, false);

  // Manager can promote cashier to manager (only Owner is locked)
  const managerPromote = validateTeamUpdateGuardrails({
    actorUserId: 20,
    actorRole: 'manager',
    targetUserId: 30,
    targetCurrentRole: 'cashier',
    targetCurrentStatus: 'active',
    nextRole: 'manager',
    activeOwnerCount: 1,
  });
  assert.equal(managerPromote.ok, true);

  // Owner can promote waiter to manager
  const validPromote = validateTeamUpdateGuardrails({
    actorUserId: 10,
    actorRole: 'owner',
    targetUserId: 30,
    targetCurrentRole: 'waiter',
    targetCurrentStatus: 'active',
    nextRole: 'manager',
    activeOwnerCount: 1,
  });
  assert.equal(validPromote.ok, true);
});

test('invite URL, 48-hour expiry, and WhatsApp share URL builders format links and Indian phone numbers cleanly', () => {
  assert.equal(TEAM_INVITE_TTL_HOURS, 48);
  assert.equal(TEAM_INVITE_TTL_MS, 48 * 60 * 60 * 1000);
  const url = buildInviteUrl('https://rasoios.app/', 'abc123_token');
  assert.equal(url, 'https://rasoios.app/invite/abc123_token');

  assert.equal(formatWhatsAppPhone('98765 43210'), '919876543210');
  assert.equal(formatWhatsAppPhone('09876543210'), '919876543210');
  assert.equal(formatWhatsAppPhone('+91 98765-43210'), '919876543210');

  const waUrl = buildWhatsAppInviteUrl({
    phone: '9876543210',
    restaurantName: 'Spice Garden',
    roleLabel: 'Manager',
    inviteUrl: url,
  });
  assert.ok(waUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(decodeURIComponent(waUrl).includes('Spice Garden'));
  assert.ok(decodeURIComponent(waUrl).includes('Manager'));
  assert.ok(decodeURIComponent(waUrl).includes(url));
});

test('all 6 role defaults and custom grant/revoke permission overrides work accurately', () => {
  // Verify exact default operational duties (least-privilege splits)
  assert.equal(userHasPermission('waiter', [], 'orders:place'), true);
  assert.equal(userHasPermission('waiter', [], 'waiter:serve'), true);
  assert.equal(userHasPermission('waiter', [], 'tables:view'), true);
  assert.equal(userHasPermission('waiter', [], 'tables:manage'), false);
  assert.equal(userHasPermission('waiter', [], 'payments:collect'), true);
  assert.equal(userHasPermission('waiter', [], 'payments:refund'), false);
  assert.equal(userHasPermission('waiter', [], 'orders:cancel'), false);
  assert.equal(userHasPermission('waiter', [], 'kitchen:cook'), false);

  assert.equal(userHasPermission('cashier', [], 'orders:place'), true);
  assert.equal(userHasPermission('cashier', [], 'orders:accept'), true);
  assert.equal(userHasPermission('cashier', [], 'orders:cancel'), false);
  assert.equal(userHasPermission('cashier', [], 'tables:view'), true);
  assert.equal(userHasPermission('cashier', [], 'tables:manage'), false);
  assert.equal(userHasPermission('cashier', [], 'payments:collect'), true);
  assert.equal(userHasPermission('cashier', [], 'payments:refund'), false);
  assert.equal(userHasPermission('cashier', [], 'kitchen:cook'), false);

  assert.equal(userHasPermission('manager', [], 'orders:cancel'), true);
  assert.equal(userHasPermission('manager', [], 'payments:refund'), true);
  assert.equal(userHasPermission('manager', [], 'tables:manage'), true);
  assert.equal(userHasPermission('manager', [], 'tables:view'), true);

  assert.equal(userHasPermission('chef', [], 'kitchen:cook'), true);
  assert.equal(userHasPermission('chef', [], 'menu:availability'), true);
  assert.equal(userHasPermission('chef', [], 'orders:cancel'), false);
  assert.equal(userHasPermission('chef', [], 'payments:collect'), false);

  assert.equal(userHasPermission('staff', [], 'tables:clean'), true);
  assert.equal(userHasPermission('staff', [], 'guest:calls'), true);
  assert.equal(userHasPermission('staff', [], 'tables:manage'), false);
  assert.equal(userHasPermission('staff', [], 'kitchen:cook'), false);

  // Grant extra permission: Cashier gets Refunds, discounts & void bills + Reject/Cancel
  const cashierElevated = serializeCustomPermissions([
    ...getDefaultPermissionsForRole('cashier'),
    'orders:cancel',
    'payments:refund',
  ]);
  assert.equal(hasCustomPermissionsOverride('cashier', cashierElevated), true);
  assert.equal(userHasPermission('cashier', cashierElevated, 'orders:cancel'), true);
  assert.equal(userHasPermission('cashier', cashierElevated, 'payments:refund'), true);

  // Grant extra permission: Staff gets Kitchen cooking (KDS)
  const staffWithKds = serializeCustomPermissions(['tables:clean', 'guest:calls', 'kitchen:cook']);
  assert.equal(hasCustomPermissionsOverride('staff', staffWithKds), true);
  assert.equal(userHasPermission('staff', staffWithKds, 'kitchen:cook'), true);
  assert.equal(canAccessRoute('staff', '/kds', staffWithKds), true);

  // Revoke default permission: Waiter loses Collect payments
  const waiterNoPay = serializeCustomPermissions(
    getDefaultPermissionsForRole('waiter').filter((p) => p !== 'payments:collect')
  );
  assert.equal(hasCustomPermissionsOverride('waiter', waiterNoPay), true);
  assert.equal(userHasPermission('waiter', waiterNoPay, 'payments:collect'), false);
  assert.equal(userHasPermission('waiter', waiterNoPay, 'waiter:serve'), true);

  // Intentionally empty permission list stays empty via __custom__ sentinel
  const emptyCustom = serializeCustomPermissions([]);
  assert.deepEqual(resolveEffectivePermissions('waiter', emptyCustom), []);
  assert.equal(hasCustomPermissionsOverride('waiter', emptyCustom), true);
  assert.equal(userHasPermission('waiter', emptyCustom, 'orders:place'), false);

  // Legacy empty array falls back to defaults and is not marked custom
  assert.equal(hasCustomPermissionsOverride('staff', []), false);
  assert.deepEqual(resolveEffectivePermissions('staff', []), ['tables:clean', 'guest:calls']);
});

test('custom single-permission and zero-permission users resolve safe routes without dead ends', () => {
  const whatsappOnly = serializeCustomPermissions(['whatsapp:manage']);
  assert.equal(getDefaultRouteForRole('staff', whatsappOnly), '/whatsapp');
  assert.equal(canAccessRoute('staff', '/whatsapp', whatsappOnly), true);
  assert.equal(canAccessRoute('staff', '/tables', whatsappOnly), false);

  const cancelOnly = serializeCustomPermissions(['orders:cancel']);
  assert.equal(canAccessRoute('staff', '/orders', cancelOnly), true);
  assert.equal(getDefaultRouteForRole('staff', cancelOnly), '/orders');

  const refundOnly = serializeCustomPermissions(['payments:refund']);
  assert.equal(canAccessRoute('staff', '/orders', refundOnly), true);
  assert.equal(getDefaultRouteForRole('staff', refundOnly), '/orders');

  const zeroPerms = serializeCustomPermissions([]);
  const fallback = getDefaultRouteForRole('staff', zeroPerms);
  assert.equal(canAccessRoute('staff', fallback, zeroPerms), false);
});

test('summarizePermissionChange accurately reports unchanged, added, removed, swapped, and role-changed states', () => {
  const waiterDefaults = getDefaultPermissionsForRole('waiter');

  // Unchanged role & permissions -> null
  assert.equal(
    summarizePermissionChange(
      { role: 'waiter', permissions: waiterDefaults },
      { role: 'waiter', permissions: [...waiterDefaults] }
    ),
    null
  );

  // Permissions increased (+1 added)
  const increased = summarizePermissionChange(
    { role: 'waiter', permissions: waiterDefaults },
    { role: 'waiter', permissions: serializeCustomPermissions([...waiterDefaults, 'orders:cancel']) }
  );
  assert.ok(increased);
  assert.equal(increased.roleChanged, false);
  assert.equal(increased.added, 1);
  assert.equal(increased.removed, 0);
  assert.equal(increased.total, waiterDefaults.length + 1);
  assert.ok(increased.description.includes('+1 added'));

  // Permissions decreased (-1 removed)
  const decreased = summarizePermissionChange(
    { role: 'waiter', permissions: waiterDefaults },
    {
      role: 'waiter',
      permissions: serializeCustomPermissions(waiterDefaults.filter((p) => p !== 'payments:collect')),
    }
  );
  assert.ok(decreased);
  assert.equal(decreased.roleChanged, false);
  assert.equal(decreased.added, 0);
  assert.equal(decreased.removed, 1);
  assert.equal(decreased.total, waiterDefaults.length - 1);
  assert.ok(decreased.description.includes('-1 removed'));

  // Permissions swapped (+1 added, -1 removed)
  const swapped = summarizePermissionChange(
    { role: 'waiter', permissions: waiterDefaults },
    {
      role: 'waiter',
      permissions: serializeCustomPermissions([
        ...waiterDefaults.filter((p) => p !== 'payments:collect'),
        'kitchen:cook',
      ]),
    }
  );
  assert.ok(swapped);
  assert.equal(swapped.added, 1);
  assert.equal(swapped.removed, 1);
  assert.ok(swapped.description.includes('+1 added, -1 removed'));

  // Reduced to zero custom permissions
  const emptied = summarizePermissionChange(
    { role: 'staff', permissions: ['tables:clean'] },
    { role: 'staff', permissions: serializeCustomPermissions([]) }
  );
  assert.ok(emptied);
  assert.equal(emptied.total, 0);
  assert.equal(emptied.removed, 1);
  assert.ok(emptied.description.includes('0 enabled now.'));

  // Role changed
  const roleUpgraded = summarizePermissionChange(
    { role: 'waiter', permissions: waiterDefaults },
    { role: 'manager', permissions: getDefaultPermissionsForRole('manager') }
  );
  assert.ok(roleUpgraded);
  assert.equal(roleUpgraded.roleChanged, true);
  assert.equal(roleUpgraded.title, 'Role updated to Manager');
});

test('delegated team:manage permission can manage every non-owner role while keeping owner strictly locked', () => {
  const delegatedPerms = serializeCustomPermissions(['team:manage']);
  const revokedPerms = serializeCustomPermissions(['tables:clean']);

  // Staff with team:manage can assign all non-owner roles, never owner
  assert.deepEqual(
    getAssignableRoles('staff', delegatedPerms).map((r) => r.id),
    ['manager', 'cashier', 'chef', 'waiter', 'staff']
  );
  assert.deepEqual(getAssignableRoles('staff', revokedPerms), []);

  // Can edit/delete peer staff, waiter, chef, cashier, and manager
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 51,
      targetRole: 'waiter',
      action: 'edit',
    }).allowed,
    true
  );
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 51,
      targetRole: 'waiter',
      action: 'delete',
    }).allowed,
    true
  );
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 20,
      targetRole: 'manager',
      action: 'edit',
    }).allowed,
    true
  );
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 20,
      targetRole: 'manager',
      action: 'delete',
    }).allowed,
    true
  );

  // Owner remains strictly locked even with team:manage
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 10,
      targetRole: 'owner',
      action: 'edit',
    }).allowed,
    false
  );

  // Cannot promote anyone to owner
  assert.equal(
    validateTeamUpdateGuardrails({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 51,
      targetCurrentRole: 'waiter',
      targetCurrentStatus: 'active',
      nextRole: 'owner',
      activeOwnerCount: 1,
    }).ok,
    false
  );

  // Can promote waiter to manager or cashier
  assert.equal(
    validateTeamUpdateGuardrails({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: delegatedPerms,
      targetUserId: 51,
      targetCurrentRole: 'waiter',
      targetCurrentStatus: 'active',
      nextRole: 'manager',
      activeOwnerCount: 1,
    }).ok,
    true
  );

  // Once revoked, blocked immediately
  assert.equal(
    canEditOrRemoveTarget({
      actorUserId: 50,
      actorRole: 'staff',
      actorPermissions: revokedPerms,
      targetUserId: 51,
      targetRole: 'waiter',
      action: 'edit',
    }).allowed,
    false
  );
});

test('granting and revoking every module permission dynamically updates route access', () => {
  const routesByPermission: Array<[string, string[]]> = [
    ['analytics:view', ['/', '/dashboard', '/analytics', '/ai-advisor']],
    ['menu:manage', ['/menu']],
    ['menu:availability', ['/menu']],
    ['kitchen:cook', ['/kds']],
    ['waiter:serve', ['/waiter', '/tables']],
    ['tables:clean', ['/waiter', '/tables']],
    ['guest:calls', ['/waiter', '/tables']],
    ['tables:view', ['/tables']],
    ['tables:manage', ['/tables']],
    ['orders:place', ['/pos', '/orders', '/tables']],
    ['orders:accept', ['/pos', '/orders', '/tables']],
    ['orders:cancel', ['/orders']],
    ['payments:collect', ['/pos', '/orders']],
    ['payments:refund', ['/orders']],
    ['crm:manage', ['/crm']],
    ['whatsapp:manage', ['/whatsapp', '/integrations']],
    ['website:manage', ['/website']],
    ['team:manage', ['/settings', '/settings/team']],
  ];

  const none = serializeCustomPermissions([]);
  for (const [perm, routes] of routesByPermission) {
    const granted = serializeCustomPermissions([perm]);
    for (const route of routes) {
      assert.equal(canAccessRoute('staff', route, none), false, `expected ${route} blocked without ${perm}`);
      assert.equal(canAccessRoute('staff', route, granted), true, `expected ${route} allowed with ${perm}`);
    }
    // Owner-only /plan must remain strictly blocked for staff even with any permission
    assert.equal(canAccessRoute('staff', '/plan', granted), false);
  }
});
