import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isGoogleSignedInCustomer,
  summarizeCustomerOrderHistory,
  serializeQrCartLines,
  restoreQrCartLines,
  normalizeCustomerPhoneInput,
  normalizeCustomerNameInput,
  isValidCustomerAvatarUrl,
  validateCustomerComplaintInput,
  canConfirmAccountDeletion,
  formatCompactRupeeBalance,
  computeWalletAdjustment,
  computeQrWalletCheckoutSplit,
} from './qr-customer-auth';

test('isGoogleSignedInCustomer requires Google provider, uid, email, and non-empty ID token', () => {
  assert.equal(isGoogleSignedInCustomer(null), false);
  assert.equal(
    isGoogleSignedInCustomer({
      uid: 'u1',
      email: 'guest@gmail.com',
      idToken: 'eyJhbGciOiJSUzI1NiJ9.valid',
      authProvider: 'password',
    }),
    false
  );
  assert.equal(
    isGoogleSignedInCustomer({
      uid: 'u1',
      email: 'guest@gmail.com',
      idToken: '',
      authProvider: 'google',
    }),
    false
  );
  assert.equal(
    isGoogleSignedInCustomer({
      uid: 'u1',
      email: 'guest@gmail.com',
      idToken: 'eyJhbGciOiJSUzI1NiJ9.validTokenPayload',
      authProvider: 'google',
    }),
    true
  );
});

test('summarizeCustomerOrderHistory detects active live order and excludes cancelled totals', () => {
  const summary = summarizeCustomerOrderHistory([
    {
      id: 103,
      orderNumber: 'ORD-2026-003',
      status: 'preparing',
      totalInr: 450,
      createdAt: '2026-12-10T10:00:00Z',
    },
    {
      id: 102,
      orderNumber: 'ORD-2026-002',
      status: 'cancelled',
      totalInr: 900,
      createdAt: '2026-12-09T10:00:00Z',
    },
    {
      id: 101,
      orderNumber: 'ORD-2026-001',
      status: 'completed',
      totalInr: 625.5,
      createdAt: '2026-12-08T10:00:00Z',
    },
  ]);

  assert.equal(summary.totalOrders, 2);
  assert.equal(summary.totalSpentInr, 1075.5);
  assert.equal(summary.activeOrder?.orderNumber, 'ORD-2026-003');
  assert.equal(summary.pastOrders.length, 3);
});

test('serializeQrCartLines and restoreQrCartLines persist valid items and drop sold-out dishes', () => {
  const liveMenu = [
    {
      id: 1,
      availabilityStatus: 'available',
      variantsJson: [{ name: 'Full', priceDelta: 80 }],
      addonsJson: [{ name: 'Extra Cheese', price: 45 }],
    },
    {
      id: 2,
      availabilityStatus: 'out_of_stock',
      variantsJson: [],
      addonsJson: [],
    },
  ];

  const serialized = serializeQrCartLines([
    {
      key: '1|Full|Extra Cheese|Less spicy',
      item: liveMenu[0],
      variantName: 'Full',
      variantDeltaInr: 80,
      addons: [{ name: 'Extra Cheese', price: 45 }],
      quantity: 2,
      specialInstructions: 'Less spicy',
    },
    {
      key: '2|||',
      item: liveMenu[1],
      variantName: '',
      variantDeltaInr: 0,
      addons: [],
      quantity: 1,
      specialInstructions: '',
    },
  ]);

  const restored = restoreQrCartLines(serialized, liveMenu);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].item.id, 1);
  assert.equal(restored[0].quantity, 2);
  assert.equal(restored[0].variantDeltaInr, 80);
  assert.equal(restored[0].addons[0].price, 45);
  assert.equal(restored[0].specialInstructions, 'Less spicy');
});

test('normalizeCustomerPhoneInput validates optional customer mobile numbers cleanly', () => {
  assert.deepEqual(normalizeCustomerPhoneInput(''), { valid: true, phone: '' });
  assert.deepEqual(normalizeCustomerPhoneInput(' +91 98765 43210 '), {
    valid: true,
    phone: '+91 98765 43210',
  });
  assert.equal(normalizeCustomerPhoneInput('123').valid, false);
  assert.equal(normalizeCustomerPhoneInput('abcde12345').valid, false);
});

test('normalizeCustomerNameInput and isValidCustomerAvatarUrl validate profile edits safely', () => {
  assert.deepEqual(normalizeCustomerNameInput('  Jaydeb   Jana '), {
    valid: true,
    name: 'Jaydeb Jana',
  });
  assert.equal(normalizeCustomerNameInput('A').valid, false);

  assert.equal(isValidCustomerAvatarUrl(''), true);
  assert.equal(isValidCustomerAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isValidCustomerAvatarUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(isValidCustomerAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isValidCustomerAvatarUrl('https://evil.example/tracker.png'), false);
});

test('validateCustomerComplaintInput and canConfirmAccountDeletion enforce strict requirements', () => {
  assert.equal(
    validateCustomerComplaintInput({
      category: 'Food Quality',
      subject: 'Cold biryani',
      description: 'The dish arrived lukewarm at Table 6.',
    }).valid,
    true
  );
  assert.equal(
    validateCustomerComplaintInput({
      category: 'InvalidCat',
      subject: 'Hi',
      description: 'Short',
    }).valid,
    false
  );

  assert.equal(
    canConfirmAccountDeletion({
      understandDataLoss: true,
      grantPermission: false,
      confirmText: 'DELETE',
    }),
    false
  );
  assert.equal(
    canConfirmAccountDeletion({
      understandDataLoss: true,
      grantPermission: true,
      confirmText: 'del',
    }),
    false
  );
  assert.equal(
    canConfirmAccountDeletion({
      understandDataLoss: true,
      grantPermission: true,
      confirmText: '  delete  ',
    }),
    true
  );
});

test('formatCompactRupeeBalance and computeWalletAdjustment enforce accurate non-negative wallet math', () => {
  assert.equal(formatCompactRupeeBalance(0), '0');
  assert.equal(formatCompactRupeeBalance(-50), '0');
  assert.equal(formatCompactRupeeBalance(250), '250');
  assert.equal(formatCompactRupeeBalance(1250.5), '1,250.50');

  const credit = computeWalletAdjustment({ currentBalanceInr: 100, type: 'credit', amountInr: 250 });
  assert.equal(credit.ok, true);
  assert.equal(credit.nextBalanceInr, 350);

  const overdraft = computeWalletAdjustment({ currentBalanceInr: 100, type: 'debit', amountInr: 150 });
  assert.equal(overdraft.ok, false);
  assert.equal(overdraft.nextBalanceInr, 100);

  const debit = computeWalletAdjustment({ currentBalanceInr: 350, type: 'debit', amountInr: 120.5 });
  assert.equal(debit.ok, true);
  assert.equal(debit.nextBalanceInr, 229.5);
});

test('computeQrWalletCheckoutSplit handles off, partial, full coverage, custom amount, and overdrafts accurately', () => {
  const off = computeQrWalletCheckoutSplit({
    orderTotalInr: 1765.5,
    walletBalanceInr: 100,
    useWallet: false,
  });
  assert.equal(off.valid, true);
  assert.equal(off.appliedWalletInr, 0);
  assert.equal(off.remainingPayableInr, 1765.5);
  assert.equal(off.fullyPaidByWallet, false);

  const partialDefault = computeQrWalletCheckoutSplit({
    orderTotalInr: 1765.5,
    walletBalanceInr: 100,
    useWallet: true,
  });
  assert.equal(partialDefault.valid, true);
  assert.equal(partialDefault.appliedWalletInr, 100);
  assert.equal(partialDefault.remainingPayableInr, 1665.5);
  assert.equal(partialDefault.fullyPaidByWallet, false);

  const fullCover = computeQrWalletCheckoutSplit({
    orderTotalInr: 320,
    walletBalanceInr: 500,
    useWallet: true,
  });
  assert.equal(fullCover.valid, true);
  assert.equal(fullCover.maxUsableInr, 320);
  assert.equal(fullCover.appliedWalletInr, 320);
  assert.equal(fullCover.remainingPayableInr, 0);
  assert.equal(fullCover.fullyPaidByWallet, true);

  const customPartial = computeQrWalletCheckoutSplit({
    orderTotalInr: 1765.5,
    walletBalanceInr: 100,
    useWallet: true,
    requestedAmountRaw: '40',
  });
  assert.equal(customPartial.valid, true);
  assert.equal(customPartial.appliedWalletInr, 40);
  assert.equal(customPartial.remainingPayableInr, 1725.5);

  const overBalance = computeQrWalletCheckoutSplit({
    orderTotalInr: 1765.5,
    walletBalanceInr: 100,
    useWallet: true,
    requestedAmountRaw: '150',
  });
  assert.equal(overBalance.valid, false);
  assert.match(overBalance.error || '', /Exceeds your wallet balance/i);

  const overOrder = computeQrWalletCheckoutSplit({
    orderTotalInr: 80,
    walletBalanceInr: 200,
    useWallet: true,
    requestedAmountRaw: '120',
  });
  assert.equal(overOrder.valid, false);
  assert.match(overOrder.error || '', /Cannot exceed the order total/i);
});




