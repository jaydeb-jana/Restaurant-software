import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteUrl,
  buildWhatsAppInviteUrl,
  canAccessRoute,
  canEditOrRemoveTarget,
  formatWhatsAppPhone,
  getAssignableRoles,
  getDefaultRouteForRole,
  getRoleMeta,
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
  assert.equal(canAccessRoute('owner', '/settings'), true);
  assert.equal(canAccessRoute('owner', '/plan'), true);
  assert.equal(canAccessRoute('manager', '/settings'), true);
  assert.equal(canAccessRoute('manager', '/plan'), true);
  assert.equal(canAccessRoute('cashier', '/pos'), true);
  assert.equal(canAccessRoute('cashier', '/settings'), false);
  assert.equal(canAccessRoute('cashier', '/plan'), false);
  assert.equal(canAccessRoute('chef', '/kds'), true);
  assert.equal(canAccessRoute('chef', '/menu'), true);
  assert.equal(canAccessRoute('chef', '/pos'), false);
  assert.equal(canAccessRoute('chef', '/settings'), false);
  assert.equal(canAccessRoute('chef', '/plan'), false);
  assert.equal(getDefaultRouteForRole('chef'), '/kds');
  assert.equal(getDefaultRouteForRole('waiter'), '/tables');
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
