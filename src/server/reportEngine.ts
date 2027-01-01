import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  branches,
  cashRegisterShifts,
  customerComplaints,
  customerFeedback,
  customerWalletTransactions,
  customers,
  diningTables,
  expenses,
  inventoryItems,
  loyaltyTransactions,
  menuCategories,
  menuItems,
  orderItems,
  orderRiskAssessments,
  orders,
  payments,
  purchaseOrders,
  qrScans,
  recipes,
  reservations,
  staffAttendance,
  staffTasks,
  stockMovements,
  suppliers,
  tenants,
} from '../db/schema.ts';
import { REPORT_CATALOGUE, REPORT_MAP } from '../lib/report-catalogue.ts';
import type {
  GeneratedReportPayload,
  Gstr1JsonPayload,
  ReportColumn,
  ReportDatePreset,
  ReportRow,
  ReportSummaryStat,
  RunReportParams,
  TAccountLine,
} from '../lib/report-types.ts';

let reportTablesEnsured = false;

export async function ensureReportTables(): Promise<void> {
  // Tables custom_reports and ai_report_sessions are provisioned via Drizzle schema (src/db/schema.ts).
  reportTablesEnsured = true;
}

const r2 = (n: number): number => {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
};

const r3 = (n: number): number => {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 1000) / 1000;
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function toLocalDateIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatDisplayDate(iso: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${pad2(d)}/${pad2(m)}/${y}`;
}

export function resolveReportDateBounds(
  preset: ReportDatePreset = 'this_month',
  startDate?: string | null,
  endDate?: string | null,
  now: Date = new Date()
): {
  preset: ReportDatePreset;
  start: Date | null;
  end: Date | null;
  startIso: string | null;
  endIso: string | null;
  label: string;
} {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isoValid = (s?: string | null): s is string =>
    typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

  const makeRange = (
    p: ReportDatePreset,
    s: Date | null,
    e: Date | null,
    customLabel?: string
  ) => {
    const startIso = s ? toLocalDateIso(s) : null;
    const endIso = e ? toLocalDateIso(e) : null;
    const start = s
      ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0)
      : null;
    const end = e
      ? new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999)
      : null;
    const label =
      customLabel ||
      (startIso && endIso
        ? `${formatDisplayDate(startIso)} to ${formatDisplayDate(endIso)}`
        : 'All Time');
    return { preset: p, start, end, startIso, endIso, label };
  };

  if (preset === 'custom' && (isoValid(startDate) || isoValid(endDate))) {
    let sIso = isoValid(startDate) ? startDate : endDate!;
    let eIso = isoValid(endDate) ? endDate : startDate!;
    if (sIso > eIso) [sIso, eIso] = [eIso, sIso];
    const [sy, sm, sd] = sIso.split('-').map(Number);
    const [ey, em, ed] = eIso.split('-').map(Number);
    return makeRange('custom', new Date(sy, sm - 1, sd), new Date(ey, em - 1, ed));
  }

  switch (preset) {
    case 'today':
      return makeRange('today', today, today);
    case 'yesterday': {
      const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
      return makeRange('yesterday', y, y);
    }
    case 'this_week': {
      const dow = today.getDay();
      const diff = dow === 0 ? 6 : dow - 1;
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - diff);
      return makeRange('this_week', start, today);
    }
    case 'last_7_days': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
      return makeRange('last_7_days', start, today);
    }
    case 'last_30_days': {
      const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      return makeRange('last_30_days', start, today);
    }
    case 'last_month': {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return makeRange('last_month', s, e);
    }
    case 'this_quarter': {
      const qStartMonth = Math.floor(today.getMonth() / 3) * 3;
      const s = new Date(today.getFullYear(), qStartMonth, 1);
      return makeRange('this_quarter', s, today);
    }
    case 'this_year': {
      const s = new Date(today.getFullYear(), 0, 1);
      return makeRange('this_year', s, today);
    }
    case 'financial_year': {
      // Indian Financial Year: April 1 to March 31
      const fyYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
      const s = new Date(fyYear, 3, 1);
      return makeRange('financial_year', s, today);
    }
    case 'all_time':
      return makeRange('all_time', null, null, 'All Time');
    case 'this_month':
    default: {
      const s = new Date(today.getFullYear(), today.getMonth(), 1);
      return makeRange('this_month', s, today);
    }
  }
}

export function resolvePreviousComparisonRange(
  startIso: string | null,
  endIso: string | null
): { startDate: string; endDate: string } | null {
  if (!startIso || !endIso) return null;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const spanDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  // If range starts on 1st of month and spans ~1 month, compare previous calendar month
  if (sd === 1 && spanDays >= 27 && spanDays <= 32) {
    const prevStart = new Date(sy, sm - 2, 1);
    const prevEnd = new Date(sy, sm - 1, 0);
    return { startDate: toLocalDateIso(prevStart), endDate: toLocalDateIso(prevEnd) };
  }
  const prevEnd = new Date(start.getTime() - 86_400_000);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 86_400_000);
  return { startDate: toLocalDateIso(prevStart), endDate: toLocalDateIso(prevEnd) };
}

function inRange(
  ts: Date | string | null | undefined,
  start: Date | null,
  end: Date | null
): boolean {
  if (!ts) return false;
  let dt: Date;
  if (ts instanceof Date) {
    dt = ts;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) {
    const [y, m, d] = ts.split('-').map(Number);
    dt = new Date(y, m - 1, d, 12, 0, 0);
  } else {
    dt = new Date(ts);
  }
  if (Number.isNaN(dt.getTime())) return false;
  if (start && dt < start) return false;
  if (end && dt > end) return false;
  return true;
}

function dateIsoOf(ts: Date | string | null | undefined): string {
  if (!ts) return '';
  if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const d = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return toLocalDateIso(d);
}

function monthKeyOf(ts: Date | string | null | undefined): string {
  return dateIsoOf(ts).slice(0, 7);
}

function computeTotals(columns: ReportColumn[], rows: ReportRow[]): Record<string, number> | undefined {
  const totals: Record<string, number> = {};
  let hasAny = false;
  for (const col of columns) {
    if (!col.summable) continue;
    hasAny = true;
    totals[col.key] = r2(
      rows.reduce((sum, row) => {
        const v = Number(row[col.key]);
        return sum + (Number.isFinite(v) ? v : 0);
      }, 0)
    );
  }
  return hasAny ? totals : undefined;
}

function applyPostProcessing(
  rows: ReportRow[],
  columns: ReportColumn[],
  params: RunReportParams
): {
  rows: ReportRow[];
  columns: ReportColumn[];
  totalRowsBeforeLimit: number;
  totalsRow?: Record<string, number>;
} {
  let processed = [...rows];

  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    processed = processed.filter((row) =>
      Object.values(row).some((val) =>
        val !== null && val !== undefined && String(val).toLowerCase().includes(q)
      )
    );
  }

  if (params.sortBy && columns.some((c) => c.key === params.sortBy)) {
    const key = params.sortBy;
    const dir = params.sortDir === 'asc' ? 1 : -1;
    processed.sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
    });
  }

  let finalColumns = columns;
  if (params.selectedColumns && params.selectedColumns.length > 0) {
    const allowed = new Set(params.selectedColumns);
    const filteredCols = columns.filter((c) => allowed.has(c.key));
    if (filteredCols.length > 0) {
      finalColumns = filteredCols;
    }
  }

  const totalRowsBeforeLimit = processed.length;
  const totalsRow = computeTotals(finalColumns, processed);

  if (params.limit && params.limit > 0 && processed.length > params.limit) {
    processed = processed.slice(0, params.limit);
  }

  return { rows: processed, columns: finalColumns, totalRowsBeforeLimit, totalsRow };
}

function orderTaxBreakdown(
  ord: {
    subtotalInr: number;
    discountInr: number;
    taxInr: number;
    serviceChargeInr: number;
    deliveryChargeInr: number;
    totalInr: number;
  },
  defaultTaxRate: number,
  taxInclusive: boolean
) {
  const grossAfterDisc = Math.max(0, r2(ord.subtotalInr - ord.discountInr));
  const tax = r2(Math.max(0, ord.taxInr));
  let taxable = grossAfterDisc;
  let rate = defaultTaxRate;

  if (tax > 0) {
    if (taxInclusive && grossAfterDisc > tax) {
      taxable = r2(grossAfterDisc - tax);
      rate = taxable > 0 ? r2((tax / taxable) * 100) : defaultTaxRate;
    } else if (!taxInclusive) {
      taxable = grossAfterDisc;
      rate = taxable > 0 ? r2((tax / taxable) * 100) : defaultTaxRate;
    } else {
      taxable = r2(Math.max(0, ord.totalInr - tax - ord.serviceChargeInr - ord.deliveryChargeInr));
      rate = taxable > 0 ? r2((tax / taxable) * 100) : defaultTaxRate;
    }
  } else {
    rate = 0;
  }

  // Round to nearest common Indian GST slab if close (0, 5, 12, 18, 28)
  const slabs = [0, 5, 12, 18, 28];
  const nearest = slabs.reduce((prev, curr) =>
    Math.abs(curr - rate) < Math.abs(prev - rate) ? curr : prev
  );
  if (Math.abs(nearest - rate) <= 0.6) rate = nearest;

  const cgst = r2(tax / 2);
  const sgst = r2(tax - cgst);
  return { taxable, tax, cgst, sgst, rate, igst: 0 };
}

export async function generateReport(
  tenantId: number,
  params: RunReportParams
): Promise<GeneratedReportPayload> {
  const effectiveReportId =
    params.combineMode === 'product_sales_purchase'
      ? 'product_sales_purchase_combined'
      : params.combineMode === 'sales_vs_purchase_profit'
      ? 'sales_vs_purchase'
      : params.reportId;

  const def = REPORT_MAP.get(effectiveReportId) || REPORT_CATALOGUE[0];
  const branchId =
    params.branchId && Number.isFinite(Number(params.branchId)) && Number(params.branchId) > 0
      ? Number(params.branchId)
      : null;

  const dateBounds = resolveReportDateBounds(
    params.preset || 'this_month',
    params.startDate,
    params.endDate
  );

  // Fetch tenant-scoped live operational tables in parallel
  const [
    tenantRows,
    branchRows,
    allOrders,
    allOrderItems,
    allPayments,
    allExpenses,
    allPOs,
    allSuppliers,
    allInventory,
    allStockMoves,
    allRecipes,
    allMenuItems,
    allMenuCats,
    allCustomers,
    allShifts,
    allTables,
    allReservations,
    allTasks,
    allAttendance,
    allLoyalty,
    allWallets,
    allFeedback,
    allComplaints,
    allAudit,
    allRisk,
    allQrScans,
  ] = await Promise.all([
    db.select().from(tenants).where(eq(tenants.id, tenantId)),
    db.select().from(branches).where(eq(branches.tenantId, tenantId)),
    db.select().from(orders).where(eq(orders.tenantId, tenantId)).orderBy(desc(orders.createdAt)),
    db.select().from(orderItems).where(eq(orderItems.tenantId, tenantId)),
    db.select().from(payments).where(eq(payments.tenantId, tenantId)),
    db.select().from(expenses).where(eq(expenses.tenantId, tenantId)),
    db.select().from(purchaseOrders).where(eq(purchaseOrders.tenantId, tenantId)),
    db.select().from(suppliers).where(eq(suppliers.tenantId, tenantId)),
    db.select().from(inventoryItems).where(eq(inventoryItems.tenantId, tenantId)),
    db.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId)).orderBy(desc(stockMovements.createdAt)),
    db.select().from(recipes).where(eq(recipes.tenantId, tenantId)),
    db.select().from(menuItems).where(eq(menuItems.tenantId, tenantId)),
    db.select().from(menuCategories).where(eq(menuCategories.tenantId, tenantId)),
    db.select().from(customers).where(eq(customers.tenantId, tenantId)),
    db.select().from(cashRegisterShifts).where(eq(cashRegisterShifts.tenantId, tenantId)).orderBy(desc(cashRegisterShifts.openedAt)),
    db.select().from(diningTables).where(eq(diningTables.tenantId, tenantId)),
    db.select().from(reservations).where(eq(reservations.tenantId, tenantId)),
    db.select().from(staffTasks).where(eq(staffTasks.tenantId, tenantId)),
    db.select().from(staffAttendance).where(eq(staffAttendance.tenantId, tenantId)),
    db.select().from(loyaltyTransactions).where(eq(loyaltyTransactions.tenantId, tenantId)).orderBy(desc(loyaltyTransactions.createdAt)),
    db.select().from(customerWalletTransactions).where(eq(customerWalletTransactions.tenantId, tenantId)).orderBy(desc(customerWalletTransactions.createdAt)),
    db.select().from(customerFeedback).where(eq(customerFeedback.tenantId, tenantId)).orderBy(desc(customerFeedback.createdAt)),
    db.select().from(customerComplaints).where(eq(customerComplaints.tenantId, tenantId)).orderBy(desc(customerComplaints.createdAt)),
    db.select().from(auditLogs).where(eq(auditLogs.tenantId, tenantId)).orderBy(desc(auditLogs.createdAt)).limit(500),
    db.select().from(orderRiskAssessments).where(eq(orderRiskAssessments.tenantId, tenantId)).orderBy(desc(orderRiskAssessments.createdAt)),
    db.select().from(qrScans).where(eq(qrScans.tenantId, tenantId)),
  ]);

  const tenant = tenantRows[0];
  const restaurantName = tenant?.name || 'RestoCraft';
  const currency = tenant?.currency || 'INR';
  const gstin = tenant?.gstin || '';
  const defaultTaxRate = Number(tenant?.taxRatePercent) || 0;
  const taxInclusive = Boolean(tenant?.socialLinksJson?.taxInclusive);
  const selectedBranch = branchId ? branchRows.find((b) => b.id === branchId) || null : null;
  const branchLabel = selectedBranch ? selectedBranch.name : 'All branches';
  const branchNameMap = new Map(branchRows.map((b) => [b.id, b.name]));
  const supplierNameMap = new Map(allSuppliers.map((s) => [s.id, s.name]));
  const catNameMap = new Map(allMenuCats.map((c) => [c.id, c.name]));
  const menuMap = new Map(allMenuItems.map((m) => [m.id, m]));
  const invMap = new Map(allInventory.map((i) => [i.id, i]));
  const orderMap = new Map(allOrders.map((o) => [o.id, o]));
  const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
  const tableMap = new Map(allTables.map((t) => [t.id, t]));

  const byBranch = <T extends { branchId?: number | null }>(list: T[]): T[] =>
    branchId ? list.filter((x) => x.branchId === branchId) : list;

  // Helpers to scope any data to a given start/end
  const getScopedOrders = (s: Date | null, e: Date | null) =>
    byBranch(allOrders).filter((o) => {
      if (!inRange(o.createdAt, s, e)) return false;
      if (params.orderType && params.orderType !== 'all' && o.orderType !== params.orderType) {
        return false;
      }
      return true;
    });

  const getScopedPayments = (s: Date | null, e: Date | null) =>
    byBranch(allPayments).filter((p) => {
      if (!inRange(p.createdAt, s, e)) return false;
      if (
        params.paymentMethod &&
        params.paymentMethod !== 'all' &&
        String(p.method).toLowerCase() !== params.paymentMethod.toLowerCase()
      ) {
        return false;
      }
      return true;
    });

  const getScopedExpenses = (s: Date | null, e: Date | null) =>
    byBranch(allExpenses).filter((ex) => inRange(ex.expenseDate || ex.createdAt, s, e));

  const getScopedPOs = (s: Date | null, e: Date | null) =>
    byBranch(allPOs).filter((po) => po.status !== 'cancelled' && inRange(po.createdAt, s, e));

  const scopedOrders = getScopedOrders(dateBounds.start, dateBounds.end);
  const activeOrders = scopedOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = scopedOrders.filter((o) => o.status === 'cancelled');
  const activeOrderIds = new Set(activeOrders.map((o) => o.id));
  const scopedOrderItems = allOrderItems.filter(
    (oi) => activeOrderIds.has(oi.orderId) && oi.kitchenStatus !== 'cancelled'
  );
  const scopedPayments = getScopedPayments(dateBounds.start, dateBounds.end);
  const completedPayments = scopedPayments.filter((p) => p.status === 'completed');
  const refundedPayments = scopedPayments.filter((p) => p.status === 'refunded');
  const scopedExpenses = getScopedExpenses(dateBounds.start, dateBounds.end);
  const scopedPOs = getScopedPOs(dateBounds.start, dateBounds.end);
  const scopedInventory = byBranch(allInventory);
  const scopedStockMoves = byBranch(allStockMoves).filter((m) =>
    inRange(m.createdAt, dateBounds.start, dateBounds.end)
  );
  const scopedQrScans = byBranch(allQrScans).filter((q) =>
    inRange(q.createdAt, dateBounds.start, dateBounds.end)
  );

  // Compute payment methods by order for invoice/register views
  const payByOrder = new Map<number, { paid: number; methods: Set<string> }>();
  for (const p of completedPayments) {
    const prev = payByOrder.get(p.orderId) || { paid: 0, methods: new Set<string>() };
    prev.paid = r2(prev.paid + p.amountInr);
    prev.methods.add(String(p.method || 'other').toUpperCase());
    payByOrder.set(p.orderId, prev);
  }
  const allCompletedPayByOrder = new Map<number, number>();
  for (const p of byBranch(allPayments)) {
    if (p.status !== 'completed') continue;
    allCompletedPayByOrder.set(
      p.orderId,
      r2((allCompletedPayByOrder.get(p.orderId) || 0) + p.amountInr)
    );
  }

  let columns: ReportColumn[] = [];
  let rows: ReportRow[] = [];
  let summaryStats: ReportSummaryStat[] = [];
  let chart: GeneratedReportPayload['chart'];
  let tAccount: GeneratedReportPayload['tAccount'];
  let comparison: GeneratedReportPayload['comparison'];
  let gstr1Json: Gstr1JsonPayload | undefined;
  let notes: string[] = [];

  // Shared helper to compute Sales vs Purchase rows for any date window
  const buildSalesVsPurchaseRows = (s: Date | null, e: Date | null) => {
    const ords = getScopedOrders(s, e).filter((o) => o.status !== 'cancelled');
    const pos = getScopedPOs(s, e);
    const map = new Map<string, { month: string; sales: number; purchases: number; orders: number; poCount: number }>();

    for (const o of ords) {
      const m = monthKeyOf(o.createdAt);
      const cur = map.get(m) || { month: m, sales: 0, purchases: 0, orders: 0, poCount: 0 };
      const tb = orderTaxBreakdown(o, defaultTaxRate, taxInclusive);
      cur.sales = r2(cur.sales + tb.taxable);
      cur.orders += 1;
      map.set(m, cur);
    }
    for (const po of pos) {
      const m = monthKeyOf(po.createdAt);
      const cur = map.get(m) || { month: m, sales: 0, purchases: 0, orders: 0, poCount: 0 };
      cur.purchases = r2(cur.purchases + (Number(po.totalAmountInr) || 0));
      cur.poCount += 1;
      map.set(m, cur);
    }
    const list = Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((x) => ({
        month: x.month,
        orders: x.orders,
        netSales: x.sales,
        poCount: x.poCount,
        purchases: x.purchases,
        difference: r2(x.sales - x.purchases),
        marginPercent: x.sales > 0 ? r2(((x.sales - x.purchases) / x.sales) * 100) : 0,
      }));
    const totalSales = r2(list.reduce((a, b) => a + b.netSales, 0));
    const totalPurchases = r2(list.reduce((a, b) => a + b.purchases, 0));
    return {
      rows: list,
      totalSales,
      totalPurchases,
      difference: r2(totalSales - totalPurchases),
    };
  };

  // Switch across all report definitions
  switch (def.id) {
    case 'profit_and_loss': {
      const grossSales = r2(activeOrders.reduce((s, o) => s + o.subtotalInr, 0));
      const totalDiscounts = r2(activeOrders.reduce((s, o) => s + o.discountInr, 0));
      const otherCharges = r2(
        activeOrders.reduce((s, o) => s + o.serviceChargeInr + o.deliveryChargeInr, 0)
      );
      const netSales = r2(
        activeOrders.reduce((s, o) => s + orderTaxBreakdown(o, defaultTaxRate, taxInclusive).taxable, 0)
      );
      const purchaseTotal = r2(scopedPOs.reduce((s, p) => s + p.totalAmountInr, 0));
      const wastageCost = r2(
        scopedStockMoves
          .filter((m) => m.type === 'wastage')
          .reduce((s, m) => s + Math.abs(m.quantityDelta) * (m.unitCostInr || 0), 0)
      );
      const cogs = r2(purchaseTotal + wastageCost);
      const totalIncome = r2(netSales + otherCharges);
      const grossProfit = r2(totalIncome - cogs);

      const expByCat = new Map<string, number>();
      for (const ex of scopedExpenses) {
        expByCat.set(ex.category, r2((expByCat.get(ex.category) || 0) + ex.amountInr));
      }
      const totalOpEx = r2(Array.from(expByCat.values()).reduce((s, v) => s + v, 0));
      const refundsAmt = r2(refundedPayments.reduce((s, p) => s + p.amountInr, 0));
      const netProfit = r2(grossProfit - totalOpEx - refundsAmt);

      const leftRows: TAccountLine[] = [
        { label: 'Cost of sales', amount: cogs, isGroup: true },
        { label: 'Purchases (PO bills)', amount: purchaseTotal, isSubItem: true },
        { label: 'Wastage & stock write-offs', amount: wastageCost, isSubItem: true },
        { label: 'Gross Profit c/o', amount: grossProfit, isGroup: true },
        { label: 'Operating Expenses', amount: r2(totalOpEx + refundsAmt), isGroup: true },
        ...Array.from(expByCat.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([cat, amt]) => ({ label: cat, amount: amt, isSubItem: true })),
        ...(refundsAmt > 0 ? [{ label: 'Refunds issued', amount: refundsAmt, isSubItem: true }] : []),
        { label: netProfit >= 0 ? 'Net Profit' : 'Net Loss', amount: netProfit, isHighlight: true },
      ];

      const rightRows: TAccountLine[] = [
        { label: 'Income from sales', amount: netSales, isGroup: true },
        { label: 'Gross sales (subtotal)', amount: grossSales, isSubItem: true },
        { label: 'Discounts / coupons', amount: -totalDiscounts, isSubItem: true },
        { label: 'Other operating income', amount: otherCharges, isGroup: true },
        { label: 'Service & delivery charges', amount: otherCharges, isSubItem: true },
        { label: 'Gross Profit b/f', amount: grossProfit, isGroup: true },
      ];

      tAccount = {
        leftTitle: 'EXPENSES',
        rightTitle: 'INCOME',
        leftRows,
        rightRows,
        tradingLeftTotal: r2(cogs + Math.max(0, grossProfit)),
        tradingRightTotal: totalIncome,
        leftTotal: r2(Math.max(0, grossProfit) >= 0 ? totalOpEx + refundsAmt + netProfit : totalOpEx + refundsAmt),
        rightTotal: grossProfit,
        bottomLineLabel: netProfit >= 0 ? 'Net Profit' : 'Net Loss',
        bottomLineValue: netProfit,
      };

      columns = [
        { key: 'particulars', label: 'Particulars', align: 'left', format: 'text' },
        { key: 'side', label: 'Side', align: 'left', format: 'text' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency' },
      ];
      rows = [
        { particulars: 'Net Sales (Excl. Tax)', side: 'Income', amount: netSales },
        { particulars: 'Service & Delivery Charges', side: 'Income', amount: otherCharges },
        { particulars: 'Purchases (PO Total)', side: 'Cost of Sales', amount: purchaseTotal },
        { particulars: 'Wastage & Write-offs', side: 'Cost of Sales', amount: wastageCost },
        { particulars: 'Gross Profit', side: 'Trading Result', amount: grossProfit },
        { particulars: 'Operating Expenses', side: 'Expenses', amount: totalOpEx },
        { particulars: 'Refunds Issued', side: 'Expenses', amount: refundsAmt },
        { particulars: netProfit >= 0 ? 'Net Profit' : 'Net Loss', side: 'Bottom Line', amount: netProfit },
      ];
      summaryStats = [
        { label: 'Net Sales', value: netSales, format: 'currency' },
        { label: 'COGS / Purchases', value: cogs, format: 'currency' },
        { label: 'Gross Profit', value: grossProfit, format: 'currency', tone: grossProfit >= 0 ? 'positive' : 'negative' },
        { label: 'Expenses', value: r2(totalOpEx + refundsAmt), format: 'currency' },
        { label: netProfit >= 0 ? 'Net Profit' : 'Net Loss', value: netProfit, format: 'currency', tone: netProfit >= 0 ? 'positive' : 'negative' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'particulars',
        series: [{ key: 'amount', label: 'Amount (₹)', color: '#b45309' }],
      };
      notes.push(
        `Net sales exclude GST output tax. ${scopedPOs.length} purchase order(s) and ${scopedExpenses.length} expense voucher(s) included.`
      );
      break;
    }

    case 'balance_sheet': {
      const cashIn = r2(
        completedPayments.filter((p) => String(p.method).toLowerCase() === 'cash').reduce((s, p) => s + p.amountInr, 0)
      );
      const digitalIn = r2(
        completedPayments.filter((p) => String(p.method).toLowerCase() !== 'cash').reduce((s, p) => s + p.amountInr, 0)
      );
      const invVal = r2(
        scopedInventory.reduce((s, i) => s + Math.max(0, i.currentStock) * i.unitCostInr, 0)
      );
      const receivables = r2(
        byBranch(allOrders)
          .filter((o) => o.status !== 'cancelled' && (o.paymentStatus === 'unpaid' || o.paymentStatus === 'partial'))
          .reduce((s, o) => s + Math.max(0, o.totalInr - (allCompletedPayByOrder.get(o.id) || 0)), 0)
      );
      const supplierPayables = r2(
        allSuppliers.reduce((s, sup) => s + Math.max(0, sup.outstandingBalanceInr), 0)
      );
      const walletLiability = r2(
        allCustomers.reduce((s, c) => s + Math.max(0, c.walletBalanceInr), 0)
      );
      const taxPayable = r2(activeOrders.reduce((s, o) => s + Math.max(0, o.taxInr), 0));
      const totalAssets = r2(cashIn + digitalIn + invVal + receivables);
      const totalLiabilities = r2(supplierPayables + walletLiability + taxPayable);
      const equity = r2(totalAssets - totalLiabilities);

      tAccount = {
        leftTitle: 'LIABILITIES & EQUITY',
        rightTitle: 'ASSETS',
        leftRows: [
          { label: 'Supplier Payables', amount: supplierPayables, isGroup: true },
          { label: 'Customer Wallet Balances', amount: walletLiability, isGroup: true },
          { label: 'Output GST Payable (period)', amount: taxPayable, isGroup: true },
          { label: 'Owner Equity / Retained Surplus', amount: equity, isHighlight: true },
        ],
        rightRows: [
          { label: 'Cash Receipts (period)', amount: cashIn, isGroup: true },
          { label: 'Bank / UPI / Card (period)', amount: digitalIn, isGroup: true },
          { label: 'Closing Inventory Valuation', amount: invVal, isGroup: true },
          { label: 'Accounts Receivable (Unpaid)', amount: receivables, isGroup: true },
        ],
        leftTotal: totalAssets,
        rightTotal: totalAssets,
        bottomLineLabel: 'Net Equity',
        bottomLineValue: equity,
      };
      columns = [
        { key: 'head', label: 'Account Head', align: 'left', format: 'text' },
        { key: 'type', label: 'Type', align: 'left', format: 'text' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency' },
      ];
      rows = [
        { head: 'Cash Receipts (period)', type: 'Asset', amount: cashIn },
        { head: 'Bank / UPI / Card (period)', type: 'Asset', amount: digitalIn },
        { head: 'Closing Inventory Valuation', type: 'Asset', amount: invVal },
        { head: 'Accounts Receivable', type: 'Asset', amount: receivables },
        { head: 'Supplier Payables', type: 'Liability', amount: supplierPayables },
        { head: 'Customer Wallet Liability', type: 'Liability', amount: walletLiability },
        { head: 'Output GST Payable', type: 'Liability', amount: taxPayable },
        { head: 'Owner Equity / Surplus', type: 'Equity', amount: equity },
      ];
      summaryStats = [
        { label: 'Total Assets', value: totalAssets, format: 'currency' },
        { label: 'Liabilities', value: totalLiabilities, format: 'currency' },
        { label: 'Net Equity', value: equity, format: 'currency', tone: equity >= 0 ? 'positive' : 'negative' },
      ];
      notes.push('Balance sheet snapshot is constructed from live operational POS, inventory, wallet, and supplier ledgers.');
      break;
    }

    case 'trial_balance': {
      const cashIn = r2(completedPayments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountInr, 0));
      const bankIn = r2(completedPayments.filter((p) => p.method !== 'cash').reduce((s, p) => s + p.amountInr, 0));
      const salesTaxable = r2(activeOrders.reduce((s, o) => s + orderTaxBreakdown(o, defaultTaxRate, taxInclusive).taxable, 0));
      const taxOut = r2(activeOrders.reduce((s, o) => s + o.taxInr, 0));
      const expTotal = r2(scopedExpenses.reduce((s, e) => s + e.amountInr, 0));
      const poTotal = r2(scopedPOs.reduce((s, p) => s + p.totalAmountInr, 0));
      const discTotal = r2(activeOrders.reduce((s, o) => s + o.discountInr, 0));

      columns = [
        { key: 'account', label: 'Ledger Account', align: 'left', format: 'text' },
        { key: 'debit', label: 'Debit', align: 'right', format: 'currency', summable: true },
        { key: 'credit', label: 'Credit', align: 'right', format: 'currency', summable: true },
      ];
      rows = [
        { account: 'Cash Account', debit: cashIn, credit: 0 },
        { account: 'Bank / UPI / Card Account', debit: bankIn, credit: 0 },
        { account: 'Sales Account (Taxable)', debit: 0, credit: salesTaxable },
        { account: 'Output GST Account', debit: 0, credit: taxOut },
        { account: 'Discounts Allowed', debit: discTotal, credit: 0 },
        { account: 'Purchase Account', debit: poTotal, credit: 0 },
        { account: 'Operating Expenses', debit: expTotal, credit: 0 },
      ];
      summaryStats = [
        { label: 'Total Debits', value: r2(cashIn + bankIn + discTotal + poTotal + expTotal), format: 'currency' },
        { label: 'Total Credits', value: r2(salesTaxable + taxOut), format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'account',
        series: [
          { key: 'debit', label: 'Debit', color: '#0369a1' },
          { key: 'credit', label: 'Credit', color: '#15803d' },
        ],
      };
      break;
    }

    case 'receipts_and_payments':
    case 'cash_flow': {
      const dailyMap = new Map<string, { date: string; inflow: number; expenses: number; purchases: number; refunds: number }>();
      const touch = (d: string) => {
        if (!dailyMap.has(d)) dailyMap.set(d, { date: d, inflow: 0, expenses: 0, purchases: 0, refunds: 0 });
        return dailyMap.get(d)!;
      };
      for (const p of completedPayments) touch(dateIsoOf(p.createdAt)).inflow = r2(touch(dateIsoOf(p.createdAt)).inflow + p.amountInr);
      for (const p of refundedPayments) touch(dateIsoOf(p.createdAt)).refunds = r2(touch(dateIsoOf(p.createdAt)).refunds + p.amountInr);
      for (const e of scopedExpenses) touch(dateIsoOf(e.expenseDate || e.createdAt)).expenses = r2(touch(dateIsoOf(e.expenseDate || e.createdAt)).expenses + e.amountInr);
      for (const po of scopedPOs) touch(dateIsoOf(po.createdAt)).purchases = r2(touch(dateIsoOf(po.createdAt)).purchases + po.totalAmountInr);

      let running = 0;
      rows = Array.from(dailyMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((x) => {
          const outflow = r2(x.expenses + x.purchases + x.refunds);
          const net = r2(x.inflow - outflow);
          running = r2(running + net);
          return {
            date: x.date,
            inflow: x.inflow,
            expenses: x.expenses,
            purchases: x.purchases,
            refunds: x.refunds,
            outflow,
            netFlow: net,
            cumulativeNet: running,
          };
        });
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'inflow', label: 'Receipts (In)', align: 'right', format: 'currency', summable: true },
        { key: 'expenses', label: 'Expenses', align: 'right', format: 'currency', summable: true },
        { key: 'purchases', label: 'Purchases', align: 'right', format: 'currency', summable: true },
        { key: 'refunds', label: 'Refunds', align: 'right', format: 'currency', summable: true },
        { key: 'netFlow', label: 'Net Flow', align: 'right', format: 'currency', summable: true },
        { key: 'cumulativeNet', label: 'Running Net', align: 'right', format: 'currency' },
      ];
      const totalIn = r2(rows.reduce((s, r) => s + Number(r.inflow), 0));
      const totalOut = r2(rows.reduce((s, r) => s + Number(r.outflow), 0));
      summaryStats = [
        { label: 'Total Receipts', value: totalIn, format: 'currency', tone: 'positive' },
        { label: 'Total Outflows', value: totalOut, format: 'currency' },
        { label: 'Net Cash Flow', value: r2(totalIn - totalOut), format: 'currency', tone: totalIn >= totalOut ? 'positive' : 'negative' },
      ];
      chart = {
        type: def.id === 'cash_flow' ? 'area' : 'bar',
        labelKey: 'date',
        series: [
          { key: 'inflow', label: 'Receipts', color: '#15803d' },
          { key: 'outflow', label: 'Outflows', color: '#dc2626' },
        ],
      };
      break;
    }

    case 'ratio_analysis': {
      const sales = r2(activeOrders.reduce((s, o) => s + orderTaxBreakdown(o, defaultTaxRate, taxInclusive).taxable, 0));
      const grossSales = r2(activeOrders.reduce((s, o) => s + o.subtotalInr, 0));
      const disc = r2(activeOrders.reduce((s, o) => s + o.discountInr, 0));
      const poTotal = r2(scopedPOs.reduce((s, p) => s + p.totalAmountInr, 0));
      const expTotal = r2(scopedExpenses.reduce((s, e) => s + e.amountInr, 0));
      const grossProfit = r2(sales - poTotal);
      const netProfit = r2(grossProfit - expTotal);
      const cancelRate = scopedOrders.length > 0 ? r2((cancelledOrders.length / scopedOrders.length) * 100) : 0;

      columns = [
        { key: 'ratio', label: 'Ratio Metric', align: 'left', format: 'text' },
        { key: 'valuePercent', label: 'Value (%)', align: 'right', format: 'percent' },
        { key: 'benchmark', label: 'Healthy Target', align: 'left', format: 'text' },
      ];
      rows = [
        { ratio: 'Gross Profit Margin', valuePercent: sales > 0 ? r2((grossProfit / sales) * 100) : 0, benchmark: '60% – 72% (F&B)' },
        { ratio: 'Net Profit Margin', valuePercent: sales > 0 ? r2((netProfit / sales) * 100) : 0, benchmark: '12% – 22%' },
        { ratio: 'Purchase / Food Cost %', valuePercent: sales > 0 ? r2((poTotal / sales) * 100) : 0, benchmark: '28% – 35%' },
        { ratio: 'Operating Expense %', valuePercent: sales > 0 ? r2((expTotal / sales) * 100) : 0, benchmark: '30% – 45%' },
        { ratio: 'Discount % of Gross Sales', valuePercent: grossSales > 0 ? r2((disc / grossSales) * 100) : 0, benchmark: 'Under 8%' },
        { ratio: 'Order Cancellation Rate', valuePercent: cancelRate, benchmark: 'Under 3%' },
      ];
      summaryStats = [
        { label: 'Gross Margin', value: sales > 0 ? r2((grossProfit / sales) * 100) : 0, format: 'percent' },
        { label: 'Net Margin', value: sales > 0 ? r2((netProfit / sales) * 100) : 0, format: 'percent' },
        { label: 'Cancel Rate', value: cancelRate, format: 'percent' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'ratio',
        series: [{ key: 'valuePercent', label: 'Percent %', color: '#b45309' }],
      };
      break;
    }

    case 'stock_summary':
    case 'inventory_item_summary':
    case 'low_stock_alert':
    case 'batch_expiry_report': {
      let items = scopedInventory;
      if (def.id === 'low_stock_alert') {
        items = items.filter((i) => i.currentStock <= i.minThreshold);
      }
      if (def.id === 'batch_expiry_report') {
        items = items.filter((i) => Boolean(i.expiryDate || i.batchNumber));
      }
      rows = items.map((i) => {
        const val = r2(Math.max(0, i.currentStock) * i.unitCostInr);
        const status =
          i.currentStock <= 0
            ? 'Out of stock'
            : i.currentStock <= i.minThreshold
            ? 'Low stock'
            : 'Healthy';
        return {
          name: i.name,
          category: i.category,
          branch: branchNameMap.get(i.branchId) || 'Branch',
          stock: r3(i.currentStock),
          minThreshold: r3(i.minThreshold),
          unit: i.unit,
          unitCost: r2(i.unitCostInr),
          stockValue: val,
          batch: i.batchNumber || '—',
          expiry: i.expiryDate || '—',
          supplier: i.supplierId ? supplierNameMap.get(i.supplierId) || '—' : '—',
          status,
        };
      });
      columns = [
        { key: 'name', label: 'Ingredient / Item', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'stock', label: 'Stock Qty', align: 'right', format: 'qty', summable: true },
        { key: 'minThreshold', label: 'Reorder At', align: 'right', format: 'qty' },
        { key: 'unit', label: 'Unit', align: 'left', format: 'text' },
        { key: 'unitCost', label: 'Unit Cost', align: 'right', format: 'currency' },
        { key: 'stockValue', label: 'Value', align: 'right', format: 'currency', summable: true },
        ...(def.id === 'batch_expiry_report'
          ? [
              { key: 'batch', label: 'Batch #', align: 'left' as const, format: 'text' as const },
              { key: 'expiry', label: 'Expiry Date', align: 'left' as const, format: 'date' as const },
            ]
          : []),
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
      ];
      const totalVal = r2(rows.reduce((s, r) => s + Number(r.stockValue || 0), 0));
      const lowCount = items.filter((i) => i.currentStock <= i.minThreshold).length;
      summaryStats = [
        { label: 'Total Items', value: rows.length, format: 'number' },
        { label: 'Low / Out Stock', value: lowCount, format: 'number', tone: lowCount > 0 ? 'negative' : 'positive' },
        { label: 'Stock Value', value: totalVal, format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'name',
        series: [{ key: 'stockValue', label: 'Valuation (₹)', color: '#0369a1' }],
      };
      break;
    }

    case 'cash_book':
    case 'bank_book': {
      const isCash = def.id === 'cash_book';
      const payRows = completedPayments
        .filter((p) => (isCash ? p.method === 'cash' : p.method !== 'cash'))
        .map((p) => ({
          date: dateIsoOf(p.createdAt),
          voucher: orderMap.get(p.orderId)?.orderNumber || `PAY-${p.id}`,
          particulars: `Sales receipt (${String(p.method).toUpperCase()})`,
          ref: p.referenceNo || '—',
          inAmt: r2(p.amountInr),
          outAmt: 0,
        }));
      const expRows = scopedExpenses
        .filter((e) => (isCash ? e.paymentMethod === 'cash' : e.paymentMethod !== 'cash'))
        .map((e) => ({
          date: dateIsoOf(e.expenseDate || e.createdAt),
          voucher: `EXP-${e.id}`,
          particulars: `${e.category}: ${e.title}`,
          ref: e.vendorName || '—',
          inAmt: 0,
          outAmt: r2(e.amountInr),
        }));
      rows = [...payRows, ...expRows].sort((a, b) => a.date.localeCompare(b.date));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'voucher', label: 'Voucher #', align: 'left', format: 'text' },
        { key: 'particulars', label: 'Particulars', align: 'left', format: 'text' },
        { key: 'ref', label: 'Reference / Vendor', align: 'left', format: 'text' },
        { key: 'inAmt', label: 'Receipt (Dr)', align: 'right', format: 'currency', summable: true },
        { key: 'outAmt', label: 'Payment (Cr)', align: 'right', format: 'currency', summable: true },
      ];
      const totalIn = r2(rows.reduce((s, r) => s + Number(r.inAmt), 0));
      const totalOut = r2(rows.reduce((s, r) => s + Number(r.outAmt), 0));
      summaryStats = [
        { label: 'Receipts', value: totalIn, format: 'currency', tone: 'positive' },
        { label: 'Payments', value: totalOut, format: 'currency' },
        { label: 'Closing Balance', value: r2(totalIn - totalOut), format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'date',
        series: [
          { key: 'inAmt', label: 'Receipts', color: '#15803d' },
          { key: 'outAmt', label: 'Payments', color: '#dc2626' },
        ],
      };
      break;
    }

    case 'sales_register': {
      rows = activeOrders.map((o) => {
        const tb = orderTaxBreakdown(o, defaultTaxRate, taxInclusive);
        const pay = payByOrder.get(o.id);
        return {
          invoiceNo: o.orderNumber,
          date: dateIsoOf(o.createdAt),
          branch: branchNameMap.get(o.branchId) || 'Branch',
          customer: o.customerName || 'Walk-in Guest',
          orderType: o.orderType.replace(/_/g, ' '),
          subtotal: r2(o.subtotalInr),
          discount: r2(o.discountInr),
          taxable: tb.taxable,
          tax: tb.tax,
          total: r2(o.totalInr),
          paymentMode: pay ? Array.from(pay.methods).join('/') : 'UNPAID',
          paymentStatus: o.paymentStatus,
        };
      });
      columns = [
        { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'orderType', label: 'Channel', align: 'left', format: 'text' },
        { key: 'taxable', label: 'Taxable', align: 'right', format: 'currency', summable: true },
        { key: 'discount', label: 'Discount', align: 'right', format: 'currency', summable: true },
        { key: 'tax', label: 'GST', align: 'right', format: 'currency', summable: true },
        { key: 'total', label: 'Net Total', align: 'right', format: 'currency', summable: true },
        { key: 'paymentMode', label: 'Mode', align: 'left', format: 'text' },
        { key: 'paymentStatus', label: 'Status', align: 'left', format: 'status' },
      ];
      summaryStats = [
        { label: 'Invoices', value: rows.length, format: 'number' },
        { label: 'Taxable', value: r2(rows.reduce((s, r) => s + Number(r.taxable), 0)), format: 'currency' },
        { label: 'Total GST', value: r2(rows.reduce((s, r) => s + Number(r.tax), 0)), format: 'currency' },
        { label: 'Net Total', value: r2(rows.reduce((s, r) => s + Number(r.total), 0)), format: 'currency', tone: 'positive' },
      ];
      break;
    }

    case 'expense_ledger': {
      rows = scopedExpenses.map((e) => ({
        date: dateIsoOf(e.expenseDate || e.createdAt),
        branch: branchNameMap.get(e.branchId) || 'Branch',
        category: e.category,
        title: e.title,
        vendor: e.vendorName || '—',
        method: e.paymentMethod.toUpperCase(),
        recordedBy: e.recordedByName,
        amount: r2(e.amountInr),
      }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'title', label: 'Description', align: 'left', format: 'text' },
        { key: 'vendor', label: 'Vendor', align: 'left', format: 'text' },
        { key: 'method', label: 'Mode', align: 'left', format: 'text' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Vouchers', value: rows.length, format: 'number' },
        { label: 'Total Expenses', value: r2(rows.reduce((s, r) => s + Number(r.amount), 0)), format: 'currency', tone: 'negative' },
      ];
      break;
    }

    case 'expense_category_summary': {
      const m = new Map<string, { category: string; count: number; amount: number }>();
      for (const e of scopedExpenses) {
        const cur = m.get(e.category) || { category: e.category, count: 0, amount: 0 };
        cur.count += 1;
        cur.amount = r2(cur.amount + e.amountInr);
        m.set(e.category, cur);
      }
      const total = r2(Array.from(m.values()).reduce((s, v) => s + v.amount, 0));
      rows = Array.from(m.values())
        .sort((a, b) => b.amount - a.amount)
        .map((x) => ({
          category: x.category,
          vouchers: x.count,
          amount: x.amount,
          sharePercent: total > 0 ? r2((x.amount / total) * 100) : 0,
        }));
      columns = [
        { key: 'category', label: 'Expense Category', align: 'left', format: 'text' },
        { key: 'vouchers', label: 'Entries', align: 'right', format: 'number', summable: true },
        { key: 'amount', label: 'Total Spent', align: 'right', format: 'currency', summable: true },
        { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Categories', value: rows.length, format: 'number' },
        { label: 'Total Spent', value: total, format: 'currency' },
      ];
      chart = {
        type: 'pie',
        labelKey: 'category',
        series: [{ key: 'amount', label: 'Amount (₹)', color: '#d97706' }],
      };
      break;
    }

    case 'receivables':
    case 'receivables_ageing': {
      const nowMs = Date.now();
      const unpaidOrders = byBranch(allOrders).filter(
        (o) => o.status !== 'cancelled' && (o.paymentStatus === 'unpaid' || o.paymentStatus === 'partial')
      );
      if (def.id === 'receivables_ageing') {
        const buckets = new Map<string, { bucket: string; bills: number; due: number }>([
          ['0–1 days', { bucket: '0–1 days', bills: 0, due: 0 }],
          ['2–7 days', { bucket: '2–7 days', bills: 0, due: 0 }],
          ['8–30 days', { bucket: '8–30 days', bills: 0, due: 0 }],
          ['30+ days', { bucket: '30+ days', bills: 0, due: 0 }],
        ]);
        for (const o of unpaidOrders) {
          const paid = allCompletedPayByOrder.get(o.id) || 0;
          const due = r2(Math.max(0, o.totalInr - paid));
          if (due <= 0) continue;
          const days = Math.floor((nowMs - new Date(o.createdAt).getTime()) / 86_400_000);
          const key = days <= 1 ? '0–1 days' : days <= 7 ? '2–7 days' : days <= 30 ? '8–30 days' : '30+ days';
          const b = buckets.get(key)!;
          b.bills += 1;
          b.due = r2(b.due + due);
        }
        rows = Array.from(buckets.values());
        columns = [
          { key: 'bucket', label: 'Ageing Bucket', align: 'left', format: 'text' },
          { key: 'bills', label: 'Bills', align: 'right', format: 'number', summable: true },
          { key: 'due', label: 'Balance Due', align: 'right', format: 'currency', summable: true },
        ];
        chart = {
          type: 'bar',
          labelKey: 'bucket',
          series: [{ key: 'due', label: 'Due (₹)', color: '#dc2626' }],
        };
      } else {
        rows = unpaidOrders
          .map((o) => {
            const paid = allCompletedPayByOrder.get(o.id) || 0;
            const due = r2(Math.max(0, o.totalInr - paid));
            const days = Math.max(0, Math.floor((nowMs - new Date(o.createdAt).getTime()) / 86_400_000));
            return {
              invoiceNo: o.orderNumber,
              date: dateIsoOf(o.createdAt),
              customer: o.customerName || 'Walk-in Guest',
              phone: o.customerPhone || '—',
              branch: branchNameMap.get(o.branchId) || 'Branch',
              billTotal: r2(o.totalInr),
              paidSoFar: paid,
              balanceDue: due,
              ageDays: days,
              status: o.paymentStatus,
            };
          })
          .filter((x) => x.balanceDue > 0)
          .sort((a, b) => b.balanceDue - a.balanceDue);
        columns = [
          { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
          { key: 'date', label: 'Date', align: 'left', format: 'date' },
          { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
          { key: 'phone', label: 'Phone', align: 'left', format: 'text' },
          { key: 'billTotal', label: 'Bill Total', align: 'right', format: 'currency', summable: true },
          { key: 'paidSoFar', label: 'Paid', align: 'right', format: 'currency', summable: true },
          { key: 'balanceDue', label: 'Due Amount', align: 'right', format: 'currency', summable: true },
          { key: 'ageDays', label: 'Age (Days)', align: 'right', format: 'number' },
          { key: 'status', label: 'Status', align: 'left', format: 'status' },
        ];
        chart = {
          type: 'bar',
          labelKey: 'customer',
          series: [{ key: 'balanceDue', label: 'Due (₹)', color: '#dc2626' }],
        };
      }
      const totalDue = r2(rows.reduce((s, r) => s + Number(r.balanceDue ?? r.due ?? 0), 0));
      summaryStats = [
        { label: 'Unpaid Bills', value: def.id === 'receivables_ageing' ? rows.reduce((s, r) => s + Number(r.bills || 0), 0) : rows.length, format: 'number' },
        { label: 'Total Receivable', value: totalDue, format: 'currency', tone: totalDue > 0 ? 'negative' : 'positive' },
      ];
      break;
    }

    case 'payables': {
      rows = allSuppliers.map((sup) => {
        const openPOs = byBranch(allPOs).filter((po) => po.supplierId === sup.id && po.status === 'ordered');
        const openPoValue = r2(openPOs.reduce((s, p) => s + p.totalAmountInr, 0));
        return {
          supplier: sup.name,
          category: sup.category,
          phone: sup.phone || '—',
          gstin: sup.gstin || '—',
          openPOs: openPOs.length,
          openPoValue,
          outstanding: r2(sup.outstandingBalanceInr),
          status: sup.status,
        };
      });
      columns = [
        { key: 'supplier', label: 'Supplier', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'phone', label: 'Phone', align: 'left', format: 'text' },
        { key: 'openPOs', label: 'Open POs', align: 'right', format: 'number', summable: true },
        { key: 'openPoValue', label: 'Open PO Value', align: 'right', format: 'currency', summable: true },
        { key: 'outstanding', label: 'Balance Payable', align: 'right', format: 'currency', summable: true },
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
      ];
      summaryStats = [
        { label: 'Suppliers', value: rows.length, format: 'number' },
        { label: 'Total Payable', value: r2(rows.reduce((s, r) => s + Number(r.outstanding), 0)), format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'supplier',
        series: [{ key: 'outstanding', label: 'Payable (₹)', color: '#b45309' }],
      };
      break;
    }

    case 'stock_movement_ledger':
    case 'wastage_adjustments': {
      const list =
        def.id === 'wastage_adjustments'
          ? scopedStockMoves.filter((m) => m.type === 'wastage' || m.type === 'adjustment')
          : scopedStockMoves;
      rows = list.map((m) => {
        const inv = invMap.get(m.inventoryItemId);
        return {
          date: dateIsoOf(m.createdAt),
          item: inv?.name || `Item #${m.inventoryItemId}`,
          branch: branchNameMap.get(m.branchId) || 'Branch',
          type: m.type.replace(/_/g, ' '),
          qtyDelta: r3(m.quantityDelta),
          unit: inv?.unit || '',
          unitCost: r2(m.unitCostInr),
          valueImpact: r2(Math.abs(m.quantityDelta) * m.unitCostInr),
          note: m.referenceNote || '—',
          by: m.performedByName,
        };
      });
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'item', label: 'Ingredient', align: 'left', format: 'text' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'type', label: 'Movement', align: 'left', format: 'status' },
        { key: 'qtyDelta', label: 'Qty Delta', align: 'right', format: 'qty', summable: true },
        { key: 'unit', label: 'Unit', align: 'left', format: 'text' },
        { key: 'valueImpact', label: 'Value', align: 'right', format: 'currency', summable: true },
        { key: 'by', label: 'By', align: 'left', format: 'text' },
        { key: 'note', label: 'Reference', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Movements', value: rows.length, format: 'number' },
        { label: 'Value Impact', value: r2(rows.reduce((s, r) => s + Number(r.valueImpact), 0)), format: 'currency' },
      ];
      break;
    }

    case 'recipe_food_cost': {
      rows = allMenuItems.map((m) => {
        const recs = allRecipes.filter((r) => r.menuItemId === m.id);
        const ingCost = r2(
          recs.reduce((s, r) => s + r.quantityRequired * (invMap.get(r.inventoryItemId)?.unitCostInr || 0), 0)
        );
        const margin = r2(m.priceInr - ingCost);
        const pct = m.priceInr > 0 && ingCost > 0 ? r2((ingCost / m.priceInr) * 100) : 0;
        return {
          dish: m.name,
          category: catNameMap.get(m.categoryId) || 'General',
          sellingPrice: r2(m.priceInr),
          recipeCost: ingCost,
          grossMargin: margin,
          foodCostPercent: pct,
          ingredientsCount: recs.length,
        };
      });
      columns = [
        { key: 'dish', label: 'Dish', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'sellingPrice', label: 'Selling Price', align: 'right', format: 'currency' },
        { key: 'recipeCost', label: 'Recipe Cost', align: 'right', format: 'currency' },
        { key: 'grossMargin', label: 'Margin / Plate', align: 'right', format: 'currency' },
        { key: 'foodCostPercent', label: 'Food Cost %', align: 'right', format: 'percent' },
        { key: 'ingredientsCount', label: 'BOM Lines', align: 'right', format: 'number' },
      ];
      const costed = rows.filter((r) => Number(r.recipeCost) > 0);
      const avgPct = costed.length > 0 ? r2(costed.reduce((s, r) => s + Number(r.foodCostPercent), 0) / costed.length) : 0;
      summaryStats = [
        { label: 'Menu Items', value: rows.length, format: 'number' },
        { label: 'Recipe Mapped', value: costed.length, format: 'number' },
        { label: 'Avg Food Cost', value: avgPct, format: 'percent' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'dish',
        series: [
          { key: 'sellingPrice', label: 'Price', color: '#15803d' },
          { key: 'recipeCost', label: 'Cost', color: '#dc2626' },
        ],
      };
      break;
    }

    case 'category_stock_summary': {
      const m = new Map<string, { category: string; items: number; low: number; value: number }>();
      for (const i of scopedInventory) {
        const cur = m.get(i.category) || { category: i.category, items: 0, low: 0, value: 0 };
        cur.items += 1;
        if (i.currentStock <= i.minThreshold) cur.low += 1;
        cur.value = r2(cur.value + Math.max(0, i.currentStock) * i.unitCostInr);
        m.set(i.category, cur);
      }
      rows = Array.from(m.values()).sort((a, b) => b.value - a.value);
      columns = [
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'items', label: 'Items', align: 'right', format: 'number', summable: true },
        { key: 'low', label: 'Low Stock', align: 'right', format: 'number', summable: true },
        { key: 'value', label: 'Stock Value', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Categories', value: rows.length, format: 'number' },
        { label: 'Total Value', value: r2(rows.reduce((s, r) => s + Number(r.value), 0)), format: 'currency' },
      ];
      chart = {
        type: 'pie',
        labelKey: 'category',
        series: [{ key: 'value', label: 'Value (₹)', color: '#0369a1' }],
      };
      break;
    }

    case 'supplier_stock_summary': {
      rows = allSuppliers.map((sup) => {
        const items = scopedInventory.filter((i) => i.supplierId === sup.id);
        return {
          supplier: sup.name,
          category: sup.category,
          mappedItems: items.length,
          lowItems: items.filter((i) => i.currentStock <= i.minThreshold).length,
          stockValue: r2(items.reduce((s, i) => s + Math.max(0, i.currentStock) * i.unitCostInr, 0)),
          payable: r2(sup.outstandingBalanceInr),
        };
      });
      columns = [
        { key: 'supplier', label: 'Supplier', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'mappedItems', label: 'Items', align: 'right', format: 'number', summable: true },
        { key: 'lowItems', label: 'Low Stock', align: 'right', format: 'number', summable: true },
        { key: 'stockValue', label: 'Stock Value', align: 'right', format: 'currency', summable: true },
        { key: 'payable', label: 'Payable', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Suppliers', value: rows.length, format: 'number' },
        { label: 'Stock Value', value: r2(rows.reduce((s, r) => s + Number(r.stockValue), 0)), format: 'currency' },
      ];
      break;
    }

    case 'product_sales_purchase_combined': {
      // Combined view modeled after Retail Daddy video (04:54 & 06:08):
      // Opening qty | Purchased in | Sold qty | Closing qty | Purchase Value | Sales Value
      const combined = new Map<
        string,
        {
          product: string;
          type: string;
          openingQty: number;
          purchasedQty: number;
          soldQty: number;
          closingQty: number;
          purchaseValue: number;
          salesValue: number;
        }
      >();
      const getEntry = (name: string, type: string) => {
        const key = name.trim().toLowerCase();
        if (!combined.has(key)) {
          combined.set(key, {
            product: name.trim(),
            type,
            openingQty: 0,
            purchasedQty: 0,
            soldQty: 0,
            closingQty: 0,
            purchaseValue: 0,
            salesValue: 0,
          });
        }
        return combined.get(key)!;
      };

      // Seed current inventory closing quantities & estimate opening
      for (const inv of scopedInventory) {
        const e = getEntry(inv.name, 'Ingredient');
        e.closingQty = r3(e.closingQty + inv.currentStock);
      }

      // Add purchases in selected period
      for (const po of scopedPOs) {
        for (const item of po.itemsJson || []) {
          const e = getEntry(item.name || 'Item', 'Ingredient');
          e.purchasedQty = r3(e.purchasedQty + (Number(item.quantity) || 0));
          e.purchaseValue = r2(
            e.purchaseValue + (Number(item.quantity) || 0) * (Number(item.unitCostInr) || 0)
          );
        }
      }

      // Add menu dish sales in selected period
      for (const oi of scopedOrderItems) {
        const e = getEntry(oi.itemName || 'Dish', 'Menu Dish');
        e.soldQty = r3(e.soldQty + (Number(oi.quantity) || 0));
        e.salesValue = r2(e.salesValue + (Number(oi.lineTotalInr) || 0));
      }

      // Calculate opening qty = closing + sold - purchased (floor 0 for dishes without stock records)
      rows = Array.from(combined.values())
        .map((e) => {
          const opening = e.type === 'Ingredient'
            ? r3(Math.max(0, e.closingQty + e.soldQty - e.purchasedQty))
            : 0;
          return {
            product: e.product,
            type: e.type,
            openingQty: opening,
            purchasedQty: e.purchasedQty,
            soldQty: e.soldQty,
            closingQty: e.closingQty,
            purchaseValue: e.purchaseValue,
            salesValue: e.salesValue,
            netDiff: r2(e.salesValue - e.purchaseValue),
          };
        })
        .sort((a, b) => (b.salesValue + b.purchaseValue) - (a.salesValue + a.purchaseValue));

      columns = [
        { key: 'product', label: 'Product / Dish', align: 'left', format: 'text' },
        { key: 'type', label: 'Book', align: 'left', format: 'text' },
        { key: 'openingQty', label: 'Opening qty', align: 'right', format: 'qty', summable: true },
        { key: 'purchasedQty', label: 'Purchased in (qty)', align: 'right', format: 'qty', summable: true },
        { key: 'soldQty', label: 'Sold (qty)', align: 'right', format: 'qty', summable: true },
        { key: 'closingQty', label: 'Closing qty', align: 'right', format: 'qty', summable: true },
        { key: 'purchaseValue', label: 'Purchase Value', align: 'right', format: 'currency', summable: true },
        { key: 'salesValue', label: 'Sales Value', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Rows', value: rows.length, format: 'number' },
        { label: 'Purchased Qty', value: r3(rows.reduce((s, r) => s + Number(r.purchasedQty), 0)), format: 'qty' },
        { label: 'Sold Qty', value: r3(rows.reduce((s, r) => s + Number(r.soldQty), 0)), format: 'qty' },
        { label: 'Sales Value', value: r2(rows.reduce((s, r) => s + Number(r.salesValue), 0)), format: 'currency', tone: 'positive' },
        { label: 'Purchase Value', value: r2(rows.reduce((s, r) => s + Number(r.purchaseValue), 0)), format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'product',
        series: [
          { key: 'salesValue', label: 'Sales (₹)', color: '#15803d' },
          { key: 'purchaseValue', label: 'Purchase (₹)', color: '#0369a1' },
        ],
      };
      notes.push(
        'Combined report merges live Menu Dish sales and Inventory/PO purchases into one table. Raw ingredients show stock Opening/Closing qty; cooked dishes show Sold qty & Sales value.'
      );
      break;
    }

    case 'cancelled_orders':
    case 'high_discount_orders': {
      const list =
        def.id === 'cancelled_orders'
          ? cancelledOrders
          : activeOrders.filter((o) => o.discountInr > 0).sort((a, b) => b.discountInr - a.discountInr);
      rows = list.map((o) => ({
        invoiceNo: o.orderNumber,
        date: dateIsoOf(o.createdAt),
        branch: branchNameMap.get(o.branchId) || 'Branch',
        customer: o.customerName || 'Walk-in Guest',
        channel: o.orderType.replace(/_/g, ' '),
        subtotal: r2(o.subtotalInr),
        discount: r2(o.discountInr),
        coupon: o.couponCode || '—',
        total: r2(o.totalInr),
        status: o.status,
      }));
      columns = [
        { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'channel', label: 'Channel', align: 'left', format: 'text' },
        { key: 'subtotal', label: 'Subtotal', align: 'right', format: 'currency', summable: true },
        { key: 'discount', label: 'Discount', align: 'right', format: 'currency', summable: true },
        { key: 'coupon', label: 'Coupon', align: 'left', format: 'text' },
        { key: 'total', label: 'Bill Total', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: def.id === 'cancelled_orders' ? 'Cancelled Bills' : 'Discounted Bills', value: rows.length, format: 'number' },
        { label: 'Total Discount', value: r2(rows.reduce((s, r) => s + Number(r.discount), 0)), format: 'currency' },
        { label: 'Bill Value', value: r2(rows.reduce((s, r) => s + Number(r.total), 0)), format: 'currency', tone: def.id === 'cancelled_orders' ? 'negative' : 'neutral' },
      ];
      break;
    }

    case 'refunded_payments': {
      rows = refundedPayments.map((p) => ({
        date: dateIsoOf(p.createdAt),
        invoiceNo: orderMap.get(p.orderId)?.orderNumber || `#${p.orderId}`,
        method: String(p.method).toUpperCase(),
        ref: p.referenceNo || '—',
        recordedBy: p.recordedByName,
        amount: r2(p.amountInr),
      }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
        { key: 'method', label: 'Mode', align: 'left', format: 'text' },
        { key: 'ref', label: 'Reference #', align: 'left', format: 'text' },
        { key: 'recordedBy', label: 'Recorded By', align: 'left', format: 'text' },
        { key: 'amount', label: 'Refunded', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Refunds', value: rows.length, format: 'number' },
        { label: 'Refund Total', value: r2(rows.reduce((s, r) => s + Number(r.amount), 0)), format: 'currency', tone: 'negative' },
      ];
      break;
    }

    case 'flagged_risk_orders': {
      rows = allRisk
        .filter((r) => inRange(r.createdAt, dateBounds.start, dateBounds.end))
        .map((r) => ({
          date: dateIsoOf(r.createdAt),
          invoiceNo: orderMap.get(r.orderId)?.orderNumber || `#${r.orderId}`,
          score: r.riskScore,
          verdict: r.verdict,
          phone: r.phoneNormalized || '—',
          table: r.tableKey || '—',
          reasons: (r.reasonsJson || []).map((x) => x.label).join('; ') || 'Clean',
          verifiedBy: r.verifiedByName || 'Pending',
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'invoiceNo', label: 'Order #', align: 'left', format: 'text' },
        { key: 'score', label: 'Risk Score', align: 'right', format: 'number' },
        { key: 'verdict', label: 'Verdict', align: 'left', format: 'status' },
        { key: 'phone', label: 'Phone', align: 'left', format: 'text' },
        { key: 'reasons', label: 'Reasons', align: 'left', format: 'text' },
        { key: 'verifiedBy', label: 'Verified By', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Checked Orders', value: rows.length, format: 'number' },
        { label: 'Flagged', value: rows.filter((x) => x.verdict === 'flagged').length, format: 'number', tone: 'negative' },
      ];
      break;
    }

    case 'audit_alerts': {
      rows = allAudit
        .filter((a) => inRange(a.createdAt, dateBounds.start, dateBounds.end))
        .map((a) => ({
          date: dateIsoOf(a.createdAt),
          severity: a.severity,
          category: a.category,
          action: a.action,
          actor: a.actorName || a.actorEmail,
          role: a.actorRole,
          amount: a.amountInr ?? 0,
          details: a.details,
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'severity', label: 'Severity', align: 'left', format: 'status' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'action', label: 'Action', align: 'left', format: 'text' },
        { key: 'actor', label: 'Staff', align: 'left', format: 'text' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency' },
        { key: 'details', label: 'Details', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Events', value: rows.length, format: 'number' },
        { label: 'High/Critical', value: rows.filter((x) => x.severity === 'high' || x.severity === 'critical').length, format: 'number', tone: 'negative' },
      ];
      break;
    }

    case 'gst_gstr1':
    case 'gst_gstr3b':
    case 'gst_summary':
    case 'gst_hsn_summary':
    case 'gst_b2cs_sales':
    case 'gst_documents_issued': {
      const slabMap = new Map<number, { rate: number; bills: number; taxable: number; cgst: number; sgst: number; tax: number }>();
      let totalTaxable = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalTax = 0;
      let totalQty = 0;

      for (const o of activeOrders) {
        const tb = orderTaxBreakdown(o, defaultTaxRate, taxInclusive);
        totalTaxable = r2(totalTaxable + tb.taxable);
        totalCgst = r2(totalCgst + tb.cgst);
        totalSgst = r2(totalSgst + tb.sgst);
        totalTax = r2(totalTax + tb.tax);
        const cur = slabMap.get(tb.rate) || { rate: tb.rate, bills: 0, taxable: 0, cgst: 0, sgst: 0, tax: 0 };
        cur.bills += 1;
        cur.taxable = r2(cur.taxable + tb.taxable);
        cur.cgst = r2(cur.cgst + tb.cgst);
        cur.sgst = r2(cur.sgst + tb.sgst);
        cur.tax = r2(cur.tax + tb.tax);
        slabMap.set(tb.rate, cur);
      }
      for (const oi of scopedOrderItems) totalQty += Number(oi.quantity) || 0;

      const sortedNums = activeOrders.map((o) => o.orderNumber).sort();
      const serialFrom = sortedNums[0] || '—';
      const serialTo = sortedNums[sortedNums.length - 1] || '—';
      const fpDate = dateBounds.endIso || toLocalDateIso(new Date());
      const fp = `${fpDate.slice(5, 7)}${fpDate.slice(0, 4)}`;
      const pos = gstin && gstin.length >= 2 ? gstin.slice(0, 2) : '00';

      if (def.id === 'gst_gstr1') {
        rows = [
          { table: '4A', section: 'B2B Invoices', records: 0, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { table: '5', section: 'B2C (Large) Invoices', records: 0, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { table: '6A', section: 'Exports', records: 0, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { table: '7', section: 'B2C (Small)', records: activeOrders.length, taxableValue: totalTaxable, igst: 0, cgst: totalCgst, sgst: totalSgst, cess: 0 },
          { table: '8', section: 'Nil rated, exempt & non-GST', records: activeOrders.filter((o) => o.taxInr <= 0).length, taxableValue: r2(slabMap.get(0)?.taxable || 0), igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { table: '9B', section: 'Credit notes (refunds)', records: refundedPayments.length, taxableValue: r2(refundedPayments.reduce((s, p) => s + p.amountInr, 0)), igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { table: '12', section: 'HSN / SAC summary (996331)', records: slabMap.size, taxableValue: totalTaxable, igst: 0, cgst: totalCgst, sgst: totalSgst, cess: 0 },
          { table: '13', section: 'Documents issued', records: activeOrders.length + cancelledOrders.length, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
        ];
        columns = [
          { key: 'table', label: 'Table', align: 'left', format: 'text' },
          { key: 'section', label: 'Section', align: 'left', format: 'text' },
          { key: 'records', label: 'Records', align: 'right', format: 'number' },
          { key: 'taxableValue', label: 'Taxable value', align: 'right', format: 'currency' },
          { key: 'igst', label: 'IGST', align: 'right', format: 'currency' },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'currency' },
          { key: 'sgst', label: 'SGST/UTGST', align: 'right', format: 'currency' },
          { key: 'cess', label: 'Cess', align: 'right', format: 'currency' },
        ];
        summaryStats = [
          { label: 'GSTIN', value: gstin || 'Not set', format: 'text' },
          { label: 'Taxable Value', value: totalTaxable, format: 'currency' },
          { label: 'Output GST', value: totalTax, format: 'currency', tone: 'accent' },
          { label: 'Credit Notes', value: refundedPayments.length, format: 'number' },
        ];
        gstr1Json = {
          gstin: gstin || '',
          fp,
          version: 'GST3.1.2',
          gt: r2(totalTaxable + totalTax),
          cur_gt: r2(totalTaxable + totalTax),
          b2cs: Array.from(slabMap.values()).map((s) => ({
            sply_ty: 'INTRA',
            rt: s.rate,
            typ: 'OE',
            pos,
            txval: s.taxable,
            camt: s.cgst,
            samt: s.sgst,
            iamt: 0,
            csamt: 0,
          })),
          hsn: {
            data: Array.from(slabMap.values()).map((s, idx) => ({
              num: idx + 1,
              hsn_sc: '996331',
              desc: 'Restaurant & Food Service',
              uqc: 'OTH',
              qty: totalQty,
              rt: s.rate,
              txval: s.taxable,
              iamt: 0,
              camt: s.cgst,
              samt: s.sgst,
              csamt: 0,
            })),
          },
          doc_issue: {
            doc_det: [
              {
                doc_num: 1,
                docs: [
                  {
                    num: 1,
                    from: serialFrom,
                    to: serialTo,
                    totnum: activeOrders.length + cancelledOrders.length,
                    cancel: cancelledOrders.length,
                    net_issue: activeOrders.length,
                  },
                ],
              },
            ],
          },
          generatedNote: gstin
            ? 'Prepared from live RestoCraft sales registers. Review with your CA before portal upload.'
            : 'Warning: Restaurant GSTIN is not set in Settings. Add your GSTIN before filing on the GST portal.',
        };
        if (!gstin) notes.push('This business has no GSTIN set yet — add your GSTIN under Settings before uploading the GSTR-1 JSON.');
        notes.push('Prepared from live invoice registers under SAC 996331 (Restaurant & Food Service). Use the Download menu → GSTR-1 JSON for portal upload.');
      } else if (def.id === 'gst_gstr3b') {
        rows = [
          { nature: '(a) Outward taxable supplies (other than zero/nil/exempt)', taxable: totalTaxable, igst: 0, cgst: totalCgst, sgst: totalSgst, cess: 0 },
          { nature: '(b) Outward taxable supplies (zero rated)', taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 },
          { nature: '(c) Other outward supplies (Nil rated, exempted)', taxable: r2(slabMap.get(0)?.taxable || 0), igst: 0, cgst: 0, sgst: 0, cess: 0 },
        ];
        columns = [
          { key: 'nature', label: 'Nature of Supplies (Table 3.1)', align: 'left', format: 'text' },
          { key: 'taxable', label: 'Taxable Value', align: 'right', format: 'currency', summable: true },
          { key: 'igst', label: 'IGST', align: 'right', format: 'currency', summable: true },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'currency', summable: true },
          { key: 'sgst', label: 'SGST/UTGST', align: 'right', format: 'currency', summable: true },
          { key: 'cess', label: 'Cess', align: 'right', format: 'currency', summable: true },
        ];
        summaryStats = [
          { label: 'Taxable Value', value: totalTaxable, format: 'currency' },
          { label: 'CGST', value: totalCgst, format: 'currency' },
          { label: 'SGST', value: totalSgst, format: 'currency' },
          { label: 'Total Tax', value: totalTax, format: 'currency', tone: 'accent' },
        ];
      } else if (def.id === 'gst_documents_issued') {
        rows = [
          {
            docType: 'Invoices for outward supply',
            fromNo: serialFrom,
            toNo: serialTo,
            totalIssued: activeOrders.length + cancelledOrders.length,
            cancelled: cancelledOrders.length,
            netIssued: activeOrders.length,
          },
        ];
        columns = [
          { key: 'docType', label: 'Nature of Document', align: 'left', format: 'text' },
          { key: 'fromNo', label: 'Sr. No. From', align: 'left', format: 'text' },
          { key: 'toNo', label: 'Sr. No. To', align: 'left', format: 'text' },
          { key: 'totalIssued', label: 'Total Issued', align: 'right', format: 'number' },
          { key: 'cancelled', label: 'Cancelled', align: 'right', format: 'number' },
          { key: 'netIssued', label: 'Net Issued', align: 'right', format: 'number' },
        ];
        summaryStats = [
          { label: 'Total Issued', value: activeOrders.length + cancelledOrders.length, format: 'number' },
          { label: 'Cancelled', value: cancelledOrders.length, format: 'number' },
          { label: 'Net Issued', value: activeOrders.length, format: 'number', tone: 'positive' },
        ];
      } else {
        rows = Array.from(slabMap.values())
          .sort((a, b) => a.rate - b.rate)
          .map((s) => ({
            sac: '996331',
            rate: s.rate,
            bills: s.bills,
            qty: totalQty,
            taxableValue: s.taxable,
            cgst: s.cgst,
            sgst: s.sgst,
            igst: 0,
            totalTax: s.tax,
          }));
        columns = [
          { key: 'sac', label: 'HSN / SAC', align: 'left', format: 'text' },
          { key: 'rate', label: 'GST Rate %', align: 'right', format: 'percent' },
          { key: 'bills', label: 'Bills', align: 'right', format: 'number', summable: true },
          { key: 'taxableValue', label: 'Taxable Value', align: 'right', format: 'currency', summable: true },
          { key: 'cgst', label: 'CGST', align: 'right', format: 'currency', summable: true },
          { key: 'sgst', label: 'SGST', align: 'right', format: 'currency', summable: true },
          { key: 'totalTax', label: 'Total GST', align: 'right', format: 'currency', summable: true },
        ];
        summaryStats = [
          { label: 'Taxable', value: totalTaxable, format: 'currency' },
          { label: 'CGST', value: totalCgst, format: 'currency' },
          { label: 'SGST', value: totalSgst, format: 'currency' },
          { label: 'Total GST', value: totalTax, format: 'currency', tone: 'accent' },
        ];
      }
      chart = {
        type: 'bar',
        labelKey: def.id === 'gst_gstr1' ? 'table' : def.id === 'gst_gstr3b' ? 'nature' : 'rate',
        series: [
          { key: 'cgst', label: 'CGST', color: '#0369a1' },
          { key: 'sgst', label: 'SGST', color: '#15803d' },
        ],
      };
      break;
    }

    case 'gst_cgst_sgst': {
      rows = activeOrders.map((o) => {
        const tb = orderTaxBreakdown(o, defaultTaxRate, taxInclusive);
        return {
          invoiceNo: o.orderNumber,
          date: dateIsoOf(o.createdAt),
          customer: o.customerName || 'Walk-in Guest',
          rate: tb.rate,
          taxableValue: tb.taxable,
          cgst: tb.cgst,
          sgst: tb.sgst,
          totalTax: tb.tax,
          invoiceTotal: r2(o.totalInr),
        };
      });
      columns = [
        { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'rate', label: 'Rate %', align: 'right', format: 'percent' },
        { key: 'taxableValue', label: 'Taxable', align: 'right', format: 'currency', summable: true },
        { key: 'cgst', label: 'CGST', align: 'right', format: 'currency', summable: true },
        { key: 'sgst', label: 'SGST', align: 'right', format: 'currency', summable: true },
        { key: 'totalTax', label: 'Total GST', align: 'right', format: 'currency', summable: true },
        { key: 'invoiceTotal', label: 'Invoice Total', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Bills', value: rows.length, format: 'number' },
        { label: 'CGST', value: r2(rows.reduce((s, r) => s + Number(r.cgst), 0)), format: 'currency' },
        { label: 'SGST', value: r2(rows.reduce((s, r) => s + Number(r.sgst), 0)), format: 'currency' },
        { label: 'Total GST', value: r2(rows.reduce((s, r) => s + Number(r.totalTax), 0)), format: 'currency', tone: 'accent' },
      ];
      break;
    }

    case 'gst_credit_notes': {
      rows = [
        ...cancelledOrders.map((o) => ({
          date: dateIsoOf(o.createdAt),
          refNo: o.orderNumber,
          type: 'Cancelled Invoice',
          customer: o.customerName || 'Walk-in Guest',
          value: r2(o.totalInr),
          taxImpact: r2(o.taxInr),
        })),
        ...refundedPayments.map((p) => ({
          date: dateIsoOf(p.createdAt),
          refNo: orderMap.get(p.orderId)?.orderNumber || `PAY-${p.id}`,
          type: `Refund (${String(p.method).toUpperCase()})`,
          customer: orderMap.get(p.orderId)?.customerName || 'Guest',
          value: r2(p.amountInr),
          taxImpact: 0,
        })),
      ];
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'refNo', label: 'Document #', align: 'left', format: 'text' },
        { key: 'type', label: 'Note Type', align: 'left', format: 'status' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'value', label: 'Value', align: 'right', format: 'currency', summable: true },
        { key: 'taxImpact', label: 'Tax Impact', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Notes', value: rows.length, format: 'number' },
        { label: 'Total Value', value: r2(rows.reduce((s, r) => s + Number(r.value), 0)), format: 'currency' },
      ];
      break;
    }

    case 'sales_vs_purchase': {
      const cur = buildSalesVsPurchaseRows(dateBounds.start, dateBounds.end);
      rows = cur.rows;
      columns = [
        { key: 'month', label: 'Month', align: 'left', format: 'text' },
        { key: 'orders', label: 'Bills', align: 'right', format: 'number', summable: true },
        { key: 'netSales', label: 'Net sales', align: 'right', format: 'currency', summable: true },
        { key: 'purchases', label: 'Purchases', align: 'right', format: 'currency', summable: true },
        { key: 'difference', label: 'Sales less purchases', align: 'right', format: 'currency', summable: true },
        { key: 'marginPercent', label: 'Margin %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Rows', value: rows.length, format: 'number' },
        { label: 'Sales', value: cur.totalSales, format: 'currency', tone: 'positive' },
        { label: 'Purchases', value: cur.totalPurchases, format: 'currency' },
        { label: 'Difference', value: cur.difference, format: 'currency', tone: cur.difference >= 0 ? 'positive' : 'negative' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'month',
        series: [
          { key: 'netSales', label: 'Net Sales', color: '#15803d' },
          { key: 'purchases', label: 'Purchases', color: '#0369a1' },
        ],
      };

      // Always support comparison payload if requested
      if (params.compareWithPrevious) {
        const prevWindow =
          params.compareStartDate && params.compareEndDate
            ? { startDate: params.compareStartDate, endDate: params.compareEndDate }
            : resolvePreviousComparisonRange(dateBounds.startIso, dateBounds.endIso);
        if (prevWindow) {
          const prevBounds = resolveReportDateBounds('custom', prevWindow.startDate, prevWindow.endDate);
          const prev = buildSalesVsPurchaseRows(prevBounds.start, prevBounds.end);
          comparison = {
            currentLabel: dateBounds.label,
            previousLabel: prevBounds.label,
            previousPeriod: { startDate: prevBounds.startIso, endDate: prevBounds.endIso },
            previousRows: prev.rows,
            currentTotals: summaryStats,
            previousTotals: [
              { label: 'Sales', value: prev.totalSales, format: 'currency' },
              { label: 'Purchases', value: prev.totalPurchases, format: 'currency' },
              { label: 'Difference', value: prev.difference, format: 'currency' },
            ],
            deltaStats: [
              {
                label: 'Sales',
                current: cur.totalSales,
                previous: prev.totalSales,
                delta: r2(cur.totalSales - prev.totalSales),
                deltaPercent: prev.totalSales > 0 ? r2(((cur.totalSales - prev.totalSales) / prev.totalSales) * 100) : null,
                format: 'currency',
              },
              {
                label: 'Purchases',
                current: cur.totalPurchases,
                previous: prev.totalPurchases,
                delta: r2(cur.totalPurchases - prev.totalPurchases),
                deltaPercent: prev.totalPurchases > 0 ? r2(((cur.totalPurchases - prev.totalPurchases) / prev.totalPurchases) * 100) : null,
                format: 'currency',
              },
              {
                label: 'Difference',
                current: cur.difference,
                previous: prev.difference,
                delta: r2(cur.difference - prev.difference),
                deltaPercent: prev.difference !== 0 ? r2(((cur.difference - prev.difference) / Math.abs(prev.difference)) * 100) : null,
                format: 'currency',
              },
            ],
          };
        }
      }
      break;
    }

    case 'daily_sales':
    case 'monthly_sales': {
      const isMonthly = def.id === 'monthly_sales';
      const m = new Map<string, { period: string; bills: number; cancelled: number; gross: number; discount: number; tax: number; net: number }>();
      for (const o of scopedOrders) {
        const key = isMonthly ? monthKeyOf(o.createdAt) : dateIsoOf(o.createdAt);
        const cur = m.get(key) || { period: key, bills: 0, cancelled: 0, gross: 0, discount: 0, tax: 0, net: 0 };
        if (o.status === 'cancelled') {
          cur.cancelled += 1;
        } else {
          cur.bills += 1;
          cur.gross = r2(cur.gross + o.subtotalInr);
          cur.discount = r2(cur.discount + o.discountInr);
          cur.tax = r2(cur.tax + o.taxInr);
          cur.net = r2(cur.net + o.totalInr);
        }
        m.set(key, cur);
      }
      rows = Array.from(m.values())
        .sort((a, b) => a.period.localeCompare(b.period))
        .map((x) => ({
          period: x.period,
          bills: x.bills,
          cancelled: x.cancelled,
          gross: x.gross,
          discount: x.discount,
          tax: x.tax,
          netSales: x.net,
          avgOrderValue: x.bills > 0 ? r2(x.net / x.bills) : 0,
        }));
      columns = [
        { key: 'period', label: isMonthly ? 'Month' : 'Date', align: 'left', format: isMonthly ? 'text' : 'date' },
        { key: 'bills', label: 'Bills', align: 'right', format: 'number', summable: true },
        { key: 'cancelled', label: 'Cancelled', align: 'right', format: 'number', summable: true },
        { key: 'gross', label: 'Gross', align: 'right', format: 'currency', summable: true },
        { key: 'discount', label: 'Discount', align: 'right', format: 'currency', summable: true },
        { key: 'tax', label: 'GST', align: 'right', format: 'currency', summable: true },
        { key: 'netSales', label: 'Net Total', align: 'right', format: 'currency', summable: true },
        { key: 'avgOrderValue', label: 'Avg Bill', align: 'right', format: 'currency' },
      ];
      summaryStats = [
        { label: 'Bills', value: rows.reduce((s, r) => s + Number(r.bills), 0), format: 'number' },
        { label: 'Discount', value: r2(rows.reduce((s, r) => s + Number(r.discount), 0)), format: 'currency' },
        { label: 'GST', value: r2(rows.reduce((s, r) => s + Number(r.tax), 0)), format: 'currency' },
        { label: 'Total Sales', value: r2(rows.reduce((s, r) => s + Number(r.netSales), 0)), format: 'currency', tone: 'positive' },
      ];
      chart = {
        type: isMonthly ? 'bar' : 'area',
        labelKey: 'period',
        series: [{ key: 'netSales', label: 'Net Sales (₹)', color: '#b45309' }],
      };
      break;
    }

    case 'branch_wise_sales':
    case 'branch_comparison': {
      const totalAll = r2(activeOrders.reduce((s, o) => s + o.totalInr, 0));
      rows = branchRows.map((b) => {
        const bOrds = activeOrders.filter((o) => o.branchId === b.id);
        const sales = r2(bOrds.reduce((s, o) => s + o.totalInr, 0));
        const collected = r2(completedPayments.filter((p) => p.branchId === b.id).reduce((s, p) => s + p.amountInr, 0));
        const poVal = r2(scopedPOs.filter((p) => p.branchId === b.id).reduce((s, p) => s + p.totalAmountInr, 0));
        const expVal = r2(scopedExpenses.filter((e) => e.branchId === b.id).reduce((s, e) => s + e.amountInr, 0));
        const profit = r2(sales - poVal - expVal);
        return {
          branch: b.name,
          city: b.city,
          orders: bOrds.length,
          sales,
          collected,
          purchases: poVal,
          expenses: expVal,
          estProfit: profit,
          avgOrderValue: bOrds.length > 0 ? r2(sales / bOrds.length) : 0,
          sharePercent: totalAll > 0 ? r2((sales / totalAll) * 100) : 0,
        };
      });
      columns = [
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'city', label: 'City', align: 'left', format: 'text' },
        { key: 'orders', label: 'Orders', align: 'right', format: 'number', summable: true },
        { key: 'sales', label: 'Sales', align: 'right', format: 'currency', summable: true },
        { key: 'collected', label: 'Collected', align: 'right', format: 'currency', summable: true },
        { key: 'purchases', label: 'Purchases', align: 'right', format: 'currency', summable: true },
        { key: 'expenses', label: 'Expenses', align: 'right', format: 'currency', summable: true },
        { key: 'estProfit', label: 'Net Surplus', align: 'right', format: 'currency', summable: true },
        { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Branches', value: rows.length, format: 'number' },
        { label: 'Total Sales', value: totalAll, format: 'currency', tone: 'positive' },
        { label: 'Collected', value: r2(rows.reduce((s, r) => s + Number(r.collected), 0)), format: 'currency' },
      ];
      chart = {
        type: 'bar',
        labelKey: 'branch',
        series: [
          { key: 'sales', label: 'Sales', color: '#15803d' },
          { key: 'expenses', label: 'Expenses', color: '#dc2626' },
        ],
      };
      break;
    }

    case 'product_wise_sales':
    case 'unsold_products': {
      const m = new Map<string, { name: string; category: string; qty: number; bills: Set<number>; value: number }>();
      for (const oi of scopedOrderItems) {
        const key = oi.itemName.trim().toLowerCase();
        const menuItem = oi.menuItemId ? menuMap.get(oi.menuItemId) : undefined;
        const cat = menuItem ? catNameMap.get(menuItem.categoryId) || 'General' : 'General';
        const cur = m.get(key) || { name: oi.itemName, category: cat, qty: 0, bills: new Set<number>(), value: 0 };
        cur.qty += Number(oi.quantity) || 0;
        cur.bills.add(oi.orderId);
        cur.value = r2(cur.value + (Number(oi.lineTotalInr) || 0));
        m.set(key, cur);
      }

      if (def.id === 'unsold_products') {
        rows = allMenuItems
          .filter((item) => !m.has(item.name.trim().toLowerCase()))
          .map((item) => ({
            name: item.name,
            category: catNameMap.get(item.categoryId) || 'General',
            price: r2(item.priceInr),
            soldQty: 0,
            salesValue: 0,
            availability: item.availabilityStatus.replace(/_/g, ' '),
          }));
        columns = [
          { key: 'name', label: 'Dish Name', align: 'left', format: 'text' },
          { key: 'category', label: 'Category', align: 'left', format: 'text' },
          { key: 'price', label: 'Menu Price', align: 'right', format: 'currency' },
          { key: 'soldQty', label: 'Sold Qty', align: 'right', format: 'qty' },
          { key: 'availability', label: 'Status', align: 'left', format: 'status' },
        ];
        summaryStats = [
          { label: 'Unsold Dishes', value: rows.length, format: 'number' },
          { label: 'Total Menu', value: allMenuItems.length, format: 'number' },
        ];
      } else {
        const totalSales = r2(Array.from(m.values()).reduce((s, x) => s + x.value, 0));
        rows = Array.from(m.values())
          .sort((a, b) => b.value - a.value)
          .map((x) => ({
            name: x.name,
            category: x.category,
            qty: x.qty,
            bills: x.bills.size,
            avgPrice: x.qty > 0 ? r2(x.value / x.qty) : 0,
            salesValue: x.value,
            sharePercent: totalSales > 0 ? r2((x.value / totalSales) * 100) : 0,
          }));
        columns = [
          { key: 'name', label: 'Product / Dish', align: 'left', format: 'text' },
          { key: 'category', label: 'Category', align: 'left', format: 'text' },
          { key: 'qty', label: 'Qty Sold', align: 'right', format: 'qty', summable: true },
          { key: 'bills', label: 'Bills', align: 'right', format: 'number' },
          { key: 'avgPrice', label: 'Avg Price', align: 'right', format: 'currency' },
          { key: 'salesValue', label: 'Value', align: 'right', format: 'currency', summable: true },
          { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
        ];
        const unsoldCount = allMenuItems.filter((item) => !m.has(item.name.trim().toLowerCase())).length;
        summaryStats = [
          { label: 'Products Sold', value: rows.length, format: 'number' },
          { label: 'Unsold', value: unsoldCount, format: 'number' },
          { label: 'Qty Sold', value: rows.reduce((s, r) => s + Number(r.qty), 0), format: 'qty' },
          { label: 'Value', value: totalSales, format: 'currency', tone: 'positive' },
        ];
        chart = {
          type: 'bar',
          labelKey: 'name',
          series: [{ key: 'salesValue', label: 'Sales (₹)', color: '#b45309' }],
        };
      }
      break;
    }

    case 'category_wise_sales': {
      const m = new Map<string, { category: string; qty: number; value: number }>();
      for (const oi of scopedOrderItems) {
        const menuItem = oi.menuItemId ? menuMap.get(oi.menuItemId) : undefined;
        const cat = menuItem ? catNameMap.get(menuItem.categoryId) || 'General' : 'General';
        const cur = m.get(cat) || { category: cat, qty: 0, value: 0 };
        cur.qty += oi.quantity;
        cur.value = r2(cur.value + oi.lineTotalInr);
        m.set(cat, cur);
      }
      const total = r2(Array.from(m.values()).reduce((s, x) => s + x.value, 0));
      rows = Array.from(m.values())
        .sort((a, b) => b.value - a.value)
        .map((x) => ({
          category: x.category,
          qty: x.qty,
          revenue: x.value,
          sharePercent: total > 0 ? r2((x.value / total) * 100) : 0,
        }));
      columns = [
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'qty', label: 'Qty Sold', align: 'right', format: 'qty', summable: true },
        { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency', summable: true },
        { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Categories', value: rows.length, format: 'number' },
        { label: 'Revenue', value: total, format: 'currency', tone: 'positive' },
      ];
      chart = { type: 'pie', labelKey: 'category', series: [{ key: 'revenue', label: 'Revenue (₹)', color: '#b45309' }] };
      break;
    }

    case 'channel_wise_sales': {
      const m = new Map<string, { channel: string; orders: number; cancelled: number; revenue: number }>();
      for (const o of scopedOrders) {
        const key = o.orderType;
        const cur = m.get(key) || { channel: key.replace(/_/g, ' '), orders: 0, cancelled: 0, revenue: 0 };
        if (o.status === 'cancelled') cur.cancelled += 1;
        else {
          cur.orders += 1;
          cur.revenue = r2(cur.revenue + o.totalInr);
        }
        m.set(key, cur);
      }
      const total = r2(Array.from(m.values()).reduce((s, x) => s + x.revenue, 0));
      rows = Array.from(m.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((x) => ({
          channel: x.channel,
          orders: x.orders,
          cancelled: x.cancelled,
          revenue: x.revenue,
          avgOrderValue: x.orders > 0 ? r2(x.revenue / x.orders) : 0,
          sharePercent: total > 0 ? r2((x.revenue / total) * 100) : 0,
        }));
      columns = [
        { key: 'channel', label: 'Order Channel', align: 'left', format: 'text' },
        { key: 'orders', label: 'Orders', align: 'right', format: 'number', summable: true },
        { key: 'cancelled', label: 'Cancelled', align: 'right', format: 'number', summable: true },
        { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency', summable: true },
        { key: 'avgOrderValue', label: 'Avg Bill', align: 'right', format: 'currency' },
        { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Channels', value: rows.length, format: 'number' },
        { label: 'Revenue', value: total, format: 'currency', tone: 'positive' },
      ];
      chart = { type: 'pie', labelKey: 'channel', series: [{ key: 'revenue', label: 'Revenue (₹)', color: '#b45309' }] };
      break;
    }

    case 'hourly_sales': {
      const hours = Array.from({ length: 24 }, (_, h) => ({
        hour: `${pad2(h)}:00`,
        orders: 0,
        revenue: 0,
      }));
      for (const o of activeOrders) {
        const h = new Date(o.createdAt).getHours();
        hours[h].orders += 1;
        hours[h].revenue = r2(hours[h].revenue + o.totalInr);
      }
      rows = hours.filter((h) => h.orders > 0 || h.revenue > 0);
      columns = [
        { key: 'hour', label: 'Hour', align: 'left', format: 'text' },
        { key: 'orders', label: 'Orders', align: 'right', format: 'number', summable: true },
        { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency', summable: true },
      ];
      const peak = [...rows].sort((a, b) => Number(b.revenue) - Number(a.revenue))[0];
      summaryStats = [
        { label: 'Peak Hour', value: peak ? String(peak.hour) : '—', format: 'text' },
        { label: 'Peak Revenue', value: peak ? Number(peak.revenue) : 0, format: 'currency', tone: 'positive' },
      ];
      chart = { type: 'bar', labelKey: 'hour', series: [{ key: 'revenue', label: 'Revenue (₹)', color: '#b45309' }] };
      break;
    }

    case 'table_zone_performance': {
      const m = new Map<string, { table: string; zone: string; orders: number; scans: number; revenue: number }>();
      for (const t of byBranch(allTables)) {
        m.set(String(t.id), { table: t.tableNumber, zone: t.zone, orders: 0, scans: 0, revenue: 0 });
      }
      for (const o of activeOrders) {
        if (!o.tableId) continue;
        const t = tableMap.get(o.tableId);
        const key = String(o.tableId);
        const cur = m.get(key) || { table: t?.tableNumber || `#${o.tableId}`, zone: t?.zone || 'Hall', orders: 0, scans: 0, revenue: 0 };
        cur.orders += 1;
        cur.revenue = r2(cur.revenue + o.totalInr);
        m.set(key, cur);
      }
      for (const q of scopedQrScans) {
        if (q.tableId && m.has(String(q.tableId))) m.get(String(q.tableId))!.scans += 1;
      }
      rows = Array.from(m.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((x) => ({
          table: x.table,
          zone: x.zone,
          scans: x.scans,
          orders: x.orders,
          revenue: x.revenue,
          avgBill: x.orders > 0 ? r2(x.revenue / x.orders) : 0,
        }));
      columns = [
        { key: 'table', label: 'Table', align: 'left', format: 'text' },
        { key: 'zone', label: 'Zone', align: 'left', format: 'text' },
        { key: 'scans', label: 'QR Scans', align: 'right', format: 'number', summable: true },
        { key: 'orders', label: 'Orders', align: 'right', format: 'number', summable: true },
        { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency', summable: true },
        { key: 'avgBill', label: 'Avg Bill', align: 'right', format: 'currency' },
      ];
      summaryStats = [
        { label: 'Tables', value: rows.length, format: 'number' },
        { label: 'QR Scans', value: rows.reduce((s, r) => s + Number(r.scans), 0), format: 'number' },
        { label: 'Table Revenue', value: r2(rows.reduce((s, r) => s + Number(r.revenue), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'table', series: [{ key: 'revenue', label: 'Revenue (₹)', color: '#b45309' }] };
      break;
    }

    case 'customer_wise_sales': {
      const m = new Map<string, { name: string; phone: string; orders: number; spent: number; lastDate: string }>();
      for (const o of activeOrders) {
        const key = (o.customerPhone || o.customerName || 'walk-in').trim().toLowerCase();
        const cur = m.get(key) || { name: o.customerName || 'Walk-in Guest', phone: o.customerPhone || '—', orders: 0, spent: 0, lastDate: '' };
        cur.orders += 1;
        cur.spent = r2(cur.spent + o.totalInr);
        const dt = dateIsoOf(o.createdAt);
        if (dt > cur.lastDate) cur.lastDate = dt;
        m.set(key, cur);
      }
      rows = Array.from(m.values())
        .sort((a, b) => b.spent - a.spent)
        .map((x) => ({
          name: x.name,
          phone: x.phone,
          orders: x.orders,
          spent: x.spent,
          avgOrderValue: x.orders > 0 ? r2(x.spent / x.orders) : 0,
          lastVisit: x.lastDate,
        }));
      columns = [
        { key: 'name', label: 'Customer', align: 'left', format: 'text' },
        { key: 'phone', label: 'Phone', align: 'left', format: 'text' },
        { key: 'orders', label: 'Orders', align: 'right', format: 'number', summable: true },
        { key: 'spent', label: 'Total Spent', align: 'right', format: 'currency', summable: true },
        { key: 'avgOrderValue', label: 'Avg Bill', align: 'right', format: 'currency' },
        { key: 'lastVisit', label: 'Last Visit', align: 'left', format: 'date' },
      ];
      summaryStats = [
        { label: 'Customers', value: rows.length, format: 'number' },
        { label: 'Repeat (2+)', value: rows.filter((x) => Number(x.orders) >= 2).length, format: 'number' },
        { label: 'Total Sales', value: r2(rows.reduce((s, r) => s + Number(r.spent), 0)), format: 'currency', tone: 'positive' },
      ];
      chart = { type: 'bar', labelKey: 'name', series: [{ key: 'spent', label: 'Spent (₹)', color: '#b45309' }] };
      break;
    }

    case 'coupon_discount_report': {
      const m = new Map<string, { code: string; uses: number; discount: number; revenue: number }>();
      for (const o of activeOrders) {
        if (!o.couponCode && o.discountInr <= 0) continue;
        const code = o.couponCode || 'MANUAL_WAIVE';
        const cur = m.get(code) || { code, uses: 0, discount: 0, revenue: 0 };
        cur.uses += 1;
        cur.discount = r2(cur.discount + o.discountInr);
        cur.revenue = r2(cur.revenue + o.totalInr);
        m.set(code, cur);
      }
      rows = Array.from(m.values()).sort((a, b) => b.discount - a.discount);
      columns = [
        { key: 'code', label: 'Coupon / Reason', align: 'left', format: 'text' },
        { key: 'uses', label: 'Uses', align: 'right', format: 'number', summable: true },
        { key: 'discount', label: 'Discount Given', align: 'right', format: 'currency', summable: true },
        { key: 'revenue', label: 'Net Revenue', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Codes Used', value: rows.length, format: 'number' },
        { label: 'Total Discount', value: r2(rows.reduce((s, r) => s + Number(r.discount), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'code', series: [{ key: 'discount', label: 'Discount (₹)', color: '#d97706' }] };
      break;
    }

    case 'daily_purchases':
    case 'monthly_purchases': {
      const isMonthly = def.id === 'monthly_purchases';
      const m = new Map<string, { period: string; bills: number; received: number; pending: number; total: number }>();
      for (const po of scopedPOs) {
        const key = isMonthly ? monthKeyOf(po.createdAt) : dateIsoOf(po.createdAt);
        const cur = m.get(key) || { period: key, bills: 0, received: 0, pending: 0, total: 0 };
        cur.bills += 1;
        cur.total = r2(cur.total + po.totalAmountInr);
        if (po.status === 'received') cur.received = r2(cur.received + po.totalAmountInr);
        else cur.pending = r2(cur.pending + po.totalAmountInr);
        m.set(key, cur);
      }
      rows = Array.from(m.values()).sort((a, b) => a.period.localeCompare(b.period));
      columns = [
        { key: 'period', label: isMonthly ? 'Month' : 'Date', align: 'left', format: isMonthly ? 'text' : 'date' },
        { key: 'bills', label: 'Bills', align: 'right', format: 'number', summable: true },
        { key: 'received', label: 'Received', align: 'right', format: 'currency', summable: true },
        { key: 'pending', label: 'Pending / Open', align: 'right', format: 'currency', summable: true },
        { key: 'total', label: 'Purchased', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'PO Bills', value: rows.reduce((s, r) => s + Number(r.bills), 0), format: 'number' },
        { label: 'Received', value: r2(rows.reduce((s, r) => s + Number(r.received), 0)), format: 'currency', tone: 'positive' },
        { label: 'Total Purchased', value: r2(rows.reduce((s, r) => s + Number(r.total), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'period', series: [{ key: 'total', label: 'Purchases (₹)', color: '#0369a1' }] };
      break;
    }

    case 'supplier_wise_purchases': {
      const m = new Map<number, { supplier: string; bills: number; total: number; outstanding: number }>();
      for (const po of scopedPOs) {
        const sup = allSuppliers.find((s) => s.id === po.supplierId);
        const cur = m.get(po.supplierId) || {
          supplier: sup?.name || `Supplier #${po.supplierId}`,
          bills: 0,
          total: 0,
          outstanding: r2(sup?.outstandingBalanceInr || 0),
        };
        cur.bills += 1;
        cur.total = r2(cur.total + po.totalAmountInr);
        m.set(po.supplierId, cur);
      }
      rows = Array.from(m.values()).sort((a, b) => b.total - a.total);
      columns = [
        { key: 'supplier', label: 'Supplier', align: 'left', format: 'text' },
        { key: 'bills', label: 'PO Bills', align: 'right', format: 'number', summable: true },
        { key: 'total', label: 'Total Purchased', align: 'right', format: 'currency', summable: true },
        { key: 'outstanding', label: 'Outstanding', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Suppliers', value: rows.length, format: 'number' },
        { label: 'Purchased', value: r2(rows.reduce((s, r) => s + Number(r.total), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'supplier', series: [{ key: 'total', label: 'Purchases (₹)', color: '#0369a1' }] };
      break;
    }

    case 'product_wise_purchases': {
      const m = new Map<string, { product: string; unit: string; bills: Set<number>; qty: number; total: number }>();
      for (const po of scopedPOs) {
        for (const item of po.itemsJson || []) {
          const key = (item.name || 'Item').trim().toLowerCase();
          const cur = m.get(key) || { product: item.name || 'Item', unit: item.unit || 'pcs', bills: new Set<number>(), qty: 0, total: 0 };
          cur.bills.add(po.id);
          const q = Number(item.quantity) || 0;
          const c = Number(item.unitCostInr) || 0;
          cur.qty = r3(cur.qty + q);
          cur.total = r2(cur.total + q * c);
          m.set(key, cur);
        }
      }
      rows = Array.from(m.values())
        .sort((a, b) => b.total - a.total)
        .map((x) => ({
          product: x.product,
          bills: x.bills.size,
          qty: x.qty,
          unit: x.unit,
          avgRate: x.qty > 0 ? r2(x.total / x.qty) : 0,
          purchased: x.total,
        }));
      columns = [
        { key: 'product', label: 'Product', align: 'left', format: 'text' },
        { key: 'bills', label: 'Bills', align: 'right', format: 'number' },
        { key: 'qty', label: 'Quantity', align: 'right', format: 'qty', summable: true },
        { key: 'unit', label: 'Unit', align: 'left', format: 'text' },
        { key: 'avgRate', label: 'Avg Rate', align: 'right', format: 'currency' },
        { key: 'purchased', label: 'Purchased', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Rows', value: rows.length, format: 'number' },
        { label: 'Quantity', value: r3(rows.reduce((s, r) => s + Number(r.qty), 0)), format: 'qty' },
        { label: 'Purchased', value: r2(rows.reduce((s, r) => s + Number(r.purchased), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'product', series: [{ key: 'purchased', label: 'Purchased (₹)', color: '#0369a1' }] };
      break;
    }

    case 'branch_wise_purchases': {
      rows = branchRows.map((b) => {
        const list = scopedPOs.filter((po) => po.branchId === b.id);
        return {
          branch: b.name,
          city: b.city,
          bills: list.length,
          received: r2(list.filter((p) => p.status === 'received').reduce((s, p) => s + p.totalAmountInr, 0)),
          total: r2(list.reduce((s, p) => s + p.totalAmountInr, 0)),
        };
      });
      columns = [
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'city', label: 'City', align: 'left', format: 'text' },
        { key: 'bills', label: 'PO Bills', align: 'right', format: 'number', summable: true },
        { key: 'received', label: 'Received', align: 'right', format: 'currency', summable: true },
        { key: 'total', label: 'Total', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Total Purchased', value: r2(rows.reduce((s, r) => s + Number(r.total), 0)), format: 'currency' },
      ];
      chart = { type: 'bar', labelKey: 'branch', series: [{ key: 'total', label: 'Purchased (₹)', color: '#0369a1' }] };
      break;
    }

    case 'pending_purchase_orders': {
      rows = byBranch(allPOs)
        .filter((po) => po.status === 'draft' || po.status === 'ordered')
        .map((po) => ({
          poNumber: po.poNumber,
          date: dateIsoOf(po.createdAt),
          branch: branchNameMap.get(po.branchId) || 'Branch',
          supplier: supplierNameMap.get(po.supplierId) || 'Supplier',
          items: (po.itemsJson || []).length,
          amount: r2(po.totalAmountInr),
          status: po.status,
        }));
      columns = [
        { key: 'poNumber', label: 'PO #', align: 'left', format: 'text' },
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'supplier', label: 'Supplier', align: 'left', format: 'text' },
        { key: 'items', label: 'Lines', align: 'right', format: 'number' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency', summable: true },
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
      ];
      summaryStats = [
        { label: 'Open POs', value: rows.length, format: 'number' },
        { label: 'Commitment', value: r2(rows.reduce((s, r) => s + Number(r.amount), 0)), format: 'currency' },
      ];
      break;
    }

    case 'purchase_rate_history': {
      for (const po of scopedPOs) {
        for (const item of po.itemsJson || []) {
          rows.push({
            date: dateIsoOf(po.createdAt),
            poNumber: po.poNumber,
            supplier: supplierNameMap.get(po.supplierId) || 'Supplier',
            product: item.name,
            qty: r3(item.quantity),
            unit: item.unit,
            unitRate: r2(item.unitCostInr),
            lineTotal: r2(item.quantity * item.unitCostInr),
          });
        }
      }
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'poNumber', label: 'PO #', align: 'left', format: 'text' },
        { key: 'supplier', label: 'Supplier', align: 'left', format: 'text' },
        { key: 'product', label: 'Product', align: 'left', format: 'text' },
        { key: 'qty', label: 'Qty', align: 'right', format: 'qty', summable: true },
        { key: 'unit', label: 'Unit', align: 'left', format: 'text' },
        { key: 'unitRate', label: 'Unit Rate', align: 'right', format: 'currency' },
        { key: 'lineTotal', label: 'Total', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Entries', value: rows.length, format: 'number' },
        { label: 'Total', value: r2(rows.reduce((s, r) => s + Number(r.lineTotal), 0)), format: 'currency' },
      ];
      break;
    }

    case 'payment_mode_summary': {
      const m = new Map<string, { method: string; count: number; amount: number }>();
      for (const p of completedPayments) {
        const key = String(p.method || 'other').toUpperCase();
        const cur = m.get(key) || { method: key, count: 0, amount: 0 };
        cur.count += 1;
        cur.amount = r2(cur.amount + p.amountInr);
        m.set(key, cur);
      }
      const total = r2(Array.from(m.values()).reduce((s, x) => s + x.amount, 0));
      rows = Array.from(m.values())
        .sort((a, b) => b.amount - a.amount)
        .map((x) => ({
          method: x.method,
          count: x.count,
          amount: x.amount,
          sharePercent: total > 0 ? r2((x.amount / total) * 100) : 0,
        }));
      columns = [
        { key: 'method', label: 'Payment Mode', align: 'left', format: 'text' },
        { key: 'count', label: 'Transactions', align: 'right', format: 'number', summable: true },
        { key: 'amount', label: 'Collected', align: 'right', format: 'currency', summable: true },
        { key: 'sharePercent', label: 'Share %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Transactions', value: rows.reduce((s, r) => s + Number(r.count), 0), format: 'number' },
        { label: 'Total Collected', value: total, format: 'currency', tone: 'positive' },
      ];
      chart = { type: 'pie', labelKey: 'method', series: [{ key: 'amount', label: 'Collected (₹)', color: '#15803d' }] };
      break;
    }

    case 'collection_register': {
      rows = completedPayments.map((p) => ({
        date: dateIsoOf(p.createdAt),
        invoiceNo: orderMap.get(p.orderId)?.orderNumber || `#${p.orderId}`,
        branch: branchNameMap.get(p.branchId) || 'Branch',
        method: String(p.method).toUpperCase(),
        ref: p.referenceNo || '—',
        cashier: p.recordedByName,
        amount: r2(p.amountInr),
      }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'invoiceNo', label: 'Invoice #', align: 'left', format: 'text' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'method', label: 'Mode', align: 'left', format: 'text' },
        { key: 'ref', label: 'Reference', align: 'left', format: 'text' },
        { key: 'cashier', label: 'Recorded By', align: 'left', format: 'text' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency', summable: true },
      ];
      summaryStats = [
        { label: 'Receipts', value: rows.length, format: 'number' },
        { label: 'Collected', value: r2(rows.reduce((s, r) => s + Number(r.amount), 0)), format: 'currency', tone: 'positive' },
      ];
      break;
    }

    case 'cash_register_shifts': {
      rows = byBranch(allShifts)
        .filter((s) => inRange(s.openedAt, dateBounds.start, dateBounds.end))
        .map((s) => ({
          opened: dateIsoOf(s.openedAt),
          branch: branchNameMap.get(s.branchId) || 'Branch',
          staff: s.openedByName,
          opening: r2(s.openingBalanceInr),
          cashSales: r2(s.cashSalesInr),
          expected: r2(s.expectedBalanceInr),
          closing: s.closingBalanceInr !== null ? r2(s.closingBalanceInr) : 0,
          variance: s.closingBalanceInr !== null ? r2(s.closingBalanceInr - s.expectedBalanceInr) : 0,
          status: s.status,
        }));
      columns = [
        { key: 'opened', label: 'Date', align: 'left', format: 'date' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'staff', label: 'Opened By', align: 'left', format: 'text' },
        { key: 'opening', label: 'Opening', align: 'right', format: 'currency' },
        { key: 'cashSales', label: 'Cash Sales', align: 'right', format: 'currency', summable: true },
        { key: 'expected', label: 'Expected', align: 'right', format: 'currency' },
        { key: 'closing', label: 'Actual Close', align: 'right', format: 'currency' },
        { key: 'variance', label: 'Variance', align: 'right', format: 'currency', summable: true },
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
      ];
      summaryStats = [
        { label: 'Shifts', value: rows.length, format: 'number' },
        { label: 'Cash Sales', value: r2(rows.reduce((s, r) => s + Number(r.cashSales), 0)), format: 'currency' },
      ];
      break;
    }

    case 'reservations_summary': {
      rows = byBranch(allReservations)
        .filter((r) => inRange(r.reservationDate || r.createdAt, dateBounds.start, dateBounds.end))
        .map((r) => ({
          date: r.reservationDate,
          time: r.startTime,
          guest: r.customerName,
          phone: r.customerPhone,
          guests: r.guestCount,
          branch: branchNameMap.get(r.branchId) || 'Branch',
          status: r.status,
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'time', label: 'Time', align: 'left', format: 'text' },
        { key: 'guest', label: 'Guest', align: 'left', format: 'text' },
        { key: 'phone', label: 'Phone', align: 'left', format: 'text' },
        { key: 'guests', label: 'Covers', align: 'right', format: 'number', summable: true },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
      ];
      summaryStats = [
        { label: 'Bookings', value: rows.length, format: 'number' },
        { label: 'Total Covers', value: rows.reduce((s, r) => s + Number(r.guests), 0), format: 'number' },
      ];
      break;
    }

    case 'staff_tasks_summary': {
      const m = new Map<string, { staff: string; total: number; done: number; pending: number }>();
      for (const t of byBranch(allTasks).filter((x) => inRange(x.createdAt, dateBounds.start, dateBounds.end))) {
        const cur = m.get(t.assignedToName) || { staff: t.assignedToName, total: 0, done: 0, pending: 0 };
        cur.total += 1;
        if (t.status === 'completed' || t.status === 'verified') cur.done += 1;
        else cur.pending += 1;
        m.set(t.assignedToName, cur);
      }
      rows = Array.from(m.values()).map((x) => ({
        ...x,
        completionPercent: x.total > 0 ? r2((x.done / x.total) * 100) : 0,
      }));
      columns = [
        { key: 'staff', label: 'Staff / Team', align: 'left', format: 'text' },
        { key: 'total', label: 'Assigned', align: 'right', format: 'number', summable: true },
        { key: 'done', label: 'Completed', align: 'right', format: 'number', summable: true },
        { key: 'pending', label: 'Pending', align: 'right', format: 'number', summable: true },
        { key: 'completionPercent', label: 'Rate %', align: 'right', format: 'percent' },
      ];
      summaryStats = [
        { label: 'Tasks', value: rows.reduce((s, r) => s + Number(r.total), 0), format: 'number' },
        { label: 'Completed', value: rows.reduce((s, r) => s + Number(r.done), 0), format: 'number', tone: 'positive' },
      ];
      break;
    }

    case 'staff_attendance_summary': {
      const m = new Map<string, { staff: string; present: number; late: number; absent: number; leave: number; otMins: number }>();
      for (const a of byBranch(allAttendance).filter((x) => inRange(x.attendanceDate || x.createdAt, dateBounds.start, dateBounds.end))) {
        const cur = m.get(a.staffName) || { staff: a.staffName, present: 0, late: 0, absent: 0, leave: 0, otMins: 0 };
        if (a.status === 'present') cur.present += 1;
        else if (a.status === 'late') cur.late += 1;
        else if (a.status === 'absent') cur.absent += 1;
        else cur.leave += 1;
        cur.otMins += Number(a.overtimeMins) || 0;
        m.set(a.staffName, cur);
      }
      rows = Array.from(m.values());
      columns = [
        { key: 'staff', label: 'Staff', align: 'left', format: 'text' },
        { key: 'present', label: 'Present', align: 'right', format: 'number', summable: true },
        { key: 'late', label: 'Late', align: 'right', format: 'number', summable: true },
        { key: 'absent', label: 'Absent', align: 'right', format: 'number', summable: true },
        { key: 'leave', label: 'Leave', align: 'right', format: 'number', summable: true },
        { key: 'otMins', label: 'Overtime (min)', align: 'right', format: 'number', summable: true },
      ];
      summaryStats = [
        { label: 'Staff Tracked', value: rows.length, format: 'number' },
        { label: 'OT Minutes', value: rows.reduce((s, r) => s + Number(r.otMins), 0), format: 'number' },
      ];
      break;
    }

    case 'loyalty_points_ledger': {
      rows = allLoyalty
        .filter((l) => inRange(l.createdAt, dateBounds.start, dateBounds.end))
        .map((l) => ({
          date: dateIsoOf(l.createdAt),
          customer: customerMap.get(l.customerId)?.fullName || `Customer #${l.customerId}`,
          type: l.type,
          points: l.points,
          description: l.description,
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'type', label: 'Type', align: 'left', format: 'status' },
        { key: 'points', label: 'Points', align: 'right', format: 'number', summable: true },
        { key: 'description', label: 'Note', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Transactions', value: rows.length, format: 'number' },
        { label: 'Net Points', value: rows.reduce((s, r) => s + Number(r.points), 0), format: 'number' },
      ];
      break;
    }

    case 'wallet_ledger': {
      rows = allWallets
        .filter((w) => inRange(w.createdAt, dateBounds.start, dateBounds.end))
        .map((w) => ({
          date: dateIsoOf(w.createdAt),
          customer: customerMap.get(w.customerId)?.fullName || `Customer #${w.customerId}`,
          type: w.type,
          amount: r2(w.amountInr),
          balanceAfter: r2(w.balanceAfterInr),
          description: w.description,
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'type', label: 'Type', align: 'left', format: 'status' },
        { key: 'amount', label: 'Amount', align: 'right', format: 'currency', summable: true },
        { key: 'balanceAfter', label: 'Balance After', align: 'right', format: 'currency' },
        { key: 'description', label: 'Note', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Entries', value: rows.length, format: 'number' },
        { label: 'Volume', value: r2(rows.reduce((s, r) => s + Number(r.amount), 0)), format: 'currency' },
      ];
      break;
    }

    case 'guest_feedback_report': {
      rows = byBranch(allFeedback)
        .filter((f) => inRange(f.createdAt, dateBounds.start, dateBounds.end))
        .map((f) => ({
          date: dateIsoOf(f.createdAt),
          guest: f.customerName,
          branch: branchNameMap.get(f.branchId) || 'Branch',
          overall: f.rating,
          food: f.foodRating,
          service: f.serviceRating,
          comment: f.comment || '—',
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'guest', label: 'Guest', align: 'left', format: 'text' },
        { key: 'branch', label: 'Branch', align: 'left', format: 'text' },
        { key: 'overall', label: 'Overall ★', align: 'right', format: 'number' },
        { key: 'food', label: 'Food ★', align: 'right', format: 'number' },
        { key: 'service', label: 'Service ★', align: 'right', format: 'number' },
        { key: 'comment', label: 'Comment', align: 'left', format: 'text' },
      ];
      const avg = rows.length > 0 ? r2(rows.reduce((s, r) => s + Number(r.overall), 0) / rows.length) : 0;
      summaryStats = [
        { label: 'Reviews', value: rows.length, format: 'number' },
        { label: 'Avg Rating', value: `${avg}/5`, format: 'text' },
      ];
      break;
    }

    case 'customer_complaints_report': {
      rows = byBranch(allComplaints)
        .filter((c) => inRange(c.createdAt, dateBounds.start, dateBounds.end))
        .map((c) => ({
          date: dateIsoOf(c.createdAt),
          customer: c.customerName,
          category: c.category,
          subject: c.subject,
          status: c.status,
          resolution: c.resolutionNote || '—',
        }));
      columns = [
        { key: 'date', label: 'Date', align: 'left', format: 'date' },
        { key: 'customer', label: 'Customer', align: 'left', format: 'text' },
        { key: 'category', label: 'Category', align: 'left', format: 'text' },
        { key: 'subject', label: 'Subject', align: 'left', format: 'text' },
        { key: 'status', label: 'Status', align: 'left', format: 'status' },
        { key: 'resolution', label: 'Resolution', align: 'left', format: 'text' },
      ];
      summaryStats = [
        { label: 'Complaints', value: rows.length, format: 'number' },
        { label: 'Open', value: rows.filter((x) => x.status !== 'resolved').length, format: 'number' },
      ];
      break;
    }

    case 'executive_summary':
    default: {
      const salesTotal = r2(activeOrders.reduce((s, o) => s + o.totalInr, 0));
      const taxable = r2(activeOrders.reduce((s, o) => s + orderTaxBreakdown(o, defaultTaxRate, taxInclusive).taxable, 0));
      const taxTotal = r2(activeOrders.reduce((s, o) => s + o.taxInr, 0));
      const collected = r2(completedPayments.reduce((s, p) => s + p.amountInr, 0));
      const poTotal = r2(scopedPOs.reduce((s, p) => s + p.totalAmountInr, 0));
      const expTotal = r2(scopedExpenses.reduce((s, e) => s + e.amountInr, 0));
      const netProfit = r2(taxable - poTotal - expTotal);
      rows = [
        { metric: 'Total Active Orders', value: activeOrders.length, category: 'Volume' },
        { metric: 'Cancelled Orders', value: cancelledOrders.length, category: 'Volume' },
        { metric: 'Gross Invoice Sales', value: salesTotal, category: 'Revenue' },
        { metric: 'Net Taxable Sales', value: taxable, category: 'Revenue' },
        { metric: 'Output GST', value: taxTotal, category: 'Tax' },
        { metric: 'Collected Payments', value: collected, category: 'Cash' },
        { metric: 'Purchase Orders Total', value: poTotal, category: 'Cost' },
        { metric: 'Operating Expenses', value: expTotal, category: 'Cost' },
        { metric: 'Estimated Net Profit', value: netProfit, category: 'Profit' },
      ];
      columns = [
        { key: 'category', label: 'Area', align: 'left', format: 'text' },
        { key: 'metric', label: 'Metric', align: 'left', format: 'text' },
        { key: 'value', label: 'Value', align: 'right', format: 'currency' },
      ];
      summaryStats = [
        { label: 'Sales', value: salesTotal, format: 'currency', tone: 'positive' },
        { label: 'Purchases', value: poTotal, format: 'currency' },
        { label: 'Expenses', value: expTotal, format: 'currency' },
        { label: 'Net Profit', value: netProfit, format: 'currency', tone: netProfit >= 0 ? 'positive' : 'negative' },
      ];
      chart = { type: 'bar', labelKey: 'metric', series: [{ key: 'value', label: 'Value', color: '#b45309' }] };
      break;
    }
  }

  const processed = applyPostProcessing(rows, columns, params);

  return {
    id: def.id,
    customReportId: params.customReportId,
    title: params.overrideTitle || def.title,
    subtitle: def.description,
    category: params.customReportId ? 'custom' : def.category,
    displayType: comparison ? 'comparison' : def.displayType,
    period: {
      preset: dateBounds.preset,
      startDate: dateBounds.startIso,
      endDate: dateBounds.endIso,
      label: dateBounds.label,
      branchId,
      branchLabel,
      currency,
      restaurantName,
      gstin: gstin || undefined,
    },
    columns: processed.columns,
    rows: processed.rows,
    totalRowsBeforeLimit: processed.totalRowsBeforeLimit,
    totalsRow: processed.totalsRow,
    summaryStats,
    chart,
    tAccount,
    comparison,
    gstr1Json,
    notes: notes.length > 0 ? notes : undefined,
    generatedAt: new Date().toISOString(),
  };
}
