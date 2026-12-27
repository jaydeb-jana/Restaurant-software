import { Router } from 'express';
import { z } from 'zod';
import {
  resolveWhatsFlowConfig,
  saveWhatsFlowConfig,
  whatsflowJsonRequest,
  whatsflowQrPngRequest,
  whatsflowSendMediaRequest,
} from '../whatsflowPro.ts';
import type { AuthedRequest } from '../../middleware/auth.ts';
import { enforcePlanFeature, enforcePlanLimit } from '../planLimits.ts';

async function checkWhatsAppLinkPlan(tenantId?: number) {
  if (!tenantId) return { ok: true as const };
  const featureCheck = await enforcePlanFeature(tenantId, 'whatsappBot');
  if (!featureCheck.ok) return featureCheck;

  const linked = await whatsflowJsonRequest<{ accounts?: unknown[]; data?: unknown[] }>(
    '/api/whatsapp/linked'
  );
  const linkedList = Array.isArray(linked.data?.accounts)
    ? linked.data.accounts
    : Array.isArray(linked.data?.data)
      ? linked.data.data
      : Array.isArray(linked.data)
        ? linked.data
        : [];
  return enforcePlanLimit({
    tenantId,
    limitKey: 'maxWhatsAppAccounts',
    currentCount: linkedList.length,
    resourceLabel: 'WhatsApp numbers',
  });
}

export const whatsflowRouter = Router();

// Public-safe config check (never exposes WHATSAPP_API_PIN)
whatsflowRouter.get('/config', async (_req, res) => {
  const cfg = await resolveWhatsFlowConfig();
  res.json({
    success: true,
    configured: cfg.configured,
    baseUrlConfigured: Boolean(cfg.baseUrl),
    pinConfigured: Boolean(cfg.apiPin),
    pinMasked: cfg.pinMasked,
    source: cfg.source,
    baseUrl: cfg.baseUrl ? cfg.baseUrl.replace(/\/\/[^@]+@/, '//') : '',
  });
});

// Save WhatsFlow Pro API credentials (stored server-side in PostgreSQL)
const updateConfigHandler = async (req: AuthedRequest, res: import('express').Response) => {
  const schema = z.object({
    baseUrl: z
      .string()
      .trim()
      .min(1, 'Enter the WhatsFlow Pro API Base URL.')
      .max(240)
      .refine((v) => /^https?:\/\//i.test(v), 'API Base URL must start with http:// or https://'),
    apiPin: z.string().trim().max(256).optional().default(''),
  });

  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid API credentials.',
    });
  }

  try {
    const existing = await resolveWhatsFlowConfig();
    if (!parsed.data.apiPin && !existing.apiPin) {
      return res.status(400).json({
        success: false,
        error: 'Enter your WhatsFlow Pro API PIN / Key.',
      });
    }

    const updated = await saveWhatsFlowConfig({
      baseUrl: parsed.data.baseUrl,
      apiPin: parsed.data.apiPin,
      updatedByEmail: req.auth?.email || '',
    });

    return res.json({
      success: true,
      configured: updated.configured,
      baseUrlConfigured: Boolean(updated.baseUrl),
      pinConfigured: Boolean(updated.apiPin),
      pinMasked: updated.pinMasked,
      source: updated.source,
      baseUrl: updated.baseUrl ? updated.baseUrl.replace(/\/\/[^@]+@/, '//') : '',
    });
  } catch (err) {
    console.error('Failed to save WhatsFlow Pro credentials:', err);
    return res.status(500).json({
      success: false,
      error: 'Failed to save API credentials.',
    });
  }
};

whatsflowRouter.put('/config', updateConfigHandler);
whatsflowRouter.post('/config', updateConfigHandler);

// 1. List linked accounts & sender codes
whatsflowRouter.get('/linked', async (req, res) => {
  const connectedOnly = req.query.connectedOnly === 'true' ? 'true' : undefined;
  const result = await whatsflowJsonRequest('/api/whatsapp/linked', {
    query: { connectedOnly },
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 2. Link a new WhatsApp account via QR Code
whatsflowRouter.post('/link/qr', async (req: AuthedRequest, res) => {
  const schema = z.object({
    sessionId: z.string().trim().max(64).optional(),
    forceFresh: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: 'Invalid QR link payload.' });
  }
  const planCheck = await checkWhatsAppLinkPlan(req.auth?.tenantId);
  if (!planCheck.ok) {
    return res.status(planCheck.status).json({ success: false, error: planCheck.error });
  }
  const result = await whatsflowJsonRequest('/api/whatsapp/link/qr', {
    method: 'POST',
    body: parsed.data,
    timeoutMs: 30_000,
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// Raw PNG QR proxy
whatsflowRouter.get('/qr/:sessionId', async (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  if (!sessionId) return res.status(400).json({ success: false, error: 'Missing sessionId.' });
  const result = await whatsflowQrPngRequest(sessionId);
  if (!result.ok || !result.buffer) {
    return res.status(result.status).json({ success: false, error: result.error });
  }
  res.setHeader('Content-Type', result.contentType || 'image/png');
  res.setHeader('Cache-Control', 'no-store');
  return res.send(result.buffer);
});

// 3. Link via 8-digit Phone Number Pairing Code
whatsflowRouter.post('/link/phone', async (req: AuthedRequest, res) => {
  const schema = z.object({
    phoneNumber: z.string().trim().min(6, 'Enter a valid phone number with country code.').max(24),
    countryCode: z.string().trim().max(6).optional(),
    sessionId: z.string().trim().max(64).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid phone pairing payload.',
    });
  }
  const planCheck = await checkWhatsAppLinkPlan(req.auth?.tenantId);
  if (!planCheck.ok) {
    return res.status(planCheck.status).json({ success: false, error: planCheck.error });
  }
  const result = await whatsflowJsonRequest('/api/whatsapp/link/phone', {
    method: 'POST',
    body: parsed.data,
    timeoutMs: 30_000,
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 4. Check all accounts / single account status
whatsflowRouter.get('/accounts', async (_req, res) => {
  const result = await whatsflowJsonRequest('/api/whatsapp/accounts');
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.get('/accounts/:sessionId', async (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  const result = await whatsflowJsonRequest(`/api/whatsapp/accounts/${encodeURIComponent(sessionId)}`);
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 5. Cancel unfinished pairing
whatsflowRouter.delete('/pairing/:sessionId', async (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  const result = await whatsflowJsonRequest(`/api/whatsapp/pairing/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 6. Reconnect / Disconnect / Permanently Delete an account
whatsflowRouter.post('/reconnect', async (req, res) => {
  const schema = z.object({ sessionId: z.string().trim().min(1).max(64) });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: 'sessionId is required.' });
  const result = await whatsflowJsonRequest('/api/whatsapp/reconnect', {
    method: 'POST',
    body: parsed.data,
    timeoutMs: 30_000,
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.post('/disconnect', async (req, res) => {
  const schema = z.object({
    sessionId: z.string().trim().min(1).max(64),
    logout: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: 'sessionId is required.' });
  const result = await whatsflowJsonRequest('/api/whatsapp/disconnect', {
    method: 'POST',
    body: parsed.data,
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.delete('/accounts/:sessionId', async (req, res) => {
  const sessionId = String(req.params.sessionId || '').trim();
  const result = await whatsflowJsonRequest(`/api/whatsapp/accounts/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 7. Global Random Send Toggle
whatsflowRouter.get('/random-send', async (_req, res) => {
  const result = await whatsflowJsonRequest('/api/whatsapp/random-send');
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.post('/random-send', async (req, res) => {
  const schema = z.object({ enabled: z.boolean().optional() });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: 'Invalid random-send payload.' });
  const result = await whatsflowJsonRequest('/api/whatsapp/random-send', {
    method: 'POST',
    body: parsed.data,
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 8. Send Text, Image, Video, Audio, or Document
whatsflowRouter.post('/messages/send', async (req, res) => {
  const schema = z.object({
    recipient: z.string().trim().min(6, 'Enter a valid recipient phone number.').max(32),
    messageType: z.enum(['text', 'image', 'video', 'audio', 'document']).default('text'),
    content: z.string().max(4000).optional().default(''),
    senderAccount: z.string().trim().max(64).optional(),
    randomSender: z.boolean().optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
    customFileName: z.string().trim().max(180).optional(),
    fileBase64: z.string().optional(),
    fileName: z.string().trim().max(180).optional(),
    mimeType: z.string().trim().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message || 'Invalid message payload.',
    });
  }

  const d = parsed.data;
  if (d.messageType !== 'text') {
    if (!d.fileBase64) {
      return res.status(400).json({ success: false, error: 'Attach a file for media/document messages.' });
    }
    const result = await whatsflowSendMediaRequest({
      recipient: d.recipient,
      messageType: d.messageType,
      content: d.content,
      customFileName: d.customFileName,
      senderAccount: d.senderAccount,
      randomSender: d.randomSender,
      idempotencyKey: d.idempotencyKey,
      fileBase64: d.fileBase64,
      fileName: d.fileName || 'attachment',
      mimeType: d.mimeType || 'application/octet-stream',
    });
    return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
  }

  if (!d.content.trim()) {
    return res.status(400).json({ success: false, error: 'Message text cannot be empty.' });
  }
  const result = await whatsflowJsonRequest('/api/messages/send', {
    method: 'POST',
    body: {
      recipient: d.recipient,
      messageType: 'text',
      content: d.content,
      ...(d.senderAccount ? { senderAccount: d.senderAccount } : {}),
      ...(d.randomSender ? { randomSender: true } : {}),
      ...(d.idempotencyKey ? { idempotencyKey: d.idempotencyKey } : {}),
    },
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

// 9. Conversations, History & Stats
whatsflowRouter.get('/messages/conversations', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const result = await whatsflowJsonRequest('/api/messages/conversations', {
    query: { search },
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.get('/messages/conversation/:recipient', async (req, res) => {
  const recipient = String(req.params.recipient || '').trim();
  const result = await whatsflowJsonRequest(`/api/messages/conversation/${encodeURIComponent(recipient)}`);
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.get('/messages/history', async (req, res) => {
  const result = await whatsflowJsonRequest('/api/messages/history', {
    query: {
      page: typeof req.query.page === 'string' ? req.query.page : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    },
  });
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});

whatsflowRouter.get('/stats', async (_req, res) => {
  const result = await whatsflowJsonRequest('/api/stats');
  return res.status(result.status).json(result.ok ? result.data : { success: false, error: result.error });
});
