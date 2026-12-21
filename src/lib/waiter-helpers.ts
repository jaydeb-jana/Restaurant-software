import type { DiningTable, OrderRecord, StaffTask } from '../types/restaurant';

export interface WaiterOrderPartition {
  readyForPickup: OrderRecord[];
  pickedUpOrders: OrderRecord[];
  inKitchenCount: number;
  deliveredOrders: OrderRecord[];
}

export interface WaiterCleaningEntry {
  key: string;
  table: DiningTable | null;
  task: StaffTask | null;
  tableLabel: string;
  zoneLabel: string;
  title: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignedToName: string;
  createdAt: string;
  checklist: Array<{ label: string; done: boolean }>;
}

const PRIORITY_RANK: Record<string, number> = {
  vip: 3,
  high: 2,
  normal: 1,
};

function formatTableDisplay(rawTable?: string | null): string {
  const cleaned = (rawTable || '').trim();
  if (!cleaned) return '';
  return /^table\b/i.test(cleaned) ? cleaned : `Table ${cleaned}`;
}

/**
 * Separates orders into:
 * - readyForPickup: Kitchen finished cooking (`status === 'ready'`) waiting at pass for waiter pickup
 * - pickedUpOrders: Waiter picked up (`status === 'out_for_delivery'`) and is carrying to table/guest
 * - inKitchenCount: Orders currently queued or cooking (`accepted` / `preparing`)
 * - deliveredOrders: Orders delivered/served to table (`served`)
 */
export function partitionWaiterOrders(orders: OrderRecord[]): WaiterOrderPartition {
  const safeList = Array.isArray(orders) ? orders : [];
  const readyForPickup: OrderRecord[] = [];
  const pickedUpOrders: OrderRecord[] = [];
  const deliveredOrders: OrderRecord[] = [];
  let inKitchenCount = 0;

  for (const ord of safeList) {
    if (!ord) continue;
    if (ord.status === 'ready') {
      readyForPickup.push(ord);
    } else if (ord.status === 'out_for_delivery') {
      pickedUpOrders.push(ord);
    } else if (ord.status === 'accepted' || ord.status === 'preparing') {
      inKitchenCount += 1;
    } else if (ord.status === 'served') {
      deliveredOrders.push(ord);
    }
  }

  const sortByPriorityAndNewest = (a: OrderRecord, b: OrderRecord) => {
    const pDiff = (PRIORITY_RANK[b.priority] || 1) - (PRIORITY_RANK[a.priority] || 1);
    if (pDiff !== 0) return pDiff;
    const bMs = new Date(b.updatedAt || b.createdAt).getTime() || 0;
    const aMs = new Date(a.updatedAt || a.createdAt).getTime() || 0;
    if (bMs !== aMs) return bMs - aMs;
    return b.id - a.id;
  };

  readyForPickup.sort(sortByPriorityAndNewest);
  pickedUpOrders.sort(sortByPriorityAndNewest);

  deliveredOrders.sort((a, b) => {
    const bMs = new Date(b.updatedAt || b.createdAt).getTime() || 0;
    const aMs = new Date(a.updatedAt || a.createdAt).getTime() || 0;
    if (bMs !== aMs) return bMs - aMs;
    return b.id - a.id;
  });

  return {
    readyForPickup,
    pickedUpOrders,
    inKitchenCount,
    deliveredOrders,
  };
}

export function getWaiterPickupInfo(order: OrderRecord): {
  pickedUpByName: string;
  pickedUpAtMs: number;
} {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const pickupEntry = history.find((h) => h.toStatus === 'out_for_delivery');
  const pickedUpByName = (pickupEntry?.changedByName || '').trim();
  const entryMs = pickupEntry?.createdAt ? new Date(pickupEntry.createdAt).getTime() : NaN;
  const fallbackMs = new Date(order.updatedAt || order.createdAt).getTime();
  return {
    pickedUpByName,
    pickedUpAtMs: Number.isFinite(entryMs)
      ? entryMs
      : Number.isFinite(fallbackMs)
      ? fallbackMs
      : Date.now(),
  };
}

/**
 * Merges tables currently flagged `cleaning_required` with open `table_cleaning` staff tasks
 * so waiters see every table cleaning request in one unified, duplicate-free queue.
 */
export function mergeWaiterCleaningQueue(
  tables: DiningTable[],
  tasks: StaffTask[]
): WaiterCleaningEntry[] {
  const safeTables = Array.isArray(tables) ? tables : [];
  const safeTasks = Array.isArray(tasks) ? tasks : [];

  const openCleaningTasks = safeTasks.filter(
    (t) =>
      t &&
      t.category === 'table_cleaning' &&
      (t.status === 'pending' || t.status === 'in_progress')
  );

  const taskByTableId = new Map<number, StaffTask>();
  for (const task of openCleaningTasks) {
    if (task.tableId && !taskByTableId.has(task.tableId)) {
      taskByTableId.set(task.tableId, task);
    }
  }

  const entries: WaiterCleaningEntry[] = [];
  const handledTaskIds = new Set<number>();

  for (const table of safeTables) {
    if (!table || table.status !== 'cleaning_required') continue;
    const matchedTask = taskByTableId.get(table.id) || null;
    if (matchedTask) handledTaskIds.add(matchedTask.id);

    const tableLabel = formatTableDisplay(table.tableNumber) || `Table #${table.id}`;
    entries.push({
      key: `table-${table.id}`,
      table,
      task: matchedTask,
      tableLabel,
      zoneLabel: (table.zone || '').trim(),
      title: matchedTask?.title || `Sanitize & Reset ${tableLabel}`,
      priority: matchedTask?.priority || 'urgent',
      assignedToName: matchedTask?.assignedToName || 'Floor Waiter',
      createdAt: matchedTask?.createdAt || new Date().toISOString(),
      checklist: Array.isArray(matchedTask?.checklistJson)
        ? matchedTask!.checklistJson
        : [
            { label: 'Clear plates, glassware & table linen', done: false },
            { label: 'Sanitize tabletop & chairs with food-safe disinfectant', done: false },
            { label: 'Place fresh cutlery, napkins & QR ordering standee', done: false },
          ],
    });
  }

  const tableById = new Map(safeTables.map((t) => [t.id, t]));
  for (const task of openCleaningTasks) {
    if (handledTaskIds.has(task.id)) continue;
    const linkedTable = task.tableId ? tableById.get(task.tableId) || null : null;
    const tableLabel = linkedTable
      ? formatTableDisplay(linkedTable.tableNumber)
      : task.title.replace(/^Sanitize\s*&\s*Reset\s*/i, '').trim() || 'Floor Cleaning';

    entries.push({
      key: `task-${task.id}`,
      table: linkedTable,
      task,
      tableLabel,
      zoneLabel: linkedTable?.zone?.trim() || '',
      title: task.title,
      priority: task.priority,
      assignedToName: task.assignedToName || 'Floor Waiter',
      createdAt: task.createdAt,
      checklist: Array.isArray(task.checklistJson) ? task.checklistJson : [],
    });
  }

  const cleaningPriorityRank: Record<string, number> = {
    urgent: 4,
    high: 3,
    medium: 2,
    low: 1,
  };

  entries.sort((a, b) => {
    const pDiff = (cleaningPriorityRank[b.priority] || 2) - (cleaningPriorityRank[a.priority] || 2);
    if (pDiff !== 0) return pDiff;
    return (new Date(a.createdAt).getTime() || 0) - (new Date(b.createdAt).getTime() || 0);
  });

  return entries;
}

export function getWaiterPassWaitSeconds(order: OrderRecord, nowMs: number): number {
  const readyMs = new Date(order.updatedAt || order.createdAt).getTime();
  if (!Number.isFinite(readyMs)) return 0;
  return Math.max(0, Math.floor((nowMs - readyMs) / 1000));
}

export function formatWaiterOrderLocation(order: OrderRecord): {
  primaryLabel: string;
  secondaryLabel: string;
} {
  const rawTable = (order.tableNumber || '').trim();
  const tableLabel = formatTableDisplay(rawTable);
  const zone = (order.tableZone || '').trim();

  if (tableLabel) {
    return {
      primaryLabel: tableLabel,
      secondaryLabel: zone || 'Dine-In Table',
    };
  }
  if (order.orderType === 'delivery') {
    return {
      primaryLabel: 'Delivery Dispatch',
      secondaryLabel: order.customerName || 'Delivery Order',
    };
  }
  if (order.orderType === 'takeaway') {
    return {
      primaryLabel: 'Takeaway Counter',
      secondaryLabel: order.customerName || 'Counter Pickup',
    };
  }
  return {
    primaryLabel: order.customerName || 'Guest Order',
    secondaryLabel: 'Floor Service',
  };
}
