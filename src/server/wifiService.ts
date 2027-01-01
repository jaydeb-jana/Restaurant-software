import crypto from 'crypto';
import net from 'net';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { emitTenantEvent } from './realtime.ts';
import type {
  PublicWifiPortalInfo,
  WifiConfig,
  WifiControllerType,
  WifiDashboardResponse,
  WifiSession,
  WifiSessionStatus,
} from '../types/wifi.ts';

const SWEEP_INTERVAL_MS = 30_000;
const WEBHOOK_TIMEOUT_MS = 5_000;

let wifiTablesEnsured = false;
let sweeperTimer: NodeJS.Timeout | null = null;

function getWifiEncryptionKey(): Buffer {
  const seed =
    process.env.WIFI_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.SQL_PASSWORD ||
    process.env.SQL_INSTANCE ||
    `pid:${process.pid}`;
  return crypto.createHash('sha256').update(`restocraft-wifi-v1:${seed}`).digest();
}

function encryptWifiSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getWifiEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptWifiSecret(ciphertext: string): string {
  if (!ciphertext) return '';
  const parts = ciphertext.split('.');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = getWifiEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

function maskSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.length <= 6) return '••••••';
  return `${plaintext.slice(0, 3)}••••${plaintext.slice(-3)}`;
}

export function validateRouterWebhookUrl(rawUrl: string): { ok: boolean; error?: string; url?: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { ok: true, url: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid http:// or https:// router URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// router webhook URLs are allowed.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return { ok: false, error: 'Router URL hostname is missing.' };
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.localhost')
  ) {
    return { ok: false, error: 'Loopback and cloud metadata URLs are blocked for security.' };
  }
  if (net.isIP(host)) {
    if (
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('169.254.')
    ) {
      return { ok: false, error: 'Loopback and link-local metadata IP addresses are blocked.' };
    }
  }
  return { ok: true, url: parsed.toString() };
}

export function generateWifiToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function parseUserAgentLabel(ua: string): string {
  const clean = (ua || '').trim();
  if (!clean) return '';
  if (/iphone/i.test(clean)) return 'iPhone';
  if (/ipad/i.test(clean)) return 'iPad';
  if (/android/i.test(clean)) return 'Android Device';
  if (/macintosh|mac os x/i.test(clean)) return 'Mac';
  if (/windows/i.test(clean)) return 'Windows PC';
  if (/linux/i.test(clean)) return 'Linux Device';
  return 'Guest Device';
}

export async function ensureWifiTables(): Promise<void> {
  // Tables guest_wifi_configs and guest_wifi_sessions are provisioned via Drizzle schema (src/db/schema.ts).
  wifiTablesEnsured = true;
}

interface RawConfigRow {
  tenant_id: number;
  enabled: boolean;
  auto_grant_on_order: boolean;
  ssid: string;
  default_duration_minutes: number;
  max_devices_per_order: number;
  controller_type: string;
  authorize_url: string;
  disconnect_url: string;
  encrypted_api_secret: string;
  has_api_secret: boolean;
  welcome_message: string;
  updated_at: Date | string | null;
}

interface RawSessionRow {
  id: string;
  tenant_id: number;
  branch_id: number | null;
  order_id: number | null;
  order_number: string | null;
  table_id: number | null;
  table_number: string | null;
  table_zone: string | null;
  customer_name: string;
  customer_phone: string;
  token: string;
  ssid: string;
  duration_minutes: number;
  max_devices: number;
  status: string;
  client_ip: string;
  client_user_agent: string;
  client_device_label: string;
  granted_by: string;
  router_synced: boolean;
  router_sync_note: string;
  connected_at: Date | string | null;
  expires_at: Date | string;
  disconnected_at: Date | string | null;
  created_at: Date | string;
}

function defaultWifiConfig(): WifiConfig {
  return {
    enabled: false,
    autoGrantOnOrder: true,
    ssid: 'Guest-WiFi',
    defaultDurationMinutes: 60,
    maxDevicesPerOrder: 2,
    controllerType: 'webhook',
    authorizeUrl: '',
    disconnectUrl: '',
    hasApiSecret: false,
    apiSecretMasked: '',
    welcomeMessage: 'Enjoy complimentary time-limited Wi-Fi with your order.',
    updatedAt: null,
  };
}

function mapConfigRow(row?: RawConfigRow | null): WifiConfig {
  if (!row) return defaultWifiConfig();
  const decrypted = row.encrypted_api_secret ? decryptWifiSecret(row.encrypted_api_secret) : '';
  const controllerRaw = (row.controller_type || 'webhook').toLowerCase();
  const controllerType: WifiControllerType =
    controllerRaw === 'mikrotik' || controllerRaw === 'unifi' || controllerRaw === 'omada'
      ? controllerRaw
      : 'webhook';
  return {
    enabled: Boolean(row.enabled),
    autoGrantOnOrder: Boolean(row.auto_grant_on_order),
    ssid: (row.ssid || 'Guest-WiFi').trim(),
    defaultDurationMinutes: Math.max(5, Math.min(720, Number(row.default_duration_minutes || 60))),
    maxDevicesPerOrder: Math.max(1, Math.min(10, Number(row.max_devices_per_order || 2))),
    controllerType,
    authorizeUrl: (row.authorize_url || '').trim(),
    disconnectUrl: (row.disconnect_url || '').trim(),
    hasApiSecret: Boolean(row.has_api_secret && decrypted),
    apiSecretMasked: decrypted ? maskSecret(decrypted) : '',
    welcomeMessage: (row.welcome_message || 'Enjoy complimentary time-limited Wi-Fi with your order.').trim(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

function mapSessionRow(row: RawSessionRow, nowMs: number = Date.now()): WifiSession {
  const expiresMs = new Date(row.expires_at).getTime();
  const rawStatus = String(row.status || 'pending').toLowerCase();
  let status: WifiSessionStatus =
    rawStatus === 'active' || rawStatus === 'expired' || rawStatus === 'revoked'
      ? rawStatus
      : 'pending';
  if ((status === 'active' || status === 'pending') && expiresMs <= nowMs) {
    status = 'expired';
  }
  const remainingSeconds =
    status === 'active' || status === 'pending'
      ? Math.max(0, Math.floor((expiresMs - nowMs) / 1000))
      : 0;

  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id ?? null,
    orderId: row.order_id ?? null,
    orderNumber: row.order_number ?? null,
    tableId: row.table_id ?? null,
    tableNumber: row.table_number ?? null,
    tableZone: row.table_zone ?? null,
    customerName: (row.customer_name || 'Guest').trim(),
    customerPhone: (row.customer_phone || '').trim(),
    token: row.token,
    ssid: (row.ssid || 'Guest-WiFi').trim(),
    durationMinutes: Number(row.duration_minutes || 60),
    maxDevices: Number(row.max_devices || 2),
    status,
    clientIp: row.client_ip || '',
    clientUserAgent: row.client_user_agent || '',
    clientDeviceLabel: row.client_device_label || '',
    grantedBy: row.granted_by || 'Auto (Order)',
    routerSynced: Boolean(row.router_synced),
    routerSyncNote: row.router_sync_note || '',
    connectedAt: row.connected_at ? new Date(row.connected_at).toISOString() : null,
    expiresAt: new Date(row.expires_at).toISOString(),
    disconnectedAt: row.disconnected_at ? new Date(row.disconnected_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    remainingSeconds,
  };
}

async function getRawWifiConfig(tenantId: number): Promise<RawConfigRow | null> {
  await ensureWifiTables();
  const result = await db.execute(sql`
    SELECT * FROM guest_wifi_configs WHERE tenant_id = ${tenantId} LIMIT 1
  `);
  const rows = (result.rows || []) as unknown as RawConfigRow[];
  return rows[0] || null;
}

async function fireRouterWebhook(
  url: string,
  secret: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; note: string }> {
  const valid = validateRouterWebhookUrl(url);
  if (!valid.ok || !valid.url) {
    return { ok: false, note: valid.error || 'Router webhook URL is not configured.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (secret) {
      headers['Authorization'] = `Bearer ${secret}`;
    }
    const resp = await fetch(valid.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      return { ok: true, note: `Router acknowledged (${resp.status}).` };
    }
    return { ok: false, note: `Router returned HTTP ${resp.status}.` };
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : 'Connection failed';
    if (msg.includes('abort')) {
      return { ok: false, note: 'Router webhook timed out (5s).' };
    }
    return { ok: false, note: `Router unreachable: ${msg}` };
  }
}

export async function getWifiConfig(tenantId: number): Promise<WifiConfig> {
  const row = await getRawWifiConfig(tenantId);
  return mapConfigRow(row);
}

export async function upsertWifiConfig(
  tenantId: number,
  input: {
    enabled: boolean;
    autoGrantOnOrder: boolean;
    ssid: string;
    defaultDurationMinutes: number;
    maxDevicesPerOrder: number;
    controllerType: WifiControllerType;
    authorizeUrl: string;
    disconnectUrl: string;
    apiSecret?: string;
    clearApiSecret?: boolean;
    welcomeMessage?: string;
  }
): Promise<WifiConfig> {
  await ensureWifiTables();
  const existing = await getRawWifiConfig(tenantId);

  let nextEncrypted = existing?.encrypted_api_secret || '';
  let nextHasSecret = Boolean(existing?.has_api_secret);
  if (input.clearApiSecret) {
    nextEncrypted = '';
    nextHasSecret = false;
  } else if (typeof input.apiSecret === 'string' && input.apiSecret.trim().length > 0) {
    nextEncrypted = encryptWifiSecret(input.apiSecret.trim());
    nextHasSecret = true;
  }

  const cleanSsid = (input.ssid || 'Guest-WiFi').trim().slice(0, 64);
  const cleanDuration = Math.max(5, Math.min(720, Math.round(input.defaultDurationMinutes || 60)));
  const cleanMaxDevices = Math.max(1, Math.min(10, Math.round(input.maxDevicesPerOrder || 2)));
  const cleanWelcome = (
    input.welcomeMessage || 'Enjoy complimentary time-limited Wi-Fi with your order.'
  )
    .trim()
    .slice(0, 220);

  await db.execute(sql`
    INSERT INTO guest_wifi_configs (
      tenant_id, enabled, auto_grant_on_order, ssid,
      default_duration_minutes, max_devices_per_order, controller_type,
      authorize_url, disconnect_url, encrypted_api_secret, has_api_secret,
      welcome_message, updated_at
    ) VALUES (
      ${tenantId}, ${input.enabled}, ${input.autoGrantOnOrder}, ${cleanSsid},
      ${cleanDuration}, ${cleanMaxDevices}, ${input.controllerType},
      ${input.authorizeUrl.trim()}, ${input.disconnectUrl.trim()},
      ${nextEncrypted}, ${nextHasSecret}, ${cleanWelcome}, NOW()
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
      enabled = EXCLUDED.enabled,
      auto_grant_on_order = EXCLUDED.auto_grant_on_order,
      ssid = EXCLUDED.ssid,
      default_duration_minutes = EXCLUDED.default_duration_minutes,
      max_devices_per_order = EXCLUDED.max_devices_per_order,
      controller_type = EXCLUDED.controller_type,
      authorize_url = EXCLUDED.authorize_url,
      disconnect_url = EXCLUDED.disconnect_url,
      encrypted_api_secret = EXCLUDED.encrypted_api_secret,
      has_api_secret = EXCLUDED.has_api_secret,
      welcome_message = EXCLUDED.welcome_message,
      updated_at = NOW()
  `);

  emitTenantEvent(tenantId, 'wifi:updated', { configChanged: true });
  return getWifiConfig(tenantId);
}

export async function createWifiSession(params: {
  tenantId: number;
  branchId?: number | null;
  orderId?: number | null;
  orderNumber?: string | null;
  tableId?: number | null;
  tableNumber?: string | null;
  tableZone?: string | null;
  customerName?: string;
  customerPhone?: string;
  durationMinutes?: number;
  maxDevices?: number;
  grantedBy?: string;
  activateImmediately?: boolean;
}): Promise<WifiSession> {
  await ensureWifiTables();
  const cfg = await getRawWifiConfig(params.tenantId);
  const ssid = (cfg?.ssid || 'Guest-WiFi').trim();
  const durationMinutes = Math.max(
    5,
    Math.min(720, Math.round(params.durationMinutes || cfg?.default_duration_minutes || 60))
  );
  const maxDevices = Math.max(
    1,
    Math.min(10, Math.round(params.maxDevices || cfg?.max_devices_per_order || 2))
  );

  const id = `wifi_${crypto.randomBytes(10).toString('hex')}`;
  const token = generateWifiToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);
  const status: WifiSessionStatus = params.activateImmediately ? 'active' : 'pending';
  const connectedAt = params.activateImmediately ? now : null;

  await db.execute(sql`
    INSERT INTO guest_wifi_sessions (
      id, tenant_id, branch_id, order_id, order_number,
      table_id, table_number, table_zone,
      customer_name, customer_phone, token, ssid,
      duration_minutes, max_devices, status, granted_by,
      connected_at, expires_at, created_at
    ) VALUES (
      ${id}, ${params.tenantId}, ${params.branchId ?? null}, ${params.orderId ?? null}, ${params.orderNumber ?? null},
      ${params.tableId ?? null}, ${params.tableNumber ?? null}, ${params.tableZone ?? null},
      ${(params.customerName || 'Guest').trim().slice(0, 80)},
      ${(params.customerPhone || '').trim().slice(0, 32)},
      ${token}, ${ssid}, ${durationMinutes}, ${maxDevices}, ${status},
      ${(params.grantedBy || 'Auto (Order)').trim().slice(0, 60)},
      ${connectedAt}, ${expiresAt}, NOW()
    )
  `);

  const createdRes = await db.execute(sql`
    SELECT * FROM guest_wifi_sessions WHERE id = ${id} LIMIT 1
  `);
  const row = (createdRes.rows || [])[0] as unknown as RawSessionRow;
  const session = mapSessionRow(row);
  emitTenantEvent(params.tenantId, 'wifi:updated', { sessionCreated: id });
  return session;
}

export async function maybeAutoGrantWifiForOrder(params: {
  tenantId: number;
  branchId: number;
  orderId: number;
  orderNumber: string;
  tableId?: number | null;
  customerName?: string;
  customerPhone?: string;
}): Promise<WifiSession | null> {
  try {
    await ensureWifiTables();
    const cfg = await getRawWifiConfig(params.tenantId);
    if (!cfg || !cfg.enabled || !cfg.auto_grant_on_order) return null;

    // Avoid duplicate auto-grants for the same order
    const existing = await db.execute(sql`
      SELECT id FROM guest_wifi_sessions
      WHERE tenant_id = ${params.tenantId} AND order_id = ${params.orderId}
      LIMIT 1
    `);
    if ((existing.rows || []).length > 0) return null;

    let tableNumber: string | null = null;
    let tableZone: string | null = null;
    if (params.tableId) {
      const tblRes = await db.execute(sql`
        SELECT table_number, zone FROM dining_tables
        WHERE id = ${params.tableId} AND tenant_id = ${params.tenantId}
        LIMIT 1
      `);
      const tbl = (tblRes.rows || [])[0] as { table_number?: string; zone?: string } | undefined;
      if (tbl) {
        tableNumber = tbl.table_number || null;
        tableZone = tbl.zone || null;
      }
    }

    return await createWifiSession({
      tenantId: params.tenantId,
      branchId: params.branchId,
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      tableId: params.tableId ?? null,
      tableNumber,
      tableZone,
      customerName: params.customerName || 'Guest',
      customerPhone: params.customerPhone || '',
      durationMinutes: cfg.default_duration_minutes,
      maxDevices: cfg.max_devices_per_order,
      grantedBy: 'Auto (Order)',
      activateImmediately: false,
    });
  } catch (err) {
    console.error('Auto-grant Guest Wi-Fi failed (non-fatal):', err);
    return null;
  }
}

export async function expireStaleWifiSessions(tenantId?: number): Promise<number> {
  await ensureWifiTables();
  const expiredRes = tenantId
    ? await db.execute(sql`
        UPDATE guest_wifi_sessions
        SET status = 'expired', disconnected_at = NOW()
        WHERE tenant_id = ${tenantId}
          AND status IN ('active', 'pending')
          AND expires_at <= NOW()
        RETURNING *
      `)
    : await db.execute(sql`
        UPDATE guest_wifi_sessions
        SET status = 'expired', disconnected_at = NOW()
        WHERE status IN ('active', 'pending')
          AND expires_at <= NOW()
        RETURNING *
      `);

  const rows = (expiredRes.rows || []) as unknown as RawSessionRow[];
  if (rows.length === 0) return 0;

  const affectedTenants = new Set<number>();
  for (const row of rows) {
    affectedTenants.add(row.tenant_id);
    if (row.router_synced) {
      const cfg = await getRawWifiConfig(row.tenant_id);
      if (cfg?.disconnect_url) {
        const secret = cfg.encrypted_api_secret ? decryptWifiSecret(cfg.encrypted_api_secret) : '';
        void fireRouterWebhook(cfg.disconnect_url, secret, {
          action: 'disconnect',
          reason: 'expired',
          sessionId: row.id,
          token: row.token,
          clientIp: row.client_ip,
          tableNumber: row.table_number,
          orderNumber: row.order_number,
          ssid: row.ssid,
        });
      }
    }
  }
  affectedTenants.forEach((tid) => {
    emitTenantEvent(tid, 'wifi:updated', { expiredCount: rows.length });
  });
  return rows.length;
}

export function startWifiExpirySweeper(): void {
  if (sweeperTimer) return;
  sweeperTimer = setInterval(() => {
    void expireStaleWifiSessions().catch((err) => {
      console.error('Guest Wi-Fi expiry sweep error:', err);
    });
  }, SWEEP_INTERVAL_MS);
  if (typeof sweeperTimer.unref === 'function') {
    sweeperTimer.unref();
  }
}

export function stopWifiExpirySweeper(): void {
  if (sweeperTimer) {
    clearInterval(sweeperTimer);
    sweeperTimer = null;
  }
}

export async function getWifiDashboard(
  tenantId: number,
  branchId?: number | null
): Promise<WifiDashboardResponse> {
  await ensureWifiTables();
  await expireStaleWifiSessions(tenantId);

  const [config, sessionsRes] = await Promise.all([
    getWifiConfig(tenantId),
    branchId && Number.isFinite(branchId) && branchId > 0
      ? db.execute(sql`
          SELECT * FROM guest_wifi_sessions
          WHERE tenant_id = ${tenantId} AND (branch_id = ${branchId} OR branch_id IS NULL)
          ORDER BY
            CASE WHEN status = 'active' THEN 0 WHEN status = 'pending' THEN 1 ELSE 2 END,
            created_at DESC
          LIMIT 150
        `)
      : db.execute(sql`
          SELECT * FROM guest_wifi_sessions
          WHERE tenant_id = ${tenantId}
          ORDER BY
            CASE WHEN status = 'active' THEN 0 WHEN status = 'pending' THEN 1 ELSE 2 END,
            created_at DESC
          LIMIT 150
        `),
  ]);

  const nowMs = Date.now();
  const IST_OFFSET_MS = 330 * 60 * 1000;
  const shifted = new Date(nowMs + IST_OFFSET_MS);
  const todayIst = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
  const istStartMs = new Date(`${todayIst}T00:00:00+05:30`).getTime();

  const rows = (sessionsRes.rows || []) as unknown as RawSessionRow[];
  const sessions = rows.map((r) => mapSessionRow(r, nowMs));

  const activeCount = sessions.filter((s) => s.status === 'active').length;
  const pendingCount = sessions.filter((s) => s.status === 'pending').length;
  const grantedTodayCount = sessions.filter(
    (s) => new Date(s.createdAt).getTime() >= istStartMs
  ).length;
  const autoDisconnectedCount = sessions.filter((s) => s.status === 'expired').length;

  return {
    config,
    stats: {
      activeCount,
      pendingCount,
      grantedTodayCount,
      autoDisconnectedCount,
      routerConfigured: Boolean(config.authorizeUrl),
    },
    sessions,
  };
}

export async function extendWifiSession(
  tenantId: number,
  sessionId: string,
  addMinutes: number
): Promise<WifiSession | null> {
  await ensureWifiTables();
  const clamped = Math.max(5, Math.min(240, Math.round(addMinutes || 15)));
  const existingRes = await db.execute(sql`
    SELECT * FROM guest_wifi_sessions
    WHERE id = ${sessionId} AND tenant_id = ${tenantId}
    LIMIT 1
  `);
  const existing = (existingRes.rows || [])[0] as unknown as RawSessionRow | undefined;
  if (!existing) return null;

  const nowMs = Date.now();
  const baseMs = Math.max(nowMs, new Date(existing.expires_at).getTime());
  const nextExpiresAt = new Date(baseMs + clamped * 60_000);
  const nextStatus: WifiSessionStatus =
    existing.status === 'revoked' || existing.status === 'expired' ? 'active' : (existing.status as WifiSessionStatus);

  const updatedRes = await db.execute(sql`
    UPDATE guest_wifi_sessions
    SET
      expires_at = ${nextExpiresAt},
      duration_minutes = duration_minutes + ${clamped},
      status = ${nextStatus},
      disconnected_at = NULL
    WHERE id = ${sessionId} AND tenant_id = ${tenantId}
    RETURNING *
  `);
  const updated = (updatedRes.rows || [])[0] as unknown as RawSessionRow;

  const cfg = await getRawWifiConfig(tenantId);
  if (cfg?.authorize_url && nextStatus === 'active') {
    const secret = cfg.encrypted_api_secret ? decryptWifiSecret(cfg.encrypted_api_secret) : '';
    const hook = await fireRouterWebhook(cfg.authorize_url, secret, {
      action: 'extend',
      sessionId: updated.id,
      token: updated.token,
      clientIp: updated.client_ip,
      durationMinutes: Math.max(1, Math.round((nextExpiresAt.getTime() - nowMs) / 60_000)),
      expiresAt: nextExpiresAt.toISOString(),
      ssid: updated.ssid,
    });
    await db.execute(sql`
      UPDATE guest_wifi_sessions
      SET router_synced = ${hook.ok}, router_sync_note = ${hook.note}
      WHERE id = ${sessionId} AND tenant_id = ${tenantId}
    `);
    updated.router_synced = hook.ok;
    updated.router_sync_note = hook.note;
  }

  emitTenantEvent(tenantId, 'wifi:updated', { sessionExtended: sessionId });
  return mapSessionRow(updated);
}

export async function revokeWifiSession(
  tenantId: number,
  sessionId: string
): Promise<WifiSession | null> {
  await ensureWifiTables();
  const updatedRes = await db.execute(sql`
    UPDATE guest_wifi_sessions
    SET status = 'revoked', disconnected_at = NOW()
    WHERE id = ${sessionId} AND tenant_id = ${tenantId}
    RETURNING *
  `);
  const updated = (updatedRes.rows || [])[0] as unknown as RawSessionRow | undefined;
  if (!updated) return null;

  const cfg = await getRawWifiConfig(tenantId);
  if (cfg?.disconnect_url) {
    const secret = cfg.encrypted_api_secret ? decryptWifiSecret(cfg.encrypted_api_secret) : '';
    const hook = await fireRouterWebhook(cfg.disconnect_url, secret, {
      action: 'disconnect',
      reason: 'manual_revoke',
      sessionId: updated.id,
      token: updated.token,
      clientIp: updated.client_ip,
      tableNumber: updated.table_number,
      orderNumber: updated.order_number,
      ssid: updated.ssid,
    });
    await db.execute(sql`
      UPDATE guest_wifi_sessions
      SET router_synced = ${hook.ok}, router_sync_note = ${hook.note}
      WHERE id = ${sessionId} AND tenant_id = ${tenantId}
    `);
    updated.router_synced = hook.ok;
    updated.router_sync_note = hook.note;
  }

  emitTenantEvent(tenantId, 'wifi:updated', { sessionRevoked: sessionId });
  return mapSessionRow(updated);
}

export async function getPublicWifiPortalInfo(token: string): Promise<PublicWifiPortalInfo | null> {
  await ensureWifiTables();
  const cleanToken = (token || '').trim();
  if (cleanToken.length < 16) return null;

  const res = await db.execute(sql`
    SELECT s.*, t.name AS tenant_name, t.logo_url AS tenant_logo_url,
           c.authorize_url, c.welcome_message
    FROM guest_wifi_sessions s
    JOIN tenants t ON t.id = s.tenant_id
    LEFT JOIN guest_wifi_configs c ON c.tenant_id = s.tenant_id
    WHERE s.token = ${cleanToken}
    LIMIT 1
  `);
  const row = (res.rows || [])[0] as unknown as
    | (RawSessionRow & {
        tenant_name?: string;
        tenant_logo_url?: string;
        authorize_url?: string;
        welcome_message?: string;
      })
    | undefined;
  if (!row) return null;

  const mapped = mapSessionRow(row);
  if (mapped.status === 'expired' && row.status !== 'expired') {
    await expireStaleWifiSessions(row.tenant_id);
  }

  const tableLabel = row.table_number
    ? `Table ${row.table_number}${row.table_zone ? ` · ${row.table_zone}` : ''}`
    : null;

  return {
    token: mapped.token,
    restaurantName: row.tenant_name || 'Restaurant',
    restaurantLogoUrl: row.tenant_logo_url || '',
    ssid: mapped.ssid,
    customerName: mapped.customerName,
    orderNumber: mapped.orderNumber,
    tableLabel,
    durationMinutes: mapped.durationMinutes,
    maxDevices: mapped.maxDevices,
    status: mapped.status,
    welcomeMessage:
      row.welcome_message || 'Enjoy complimentary time-limited Wi-Fi with your order.',
    connectedAt: mapped.connectedAt,
    expiresAt: mapped.expiresAt,
    disconnectedAt: mapped.disconnectedAt,
    remainingSeconds: mapped.remainingSeconds,
    routerConfigured: Boolean(row.authorize_url && row.authorize_url.trim()),
    routerSyncNote: mapped.routerSyncNote,
  };
}

export async function connectPublicWifiByToken(
  token: string,
  clientIp: string,
  userAgent: string
): Promise<{ info: PublicWifiPortalInfo | null; error?: string }> {
  await ensureWifiTables();
  const cleanToken = (token || '').trim();
  if (cleanToken.length < 16) return { info: null, error: 'Invalid Wi-Fi access link.' };

  const res = await db.execute(sql`
    SELECT * FROM guest_wifi_sessions WHERE token = ${cleanToken} LIMIT 1
  `);
  const row = (res.rows || [])[0] as unknown as RawSessionRow | undefined;
  if (!row) return { info: null, error: 'Wi-Fi access link not found.' };

  const nowMs = Date.now();
  if (row.status === 'revoked') {
    return { info: await getPublicWifiPortalInfo(cleanToken), error: 'This Wi-Fi access was disconnected by staff.' };
  }
  if (new Date(row.expires_at).getTime() <= nowMs || row.status === 'expired') {
    await expireStaleWifiSessions(row.tenant_id);
    return { info: await getPublicWifiPortalInfo(cleanToken), error: 'Your Wi-Fi time has expired.' };
  }

  const deviceLabel = parseUserAgentLabel(userAgent);
  const expiresAt =
    row.status === 'pending'
      ? new Date(nowMs + Math.max(5, Number(row.duration_minutes || 60)) * 60_000)
      : new Date(row.expires_at);

  const cfg = await getRawWifiConfig(row.tenant_id);
  let routerSynced = Boolean(row.router_synced);
  let routerSyncNote = row.router_sync_note || '';
  if (cfg?.authorize_url) {
    const secret = cfg.encrypted_api_secret ? decryptWifiSecret(cfg.encrypted_api_secret) : '';
    const hook = await fireRouterWebhook(cfg.authorize_url, secret, {
      action: 'authorize',
      controllerType: cfg.controller_type || 'webhook',
      sessionId: row.id,
      token: row.token,
      clientIp,
      deviceLabel,
      customerName: row.customer_name,
      tableNumber: row.table_number,
      orderNumber: row.order_number,
      durationMinutes: Math.max(1, Math.round((expiresAt.getTime() - nowMs) / 60_000)),
      expiresAt: expiresAt.toISOString(),
      ssid: row.ssid,
    });
    routerSynced = hook.ok;
    routerSyncNote = hook.note;
  } else {
    routerSynced = false;
    routerSyncNote = 'Token active (connect a router webhook in Guest Wi-Fi settings for automatic network cut-off).';
  }

  await db.execute(sql`
    UPDATE guest_wifi_sessions
    SET
      status = 'active',
      connected_at = COALESCE(connected_at, NOW()),
      expires_at = ${expiresAt},
      client_ip = ${clientIp.slice(0, 80)},
      client_user_agent = ${userAgent.slice(0, 240)},
      client_device_label = ${deviceLabel},
      router_synced = ${routerSynced},
      router_sync_note = ${routerSyncNote}
    WHERE id = ${row.id}
  `);

  emitTenantEvent(row.tenant_id, 'wifi:updated', { sessionConnected: row.id });
  return { info: await getPublicWifiPortalInfo(cleanToken) };
}

export async function disconnectPublicWifiByToken(token: string): Promise<PublicWifiPortalInfo | null> {
  await ensureWifiTables();
  const cleanToken = (token || '').trim();
  const res = await db.execute(sql`
    SELECT id, tenant_id FROM guest_wifi_sessions WHERE token = ${cleanToken} LIMIT 1
  `);
  const row = (res.rows || [])[0] as { id?: string; tenant_id?: number } | undefined;
  if (!row?.id || !row?.tenant_id) return null;
  await revokeWifiSession(row.tenant_id, row.id);
  return getPublicWifiPortalInfo(cleanToken);
}

export async function testRouterWebhookConnection(
  tenantId: number,
  url: string,
  apiSecretOverride?: string
): Promise<{ ok: boolean; note: string }> {
  const valid = validateRouterWebhookUrl(url);
  if (!valid.ok || !valid.url) {
    return { ok: false, note: valid.error || 'Enter a valid router webhook URL.' };
  }
  const existing = await getRawWifiConfig(tenantId);
  const secret =
    apiSecretOverride && apiSecretOverride.trim()
      ? apiSecretOverride.trim()
      : existing?.encrypted_api_secret
      ? decryptWifiSecret(existing.encrypted_api_secret)
      : '';
  return fireRouterWebhook(valid.url, secret, {
    action: 'ping',
    source: 'RestoCraft Guest Wi-Fi',
    timestamp: new Date().toISOString(),
  });
}
