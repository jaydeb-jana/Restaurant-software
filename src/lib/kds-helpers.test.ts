import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllDayItemKey,
  computeKdsAllDayCounts,
  computeKdsTelemetry,
  computeTableAddonMeta,
  extractRecallableTickets,
  formatDurationClock,
  formatKdsSeatingLocation,
  getCookingTimerState,
  getLatestKitchenNote,
  getOrderKitchenStartMs,
  getOrderPrepStartMs,
  getOrderTargetPrepMins,
  matchesKdsChannelFilter,
  matchesKdsSearchAndDish,
  partitionKdsOrders,
} from './kds-helpers';
import type { OrderRecord } from '../types/restaurant';

function makeOrder(overrides: Partial<OrderRecord>): OrderRecord {
  return {
    id: 1,
    tenantId: 1,
    branchId: 1,
    orderNumber: 'ORD-1001',
    orderType: 'dine_in',
    tableId: 1,
    tableNumber: 'T4',
    tableZone: 'Main',
    customerId: null,
    customerName: 'Guest',
    customerPhone: '',
    deliveryAddress: '',
    deliveryInstructions: '',
    status: 'new',
    priority: 'normal',
    subtotalInr: 400,
    discountInr: 0,
    couponCode: '',
    loyaltyPointsUsed: 0,
    taxInr: 20,
    serviceChargeInr: 0,
    deliveryChargeInr: 0,
    totalInr: 420,
    paymentStatus: 'unpaid',
    paidInr: 0,
    balanceDueInr: 420,
    notes: '',
    inventoryDeducted: false,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    items: [],
    payments: [],
    statusHistory: [],
    ...overrides,
  };
}

test('formatDurationClock formats seconds into MM:SS and H:MM:SS cleanly', () => {
  assert.equal(formatDurationClock(0), '00:00');
  assert.equal(formatDurationClock(65), '01:05');
  assert.equal(formatDurationClock(905), '15:05');
  assert.equal(formatDurationClock(3661), '1:01:01');
});

test('getOrderPrepStartMs resolves exact preparing transition from statusHistory', () => {
  const order = makeOrder({
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:08:00.000Z',
    statusHistory: [
      {
        id: 2,
        fromStatus: 'new',
        toStatus: 'preparing',
        changedByName: 'Chef',
        note: '',
        createdAt: '2026-12-14T10:05:00.000Z',
      },
    ],
  });
  assert.equal(getOrderPrepStartMs(order), new Date('2026-12-14T10:05:00.000Z').getTime());
});

test('getCookingTimerState computes on_track, due_soon, and overdue accurately', () => {
  const start = 1_000_000;
  const onTrack = getCookingTimerState(start, start + 5 * 60_000, 15);
  assert.equal(onTrack.urgency, 'on_track');
  assert.equal(onTrack.formattedClock, '05:00');
  assert.equal(onTrack.percent, 33);

  const dueSoon = getCookingTimerState(start, start + 12 * 60_000, 15);
  assert.equal(dueSoon.urgency, 'due_soon');
  assert.equal(dueSoon.percent, 80);

  const overdue = getCookingTimerState(start, start + 17 * 60_000 + 30_000, 15);
  assert.equal(overdue.urgency, 'overdue');
  assert.equal(overdue.percent, 100);
  assert.equal(overdue.overdueMinutes, 3);
  assert.equal(overdue.formattedClock, '17:30');
});

test('getOrderTargetPrepMins picks max dish prep time and falls back safely', () => {
  const prepMap = new Map<number, number>([
    [10, 12],
    [11, 22],
  ]);
  const ord = makeOrder({
    items: [
      {
        id: 1,
        orderId: 1,
        menuItemId: 10,
        itemName: 'Starter',
        variantName: '',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 200,
        lineTotalInr: 200,
        specialInstructions: '',
        kitchenStatus: 'preparing',
      },
      {
        id: 2,
        orderId: 1,
        menuItemId: 11,
        itemName: 'Dum Biryani',
        variantName: '',
        addonsJson: [],
        quantity: 1,
        unitPriceInr: 380,
        lineTotalInr: 380,
        specialInstructions: '',
        kitchenStatus: 'preparing',
      },
    ],
  });
  assert.equal(getOrderTargetPrepMins(ord, prepMap), 22);
  assert.equal(getOrderTargetPrepMins(makeOrder({ items: [] }), prepMap), 15);

  const nonCookedIds = new Set<number>([99]);
  const waterOnly = makeOrder({
    items: [
      {
        id: 3,
        orderId: 1,
        menuItemId: 99,
        itemName: 'Cold Water',
        variantName: '',
        addonsJson: [],
        quantity: 2,
        unitPriceInr: 20,
        lineTotalInr: 40,
        specialInstructions: '',
        kitchenStatus: 'preparing',
      },
    ],
  });
  const mixed = makeOrder({
    items: [...ord.items, ...waterOnly.items],
  });
  assert.equal(getOrderTargetPrepMins(waterOnly, prepMap, nonCookedIds), 2);
  assert.equal(getOrderTargetPrepMins(mixed, prepMap, nonCookedIds), 22);
});

test('partitionKdsOrders excludes unaccepted new orders and places newest accepted/preparing/ready tickets at the top', () => {
  const unacceptedNew = makeOrder({ id: 99, status: 'new', priority: 'vip', createdAt: '2026-12-14T10:00:00.000Z' });
  const oOlder = makeOrder({ id: 1, status: 'accepted', priority: 'normal', createdAt: '2026-12-14T10:02:00.000Z' });
  const oNewer = makeOrder({ id: 6, status: 'accepted', priority: 'normal', createdAt: '2026-12-14T10:06:00.000Z' });
  const oVip = makeOrder({ id: 2, status: 'accepted', priority: 'vip', createdAt: '2026-12-14T10:05:00.000Z' });
  const oPrepOld = makeOrder({ id: 3, status: 'preparing', createdAt: '2026-12-14T10:01:00.000Z', updatedAt: '2026-12-14T10:01:00.000Z' });
  const oPrepNew = makeOrder({ id: 7, status: 'preparing', createdAt: '2026-12-14T10:07:00.000Z', updatedAt: '2026-12-14T10:07:00.000Z' });
  const o4 = makeOrder({ id: 4, status: 'ready', createdAt: '2026-12-14T09:55:00.000Z' });
  const o5 = makeOrder({ id: 5, status: 'cancelled' });

  const { incoming, preparing, ready } = partitionKdsOrders([
    unacceptedNew,
    oOlder,
    oNewer,
    oVip,
    oPrepOld,
    oPrepNew,
    o4,
    o5,
  ]);
  assert.deepEqual(incoming.map((o) => o.id), [2, 6, 1]);
  assert.deepEqual(preparing.map((o) => o.id), [7, 3]);
  assert.deepEqual(ready.map((o) => o.id), [4]);
});

test('formatKdsSeatingLocation formats table, zone, delivery address, and channel labels cleanly for KOT printouts', () => {
  assert.equal(
    formatKdsSeatingLocation({
      orderType: 'qr_table',
      tableNumber: 'T1',
      tableZone: 'Main Hall',
      deliveryAddress: '',
    }),
    'Table T1 (Main Hall)'
  );
  assert.equal(
    formatKdsSeatingLocation({
      orderType: 'dine_in',
      tableNumber: 'Table 4',
      tableZone: '',
      deliveryAddress: '',
    }),
    'Table 4'
  );
  assert.equal(
    formatKdsSeatingLocation({
      orderType: 'delivery',
      tableNumber: null,
      tableZone: null,
      deliveryAddress: '22 Park Street',
    }),
    '22 Park Street'
  );
  assert.equal(
    formatKdsSeatingLocation({
      orderType: 'takeaway',
      tableNumber: null,
      tableZone: null,
      deliveryAddress: '',
    }),
    'Takeaway'
  );
});

test('partitionKdsOrders safely handles non-array inputs without throwing', () => {
  for (const invalid of [null, undefined, '<!doctype html>', 42, {}]) {
    const res = partitionKdsOrders(invalid);
    assert.deepEqual(res, { incoming: [], preparing: [], ready: [] });
  }
  const wrapped = partitionKdsOrders({ orders: [makeOrder({ id: 9, status: 'preparing' })] });
  assert.deepEqual(wrapped.preparing.map((o) => o.id), [9]);
});

test('computeKdsAllDayCounts aggregates unplated dishes across accepted and preparing tickets only', () => {
  const orders = [
    makeOrder({
      id: 1,
      status: 'accepted',
      items: [
        {
          id: 1,
          orderId: 1,
          menuItemId: 10,
          itemName: 'Mutton Biryani',
          variantName: 'Full',
          addonsJson: [],
          quantity: 2,
          unitPriceInr: 420,
          lineTotalInr: 840,
          specialInstructions: '',
          kitchenStatus: 'queued',
        },
      ],
    }),
    makeOrder({
      id: 2,
      status: 'preparing',
      items: [
        {
          id: 2,
          orderId: 2,
          menuItemId: 10,
          itemName: 'Mutton Biryani',
          variantName: 'Full',
          addonsJson: [],
          quantity: 3,
          unitPriceInr: 420,
          lineTotalInr: 1260,
          specialInstructions: '',
          kitchenStatus: 'preparing',
        },
        {
          id: 3,
          orderId: 2,
          menuItemId: 11,
          itemName: 'Garlic Naan',
          variantName: '',
          addonsJson: [],
          quantity: 4,
          unitPriceInr: 80,
          lineTotalInr: 320,
          specialInstructions: '',
          kitchenStatus: 'ready', // Already plated, excluded from remaining batch count
        },
      ],
    }),
    makeOrder({
      id: 3,
      status: 'new', // Unaccepted must NEVER appear in All-Day counts
      items: [
        {
          id: 4,
          orderId: 3,
          menuItemId: 10,
          itemName: 'Mutton Biryani',
          variantName: 'Full',
          addonsJson: [],
          quantity: 10,
          unitPriceInr: 420,
          lineTotalInr: 4200,
          specialInstructions: '',
          kitchenStatus: 'queued',
        },
      ],
    }),
  ];

  const counts = computeKdsAllDayCounts(orders);
  assert.equal(counts.length, 1);
  assert.equal(counts[0].itemName, 'Mutton Biryani');
  assert.equal(counts[0].totalQty, 5);
  assert.equal(counts[0].orderCount, 2);
  assert.equal(counts[0].queuedQty, 2);
  assert.equal(counts[0].cookingQty, 3);
});

test('matchesKdsChannelFilter, matchesKdsSearchAndDish, telemetry, and recallable tickets work cleanly', () => {
  assert.equal(matchesKdsChannelFilter('qr_table', 'dine_in'), true);
  assert.equal(matchesKdsChannelFilter('online', 'delivery'), true);
  assert.equal(matchesKdsChannelFilter('takeaway', 'dine_in'), false);

  const ord = makeOrder({
    id: 12,
    orderNumber: 'ORD-555',
    tableNumber: 'T9',
    customerName: 'Ananya Sen',
    status: 'preparing',
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    items: [
      {
        id: 1,
        orderId: 12,
        menuItemId: 5,
        itemName: 'Paneer Tikka',
        variantName: 'Regular',
        addonsJson: [],
        quantity: 2,
        unitPriceInr: 250,
        lineTotalInr: 500,
        specialInstructions: 'Less spicy',
        kitchenStatus: 'preparing',
      },
    ],
  });

  const dishKey = buildAllDayItemKey('Paneer Tikka', 'Regular');
  assert.equal(matchesKdsSearchAndDish(ord, 'ananya', dishKey), true);
  assert.equal(matchesKdsSearchAndDish(ord, 'spicy', dishKey), true);
  assert.equal(matchesKdsSearchAndDish(ord, 'biryani', dishKey), false);

  const telemetry = computeKdsTelemetry([], [ord], [], new Date('2026-12-14T10:20:00.000Z').getTime());
  assert.equal(telemetry.activeTickets, 1);
  assert.equal(telemetry.pendingDishesCount, 2);
  assert.equal(telemetry.overdueCount, 1);

  const servedOld = makeOrder({ id: 20, status: 'served', updatedAt: '2026-12-14T10:01:00.000Z' });
  const servedNew = makeOrder({ id: 21, status: 'served', updatedAt: '2026-12-14T10:09:00.000Z' });
  const completed = makeOrder({ id: 22, status: 'completed', updatedAt: '2026-12-14T10:15:00.000Z' });
  const recallable = extractRecallableTickets([servedOld, completed, servedNew]);
  assert.deepEqual(recallable.map((o) => o.id), [21, 20]);
});

test('computeTableAddonMeta flags subsequent orders on the same seated table and isolates zones/statuses', () => {
  const firstServed = makeOrder({
    id: 1,
    tableNumber: 'T1',
    tableZone: 'Main',
    status: 'served',
    createdAt: '2026-12-14T10:00:00.000Z',
  });
  const secondAddon = makeOrder({
    id: 2,
    tableNumber: 'Table T1',
    tableZone: 'main',
    status: 'accepted',
    createdAt: '2026-12-14T10:12:00.000Z',
  });
  const thirdAddon = makeOrder({
    id: 3,
    tableNumber: 'T1',
    tableZone: 'Main',
    status: 'preparing',
    createdAt: '2026-12-14T10:20:00.000Z',
  });
  const otherZoneSameLabel = makeOrder({
    id: 4,
    tableNumber: 'T1',
    tableZone: 'Rooftop',
    status: 'accepted',
    createdAt: '2026-12-14T10:05:00.000Z',
  });
  const unacceptedNew = makeOrder({
    id: 5,
    tableNumber: 'T2',
    tableZone: 'Main',
    status: 'new',
    createdAt: '2026-12-14T09:50:00.000Z',
  });
  const activeT2 = makeOrder({
    id: 6,
    tableNumber: 'T2',
    tableZone: 'Main',
    status: 'accepted',
    createdAt: '2026-12-14T10:00:00.000Z',
  });

  const meta = computeTableAddonMeta([
    thirdAddon,
    firstServed,
    secondAddon,
    otherZoneSameLabel,
    unacceptedNew,
    activeT2,
  ]);

  assert.equal(meta.get(1)?.isAddon, false);
  assert.equal(meta.get(1)?.sequence, 1);
  assert.equal(meta.get(2)?.isAddon, true);
  assert.equal(meta.get(2)?.sequence, 2);
  assert.equal(meta.get(3)?.isAddon, true);
  assert.equal(meta.get(3)?.sequence, 3);
  assert.equal(meta.get(4)?.isAddon, false);
  assert.equal(meta.has(5), false);
  assert.equal(meta.get(6)?.isAddon, false);
});

test('getCookingTimerState matches Est. 14m color bands and telemetry counts overdue queue tickets', () => {
  const start = 0;
  assert.equal(getCookingTimerState(start, 9 * 60_000, 14).urgency, 'on_track');
  assert.equal(getCookingTimerState(start, 10 * 60_000, 14).urgency, 'due_soon');
  assert.equal(getCookingTimerState(start, 14 * 60_000, 14).urgency, 'overdue');

  const queuedOverdue = makeOrder({
    id: 10,
    status: 'accepted',
    createdAt: '2026-12-14T10:00:00.000Z',
  });
  const queuedDueSoon = makeOrder({
    id: 11,
    status: 'accepted',
    createdAt: '2026-12-14T10:08:00.000Z',
  });
  const now = new Date('2026-12-14T10:20:00.000Z').getTime();
  const telemetry = computeKdsTelemetry([queuedOverdue, queuedDueSoon], [], [], now);
  assert.equal(telemetry.overdueCount, 1);
  assert.equal(telemetry.dueSoonCount, 1);
});

test('getLatestKitchenNote returns latest chef handoff note and ignores generic status notes', () => {
  const withGeneric = makeOrder({
    statusHistory: [
      {
        id: 1,
        fromStatus: 'preparing',
        toStatus: 'ready',
        changedByName: 'Chef',
        note: 'All dishes marked done',
        createdAt: '2026-12-14T10:15:00.000Z',
      },
    ],
  });
  assert.equal(getLatestKitchenNote(withGeneric), null);

  const withChefNote = makeOrder({
    statusHistory: [
      {
        id: 3,
        fromStatus: 'ready',
        toStatus: 'ready',
        changedByName: 'Chef',
        note: 'Chef Note: Tomatoes finished, used less sauce',
        createdAt: '2026-12-14T10:18:00.000Z',
      },
      {
        id: 2,
        fromStatus: 'preparing',
        toStatus: 'ready',
        changedByName: 'Chef',
        note: 'Chef Note: Older note',
        createdAt: '2026-12-14T10:15:00.000Z',
      },
    ],
  });
  assert.equal(getLatestKitchenNote(withChefNote), 'Tomatoes finished, used less sauce');
});

test('getOrderKitchenStartMs starts clock when manager accepts order and ignores pre-accept wait time', () => {
  const placedAt = '2026-12-25T07:00:00.000Z';
  const acceptedAt = '2026-12-25T07:05:00.000Z';
  const preparingAt = '2026-12-25T07:06:00.000Z';
  const readyAt = '2026-12-25T07:10:00.000Z';

  const order = makeOrder({
    status: 'ready',
    createdAt: placedAt,
    statusHistory: [
      { id: 3, fromStatus: 'preparing', toStatus: 'ready', changedByName: 'Chef', note: '', createdAt: readyAt },
      { id: 2, fromStatus: 'accepted', toStatus: 'preparing', changedByName: 'Chef', note: '', createdAt: preparingAt },
      { id: 1, fromStatus: 'new', toStatus: 'accepted', changedByName: 'Manager', note: '', createdAt: acceptedAt },
    ],
  });

  // Must equal acceptedAt (07:05), NOT createdAt (07:00)
  assert.equal(getOrderKitchenStartMs(order), new Date(acceptedAt).getTime());
  const nowJustAccepted = new Date('2026-12-25T07:05:10.000Z').getTime();
  assert.equal(getCookingTimerState(getOrderKitchenStartMs(order), nowJustAccepted, 15).formattedClock, '00:10');

  // If no accepted history exists (e.g. POS created directly as accepted), falls back to createdAt
  const posDirectOrder = makeOrder({ status: 'accepted', createdAt: placedAt, statusHistory: [] });
  assert.equal(getOrderKitchenStartMs(posDirectOrder), new Date(placedAt).getTime());
});

