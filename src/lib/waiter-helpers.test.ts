import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatWaiterOrderLocation,
  getWaiterPickupInfo,
  mergeWaiterCleaningQueue,
  partitionWaiterOrders,
} from './waiter-helpers';
import type { DiningTable, OrderRecord, StaffTask } from '../types/restaurant';

function makeOrder(partial: Partial<OrderRecord>): OrderRecord {
  return {
    id: 1,
    tenantId: 1,
    branchId: 1,
    orderNumber: 'ORD-2026-1001',
    orderType: 'qr_table',
    tableId: 1,
    tableNumber: 'T1',
    tableZone: 'Main Hall',
    customerId: null,
    customerName: 'Jaydeb Jana',
    customerPhone: '9876543210',
    deliveryAddress: '',
    deliveryInstructions: '',
    status: 'ready',
    priority: 'normal',
    subtotalInr: 380,
    discountInr: 0,
    couponCode: '',
    loyaltyPointsUsed: 0,
    taxInr: 19,
    serviceChargeInr: 0,
    deliveryChargeInr: 0,
    totalInr: 399,
    paymentStatus: 'unpaid',
    paidInr: 0,
    balanceDueInr: 399,
    notes: '',
    inventoryDeducted: true,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:10:00.000Z',
    items: [],
    payments: [],
    statusHistory: [],
    ...partial,
  };
}

function makeTable(partial: Partial<DiningTable>): DiningTable {
  return {
    id: 10,
    tenantId: 1,
    branchId: 1,
    tableNumber: 'T1',
    zone: 'Main Hall',
    capacity: 4,
    shape: 'rectangle',
    status: 'available',
    qrToken: 'qr-1',
    currentGuests: 0,
    assignedWaiterId: null,
    ...partial,
  };
}

function makeTask(partial: Partial<StaffTask>): StaffTask {
  return {
    id: 100,
    branchId: 1,
    title: 'Sanitize & Reset Table T1 (Main Hall)',
    category: 'table_cleaning',
    tableId: 10,
    assignedToUserId: null,
    assignedToName: 'Housekeeping Team',
    priority: 'urgent',
    status: 'pending',
    checklistJson: [
      { label: 'Clear plates, glassware & table linen', done: false },
      { label: 'Sanitize tabletop & chairs with food-safe disinfectant', done: false },
    ],
    dueAt: null,
    verifiedByName: '',
    completedAt: null,
    createdAt: '2026-12-16T10:15:00.000Z',
    ...partial,
  };
}

test('partitionWaiterOrders separates ready pass, picked up in-transit, in-kitchen count, and delivered orders', () => {
  const orders = [
    makeOrder({ id: 1, status: 'new' }),
    makeOrder({ id: 2, status: 'accepted' }),
    makeOrder({ id: 3, status: 'preparing' }),
    makeOrder({ id: 4, status: 'ready', priority: 'normal', updatedAt: '2026-12-17T06:11:00.000Z' }),
    makeOrder({ id: 5, status: 'ready', priority: 'vip', updatedAt: '2026-12-17T06:09:00.000Z' }),
    makeOrder({ id: 7, status: 'out_for_delivery', updatedAt: '2026-12-17T06:12:00.000Z' }),
    makeOrder({ id: 6, status: 'served', updatedAt: '2026-12-17T06:15:00.000Z' }),
  ];

  const result = partitionWaiterOrders(orders);
  assert.equal(result.readyForPickup.length, 2);
  // VIP ready ticket appears first
  assert.equal(result.readyForPickup[0].id, 5);
  assert.equal(result.readyForPickup[1].id, 4);
  assert.equal(result.pickedUpOrders.length, 1);
  assert.equal(result.pickedUpOrders[0].id, 7);
  assert.equal(result.inKitchenCount, 2);
  assert.equal(result.deliveredOrders.length, 1);
  assert.equal(result.deliveredOrders[0].id, 6);
});

test('getWaiterPickupInfo extracts waiter name and timestamp from statusHistory', () => {
  const picked = makeOrder({
    status: 'out_for_delivery',
    updatedAt: '2026-12-17T06:14:00.000Z',
    statusHistory: [
      {
        id: 2,
        fromStatus: 'ready',
        toStatus: 'out_for_delivery',
        changedByName: 'Rohan Waiter',
        note: 'Picked up',
        createdAt: '2026-12-17T06:13:00.000Z',
      },
    ],
  });
  const info = getWaiterPickupInfo(picked);
  assert.equal(info.pickedUpByName, 'Rohan Waiter');
  assert.equal(info.pickedUpAtMs, new Date('2026-12-17T06:13:00.000Z').getTime());
});

test('mergeWaiterCleaningQueue merges dirty tables and open table_cleaning tasks without duplicates', () => {
  const tables = [
    makeTable({ id: 10, tableNumber: 'T1', zone: 'Main Hall', status: 'cleaning_required' }),
    makeTable({ id: 11, tableNumber: 'T2', zone: 'Patio', status: 'cleaning_required' }),
    makeTable({ id: 12, tableNumber: 'T3', zone: 'Main Hall', status: 'available' }),
  ];

  const tasks = [
    makeTask({ id: 101, tableId: 10, status: 'pending' }),
    makeTask({ id: 102, tableId: 12, status: 'completed' }),
    makeTask({
      id: 103,
      tableId: null,
      title: 'Sanitize & Reset Patio Counter',
      category: 'table_cleaning',
      status: 'in_progress',
      priority: 'high',
    }),
    makeTask({ id: 104, tableId: null, category: 'kitchen_prep', status: 'pending' }),
  ];

  const queue = mergeWaiterCleaningQueue(tables, tasks);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].tableLabel, 'Table T1');
  assert.equal(queue[0].task?.id, 101);
  assert.equal(queue[1].tableLabel, 'Table T2');
  assert.equal(queue[1].task, null);
  assert.equal(queue[2].task?.id, 103);
});

test('formatWaiterOrderLocation formats table, delivery, and takeaway locations clearly', () => {
  assert.deepEqual(
    formatWaiterOrderLocation(makeOrder({ tableNumber: 'T4', tableZone: 'Rooftop' })),
    { primaryLabel: 'Table T4', secondaryLabel: 'Rooftop' }
  );
  assert.deepEqual(
    formatWaiterOrderLocation(
      makeOrder({ tableNumber: null, tableZone: null, orderType: 'takeaway', customerName: 'Riya' })
    ),
    { primaryLabel: 'Takeaway Counter', secondaryLabel: 'Riya' }
  );
  assert.deepEqual(
    formatWaiterOrderLocation(
      makeOrder({ tableNumber: null, tableZone: null, orderType: 'delivery', customerName: 'Arjun' })
    ),
    { primaryLabel: 'Delivery Dispatch', secondaryLabel: 'Arjun' }
  );
});
