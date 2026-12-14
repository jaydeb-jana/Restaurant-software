import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateZoneQrToken,
  matchZoneTableByInput,
  normalizeAreaTableNumberInput,
} from './qr-area-helpers';
import { buildQrDownloadFileName, buildStandeeMeta } from './qr-standee';

test('generateZoneQrToken produces clean uppercase URL-safe zone QR tokens', () => {
  assert.equal(generateZoneQrToken(7, 'Main Hall', 'ab12'), 'ZN-7-MAINHA-AB12');
  assert.equal(generateZoneQrToken(1, 'AC Cabin #2', '9F3K'), 'ZN-1-ACCABI-9F3K');
  assert.equal(generateZoneQrToken(3, '   ', 'Z1Q2'), 'ZN-3-AREA-Z1Q2');
});

test('normalizeAreaTableNumberInput accepts clean numbers and codes while rejecting empty or unsafe input', () => {
  assert.deepEqual(normalizeAreaTableNumberInput('6'), { valid: true, tableNumber: '6' });
  assert.deepEqual(normalizeAreaTableNumberInput('Table 12'), { valid: true, tableNumber: '12' });
  assert.deepEqual(normalizeAreaTableNumberInput(' t4 '), { valid: true, tableNumber: 'T4' });
  assert.deepEqual(normalizeAreaTableNumberInput('vip-2'), { valid: true, tableNumber: 'VIP-2' });

  assert.equal(normalizeAreaTableNumberInput('').valid, false);
  assert.equal(normalizeAreaTableNumberInput('   ').valid, false);
  const badRes = normalizeAreaTableNumberInput('<script>1</script>');
  assert.equal(badRes.valid, false);
  assert.equal(/e\.g\./i.test(badRes.error || ''), false);
  assert.equal(normalizeAreaTableNumberInput('TABLE-12345678901234567').valid, false);
});

test('matchZoneTableByInput matches existing zone tables and returns null for extra unlisted tables', () => {
  const tables = [
    { id: 10, tableNumber: 'T1' },
    { id: 11, tableNumber: '6' },
    { id: 12, tableNumber: 'VIP-1' },
  ];

  assert.equal(matchZoneTableByInput('1', tables)?.id, 10);
  assert.equal(matchZoneTableByInput('T1', tables)?.id, 10);
  assert.equal(matchZoneTableByInput('Table 6', tables)?.id, 11);
  assert.equal(matchZoneTableByInput('T6', tables)?.id, 11);
  assert.equal(matchZoneTableByInput('vip-1', tables)?.id, 12);
  // Extra table not pre-configured in the Area returns null (handled as custom extra table)
  assert.equal(matchZoneTableByInput('15', tables), null);
});

test('buildStandeeMeta and buildQrDownloadFileName support Area QR mode cleanly', () => {
  const meta = buildStandeeMeta({
    restaurantName: 'Dada Boudi',
    tableNumber: 'Main Hall',
    zone: 'Main Hall',
    mode: 'zone',
  });
  assert.equal(meta.restaurantTitle, 'Dada Boudi');
  assert.equal(meta.tableTitle, 'Main Hall');
  assert.match(meta.locationLine, /Enter Table Number/i);

  const file = buildQrDownloadFileName('Dada Boudi', 'Main Hall', 'standee', 'zone');
  assert.equal(file, 'dada-boudi-area-main-hall-qr-standee.png');
});
