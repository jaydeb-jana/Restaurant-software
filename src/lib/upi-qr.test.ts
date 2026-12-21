import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpiPaymentUri,
  buildUpiQrSvgData,
  isValidUpiId,
  normalizeUpiId,
} from './upi-qr';

test('isValidUpiId validates real Indian UPI handles and rejects malformed strings', () => {
  assert.equal(isValidUpiId('dadaboudi@okaxis'), true);
  assert.equal(isValidUpiId('9830012345@ybl'), true);
  assert.equal(isValidUpiId('shop.pay-1@ibl'), true);
  assert.equal(isValidUpiId(''), false);
  assert.equal(isValidUpiId('not-a-upi-id'), false);
  assert.equal(isValidUpiId('bad id@upi'), false);
  assert.equal(normalizeUpiId('  DadaBoudi@OKAXIS  '), 'dadaboudi@okaxis');
});

test('buildUpiPaymentUri produces an exact-amount INR UPI URI for QR generation', () => {
  const uri = buildUpiPaymentUri({
    upiId: 'dadaboudi@okaxis',
    merchantName: 'Dada Boudi',
    amountInr: 352,
    orderNumber: 'ORD-2026-6736084',
  });
  assert.ok(uri);
  assert.ok(uri.startsWith('upi://pay?'));
  const parsed = new URL(uri);
  assert.equal(parsed.searchParams.get('pa'), 'dadaboudi@okaxis');
  assert.equal(parsed.searchParams.get('pn'), 'Dada Boudi');
  assert.equal(parsed.searchParams.get('am'), '352.00');
  assert.equal(parsed.searchParams.get('cu'), 'INR');
  assert.equal(parsed.searchParams.get('tn'), 'Order ORD-2026-6736084');
});

test('buildUpiPaymentUri returns null when UPI ID is invalid or amount is non-positive', () => {
  assert.equal(
    buildUpiPaymentUri({ upiId: 'invalid', merchantName: 'Test', amountInr: 100, orderNumber: '1' }),
    null
  );
  assert.equal(
    buildUpiPaymentUri({ upiId: 'shop@ybl', merchantName: 'Test', amountInr: 0, orderNumber: '1' }),
    null
  );
});

test('buildUpiQrSvgData generates synchronous SVG path geometry for receipt QR rendering', () => {
  const svg = buildUpiQrSvgData('upi://pay?pa=dadaboudi@okaxis&pn=Dada+Boudi&am=418.00&cu=INR');
  assert.ok(svg);
  assert.ok(svg.viewBoxSize > 25);
  assert.ok(svg.pathData.startsWith('M'));
  assert.equal(buildUpiQrSvgData(''), null);
  assert.equal(buildUpiQrSvgData(null), null);
});
