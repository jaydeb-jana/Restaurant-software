import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQrDownloadFileName, buildStandeeMeta } from './qr-standee';

test('buildQrDownloadFileName produces clean safe PNG filenames for plain QR and Standee variants', () => {
  assert.equal(
    buildQrDownloadFileName('Spice & Ember Kitchen', 'T1', 'qr'),
    'spice-ember-kitchen-table-t1-qr-code.png'
  );
  assert.equal(
    buildQrDownloadFileName('Spice & Ember Kitchen', 'Family Corner', 'standee'),
    'spice-ember-kitchen-family-corner-qr-standee.png'
  );
  assert.equal(
    buildQrDownloadFileName('', 'V2', 'qr'),
    'restaurant-table-v2-qr-code.png'
  );
});

test('buildStandeeMeta formats restaurant title, table display name, and room/capacity metadata cleanly', () => {
  const meta = buildStandeeMeta({
    restaurantName: 'Royal Bengal Bistro',
    tableNumber: 'T4',
    zone: 'VIP Room',
    capacity: 6,
  });
  assert.equal(meta.restaurantTitle, 'Royal Bengal Bistro');
  assert.equal(meta.tableTitle, 'Table T4');
  assert.equal(meta.locationLine, 'VIP Room  ·  6 Seats');

  const singleSeat = buildStandeeMeta({
    restaurantName: '',
    tableNumber: 'Corner Table',
    zone: 'Window',
    capacity: 1,
  });
  assert.equal(singleSeat.restaurantTitle, 'Digital Dining Menu');
  assert.equal(singleSeat.tableTitle, 'Corner Table');
  assert.equal(singleSeat.locationLine, 'Window  ·  1 Seat');
});
