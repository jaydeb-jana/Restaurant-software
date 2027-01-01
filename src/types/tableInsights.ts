export type TableInsightsRange = 'today' | 'yesterday' | '7d' | '30d' | 'all' | 'custom';

export interface TableInsightsTableInfo {
  id: number;
  branchId: number;
  tableNumber: string;
  zone: string;
  capacity: number;
  shape: string;
  status: string;
  currentGuests: number;
  assignedWaiterId: number | null;
  assignedWaiterName: string | null;
  qrToken: string;
}

export interface TableOrderItemAddon {
  name: string;
  price: number;
}

export interface TableLiveGuestItem {
  name: string;
  variantName: string;
  quantity: number;
  unitPriceInr?: number;
  kitchenStatus: string;
  lineTotalInr: number;
  addons?: TableOrderItemAddon[];
  specialInstructions?: string;
}

export interface TableLiveGuestOrderSummary {
  orderId: number;
  orderNumber: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  totalInr: number;
  paidInr: number;
  balanceDueInr: number;
  itemsCount: number;
  itemsSummary: string;
  items: TableLiveGuestItem[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  seatedMinutes: number;
}

export interface TableLiveGuestEntry {
  customerKey: string;
  orderId: number;
  orderNumber: string;
  orderNumbers: string[];
  ordersCount: number;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  totalInr: number;
  paidInr: number;
  balanceDueInr: number;
  itemsCount: number;
  itemsSummary: string;
  items: TableLiveGuestItem[];
  orders: TableLiveGuestOrderSummary[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  seatedMinutes: number;
}

export interface TableLiveSnapshot {
  uniqueCustomersCount: number;
  currentGuestCount: number;
  recordedGuestCount: number;
  uniquePartiesCount: number;
  activeOrdersCount: number;
  activeBillTotalInr: number;
  activePaidInr: number;
  activeDueInr: number;
  seatedSince: string | null;
  longestSeatedMinutes: number;
  currentGuests: TableLiveGuestEntry[];
}

export interface TablePeriodMetrics {
  guestsCount: number;
  ordersCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  cancelledItemsCount: number;
  activeOrdersCount: number;
  revenueInr: number;
  avgBillInr: number;
  avgDurationMins: number;
  qrScansCount: number;
  peakHourLabel: string;
  peakHourOrders: number;
}

export interface TableHourlyBucket {
  hour: number;
  label: string;
  orders: number;
  guests: number;
  revenueInr: number;
}

export interface TableDailyTrendPoint {
  date: string;
  label: string;
  orders: number;
  guests: number;
  revenueInr: number;
}

export interface TablePaymentBreakdownItem {
  method: string;
  amountInr: number;
  count: number;
  percentage: number;
}

export interface TableTopItem {
  itemName: string;
  qty: number;
  revenueInr: number;
}

export interface TableOrderHistoryEntry {
  id: number;
  orderNumber: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotalInr: number;
  discountInr: number;
  taxInr: number;
  serviceChargeInr: number;
  totalInr: number;
  paidInr: number;
  balanceDueInr: number;
  itemsCount: number;
  cancelledItemsCount: number;
  itemsSummary: string;
  items: TableLiveGuestItem[];
  notes: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  durationMins: number;
}

export interface TableReservationEntry {
  id: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  guestCount: number;
  reservationDate: string;
  startTime: string;
  durationMins: number;
  status: string;
  specialRequests: string;
  estimatedWaitMins: number;
  createdAt: string;
}

export interface TableCleaningHistoryEntry {
  id: number;
  title: string;
  category: string;
  status: string;
  priority: string;
  assignedToName: string;
  verifiedByName: string;
  createdAt: string;
  completedAt: string | null;
}

export interface TableInsightsResponse {
  range: TableInsightsRange;
  startDate: string | null;
  endDate: string | null;
  generatedAt: string;
  todayDateIst: string;
  table: TableInsightsTableInfo;
  live: TableLiveSnapshot;
  today: TablePeriodMetrics;
  overall: TablePeriodMetrics;
  selectedRange: TablePeriodMetrics;
  hourlyDistribution: TableHourlyBucket[];
  todayHourlyDistribution: TableHourlyBucket[];
  dailyTrend: TableDailyTrendPoint[];
  dailyTrendLabel: string;
  paymentBreakdown: TablePaymentBreakdownItem[];
  topItems: TableTopItem[];
  history: TableOrderHistoryEntry[];
  reservations: TableReservationEntry[];
  cleaningHistory: TableCleaningHistoryEntry[];
}
