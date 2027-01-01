import crypto from 'crypto';
import { Router, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { aiReportSessions, branches, customReports, tenants } from '../../db/schema.ts';
import { AuthedRequest, requirePermission } from '../../middleware/auth.ts';
import { REPORT_CATALOGUE, REPORT_CATEGORIES, REPORT_MAP } from '../../lib/report-catalogue.ts';
import { formatReportValue } from '../../lib/report-export.ts';
import type {
  AiChatMessage,
  AiChatMessageReportCard,
  AiReportSessionDetail,
  CustomReportConfig,
  CustomReportRecord,
  GeneratedReportPayload,
  ReportDatePreset,
  RunReportParams,
} from '../../lib/report-types.ts';
import { ensureReportTables, generateReport } from '../reportEngine.ts';

export const reportsRouter = Router();

const DATE_PRESETS = [
  'today',
  'yesterday',
  'this_week',
  'last_7_days',
  'last_30_days',
  'this_month',
  'last_month',
  'this_quarter',
  'this_year',
  'financial_year',
  'all_time',
  'custom',
] as const;

const COMBINE_MODES = [
  'none',
  'product_sales_purchase',
  'sales_vs_purchase_profit',
] as const;

const CHART_TYPES = ['bar', 'area', 'line', 'pie'] as const;

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .nullable()
  .optional();

const runReportSchema = z.object({
  reportId: z.string().min(1).max(80),
  customReportId: z.number().int().positive().optional(),
  preset: z.enum(DATE_PRESETS).optional(),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  branchId: z.number().int().positive().nullable().optional(),
  search: z.string().max(120).optional(),
  sortBy: z.string().max(80).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().positive().max(2000).nullable().optional(),
  compareWithPrevious: z.boolean().optional(),
  compareStartDate: isoDateSchema,
  compareEndDate: isoDateSchema,
  orderType: z.string().max(40).optional(),
  paymentMethod: z.string().max(40).optional(),
  combineMode: z.enum(COMBINE_MODES).optional(),
  selectedColumns: z.array(z.string().max(60)).max(30).optional(),
  overrideTitle: z.string().max(120).optional(),
});

const customReportConfigSchema = z.object({
  baseReportId: z.string().min(1).max(80),
  combineMode: z.enum(COMBINE_MODES).optional(),
  selectedColumns: z.array(z.string().max(60)).max(30).optional(),
  datePreset: z.enum(DATE_PRESETS).optional(),
  branchId: z.number().int().positive().nullable().optional(),
  sortBy: z.string().max(80).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().positive().max(2000).nullable().optional(),
  search: z.string().max(120).optional(),
  compareWithPrevious: z.boolean().optional(),
  defaultView: z.enum(['table', 'chart']).optional(),
  chartType: z.enum(CHART_TYPES).optional(),
  filterOrderType: z.string().max(40).optional(),
  filterPaymentMethod: z.string().max(40).optional(),
});

const createCustomReportSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().default(''),
  category: z.string().trim().max(60).optional().default('custom'),
  config: customReportConfigSchema,
  isFavorite: z.boolean().optional().default(false),
});

const updateCustomReportSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(300).optional(),
  category: z.string().trim().max(60).optional(),
  config: customReportConfigSchema.optional(),
  isFavorite: z.boolean().optional(),
});

const aiAskSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  sessionId: z.number().int().positive().nullable().optional(),
  activeReportContext: z
    .object({
      reportId: z.string().max(80).optional(),
      customReportId: z.number().int().positive().optional(),
      combineMode: z.enum(COMBINE_MODES).optional(),
      datePreset: z.enum(DATE_PRESETS).optional(),
      startDate: isoDateSchema,
      endDate: isoDateSchema,
      branchId: z.number().int().positive().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const aiPlanSchema = z.object({
  intent: z.enum(['chat', 'report']).default('report'),
  reportIds: z.array(z.string()).max(3).default([]),
  combineMode: z.enum(COMBINE_MODES).default('none'),
  datePreset: z.enum(DATE_PRESETS).default('this_month'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  branchName: z.string().nullable().optional(),
  compareWithPrevious: z.boolean().default(false),
  limit: z.number().int().positive().max(500).nullable().optional(),
  sortBy: z.string().max(60).nullable().optional(),
  sortDir: z.enum(['asc', 'desc']).nullable().optional(),
  search: z.string().max(100).nullable().optional(),
  saveAsCustomTitle: z.string().max(120).nullable().optional(),
  userLanguage: z.string().max(40).default('English'),
  offerCombine: z.boolean().default(false),
  followUpSuggestions: z.array(z.string().max(120)).max(4).default([]),
  directNote: z.string().max(400).nullable().optional(),
});

const validReportIdSet = new Set(REPORT_CATALOGUE.map((r) => r.id));

function parsePositiveId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 2_147_483_647) return null;
  return n;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractInteractionText(interaction: unknown): string {
  const obj = interaction as {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{
      content?: Array<{ type?: string; text?: string }>;
      outputs?: Array<{ type?: string; text?: string }>;
    }>;
  } | null;
  if (!obj) return '';

  let raw = '';
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    raw = obj.output_text.trim();
  } else if (Array.isArray(obj.outputs)) {
    raw = obj.outputs
      .filter((o) => o && (o.type === 'text' || typeof o.text === 'string') && o.text)
      .map((o) => String(o.text))
      .join('\n')
      .trim();
  } else if (Array.isArray(obj.steps)) {
    const chunks: string[] = [];
    for (const step of obj.steps) {
      const items = Array.isArray(step?.content)
        ? step.content
        : Array.isArray(step?.outputs)
        ? step.outputs
        : [];
      for (const item of items) {
        if (item && (item.type === 'text' || typeof item.text === 'string') && item.text) {
          chunks.push(String(item.text));
        }
      }
    }
    raw = chunks.join('\n').trim();
  }

  // Strip optional markdown code fences if emitted around JSON
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : raw;
}

function mapCustomReportRow(row: typeof customReports.$inferSelect): CustomReportRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    description: row.description,
    category: row.category,
    configJson: (row.configJson || {}) as unknown as CustomReportConfig,
    createdByAi: row.createdByAi,
    createdByName: row.createdByName,
    isFavorite: row.isFavorite,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildReportHighlights(payload: GeneratedReportPayload): Array<{ label: string; value: string }> {
  return payload.summaryStats.slice(0, 4).map((stat) => ({
    label: stat.label,
    value: formatReportValue(stat.value, stat.format || 'text'),
  }));
}

function sanitizeJsonForStorage(payload: GeneratedReportPayload): Record<string, unknown> {
  // Keep session history bounded while preserving full interactive table/chart/T-account views
  const maxStoredRows = 250;
  const boundedPayload: GeneratedReportPayload =
    payload.rows.length > maxStoredRows
      ? {
          ...payload,
          rows: payload.rows.slice(0, maxStoredRows),
          notes: [
            ...(payload.notes || []),
            `Showing first ${maxStoredRows} of ${payload.totalRowsBeforeLimit} rows in chat history; open the full report to view all rows.`,
          ],
        }
      : payload;
  return boundedPayload as unknown as Record<string, unknown>;
}

function compactReportContextForAi(payload: GeneratedReportPayload) {
  const sampleRows = payload.rows.slice(0, 12).map((row) => {
    const picked: Record<string, string | number | boolean | null | undefined> = {};
    for (const col of payload.columns.slice(0, 8)) {
      picked[col.label] = row[col.key];
    }
    return picked;
  });

  return {
    reportId: payload.id,
    title: payload.title,
    displayType: payload.displayType,
    periodLabel: payload.period.label,
    branchLabel: payload.period.branchLabel,
    gstinConfigured: Boolean(payload.period.gstin),
    rowCount: payload.totalRowsBeforeLimit,
    summaryStats: payload.summaryStats.map((s) => ({
      label: s.label,
      value: formatReportValue(s.value, s.format || 'text'),
    })),
    tAccountBottomLine: payload.tAccount
      ? {
          label: payload.tAccount.bottomLineLabel,
          value: formatReportValue(payload.tAccount.bottomLineValue, 'currency'),
        }
      : null,
    comparisonDeltas: payload.comparison?.deltaStats?.map((d) => ({
      label: d.label,
      current: formatReportValue(d.current, d.format || 'currency'),
      previous: formatReportValue(d.previous, d.format || 'currency'),
      deltaPercent: d.deltaPercent !== null ? `${d.deltaPercent}%` : 'N/A',
    })),
    sampleRows,
    notes: payload.notes || [],
    supportsGstr1Json: Boolean(payload.gstr1Json),
  };
}

function handleError(res: Response, err: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, err);
  const msg = err instanceof Error ? err.message : fallbackMessage;
  if (msg.toLowerCase().includes('api key') || msg.toLowerCase().includes('quota')) {
    return res.status(502).json({ error: msg });
  }
  return res.status(500).json({ error: fallbackMessage });
}

// 1. Catalogue & tenant report metadata
reportsRouter.get(
  '/reports/catalogue',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const tenantId = req.auth!.tenantId;

      const [[tenantRow], tenantBranches, savedCustom] = await Promise.all([
        db
          .select({
            id: tenants.id,
            name: tenants.name,
            currency: tenants.currency,
            gstin: tenants.gstin,
            taxRatePercent: tenants.taxRatePercent,
          })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1),
        db
          .select({
            id: branches.id,
            name: branches.name,
            city: branches.city,
          })
          .from(branches)
          .where(eq(branches.tenantId, tenantId)),
        db
          .select({ id: customReports.id })
          .from(customReports)
          .where(eq(customReports.tenantId, tenantId)),
      ]);

      return res.json({
        categories: REPORT_CATEGORIES,
        reports: REPORT_CATALOGUE,
        branches: tenantBranches,
        restaurantName: tenantRow?.name || 'RestoCraft Workspace',
        currency: tenantRow?.currency || 'INR',
        gstin: tenantRow?.gstin || '',
        taxRatePercent: tenantRow?.taxRatePercent ?? 5,
        customReportCount: savedCustom.length,
        todayIso: new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load report catalogue.');
    }
  }
);

// 2. Execute any catalogue or custom report deterministically
reportsRouter.post(
  '/reports/run',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const parsed = runReportSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid report parameters.',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const tenantId = req.auth!.tenantId;
      const body = parsed.data;
      let runParams: RunReportParams = {
        reportId: body.reportId,
        customReportId: body.customReportId,
        preset: body.preset,
        startDate: body.startDate ?? null,
        endDate: body.endDate ?? null,
        branchId: body.branchId ?? null,
        search: body.search,
        sortBy: body.sortBy,
        sortDir: body.sortDir,
        limit: body.limit ?? null,
        compareWithPrevious: body.compareWithPrevious,
        compareStartDate: body.compareStartDate ?? null,
        compareEndDate: body.compareEndDate ?? null,
        orderType: body.orderType,
        paymentMethod: body.paymentMethod,
        combineMode: body.combineMode,
        selectedColumns: body.selectedColumns,
        overrideTitle: body.overrideTitle,
      };

      // Resolve saved custom report configuration if provided
      if (body.customReportId) {
        const [saved] = await db
          .select()
          .from(customReports)
          .where(and(eq(customReports.id, body.customReportId), eq(customReports.tenantId, tenantId)))
          .limit(1);
        if (!saved) {
          return res.status(404).json({ error: 'Custom report not found.' });
        }
        const cfg = (saved.configJson || {}) as unknown as CustomReportConfig;
        const baseId = validReportIdSet.has(cfg.baseReportId)
          ? cfg.baseReportId
          : 'executive_summary';
        runParams = {
          ...runParams,
          reportId:
            cfg.combineMode === 'product_sales_purchase'
              ? 'product_sales_purchase_combined'
              : baseId,
          customReportId: saved.id,
          overrideTitle: runParams.overrideTitle || saved.title,
          combineMode: runParams.combineMode || cfg.combineMode,
          preset: runParams.preset || cfg.datePreset || 'this_month',
          branchId: runParams.branchId !== undefined ? runParams.branchId : (cfg.branchId ?? null),
          sortBy: runParams.sortBy || cfg.sortBy,
          sortDir: runParams.sortDir || cfg.sortDir,
          limit: runParams.limit !== undefined ? runParams.limit : (cfg.limit ?? null),
          search: runParams.search !== undefined ? runParams.search : cfg.search,
          compareWithPrevious:
            runParams.compareWithPrevious !== undefined
              ? runParams.compareWithPrevious
              : Boolean(cfg.compareWithPrevious),
          selectedColumns:
            runParams.selectedColumns && runParams.selectedColumns.length > 0
              ? runParams.selectedColumns
              : cfg.selectedColumns,
          orderType: runParams.orderType || cfg.filterOrderType,
          paymentMethod: runParams.paymentMethod || cfg.filterPaymentMethod,
        };
      } else if (!validReportIdSet.has(runParams.reportId)) {
        return res.status(400).json({ error: 'Unknown report ID.' });
      }

      // Enforce branch belongs to tenant
      if (runParams.branchId) {
        const [b] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.id, runParams.branchId), eq(branches.tenantId, tenantId)))
          .limit(1);
        if (!b) {
          return res.status(404).json({ error: 'Selected branch not found.' });
        }
      }

      const payload = await generateReport(tenantId, runParams);
      return res.json({ report: payload });
    } catch (err) {
      return handleError(res, err, 'Failed to generate report.');
    }
  }
);

// 3. Custom Reports CRUD
reportsRouter.get(
  '/reports/custom',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const rows = await db
        .select()
        .from(customReports)
        .where(eq(customReports.tenantId, req.auth!.tenantId))
        .orderBy(desc(customReports.isFavorite), desc(customReports.updatedAt));
      return res.json({ reports: rows.map(mapCustomReportRow) });
    } catch (err) {
      return handleError(res, err, 'Failed to load custom reports.');
    }
  }
);

reportsRouter.post(
  '/reports/custom',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const parsed = createCustomReportSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid custom report definition.',
          details: parsed.error.flatten().fieldErrors,
        });
      }
      const { title, description, category, config, isFavorite } = parsed.data;
      if (!validReportIdSet.has(config.baseReportId)) {
        return res.status(400).json({ error: 'Invalid base report ID.' });
      }
      const tenantId = req.auth!.tenantId;
      if (config.branchId) {
        const [b] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.id, config.branchId), eq(branches.tenantId, tenantId)))
          .limit(1);
        if (!b) return res.status(404).json({ error: 'Selected branch not found.' });
      }

      const [created] = await db
        .insert(customReports)
        .values({
          tenantId,
          title,
          description,
          category,
          configJson: config as unknown as Record<string, unknown>,
          createdByAi: false,
          createdByUserId: req.auth!.userId,
          createdByName: req.auth!.fullName || 'Owner',
          isFavorite,
        })
        .returning();

      return res.status(201).json({ report: mapCustomReportRow(created) });
    } catch (err) {
      return handleError(res, err, 'Failed to save custom report.');
    }
  }
);

reportsRouter.patch(
  '/reports/custom/:id',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid custom report ID.' });

      const parsed = updateCustomReportSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid update payload.' });
      }

      const tenantId = req.auth!.tenantId;
      const [existing] = await db
        .select()
        .from(customReports)
        .where(and(eq(customReports.id, id), eq(customReports.tenantId, tenantId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Custom report not found.' });

      if (parsed.data.config?.baseReportId && !validReportIdSet.has(parsed.data.config.baseReportId)) {
        return res.status(400).json({ error: 'Invalid base report ID.' });
      }
      if (parsed.data.config?.branchId) {
        const [b] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.id, parsed.data.config.branchId), eq(branches.tenantId, tenantId)))
          .limit(1);
        if (!b) return res.status(404).json({ error: 'Selected branch not found.' });
      }

      const [updated] = await db
        .update(customReports)
        .set({
          title: parsed.data.title ?? existing.title,
          description: parsed.data.description ?? existing.description,
          category: parsed.data.category ?? existing.category,
          configJson: parsed.data.config
            ? (parsed.data.config as unknown as Record<string, unknown>)
            : existing.configJson,
          isFavorite:
            parsed.data.isFavorite !== undefined ? parsed.data.isFavorite : existing.isFavorite,
          updatedAt: new Date(),
        })
        .where(and(eq(customReports.id, id), eq(customReports.tenantId, tenantId)))
        .returning();

      return res.json({ report: mapCustomReportRow(updated) });
    } catch (err) {
      return handleError(res, err, 'Failed to update custom report.');
    }
  }
);

reportsRouter.delete(
  '/reports/custom/:id',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid custom report ID.' });

      const [deleted] = await db
        .delete(customReports)
        .where(and(eq(customReports.id, id), eq(customReports.tenantId, req.auth!.tenantId)))
        .returning({ id: customReports.id });

      if (!deleted) return res.status(404).json({ error: 'Custom report not found.' });
      return res.json({ ok: true, id: deleted.id });
    } catch (err) {
      return handleError(res, err, 'Failed to delete custom report.');
    }
  }
);

// 4. AI Report Chat Sessions CRUD
reportsRouter.get(
  '/reports/sessions',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const rows = await db
        .select({
          id: aiReportSessions.id,
          title: aiReportSessions.title,
          messagesJson: aiReportSessions.messagesJson,
          lastMessageAt: aiReportSessions.lastMessageAt,
          createdAt: aiReportSessions.createdAt,
        })
        .from(aiReportSessions)
        .where(eq(aiReportSessions.tenantId, req.auth!.tenantId))
        .orderBy(desc(aiReportSessions.lastMessageAt))
        .limit(50);

      return res.json({
        sessions: rows.map((r) => ({
          id: r.id,
          title: r.title,
          lastMessageAt: r.lastMessageAt.toISOString(),
          createdAt: r.createdAt.toISOString(),
          messageCount: Array.isArray(r.messagesJson) ? r.messagesJson.length : 0,
        })),
      });
    } catch (err) {
      return handleError(res, err, 'Failed to load AI report sessions.');
    }
  }
);

reportsRouter.get(
  '/reports/sessions/:id',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid session ID.' });

      const [row] = await db
        .select()
        .from(aiReportSessions)
        .where(and(eq(aiReportSessions.id, id), eq(aiReportSessions.tenantId, req.auth!.tenantId)))
        .limit(1);
      if (!row) return res.status(404).json({ error: 'Session not found.' });

      const messages = (Array.isArray(row.messagesJson) ? row.messagesJson : []) as unknown as AiChatMessage[];
      const detail: AiReportSessionDetail = {
        id: row.id,
        title: row.title,
        lastMessageAt: row.lastMessageAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        messageCount: messages.length,
        messages,
        lastReportContext: (row.lastReportContextJson || null) as AiReportSessionDetail['lastReportContext'],
      };
      return res.json({ session: detail });
    } catch (err) {
      return handleError(res, err, 'Failed to load AI report session.');
    }
  }
);

reportsRouter.delete(
  '/reports/sessions/:id',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const id = parsePositiveId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid session ID.' });

      const [deleted] = await db
        .delete(aiReportSessions)
        .where(and(eq(aiReportSessions.id, id), eq(aiReportSessions.tenantId, req.auth!.tenantId)))
        .returning({ id: aiReportSessions.id });

      if (!deleted) return res.status(404).json({ error: 'Session not found.' });
      return res.json({ ok: true, id: deleted.id });
    } catch (err) {
      return handleError(res, err, 'Failed to delete session.');
    }
  }
);

// 5. Conversational Multi-Turn AI Reports (Gemini Interactions API + Deterministic Engine)
const AI_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: ['chat', 'report'],
      description:
        'Use "chat" for greetings, general advice, explanations, or conversational questions that do not require running a database report. Use "report" when the user requests live figures, a specific report, comparisons, exports, or combining/refining reports.',
    },
    reportIds: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 exact report IDs from the provided catalogue list. Empty array when intent is "chat".',
    },
    combineMode: {
      type: 'string',
      enum: ['none', 'product_sales_purchase', 'sales_vs_purchase_profit'],
    },
    datePreset: {
      type: 'string',
      enum: [...DATE_PRESETS],
    },
    startDate: { type: 'string', nullable: true },
    endDate: { type: 'string', nullable: true },
    branchName: { type: 'string', nullable: true },
    compareWithPrevious: { type: 'boolean' },
    limit: { type: 'integer', nullable: true },
    sortBy: { type: 'string', nullable: true },
    sortDir: { type: 'string', enum: ['asc', 'desc'], nullable: true },
    search: { type: 'string', nullable: true },
    saveAsCustomTitle: { type: 'string', nullable: true },
    userLanguage: { type: 'string' },
    offerCombine: { type: 'boolean' },
    followUpSuggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    directNote: { type: 'string', nullable: true },
  },
  required: ['intent', 'reportIds', 'combineMode', 'datePreset', 'compareWithPrevious', 'userLanguage', 'offerCombine', 'followUpSuggestions'],
};

const AI_SUMMARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'Concise, grounded executive summary answering the user in their own language.',
    },
    followUpSuggestions: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 short clickable follow-up prompts in the user language.',
    },
  },
  required: ['answer', 'followUpSuggestions'],
};

reportsRouter.post(
  '/reports/ai-ask',
  requirePermission('analytics:view'),
  async (req: AuthedRequest, res: Response) => {
    try {
      await ensureReportTables();
      const parsed = aiAskSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please enter a valid report question.' });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'AI Reports service is not configured yet (missing GEMINI_API_KEY). You can still run any ready-made report from the Catalogue.',
        });
      }

      const tenantId = req.auth!.tenantId;
      const userText = parsed.data.message;

      // Load tenant context & optional existing session
      const [[tenantRow], tenantBranches, existingSessionArr] = await Promise.all([
        db
          .select({ name: tenants.name, gstin: tenants.gstin, currency: tenants.currency })
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1),
        db
          .select({ id: branches.id, name: branches.name, city: branches.city })
          .from(branches)
          .where(eq(branches.tenantId, tenantId)),
        parsed.data.sessionId
          ? db
              .select()
              .from(aiReportSessions)
              .where(
                and(
                  eq(aiReportSessions.id, parsed.data.sessionId),
                  eq(aiReportSessions.tenantId, tenantId)
                )
              )
              .limit(1)
          : Promise.resolve([]),
      ]);

      const existingSession = existingSessionArr[0] || null;
      const priorMessages = (
        existingSession && Array.isArray(existingSession.messagesJson)
          ? existingSession.messagesJson
          : []
      ) as unknown as AiChatMessage[];

      const effectiveLastCtx =
        parsed.data.activeReportContext ||
        (existingSession?.lastReportContextJson as AiReportSessionDetail['lastReportContext']) ||
        null;

      const recentHistory = priorMessages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text.slice(0, 400),
        reportIds: m.reports?.map((r) => r.reportId) || [],
      }));

      const compactCatalogue = REPORT_CATALOGUE.map(
        (r) => `${r.id} | ${r.category} | ${r.title} (${r.displayType})`
      ).join('\n');

      const branchNamesText =
        tenantBranches.length > 0
          ? tenantBranches.map((b) => b.name).join(', ')
          : 'Main Outlet';

      const todayIso = new Date().toISOString().slice(0, 10);

      // Step 1: Planner call (strict JSON schema, stateless, server-side allowlist validation)
      const plannerSystem = `You are the planning engine for RestoCraft's multi-branch restaurant AI assistant and reporting studio.
Your job is to classify whether the user wants normal conversational text chat OR a live database report, and if a report is needed, map it to exact report IDs from the catalogue and structured filter parameters.

Rules:
- INTENT CLASSIFICATION:
  - Set intent: "chat" and reportIds: [] for greetings ("hi", "hello", "hey", "নমস্কার", "হ্যালো", "হাই", "কি খবর", "কেমন আছো"), thanks/small talk, general restaurant management/operations/accounting/GST/menu/food-cost advice, "what reports do you have?", explanations of concepts, or general text questions that do NOT ask to fetch live database numbers or generate a report.
  - Set intent: "report" with exact reportIds whenever the user asks for live data, sales, purchases, profit, GST/GSTR-1, inventory/stock, dues, expenses, bills, summaries, comparisons, combining reports, OR a follow-up refinement on an existing report (e.g. "make this for last month", "top 10", "compare with previous", "for branch X").
- NEVER invent report IDs. Only pick exact IDs from the catalogue list below.
- You may return up to 3 reportIds when the user asks for multiple things (e.g., "sale purchase report for this year also need profit this year" -> ["sales_vs_purchase", "profit_and_loss"]).
- If the user asks to combine product-wise sale and purchase reports ("combine both", "make both report combined", "একসাথে করো"), return intent: "report", reportIds: ["product_sales_purchase_combined"], combineMode: "product_sales_purchase", and set saveAsCustomTitle to "Product-wise Sale & Purchase (Combined)".
- If the user gives a follow-up refinement like "make this report for this full year", "show top 10", "for last month", "compare with last period", set intent: "report", keep the reportId(s) from lastReportContext, and update only the changed parameters!
- For Indian "this year" / "full year" / "financial year" / "FY", use datePreset: "financial_year" (April 1 to today).
- Only use datePreset: "custom" when exact startDate and endDate YYYY-MM-DD dates are provided or unambiguous.
- Set compareWithPrevious: true when user asks for comparison, vs previous period, growth, or change.
- For "GSTR 1" / "GSTR-1" / "GSTR1" return ["gstr_1"].
- For "products i purchased" return ["purchase_product_wise"].
- When returning both sales_product_wise and purchase_product_wise, set offerCombine: true so we can offer to combine them.
- Detect the user's language (e.g., "Bengali", "Hindi", "English") and write followUpSuggestions in that language.
- Today's date: ${todayIso}. Restaurant: "${tenantRow?.name || 'Restaurant'}". Branches: [${branchNamesText}].

Catalogue (id | category | title):
${compactCatalogue}`;

      const plannerInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: plannerSystem,
        input: JSON.stringify({
          userMessage: userText,
          lastReportContext: effectiveLastCtx,
          recentHistory,
        }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AI_PLAN_JSON_SCHEMA,
        },
        generation_config: {
          temperature: 0.1,
        },
      });

      const plannerRaw = extractInteractionText(plannerInteraction);
      let rawPlanJson: unknown = {};
      try {
        rawPlanJson = JSON.parse(plannerRaw);
      } catch {
        return res.status(502).json({
          error: 'AI planner returned an unreadable response. Please rephrase your question.',
        });
      }

      const validatedPlan = aiPlanSchema.safeParse(rawPlanJson);
      if (!validatedPlan.success) {
        return res.status(502).json({
          error: 'AI planner output did not pass safety validation. Please try again.',
        });
      }
      const plan = validatedPlan.data;

      // Enforce allowlist for report IDs
      let reportIds = Array.from(
        new Set(plan.reportIds.filter((id) => validReportIdSet.has(id)))
      ).slice(0, 3);

      let effectiveIntent: 'chat' | 'report' = plan.intent;
      if (plan.combineMode === 'product_sales_purchase') {
        effectiveIntent = 'report';
        reportIds = ['product_sales_purchase_combined'];
      }
      if (reportIds.length > 0) {
        effectiveIntent = 'report';
      } else if (effectiveIntent === 'report') {
        if (effectiveLastCtx?.reportId && validReportIdSet.has(effectiveLastCtx.reportId)) {
          reportIds = [effectiveLastCtx.reportId];
        } else {
          reportIds = ['executive_summary'];
        }
      }

      // Resolve branch name strictly against tenant branches
      let resolvedBranchId: number | null = effectiveLastCtx?.branchId ?? null;
      if (plan.branchName) {
        const lower = plan.branchName.trim().toLowerCase();
        if (lower === 'all' || lower === 'all branches' || lower === 'সব') {
          resolvedBranchId = null;
        } else {
          const match = tenantBranches.find(
            (b) =>
              b.name.toLowerCase().includes(lower) ||
              lower.includes(b.name.toLowerCase()) ||
              (b.city && b.city.toLowerCase().includes(lower))
          );
          if (match) resolvedBranchId = match.id;
        }
      }

      const effectivePreset: ReportDatePreset =
        plan.datePreset === 'custom' && (!plan.startDate || !plan.endDate)
          ? 'this_month'
          : plan.datePreset;

      // Step 2: Run deterministic PostgreSQL reports (only when intent is 'report')
      const isChatOnly = effectiveIntent === 'chat' && reportIds.length === 0;
      const steps: string[] = isChatOnly
        ? [`Answered conversationally (${plan.userLanguage})`]
        : [
            `Understood request (${plan.userLanguage})`,
            `Running ${reportIds.map((id) => REPORT_MAP.get(id)?.title || id).join(', ')} for ${effectivePreset.replace(/_/g, ' ')}`,
          ];

      const generatedReports: GeneratedReportPayload[] = [];
      let savedCustomReport: { id: number; title: string } | null = null;

      if (!isChatOnly) {
        for (const rId of reportIds) {
          const reportPayload = await generateReport(tenantId, {
            reportId: rId,
            preset: effectivePreset,
            startDate: effectivePreset === 'custom' ? (plan.startDate ?? null) : null,
            endDate: effectivePreset === 'custom' ? (plan.endDate ?? null) : null,
            branchId: resolvedBranchId,
            compareWithPrevious: plan.compareWithPrevious,
            limit: plan.limit ?? null,
            sortBy: plan.sortBy ?? undefined,
            sortDir: plan.sortDir ?? undefined,
            search: plan.search ?? undefined,
            combineMode: plan.combineMode,
            overrideTitle: plan.saveAsCustomTitle || undefined,
          });
          generatedReports.push(reportPayload);
        }

        // Auto-save custom report when user asked to combine or save
        if (
          plan.saveAsCustomTitle &&
          (plan.combineMode === 'product_sales_purchase' || generatedReports.length === 1)
        ) {
          const primary = generatedReports[0];
          const cfg: CustomReportConfig = {
            baseReportId: primary.id,
            combineMode: plan.combineMode,
            datePreset: effectivePreset,
            branchId: resolvedBranchId,
            sortBy: plan.sortBy ?? undefined,
            sortDir: plan.sortDir ?? undefined,
            limit: plan.limit ?? null,
            search: plan.search ?? undefined,
            compareWithPrevious: plan.compareWithPrevious,
            defaultView: 'table',
          };
          const [savedRow] = await db
            .insert(customReports)
            .values({
              tenantId,
              title: plan.saveAsCustomTitle.slice(0, 120),
              description: `Created by AI Reports from: "${userText.slice(0, 140)}"`,
              category: 'custom',
              configJson: cfg as unknown as Record<string, unknown>,
              createdByAi: true,
              createdByUserId: req.auth!.userId,
              createdByName: req.auth!.fullName || 'AI Reports',
              isFavorite: false,
            })
            .returning({ id: customReports.id, title: customReports.title });
          savedCustomReport = savedRow;
          steps.push(`Saved custom report: "${savedRow.title}"`);
        }
      }

      // Step 3: Conversational reply (chat-only) OR grounded financial narrator (report mode)
      const narratorSystem = isChatOnly
        ? `You are RestoCraft AI Assistant, a friendly, sharp, professional chatbot for restaurant owners and managers.
Reply naturally and concisely in ${plan.userLanguage} (matching the user's message language — Bengali, Hindi, English, Hinglish, etc.).
You can chat normally, greet warmly, answer restaurant operations/profitability/food-cost/staff/menu/GST/accounting questions, and explain what reports exist in the system (68 ready-made reports including Sales, Profit & Loss, Balance Sheet, Purchases, Stock/Inventory, GST/GSTR-1, Expenses, Customer Dues, and Branch comparisons).
CRITICAL: Since no live database report was run on this turn, do NOT invent, guess, or fabricate any sales, profit, order count, stock, or GST numbers. If the user might want their real numbers, let them know they can ask directly (e.g. "Show today's sales & profit" or "GSTR-1 for this month").
Keep the reply clean, warm, and well-structured without markdown asterisks clutter or excessive length.
Provide 2 to 3 short, helpful clickable followUpSuggestions in ${plan.userLanguage} (at least one can request a live report).`
        : `You are RestoCraft AI Reports, an accurate, concise financial analyst for restaurants.
Reply strictly in ${plan.userLanguage} (matching the user's message language naturally).
Use ONLY the exact numbers from the server-computed report summaries provided below. NEVER invent, estimate, or alter any number.
Keep the answer concise (2 to 5 crisp sentences or short bullets). Highlight key totals, period comparisons, or GSTR-1 readiness notes accurately.
If both product-wise sales and product-wise purchases were returned and offerCombine is true, offer to combine both into a single Product-wise Sale & Purchase report.
If a custom report was auto-saved, briefly mention that it has been saved under Custom Reports.
If GSTIN is missing on a GST report, politely note it should be configured in Settings before portal filing.
Provide 2 to 4 short clickable follow-up suggestions in ${plan.userLanguage}.`;

      const narratorInput = isChatOnly
        ? {
            mode: 'chat',
            userMessage: userText,
            restaurant: {
              name: tenantRow?.name || 'Restaurant',
              currency: tenantRow?.currency || 'INR',
              gstinConfigured: Boolean(tenantRow?.gstin),
              branches: tenantBranches.map((b) => b.name),
            },
            availableReportCategories: Array.from(
              new Set(REPORT_CATALOGUE.map((r) => r.category))
            ),
            totalSystemReports: REPORT_CATALOGUE.length,
            recentHistory,
            lastReportContext: effectiveLastCtx,
          }
        : {
            mode: 'report',
            userMessage: userText,
            savedCustomReport,
            offerCombine: plan.offerCombine,
            directNote: plan.directNote,
            reports: generatedReports.map(compactReportContextForAi),
          };

      const narratorInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: narratorSystem,
        input: JSON.stringify(narratorInput),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: AI_SUMMARY_JSON_SCHEMA,
        },
        generation_config: {
          temperature: isChatOnly ? 0.5 : 0.25,
        },
      });

      let answerText = '';
      let followUpSuggestions: string[] = plan.followUpSuggestions;
      try {
        const parsedSummary = JSON.parse(extractInteractionText(narratorInteraction)) as {
          answer?: string;
          followUpSuggestions?: string[];
        };
        if (parsedSummary.answer) answerText = parsedSummary.answer.trim();
        if (Array.isArray(parsedSummary.followUpSuggestions) && parsedSummary.followUpSuggestions.length > 0) {
          followUpSuggestions = parsedSummary.followUpSuggestions.slice(0, 4).map((s) => String(s));
        }
      } catch {
        answerText = isChatOnly
          ? 'Hello! I can help with general restaurant questions or generate any live report like Sales, Profit & Loss, GST, Purchases, or Stock.'
          : generatedReports
              .map(
                (r) =>
                  `${r.title} (${r.period.label}): ${r.summaryStats
                    .map((s) => `${s.label} ${formatReportValue(s.value, s.format || 'text')}`)
                    .join(' · ')}`
              )
              .join('\n');
      }

      if (!answerText) {
        answerText = isChatOnly
          ? 'How can I help you today? You can chat freely or ask directly for any live report.'
          : `Generated ${generatedReports.length} report(s) based on your live database records.`;
      }

      const nowIso = new Date().toISOString();
      const userMessage: AiChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        text: userText,
        at: nowIso,
      };

      const reportCards: AiChatMessageReportCard[] = generatedReports.map((payload) => ({
        reportId: payload.id,
        customReportId: savedCustomReport && generatedReports.length === 1 ? savedCustomReport.id : undefined,
        title: payload.title,
        periodLabel: payload.period.label,
        branchLabel: payload.period.branchLabel,
        rowCount: payload.totalRowsBeforeLimit,
        highlights: buildReportHighlights(payload),
        payload,
      }));

      const assistantMessage: AiChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: answerText,
        steps,
        reports: reportCards,
        followUpSuggestions,
        savedCustomReport,
        at: new Date().toISOString(),
      };

      const primaryReport = generatedReports[0] || null;
      const nextContext = primaryReport
        ? {
            reportId: primaryReport.id,
            customReportId: savedCustomReport ? savedCustomReport.id : undefined,
            combineMode: plan.combineMode,
            datePreset: effectivePreset,
            startDate: primaryReport.period.startDate,
            endDate: primaryReport.period.endDate,
            branchId: resolvedBranchId,
          }
        : effectiveLastCtx;

      const storedAssistantMessage: AiChatMessage = {
        ...assistantMessage,
        reports: assistantMessage.reports?.map((card) => ({
          ...card,
          payload: sanitizeJsonForStorage(card.payload) as unknown as GeneratedReportPayload,
        })),
      };

      const nextMessages = [...priorMessages, userMessage, storedAssistantMessage];

      let sessionId: number;
      let sessionTitle: string;
      if (existingSession) {
        await db
          .update(aiReportSessions)
          .set({
            messagesJson: nextMessages as unknown as Array<Record<string, unknown>>,
            lastReportContextJson: nextContext as unknown as Record<string, unknown>,
            lastMessageAt: new Date(),
          })
          .where(and(eq(aiReportSessions.id, existingSession.id), eq(aiReportSessions.tenantId, tenantId)));
        sessionId = existingSession.id;
        sessionTitle = existingSession.title;
      } else {
        sessionTitle = userText.length > 56 ? `${userText.slice(0, 53)}...` : userText;
        const [createdSession] = await db
          .insert(aiReportSessions)
          .values({
            tenantId,
            userId: req.auth!.userId,
            title: sessionTitle,
            messagesJson: nextMessages as unknown as Array<Record<string, unknown>>,
            lastReportContextJson: nextContext as unknown as Record<string, unknown>,
            lastMessageAt: new Date(),
          })
          .returning({ id: aiReportSessions.id });
        sessionId = createdSession.id;
      }

      return res.json({
        sessionId,
        sessionTitle,
        assistantMessage,
        lastReportContext: nextContext,
        savedCustomReport,
      });
    } catch (err) {
      return handleError(res, err, 'Failed to process AI report request.');
    }
  }
);
