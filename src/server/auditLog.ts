import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';
import { and, inArray, lt } from 'drizzle-orm';
import {
  classifyAuditAction,
  parseCompactDeviceLabel,
  type AuditCategory,
  type AuditSeverity,
  type ClientDeviceInfo,
} from '../lib/audit-meta.ts';

const auditRequestStorage = new AsyncLocalStorage<Request>();

export function bindAuditRequestContext(req: Request, _res: Response, next: NextFunction) {
  auditRequestStorage.run(req, () => next());
}

const SENSITIVE_META_KEY_RE = /(password|passwd|secret|token|otp|cookie|authorization|api[_-]?key|hash|credential|cvv|pin)/i;

const FLUSH_INTERVAL_MS = 2_000;
const MAX_BATCH_SIZE = 20;
const MAX_QUEUE_LENGTH = 500;
const DEDUP_WINDOW_MS = 2_000;
const MAX_DETAILS_LENGTH = 420;
const MAX_META_BYTES = 2_400;

function stripHeaderQuotes(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .replace(/^"|"$/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanStrField(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned || undefined;
}

function parseClientDeviceHeader(req: Request): ClientDeviceInfo {
  const result: ClientDeviceInfo = {};

  // 1) Parse strictly validated compact x-client-device header from client wrapper
  const rawHeader = req.headers['x-client-device'];
  const headerStr = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  if (headerStr && headerStr.length <= 1200 && /^[A-Za-z0-9\-_]+$/.test(headerStr)) {
    try {
      const normalized = headerStr.replace(/-/g, '+').replace(/_/g, '/');
      const jsonStr = Buffer.from(normalized, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rec = parsed as Record<string, unknown>;
        const model = cleanStrField(rec.model, 48);
        if (model && model.toUpperCase() !== 'K') result.model = model;
        const os = cleanStrField(rec.os, 32);
        if (os) result.os = os;
        const browser = cleanStrField(rec.browser, 32);
        if (browser) result.browser = browser;
        const type = cleanStrField(rec.type, 16);
        if (type === 'Mobile' || type === 'Tablet' || type === 'Desktop') result.type = type;
        const screen = cleanStrField(rec.screen, 32);
        if (screen) result.screen = screen;
        const viewport = cleanStrField(rec.viewport, 24);
        if (viewport) result.viewport = viewport;
        const arch = cleanStrField(rec.arch, 20);
        if (arch) result.arch = arch;
        if (typeof rec.cores === 'number' && Number.isFinite(rec.cores) && rec.cores >= 1 && rec.cores <= 256) {
          result.cores = Math.round(rec.cores);
        }
        if (
          typeof rec.memoryGb === 'number' &&
          Number.isFinite(rec.memoryGb) &&
          rec.memoryGb >= 0.25 &&
          rec.memoryGb <= 1024
        ) {
          result.memoryGb = Math.round(rec.memoryGb * 10) / 10;
        }
        const network = cleanStrField(rec.network, 40);
        if (network) result.network = network;
        const lang = cleanStrField(rec.lang, 20);
        if (lang) result.lang = lang;
        const tz = cleanStrField(rec.tz, 48);
        if (tz) result.tz = tz;
        const mode = cleanStrField(rec.mode, 20);
        if (mode === 'Installed App' || mode === 'Browser Tab') result.mode = mode;
        if (typeof rec.touch === 'boolean') result.touch = rec.touch;
      }
    } catch {
      // Ignore malformed untrusted header silently
    }
  }

  // 2) Fill any missing model/OS/browser fields from native Chromium Sec-CH-UA-* headers
  if (!result.model) {
    const chModel = stripHeaderQuotes(req.headers['sec-ch-ua-model'], 48);
    if (chModel && chModel.toUpperCase() !== 'K') result.model = chModel;
  }
  if (!result.os) {
    const chPlatform = stripHeaderQuotes(req.headers['sec-ch-ua-platform'], 24);
    const chPlatformVer = stripHeaderQuotes(req.headers['sec-ch-ua-platform-version'], 20);
    if (chPlatform) {
      if (chPlatform.toLowerCase() === 'windows' && chPlatformVer) {
        const maj = Number.parseInt(chPlatformVer.split('.')[0] || '0', 10);
        result.os = maj >= 13 ? 'Windows 11' : maj >= 1 ? 'Windows 10' : 'Windows';
      } else if (chPlatformVer) {
        const parts = chPlatformVer.split('.').filter(Boolean);
        const shortVer = parts.length >= 2 && parts[1] !== '0' ? `${parts[0]}.${parts[1]}` : parts[0];
        result.os = shortVer ? `${chPlatform} ${shortVer}` : chPlatform;
      } else {
        result.os = chPlatform;
      }
    }
  }
  if (!result.type) {
    const chMobile = stripHeaderQuotes(req.headers['sec-ch-ua-mobile'], 4);
    if (chMobile === '?1') result.type = 'Mobile';
    else if (chMobile === '?0') result.type = 'Desktop';
  }
  if (!result.arch) {
    const chArch = stripHeaderQuotes(req.headers['sec-ch-ua-arch'], 16);
    if (chArch) result.arch = chArch;
  }
  if (!result.browser) {
    const chFullList = typeof req.headers['sec-ch-ua-full-version-list'] === 'string'
      ? req.headers['sec-ch-ua-full-version-list']
      : '';
    if (chFullList) {
      const m = chFullList.match(/"(Microsoft Edge|Brave|Opera|Samsung Internet|Google Chrome|Chromium)";v="([\d.]+)"/i);
      if (m) {
        const bName =
          m[1] === 'Microsoft Edge' ? 'Edge' : m[1] === 'Google Chrome' ? 'Chrome' : m[1];
        const ver = m[2].split('.').slice(0, 2).join('.');
        result.browser = ver ? `${bName} ${ver}` : bName;
      }
    }
  }

  return result;
}

interface QueuedAuditEntry {
  tenantId: number | null;
  actorUserId: number | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  category: AuditCategory;
  severity: AuditSeverity;
  action: string;
  entityType: string;
  entityId: string;
  amountInr: number | null;
  ipAddress: string;
  deviceLabel: string;
  metaJson: Record<string, unknown>;
  details: string;
  createdAt: Date;
}

const auditQueue: QueuedAuditEntry[] = [];
const recentDedupMap = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

function sanitizeDeviceMeta(raw: unknown): ClientDeviceInfo | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: ClientDeviceInfo = {};
  const strKeys: Array<[keyof ClientDeviceInfo, number]> = [
    ['model', 48],
    ['os', 32],
    ['browser', 32],
    ['type', 16],
    ['screen', 32],
    ['viewport', 24],
    ['arch', 20],
    ['network', 40],
    ['lang', 20],
    ['tz', 48],
    ['mode', 20],
  ];
  for (const [k, maxLen] of strKeys) {
    const val = cleanStrField(src[k], maxLen);
    if (val) (out as Record<string, unknown>)[k] = val;
  }
  if (typeof src.cores === 'number' && Number.isFinite(src.cores)) out.cores = Math.round(src.cores);
  if (typeof src.memoryGb === 'number' && Number.isFinite(src.memoryGb)) out.memoryGb = Math.round(src.memoryGb * 10) / 10;
  if (typeof src.touch === 'boolean') out.touch = src.touch;
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeMeta(raw?: Record<string, unknown>): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_META_KEY_RE.test(key)) continue;
    if (value === undefined) continue;
    if (key === 'device') {
      const cleanDev = sanitizeDeviceMeta(value);
      if (cleanDev) out.device = cleanDev;
      continue;
    }
    if (value === null || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else if (typeof value === 'string') {
      out[key] = value.slice(0, 180);
    } else if (Array.isArray(value)) {
      out[key] = value.slice(0, 12).map((item) =>
        typeof item === 'string' ? item.slice(0, 60) : typeof item === 'number' || typeof item === 'boolean' ? item : String(item).slice(0, 60)
      );
    }
  }
  try {
    if (JSON.stringify(out).length > MAX_META_BYTES) {
      const fallback: Record<string, unknown> = {
        truncated: true,
        summary: String(out.reason || out.orderNumber || '').slice(0, 120),
      };
      if (out.device) fallback.device = out.device;
      if (out.location) fallback.location = out.location;
      return fallback;
    }
  } catch {
    return {};
  }
  return out;
}

export function extractRequestAuditMeta(req?: Request): {
  ipAddress: string;
  deviceLabel: string;
  deviceInfo?: ClientDeviceInfo;
  locationHint: string;
  userAgentShort: string;
} {
  if (!req) return { ipAddress: '', deviceLabel: '', locationHint: '', userAgentShort: '' };
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : Array.isArray(forwarded)
      ? forwarded[0]?.trim()
      : req.ip || req.socket?.remoteAddress || '';
  const ipAddress = String(rawIp || '').replace(/^::ffff:/, '').slice(0, 64);
  const rawUa = String(req.headers['user-agent'] || '').trim();
  const deviceInfo = parseClientDeviceHeader(req);
  const deviceLabel = parseCompactDeviceLabel(rawUa, deviceInfo).slice(0, 96);

  const city = String(
    req.headers['cf-ipcity'] || req.headers['x-appengine-city'] || req.headers['x-geo-city'] || ''
  ).trim();
  const region = String(
    req.headers['cf-region'] || req.headers['x-appengine-region'] || req.headers['x-geo-region'] || ''
  ).trim();
  const country = String(
    req.headers['cf-ipcountry'] || req.headers['x-appengine-country'] || req.headers['x-geo-country'] || ''
  ).trim();
  const locParts = [city, region, country].filter((p) => p && p !== 'XX' && p !== 'ZZ');
  const locationHint = locParts.join(', ').slice(0, 96);
  const userAgentShort = rawUa.slice(0, 200);
  const hasDeviceInfo = Object.keys(deviceInfo).length > 0;
  return {
    ipAddress,
    deviceLabel,
    deviceInfo: hasDeviceInfo ? deviceInfo : undefined,
    locationHint,
    userAgentShort,
  };
}

function scheduleFlush(immediate = false) {
  if (immediate) {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    setImmediate(() => {
      void flushAuditLogQueue();
    });
    return;
  }
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushAuditLogQueue();
  }, FLUSH_INTERVAL_MS);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

export async function flushAuditLogQueue(): Promise<void> {
  if (flushing || auditQueue.length === 0) return;
  flushing = true;
  try {
    while (auditQueue.length > 0) {
      const batch = auditQueue.splice(0, MAX_BATCH_SIZE);
      try {
        await db.insert(auditLogs).values(batch);
      } catch (err) {
        console.error('Audit log batch insert failed:', err);
      }
    }
  } finally {
    flushing = false;
  }
}

export interface RecordAuditLogParams {
  tenantId: number | null;
  actorUserId?: number | null;
  actorName?: string;
  actorEmail: string;
  actorRole: string;
  category?: AuditCategory;
  severity?: AuditSeverity;
  action: string;
  entityType: string;
  entityId?: string | number;
  amountInr?: number | null;
  ipAddress?: string;
  deviceLabel?: string;
  meta?: Record<string, unknown>;
  details?: string;
  req?: Request;
}

/**
 * Low-load, append-only audit logger.
 * - Normal events are buffered and batch-inserted every 2s to eliminate per-request DB pressure.
 * - Critical anti-theft events flush asynchronously right away without blocking API responses.
 * - Sensitive keys are stripped automatically before storage.
 */
export function recordAuditLog(params: RecordAuditLogParams): Promise<void> {
  const auto = classifyAuditAction(params.action, params.entityType);
  const category = params.category || auto.category;
  const severity = params.severity || auto.severity;
  const entityId = params.entityId !== undefined ? String(params.entityId).slice(0, 80) : '';
  const details = String(params.details || '').replace(/\s+/g, ' ').trim().slice(0, MAX_DETAILS_LENGTH);
  const actorEmail = String(params.actorEmail || 'system').trim().toLowerCase().slice(0, 120);
  const actorRole = String(params.actorRole || 'system').trim().toLowerCase().slice(0, 40);
  const actorName = String(params.actorName || '').trim().slice(0, 80);

  // Deduplicate rapid accidental repeat triggers for non-critical events
  if (severity !== 'critical') {
    const now = Date.now();
    const dedupKey = `${params.tenantId ?? 'p'}|${actorEmail}|${params.action}|${entityId}|${details.slice(0, 80)}`;
    const prevTs = recentDedupMap.get(dedupKey);
    if (prevTs && now - prevTs < DEDUP_WINDOW_MS) {
      return Promise.resolve();
    }
    recentDedupMap.set(dedupKey, now);
    if (recentDedupMap.size > 400) {
      const cutoff = now - DEDUP_WINDOW_MS * 3;
      for (const [k, ts] of recentDedupMap) {
        if (ts < cutoff) recentDedupMap.delete(k);
      }
    }
  }

  const activeReq = params.req || auditRequestStorage.getStore();
  const reqMeta = extractRequestAuditMeta(activeReq);
  const amountVal =
    typeof params.amountInr === 'number' && Number.isFinite(params.amountInr)
      ? Math.round(params.amountInr * 100) / 100
      : null;

  const entry: QueuedAuditEntry = {
    tenantId: params.tenantId,
    actorUserId: typeof params.actorUserId === 'number' ? params.actorUserId : null,
    actorName,
    actorEmail,
    actorRole,
    category,
    severity,
    action: String(params.action || 'EVENT').trim().slice(0, 80),
    entityType: String(params.entityType || 'system').trim().slice(0, 60),
    entityId,
    amountInr: amountVal,
    ipAddress: (params.ipAddress || reqMeta.ipAddress || '').slice(0, 64),
    deviceLabel: (params.deviceLabel || reqMeta.deviceLabel || '').slice(0, 96),
    metaJson: sanitizeMeta({
      ...(params.meta || {}),
      ...(reqMeta.deviceInfo && !params.meta?.device ? { device: reqMeta.deviceInfo } : {}),
      ...(reqMeta.locationHint && !params.meta?.location ? { location: reqMeta.locationHint } : {}),
      ...(reqMeta.userAgentShort && !params.meta?.userAgent ? { userAgent: reqMeta.userAgentShort } : {}),
    }),
    details,
    createdAt: new Date(),
  };

  if (auditQueue.length >= MAX_QUEUE_LENGTH) {
    // Protect memory by dropping the oldest low-priority info log first
    const dropIdx = auditQueue.findIndex((item) => item.severity === 'info');
    if (dropIdx >= 0) auditQueue.splice(dropIdx, 1);
    else auditQueue.shift();
  }

  auditQueue.push(entry);

  if (severity === 'critical' || auditQueue.length >= MAX_BATCH_SIZE) {
    scheduleFlush(true);
  } else {
    scheduleFlush(false);
  }

  return Promise.resolve();
}

/**
 * Compact retention job: deletes low-risk info/medium events older than 90 days
 * while preserving high/critical anti-theft records for 365 days.
 */
export async function pruneExpiredAuditLogs(): Promise<void> {
  try {
    const infoCutoff = new Date(Date.now() - 90 * 86_400_000);
    const criticalCutoff = new Date(Date.now() - 365 * 86_400_000);
    await db
      .delete(auditLogs)
      .where(and(inArray(auditLogs.severity, ['info', 'medium']), lt(auditLogs.createdAt, infoCutoff)));
    await db
      .delete(auditLogs)
      .where(and(inArray(auditLogs.severity, ['high', 'critical']), lt(auditLogs.createdAt, criticalCutoff)));
  } catch (err) {
    console.error('Audit log retention cleanup failed:', err);
  }
}

let retentionTimer: ReturnType<typeof setInterval> | null = null;
export function startAuditLogMaintenance() {
  if (retentionTimer) return;
  retentionTimer = setInterval(() => {
    void pruneExpiredAuditLogs();
  }, 12 * 60 * 60 * 1000);
  if (typeof retentionTimer.unref === 'function') {
    retentionTimer.unref();
  }

  const gracefulFlush = () => {
    void flushAuditLogQueue();
  };
  process.once('SIGTERM', gracefulFlush);
  process.once('SIGINT', gracefulFlush);
}
