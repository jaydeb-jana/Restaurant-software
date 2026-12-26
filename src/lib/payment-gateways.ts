import { validateWhatsAppGatewayUrl } from './whatsapp-account';

export type PaymentGatewayProvider = 'razorpay' | 'pay0';
export type DefaultPaymentGateway = 'none' | PaymentGatewayProvider;
export type RazorpayMode = 'test' | 'live';

export const DEFAULT_PAY0_BASE_URL = 'https://pro.pay0.shop';
export const RAZORPAY_DASHBOARD_KEYS_URL = 'https://dashboard.razorpay.com/app/keys';

export interface RazorpayPublicConfig {
  configured: boolean;
  enabled: boolean;
  mode: RazorpayMode;
  keyId: string;
  hasKeySecret: boolean;
  keySecretMasked: string;
  hasWebhookSecret: boolean;
  webhookSecretMasked: string;
  autoCapture: boolean;
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string;
  updatedAt: string | null;
}

export interface Pay0PublicConfig {
  configured: boolean;
  enabled: boolean;
  baseUrl: string;
  merchantLabel: string;
  redirectUrl: string;
  hasUserToken: boolean;
  userTokenMasked: string;
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string;
  updatedAt: string | null;
}

export interface PaymentGatewaysConfig {
  defaultProvider: DefaultPaymentGateway;
  razorpay: RazorpayPublicConfig;
  pay0: Pay0PublicConfig;
}

export interface PaymentGatewaySecrets {
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  pay0UserToken?: string;
}

export function maskGatewaySecret(secret: string | undefined | null): string {
  const clean = (secret || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

export function validateRazorpayKeyId(
  raw: string,
  mode: RazorpayMode
): { ok: boolean; keyId: string; warning?: string; error?: string } {
  const keyId = (raw || '').trim();
  if (!keyId) {
    return { ok: false, keyId: '', error: 'Enter your Razorpay Key ID.' };
  }
  if (!/^rzp_(test|live)_[A-Za-z0-9]{8,32}$/.test(keyId)) {
    return {
      ok: false,
      keyId,
      error: 'Enter a valid Razorpay Key ID (for example rzp_test_xxxxxxxx or rzp_live_xxxxxxxx).',
    };
  }
  const keyMode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
  if (keyMode !== mode) {
    return {
      ok: true,
      keyId,
      warning: `This Key ID is a ${keyMode.toUpperCase()} key, but mode is set to ${mode.toUpperCase()}.`,
    };
  }
  return { ok: true, keyId };
}

export function validateRazorpaySecret(raw: string): { ok: boolean; secret: string; error?: string } {
  const secret = (raw || '').trim();
  if (!secret) {
    return { ok: false, secret: '', error: 'Enter your Razorpay Key Secret.' };
  }
  if (secret.length < 10 || secret.length > 128) {
    return { ok: false, secret: '', error: 'Razorpay Key Secret looks invalid (10–128 characters).' };
  }
  if (/\s/.test(secret)) {
    return { ok: false, secret: '', error: 'Razorpay Key Secret cannot contain spaces.' };
  }
  return { ok: true, secret };
}

export function validatePay0BaseUrl(
  raw: string
): { ok: boolean; url: string; hostname?: string; error?: string } {
  const candidate = (raw || '').trim() || DEFAULT_PAY0_BASE_URL;
  const check = validateWhatsAppGatewayUrl(candidate);
  if (!check.ok) {
    return {
      ok: false,
      url: '',
      error: check.error || 'Enter a valid public Pay0 gateway URL (e.g. https://pro.pay0.shop).',
    };
  }
  return check;
}

export function validatePay0RedirectUrl(raw: string): { ok: boolean; url: string; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { ok: true, url: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      url: '',
      error: 'Enter a valid redirect URL starting with https:// (or leave blank for default).',
    };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, url: '', error: 'Redirect URL must use https:// or http://.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, url: '', error: 'Remove embedded credentials from the redirect URL.' };
  }
  return { ok: true, url: parsed.toString() };
}

export function validatePay0UserToken(raw: string): { ok: boolean; token: string; error?: string } {
  const token = (raw || '').trim();
  if (!token) {
    return { ok: false, token: '', error: 'Enter your Pay0 merchant user_token.' };
  }
  if (token.length < 8 || token.length > 256) {
    return { ok: false, token: '', error: 'Pay0 user_token must be between 8 and 256 characters.' };
  }
  if (/\s/.test(token)) {
    return { ok: false, token: '', error: 'Pay0 user_token cannot contain spaces.' };
  }
  return { ok: true, token };
}

export function buildDefaultRazorpayConfig(): RazorpayPublicConfig {
  return {
    configured: false,
    enabled: false,
    mode: 'test',
    keyId: '',
    hasKeySecret: false,
    keySecretMasked: '',
    hasWebhookSecret: false,
    webhookSecretMasked: '',
    autoCapture: true,
    lastTestedAt: null,
    lastTestStatus: null,
    lastTestMessage: '',
    updatedAt: null,
  };
}

export function buildDefaultPay0Config(): Pay0PublicConfig {
  return {
    configured: false,
    enabled: false,
    baseUrl: DEFAULT_PAY0_BASE_URL,
    merchantLabel: 'Instant UPI Pay',
    redirectUrl: '',
    hasUserToken: false,
    userTokenMasked: '',
    lastTestedAt: null,
    lastTestStatus: null,
    lastTestMessage: '',
    updatedAt: null,
  };
}

export function buildDefaultPaymentGatewaysConfig(): PaymentGatewaysConfig {
  return {
    defaultProvider: 'none',
    razorpay: buildDefaultRazorpayConfig(),
    pay0: buildDefaultPay0Config(),
  };
}

export function getPaymentGatewaySecrets(socialJson: unknown): PaymentGatewaySecrets {
  if (!socialJson || typeof socialJson !== 'object') return {};
  const raw = (socialJson as Record<string, unknown>).paymentGatewaySecrets;
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  return {
    razorpayKeySecret: typeof rec.razorpayKeySecret === 'string' ? rec.razorpayKeySecret.trim() : undefined,
    razorpayWebhookSecret:
      typeof rec.razorpayWebhookSecret === 'string' ? rec.razorpayWebhookSecret.trim() : undefined,
    pay0UserToken: typeof rec.pay0UserToken === 'string' ? rec.pay0UserToken.trim() : undefined,
  };
}

export function extractPaymentGatewaysFromSocialJson(socialJson: unknown): PaymentGatewaysConfig {
  const defaults = buildDefaultPaymentGatewaysConfig();
  if (!socialJson || typeof socialJson !== 'object') return defaults;

  const rawRoot = socialJson as Record<string, unknown>;
  const rawPg =
    rawRoot.paymentGateways && typeof rawRoot.paymentGateways === 'object'
      ? (rawRoot.paymentGateways as Record<string, unknown>)
      : {};
  const secrets = getPaymentGatewaySecrets(rawRoot);

  const rawRzp =
    rawPg.razorpay && typeof rawPg.razorpay === 'object'
      ? (rawPg.razorpay as Record<string, unknown>)
      : {};
  const rzpKeyId = typeof rawRzp.keyId === 'string' ? rawRzp.keyId.trim() : '';
  const rzpSecret = secrets.razorpayKeySecret || '';
  const rzpWebhookSecret = secrets.razorpayWebhookSecret || '';
  const rzpConfigured = Boolean(rzpKeyId && rzpSecret);
  const rzpMode: RazorpayMode = rawRzp.mode === 'live' ? 'live' : 'test';
  const rzpTestStatus =
    rawRzp.lastTestStatus === 'ok' || rawRzp.lastTestStatus === 'error'
      ? rawRzp.lastTestStatus
      : null;

  const razorpay: RazorpayPublicConfig = {
    configured: rzpConfigured,
    enabled: Boolean(rzpConfigured && rawRzp.enabled === true),
    mode: rzpMode,
    keyId: rzpKeyId,
    hasKeySecret: Boolean(rzpSecret),
    keySecretMasked: maskGatewaySecret(rzpSecret),
    hasWebhookSecret: Boolean(rzpWebhookSecret),
    webhookSecretMasked: maskGatewaySecret(rzpWebhookSecret),
    autoCapture: rawRzp.autoCapture !== false,
    lastTestedAt: typeof rawRzp.lastTestedAt === 'string' ? rawRzp.lastTestedAt : null,
    lastTestStatus: rzpTestStatus,
    lastTestMessage: typeof rawRzp.lastTestMessage === 'string' ? rawRzp.lastTestMessage : '',
    updatedAt: typeof rawRzp.updatedAt === 'string' ? rawRzp.updatedAt : null,
  };

  const rawPay0 =
    rawPg.pay0 && typeof rawPg.pay0 === 'object'
      ? (rawPg.pay0 as Record<string, unknown>)
      : {};
  const pay0Token = secrets.pay0UserToken || '';
  const pay0BaseUrl =
    typeof rawPay0.baseUrl === 'string' && rawPay0.baseUrl.trim()
      ? rawPay0.baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_PAY0_BASE_URL;
  const pay0Configured = Boolean(pay0BaseUrl && pay0Token);
  const pay0TestStatus =
    rawPay0.lastTestStatus === 'ok' || rawPay0.lastTestStatus === 'error'
      ? rawPay0.lastTestStatus
      : null;

  const pay0: Pay0PublicConfig = {
    configured: pay0Configured,
    enabled: Boolean(pay0Configured && rawPay0.enabled === true),
    baseUrl: pay0BaseUrl,
    merchantLabel:
      typeof rawPay0.merchantLabel === 'string' && rawPay0.merchantLabel.trim()
        ? rawPay0.merchantLabel.trim()
        : 'Instant UPI Pay',
    redirectUrl: typeof rawPay0.redirectUrl === 'string' ? rawPay0.redirectUrl.trim() : '',
    hasUserToken: Boolean(pay0Token),
    userTokenMasked: maskGatewaySecret(pay0Token),
    lastTestedAt: typeof rawPay0.lastTestedAt === 'string' ? rawPay0.lastTestedAt : null,
    lastTestStatus: pay0TestStatus,
    lastTestMessage: typeof rawPay0.lastTestMessage === 'string' ? rawPay0.lastTestMessage : '',
    updatedAt: typeof rawPay0.updatedAt === 'string' ? rawPay0.updatedAt : null,
  };

  let defaultProvider: DefaultPaymentGateway = 'none';
  if (rawPg.defaultProvider === 'razorpay' && razorpay.enabled) {
    defaultProvider = 'razorpay';
  } else if (rawPg.defaultProvider === 'pay0' && pay0.enabled) {
    defaultProvider = 'pay0';
  }

  return { defaultProvider, razorpay, pay0 };
}

export function countActivePaymentGateways(config?: PaymentGatewaysConfig | null): number {
  if (!config) return 0;
  let count = 0;
  if (config.razorpay?.enabled) count += 1;
  if (config.pay0?.enabled) count += 1;
  return count;
}

export function sanitizePaymentGatewayFields(socialJson: unknown): unknown {
  if (!socialJson || typeof socialJson !== 'object') return socialJson;
  const clone = { ...(socialJson as Record<string, unknown>) };
  delete clone.paymentGatewaySecrets;
  return clone;
}

export interface ActiveOnlineGatewayMeta {
  provider: DefaultPaymentGateway;
  label: string;
  subtitle: string;
  pay0BaseUrl: string;
  isConfigured: boolean;
  mode: 'preview';
}

/**
 * Resolves safe, non-secret public checkout metadata for the restaurant's
 * active online payment gateway (falling back cleanly to Online UPI preview
 * mode until real gateway credentials are connected).
 */
export function resolveActiveOnlineGateway(
  socialLinksOrConfig?: unknown
): ActiveOnlineGatewayMeta {
  const isAlreadyConfig =
    Boolean(socialLinksOrConfig) &&
    typeof socialLinksOrConfig === 'object' &&
    'defaultProvider' in (socialLinksOrConfig as Record<string, unknown>) &&
    'razorpay' in (socialLinksOrConfig as Record<string, unknown>);

  const config = isAlreadyConfig
    ? (socialLinksOrConfig as PaymentGatewaysConfig)
    : extractPaymentGatewaysFromSocialJson(socialLinksOrConfig);

  if (config.razorpay?.enabled) {
    return {
      provider: 'razorpay',
      label: 'Razorpay',
      subtitle: 'UPI, Cards, Wallets & Netbanking',
      pay0BaseUrl: DEFAULT_PAY0_BASE_URL,
      isConfigured: true,
      mode: 'preview',
    };
  }

  if (config.pay0?.enabled) {
    return {
      provider: 'pay0',
      label: config.pay0.merchantLabel || 'Instant UPI Pay',
      subtitle: 'PhonePe, GPay, Paytm & UPI QR',
      pay0BaseUrl: config.pay0.baseUrl || DEFAULT_PAY0_BASE_URL,
      isConfigured: true,
      mode: 'preview',
    };
  }

  return {
    provider: 'none',
    label: 'Online UPI',
    subtitle: 'UPI QR & Instant Confirmation',
    pay0BaseUrl: DEFAULT_PAY0_BASE_URL,
    isConfigured: false,
    mode: 'preview',
  };
}

export function mapGatewayMethodToPaymentMethod(method?: string | null): 'upi' | 'card' {
  const clean = (method || '').trim().toLowerCase();
  if (clean.includes('card')) return 'card';
  return 'upi';
}

