import type { GeneratedReportPayload, ReportColumn, ReportRow } from './report-types';

function neutralizeFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'number' ? String(value) : neutralizeFormula(String(value));
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeFileName(title: string, ext: string): string {
  const slug = String(title || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'report';
  const stamp = new Date().toISOString().slice(0, 10);
  return `${slug}-${stamp}.${ext}`;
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

export function formatReportValue(
  value: string | number | boolean | null | undefined,
  format: ReportColumn['format'] = 'text'
): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (format === 'currency') {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    const abs = Math.abs(n).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return n < 0 ? `-₹${abs}` : `₹${abs}`;
  }
  if (format === 'percent') {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return `${n.toFixed(2)}%`;
  }
  if (format === 'qty') {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
  }
  if (format === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    return n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  return String(value);
}

export function exportReportCsv(report: GeneratedReportPayload): void {
  if (report.tAccount) {
    const headers = [report.tAccount.leftTitle, 'Amount (INR)', report.tAccount.rightTitle, 'Amount (INR)'];
    const maxLen = Math.max(report.tAccount.leftRows.length, report.tAccount.rightRows.length);
    const lines: string[] = [headers.map(escapeCsvCell).join(',')];
    for (let i = 0; i < maxLen; i++) {
      const l = report.tAccount.leftRows[i];
      const r = report.tAccount.rightRows[i];
      lines.push(
        [l?.label ?? '', l?.amount ?? '', r?.label ?? '', r?.amount ?? ''].map(escapeCsvCell).join(',')
      );
    }
    lines.push(
      ['TOTAL', report.tAccount.leftTotal, 'TOTAL', report.tAccount.rightTotal]
        .map(escapeCsvCell)
        .join(',')
    );
    triggerDownload(`\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8;', safeFileName(report.title, 'csv'));
    return;
  }

  const headers = ['#', ...report.columns.map((c) => c.label)];
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  report.rows.forEach((row: ReportRow, idx: number) => {
    const values = [idx + 1, ...report.columns.map((c) => row[c.key] ?? '')];
    lines.push(values.map(escapeCsvCell).join(','));
  });

  if (report.totalsRow) {
    const totalLine = [
      '',
      ...report.columns.map((c, idx) =>
        idx === 0 ? 'TOTAL' : report.totalsRow?.[c.key] ?? ''
      ),
    ];
    lines.push(totalLine.map(escapeCsvCell).join(','));
  }

  triggerDownload(
    `\uFEFF${lines.join('\r\n')}`,
    'text/csv;charset=utf-8;',
    safeFileName(report.title, 'csv')
  );
}

/**
 * Exports a genuine Excel-compatible SpreadsheetML (.xls) workbook with bold header row,
 * styled title banner, proper numeric cell types, and totals row.
 */
export function exportReportExcel(report: GeneratedReportPayload): void {
  const xmlRows: string[] = [];

  const titleSpan = report.tAccount ? 4 : Math.max(2, report.columns.length + 1);
  xmlRows.push(
    `<Row ss:Height="24"><Cell ss:MergeAcross="${titleSpan - 1}" ss:StyleID="Title"><Data ss:Type="String">${escapeXml(report.title)}</Data></Cell></Row>`
  );
  xmlRows.push(
    `<Row ss:Height="18"><Cell ss:MergeAcross="${titleSpan - 1}" ss:StyleID="SubTitle"><Data ss:Type="String">${escapeXml(
      `${report.period.restaurantName} · ${report.period.label} · ${report.period.branchLabel} · ${report.period.currency}`
    )}</Data></Cell></Row>`
  );
  xmlRows.push(`<Row ss:Height="8"/>`);

  if (report.tAccount) {
    xmlRows.push(
      `<Row ss:Height="20">
        <Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(report.tAccount.leftTitle)}</Data></Cell>
        <Cell ss:StyleID="HeaderNum"><Data ss:Type="String">Amount (${escapeXml(report.period.currency)})</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(report.tAccount.rightTitle)}</Data></Cell>
        <Cell ss:StyleID="HeaderNum"><Data ss:Type="String">Amount (${escapeXml(report.period.currency)})</Data></Cell>
      </Row>`
    );
    const maxLen = Math.max(report.tAccount.leftRows.length, report.tAccount.rightRows.length);
    for (let i = 0; i < maxLen; i++) {
      const l = report.tAccount.leftRows[i];
      const r = report.tAccount.rightRows[i];
      xmlRows.push(
        `<Row>
          <Cell ss:StyleID="${l?.isGroup || l?.isHighlight ? 'Bold' : 'Cell'}"><Data ss:Type="String">${escapeXml(l ? neutralizeFormula(l.label) : '')}</Data></Cell>
          <Cell ss:StyleID="${l?.isHighlight ? 'TotalNum' : 'Num'}">${l ? `<Data ss:Type="Number">${Number(l.amount) || 0}</Data>` : ''}</Cell>
          <Cell ss:StyleID="${r?.isGroup || r?.isHighlight ? 'Bold' : 'Cell'}"><Data ss:Type="String">${escapeXml(r ? neutralizeFormula(r.label) : '')}</Data></Cell>
          <Cell ss:StyleID="${r?.isHighlight ? 'TotalNum' : 'Num'}">${r ? `<Data ss:Type="Number">${Number(r.amount) || 0}</Data>` : ''}</Cell>
        </Row>`
      );
    }
    xmlRows.push(
      `<Row>
        <Cell ss:StyleID="Total"><Data ss:Type="String">TOTAL</Data></Cell>
        <Cell ss:StyleID="TotalNum"><Data ss:Type="Number">${Number(report.tAccount.leftTotal) || 0}</Data></Cell>
        <Cell ss:StyleID="Total"><Data ss:Type="String">TOTAL</Data></Cell>
        <Cell ss:StyleID="TotalNum"><Data ss:Type="Number">${Number(report.tAccount.rightTotal) || 0}</Data></Cell>
      </Row>`
    );
  } else {
    xmlRows.push(
      `<Row ss:Height="20">
        <Cell ss:StyleID="Header"><Data ss:Type="String">#</Data></Cell>
        ${report.columns
          .map(
            (c) =>
              `<Cell ss:StyleID="${c.align === 'right' ? 'HeaderNum' : 'Header'}"><Data ss:Type="String">${escapeXml(c.label)}</Data></Cell>`
          )
          .join('')}
      </Row>`
    );

    report.rows.forEach((row, idx) => {
      const cells = report.columns.map((c) => {
        const val = row[c.key];
        const isNum =
          typeof val === 'number' &&
          Number.isFinite(val) &&
          (c.format === 'currency' || c.format === 'number' || c.format === 'qty' || c.format === 'percent');
        if (isNum) {
          return `<Cell ss:StyleID="Num"><Data ss:Type="Number">${val}</Data></Cell>`;
        }
        return `<Cell ss:StyleID="Cell"><Data ss:Type="String">${escapeXml(
          val === null || val === undefined ? '' : neutralizeFormula(String(val))
        )}</Data></Cell>`;
      });
      xmlRows.push(
        `<Row><Cell ss:StyleID="Cell"><Data ss:Type="Number">${idx + 1}</Data></Cell>${cells.join('')}</Row>`
      );
    });

    if (report.totalsRow) {
      const totalCells = report.columns.map((c, idx) => {
        if (idx === 0) {
          return `<Cell ss:StyleID="Total"><Data ss:Type="String">TOTAL</Data></Cell>`;
        }
        const t = report.totalsRow?.[c.key];
        if (typeof t === 'number' && Number.isFinite(t)) {
          return `<Cell ss:StyleID="TotalNum"><Data ss:Type="Number">${t}</Data></Cell>`;
        }
        return `<Cell ss:StyleID="Total"><Data ss:Type="String"></Data></Cell>`;
      });
      xmlRows.push(`<Row><Cell ss:StyleID="Total"><Data ss:Type="String"></Data></Cell>${totalCells.join('')}</Row>`);
    }
  }

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="10"/></Style>
    <Style ss:ID="Title"><Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#1C1917"/></Style>
    <Style ss:ID="SubTitle"><Font ss:FontName="Calibri" ss:Size="9" ss:Color="#57534E"/></Style>
    <Style ss:ID="Header"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/></Style>
    <Style ss:ID="HeaderNum"><Alignment ss:Horizontal="Right"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Cell"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E7E5E4"/></Borders></Style>
    <Style ss:ID="Bold"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E7E5E4"/></Borders></Style>
    <Style ss:ID="Num"><Alignment ss:Horizontal="Right"/><NumberFormat ss:Format="#,##0.00"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E7E5E4"/></Borders></Style>
    <Style ss:ID="Total"><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/><Interior ss:Color="#F5F5F4" ss:Pattern="Solid"/></Style>
    <Style ss:ID="TotalNum"><Alignment ss:Horizontal="Right"/><Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1"/><NumberFormat ss:Format="#,##0.00"/><Interior ss:Color="#F5F5F4" ss:Pattern="Solid"/></Style>
  </Styles>
  <Worksheet ss:Name="Report">
    <Table>${xmlRows.join('')}</Table>
  </Worksheet>
</Workbook>`;

  triggerDownload(
    workbook,
    'application/vnd.ms-excel;charset=utf-8;',
    safeFileName(report.title, 'xls')
  );
}

export function exportReportJson(report: GeneratedReportPayload): void {
  triggerDownload(
    JSON.stringify(report, null, 2),
    'application/json;charset=utf-8;',
    safeFileName(report.title, 'json')
  );
}

export function exportGstr1Json(report: GeneratedReportPayload): void {
  if (!report.gstr1Json) {
    exportReportJson(report);
    return;
  }
  const fp = report.gstr1Json.fp || new Date().toISOString().slice(0, 7).replace('-', '');
  triggerDownload(
    JSON.stringify(report.gstr1Json, null, 2),
    'application/json;charset=utf-8;',
    `GSTR1_${fp}.json`
  );
}

/**
 * Generates a print-ready PDF report using a sandboxed hidden iframe (no window.open popups).
 */
export function exportReportPdfPrint(report: GeneratedReportPayload): void {
  const buildTableHtml = (rows: ReportRow[], heading?: string, totals?: Record<string, number>) => {
    const thead = `<tr><th>#</th>${report.columns
      .map((c) => `<th style="text-align:${c.align || 'left'}">${escapeHtml(c.label)}</th>`)
      .join('')}</tr>`;
    const tbody = rows
      .map(
        (r, i) =>
          `<tr><td>${i + 1}</td>${report.columns
            .map(
              (c) =>
                `<td style="text-align:${c.align || 'left'};font-variant-numeric:tabular-nums">${escapeHtml(
                  formatReportValue(r[c.key], c.format)
                )}</td>`
            )
            .join('')}</tr>`
      )
      .join('');
    const tfoot = totals
      ? `<tr class="total"><td></td>${report.columns
          .map((c, idx) =>
            idx === 0
              ? `<td><strong>TOTAL</strong></td>`
              : `<td style="text-align:${c.align || 'left'};font-variant-numeric:tabular-nums"><strong>${escapeHtml(
                  totals[c.key] !== undefined ? formatReportValue(totals[c.key], c.format) : ''
                )}</strong></td>`
          )
          .join('')}</tr>`
      : '';
    return `${heading ? `<h3 class="sec">${escapeHtml(heading)}</h3>` : ''}<table><thead>${thead}</thead><tbody>${tbody}${tfoot}</tbody></table>`;
  };

  let bodyHtml = '';
  if (report.tAccount) {
    const renderSide = (title: string, list: typeof report.tAccount.leftRows, total: number) => `
      <table style="width:49%;display:inline-table;vertical-align:top">
        <thead><tr><th style="text-align:left">${escapeHtml(title)}</th><th style="text-align:right">Amount</th></tr></thead>
        <tbody>
          ${list
            .map(
              (item) => `<tr class="${item.isHighlight ? 'highlight' : ''}">
                <td style="padding-left:${item.isSubItem ? '20px' : '8px'};font-weight:${item.isGroup || item.isHighlight ? '700' : '400'}">${escapeHtml(item.label)}</td>
                <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:${item.isGroup || item.isHighlight ? '700' : '400'}">${escapeHtml(formatReportValue(item.amount, 'currency'))}</td>
              </tr>`
            )
            .join('')}
          <tr class="total"><td>TOTAL</td><td style="text-align:right;font-variant-numeric:tabular-nums">${escapeHtml(formatReportValue(total, 'currency'))}</td></tr>
        </tbody>
      </table>`;
    bodyHtml = `<div style="display:flex;justify-content:space-between;gap:12px">
      ${renderSide(report.tAccount.leftTitle, report.tAccount.leftRows, report.tAccount.leftTotal)}
      ${renderSide(report.tAccount.rightTitle, report.tAccount.rightRows, report.tAccount.rightTotal)}
    </div>`;
  } else if (report.comparison) {
    bodyHtml =
      buildTableHtml(report.rows, `Current Period: ${report.comparison.currentLabel}`, report.totalsRow) +
      buildTableHtml(report.comparison.previousRows, `Compared Period: ${report.comparison.previousLabel}`);
  } else {
    bodyHtml = buildTableHtml(report.rows, undefined, report.totalsRow);
  }

  const summaryHtml = report.summaryStats
    .map(
      (s) => `<div class="kpi"><div class="kpi-l">${escapeHtml(s.label)}</div><div class="kpi-v">${escapeHtml(
        typeof s.value === 'number' ? formatReportValue(s.value, s.format) : s.value
      )}</div></div>`
    )
    .join('');

  const notesHtml =
    report.notes && report.notes.length > 0
      ? `<div class="notes">${report.notes.map((n) => `<p>${escapeHtml(n)}</p>`).join('')}</div>`
      : '';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1c1917; margin: 20px; font-size: 11px; }
    .hdr { border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { color: #57534e; font-size: 10px; }
    .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0; }
    .kpi { border: 1px solid #d6d3d1; border-radius: 6px; padding: 8px 12px; min-width: 110px; }
    .kpi-l { font-size: 9px; text-transform: uppercase; color: #78716c; }
    .kpi-v { font-size: 13px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .sec { font-size: 12px; margin: 16px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1e293b; color: #fff; padding: 6px 8px; font-size: 10px; }
    td { border-bottom: 1px solid #e7e5e4; padding: 5px 8px; font-size: 10px; }
    tr.total td { background: #f5f5f4; border-top: 2px solid #a8a29e; font-weight: 700; }
    tr.highlight td { background: #ecfdf5; }
    .notes { margin-top: 14px; font-size: 9.5px; color: #57534e; border-top: 1px dashed #d6d3d1; padding-top: 8px; }
    .notes p { margin: 2px 0; }
    @media print { body { margin: 8mm; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>${escapeHtml(report.title)}</h1>
      <div class="meta">${escapeHtml(report.period.restaurantName)} · ${escapeHtml(report.period.branchLabel)} · Period: ${escapeHtml(report.period.label)}</div>
      ${report.period.gstin ? `<div class="meta">GSTIN: ${escapeHtml(report.period.gstin)}</div>` : ''}
    </div>
    <div class="meta">Currency: ${escapeHtml(report.period.currency)} · Generated ${escapeHtml(new Date(report.generatedAt).toLocaleString('en-IN'))}</div>
  </div>
  <div class="kpis">${summaryHtml}</div>
  ${bodyHtml}
  ${notesHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    iframe.contentWindow?.focus();
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 1200);
      }
    }, 250);
  } else {
    iframe.remove();
  }
}
