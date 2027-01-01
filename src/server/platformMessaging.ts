import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformMessagingSettings } from '../db/schema.ts';

export interface PlatformMessagingPublicDto {
  inAppDelaySeconds: number;
  emailDelaySeconds: number;
  whatsappIntervalMinutes: number;
  whatsappTypingMode: 'auto' | 'manual';
  whatsappTypingSeconds: number;
  resendEnabled: boolean;
  resendHasApiKey: boolean;
  resendApiKeyMasked: string;
  resendFromEmail: string;
  resendFromName: string;
  resendReplyTo: string;
  resendLastTestAt: string | null;
  resendLastStatus: string;
  waEnabled: boolean;
  waProviderType: 'evolution' | 'custom_qr';
  waGatewayUrl: string;
  waHasApiKey: boolean;
  waApiKeyMasked: string;
  waInstanceName: string;
  waConnectionState: 'disconnected' | 'connecting' | 'open';
  waConnectedPhone: string;
  waLastCheckedAt: string | null;
  updatedAt: string;
}

function maskSecret(secret: string): string {
  const s = (secret || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••' + s.slice(-2);
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function validateExternalGatewayUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return { ok: false, error: 'Enter your third-party WhatsApp gateway API URL.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid http:// or https:// URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Gateway URL must use https:// or http://.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '169.254.169.254' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    return { ok: false, error: 'Private, loopback, or internal gateway hosts are not allowed.' };
  }
  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

export async function getPlatformMessagingSettingsRaw() {
  const [existing] = await db
    .select()
    .from(platformMessagingSettings)
    .where(eq(platformMessagingSettings.id, 1))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(platformMessagingSettings)
    .values({ id: 1 })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [refetched] = await db
    .select()
    .from(platformMessagingSettings)
    .where(eq(platformMessagingSettings.id, 1))
    .limit(1);
  return refetched;
}

export async function getPlatformMessagingSettingsPublic(): Promise<PlatformMessagingPublicDto> {
  const row = await getPlatformMessagingSettingsRaw();
  return {
    inAppDelaySeconds: row.inAppDelaySeconds,
    emailDelaySeconds: row.emailDelaySeconds,
    whatsappIntervalMinutes: row.whatsappIntervalMinutes,
    whatsappTypingMode: row.whatsappTypingMode === 'manual' ? 'manual' : 'auto',
    whatsappTypingSeconds: row.whatsappTypingSeconds,
    resendEnabled: row.resendEnabled,
    resendHasApiKey: Boolean(row.resendApiKey),
    resendApiKeyMasked: maskSecret(row.resendApiKey),
    resendFromEmail: row.resendFromEmail,
    resendFromName: row.resendFromName || 'RestoCraft',
    resendReplyTo: row.resendReplyTo,
    resendLastTestAt: row.resendLastTestAt ? row.resendLastTestAt.toISOString() : null,
    resendLastStatus: row.resendLastStatus,
    waEnabled: row.waEnabled,
    waProviderType: row.waProviderType === 'custom_qr' ? 'custom_qr' : 'evolution',
    waGatewayUrl: row.waGatewayUrl,
    waHasApiKey: Boolean(row.waGatewayApiKey),
    waApiKeyMasked: maskSecret(row.waGatewayApiKey),
    waInstanceName: row.waInstanceName || 'default',
    waConnectionState:
      row.waConnectionState === 'open' || row.waConnectionState === 'connecting'
        ? row.waConnectionState
        : 'disconnected',
    waConnectedPhone: row.waConnectedPhone,
    waLastCheckedAt: row.waLastCheckedAt ? row.waLastCheckedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Computes human-like WhatsApp typing simulation duration.
 * - Auto mode scales naturally with message length plus subtle random jitter.
 * - Manual mode uses admin's configured fixed seconds.
 */
export function computeHumanTypingDelayMs(
  messageText: string,
  mode: string,
  manualSeconds: number
): number {
  if (mode === 'manual') {
    const clamped = Math.max(0, Math.min(60, Number(manualSeconds) || 0));
    return clamped * 1000;
  }
  const len = Math.max(10, (messageText || '').trim().length);
  const perCharMs = 28 + Math.floor(Math.random() * 14); // ~28-42ms per char like a human typist
  const jitterMs = 600 + Math.floor(Math.random() * 1400);
  const raw = len * perCharMs + jitterMs;
  return Math.max(2500, Math.min(18000, raw));
}

export async function isResendEmailConfigured(): Promise<boolean> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const apiKey = (cfg.resendApiKey || process.env.RESEND_API_KEY || '').trim();
  const fromEmail = (cfg.resendFromEmail || process.env.RESEND_FROM_EMAIL || '').trim();
  return Boolean(apiKey && fromEmail && fromEmail.includes('@'));
}

export async function sendViaResend(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  override?: {
    apiKey?: string;
    fromEmail?: string;
    fromName?: string;
    replyTo?: string;
  };
}): Promise<{ ok: true; id?: string } | { ok: false; error: string }> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const apiKey = (
    params.override?.apiKey?.trim() ||
    cfg.resendApiKey ||
    process.env.RESEND_API_KEY ||
    ''
  ).trim();
  const fromEmail = (
    params.override?.fromEmail?.trim() ||
    cfg.resendFromEmail ||
    process.env.RESEND_FROM_EMAIL ||
    ''
  ).trim();
  const fromName = (
    params.override?.fromName?.trim() ??
    (cfg.resendFromName || process.env.RESEND_FROM_NAME || 'RestoCraft')
  ).trim();
  const replyTo = (params.override?.replyTo?.trim() ?? cfg.resendReplyTo ?? '').trim();

  if (!apiKey) {
    return { ok: false, error: 'Resend API key is not configured in Connect.' };
  }
  if (!fromEmail || !fromEmail.includes('@')) {
    return { ok: false, error: 'Enter a valid Resend From Email in Connect (e.g. noreply@yourdomain.com).' };
  }
  if (!params.to || !params.to.includes('@')) {
    return { ok: false, error: 'Recipient has no valid email address.' };
  }

  const safeFromName = fromName.replace(/[<>"\r\n]/g, '').trim();
  const fromHeader = safeFromName ? `${safeFromName} <${fromEmail}>` : fromEmail;

  const body: Record<string, unknown> = {
    from: fromHeader,
    to: [params.to.trim()],
    subject: params.subject,
    text: params.text,
  };
  if (params.html) {
    body.html = params.html;
  }
  if (replyTo && replyTo.includes('@')) {
    body.reply_to = replyTo;
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      let msg =
        (typeof data.message === 'string' && data.message) ||
        (typeof data.error === 'string' && data.error) ||
        `Resend API error (${resp.status})`;
      if (resp.status === 401 && !/invalid/i.test(msg)) {
        msg = 'Invalid Resend API key. Please check the key from resend.com/api-keys.';
      } else if (/not verified|verify a domain/i.test(msg)) {
        msg = `${msg} (Tip: verify your domain in Resend, or use onboarding@resend.dev to test to your own Resend email.)`;
      }
      return { ok: false, error: msg };
    }
    return { ok: true, id: typeof data.id === 'string' ? data.id : undefined };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Resend API.',
    };
  }
}

function normalizeWaPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

export async function fetchWhatsAppGatewayQr(): Promise<
  | { ok: true; state: 'open' | 'connecting' | 'disconnected'; qrDataUrl: string; pairingCode?: string; phone?: string }
  | { ok: false; error: string }
> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const check = validateExternalGatewayUrl(cfg.waGatewayUrl);
  if (!check.ok) return check;
  if (!cfg.waGatewayApiKey) {
    return { ok: false, error: 'Enter your WhatsApp gateway API key in Connect first.' };
  }

  const instance = encodeURIComponent((cfg.waInstanceName || 'default').trim());
  const headers: Record<string, string> = {
    apikey: cfg.waGatewayApiKey.trim(),
    Authorization: `Bearer ${cfg.waGatewayApiKey.trim()}`,
    'Content-Type': 'application/json',
  };

  try {
    const endpoint =
      cfg.waProviderType === 'custom_qr'
        ? `${check.url}/qr?instance=${instance}`
        : `${check.url}/instance/connect/${instance}`;

    const resp = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(15_000),
    });

    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      const msg =
        (typeof data.message === 'string' && data.message) ||
        (typeof data.error === 'string' && data.error) ||
        `Gateway returned HTTP ${resp.status}`;
      return { ok: false, error: msg };
    }

    const base64Raw =
      (typeof data.base64 === 'string' && data.base64) ||
      (typeof data.qr === 'string' && data.qr) ||
      (typeof data.qrcode === 'string' && data.qrcode) ||
      (data.qrcode && typeof (data.qrcode as Record<string, unknown>).base64 === 'string'
        ? String((data.qrcode as Record<string, unknown>).base64)
        : '');

    const qrDataUrl = base64Raw
      ? base64Raw.startsWith('data:image/')
        ? base64Raw
        : `data:image/png;base64,${base64Raw}`
      : '';

    const pairingCode = typeof data.pairingCode === 'string' ? data.pairingCode : undefined;
    const rawState = String(
      (data.instance && (data.instance as Record<string, unknown>).state) ||
        data.state ||
        (qrDataUrl ? 'connecting' : 'disconnected')
    ).toLowerCase();

    const state: 'open' | 'connecting' | 'disconnected' =
      rawState === 'open' || rawState === 'connected'
        ? 'open'
        : qrDataUrl || rawState === 'connecting' || rawState === 'qr'
        ? 'connecting'
        : 'disconnected';

    await db
      .update(platformMessagingSettings)
      .set({ waConnectionState: state, waLastCheckedAt: new Date(), updatedAt: new Date() })
      .where(eq(platformMessagingSettings.id, 1));

    return { ok: true, state, qrDataUrl, pairingCode };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach WhatsApp QR gateway API.',
    };
  }
}

export async function checkWhatsAppGatewayStatus(): Promise<
  | { ok: true; state: 'open' | 'connecting' | 'disconnected'; phone: string }
  | { ok: false; error: string }
> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const check = validateExternalGatewayUrl(cfg.waGatewayUrl);
  if (!check.ok) return check;
  if (!cfg.waGatewayApiKey) {
    return { ok: false, error: 'WhatsApp gateway API key is not configured.' };
  }

  const instance = encodeURIComponent((cfg.waInstanceName || 'default').trim());
  const endpoint =
    cfg.waProviderType === 'custom_qr'
      ? `${check.url}/status?instance=${instance}`
      : `${check.url}/instance/connectionState/${instance}`;

  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: cfg.waGatewayApiKey.trim(),
        Authorization: `Bearer ${cfg.waGatewayApiKey.trim()}`,
      },
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      return {
        ok: false,
        error:
          (typeof data.message === 'string' && data.message) ||
          `Gateway status check failed (${resp.status})`,
      };
    }

    const instObj = (data.instance || data) as Record<string, unknown>;
    const rawState = String(instObj.state || data.status || '').toLowerCase();
    const state: 'open' | 'connecting' | 'disconnected' =
      rawState === 'open' || rawState === 'connected'
        ? 'open'
        : rawState === 'connecting' || rawState === 'qr'
        ? 'connecting'
        : 'disconnected';

    const phone = String(instObj.phone || data.phone || cfg.waConnectedPhone || '').slice(0, 40);

    await db
      .update(platformMessagingSettings)
      .set({
        waConnectionState: state,
        waConnectedPhone: state === 'open' ? phone : '',
        waLastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(platformMessagingSettings.id, 1));

    return { ok: true, state, phone: state === 'open' ? phone : '' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach WhatsApp gateway API.',
    };
  }
}

export async function disconnectWhatsAppGateway(): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const check = validateExternalGatewayUrl(cfg.waGatewayUrl);
  if (check.ok && cfg.waGatewayApiKey) {
    const instance = encodeURIComponent((cfg.waInstanceName || 'default').trim());
    const endpoint =
      cfg.waProviderType === 'custom_qr'
        ? `${check.url}/logout?instance=${instance}`
        : `${check.url}/instance/logout/${instance}`;
    await fetch(endpoint, {
      method: cfg.waProviderType === 'custom_qr' ? 'POST' : 'DELETE',
      headers: {
        apikey: cfg.waGatewayApiKey.trim(),
        Authorization: `Bearer ${cfg.waGatewayApiKey.trim()}`,
      },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  }
  await db
    .update(platformMessagingSettings)
    .set({
      waConnectionState: 'disconnected',
      waConnectedPhone: '',
      waLastCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(platformMessagingSettings.id, 1));
  return { ok: true };
}

export async function sendViaWhatsAppGateway(params: {
  phone: string;
  text: string;
}): Promise<{ ok: true; typingMs: number } | { ok: false; error: string }> {
  const cfg = await getPlatformMessagingSettingsRaw();
  const check = validateExternalGatewayUrl(cfg.waGatewayUrl);
  if (!check.ok) return check;
  if (!cfg.waGatewayApiKey) {
    return { ok: false, error: 'WhatsApp gateway API key is not configured.' };
  }
  const normalizedPhone = normalizeWaPhone(params.phone);
  if (!normalizedPhone) {
    return { ok: false, error: 'Recipient has no valid 10-digit mobile number.' };
  }

  const typingMs = computeHumanTypingDelayMs(
    params.text,
    cfg.whatsappTypingMode,
    cfg.whatsappTypingSeconds
  );
  const instance = encodeURIComponent((cfg.waInstanceName || 'default').trim());
  const endpoint =
    cfg.waProviderType === 'custom_qr'
      ? `${check.url}/send-message`
      : `${check.url}/message/sendText/${instance}`;

  const payload =
    cfg.waProviderType === 'custom_qr'
      ? {
          instance: cfg.waInstanceName || 'default',
          phone: normalizedPhone,
          message: params.text,
          typingDelayMs: typingMs,
        }
      : {
          number: normalizedPhone,
          text: params.text,
          delay: typingMs,
          presence: 'composing',
        };

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: cfg.waGatewayApiKey.trim(),
        Authorization: `Bearer ${cfg.waGatewayApiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(Math.max(15_000, typingMs + 10_000)),
    });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      return {
        ok: false,
        error:
          (typeof data.message === 'string' && data.message) ||
          (typeof data.error === 'string' && data.error) ||
          `WhatsApp gateway error (${resp.status})`,
      };
    }
    return { ok: true, typingMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to send via WhatsApp gateway.',
    };
  }
}
