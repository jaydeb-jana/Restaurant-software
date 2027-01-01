import type { DiningTable, OrderRecord, StaffTask } from '../types/restaurant';

export interface WaiterDishCounts {
  activeItems: OrderRecord['items'];
  readyItems: OrderRecord['items'];
  pickedUpItems: OrderRecord['items'];
  servedItems: OrderRecord['items'];
  cookingItems: OrderRecord['items'];
  totalCount: number;
  readyCount: number;
  pickedUpCount: number;
  servedCount: number;
  cookingCount: number;
  isPartialReady: boolean;
}

export interface WaiterOrderPartition {
  partialReadyOrders: OrderRecord[];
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

export function getWaiterDishCounts(order: OrderRecord): WaiterDishCounts {
  const activeItems = (Array.isArray(order.items) ? order.items : [])
    .filter((i) => i && i.kitchenStatus !== 'cancelled')
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  const readyItems = activeItems.filter((i) => i.kitchenStatus === 'ready');
  const pickedUpItems = activeItems.filter((i) => i.kitchenStatus === 'picked_up');
  const servedItems = activeItems.filter((i) => i.kitchenStatus === 'served');
  const cookingItems = activeItems.filter(
    (i) =>
      i.kitchenStatus !== 'ready' &&
      i.kitchenStatus !== 'picked_up' &&
      i.kitchenStatus !== 'served'
  );
  const isPartialReady =
    (order.status === 'accepted' || order.status === 'preparing') &&
    (readyItems.length > 0 || pickedUpItems.length > 0);

  return {
    activeItems,
    readyItems,
    pickedUpItems,
    servedItems,
    cookingItems,
    totalCount: activeItems.length,
    readyCount: readyItems.length,
    pickedUpCount: pickedUpItems.length,
    servedCount: servedItems.length,
    cookingCount: cookingItems.length,
    isPartialReady,
  };
}

/**
 * Separates orders into:
 * - partialReadyOrders: Still cooking (`accepted` / `preparing`), but >=1 dish is already `ready` at pass
 * - readyForPickup: All remaining kitchen items finished (`status === 'ready'`)
 * - pickedUpOrders: Waiter picked up (`status === 'out_for_delivery'`) and is carrying to table/guest
 * - inKitchenCount: Orders with dishes still cooking (`accepted` / `preparing`)
 * - deliveredOrders: Orders delivered/served to table (`served`)
 */
export function partitionWaiterOrders(orders: OrderRecord[]): WaiterOrderPartition {
  const safeList = Array.isArray(orders) ? orders : [];
  const partialReadyOrders: OrderRecord[] = [];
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
      const counts = getWaiterDishCounts(ord);
      if (counts.readyCount > 0) {
        partialReadyOrders.push(ord);
      } else if (counts.pickedUpCount > 0) {
        pickedUpOrders.push(ord);
      }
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

  partialReadyOrders.sort(sortByPriorityAndNewest);
  readyForPickup.sort(sortByPriorityAndNewest);
  pickedUpOrders.sort(sortByPriorityAndNewest);

  deliveredOrders.sort((a, b) => {
    const bMs = new Date(b.updatedAt || b.createdAt).getTime() || 0;
    const aMs = new Date(a.updatedAt || a.createdAt).getTime() || 0;
    if (bMs !== aMs) return bMs - aMs;
    return b.id - a.id;
  });

  return {
    partialReadyOrders,
    readyForPickup,
    pickedUpOrders,
    inKitchenCount,
    deliveredOrders,
  };
}

/**
 * Resolves the earliest timestamp when this order first had a dish ready at the pass
 * (never resets on Pick Up, Serve, Guest Away, Guest Back, or Chef Note updates).
 * Falls back to earliest preparing/accepted entry, then createdAt — never updatedAt.
 */
export function getWaiterPassStartMs(
  order: Pick<OrderRecord, 'createdAt' | 'statusHistory'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  let earliestReady = Number.POSITIVE_INFINITY;
  let earliestPreparing = Number.POSITIVE_INFINITY;
  let earliestAccepted = Number.POSITIVE_INFINITY;

  for (const h of history) {
    if (!h?.createdAt) continue;
    const ts = new Date(h.createdAt).getTime();
    if (!Number.isFinite(ts)) continue;
    const note = (h.note || '').toLowerCase();

    if (
      (h.toStatus === 'ready' || note.includes('marked ready at pass')) &&
      ts < earliestReady
    ) {
      earliestReady = ts;
    } else if (h.toStatus === 'preparing' && ts < earliestPreparing) {
      earliestPreparing = ts;
    } else if (h.toStatus === 'accepted' && ts < earliestAccepted) {
      earliestAccepted = ts;
    }
  }

  if (Number.isFinite(earliestReady)) return earliestReady;
  if (Number.isFinite(earliestPreparing)) return earliestPreparing;
  if (Number.isFinite(earliestAccepted)) return earliestAccepted;
  const createdMs = new Date(order.createdAt).getTime();
  return Number.isFinite(createdMs) ? createdMs : Date.now();
}

export function getWaiterPickupInfo(order: OrderRecord): {
  pickedUpByName: string;
  pickedUpAtMs: number;
} {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const pickupEntry = history.find((h) => h.toStatus === 'out_for_delivery');
  const pickedUpByName = (pickupEntry?.changedByName || '').trim();
  const entryMs = pickupEntry?.createdAt ? new Date(pickupEntry.createdAt).getTime() : NaN;
  return {
    pickedUpByName,
    pickedUpAtMs: Number.isFinite(entryMs) ? entryMs : getWaiterPassStartMs(order),
  };
}

export interface WaiterGuestAwayState {
  reason: string;
  markedByName: string;
  markedAtMs: number;
  checkAtMs: number;
  pauseCooking: boolean;
}

export interface WaiterGuestAwaySummary {
  activeHold: WaiterGuestAwayState | null;
  pastHold: (WaiterGuestAwayState & { wasExpired: boolean }) | null;
  holdCount: number;
}

const GUEST_AWAY_REGEX = /^guest away\s*\(until\s+([^,)]+)(?:,\s*pause cooking)?\):\s*(.+)$/i;

/**
 * Computes both active temporary "Guest Away" hold state and any previous hold history.
 * Once the hold timer expires (nowMs >= checkAtMs) OR "Guest Back:" is logged,
 * the order returns to a normal active order (activeHold = null) while preserving
 * pastHold metadata so staff always know the order was previously held.
 */
export function getGuestAwaySummary(
  order: Pick<OrderRecord, 'status' | 'statusHistory'> | null | undefined,
  nowMs: number = Date.now()
): WaiterGuestAwaySummary {
  if (!order || !Array.isArray(order.statusHistory)) {
    return { activeHold: null, pastHold: null, holdCount: 0 };
  }
  if (
    order.status === 'served' ||
    order.status === 'completed' ||
    order.status === 'cancelled'
  ) {
    return { activeHold: null, pastHold: null, holdCount: 0 };
  }

  let holdCount = 0;
  let clearedByGuestBack = false;
  let latestRecord: WaiterGuestAwayState | null = null;

  for (const h of order.statusHistory) {
    const raw = (h.note || '').trim();
    if (!raw) continue;
    if (!latestRecord && /^guest back:/i.test(raw)) {
      clearedByGuestBack = true;
      continue;
    }
    const match = raw.match(GUEST_AWAY_REGEX);
    if (match) {
      holdCount += 1;
      if (!latestRecord) {
        const parsedCheckMs = new Date(match[1]).getTime();
        const parsedMarkedMs = h.createdAt ? new Date(h.createdAt).getTime() : nowMs;
        const markedAtMs = Number.isFinite(parsedMarkedMs) ? parsedMarkedMs : nowMs;
        latestRecord = {
          reason: match[2].trim() || 'Temporarily away',
          markedByName: (h.changedByName || 'Waiter').trim(),
          markedAtMs,
          checkAtMs: Number.isFinite(parsedCheckMs) ? parsedCheckMs : markedAtMs + 10 * 60_000,
          pauseCooking: /,\s*pause cooking\)/i.test(raw),
        };
      }
    }
  }

  if (!latestRecord) {
    return { activeHold: null, pastHold: null, holdCount: 0 };
  }

  const isExpired = nowMs >= latestRecord.checkAtMs;
  if (!clearedByGuestBack && !isExpired) {
    return { activeHold: latestRecord, pastHold: null, holdCount };
  }

  return {
    activeHold: null,
    pastHold: {
      ...latestRecord,
      wasExpired: !clearedByGuestBack && isExpired,
    },
    holdCount,
  };
}

/**
 * Returns active temporary "Guest Away" hold state from order statusHistory,
 * or null if guest is back, hold timer expired, or order is completed/cancelled/served.
 */
export function getActiveGuestAwayState(
  order: Pick<OrderRecord, 'status' | 'statusHistory'> | null | undefined,
  nowMs: number = Date.now()
): WaiterGuestAwayState | null {
  return getGuestAwaySummary(order, nowMs).activeHold;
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
  const readyMs = getWaiterPassStartMs(order);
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
