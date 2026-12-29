import crypto from 'crypto';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const OTP_MAX_ATTEMPTS = 5;
const PROOF_PURPOSE = 'register_email_otp';

interface EmailOtpEntry {
  otpHash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  channel?: 'email' | 'whatsapp';
}

const otpStore = new Map<string, EmailOtpEntry>();

let fallbackSecret: Buffer | null = null;

function getOtpSecret(): Buffer {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret && envSecret !== 'CHANGE_ME_STRONG_RANDOM_SECRET') {
    return Buffer.from(envSecret, 'utf8');
  }
  if (!fallbackSecret) {
    fallbackSecret = crypto.randomBytes(32);
  }
  return fallbackSecret;
}

function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

function computeOtpHash(email: string, otp: string): string {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`reg-email-otp:${normalizeEmail(email)}:${otp}`)
    .digest('base64url');
}

function pruneExpired(now = Date.now()) {
  if (otpStore.size < 200) return;
  for (const [key, entry] of otpStore.entries()) {
    if (entry.expiresAt <= now) {
      otpStore.delete(key);
    }
  }
}

export function getTestModeStaticOtp(): string | null {
  const mode = (process.env.OTP_DELIVERY_MODE || 'test').trim().toLowerCase();
  if (mode === 'live') return null;
  const configured = (process.env.TEST_OTP_CODE || '123456').trim();
  return /^\d{6}$/.test(configured) ? configured : '123456';
}

export function createEmailOtpChallenge(
  rawEmail: string,
  options?: {
    enforceCooldown?: boolean;
    nowMs?: number;
    channel?: 'email' | 'whatsapp';
    fixedOtp?: string;
  }
): { ok: true; otp: string; expiresInSeconds: number } | { ok: false; retryAfterSeconds: number } {
  const email = normalizeEmail(rawEmail);
  const now = options?.nowMs ?? Date.now();
  const channel = options?.channel ?? 'email';
  pruneExpired(now);

  const existing = otpStore.get(email);
  const sameChannel = !existing?.channel || existing.channel === channel;
  if (
    options?.enforceCooldown !== false &&
    existing &&
    sameChannel &&
    existing.expiresAt > now &&
    now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS
  ) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000)
    );
    return { ok: false, retryAfterSeconds };
  }

  const otp =
    options?.fixedOtp && /^\d{6}$/.test(options.fixedOtp)
      ? options.fixedOtp
      : String(crypto.randomInt(100000, 1000000));
  otpStore.set(email, {
    otpHash: computeOtpHash(email, otp),
    expiresAt: now + OTP_TTL_MS,
    lastSentAt: now,
    attempts: 0,
    channel,
  });

  return {
    ok: true,
    otp,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
  };
}

export function clearEmailOtpChallenge(rawEmail: string): void {
  otpStore.delete(normalizeEmail(rawEmail));
}

export function verifyEmailOtpChallenge(
  rawEmail: string,
  rawOtp: string,
  options?: { nowMs?: number }
): { ok: true } | { ok: false; reason: 'missing' | 'expired' | 'locked' | 'invalid'; message: string } {
  const email = normalizeEmail(rawEmail);
  const otp = String(rawOtp || '').trim();
  const now = options?.nowMs ?? Date.now();

  const entry = otpStore.get(email);
  if (!entry) {
    return {
      ok: false,
      reason: 'missing',
      message: 'No active verification code found for this email. Please request a new code.',
    };
  }
  if (entry.expiresAt <= now) {
    otpStore.delete(email);
    return {
      ok: false,
      reason: 'expired',
      message: 'Your verification code has expired. Please request a new code.',
    };
  }
  if (entry.attempts >= OTP_MAX_ATTEMPTS) {
    otpStore.delete(email);
    return {
      ok: false,
      reason: 'locked',
      message: 'Too many invalid attempts. Please request a new verification code.',
    };
  }
  if (!/^\d{6}$/.test(otp)) {
    return {
      ok: false,
      reason: 'invalid',
      message: 'Enter the 6-digit verification code sent to your email.',
    };
  }

  const expectedHash = computeOtpHash(email, otp);
  const actualBuf = Buffer.from(entry.otpHash);
  const expectedBuf = Buffer.from(expectedHash);
  const matches = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!matches) {
    entry.attempts += 1;
    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(email);
      return {
        ok: false,
        reason: 'locked',
        message: 'Too many invalid attempts. Please request a new verification code.',
      };
    }
    const remaining = OTP_MAX_ATTEMPTS - entry.attempts;
    return {
      ok: false,
      reason: 'invalid',
      message: `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  otpStore.delete(email);
  return { ok: true };
}

interface EmailProofPayload {
  email: string;
  purpose: string;
  exp: number;
}

export function createRegistrationEmailProofToken(rawEmail: string, ttlSeconds = 1800): string {
  const payload: EmailProofPayload = {
    email: normalizeEmail(rawEmail),
    purpose: PROOF_PURPOSE,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOtpSecret())
    .update(`email-proof:${encoded}`)
    .digest('base64url');
  return `rce_${encoded}.${sig}`;
}

const WA_PROOF_PURPOSE = 'register_whatsapp_otp';

function normalizePhoneDigits(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

interface WhatsAppProofPayload {
  email: string;
  phone: string;
  purpose: string;
  exp: number;
}

export function createRegistrationWhatsAppProofToken(
  rawEmail: string,
  rawPhone: string,
  ttlSeconds = 1800
): string {
  const payload: WhatsAppProofPayload = {
    email: normalizeEmail(rawEmail),
    phone: normalizePhoneDigits(rawPhone),
    purpose: WA_PROOF_PURPOSE,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOtpSecret())
    .update(`wa-proof:${encoded}`)
    .digest('base64url');
  return `rcw_${encoded}.${sig}`;
}

export function verifyRegistrationWhatsAppProofToken(
  token: string,
  expectedEmail: string,
  expectedPhone: string
): boolean {
  if (!token || !token.startsWith('rcw_')) return false;
  const raw = token.slice(4);
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', getOtpSecret())
    .update(`wa-proof:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as WhatsAppProofPayload;
    return Boolean(
      parsed &&
        parsed.purpose === WA_PROOF_PURPOSE &&
        parsed.exp >= Math.floor(Date.now() / 1000) &&
        parsed.email === normalizeEmail(expectedEmail) &&
        parsed.phone === normalizePhoneDigits(expectedPhone)
    );
  } catch {
    return false;
  }
}

export function verifyRegistrationEmailProofToken(token: string, expectedEmail: string): boolean {
  if (!token || !token.startsWith('rce_')) return false;
  const raw = token.slice(4);
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', getOtpSecret())
    .update(`email-proof:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EmailProofPayload;
    return Boolean(
      parsed &&
        parsed.purpose === PROOF_PURPOSE &&
        parsed.exp >= Math.floor(Date.now() / 1000) &&
        parsed.email === normalizeEmail(expectedEmail)
    );
  } catch {
    return false;
  }
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildRegistrationOtpEmailContent(params: {
  fullName: string;
  otp: string;
  expiresMinutes?: number;
  brandName?: string;
}): { subject: string; text: string; html: string } {
  const brand = (params.brandName || 'RestoCraft').trim() || 'RestoCraft';
  const safeName = params.fullName.trim() || 'there';
  const expiresMinutes = params.expiresMinutes ?? 10;

  const subject = `${params.otp} is your ${brand} verification code`;
  const text = [
    `Hi ${safeName},`,
    '',
    `Your 6-digit verification code to create your ${brand} restaurant account is:`,
    '',
    params.otp,
    '',
    `This code expires in ${expiresMinutes} minutes. If you did not request this code, you can safely ignore this email.`,
    '',
    `— ${brand} Team`,
  ].join('\n');

  const html = `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #fafaf9; padding: 24px 12px; color: #1c1917;">
  <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border: 1px solid #e7e5e4; border-radius: 16px; padding: 28px 24px;">
    <div style="font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #b45309; margin-bottom: 12px;">
      ${escapeHtml(brand)}
    </div>
    <h1 style="font-size: 20px; font-weight: 700; margin: 0 0 8px 0; color: #1c1917;">
      Verify your email address
    </h1>
    <p style="font-size: 14px; line-height: 1.55; margin: 0 0 20px 0; color: #57534e;">
      Hi ${escapeHtml(safeName)}, use the 6-digit code below to finish creating your ${escapeHtml(brand)} account:
    </p>
    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 16px; text-align: center; margin-bottom: 20px;">
      <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.24em; color: #92400e;">
        ${escapeHtml(params.otp)}
      </span>
    </div>
    <p style="font-size: 13px; line-height: 1.5; margin: 0; color: #78716c;">
      This code expires in ${expiresMinutes} minutes. If you did not request this, you can safely ignore this email.
    </p>
  </div>
</div>`.trim();

  return { subject, text, html };
}
