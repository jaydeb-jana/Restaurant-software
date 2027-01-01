import { resolveWhatsFlowConfig, whatsflowJsonRequest } from '../whatsflowPro.ts';

export function normalizeWhatsAppRecipient(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  // Default 10-digit numbers to India (+91)
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildVerificationOtpWhatsAppText(params: {
  fullName?: string;
  otp: string;
  expiresMinutes?: number;
  brandName?: string;
  purpose: 'register' | 'forgot_password';
}): string {
  const brand = (params.brandName || 'RestoCraft').trim() || 'RestoCraft';
  const greeting = params.fullName?.trim() ? `Hi ${params.fullName.trim()},` : 'Hi,';
  const expiresMinutes = params.expiresMinutes ?? 10;
  const actionLine =
    params.purpose === 'forgot_password'
      ? `Your 6-digit password reset code for ${brand} is:`
      : `Your 6-digit verification code to create your ${brand} account is:`;

  return [
    greeting,
    '',
    actionLine,
    `*${params.otp}*`,
    '',
    `Valid for ${expiresMinutes} minutes. Do not share this code with anyone.`,
  ].join('\n');
}

export async function isWhatsFlowConfigured(): Promise<boolean> {
  const cfg = await resolveWhatsFlowConfig();
  return Boolean(cfg.configured);
}

export async function sendWhatsAppOtpMessage(params: {
  phone: string;
  otp: string;
  fullName?: string;
  brandName?: string;
  expiresMinutes?: number;
  purpose: 'register' | 'forgot_password';
}): Promise<
  | { ok: true }
  | { ok: false; status: number; error: string }
> {
  const recipient = normalizeWhatsAppRecipient(params.phone);
  if (!recipient) {
    return {
      ok: false,
      status: 400,
      error: 'Enter a valid 10-digit WhatsApp mobile number.',
    };
  }

  const cfg = await resolveWhatsFlowConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error:
        'WhatsApp gateway is not configured yet. Please connect WhatsFlow Pro in Admin → Connect, or verify with Email OTP.',
    };
  }

  const content = buildVerificationOtpWhatsAppText({
    fullName: params.fullName,
    otp: params.otp,
    brandName: params.brandName,
    expiresMinutes: params.expiresMinutes,
    purpose: params.purpose,
  });

  const sendAttempt = () =>
    whatsflowJsonRequest('/api/messages/send', {
      method: 'POST',
      timeoutMs: 25_000,
      body: {
        recipient,
        messageType: 'text',
        content,
        randomSender: true,
      },
    });

  let result = await sendAttempt();
  if (!result.ok && (result.status === 502 || result.status === 503 || result.status === 504)) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    result = await sendAttempt();
  }

  if (!result.ok) {
    console.error('WhatsApp OTP send failed:', result.status, result.error);
    if (result.status === 429) {
      return {
        ok: false,
        status: 429,
        error:
          'WhatsApp gateway is temporarily rate-limited. Please wait a few seconds and tap Resend code.',
      };
    }
    if (result.status === 502 || result.status === 503 || result.status === 504) {
      return {
        ok: false,
        status: 502,
        error:
          'WhatsApp gateway server is temporarily waking up or offline. Please tap Resend code in a moment.',
      };
    }
    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        status: 502,
        error:
          'WhatsApp gateway authentication failed. Please check the API PIN in Admin → Connect.',
      };
    }
    return {
      ok: false,
      status: 502,
      error:
        result.error ||
        'Could not deliver the WhatsApp OTP right now. Please tap Resend code to try again.',
    };
  }

  return { ok: true };
}
