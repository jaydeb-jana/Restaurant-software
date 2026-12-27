import { formatInr, rowsToCsv } from './restaurant-engine';

export interface AnalyticsExportData {
  summary: {
    totalRevenueInr: number;
    collectedRevenueInr: number;
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    cancellationRatePercent?: number;
    avgOrderValueInr: number;
    qrScansCount?: number;
    qrOrdersCount?: number;
    qrConversionRatePercent?: number;
    totalItemsSold: number;
    uniqueCustomers: number;
    repeatCustomers: number;
    repeatRatePercent: number;
    peakHourLabel: string;
    peakHourOrders: number;
    peakDayLabel: string;
    topDishName: string;
    topDishQty: number;
    topAreaName?: string;
    topAreaRevenueInr?: number;
    topPaymentMethod?: string;
    topPaymentAmountInr?: number;
    topPaymentSharePercent?: number;
  };
  dailyBreakdown: Array<{
    date: string;
    orders: number;
    completedOrders: number;
    cancelledOrders: number;
    revenueInr: number;
    itemsSold: number;
    uniqueCustomers: number;
    avgOrderValueInr: number;
  }>;
  topDishes: Array<{
    name: string;
    category: string;
    quantity: number;
    revenueInr: number;
    ordersCount: number;
    avgPriceInr: number;
    sharePercent: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    quantity: number;
    revenueInr: number;
    sharePercent: number;
  }>;
  paymentBreakdown: Array<{
    method: string;
    count: number;
    amountInr: number;
    sharePercent: number;
  }>;
  customerFavorites: Array<{
    name: string;
    phone: string;
    ordersCount: number;
    totalSpentInr: number;
    avgOrderValueInr: number;
    favoriteDish: string;
    favoriteDishCount: number;
    topDishes?: Array<{ name: string; count: number }>;
    favoriteOrderType: string;
    lastOrderAt: string;
  }>;
  tablePerformance: Array<{
    tableNumber: string;
    zone?: string;
    qrScans?: number;
    ordersCount: number;
    revenueInr: number;
    avgOrderValueInr: number;
  }>;
  areaBreakdown?: Array<{
    area: string;
    kind: 'zone' | 'service';
    ordersCount: number;
    revenueInr: number;
    sharePercent: number;
    avgOrderValueInr: number;
  }>;
  channelBreakdown?: Array<{
    key: 'qr_code' | 'waiter' | 'counter';
    label: string;
    totalOrders: number;
    completedCount: number;
    cancelledCount: number;
    cancellationRatePercent: number;
    revenueInr: number;
    sharePercent: number;
    avgOrderValueInr: number;
  }>;
  cancellationByChannel?: Array<{
    type: string;
    totalOrders: number;
    cancelledOrders: number;
    cancellationRatePercent: number;
    revenueInr: number;
  }>;
  couponSummary?: {
    totalDiscountInr: number;
    discountedOrdersCount: number;
    topCoupons: Array<{ code: string; uses: number; totalDiscountInr: number }>;
  };
  taxAndCharges?: {
    taxInr: number;
    serviceChargeInr: number;
    deliveryChargeInr: number;
  };
}

export interface GstCaReportPayload {
  business: {
    name: string;
    gstin: string;
    phone: string;
    email: string;
    address: string;
    branchName: string;
    taxRatePercent: number;
    taxInclusive: boolean;
    sacCode: string;
  };
  period: {
    startDate: string;
    endDate: string;
    generatedAt: string;
  };
  summary: {
    totalInvoices: number;
    completedInvoices: number;
    cancelledInvoices: number;
    cancelledValueInr: number;
    grossSalesInr: number;
    totalDiscountInr: number;
    taxableValueInr: number;
    totalTaxInr: number;
    cgstInr: number;
    sgstInr: number;
    otherChargesInr: number;
    netInvoiceTotalInr: number;
    totalCollectedPaymentsInr: number;
  };
  paymentSummary: Array<{
    method: string;
    count: number;
    amountInr: number;
  }>;
  taxSlabBreakdown: Array<{
    ratePercent: number;
    invoiceCount: number;
    taxableValueInr: number;
    cgstInr: number;
    sgstInr: number;
    totalTaxInr: number;
    invoiceTotalInr: number;
  }>;
  dailySummary: Array<{
    date: string;
    invoiceCount: number;
    taxableValueInr: number;
    cgstInr: number;
    sgstInr: number;
    totalTaxInr: number;
    invoiceTotalInr: number;
  }>;
  invoiceRegister: Array<{
    invoiceNumber: string;
    date: string;
    createdAt: string;
    orderType: string;
    customerName: string;
    customerPhone: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    subtotalInr: number;
    discountInr: number;
    couponCode: string;
    taxableValueInr: number;
    effectiveTaxRatePercent: number;
    cgstInr: number;
    sgstInr: number;
    totalTaxInr: number;
    otherChargesInr: number;
    totalInr: number;
  }>;
  cancelledRegister: Array<{
    invoiceNumber: string;
    date: string;
    orderType: string;
    customerName: string;
    totalInr: number;
  }>;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCsvCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  const s = String(value);
  // Prevent CSV spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

function buildSafeCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const safeRows = rows.map((row) => row.map(sanitizeCsvCell));
  return `\uFEFF${rowsToCsv(headers, safeRows)}`;
}

function triggerDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function slugFileToken(input: string): string {
  return String(input || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'report';
}

function formatDateShort(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function downloadAnalyticsCsv(
  data: AnalyticsExportData,
  activeTab: string,
  preset: string
): void {
  let headers: string[] = [];
  let rows: Array<Array<string | number | null | undefined>> = [];

  if (activeTab === 'dishes') {
    headers = ['Dish', 'Category', 'Quantity Sold', 'Orders', 'Revenue (INR)', 'Avg Price (INR)', 'Share (%)'];
    rows = data.topDishes.map((d) => [
      d.name,
      d.category,
      d.quantity,
      d.ordersCount,
      d.revenueInr,
      d.avgPriceInr,
      d.sharePercent,
    ]);
  } else if (activeTab === 'customers') {
    headers = [
      'Customer',
      'Phone',
      'Orders',
      'Total Spent (INR)',
      'Avg Order (INR)',
      'Top Favorite Dishes',
      'Preferred Mode',
      'Last Order',
    ];
    rows = data.customerFavorites.map((c) => [
      c.name,
      c.phone,
      c.ordersCount,
      c.totalSpentInr,
      c.avgOrderValueInr,
      (c.topDishes || [{ name: c.favoriteDish, count: c.favoriteDishCount }])
        .map((d) => `${d.name} (${d.count})`)
        .join(' | '),
      c.favoriteOrderType,
      formatDateShort(c.lastOrderAt),
    ]);
  } else if (activeTab === 'tables') {
    headers = ['Table', 'Area / Zone', 'QR Scans', 'Orders', 'Avg Bill (INR)', 'Revenue (INR)'];
    rows = data.tablePerformance.map((t) => [
      t.tableNumber,
      t.zone || 'Main Hall',
      t.qrScans || 0,
      t.ordersCount,
      t.avgOrderValueInr,
      t.revenueInr,
    ]);
  } else if (activeTab === 'more') {
    headers = ['Channel', 'Total Orders', 'Completed', 'Cancelled', 'Avg Bill (INR)', 'Cancel Rate (%)'];
    rows = (data.channelBreakdown || []).map((ch) => [
      ch.label,
      ch.totalOrders,
      ch.completedCount,
      ch.cancelledCount,
      ch.avgOrderValueInr,
      ch.cancellationRatePercent,
    ]);
  } else {
    headers = ['Date', 'Orders', 'Completed', 'Cancelled', 'Items Sold', 'Guests', 'Revenue (INR)', 'Avg Order (INR)'];
    rows = data.dailyBreakdown.map((d) => [
      d.date,
      d.orders,
      d.completedOrders,
      d.cancelledOrders,
      d.itemsSold,
      d.uniqueCustomers,
      d.revenueInr,
      d.avgOrderValueInr,
    ]);
  }

  const csv = buildSafeCsv(headers, rows);
  triggerDownload(csv, 'text/csv;charset=utf-8;', `analytics-${slugFileToken(activeTab)}-${slugFileToken(preset)}.csv`);
}

export function downloadAnalyticsJson(
  data: AnalyticsExportData,
  preset: string,
  rangeLabel: string
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    range: rangeLabel,
    preset,
    ...data,
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;',
    `analytics-${slugFileToken(preset)}.json`
  );
}

export function downloadAnalyticsHtml(
  data: AnalyticsExportData,
  preset: string,
  rangeLabel: string
): void {
  const generatedAt = new Date().toLocaleString('en-IN');

  const dailyRows = data.dailyBreakdown
    .map(
      (d) => `<tr>
        <td>${escapeHtml(formatDateShort(d.date))}</td>
        <td class="num">${d.orders}</td>
        <td class="num">${d.completedOrders}</td>
        <td class="num">${d.cancelledOrders}</td>
        <td class="num">${d.itemsSold}</td>
        <td class="num strong">${escapeHtml(formatInr(d.revenueInr))}</td>
      </tr>`
    )
    .join('');

  const dishRows = data.topDishes
    .slice(0, 25)
    .map(
      (d, i) => `<tr>
        <td class="num">${i + 1}</td>
        <td>${escapeHtml(d.name)}</td>
        <td>${escapeHtml(d.category)}</td>
        <td class="num">${d.quantity}</td>
        <td class="num">${escapeHtml(formatInr(d.revenueInr))}</td>
        <td class="num">${d.sharePercent}%</td>
      </tr>`
    )
    .join('');

  const areaRows = (data.areaBreakdown || [])
    .map(
      (a) => `<tr>
        <td>${escapeHtml(a.area)}</td>
        <td class="num">${a.ordersCount}</td>
        <td class="num">${escapeHtml(formatInr(a.avgOrderValueInr))}</td>
        <td class="num strong">${escapeHtml(formatInr(a.revenueInr))} (${a.sharePercent}%)</td>
      </tr>`
    )
    .join('');

  const paymentRows = data.paymentBreakdown
    .map(
      (p) => `<tr>
        <td>${escapeHtml(p.method)}</td>
        <td class="num">${p.count}</td>
        <td class="num strong">${escapeHtml(formatInr(p.amountInr))} (${p.sharePercent}%)</td>
      </tr>`
    )
    .join('');

  const couponRows = (data.couponSummary?.topCoupons || [])
    .map(
      (c) => `<tr>
        <td class="mono">${escapeHtml(c.code)}</td>
        <td class="num">${c.uses}</td>
        <td class="num">-${escapeHtml(formatInr(c.totalDiscountInr))}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Analytics Report — ${escapeHtml(rangeLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #1c1917; background: #fafaf9; margin: 0; padding: 24px; line-height: 1.45; }
    .container { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #e7e5e4; border-radius: 14px; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #b45309; padding-bottom: 16px; margin-bottom: 22px; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    .muted { color: #78716c; font-size: 12px; }
    .badge { display: inline-block; background: #fef3c7; color: #92400e; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #e7e5e4; border-radius: 10px; padding: 12px 14px; background: #fafaf9; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #78716c; font-weight: 600; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    h2 { font-size: 15px; margin: 24px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #e7e5e4; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #f5f5f4; text-align: left; }
    th { background: #fafaf9; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #57534e; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 700; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 600; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e7e5e4; font-size: 11px; color: #78716c; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    @media print { body { background: #fff; padding: 0; } .container { border: none; padding: 0; max-width: 100%; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <h1>Restaurant Sales Analytics Report</h1>
        <div class="muted" style="margin-top:4px;">Period: ${escapeHtml(rangeLabel)} &middot; Generated ${escapeHtml(generatedAt)}</div>
      </div>
      <div style="text-align:right;">
        <span class="badge">${escapeHtml(rangeLabel)}</span>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Revenue</div><div class="kpi-val">${escapeHtml(formatInr(data.summary.totalRevenueInr))}</div><div class="muted">Collected ${escapeHtml(formatInr(data.summary.collectedRevenueInr))}</div></div>
      <div class="kpi"><div class="kpi-label">Orders</div><div class="kpi-val">${data.summary.totalOrders}</div><div class="muted">${data.summary.completedOrders} completed &middot; ${data.summary.cancelledOrders} cancelled</div></div>
      <div class="kpi"><div class="kpi-label">QR Scans</div><div class="kpi-val">${data.summary.qrScansCount ?? 0}</div><div class="muted">${data.summary.qrOrdersCount ?? 0} orders (${data.summary.qrConversionRatePercent ?? 0}% conv)</div></div>
      <div class="kpi"><div class="kpi-label">Items Sold</div><div class="kpi-val">${data.summary.totalItemsSold}</div><div class="muted">Top: ${escapeHtml(data.summary.topDishName)}</div></div>
      <div class="kpi"><div class="kpi-label">GST / Tax</div><div class="kpi-val">${escapeHtml(formatInr(data.taxAndCharges?.taxInr || 0))}</div><div class="muted">Discounts ${escapeHtml(formatInr(data.couponSummary?.totalDiscountInr || 0))}</div></div>
    </div>

    <h2>Daily Breakdown</h2>
    <table>
      <thead><tr><th>Date</th><th class="num">Orders</th><th class="num">Done</th><th class="num">Cancelled</th><th class="num">Items</th><th class="num">Revenue</th></tr></thead>
      <tbody>${dailyRows || '<tr><td colspan="6" class="muted">No daily records</td></tr>'}</tbody>
    </table>

    <h2>Top Selling Dishes</h2>
    <table>
      <thead><tr><th class="num">#</th><th>Dish</th><th>Category</th><th class="num">Qty</th><th class="num">Revenue</th><th class="num">Share</th></tr></thead>
      <tbody>${dishRows || '<tr><td colspan="6" class="muted">No dish sales</td></tr>'}</tbody>
    </table>

    <div class="grid2">
      <div>
        <h2>Top Selling Area</h2>
        <table>
          <thead><tr><th>Area</th><th class="num">Orders</th><th class="num">Avg Bill</th><th class="num">Revenue</th></tr></thead>
          <tbody>${areaRows || '<tr><td colspan="4" class="muted">No area data</td></tr>'}</tbody>
        </table>
      </div>
      <div>
        <h2>Payment Methods</h2>
        <table>
          <thead><tr><th>Method</th><th class="num">Txns</th><th class="num">Amount</th></tr></thead>
          <tbody>${paymentRows || '<tr><td colspan="3" class="muted">No payments</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    ${
      couponRows
        ? `<h2>All Coupons Used</h2>
    <table>
      <thead><tr><th>Coupon Code</th><th class="num">Uses</th><th class="num">Total Discount</th></tr></thead>
      <tbody>${couponRows}</tbody>
    </table>`
        : ''
    }

    <div class="footer">
      <span>Prepared for management review</span>
      <button class="no-print" onclick="window.print()" style="cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid #d6d3d1;background:#fff;font-size:12px;font-weight:600;">Print / Save PDF</button>
    </div>
  </div>
</body>
</html>`;

  triggerDownload(html, 'text/html;charset=utf-8;', `analytics-report-${slugFileToken(preset)}.html`);
}

export function buildGstCaSummaryText(report: GstCaReportPayload, rangeLabel: string): string {
  const { business, summary, taxSlabBreakdown } = report;
  const periodText =
    report.period.startDate && report.period.endDate
      ? `${formatDateShort(report.period.startDate)} to ${formatDateShort(report.period.endDate)}`
      : rangeLabel;

  const slabs = taxSlabBreakdown
    .map(
      (s) =>
        `  - ${s.ratePercent}% GST: ${s.invoiceCount} bills | Taxable ${formatInr(s.taxableValueInr)} | Tax ${formatInr(s.totalTaxInr)}`
    )
    .join('\n');

  return [
    `GST FILING SALES SUMMARY (For CA)`,
    `Business: ${business.name}${business.branchName !== 'All Branches' ? ` (${business.branchName})` : ''}`,
    `GSTIN: ${business.gstin || 'Not Provided — please update in Settings'}`,
    `SAC Code: ${business.sacCode} (Restaurant Services)`,
    `Period: ${periodText}`,
    ``,
    `SALES & TAX SUMMARY:`,
    `• Active Invoices: ${summary.totalInvoices} (Completed: ${summary.completedInvoices})`,
    `• Cancelled Invoices: ${summary.cancelledInvoices} (${formatInr(summary.cancelledValueInr)})`,
    `• Gross Sales (Subtotal): ${formatInr(summary.grossSalesInr)}`,
    `• Total Discounts: -${formatInr(summary.totalDiscountInr)}`,
    `• Taxable Value: ${formatInr(summary.taxableValueInr)}`,
    `• CGST: ${formatInr(summary.cgstInr)}`,
    `• SGST: ${formatInr(summary.sgstInr)}`,
    `• Total GST Collected: ${formatInr(summary.totalTaxInr)}`,
    summary.otherChargesInr > 0 ? `• Service / Other Charges: ${formatInr(summary.otherChargesInr)}` : '',
    `• Net Invoice Total: ${formatInr(summary.netInvoiceTotalInr)}`,
    `• Total Payments Collected: ${formatInr(summary.totalCollectedPaymentsInr)}`,
    slabs ? `\nTAX SLAB BREAKUP:\n${slabs}` : '',
    ``,
    `Note: Detailed invoice-wise CSV / HTML / JSON register exported from restaurant software.`,
  ]
    .filter((line) => line !== undefined && line !== '')
    .join('\n');
}

export function downloadGstCaCsv(report: GstCaReportPayload, rangeLabel: string): void {
  const { business, summary, taxSlabBreakdown, dailySummary, invoiceRegister, cancelledRegister } = report;
  const lines: string[] = [];

  lines.push(
    buildSafeCsv(
      ['Section', 'Field', 'Value'],
      [
        ['Business', 'Name', business.name],
        ['Business', 'Branch', business.branchName],
        ['Business', 'GSTIN', business.gstin || 'NOT PROVIDED'],
        ['Business', 'Address', business.address || ''],
        ['Business', 'Phone', business.phone || ''],
        ['Business', 'SAC Code', business.sacCode],
        ['Business', 'Report Period', `${report.period.startDate || rangeLabel} to ${report.period.endDate || rangeLabel}`],
        ['Business', 'Tax Mode', business.taxInclusive ? 'Inclusive of GST' : 'Exclusive of GST'],
        ['Summary', 'Total Valid Invoices', summary.totalInvoices],
        ['Summary', 'Completed Invoices', summary.completedInvoices],
        ['Summary', 'Cancelled Invoices', summary.cancelledInvoices],
        ['Summary', 'Cancelled Value (INR)', summary.cancelledValueInr],
        ['Summary', 'Gross Sales Subtotal (INR)', summary.grossSalesInr],
        ['Summary', 'Total Discounts (INR)', summary.totalDiscountInr],
        ['Summary', 'Taxable Value (INR)', summary.taxableValueInr],
        ['Summary', 'CGST (INR)', summary.cgstInr],
        ['Summary', 'SGST (INR)', summary.sgstInr],
        ['Summary', 'Total GST Collected (INR)', summary.totalTaxInr],
        ['Summary', 'Other Charges (INR)', summary.otherChargesInr],
        ['Summary', 'Net Invoice Total (INR)', summary.netInvoiceTotalInr],
        ['Summary', 'Total Payments Collected (INR)', summary.totalCollectedPaymentsInr],
      ]
    ).replace(/^\uFEFF/, '')
  );

  lines.push('');
  lines.push('--- TAX SLAB BREAKUP (GSTR-1 SUMMARY) ---');
  lines.push(
    rowsToCsv(
      ['GST Rate (%)', 'Invoices', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'Total Tax (INR)', 'Invoice Total (INR)'],
      taxSlabBreakdown.map((s) => [
        s.ratePercent,
        s.invoiceCount,
        s.taxableValueInr,
        s.cgstInr,
        s.sgstInr,
        s.totalTaxInr,
        s.invoiceTotalInr,
      ])
    )
  );

  lines.push('');
  lines.push('--- DAILY TAX SUMMARY ---');
  lines.push(
    rowsToCsv(
      ['Date', 'Invoices', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'Total Tax (INR)', 'Invoice Total (INR)'],
      dailySummary.map((d) => [
        d.date,
        d.invoiceCount,
        d.taxableValueInr,
        d.cgstInr,
        d.sgstInr,
        d.totalTaxInr,
        d.invoiceTotalInr,
      ])
    )
  );

  lines.push('');
  lines.push('--- INVOICE REGISTER (B2C SALES) ---');
  lines.push(
    rowsToCsv(
      [
        'Invoice No',
        'Date',
        'Order Type',
        'Customer Name',
        'Customer Phone',
        'Payment Status',
        'Payment Method',
        'Subtotal (INR)',
        'Discount (INR)',
        'Coupon',
        'Taxable Value (INR)',
        'GST Rate (%)',
        'CGST (INR)',
        'SGST (INR)',
        'Total GST (INR)',
        'Other Charges (INR)',
        'Invoice Total (INR)',
      ],
      invoiceRegister.map((r) => [
        sanitizeCsvCell(r.invoiceNumber),
        r.date,
        sanitizeCsvCell(r.orderType),
        sanitizeCsvCell(r.customerName),
        sanitizeCsvCell(r.customerPhone),
        sanitizeCsvCell(r.paymentStatus),
        sanitizeCsvCell(r.paymentMethod),
        r.subtotalInr,
        r.discountInr,
        sanitizeCsvCell(r.couponCode),
        r.taxableValueInr,
        r.effectiveTaxRatePercent,
        r.cgstInr,
        r.sgstInr,
        r.totalTaxInr,
        r.otherChargesInr,
        r.totalInr,
      ])
    )
  );

  if (cancelledRegister.length > 0) {
    lines.push('');
    lines.push('--- CANCELLED INVOICES (DOCUMENT SUMMARY) ---');
    lines.push(
      rowsToCsv(
        ['Invoice No', 'Date', 'Order Type', 'Customer Name', 'Cancelled Value (INR)'],
        cancelledRegister.map((c) => [
          sanitizeCsvCell(c.invoiceNumber),
          c.date,
          sanitizeCsvCell(c.orderType),
          sanitizeCsvCell(c.customerName),
          c.totalInr,
        ])
      )
    );
  }

  const token = slugFileToken(`${business.name}-gst-${report.period.startDate || rangeLabel}`);
  triggerDownload(`\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8;', `${token}.csv`);
}

export function downloadGstCaJson(report: GstCaReportPayload, rangeLabel: string): void {
  const token = slugFileToken(`${report.business.name}-gst-${report.period.startDate || rangeLabel}`);
  triggerDownload(
    JSON.stringify(report, null, 2),
    'application/json;charset=utf-8;',
    `${token}.json`
  );
}

export function downloadGstCaHtml(report: GstCaReportPayload, rangeLabel: string): void {
  const { business, period, summary, paymentSummary, taxSlabBreakdown, dailySummary, invoiceRegister, cancelledRegister } = report;
  const periodLabel =
    period.startDate && period.endDate
      ? `${formatDateShort(period.startDate)} – ${formatDateShort(period.endDate)}`
      : rangeLabel;

  const slabRows = taxSlabBreakdown
    .map(
      (s) => `<tr>
        <td class="strong">${s.ratePercent}% GST</td>
        <td class="num">${s.invoiceCount}</td>
        <td class="num">${escapeHtml(formatInr(s.taxableValueInr))}</td>
        <td class="num">${escapeHtml(formatInr(s.cgstInr))}</td>
        <td class="num">${escapeHtml(formatInr(s.sgstInr))}</td>
        <td class="num strong">${escapeHtml(formatInr(s.totalTaxInr))}</td>
        <td class="num">${escapeHtml(formatInr(s.invoiceTotalInr))}</td>
      </tr>`
    )
    .join('');

  const payRows = paymentSummary
    .map(
      (p) => `<tr>
        <td class="strong">${escapeHtml(p.method)}</td>
        <td class="num">${p.count}</td>
        <td class="num strong">${escapeHtml(formatInr(p.amountInr))}</td>
      </tr>`
    )
    .join('');

  const dailyRows = dailySummary
    .map(
      (d) => `<tr>
        <td>${escapeHtml(formatDateShort(d.date))}</td>
        <td class="num">${d.invoiceCount}</td>
        <td class="num">${escapeHtml(formatInr(d.taxableValueInr))}</td>
        <td class="num">${escapeHtml(formatInr(d.cgstInr))}</td>
        <td class="num">${escapeHtml(formatInr(d.sgstInr))}</td>
        <td class="num strong">${escapeHtml(formatInr(d.totalTaxInr))}</td>
        <td class="num strong">${escapeHtml(formatInr(d.invoiceTotalInr))}</td>
      </tr>`
    )
    .join('');

  const invRows = invoiceRegister
    .map(
      (r) => `<tr>
        <td class="mono">${escapeHtml(r.invoiceNumber)}</td>
        <td>${escapeHtml(formatDateShort(r.date))}</td>
        <td>${escapeHtml(r.customerName)}</td>
        <td class="num">${escapeHtml(formatInr(r.taxableValueInr))}</td>
        <td class="num">${r.effectiveTaxRatePercent}%</td>
        <td class="num">${escapeHtml(formatInr(r.cgstInr))}</td>
        <td class="num">${escapeHtml(formatInr(r.sgstInr))}</td>
        <td class="num strong">${escapeHtml(formatInr(r.totalInr))}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CA / GST Filing Report — ${escapeHtml(business.name)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 20px; line-height: 1.4; }
    .sheet { max-width: 1020px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 20px; }
    .tag { display: inline-block; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; padding: 3px 9px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
    .meta { font-size: 12px; color: #475569; margin-top: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px; margin-bottom: 20px; }
    .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .box-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .box-val { font-size: 17px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: #334155; margin: 22px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 10.5px; text-transform: uppercase; color: #475569; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .strong { font-weight: 700; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; }
    .note { margin-top: 16px; padding: 10px 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; font-size: 11.5px; color: #92400e; }
    .foot { margin-top: 22px; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #64748b; flex-wrap: wrap; gap: 8px; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <span class="tag">CA / GST Filing Statement (GSTR-1 &amp; 3B)</span>
        <h1 style="margin-top:6px;">${escapeHtml(business.name)}</h1>
        <div class="meta">Branch: ${escapeHtml(business.branchName)} &middot; SAC Code: ${escapeHtml(business.sacCode)} (Restaurant Services)</div>
        ${business.address ? `<div class="meta">${escapeHtml(business.address)}</div>` : ''}
        <div class="meta">GSTIN: <strong>${escapeHtml(business.gstin || 'Not Configured')}</strong>${business.phone ? ` &middot; Phone: ${escapeHtml(business.phone)}` : ''}</div>
      </div>
      <div style="text-align:right;">
        <div class="meta"><strong>Period:</strong> ${escapeHtml(periodLabel)}</div>
        <div class="meta"><strong>Tax Mode:</strong> ${business.taxInclusive ? 'GST Inclusive' : 'GST Exclusive'}</div>
        <div class="meta"><strong>Generated:</strong> ${escapeHtml(new Date(period.generatedAt).toLocaleString('en-IN'))}</div>
        <button class="no-print" onclick="window.print()" style="margin-top:8px;cursor:pointer;padding:6px 12px;border-radius:6px;border:1px solid #0f172a;background:#0f172a;color:#fff;font-size:11.5px;font-weight:600;">Print / Save as PDF</button>
      </div>
    </div>

    <div class="kpis">
      <div class="box"><div class="box-lbl">Taxable Value</div><div class="box-val">${escapeHtml(formatInr(summary.taxableValueInr))}</div></div>
      <div class="box"><div class="box-lbl">CGST (50%)</div><div class="box-val">${escapeHtml(formatInr(summary.cgstInr))}</div></div>
      <div class="box"><div class="box-lbl">SGST (50%)</div><div class="box-val">${escapeHtml(formatInr(summary.sgstInr))}</div></div>
      <div class="box"><div class="box-lbl">Total GST</div><div class="box-val" style="color:#047857;">${escapeHtml(formatInr(summary.totalTaxInr))}</div></div>
      <div class="box"><div class="box-lbl">Net Invoice Total</div><div class="box-val">${escapeHtml(formatInr(summary.netInvoiceTotalInr))}</div></div>
      <div class="box"><div class="box-lbl">Invoices</div><div class="box-val">${summary.totalInvoices}</div><div class="meta">${summary.cancelledInvoices} cancelled</div></div>
    </div>

    <h2>1. Tax Slab Breakup (GSTR-1 Summary)</h2>
    <table>
      <thead><tr><th>GST Slab</th><th class="num">Invoices</th><th class="num">Taxable Value</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Total GST</th><th class="num">Total Value</th></tr></thead>
      <tbody>${slabRows || '<tr><td colspan="7">No taxable invoices</td></tr>'}</tbody>
    </table>

    <h2>2. Payment Mode Reconciliation</h2>
    <table>
      <thead><tr><th>Payment Mode</th><th class="num">Transactions</th><th class="num">Amount Collected</th></tr></thead>
      <tbody>${payRows || '<tr><td colspan="3">No completed payments</td></tr>'}</tbody>
    </table>
    <div class="meta" style="margin-top:6px;">Gross Subtotal: <strong>${escapeHtml(formatInr(summary.grossSalesInr))}</strong> &middot; Discounts: <strong>-${escapeHtml(formatInr(summary.totalDiscountInr))}</strong>${summary.otherChargesInr > 0 ? ` &middot; Service/Other Charges: <strong>${escapeHtml(formatInr(summary.otherChargesInr))}</strong>` : ''} &middot; Total Payments Collected: <strong>${escapeHtml(formatInr(summary.totalCollectedPaymentsInr))}</strong></div>

    <h2>3. Daily Sales &amp; Tax Summary</h2>
    <table>
      <thead><tr><th>Date</th><th class="num">Invoices</th><th class="num">Taxable Value</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Total GST</th><th class="num">Total Value</th></tr></thead>
      <tbody>${dailyRows || '<tr><td colspan="7">No daily summary</td></tr>'}</tbody>
    </table>

    <h2>4. Invoice Register (${invoiceRegister.length} Bills)</h2>
    <table>
      <thead><tr><th>Invoice No</th><th>Date</th><th>Customer</th><th class="num">Taxable</th><th class="num">Rate</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Total</th></tr></thead>
      <tbody>${invRows || '<tr><td colspan="8">No invoices in selected period</td></tr>'}</tbody>
    </table>

    ${
      cancelledRegister.length > 0
        ? `<div class="note"><strong>Cancelled Invoices (Document Summary):</strong> ${cancelledRegister.length} cancelled bills totaling ${escapeHtml(formatInr(summary.cancelledValueInr))} — excluded from taxable turnover.</div>`
        : ''
    }

    <div class="foot">
      <span>CGST/SGST split assumes intra-state supply. Please verify IGST applicability (if any) with your Chartered Accountant before filing.</span>
      <span>For CA / GST Filing Use</span>
    </div>
  </div>
</body>
</html>`;

  const token = slugFileToken(`${business.name}-gst-ca-${period.startDate || rangeLabel}`);
  triggerDownload(html, 'text/html;charset=utf-8;', `${token}.html`);
}
