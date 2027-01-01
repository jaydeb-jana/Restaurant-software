import { Router, type Request } from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { tenants } from '../../db/schema.ts';
import { requirePermission, type AuthedRequest } from '../../middleware/auth.ts';
import { recordAuditLog } from '../automation.ts';
import { emitTenantEvent } from '../realtime.ts';
import { isPrivateOrReservedIp } from '../../lib/whatsapp-account.ts';
import {
  DEFAULT_PAY0_BASE_URL,
  extractPaymentGatewaysFromSocialJson,
  getPaymentGatewaySecrets,
  validatePay0BaseUrl,
  validatePay0RedirectUrl,
  validatePay0UserToken,
  validateRazorpayKeyId,
  validateRazorpaySecret,
  type PaymentGatewaySecrets,
  type RazorpayMode,
} from '../../lib/payment-gateways.ts';

export const paymentGatewaysRouter = Router();

function getPublicRequestOrigin(req: Request): string {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const proto = fwdProto || req.protocol || 'https';
  const fwdHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  const host = fwdHost || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

async function assertPublicGatewayHost(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  error?: string;
}> {
  const parsed = validatePay0BaseUrl(rawUrl);
  if (!parsed.ok || !parsed.hostname) {
    return { ok: false, url: '', error: parsed.error || 'Invalid gateway URL.' };
  }
  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records.length) {
      return { ok: false, url: '', error: 'Gateway hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          url: '',
          error: 'Gateway hostname resolves to a private or reserved IP address, which is blocked.',
        };
      }
    }
  } catch {
    return {
      ok: false,
      url: '',
      error: 'Could not reach the gateway hostname. Verify the URL and DNS setup.',
    };
  }
  return { ok: true, url: parsed.url };
}

function mergePaymentGatewaySocialJson(params: {
  existingSocial: unknown;
  paymentGateways: Record<string, unknown>;
  paymentGatewaySecrets: PaymentGatewaySecrets;
}) {
  const base =
    params.existingSocial && typeof params.existingSocial === 'object'
      ? { ...(params.existingSocial as Record<string, unknown>) }
      : {};

  return {
    ...base,
    paymentGateways: params.paymentGateways,
    paymentGatewaySecrets: params.paymentGatewaySecrets,
  };
}

async function buildPaymentGatewaysResponse(req: Request, tenantId: number) {
  const [tenant] = await db
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      socialLinksJson: tenants.socialLinksJson,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);

  if (!tenant) return null;

  const origin = getPublicRequestOrigin(req);
  const config = extractPaymentGatewaysFromSocialJson(tenant.socialLinksJson);
  const slugPart = encodeURIComponent(tenant.slug);

  return {
    config,
    restaurantName: tenant.name,
    restaurantSlug: tenant.slug,
    razorpayWebhookUrl: `${origin}/api/webhooks/razorpay/${slugPart}`,
    pay0CallbackUrl: `${origin}/api/webhooks/pay0/${slugPart}`,
    pay0DefaultRedirectUrl: `${origin}/shop/${slugPart}?payment=complete`,
  };
}

// GET /api/payment-gateways
paymentGatewaysRouter.get('/payment-gateways', requirePermission('whatsapp:manage'), async (req: AuthedRequest, res) => {
  try {
    const payload = await buildPaymentGatewaysResponse(req, req.auth!.tenantId);
    if (!payload) return res.status(404).json({ error: 'Restaurant workspace not found.' });
    res.json(payload);
  } catch (error) {
    console.error('Payment gateways load failed:', error);
    res.status(500).json({ error: 'Failed to load payment gateway settings.' });
  }
});

// PUT /api/payment-gateways/razorpay
paymentGatewaysRouter.put(
  '/payment-gateways/razorpay',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        enabled: z.boolean().optional().default(true),
        mode: z.enum(['test', 'live']).optional().default('test'),
        keyId: z.string().trim().min(1, 'Enter your Razorpay Key ID.').max(64),
        keySecret: z.string().trim().max(128).optional().default(''),
        webhookSecret: z.string().trim().max(128).optional().default(''),
        autoCapture: z.boolean().optional().default(true),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid Razorpay configuration.',
        });
      }

      const mode: RazorpayMode = parsed.data.mode;
      const keyCheck = validateRazorpayKeyId(parsed.data.keyId, mode);
      if (!keyCheck.ok) {
        return res.status(400).json({ error: keyCheck.error || 'Invalid Razorpay Key ID.' });
      }

      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const existingSecrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const nextKeySecret = parsed.data.keySecret
        ? parsed.data.keySecret
        : existingSecrets.razorpayKeySecret || '';

      if (!nextKeySecret) {
        return res.status(400).json({ error: 'Enter your Razorpay Key Secret.' });
      }
      if (parsed.data.keySecret) {
        const secretCheck = validateRazorpaySecret(parsed.data.keySecret);
        if (!secretCheck.ok) {
          return res.status(400).json({ error: secretCheck.error || 'Invalid Razorpay Key Secret.' });
        }
      }

      const nextWebhookSecret = parsed.data.webhookSecret
        ? parsed.data.webhookSecret
        : existingSecrets.razorpayWebhookSecret || '';

      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};

      const nowIso = new Date().toISOString();
      const nextSecrets: PaymentGatewaySecrets = {
        ...existingSecrets,
        razorpayKeySecret: nextKeySecret,
        ...(nextWebhookSecret ? { razorpayWebhookSecret: nextWebhookSecret } : {}),
      };

      const prevRzp =
        existingPg.razorpay && typeof existingPg.razorpay === 'object'
          ? (existingPg.razorpay as Record<string, unknown>)
          : {};

      const prevPay0 =
        existingPg.pay0 && typeof existingPg.pay0 === 'object'
          ? (existingPg.pay0 as Record<string, unknown>)
          : undefined;

      // Allow configuring both gateways; activating this one automatically deactivates the other
      const nextPg: Record<string, unknown> = {
        ...existingPg,
        razorpay: {
          ...prevRzp,
          configured: true,
          enabled: parsed.data.enabled,
          mode,
          keyId: keyCheck.keyId,
          autoCapture: parsed.data.autoCapture,
          updatedAt: nowIso,
        },
        ...(parsed.data.enabled && prevPay0
          ? {
              pay0: {
                ...prevPay0,
                enabled: false,
              },
            }
          : {}),
      };

      if (parsed.data.enabled) {
        nextPg.defaultProvider = 'razorpay';
      } else if (nextPg.defaultProvider === 'razorpay') {
        nextPg.defaultProvider = 'none';
      }

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: nextPg,
        paymentGatewaySecrets: nextSecrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_razorpay_saved',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Updated Razorpay gateway (${mode.toUpperCase()}, enabled=${parsed.data.enabled}, keyId=${keyCheck.keyId})`,
      });

      emitTenantEvent(tenantId, 'tenant:updated', { scope: 'payment_gateways', provider: 'razorpay' });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.json({ ...payload, warning: keyCheck.warning });
    } catch (error) {
      console.error('Razorpay save failed:', error);
      res.status(500).json({ error: 'Failed to save Razorpay settings.' });
    }
  }
);

// POST /api/payment-gateways/razorpay/test
paymentGatewaysRouter.post(
  '/payment-gateways/razorpay/test',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      const secrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const keyId = config.razorpay.keyId;
      const keySecret = secrets.razorpayKeySecret || '';

      if (!keyId || !keySecret) {
        return res.status(400).json({
          error: 'Save your Razorpay Key ID and Key Secret first before testing.',
        });
      }

      const startedAt = Date.now();
      let testOk = false;
      let message = '';

      try {
        const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch('https://api.razorpay.com/v1/orders?count=1', {
          method: 'GET',
          headers: {
            Authorization: `Basic ${authHeader}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const latencyMs = Date.now() - startedAt;
        if (upstream.ok) {
          testOk = true;
          message = `Verified with Razorpay (${config.razorpay.mode.toUpperCase()} mode · ${latencyMs}ms).`;
        } else if (upstream.status === 401) {
          testOk = false;
          message = 'Razorpay rejected these credentials (401 Unauthorized). Check Key ID and Key Secret.';
        } else {
          const errBody = await upstream.text().catch(() => '');
          let detail = `HTTP ${upstream.status}`;
          try {
            const parsedErr = JSON.parse(errBody) as { error?: { description?: string } };
            if (parsedErr?.error?.description) detail = parsedErr.error.description;
          } catch {
            // keep HTTP status text
          }
          testOk = false;
          message = `Razorpay check failed: ${detail}`;
        }
      } catch (err) {
        testOk = false;
        message =
          err instanceof Error && err.name === 'AbortError'
            ? 'Razorpay API timed out after 8 seconds.'
            : 'Could not reach api.razorpay.com. Check server outbound connectivity.';
      }

      const nowIso = new Date().toISOString();
      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};
      const prevRzp =
        existingPg.razorpay && typeof existingPg.razorpay === 'object'
          ? (existingPg.razorpay as Record<string, unknown>)
          : {};

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: {
          ...existingPg,
          razorpay: {
            ...prevRzp,
            lastTestedAt: nowIso,
            lastTestStatus: testOk ? 'ok' : 'error',
            lastTestMessage: message,
          },
        },
        paymentGatewaySecrets: secrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.status(testOk ? 200 : 400).json({
        ok: testOk,
        message,
        latencyMs: Date.now() - startedAt,
        ...payload,
      });
    } catch (error) {
      console.error('Razorpay test failed:', error);
      res.status(500).json({ error: 'Failed to test Razorpay connection.' });
    }
  }
);

// POST /api/payment-gateways/razorpay/test-payment — creates a ₹1 (100 paise) Razorpay Order for in-page Checkout popup
paymentGatewaysRouter.post(
  '/payment-gateways/razorpay/test-payment',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, name: tenants.name, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      const secrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const keyId = config.razorpay.keyId;
      const keySecret = secrets.razorpayKeySecret || '';

      if (!keyId || !keySecret) {
        return res.status(400).json({
          error: 'Save your Razorpay Key ID and Key Secret first before running a ₹1 test payment.',
        });
      }

      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const refId = `rc_test_${tenantId}_${Date.now().toString(36)}`.slice(0, 40);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      const upstream = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          amount: 100, // ₹1.00 INR in paise
          currency: 'INR',
          receipt: refId,
          payment_capture: config.razorpay.autoCapture ? 1 : 0,
          notes: {
            source: 'restocraft_admin_test',
            tenantId: String(tenantId),
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const rawText = await upstream.text().catch(() => '');
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        json = {};
      }

      if (!upstream.ok || !json.id) {
        const errObj = json.error as { description?: string } | undefined;
        const detail =
          errObj?.description ||
          (upstream.status === 401
            ? 'Invalid Razorpay Key ID or Key Secret (401 Unauthorized).'
            : `Razorpay returned HTTP ${upstream.status}.`);
        return res.status(400).json({ error: detail });
      }

      return res.json({
        ok: true,
        mode: config.razorpay.mode,
        keyId,
        orderId: String(json.id),
        amountPaise: Number(json.amount || 100),
        amountInr: 1,
        currency: String(json.currency || 'INR'),
        restaurantName: existingTenant.name,
        receipt: refId,
      });
    } catch (error) {
      console.error('Razorpay ₹1 test payment failed:', error);
      return res.status(500).json({
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Razorpay API timed out. Please try again.'
            : 'Unable to start ₹1 Razorpay test checkout.',
      });
    }
  }
);

// POST /api/payment-gateways/razorpay/verify-test-payment — verifies Razorpay in-page Checkout signature
paymentGatewaysRouter.post(
  '/payment-gateways/razorpay/verify-test-payment',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        razorpay_order_id: z.string().trim().min(5).max(80),
        razorpay_payment_id: z.string().trim().min(5).max(80),
        razorpay_signature: z.string().trim().min(10).max(256),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid Razorpay payment verification payload.' });
      }

      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      const secrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const keySecret = secrets.razorpayKeySecret || '';

      if (!keySecret) {
        return res.status(400).json({
          error: 'Razorpay Key Secret is not configured for this workspace.',
        });
      }

      const expectedHex = crypto
        .createHmac('sha256', keySecret)
        .update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`)
        .digest('hex');

      const expectedBuf = Buffer.from(expectedHex, 'utf8');
      const receivedBuf = Buffer.from(parsed.data.razorpay_signature, 'utf8');
      const signatureValid =
        expectedBuf.length === receivedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, receivedBuf);

      if (!signatureValid) {
        return res.status(400).json({
          ok: false,
          error: 'Razorpay signature verification failed.',
        });
      }

      const nowIso = new Date().toISOString();
      const message = `₹1 test payment verified (${config.razorpay.mode.toUpperCase()} · ${parsed.data.razorpay_payment_id}).`;

      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};
      const prevRzp =
        existingPg.razorpay && typeof existingPg.razorpay === 'object'
          ? (existingPg.razorpay as Record<string, unknown>)
          : {};

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: {
          ...existingPg,
          razorpay: {
            ...prevRzp,
            lastTestedAt: nowIso,
            lastTestStatus: 'ok',
            lastTestMessage: message,
          },
        },
        paymentGatewaySecrets: secrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_razorpay_test_paid',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Verified ₹1 Razorpay test payment (${config.razorpay.mode.toUpperCase()}, paymentId=${parsed.data.razorpay_payment_id})`,
      });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      return res.json({
        ok: true,
        message,
        orderId: parsed.data.razorpay_order_id,
        paymentId: parsed.data.razorpay_payment_id,
        ...payload,
      });
    } catch (error) {
      console.error('Razorpay ₹1 verification failed:', error);
      return res.status(500).json({ error: 'Unable to verify Razorpay test payment.' });
    }
  }
);

// DELETE /api/payment-gateways/razorpay
paymentGatewaysRouter.delete(
  '/payment-gateways/razorpay',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const existingSecrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const nextSecrets: PaymentGatewaySecrets = { ...existingSecrets };
      delete nextSecrets.razorpayKeySecret;
      delete nextSecrets.razorpayWebhookSecret;

      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};

      delete existingPg.razorpay;
      if (existingPg.defaultProvider === 'razorpay') {
        const pay0Active = Boolean((existingPg.pay0 as Record<string, unknown> | undefined)?.enabled);
        existingPg.defaultProvider = pay0Active ? 'pay0' : 'none';
      }

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: existingPg,
        paymentGatewaySecrets: nextSecrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_razorpay_removed',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: 'Removed Razorpay gateway configuration and secrets',
      });

      emitTenantEvent(tenantId, 'tenant:updated', { scope: 'payment_gateways', provider: 'razorpay' });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('Razorpay remove failed:', error);
      res.status(500).json({ error: 'Failed to remove Razorpay settings.' });
    }
  }
);

// PUT /api/payment-gateways/pay0
paymentGatewaysRouter.put(
  '/payment-gateways/pay0',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        enabled: z.boolean().optional().default(true),
        baseUrl: z.string().trim().max(240).optional().default(DEFAULT_PAY0_BASE_URL),
        merchantLabel: z.string().trim().max(60).optional().default('Instant UPI Pay'),
        redirectUrl: z.string().trim().max(300).optional().default(''),
        userToken: z.string().trim().max(256).optional().default(''),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid Pay0 UPI gateway configuration.',
        });
      }

      const urlCheck = validatePay0BaseUrl(parsed.data.baseUrl);
      if (!urlCheck.ok) {
        return res.status(400).json({ error: urlCheck.error || 'Invalid Pay0 API base URL.' });
      }

      const redirectCheck = validatePay0RedirectUrl(parsed.data.redirectUrl);
      if (!redirectCheck.ok) {
        return res.status(400).json({ error: redirectCheck.error || 'Invalid redirect URL.' });
      }

      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const existingSecrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const nextToken = parsed.data.userToken
        ? parsed.data.userToken
        : existingSecrets.pay0UserToken || '';

      if (!nextToken) {
        return res.status(400).json({ error: 'Enter your Pay0 merchant user_token.' });
      }
      if (parsed.data.userToken) {
        const tokenCheck = validatePay0UserToken(parsed.data.userToken);
        if (!tokenCheck.ok) {
          return res.status(400).json({ error: tokenCheck.error || 'Invalid Pay0 user_token.' });
        }
      }

      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};

      const prevPay0 =
        existingPg.pay0 && typeof existingPg.pay0 === 'object'
          ? (existingPg.pay0 as Record<string, unknown>)
          : {};

      const prevRzpObj =
        existingPg.razorpay && typeof existingPg.razorpay === 'object'
          ? (existingPg.razorpay as Record<string, unknown>)
          : undefined;

      // Allow configuring both gateways; activating this one automatically deactivates the other
      const nowIso = new Date().toISOString();
      const nextPg: Record<string, unknown> = {
        ...existingPg,
        pay0: {
          ...prevPay0,
          configured: true,
          enabled: parsed.data.enabled,
          baseUrl: urlCheck.url,
          merchantLabel: parsed.data.merchantLabel || 'Instant UPI Pay',
          redirectUrl: redirectCheck.url,
          updatedAt: nowIso,
        },
        ...(parsed.data.enabled && prevRzpObj
          ? {
              razorpay: {
                ...prevRzpObj,
                enabled: false,
              },
            }
          : {}),
      };

      if (parsed.data.enabled) {
        nextPg.defaultProvider = 'pay0';
      } else if (nextPg.defaultProvider === 'pay0') {
        nextPg.defaultProvider = 'none';
      }

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: nextPg,
        paymentGatewaySecrets: {
          ...existingSecrets,
          pay0UserToken: nextToken,
        },
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_pay0_saved',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Updated Pay0 UPI gateway (baseUrl=${urlCheck.url}, enabled=${parsed.data.enabled})`,
      });

      emitTenantEvent(tenantId, 'tenant:updated', { scope: 'payment_gateways', provider: 'pay0' });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('Pay0 save failed:', error);
      res.status(500).json({ error: 'Failed to save Pay0 UPI gateway settings.' });
    }
  }
);

// POST /api/payment-gateways/pay0/test
paymentGatewaysRouter.post(
  '/payment-gateways/pay0/test',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      const secrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const userToken = secrets.pay0UserToken || '';

      if (!userToken) {
        return res.status(400).json({
          error: 'Save your Pay0 merchant user_token first before testing.',
        });
      }

      const hostCheck = await assertPublicGatewayHost(config.pay0.baseUrl);
      if (!hostCheck.ok) {
        return res.status(400).json({ error: hostCheck.error || 'Blocked gateway host.' });
      }

      const startedAt = Date.now();
      let testOk = false;
      let message = '';

      try {
        const probeUrl = `${hostCheck.url}/api/check-order-status`;
        const form = new URLSearchParams({
          user_token: userToken,
          order_id: `PROBE_CHECK_${Date.now()}`,
        });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch(probeUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: form.toString(),
          redirect: 'manual',
          signal: controller.signal,
        });
        clearTimeout(timer);

        const latencyMs = Date.now() - startedAt;
        const bodyText = await upstream.text().catch(() => '');
        let json: Record<string, unknown> | null = null;
        try {
          json = JSON.parse(bodyText) as Record<string, unknown>;
        } catch {
          json = null;
        }
        const upstreamMsg =
          typeof json?.message === 'string'
            ? json.message
            : typeof json?.msg === 'string'
            ? json.msg
            : '';

        if (/invalid\s*user.?token|unauthorized|invalid\s*token/i.test(upstreamMsg) || upstream.status === 401) {
          testOk = false;
          message = `Gateway reached (${latencyMs}ms), but token was rejected: ${upstreamMsg || 'Invalid user_token'}`;
        } else if (upstream.status >= 200 && upstream.status < 500) {
          testOk = true;
          message = upstreamMsg
            ? `Gateway reachable (${latencyMs}ms · HTTP ${upstream.status}): ${upstreamMsg}`
            : `Gateway reachable (${latencyMs}ms · HTTP ${upstream.status}).`;
        } else {
          testOk = false;
          message = `Gateway responded with HTTP ${upstream.status} (${latencyMs}ms).`;
        }
      } catch (err) {
        testOk = false;
        message =
          err instanceof Error && err.name === 'AbortError'
            ? 'Pay0 gateway timed out after 8 seconds.'
            : `Could not reach ${hostCheck.url}. Verify domain availability and SSL.`;
      }

      const nowIso = new Date().toISOString();
      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};
      const prevPay0 =
        existingPg.pay0 && typeof existingPg.pay0 === 'object'
          ? (existingPg.pay0 as Record<string, unknown>)
          : {};

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: {
          ...existingPg,
          pay0: {
            ...prevPay0,
            lastTestedAt: nowIso,
            lastTestStatus: testOk ? 'ok' : 'error',
            lastTestMessage: message,
          },
        },
        paymentGatewaySecrets: secrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.status(testOk ? 200 : 400).json({
        ok: testOk,
        message,
        latencyMs: Date.now() - startedAt,
        ...payload,
      });
    } catch (error) {
      console.error('Pay0 test failed:', error);
      res.status(500).json({ error: 'Failed to test Pay0 UPI gateway.' });
    }
  }
);

// POST /api/payment-gateways/pay0/test-payment — creates a real ₹1 Pay0 UPI checkout order
paymentGatewaysRouter.post(
  '/payment-gateways/pay0/test-payment',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          phone: tenants.phone,
          socialLinksJson: tenants.socialLinksJson,
        })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      const secrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const userToken = secrets.pay0UserToken || '';

      if (!userToken) {
        return res.status(400).json({
          error: 'Save your Pay0 merchant user_token first before running a ₹1 test payment.',
        });
      }

      const hostCheck = await assertPublicGatewayHost(config.pay0.baseUrl);
      if (!hostCheck.ok) {
        return res.status(400).json({ error: hostCheck.error || 'Blocked gateway host.' });
      }

      const origin = getPublicRequestOrigin(req);
      const slugPart = encodeURIComponent(existingTenant.slug);
      const redirectUrl =
        config.pay0.redirectUrl || `${origin}/shop/${slugPart}?payment=complete`;
      const orderId = `RCTEST_${tenantId}_${Date.now()}`;
      const customerMobile =
        String(existingTenant.phone || '').replace(/\D/g, '').slice(-10) || '9876543210';

      const form = new URLSearchParams({
        customer_mobile: customerMobile,
        user_token: userToken,
        amount: '1',
        order_id: orderId,
        redirect_url: redirectUrl,
        remark1: `${existingTenant.name} ₹1 Test`.slice(0, 80),
        remark2: 'restocraft_test',
      });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const upstream = await fetch(`${hostCheck.url}/api/create-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);

      const rawText = await upstream.text().catch(() => '');
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        json = {};
      }

      const resultObj =
        json.result && typeof json.result === 'object'
          ? (json.result as Record<string, unknown>)
          : {};
      const paymentUrl = String(
        resultObj.payment_url ||
          resultObj.paymentUrl ||
          json.payment_url ||
          json.paymentUrl ||
          ''
      ).trim();

      if (!upstream.ok || !paymentUrl || !/^https?:\/\//i.test(paymentUrl)) {
        const msg =
          (typeof json.message === 'string' && json.message) ||
          (typeof json.msg === 'string' && json.msg) ||
          `Pay0 gateway did not return a payment link (HTTP ${upstream.status}).`;
        return res.status(400).json({ error: msg });
      }

      return res.json({
        ok: true,
        amountInr: 1,
        paymentUrl,
        orderId,
      });
    } catch (error) {
      console.error('Pay0 ₹1 test payment failed:', error);
      return res.status(500).json({
        error:
          error instanceof Error && error.name === 'AbortError'
            ? 'Pay0 gateway timed out. Please try again.'
            : 'Unable to create ₹1 test payment link on Pay0.',
      });
    }
  }
);

// DELETE /api/payment-gateways/pay0
paymentGatewaysRouter.delete(
  '/payment-gateways/pay0',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const existingSecrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const nextSecrets: PaymentGatewaySecrets = { ...existingSecrets };
      delete nextSecrets.pay0UserToken;

      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};

      delete existingPg.pay0;
      if (existingPg.defaultProvider === 'pay0') {
        const rzpActive = Boolean((existingPg.razorpay as Record<string, unknown> | undefined)?.enabled);
        existingPg.defaultProvider = rzpActive ? 'razorpay' : 'none';
      }

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: existingPg,
        paymentGatewaySecrets: nextSecrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_pay0_removed',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: 'Removed Pay0 UPI gateway configuration and token',
      });

      emitTenantEvent(tenantId, 'tenant:updated', { scope: 'payment_gateways', provider: 'pay0' });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('Pay0 remove failed:', error);
      res.status(500).json({ error: 'Failed to remove Pay0 UPI gateway settings.' });
    }
  }
);

// PATCH /api/payment-gateways/default
paymentGatewaysRouter.patch(
  '/payment-gateways/default',
  requirePermission('whatsapp:manage'),
  async (req: AuthedRequest, res) => {
    try {
      const tenantId = req.auth!.tenantId;
      const schema = z.object({
        defaultProvider: z.enum(['none', 'razorpay', 'pay0']),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Choose a valid default payment gateway.' });
      }

      const [existingTenant] = await db
        .select({ id: tenants.id, socialLinksJson: tenants.socialLinksJson })
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!existingTenant) {
        return res.status(404).json({ error: 'Restaurant workspace not found.' });
      }

      const config = extractPaymentGatewaysFromSocialJson(existingTenant.socialLinksJson);
      if (parsed.data.defaultProvider === 'razorpay' && !config.razorpay.configured) {
        return res.status(400).json({
          error: 'Add and save your Razorpay credentials before setting it as Primary.',
        });
      }
      if (parsed.data.defaultProvider === 'pay0' && !config.pay0.configured) {
        return res.status(400).json({
          error: 'Add and save your Pay0 UPI credentials before setting it as Primary.',
        });
      }

      const existingSecrets = getPaymentGatewaySecrets(existingTenant.socialLinksJson);
      const existingPg =
        existingTenant.socialLinksJson &&
        typeof existingTenant.socialLinksJson === 'object' &&
        (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways &&
        typeof (existingTenant.socialLinksJson as Record<string, unknown>).paymentGateways === 'object'
          ? {
              ...((existingTenant.socialLinksJson as Record<string, unknown>)
                .paymentGateways as Record<string, unknown>),
            }
          : {};

      const prevRzp =
        existingPg.razorpay && typeof existingPg.razorpay === 'object'
          ? (existingPg.razorpay as Record<string, unknown>)
          : undefined;
      const prevPay0 =
        existingPg.pay0 && typeof existingPg.pay0 === 'object'
          ? (existingPg.pay0 as Record<string, unknown>)
          : undefined;

      // Enforce strictly one active payment gateway at a time
      const nextPg: Record<string, unknown> = {
        ...existingPg,
        defaultProvider: parsed.data.defaultProvider,
        ...(prevRzp
          ? {
              razorpay: {
                ...prevRzp,
                enabled: parsed.data.defaultProvider === 'razorpay',
              },
            }
          : {}),
        ...(prevPay0
          ? {
              pay0: {
                ...prevPay0,
                enabled: parsed.data.defaultProvider === 'pay0',
              },
            }
          : {}),
      };

      const nextSocial = mergePaymentGatewaySocialJson({
        existingSocial: existingTenant.socialLinksJson,
        paymentGateways: nextPg,
        paymentGatewaySecrets: existingSecrets,
      });

      await db
        .update(tenants)
        .set({ socialLinksJson: nextSocial as typeof tenants.$inferInsert.socialLinksJson })
        .where(eq(tenants.id, tenantId));

      void recordAuditLog({
        tenantId,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'payment_gateway_default_changed',
        entityType: 'tenant',
        entityId: String(tenantId),
        details: `Set default online payment gateway to ${parsed.data.defaultProvider}`,
      });

      emitTenantEvent(tenantId, 'tenant:updated', {
        scope: 'payment_gateways',
        defaultProvider: parsed.data.defaultProvider,
      });

      const payload = await buildPaymentGatewaysResponse(req, tenantId);
      res.json(payload);
    } catch (error) {
      console.error('Default payment gateway update failed:', error);
      res.status(500).json({ error: 'Failed to update default payment gateway.' });
    }
  }
);
