import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import { AuthedRequest, requireRoles } from '../../middleware/auth.ts';
import {
  connectPublicWifiByToken,
  createWifiSession,
  disconnectPublicWifiByToken,
  extendWifiSession,
  getPublicWifiPortalInfo,
  getWifiDashboard,
  revokeWifiSession,
  testRouterWebhookConnection,
  upsertWifiConfig,
  validateRouterWebhookUrl,
} from '../wifiService.ts';
import { db } from '../../db/index.ts';
import { diningTables, orders } from '../../db/schema.ts';
import { and, eq } from 'drizzle-orm';

export const publicWifiRouter = Router();
export const wifiRouter = Router();

// ---------- PUBLIC GUEST CAPTIVE PORTAL ENDPOINTS ----------

publicWifiRouter.get('/public/wifi/:token', async (req, res) => {
  try {
    const info = await getPublicWifiPortalInfo(req.params.token);
    if (!info) return res.status(404).json({ error: 'Wi-Fi access link not found or invalid.' });
    res.json(info);
  } catch (error) {
    console.error('Public Wi-Fi info failed:', error);
    res.status(500).json({ error: 'Failed to load Wi-Fi access details.' });
  }
});

publicWifiRouter.post('/public/wifi/:token/connect', async (req, res) => {
  try {
    const clientIp =
      (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      '';
    const userAgent = String(req.headers['user-agent'] || '');
    const result = await connectPublicWifiByToken(req.params.token, clientIp, userAgent);
    if (!result.info) {
      return res.status(404).json({ error: result.error || 'Wi-Fi access link not found.' });
    }
    if (result.error) {
      return res.status(409).json({ error: result.error, info: result.info });
    }
    res.json(result.info);
  } catch (error) {
    console.error('Public Wi-Fi connect failed:', error);
    res.status(500).json({ error: 'Could not activate Wi-Fi access.' });
  }
});

publicWifiRouter.post('/public/wifi/:token/disconnect', async (req, res) => {
  try {
    const info = await disconnectPublicWifiByToken(req.params.token);
    if (!info) return res.status(404).json({ error: 'Wi-Fi access link not found.' });
    res.json(info);
  } catch (error) {
    console.error('Public Wi-Fi disconnect failed:', error);
    res.status(500).json({ error: 'Could not disconnect Wi-Fi access.' });
  }
});

// ---------- PROTECTED WORKSPACE MANAGEMENT ENDPOINTS (Owner & Manager) ----------

const wifiAdminGuard = requireRoles(['owner', 'manager']);

wifiRouter.get('/wifi/dashboard', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const rawBranchId = req.query.branchId ? Number(req.query.branchId) : null;
    const branchId = rawBranchId && Number.isInteger(rawBranchId) && rawBranchId > 0 ? rawBranchId : null;
    const dashboard = await getWifiDashboard(tenantId, branchId);
    res.json(dashboard);
  } catch (error) {
    console.error('Wi-Fi dashboard failed:', error);
    res.status(500).json({ error: 'Failed to load Guest Wi-Fi dashboard.' });
  }
});

const wifiConfigSchema = z.object({
  enabled: z.boolean(),
  autoGrantOnOrder: z.boolean(),
  ssid: z.string().trim().min(1, 'Guest Wi-Fi network name (SSID) is required').max(64),
  defaultDurationMinutes: z.number().int().min(5).max(720),
  maxDevicesPerOrder: z.number().int().min(1).max(10),
  controllerType: z.enum(['webhook', 'mikrotik', 'unifi', 'omada']),
  authorizeUrl: z.string().trim().max(400).optional().default(''),
  disconnectUrl: z.string().trim().max(400).optional().default(''),
  apiSecret: z.string().max(400).optional(),
  clearApiSecret: z.boolean().optional(),
  welcomeMessage: z.string().trim().max(220).optional(),
});

wifiRouter.put('/wifi/config', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const parsed = wifiConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Wi-Fi settings.' });
    }
    const authUrlCheck = validateRouterWebhookUrl(parsed.data.authorizeUrl);
    if (!authUrlCheck.ok) {
      return res.status(400).json({ error: `Authorize URL: ${authUrlCheck.error}` });
    }
    const discUrlCheck = validateRouterWebhookUrl(parsed.data.disconnectUrl);
    if (!discUrlCheck.ok) {
      return res.status(400).json({ error: `Disconnect URL: ${discUrlCheck.error}` });
    }

    const updated = await upsertWifiConfig(req.auth!.tenantId, {
      ...parsed.data,
      authorizeUrl: authUrlCheck.url || '',
      disconnectUrl: discUrlCheck.url || '',
    });
    res.json(updated);
  } catch (error) {
    console.error('Update Wi-Fi config failed:', error);
    res.status(500).json({ error: 'Failed to save Guest Wi-Fi settings.' });
  }
});

wifiRouter.post('/wifi/test-webhook', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const apiSecret = typeof req.body?.apiSecret === 'string' ? req.body.apiSecret : undefined;
    const result = await testRouterWebhookConnection(req.auth!.tenantId, url, apiSecret);
    res.json(result);
  } catch (error) {
    console.error('Wi-Fi webhook test failed:', error);
    res.status(500).json({ ok: false, note: 'Webhook test failed.' });
  }
});

const grantSessionSchema = z.object({
  branchId: z.number().int().positive().nullable().optional(),
  orderId: z.number().int().positive().nullable().optional(),
  tableId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().min(1, 'Customer name is required').max(80),
  customerPhone: z.string().trim().max(32).optional().default(''),
  durationMinutes: z.number().int().min(5).max(720),
  maxDevices: z.number().int().min(1).max(10).optional().default(2),
});

wifiRouter.post('/wifi/sessions', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const parsed = grantSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Wi-Fi session input.' });
    }

    let orderNumber: string | null = null;
    let resolvedTableId = parsed.data.tableId ?? null;
    if (parsed.data.orderId) {
      const [ord] = await db
        .select({ orderNumber: orders.orderNumber, tableId: orders.tableId })
        .from(orders)
        .where(and(eq(orders.id, parsed.data.orderId), eq(orders.tenantId, tenantId)));
      if (!ord) return res.status(404).json({ error: 'Selected order not found.' });
      orderNumber = ord.orderNumber;
      if (!resolvedTableId && ord.tableId) resolvedTableId = ord.tableId;
    }

    let tableNumber: string | null = null;
    let tableZone: string | null = null;
    if (resolvedTableId) {
      const [tbl] = await db
        .select({ tableNumber: diningTables.tableNumber, zone: diningTables.zone })
        .from(diningTables)
        .where(and(eq(diningTables.id, resolvedTableId), eq(diningTables.tenantId, tenantId)));
      if (tbl) {
        tableNumber = tbl.tableNumber;
        tableZone = tbl.zone;
      }
    }

    const session = await createWifiSession({
      tenantId,
      branchId: parsed.data.branchId ?? null,
      orderId: parsed.data.orderId ?? null,
      orderNumber,
      tableId: resolvedTableId,
      tableNumber,
      tableZone,
      customerName: parsed.data.customerName,
      customerPhone: parsed.data.customerPhone,
      durationMinutes: parsed.data.durationMinutes,
      maxDevices: parsed.data.maxDevices,
      grantedBy: req.auth!.fullName || 'Staff',
      activateImmediately: false,
    });
    res.status(201).json(session);
  } catch (error) {
    console.error('Grant Wi-Fi session failed:', error);
    res.status(500).json({ error: 'Failed to grant Guest Wi-Fi session.' });
  }
});

wifiRouter.post('/wifi/sessions/:id/extend', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const minutes = Number(req.body?.minutes ?? 15);
    const updated = await extendWifiSession(req.auth!.tenantId, req.params.id, minutes);
    if (!updated) return res.status(404).json({ error: 'Wi-Fi session not found.' });
    res.json(updated);
  } catch (error) {
    console.error('Extend Wi-Fi session failed:', error);
    res.status(500).json({ error: 'Failed to extend Wi-Fi session.' });
  }
});

wifiRouter.post('/wifi/sessions/:id/disconnect', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const updated = await revokeWifiSession(req.auth!.tenantId, req.params.id);
    if (!updated) return res.status(404).json({ error: 'Wi-Fi session not found.' });
    res.json(updated);
  } catch (error) {
    console.error('Disconnect Wi-Fi session failed:', error);
    res.status(500).json({ error: 'Failed to disconnect Wi-Fi session.' });
  }
});

wifiRouter.get('/wifi/sessions/:id/qr', wifiAdminGuard, async (req: AuthedRequest, res) => {
  try {
    const tenantId = req.auth!.tenantId;
    const dashboard = await getWifiDashboard(tenantId);
    const session = dashboard.sessions.find((s) => s.id === req.params.id);
    if (!session) return res.status(404).json({ error: 'Wi-Fi session not found.' });

    const origin =
      (typeof req.query.origin === 'string' && req.query.origin.startsWith('http')
        ? req.query.origin
        : process.env.APP_URL) || `${req.protocol}://${req.get('host')}`;
    const connectUrl = `${origin.replace(/\/$/, '')}/wifi/${session.token}`;
    const dataUrl = await QRCode.toDataURL(connectUrl, {
      width: 300,
      margin: 2,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    });
    res.json({ sessionId: session.id, connectUrl, dataUrl, ssid: session.ssid });
  } catch (error) {
    console.error('Wi-Fi session QR failed:', error);
    res.status(500).json({ error: 'Failed to generate Wi-Fi QR code.' });
  }
});
