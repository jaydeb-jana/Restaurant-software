import type { OrderRecord } from '../types/restaurant';

export type KdsTimerUrgency = 'on_track' | 'due_soon' | 'overdue';
export type KdsChannelFilter = 'all' | 'dine_in' | 'takeaway' | 'delivery';

export interface CookingTimerState {
  elapsedSeconds: number;
  targetMinutes: number;
  percent: number;
  urgency: KdsTimerUrgency;
  overdueMinutes: number;
  formattedClock: string;
}

export interface KdsAllDayItem {
  key: string;
  itemName: string;
  variantName: string;
  totalQty: number;
  orderCount: number;
  queuedQty: number;
  cookingQty: number;
}

export interface KdsTelemetrySummary {
  activeTickets: number;
  pendingDishesCount: number;
  avgAgeSeconds: number;
  overdueCount: number;
  dueSoonCount: number;
}

export interface KdsTableAddonMeta {
  isAddon: boolean;
  sequence: number;
  tableCount: number;
  tableLabel: string;
}

const DEFAULT_PREP_MINUTES = 15;

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function getOrderPrepStartMs(
  order: Pick<OrderRecord, 'createdAt' | 'updatedAt' | 'statusHistory'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  // statusHistory is newest-first from server; find the most recent transition into 'preparing'
  const prepEntry = history.find((h) => h.toStatus === 'preparing');
  if (prepEntry?.createdAt) {
    const ts = new Date(prepEntry.createdAt).getTime();
    if (Number.isFinite(ts)) return ts;
  }
  const updatedTs = new Date(order.updatedAt || order.createdAt).getTime();
  if (Number.isFinite(updatedTs)) return updatedTs;
  const createdTs = new Date(order.createdAt).getTime();
  return Number.isFinite(createdTs) ? createdTs : Date.now();
}

export function getOrderFirstPrepStartMs(
  order: Pick<OrderRecord, 'createdAt' | 'updatedAt' | 'statusHistory'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  let earliest = Number.POSITIVE_INFINITY;
  for (const h of history) {
    if (h.toStatus === 'preparing' && h.createdAt) {
      const ts = new Date(h.createdAt).getTime();
      if (Number.isFinite(ts) && ts < earliest) earliest = ts;
    }
  }
  if (Number.isFinite(earliest)) return earliest;
  return getOrderPrepStartMs(order);
}

/**
 * Resolves the timestamp when the order entered the kitchen (earliest 'accepted' transition).
 * If an order sat in NEW for 5 minutes before the manager accepted it, the KDS clock starts at 00:00
 * from acceptance — and never resets across Start Cooking, Order Ready, Back, or Return to Queue.
 * Falls back to earliest 'preparing' transition, then createdAt (e.g. POS orders created as accepted).
 */
export function getOrderKitchenStartMs(
  order: Pick<OrderRecord, 'createdAt' | 'updatedAt' | 'statusHistory'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  let earliestAccepted = Number.POSITIVE_INFINITY;
  let earliestPreparing = Number.POSITIVE_INFINITY;
  for (const h of history) {
    if (!h.createdAt) continue;
    const ts = new Date(h.createdAt).getTime();
    if (!Number.isFinite(ts)) continue;
    if (h.toStatus === 'accepted' && ts < earliestAccepted) {
      earliestAccepted = ts;
    } else if (h.toStatus === 'preparing' && ts < earliestPreparing) {
      earliestPreparing = ts;
    }
  }
  if (Number.isFinite(earliestAccepted)) return earliestAccepted;
  if (Number.isFinite(earliestPreparing)) return earliestPreparing;
  const createdTs = new Date(order.createdAt).getTime();
  return Number.isFinite(createdTs) ? createdTs : Date.now();
}

export function getOrderReadyStartMs(
  order: Pick<OrderRecord, 'createdAt' | 'updatedAt' | 'statusHistory'>
): number {
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const readyEntry = history.find((h) => h.toStatus === 'ready');
  if (readyEntry?.createdAt) {
    const ts = new Date(readyEntry.createdAt).getTime();
    if (Number.isFinite(ts)) return ts;
  }
  const updatedTs = new Date(order.updatedAt || order.createdAt).getTime();
  return Number.isFinite(updatedTs) ? updatedTs : Date.now();
}

const GENERIC_READY_NOTES = new Set([
  'all dishes marked done',
  'updated from dish checklist',
  'returned to prep from pass',
  'returned to queue by kitchen',
]);

/**
 * Extracts the latest chef handoff note (e.g. ingredient shortage or cooking adjustment)
 * recorded when marking an order ready or via the Kitchen Note action.
 */
export function getLatestKitchenNote(
  order: Pick<OrderRecord, 'statusHistory'> | null | undefined
): string | null {
  if (!order || !Array.isArray(order.statusHistory)) return null;
  for (const h of order.statusHistory) {
    const raw = (h.note || '').trim();
    if (!raw) continue;
    if (/^chef note:\s*/i.test(raw)) {
      const cleaned = raw.replace(/^chef note:\s*/i, '').trim();
      if (cleaned) return cleaned;
    } else if (
      h.toStatus === 'ready' &&
      !GENERIC_READY_NOTES.has(raw.toLowerCase())
    ) {
      return raw;
    }
  }
  return null;
}

const DIRECT_SERVE_PREP_MINUTES = 2;

export function getOrderTargetPrepMins(
  order: Pick<OrderRecord, 'items'>,
  menuPrepTimeMap?: Map<number, number>,
  nonCookedItemIds?: Set<number>
): number {
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return DEFAULT_PREP_MINUTES;
  }
  if (!menuPrepTimeMap && (!nonCookedItemIds || nonCookedItemIds.size === 0)) {
    return DEFAULT_PREP_MINUTES;
  }
  let maxMins = 0;
  let hasNonCookedMatch = false;
  let hasCookedItem = false;
  for (const item of order.items) {
    if (item.kitchenStatus === 'cancelled') continue;
    if (item.menuItemId && nonCookedItemIds?.has(item.menuItemId)) {
      hasNonCookedMatch = true;
      continue;
    }
    const mapped = item.menuItemId ? menuPrepTimeMap?.get(item.menuItemId) : undefined;
    if (mapped && Number.isFinite(mapped) && mapped > 0) {
      hasCookedItem = true;
      if (mapped > maxMins) {
        maxMins = mapped;
      }
    } else {
      hasCookedItem = true;
    }
  }
  if (hasNonCookedMatch && !hasCookedItem) {
    return DIRECT_SERVE_PREP_MINUTES;
  }
  return maxMins > 0 ? Math.min(90, Math.max(5, Math.round(maxMins))) : DEFAULT_PREP_MINUTES;
}

export function getCookingTimerState(
  startMs: number,
  nowMs: number,
  targetMinutes: number
): CookingTimerState {
  const safeTarget = Math.max(1, targetMinutes);
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const targetSeconds = safeTarget * 60;
  const rawPercent = (elapsedSeconds / targetSeconds) * 100;
  const percent = Math.min(100, Math.max(0, Math.round(rawPercent)));

  let urgency: KdsTimerUrgency = 'on_track';
  let overdueMinutes = 0;

  if (elapsedSeconds >= targetSeconds) {
    urgency = 'overdue';
    overdueMinutes = Math.max(1, Math.ceil((elapsedSeconds - targetSeconds) / 60));
  } else if (rawPercent >= 70) {
    urgency = 'due_soon';
  }

  return {
    elapsedSeconds,
    targetMinutes: safeTarget,
    percent,
    urgency,
    overdueMinutes,
    formattedClock: formatDurationClock(elapsedSeconds),
  };
}

const PRIORITY_WEIGHT: Record<string, number> = {
  vip: 2,
  high: 1,
  normal: 0,
};

export function partitionKdsOrders(orders: unknown): {
  incoming: OrderRecord[];
  preparing: OrderRecord[];
  ready: OrderRecord[];
} {
  const safeOrders: OrderRecord[] = Array.isArray(orders)
    ? (orders as OrderRecord[])
    : orders &&
        typeof orders === 'object' &&
        Array.isArray((orders as { orders?: unknown }).orders)
      ? (orders as { orders: OrderRecord[] }).orders
      : [];

  const toTimestamp = (value: string | undefined | null) => {
    const ts = value ? new Date(value).getTime() : 0;
    return Number.isFinite(ts) ? ts : 0;
  };

  const sortNewestWithPriority = (a: OrderRecord, b: OrderRecord) => {
    const pDiff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
    if (pDiff !== 0) return pDiff;
    const timeDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return (Number(b.id) || 0) - (Number(a.id) || 0);
  };

  // Only orders explicitly accepted from Live Orders enter the Kitchen Display queue
  const incoming = safeOrders
    .filter((o) => o && o.status === 'accepted')
    .sort(sortNewestWithPriority);

  const preparing = safeOrders
    .filter((o) => o && o.status === 'preparing')
    .sort((a, b) => {
      const startDiff = getOrderPrepStartMs(b) - getOrderPrepStartMs(a);
      if (startDiff !== 0) return startDiff;
      const createdDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });

  const ready = safeOrders
    .filter((o) => o && o.status === 'ready')
    .sort((a, b) => {
      const readyDiff = getOrderReadyStartMs(b) - getOrderReadyStartMs(a);
      if (readyDiff !== 0) return readyDiff;
      const createdDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
      if (createdDiff !== 0) return createdDiff;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });

  return { incoming, preparing, ready };
}

const SEATED_TABLE_STATUSES = new Set(['accepted', 'preparing', 'ready', 'served']);

/**
 * Identifies add-on tickets placed for a table that already has an earlier active/seated order
 * (accepted, preparing, ready, or served). Orders are sorted oldest-first per table & zone.
 */
export function computeTableAddonMeta(orders: unknown): Map<number, KdsTableAddonMeta> {
  const result = new Map<number, KdsTableAddonMeta>();
  if (!Array.isArray(orders)) return result;

  const groups = new Map<string, { tableLabel: string; orders: OrderRecord[] }>();

  for (const raw of orders as OrderRecord[]) {
    if (!raw || !SEATED_TABLE_STATUSES.has(raw.status)) continue;
    const rawTable = (raw.tableNumber || '').trim();
    if (!rawTable) continue;
    const normNum = rawTable.replace(/^table\s*/i, '').trim().toLowerCase();
    if (!normNum) continue;
    const normZone = (raw.tableZone || '').trim().toLowerCase();
    const key = normZone ? `${normZone}::${normNum}` : normNum;
    const tableLabel = /^table\b/i.test(rawTable) ? rawTable : `Table ${rawTable}`;

    let group = groups.get(key);
    if (!group) {
      group = { tableLabel, orders: [] };
      groups.set(key, group);
    }
    group.orders.push(raw);
  }

  for (const group of groups.values()) {
    group.orders.sort((a, b) => {
      const aTs = new Date(a.createdAt).getTime() || 0;
      const bTs = new Date(b.createdAt).getTime() || 0;
      if (aTs !== bTs) return aTs - bTs;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
    const total = group.orders.length;
    group.orders.forEach((order, idx) => {
      result.set(order.id, {
        isAddon: idx > 0,
        sequence: idx + 1,
        tableCount: total,
        tableLabel: group.tableLabel,
      });
    });
  }

  return result;
}

export function formatOrderTypeLabel(orderType: string): string {
  switch (orderType) {
    case 'dine_in':
      return 'Dine-In';
    case 'qr_table':
      return 'QR Table';
    case 'takeaway':
      return 'Takeaway';
    case 'delivery':
      return 'Delivery';
    case 'waiter':
      return 'Waiter';
    case 'online':
      return 'Online';
    default:
      return orderType.replace(/_/g, ' ');
  }
}

export function formatKdsSeatingLocation(
  order: Pick<OrderRecord, 'orderType' | 'tableNumber' | 'tableZone' | 'deliveryAddress'> | null | undefined
): string {
  if (!order) return '';
  const rawTable = (order.tableNumber || '').trim();
  const zone = (order.tableZone || '').trim();
  if (rawTable) {
    const tableLabel = /^table\b/i.test(rawTable) ? rawTable : `Table ${rawTable}`;
    return zone ? `${tableLabel} (${zone})` : tableLabel;
  }
  const address = (order.deliveryAddress || '').trim();
  if (address) return address;
  return formatOrderTypeLabel(order.orderType);
}

export function matchesKdsChannelFilter(
  orderType: string,
  filter: KdsChannelFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'dine_in') {
    return orderType === 'dine_in' || orderType === 'qr_table' || orderType === 'waiter';
  }
  if (filter === 'takeaway') {
    return orderType === 'takeaway';
  }
  if (filter === 'delivery') {
    return orderType === 'delivery' || orderType === 'online';
  }
  return true;
}

export function buildAllDayItemKey(itemName: string, variantName?: string | null): string {
  const cleanName = String(itemName || '').trim().toLowerCase();
  const cleanVariant = String(variantName || '').trim().toLowerCase();
  return `${cleanName}::${cleanVariant}`;
}

export function matchesKdsSearchAndDish(
  order: OrderRecord,
  searchQuery: string,
  selectedAllDayKey: string | null
): boolean {
  const activeItems = Array.isArray(order.items)
    ? order.items.filter((i) => i.kitchenStatus !== 'cancelled')
    : [];

  if (selectedAllDayKey) {
    const hasDish = activeItems.some(
      (i) => buildAllDayItemKey(i.itemName, i.variantName) === selectedAllDayKey
    );
    if (!hasDish) return false;
  }

  const q = searchQuery.trim().toLowerCase();
  if (!q) return true;

  const haystack = [
    order.orderNumber,
    order.tableNumber || '',
    order.tableZone || '',
    order.customerName || '',
    order.notes || '',
    formatOrderTypeLabel(order.orderType),
    ...activeItems.map((i) => `${i.itemName} ${i.variantName || ''} ${i.specialInstructions || ''}`),
  ]
    .join(' ')
    .toLowerCase();

  return haystack.includes(q);
}

/**
 * Computes "All-Day" aggregate batch counts across all active KDS queue & preparing tickets
 * (excludes cancelled dishes and dishes already plated/ready/served).
 */
export function computeKdsAllDayCounts(orders: OrderRecord[]): KdsAllDayItem[] {
  const buckets = new Map<
    string,
    {
      key: string;
      itemName: string;
      variantName: string;
      totalQty: number;
      orderIds: Set<number>;
      queuedQty: number;
      cookingQty: number;
    }
  >();

  for (const ord of orders) {
    if (!ord || (ord.status !== 'accepted' && ord.status !== 'preparing')) continue;
    const items = Array.isArray(ord.items) ? ord.items : [];
    for (const item of items) {
      if (
        item.kitchenStatus === 'cancelled' ||
        item.kitchenStatus === 'ready' ||
        item.kitchenStatus === 'picked_up' ||
        item.kitchenStatus === 'served'
      ) {
        continue;
      }
      const key = buildAllDayItemKey(item.itemName, item.variantName);
      if (!key || key === '::') continue;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          itemName: item.itemName.trim(),
          variantName: (item.variantName || '').trim(),
          totalQty: 0,
          orderIds: new Set<number>(),
          queuedQty: 0,
          cookingQty: 0,
        };
        buckets.set(key, bucket);
      }
      const qty = Math.max(1, Number(item.quantity) || 1);
      bucket.totalQty += qty;
      bucket.orderIds.add(ord.id);
      if (ord.status === 'preparing') {
        bucket.cookingQty += qty;
      } else {
        bucket.queuedQty += qty;
      }
    }
  }

  return Array.from(buckets.values())
    .map((b) => ({
      key: b.key,
      itemName: b.itemName,
      variantName: b.variantName,
      totalQty: b.totalQty,
      orderCount: b.orderIds.size,
      queuedQty: b.queuedQty,
      cookingQty: b.cookingQty,
    }))
    .sort((a, b) => b.totalQty - a.totalQty || a.itemName.localeCompare(b.itemName));
}

export function computeKdsTelemetry(
  incoming: OrderRecord[],
  preparing: OrderRecord[],
  ready: OrderRecord[],
  nowMs: number,
  menuPrepTimeMap?: Map<number, number>,
  nonCookedItemIds?: Set<number>
): KdsTelemetrySummary {
  const activeOrders = [...incoming, ...preparing, ...ready];
  let pendingDishesCount = 0;
  let totalAgeSeconds = 0;
  let ageSampleCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;

  for (const ord of [...incoming, ...preparing]) {
    const items = Array.isArray(ord.items) ? ord.items : [];
    for (const item of items) {
      if (
        item.kitchenStatus !== 'cancelled' &&
        item.kitchenStatus !== 'ready' &&
        item.kitchenStatus !== 'picked_up' &&
        item.kitchenStatus !== 'served'
      ) {
        pendingDishesCount += Math.max(1, Number(item.quantity) || 1);
      }
    }
    const startMs = getOrderKitchenStartMs(ord);
    if (Number.isFinite(startMs)) {
      totalAgeSeconds += Math.max(0, Math.floor((nowMs - startMs) / 1000));
      ageSampleCount += 1;
    }
  }

  for (const ord of [...incoming, ...preparing]) {
    const startMs = getOrderKitchenStartMs(ord);
    if (!Number.isFinite(startMs)) continue;
    const timer = getCookingTimerState(
      startMs,
      nowMs,
      getOrderTargetPrepMins(ord, menuPrepTimeMap, nonCookedItemIds)
    );
    if (timer.urgency === 'overdue') overdueCount += 1;
    else if (timer.urgency === 'due_soon') dueSoonCount += 1;
  }

  return {
    activeTickets: activeOrders.length,
    pendingDishesCount,
    avgAgeSeconds: ageSampleCount > 0 ? Math.round(totalAgeSeconds / ageSampleCount) : 0,
    overdueCount,
    dueSoonCount,
  };
}

/**
 * Extracts recently bumped/released kitchen tickets (served or out_for_delivery)
 * sorted newest-released first so staff can recall an accidentally bumped ticket.
 */
export function extractRecallableTickets(orders: unknown, limit = 15): OrderRecord[] {
  if (!Array.isArray(orders)) return [];
  return (orders as OrderRecord[])
    .filter((o) => o && (o.status === 'served' || o.status === 'out_for_delivery'))
    .sort((a, b) => {
      const aTs = new Date(a.updatedAt || a.createdAt).getTime();
      const bTs = new Date(b.updatedAt || b.createdAt).getTime();
      return bTs - aTs;
    })
    .slice(0, Math.max(1, limit));
}
