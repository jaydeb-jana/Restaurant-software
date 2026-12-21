import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  userHasPermission,
  validateTeamUpdateGuardrails,
} from './team-roles';

test('assignable roles exclude owner and respect owner vs manager hierarchy', () => {
  const ownerRoles = getAssignableRoles('owner').map((r) => r.id);
  assert.deepEqual(ownerRoles, ['manager', 'cashier', 'chef', 'waiter', 'staff']);
  assert.equal(ownerRoles.includes('owner'), false);

  const managerRoles = getAssignableRoles('manager').map((r) => r.id);
  assert.deepEqual(managerRoles, ['cashier', 'chef', 'waiter', 'staff']);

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

  // Manager cannot promote cashier to manager
  const escalation = validateTeamUpdateGuardrails({
    actorUserId: 20,
    actorRole: 'manager',
    targetUserId: 30,
    targetCurrentRole: 'cashier',
    targetCurrentStatus: 'active',
    nextRole: 'manager',
    activeOwnerCount: 1,
  });
  assert.equal(escalation.ok, false);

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

test('invite URL and WhatsApp share URL builders format links and Indian phone numbers cleanly', () => {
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
  // Verify exact default operational duties
  assert.equal(userHasPermission('waiter', [], 'orders:place'), true);
  assert.equal(userHasPermission('waiter', [], 'waiter:serve'), true);
  assert.equal(userHasPermission('waiter', [], 'payments:collect'), true);
  assert.equal(userHasPermission('waiter', [], 'kitchen:cook'), false);

  assert.equal(userHasPermission('cashier', [], 'orders:place'), true);
  assert.equal(userHasPermission('cashier', [], 'orders:accept'), true);
  assert.equal(userHasPermission('cashier', [], 'payments:collect'), true);
  assert.equal(userHasPermission('cashier', [], 'kitchen:cook'), false);

  assert.equal(userHasPermission('chef', [], 'kitchen:cook'), true);
  assert.equal(userHasPermission('chef', [], 'menu:availability'), true);
  assert.equal(userHasPermission('chef', [], 'payments:collect'), false);

  assert.equal(userHasPermission('staff', [], 'tables:clean'), true);
  assert.equal(userHasPermission('staff', [], 'guest:calls'), true);
  assert.equal(userHasPermission('staff', [], 'kitchen:cook'), false);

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
