import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCustomerDirectory,
  filterOwnerComplaints,
  isSafeCustomerAvatarUrl,
  previewWalletBalanceAfter,
  summarizeCustomerDirectory,
  type CustomerDirectoryItem,
  type OwnerComplaintItem,
} from './customer-directory';

const SAMPLE_CUSTOMERS: CustomerDirectoryItem[] = [
  {
    id: 1,
    fullName: 'Jaydeb Jana',
    email: 'janajaydeb0112@gmail.com',
    phone: '7872490719',
    isGoogleVerified: true,
    walletBalanceInr: 450.5,
    loyaltyPoints: 90,
    membershipTier: 'Gold',
    totalSpentInr: 9075,
    orderCount: 4,
  },
  {
    id: 2,
    fullName: 'Ananya Sen',
    email: 'ananya@example.com',
    phone: '+919876543210',
    isGoogleVerified: true,
    walletBalanceInr: 0,
    loyaltyPoints: 15,
    membershipTier: 'Bronze',
    totalSpentInr: 1200.25,
    orderCount: 2,
  },
  {
    id: 3,
    fullName: 'Walk-in Guest',
    email: '',
    phone: '9999988888',
    isGoogleVerified: false,
    walletBalanceInr: 125,
    loyaltyPoints: 10,
    membershipTier: 'Bronze',
    totalSpentInr: 500,
    orderCount: 1,
  },
];

test('summarizeCustomerDirectory accurately counts added users, verified accounts, and wallet totals', () => {
  const summary = summarizeCustomerDirectory(SAMPLE_CUSTOMERS);
  assert.deepEqual(summary, {
    totalUsers: 3,
    verifiedGoogleUsers: 2,
    usersWithWalletBalance: 2,
    totalWalletBalanceInr: 575.5,
    totalOrders: 7,
    totalLifetimeSpendInr: 10775.25,
  });
});

test('filterCustomerDirectory filters by search text across name, email, and phone plus segment filters', () => {
  assert.equal(
    filterCustomerDirectory(SAMPLE_CUSTOMERS, { search: 'janajaydeb' }).length,
    1
  );
  assert.equal(
    filterCustomerDirectory(SAMPLE_CUSTOMERS, { search: '98765' })[0]?.fullName,
    'Ananya Sen'
  );
  assert.equal(
    filterCustomerDirectory(SAMPLE_CUSTOMERS, { filter: 'google' }).length,
    2
  );
  assert.equal(
    filterCustomerDirectory(SAMPLE_CUSTOMERS, { filter: 'wallet_funded' }).length,
    2
  );
  assert.equal(
    filterCustomerDirectory(SAMPLE_CUSTOMERS, {
      search: 'jaydeb',
      filter: 'wallet_funded',
    }).length,
    1
  );
});

test('isSafeCustomerAvatarUrl accepts https and raster base64 images while blocking unsafe schemes', () => {
  assert.equal(isSafeCustomerAvatarUrl('https://lh3.googleusercontent.com/a/avatar'), true);
  assert.equal(isSafeCustomerAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeCustomerAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCustomerAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeCustomerAvatarUrl('http://insecure.example/a.png'), false);
  assert.equal(isSafeCustomerAvatarUrl(''), false);
});

test('filterOwnerComplaints filters accurately by status and search text', () => {
  const sample: OwnerComplaintItem[] = [
    {
      id: 1,
      customerId: 9,
      orderId: 21,
      customerName: 'Jaydeb Jana',
      customerEmail: 'jaydeb@gmail.com',
      customerPhone: '7872490719',
      category: 'Order Delay',
      subject: 'Late biryani serving',
      description: 'Waited 30 minutes at table 6',
      status: 'open',
      resolutionNote: '',
      createdAt: '2026-12-10T10:00:00Z',
    },
    {
      id: 2,
      customerId: 10,
      orderId: null,
      customerName: 'Riya Sen',
      customerEmail: 'riya@gmail.com',
      customerPhone: '9830011223',
      category: 'Billing',
      subject: 'Coupon not applied',
      description: 'Refunded into wallet',
      status: 'resolved',
      resolutionNote: 'Credited ₹50 to wallet',
      createdAt: '2026-12-10T12:00:00Z',
    },
  ];

  assert.equal(filterOwnerComplaints(sample, { status: 'open' }).length, 1);
  assert.equal(filterOwnerComplaints(sample, { status: 'resolved' }).length, 1);
  assert.equal(filterOwnerComplaints(sample, { search: 'biryani' })[0]?.id, 1);
  assert.equal(filterOwnerComplaints(sample, { search: 'riya' })[0]?.id, 2);
});

test('previewWalletBalanceAfter calculates live balance previews and prevents overdrafts', () => {
  assert.deepEqual(
    previewWalletBalanceAfter({ currentBalanceInr: 250, type: 'credit', rawAmount: '150' }),
    { valid: true, nextBalanceInr: 400 }
  );
  assert.deepEqual(
    previewWalletBalanceAfter({ currentBalanceInr: 250, type: 'debit', rawAmount: '100' }),
    { valid: true, nextBalanceInr: 150 }
  );
  const overdraft = previewWalletBalanceAfter({
    currentBalanceInr: 250,
    type: 'debit',
    rawAmount: '300',
  });
  assert.equal(overdraft.valid, false);
  assert.equal(overdraft.nextBalanceInr, 250);
  assert.equal(
    previewWalletBalanceAfter({ currentBalanceInr: 250, type: 'credit', rawAmount: '' }).valid,
    false
  );
});

test('matchesSelectedCustomer and buildPerUserActivityCounts accurately attribute orders, complaints, wallet, and feedback to each user', async () => {
  const { matchesSelectedCustomer, buildPerUserActivityCounts } = await import(
    './customer-directory'
  );
  const jaydeb = SAMPLE_CUSTOMERS[0];
  const ananya = SAMPLE_CUSTOMERS[1];

  assert.equal(matchesSelectedCustomer({ customerId: 1, customerName: 'Other' }, jaydeb), true);
  assert.equal(matchesSelectedCustomer({ customerId: 2, customerName: 'Jaydeb Jana' }, jaydeb), false);
  assert.equal(
    matchesSelectedCustomer({ customerId: null, customerPhone: '+91 78724 90719' }, jaydeb),
    true
  );
  assert.equal(
    matchesSelectedCustomer({ customerId: null, customerName: '  ananya sen ' }, ananya),
    true
  );

  const counts = buildPerUserActivityCounts({
    customer: jaydeb,
    orders: [
      { customerId: 1 },
      { customerId: 2 },
      { customerId: null, customerPhone: '7872490719' },
    ],
    complaints: [{ customerId: 1 }],
    walletTransactions: [{ customerId: 1 }, { customerId: 1 }, { customerId: 3 }],
    feedback: [{ customerId: null, customerName: 'Jaydeb Jana' }, { customerId: 2 }],
  });

  assert.deepEqual(counts, {
    orders: 2,
    complaints: 1,
    walletTransactions: 2,
    feedback: 1,
  });
});

test('filterUsersByDateAndDining filters accurately for Registered and Dined across Today, 7d, 1m, 1y, All Time, and Custom From-To dates', async () => {
  const { filterUsersByDateAndDining, toIstDateKey, shiftDateKeyMonths } = await import(
    './customer-directory'
  );
  const refNow = new Date('2026-12-11T10:00:00+05:30');
  assert.equal(toIstDateKey(refNow), '2026-12-11');
  assert.equal(shiftDateKeyMonths('2026-12-11', -1), '2026-11-11');
  assert.equal(shiftDateKeyMonths('2026-12-11', -12), '2025-12-11');

  const users = [
    {
      ...SAMPLE_CUSTOMERS[0], // id=1: registered 10 months ago, dined today
      createdAt: '2026-02-15T09:00:00+05:30',
      orderCount: 4,
      orderDates: ['2026-11-25', '2026-12-11'],
    },
    {
      ...SAMPLE_CUSTOMERS[1], // id=2: registered today, never dined
      createdAt: '2026-12-11T08:30:00+05:30',
      orderCount: 0,
      orderDates: [],
    },
    {
      ...SAMPLE_CUSTOMERS[2], // id=3: registered 2 years ago, dined 3 weeks ago
      createdAt: '2024-11-20T12:00:00+05:30',
      orderCount: 1,
      orderDates: ['2026-11-20'],
    },
  ];

  // Dined + Today -> only id=1
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'dined',
      period: 'today',
      referenceNow: refNow,
    }).map((u) => u.id),
    [1]
  );

  // Dined + Last 1 Month (2026-11-11..12-11) -> id=1 & id=3
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'dined',
      period: 'last_1_month',
      referenceNow: refNow,
    }).map((u) => u.id),
    [1, 3]
  );

  // Dined + All Time -> anyone who has ever dined (id=1, id=3; excludes id=2)
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'dined',
      period: 'all',
      referenceNow: refNow,
    }).map((u) => u.id),
    [1, 3]
  );

  // Registered + Today -> only id=2
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'registered',
      period: 'today',
      referenceNow: refNow,
    }).map((u) => u.id),
    [2]
  );

  // Registered + Last 1 Year (2025-12-11..2026-12-11) -> id=1 (Feb 2026) & id=2 (Dec 2026), excludes id=3 (Nov 2024)
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'registered',
      period: 'last_1_year',
      referenceNow: refNow,
    }).map((u) => u.id),
    [1, 2]
  );

  // Registered + Custom Date Range (2024-01-01 to 2024-12-31) -> only id=3
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'registered',
      period: 'custom',
      dateFrom: '2024-01-01',
      dateTo: '2024-12-31',
      referenceNow: refNow,
    }).map((u) => u.id),
    [3]
  );

  // Dined + Custom Date Range (2026-11-15 to 2026-11-22) -> only id=3
  assert.deepEqual(
    filterUsersByDateAndDining(users, {
      target: 'dined',
      period: 'custom',
      dateFrom: '2026-11-15',
      dateTo: '2026-11-22',
      referenceNow: refNow,
    }).map((u) => u.id),
    [3]
  );
});



