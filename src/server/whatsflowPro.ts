export interface WhatsFlowConfig {
  baseUrl: string;
  apiPin: string;
  configured: boolean;
}

export function getWhatsFlowConfig(): WhatsFlowConfig {
  const baseUrl = (process.env.WHATSAPP_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const apiPin = (process.env.WHATSAPP_API_PIN || '').trim();
  return {
    baseUrl,
    apiPin,
    configured: Boolean(baseUrl && apiPin),
  };
}

export interface WhatsFlowResult<T = unknown> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

function buildAuthHeaders(apiPin: string, extra?: Record<string, string>): Record<string, string> {
  return {
    'x-api-pin': apiPin,
    Authorization: `Bearer ${apiPin}`,
    ...(extra || {}),
  };
}

export async function whatsflowJsonRequest<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE' | 'PUT';
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined>;
    timeoutMs?: number;
  } = {}
): Promise<WhatsFlowResult<T>> {
  const cfg = getWhatsFlowConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error:
        'WhatsFlow Pro API is not configured. Set WHATSAPP_API_BASE_URL and WHATSAPP_API_PIN in your server .env file.',
    };
  }

  const url = new URL(`${cfg.baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers = buildAuthHeaders(
    cfg.apiPin,
    options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined
  );

  let resp: Response;
  try {
    resp = await fetch(url.toString(), {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error:
        err instanceof Error
          ? `Unable to reach WhatsFlow Pro API (${err.message})`
          : 'Unable to reach WhatsFlow Pro API server.',
    };
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await resp.text().catch(() => '');
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: text.trim().slice(0, 240) || `WhatsFlow Pro API returned HTTP ${resp.status}`,
      };
    }
    return { ok: true, status: resp.status, data: text as unknown as T };
  }

  const json = (await resp.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      data: json,
      error:
        (typeof json?.error === 'string' && json.error) ||
        (typeof json?.message === 'string' && json.message) ||
        `WhatsFlow Pro API returned HTTP ${resp.status}`,
    };
  }

  return { ok: true, status: resp.status, data: json };
}

export async function whatsflowQrPngRequest(sessionId: string): Promise<{
  ok: boolean;
  status: number;
  buffer?: Buffer;
  contentType?: string;
  error?: string;
}> {
  const cfg = getWhatsFlowConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error: 'WHATSAPP_API_BASE_URL and WHATSAPP_API_PIN are not configured.',
    };
  }

  const url = `${cfg.baseUrl}/api/whatsapp/qr/${encodeURIComponent(sessionId)}?format=png`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: buildAuthHeaders(cfg.apiPin),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) {
      return { ok: false, status: resp.status, error: `QR image returned HTTP ${resp.status}` };
    }
    const arrayBuffer = await resp.arrayBuffer();
    return {
      ok: true,
      status: 200,
      buffer: Buffer.from(arrayBuffer),
      contentType: resp.headers.get('content-type') || 'image/png',
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Failed to fetch QR image.',
    };
  }
}

export async function whatsflowSendMediaRequest(params: {
  recipient: string;
  messageType: 'image' | 'video' | 'audio' | 'document';
  content?: string;
  customFileName?: string;
  senderAccount?: string;
  randomSender?: boolean;
  idempotencyKey?: string;
  fileBase64: string;
  fileName: string;
  mimeType: string;
}): Promise<WhatsFlowResult> {
  const cfg = getWhatsFlowConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error:
        'WhatsFlow Pro API is not configured. Set WHATSAPP_API_BASE_URL and WHATSAPP_API_PIN in your server .env file.',
    };
  }

  const cleanBase64 = params.fileBase64.includes(',')
    ? params.fileBase64.split(',').pop() || ''
    : params.fileBase64;
  const binary = Buffer.from(cleanBase64, 'base64');

  const form = new FormData();
  form.append('recipient', params.recipient);
  form.append('messageType', params.messageType);
  if (params.content) form.append('content', params.content);
  if (params.customFileName) form.append('customFileName', params.customFileName);
  if (params.senderAccount) form.append('senderAccount', params.senderAccount);
  if (params.randomSender) form.append('randomSender', 'true');
  if (params.idempotencyKey) form.append('idempotencyKey', params.idempotencyKey);

  const blob = new Blob([binary], { type: params.mimeType || 'application/octet-stream' });
  form.append('file', blob, params.fileName || 'attachment');

  let resp: Response;
  try {
    resp = await fetch(`${cfg.baseUrl}/api/messages/send`, {
      method: 'POST',
      headers: buildAuthHeaders(cfg.apiPin),
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error:
        err instanceof Error
          ? `Unable to reach WhatsFlow Pro API (${err.message})`
          : 'Unable to send media via WhatsFlow Pro API.',
    };
  }

  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      data: json,
      error:
        (typeof json.error === 'string' && json.error) ||
        (typeof json.message === 'string' && json.message) ||
        `WhatsFlow Pro API returned HTTP ${resp.status}`,
    };
  }
  return { ok: true, status: resp.status, data: json };
}
