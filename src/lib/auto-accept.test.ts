import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUTO_ACCEPT_CONFIG,
  DEFAULT_AUTO_FILTER_CONFIG,
  clampAcceptDelaySeconds,
  evaluateOrderRiskSignals,
  formatAcceptDelayLong,
  formatAcceptDelayShort,
  formatCountdownSeconds,
  getAutoAcceptProgressPercent,
  getAutoAcceptRemainingSeconds,
  normalizeAutoAcceptConfig,
  normalizeAutoFilterConfig,
} from './auto-accept.ts';

test('normalizeAutoAcceptConfig returns defaults for missing or invalid values', () => {
  assert.deepEqual(normalizeAutoAcceptConfig(undefined), DEFAULT_AUTO_ACCEPT_CONFIG);
  assert.deepEqual(normalizeAutoAcceptConfig(null), DEFAULT_AUTO_ACCEPT_CONFIG);
  assert.deepEqual(normalizeAutoAcceptConfig('bad'), DEFAULT_AUTO_ACCEPT_CONFIG);
  assert.equal(DEFAULT_AUTO_FILTER_CONFIG.maxOrdersPerCooldown, 3);
  assert.equal(DEFAULT_AUTO_FILTER_CONFIG.cooldownSeconds, 120);
  assert.equal(DEFAULT_AUTO_FILTER_CONFIG.maxOrderValueInr, 1500);

  assert.equal(DEFAULT_AUTO_ACCEPT_CONFIG.autoSendPaidToKitchen, true);

  const manualWithFilter = normalizeAutoAcceptConfig({
    enabled: false,
    delaySeconds: 30,
    autoFilter: { enabled: true, maxOrdersPerCooldown: 3, maxOrderValueInr: 1500 },
  });
  assert.equal(manualWithFilter.enabled, false);
  assert.equal(manualWithFilter.autoSendPaidToKitchen, true);
  assert.equal(manualWithFilter.autoFilter?.enabled, true);

  const disabledDirectPaid = normalizeAutoAcceptConfig({
    enabled: false,
    delaySeconds: 30,
    autoSendPaidToKitchen: false,
  });
  assert.equal(disabledDirectPaid.autoSendPaidToKitchen, false);
});

test('normalizeAutoFilterConfig strips removed legacy fields cleanly', () => {
  const normalized = normalizeAutoFilterConfig({
    enabled: true,
    strikeThreshold: 2,
    strikeScoreThreshold: 30,
    duplicateGuardEnabled: true,
    flagUnverifiedTable: true,
    applyToStaffOrders: true,
    maxItemQuantity: 6,
    maxTotalQuantity: 12,
    maxOrdersPerCooldown: 4,
    maxOrderValueInr: 2000,
  });

  assert.deepEqual(normalized, {
    enabled: true,
    rateLimitEnabled: true,
    cooldownSeconds: 120,
    maxOrdersPerCooldown: 4,
    valueThresholdEnabled: true,
    maxOrderValueInr: 2000,
  });
});

test('clampAcceptDelaySeconds enforces 0..3600 range and rounds decimals', () => {
  assert.equal(clampAcceptDelaySeconds(-5), 0);
  assert.equal(clampAcceptDelaySeconds(0), 0);
  assert.equal(clampAcceptDelaySeconds(29.6), 30);
  assert.equal(clampAcceptDelaySeconds(99999), 3600);
  assert.equal(clampAcceptDelaySeconds(NaN), DEFAULT_AUTO_ACCEPT_CONFIG.delaySeconds);
});

test('formatAcceptDelayShort and formatAcceptDelayLong produce clear labels', () => {
  assert.equal(formatAcceptDelayShort(0), 'Instant');
  assert.equal(formatAcceptDelayShort(30), '30s');
  assert.equal(formatAcceptDelayShort(60), '1m');
  assert.equal(formatAcceptDelayShort(90), '1m 30s');
  assert.equal(formatAcceptDelayShort(300), '5m');

  assert.equal(formatAcceptDelayLong(0), 'immediately (no delay)');
  assert.equal(formatAcceptDelayLong(1), '1 second');
  assert.equal(formatAcceptDelayLong(30), '30 seconds');
  assert.equal(formatAcceptDelayLong(60), '1 minute');
  assert.equal(formatAcceptDelayLong(120), '2 minutes');
  assert.equal(formatAcceptDelayLong(90), '1 min 30 sec');
});

test('countdown and progress helpers calculate accurate remaining time', () => {
  const createdAt = '2026-12-24T10:00:00.000Z';
  const createdMs = new Date(createdAt).getTime();

  assert.equal(getAutoAcceptRemainingSeconds(createdAt, 60, createdMs + 15_000), 45);
  assert.equal(getAutoAcceptRemainingSeconds(createdAt, 60, createdMs + 60_500), 0);
  assert.equal(formatCountdownSeconds(45), '0:45');
  assert.equal(formatCountdownSeconds(125), '2:05');
  assert.equal(formatCountdownSeconds(0), '0:00');

  assert.equal(getAutoAcceptProgressPercent(createdAt, 60, createdMs + 30_000), 50);
  assert.equal(getAutoAcceptProgressPercent(createdAt, 60, createdMs + 90_000), 100);
  assert.equal(getAutoAcceptProgressPercent(createdAt, 0, createdMs), 100);
});

test('default rate limit allows add-on orders #2 and #3 and flags order #4+', () => {
  const secondOrder = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 180,
    recentCooldownMatchCount: { sameTable: 1, sameIp: 1, sameDeviceOrSession: 1 },
  });
  assert.equal(secondOrder.verdict, 'clean');

  const thirdOrder = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 220,
    recentCooldownMatchCount: { sameTable: 2, sameIp: 2, sameDeviceOrSession: 2 },
  });
  assert.equal(thirdOrder.verdict, 'clean');

  const fourthOrder = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 220,
    recentCooldownMatchCount: { sameTable: 3, sameIp: 0, sameDeviceOrSession: 0 },
  });
  assert.equal(fourthOrder.verdict, 'flagged');
  assert.deepEqual(
    fourthOrder.reasons.map((r) => r.code),
    ['rate_limit']
  );
});

test('evaluateOrderRiskSignals flags high order amount, ignores staff orders, and respects toggles', () => {
  const highValue = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 2250,
    recentCooldownMatchCount: { sameTable: 0, sameIp: 0, sameDeviceOrSession: 0 },
  });
  assert.equal(highValue.verdict, 'flagged');
  assert.deepEqual(
    highValue.reasons.map((r) => r.code),
    ['high_value']
  );

  const staffOrder = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'dine_in',
    actorRole: 'cashier',
    totalInr: 9500,
    recentCooldownMatchCount: { sameTable: 5, sameIp: 5, sameDeviceOrSession: 5 },
  });
  assert.equal(staffOrder.verdict, 'clean');

  const disabledRules = evaluateOrderRiskSignals({
    config: {
      ...DEFAULT_AUTO_FILTER_CONFIG,
      rateLimitEnabled: false,
      valueThresholdEnabled: false,
    },
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 9500,
    recentCooldownMatchCount: { sameTable: 5, sameIp: 5, sameDeviceOrSession: 5 },
  });
  assert.equal(disabledRules.verdict, 'clean');

  const prepaidOnlineOrder = evaluateOrderRiskSignals({
    config: DEFAULT_AUTO_FILTER_CONFIG,
    orderType: 'qr_table',
    actorRole: 'customer',
    totalInr: 9500,
    isPrepaidOnline: true,
    recentCooldownMatchCount: { sameTable: 5, sameIp: 5, sameDeviceOrSession: 5 },
  });
  assert.equal(prepaidOnlineOrder.verdict, 'clean');
  assert.equal(prepaidOnlineOrder.riskScore, 0);
  assert.equal(prepaidOnlineOrder.reasons.length, 0);
});
