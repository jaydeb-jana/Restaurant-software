import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCouponDiscount,
  calculateOrderTotals,
  hasReservationOverlap,
  calculateLoyaltyPointsEarned,
  determineMembershipTier,
  calculateRecipeFoodCostPercent,
  rowsToCsv,
  isValidDishImageUrl,
  MAX_DISH_IMAGE_DATA_URL_LENGTH,
  groupTablesByZones,
  formatTableDisplayName,
  filterTablesBySearchAndStatus,
  normalizeStrictTableNumber,
  isDuplicateTableNumber,
  filterExpenses,
  summarizeExpenses,
} from './restaurant-engine';

test('calculateOrderTotals applies GST, dine-in service charge, and percentage coupon with cap', () => {
  const result = calculateOrderTotals({
    items: [
      { unitPriceInr: 450, variantDeltaInr: 50, addonsTotalInr: 40, quantity: 2 }, // 1080
      { unitPriceInr: 220, quantity: 1 }, // 220 -> subtotal 1300
    ],
    orderType: 'dine_in',
    taxRatePercent: 5,
    serviceChargePercent: 5,
    deliveryChargeInr: 40,
    coupon: {
      discountType: 'percentage',
      discountValue: 20,
      minOrderInr: 500,
      maxDiscountInr: 200,
      isActive: true,
      usageLimit: 100,
      usageCount: 10,
      expiresAt: '2027-12-31',
    },
  });

  assert.equal(result.subtotalInr, 1300);
  assert.equal(result.couponDiscountInr, 200);
  assert.equal(result.taxableAmountInr, 1100);
  assert.equal(result.serviceChargeInr, 55);
  assert.equal(result.deliveryChargeInr, 0);
  assert.equal(result.taxInr, 55);
  assert.equal(result.totalInr, 1210);
});

test('calculateOrderTotals applies delivery charge and skips service charge for delivery orders', () => {
  const result = calculateOrderTotals({
    items: [{ unitPriceInr: 400, quantity: 1 }],
    orderType: 'delivery',
    taxRatePercent: 5,
    serviceChargePercent: 5,
    deliveryChargeInr: 45,
    loyaltyPointsToRedeem: 50,
    loyaltyRedeemValueInr: 1,
  });

  assert.equal(result.subtotalInr, 400);
  assert.equal(result.loyaltyDiscountInr, 50);
  assert.equal(result.taxableAmountInr, 350);
  assert.equal(result.serviceChargeInr, 0);
  assert.equal(result.deliveryChargeInr, 45);
  assert.equal(result.taxInr, 17.5);
  assert.equal(result.totalInr, 412.5);
});

test('calculateOrderTotals extracts inclusive GST without adding tax on top when taxInclusive is true', () => {
  const result = calculateOrderTotals({
    items: [{ unitPriceInr: 210, quantity: 1 }],
    orderType: 'takeaway',
    taxRatePercent: 5,
    taxInclusive: true,
    serviceChargePercent: 5,
    deliveryChargeInr: 0,
  });

  assert.equal(result.subtotalInr, 210);
  assert.equal(result.taxInr, 10);
  assert.equal(result.taxInclusive, true);
  assert.equal(result.totalInr, 210);
});

test('calculateCouponDiscount rejects expired or below-minimum coupons', () => {
  const expired = calculateCouponDiscount(
    1000,
    {
      discountType: 'fixed',
      discountValue: 100,
      minOrderInr: 300,
      maxDiscountInr: 100,
      isActive: true,
      usageLimit: 10,
      usageCount: 0,
      expiresAt: '2025-01-01',
    },
    '2026-12-09'
  );
  assert.equal(expired.valid, false);

  const belowMin = calculateCouponDiscount(200, {
    discountType: 'fixed',
    discountValue: 100,
    minOrderInr: 500,
    maxDiscountInr: 100,
    isActive: true,
    usageLimit: 10,
    usageCount: 0,
    expiresAt: '2027-12-31',
  });
  assert.equal(belowMin.valid, false);

  const aboveMax = calculateCouponDiscount(2500, {
    discountType: 'percentage',
    discountValue: 10,
    minOrderInr: 200,
    maxOrderInr: 2000,
    maxDiscountInr: 300,
    isActive: true,
    usageLimit: 10,
    usageCount: 0,
    expiresAt: '2027-12-31',
  });
  assert.equal(aboveMax.valid, false);

  const fixedUncapped = calculateCouponDiscount(1000, {
    discountType: 'fixed',
    discountValue: 150,
    minOrderInr: 500,
    maxOrderInr: 1500,
    maxDiscountInr: 0,
    isActive: true,
    usageLimit: 10,
    usageCount: 0,
    expiresAt: '2027-12-31',
  });
  assert.equal(fixedUncapped.valid, true);
  assert.equal(fixedUncapped.discountInr, 150);

  const cashbackTotals = calculateOrderTotals({
    items: [{ unitPriceInr: 1000, quantity: 1 }],
    orderType: 'takeaway',
    taxRatePercent: 0,
    serviceChargePercent: 0,
    deliveryChargeInr: 0,
    coupon: {
      discountType: 'percentage',
      discountValue: 10,
      minOrderInr: 500,
      maxOrderInr: 2000,
      maxDiscountInr: 150,
      isActive: true,
      usageLimit: 10,
      usageCount: 0,
      rewardMode: 'wallet_cashback',
      expiresAt: '2027-12-31',
    },
  });
  assert.equal(cashbackTotals.couponDiscountInr, 0);
  assert.equal(cashbackTotals.couponCashbackInr, 100);
  assert.equal(cashbackTotals.totalInr, 1000);
});

test('hasReservationOverlap blocks overlapping slots on same table and allows non-overlapping or cancelled', () => {
  const existing = [
    {
      id: 1,
      tableId: 4,
      reservationDate: '2026-12-09',
      startTime: '19:00',
      durationMins: 90,
      status: 'confirmed',
    },
    {
      id: 2,
      tableId: 5,
      reservationDate: '2026-12-09',
      startTime: '19:00',
      durationMins: 90,
      status: 'cancelled',
    },
  ];

  // Overlapping on table 4 (19:30 overlaps 19:00-20:30)
  assert.equal(
    hasReservationOverlap(existing, {
      tableId: 4,
      reservationDate: '2026-12-09',
      startTime: '19:30',
      durationMins: 60,
    }),
    true
  );

  // Back-to-back at 20:30 is allowed
  assert.equal(
    hasReservationOverlap(existing, {
      tableId: 4,
      reservationDate: '2026-12-09',
      startTime: '20:30',
      durationMins: 90,
    }),
    false
  );

  // Cancelled slot on table 5 does not block
  assert.equal(
    hasReservationOverlap(existing, {
      tableId: 5,
      reservationDate: '2026-12-09',
      startTime: '19:00',
      durationMins: 90,
    }),
    false
  );
});

test('loyalty, membership tier, recipe costing, and CSV escaping work accurately', () => {
  assert.equal(calculateLoyaltyPointsEarned(1450, 10), 145);
  assert.equal(determineMembershipTier(12000), 'Gold');
  assert.equal(determineMembershipTier(30000), 'Platinum');

  const foodCost = calculateRecipeFoodCostPercent(420, [
    { quantityRequired: 0.25, unitCostInr: 320 }, // 80
    { quantityRequired: 0.15, unitCostInr: 180 }, // 27
  ]);
  assert.equal(foodCost.ingredientCostInr, 107);
  assert.equal(foodCost.foodCostPercent, 25.48);

  const csv = rowsToCsv(['Name', 'Amount'], [['Spice, Inc.', 1250]]);
  assert.equal(csv, 'Name,Amount\n"Spice, Inc.",1250');
});

test('isValidDishImageUrl allows safe raster data URIs and local assets while blocking SVG/XSS/traversal', () => {
  assert.equal(isValidDishImageUrl(''), true);
  assert.equal(isValidDishImageUrl('/src/assets/images/dish_biryani.jpg'), true);
  assert.equal(isValidDishImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isValidDishImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidDishImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);

  // Security rejections
  assert.equal(isValidDishImageUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4='), false);
  assert.equal(isValidDishImageUrl('javascript:alert(1)'), false);
  assert.equal(isValidDishImageUrl('/src/assets/../../etc/passwd'), false);
  assert.equal(
    isValidDishImageUrl('data:image/jpeg;base64,' + 'A'.repeat(MAX_DISH_IMAGE_DATA_URL_LENGTH)),
    false
  );
});

test('groupTablesByZones preserves empty rooms, matches case-insensitively, and sums seats/statuses', () => {
  const zones = [
    { id: 1, name: 'Ground Floor', description: 'Main dining hall' },
    { id: 2, name: 'VIP Room', description: 'Private AC room' },
  ];
  const tables = [
    { id: 10, zone: 'ground floor', capacity: 4, status: 'available' },
    { id: 11, zone: 'Ground Floor', capacity: 6, status: 'occupied' },
    { id: 12, zone: 'Rooftop', capacity: 2, status: 'cleaning_required' },
  ];

  const grouped = groupTablesByZones(zones, tables);
  assert.equal(grouped.length, 3);
  assert.equal(grouped[0].name, 'Ground Floor');
  assert.equal(grouped[0].tables.length, 2);
  assert.equal(grouped[0].totalSeats, 10);
  assert.equal(grouped[0].availableCount, 1);
  assert.equal(grouped[0].occupiedCount, 1);

  assert.equal(grouped[1].name, 'VIP Room');
  assert.equal(grouped[1].tables.length, 0);
  assert.equal(grouped[1].totalSeats, 0);

  assert.equal(grouped[2].name, 'Rooftop');
  assert.equal(grouped[2].tables.length, 1);
  assert.equal(grouped[2].cleaningCount, 1);
});

test('formatTableDisplayName formats short codes cleanly without duplicating Table prefix on full names', () => {
  assert.equal(formatTableDisplayName('T1'), 'Table T1');
  assert.equal(formatTableDisplayName('12'), 'Table 12');
  assert.equal(formatTableDisplayName('Table 5'), 'Table 5');
  assert.equal(formatTableDisplayName('Family Corner Booth'), 'Family Corner Booth');
});

test('filterTablesBySearchAndStatus filters by search text and normalized status accurately', () => {
  const sample = [
    { tableNumber: 'T1', zone: 'Main Hall', status: 'available' },
    { tableNumber: 'V1', zone: 'VIP Room', status: 'occupied' },
    { tableNumber: 'T2', zone: 'Main Hall', status: 'cleaning_required' },
  ];

  assert.equal(filterTablesBySearchAndStatus(sample, '', 'all').length, 3);
  assert.equal(filterTablesBySearchAndStatus(sample, '', 'available').length, 1);
  assert.equal(filterTablesBySearchAndStatus(sample, 'vip', 'all').length, 1);
  assert.equal(filterTablesBySearchAndStatus(sample, 'table t2', 'cleaning_required').length, 1);
  assert.equal(filterTablesBySearchAndStatus(sample, 't1', 'occupied').length, 0);
});

test('normalizeStrictTableNumber allows positive whole numbers only and isDuplicateTableNumber prevents collisions', () => {
  assert.equal(normalizeStrictTableNumber('1'), '1');
  assert.equal(normalizeStrictTableNumber('007'), '7');
  assert.equal(normalizeStrictTableNumber('9999'), '9999');
  assert.equal(normalizeStrictTableNumber('0'), null);
  assert.equal(normalizeStrictTableNumber('-5'), null);
  assert.equal(normalizeStrictTableNumber('T1'), null);
  assert.equal(normalizeStrictTableNumber('12A'), null);
  assert.equal(normalizeStrictTableNumber('1.5'), null);
  assert.equal(normalizeStrictTableNumber('10000'), null);

  const existing = [
    { id: 1, tableNumber: '1' },
    { id: 2, tableNumber: '02' },
    { id: 3, tableNumber: 'T3' },
  ];
  assert.equal(isDuplicateTableNumber(existing, '1'), true);
  assert.equal(isDuplicateTableNumber(existing, '01'), true);
  assert.equal(isDuplicateTableNumber(existing, '2'), true);
  assert.equal(isDuplicateTableNumber(existing, '1', 1), false);
  assert.equal(isDuplicateTableNumber(existing, '3'), false);
  assert.equal(isDuplicateTableNumber(existing, '4'), false);
});

test('filterExpenses and summarizeExpenses filter accurately across category, payment, date presets, custom dates, and search', () => {
  const entries = [
    {
      title: 'Fresh Chicken & Spices',
      category: 'Raw Materials & Groceries',
      amountInr: 4200,
      paymentMethod: 'upi',
      vendorName: 'Kolkata Mandi',
      expenseDate: '2026-12-09',
      notes: 'Morning purchase',
    },
    {
      title: 'Commercial LPG Cylinders',
      category: 'Gas, Electricity & Utilities',
      amountInr: 3600,
      paymentMethod: 'cash',
      vendorName: 'Indane Agency',
      expenseDate: '2026-12-05',
      notes: '2 cylinders',
    },
    {
      title: 'Shop Rent November',
      category: 'Rent & Lease',
      amountInr: 25000,
      paymentMethod: 'bank_transfer',
      vendorName: 'Saha Estates',
      expenseDate: '2026-11-28',
      notes: 'Monthly lease',
    },
  ];

  const todayOnly = filterExpenses(entries, {
    searchQuery: '',
    category: 'all',
    paymentMethod: 'all',
    datePreset: 'today',
    fromDate: '',
    toDate: '',
    todayIso: '2026-12-09',
  });
  assert.equal(todayOnly.length, 1);
  assert.equal(todayOnly[0].title, 'Fresh Chicken & Spices');

  const thisMonthCash = filterExpenses(entries, {
    searchQuery: '',
    category: 'all',
    paymentMethod: 'cash',
    datePreset: 'this_month',
    fromDate: '',
    toDate: '',
    todayIso: '2026-12-09',
  });
  assert.equal(thisMonthCash.length, 1);
  assert.equal(thisMonthCash[0].amountInr, 3600);

  const searchVendor = filterExpenses(entries, {
    searchQuery: 'saha',
    category: 'all',
    paymentMethod: 'all',
    datePreset: 'all',
    fromDate: '',
    toDate: '',
    todayIso: '2026-12-09',
  });
  assert.equal(searchVendor.length, 1);
  assert.equal(searchVendor[0].category, 'Rent & Lease');

  const summary = summarizeExpenses(entries, entries, '2026-12-09');
  assert.equal(summary.todayTotalInr, 4200);
  assert.equal(summary.thisMonthTotalInr, 7800);
  assert.equal(summary.filteredTotalInr, 32800);
  assert.equal(summary.categoryBreakdown[0].category, 'Rent & Lease');
});



