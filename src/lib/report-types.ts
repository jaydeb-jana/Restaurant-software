export type ReportCategoryId =
  | 'main_financial'
  | 'account_books'
  | 'statements_of_accounts'
  | 'inventory_books'
  | 'statements_of_inventory'
  | 'exceptions'
  | 'gst'
  | 'sales'
  | 'purchase'
  | 'payment'
  | 'branches_ops'
  | 'management_crm';

export type ReportDisplayType = 'table' | 't_account' | 'comparison';

export type ReportChartType = 'bar' | 'area' | 'line' | 'pie';

export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'financial_year'
  | 'all_time'
  | 'custom';

export interface ReportCategoryMeta {
  id: ReportCategoryId;
  label: string;
  description: string;
}

export interface ReportDefinition {
  id: string;
  category: ReportCategoryId;
  subGroup?: string;
  title: string;
  shortTitle?: string;
  description: string;
  displayType: ReportDisplayType;
  defaultChartType?: ReportChartType;
  supportsGstr1Json?: boolean;
  supportsComparison?: boolean;
  keywords: string[];
}

export type ReportColumnFormat =
  | 'text'
  | 'currency'
  | 'number'
  | 'qty'
  | 'percent'
  | 'date'
  | 'status';

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  format?: ReportColumnFormat;
  summable?: boolean;
}

export type ReportRow = Record<string, string | number | boolean | null | undefined>;

export interface ReportSummaryStat {
  label: string;
  value: string | number;
  format?: ReportColumnFormat;
  tone?: 'neutral' | 'positive' | 'negative' | 'accent';
}

export interface ReportChartConfig {
  type: ReportChartType;
  labelKey: string;
  series: Array<{
    key: string;
    label: string;
    color?: string;
  }>;
}

export interface TAccountLine {
  label: string;
  amount: number;
  isGroup?: boolean;
  isSubItem?: boolean;
  isTotal?: boolean;
  isHighlight?: boolean;
  children?: TAccountLine[];
}

export interface TAccountPayload {
  leftTitle: string;
  rightTitle: string;
  leftRows: TAccountLine[];
  rightRows: TAccountLine[];
  tradingLeftTotal?: number;
  tradingRightTotal?: number;
  leftTotal: number;
  rightTotal: number;
  bottomLineLabel: string;
  bottomLineValue: number;
}

export interface Gstr1JsonPayload {
  gstin: string;
  fp: string;
  version: string;
  gt: number;
  cur_gt: number;
  b2cs: Array<{
    sply_ty: string;
    rt: number;
    typ: string;
    pos: string;
    txval: number;
    camt: number;
    samt: number;
    iamt: number;
    csamt: number;
  }>;
  hsn: {
    data: Array<{
      num: number;
      hsn_sc: string;
      desc: string;
      uqc: string;
      qty: number;
      rt: number;
      txval: number;
      iamt: number;
      camt: number;
      samt: number;
      csamt: number;
    }>;
  };
  doc_issue: {
    doc_det: Array<{
      doc_num: number;
      docs: Array<{
        num: number;
        from: string;
        to: string;
        totnum: number;
        cancel: number;
        net_issue: number;
      }>;
    }>;
  };
  generatedNote: string;
}

export interface ReportPeriodMeta {
  preset: ReportDatePreset;
  startDate: string | null;
  endDate: string | null;
  label: string;
  branchId: number | null;
  branchLabel: string;
  currency: string;
  restaurantName: string;
  gstin?: string;
}

export interface GeneratedReportPayload {
  id: string;
  customReportId?: number;
  title: string;
  subtitle?: string;
  category: ReportCategoryId | 'custom';
  displayType: ReportDisplayType;
  period: ReportPeriodMeta;
  columns: ReportColumn[];
  rows: ReportRow[];
  totalRowsBeforeLimit: number;
  totalsRow?: Record<string, number>;
  summaryStats: ReportSummaryStat[];
  chart?: ReportChartConfig;
  tAccount?: TAccountPayload;
  comparison?: {
    currentLabel: string;
    previousLabel: string;
    currentTotals: ReportSummaryStat[];
    previousTotals: ReportSummaryStat[];
    previousPeriod: { startDate: string | null; endDate: string | null };
    previousRows: ReportRow[];
    deltaStats: Array<{
      label: string;
      current: number;
      previous: number;
      delta: number;
      deltaPercent: number | null;
      format?: ReportColumnFormat;
    }>;
  };
  gstr1Json?: Gstr1JsonPayload;
  notes?: string[];
  generatedAt: string;
}

export interface CustomReportConfig {
  baseReportId: string;
  combineMode?:
    | 'none'
    | 'product_sales_purchase'
    | 'sales_vs_purchase_profit';
  selectedColumns?: string[];
  datePreset?: ReportDatePreset;
  branchId?: number | null;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  limit?: number | null;
  search?: string;
  compareWithPrevious?: boolean;
  defaultView?: 'table' | 'chart';
  chartType?: ReportChartType;
  filterOrderType?: string;
  filterPaymentMethod?: string;
}

export interface CustomReportRecord {
  id: number;
  tenantId: number;
  title: string;
  description: string;
  category: string;
  configJson: CustomReportConfig;
  createdByAi: boolean;
  createdByName: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiChatMessageReportCard {
  reportId: string;
  customReportId?: number;
  title: string;
  periodLabel: string;
  branchLabel: string;
  rowCount: number;
  highlights: Array<{ label: string; value: string }>;
  payload: GeneratedReportPayload;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  steps?: string[];
  reports?: AiChatMessageReportCard[];
  followUpSuggestions?: string[];
  savedCustomReport?: { id: number; title: string } | null;
  at: string;
}

export interface AiReportSessionSummary {
  id: number;
  title: string;
  lastMessageAt: string;
  createdAt: string;
  messageCount: number;
}

export interface AiReportSessionDetail extends AiReportSessionSummary {
  messages: AiChatMessage[];
  lastReportContext?: {
    reportId: string;
    customReportId?: number;
    combineMode?: CustomReportConfig['combineMode'];
    datePreset?: ReportDatePreset;
    startDate?: string | null;
    endDate?: string | null;
    branchId?: number | null;
  } | null;
}

export interface RunReportParams {
  reportId: string;
  customReportId?: number;
  preset?: ReportDatePreset;
  startDate?: string | null;
  endDate?: string | null;
  branchId?: number | null;
  search?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  limit?: number | null;
  compareWithPrevious?: boolean;
  compareStartDate?: string | null;
  compareEndDate?: string | null;
  orderType?: string;
  paymentMethod?: string;
  combineMode?: CustomReportConfig['combineMode'];
  selectedColumns?: string[];
  overrideTitle?: string;
}
