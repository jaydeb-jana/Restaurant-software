export const DEFAULT_ROOT_DOMAIN = 'arventaventures.online';
export const DEFAULT_PROTOCOL = 'https' as const;

export const RESERVED_SUBDOMAINS: readonly string[] = [
  'www',
  'api',
  'admin',
  'app',
  'mail',
  'payment',
  'dashboard',
  'support',
] as const;

const RESERVED_SUBDOMAIN_SET = new Set<string>(RESERVED_SUBDOMAINS);
const DNS_LABEL_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/;
const DOMAIN_HOST_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export type SubdomainProtocol = 'https' | 'http';

export interface SubdomainDomainConfig {
  rootDomain: string;
  protocol: SubdomainProtocol;
  mainSiteUrl: string;
}

export interface ShopSubdomainPublicRecord {
  id: number;
  tenantId: number | null;
  subdomain: string;
  displayName: string;
  photoUrl: string;
  coverImageUrl: string;
  description: string;
  offerings: string;
  address: string;
  contactPhone: string;
  businessHours: string;
  brandColor: string;
  subdomainUrl: string;
  createdAt: string;
}

export interface SubdomainBootstrapPayload {
  isSubdomain: boolean;
  found: boolean;
  subdomain: string;
  rootDomain: string;
  protocol: SubdomainProtocol;
  mainSiteUrl: string;
  shop: ShopSubdomainPublicRecord | null;
  linkedMenu?: Array<{
    id: number;
    name: string;
    description: string;
    priceInr: number;
    dietaryType: string;
    imageUrl: string;
    categoryName: string;
  }>;
  linkedQrToken?: string | null;
}

export function normalizeProtocol(raw?: string | null): SubdomainProtocol {
  const cleaned = (raw || '').trim().toLowerCase().replace(/:\/\/$/, '');
  return cleaned === 'http' ? 'http' : 'https';
}

export function normalizeRootDomain(raw?: string | null): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  if (cleaned && DOMAIN_HOST_REGEX.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_ROOT_DOMAIN;
}

export function buildDomainConfig(params?: {
  rootDomain?: string | null;
  protocol?: string | null;
}): SubdomainDomainConfig {
  const rootDomain = normalizeRootDomain(params?.rootDomain);
  const protocol = normalizeProtocol(params?.protocol);
  return {
    rootDomain,
    protocol,
    mainSiteUrl: `${protocol}://${rootDomain}`,
  };
}

/**
 * Sanitizes any user-entered shop name or slug into lowercase a-z, 0-9, and hyphens only.
 */
export function sanitizeSubdomainSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/, '');
}

/**
 * Live-typing sanitizer that preserves a single trailing hyphen while typing,
 * while strictly stripping invalid symbols, uppercase letters, and spaces.
 */
export function formatSubdomainInput(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 63);
}

export function isReservedSubdomain(slug: string): boolean {
  return RESERVED_SUBDOMAIN_SET.has((slug || '').trim().toLowerCase());
}

export function validateSubdomainSlug(raw: string): {
  ok: boolean;
  slug: string;
  reason?: 'empty' | 'too_short' | 'invalid_format' | 'reserved';
  error?: string;
} {
  const slug = sanitizeSubdomainSlug(raw);
  if (!slug) {
    return {
      ok: false,
      slug: '',
      reason: 'empty',
      error: 'Enter a shop subdomain name (letters, numbers, and hyphens only).',
    };
  }
  if (slug.length < 3) {
    return {
      ok: false,
      slug,
      reason: 'too_short',
      error: 'Subdomain must be at least 3 characters long.',
    };
  }
  if (!DNS_LABEL_REGEX.test(slug)) {
    return {
      ok: false,
      slug,
      reason: 'invalid_format',
      error: 'Use only lowercase letters (a-z), numbers (0-9), and hyphens (-) between characters.',
    };
  }
  if (isReservedSubdomain(slug)) {
    return {
      ok: false,
      slug,
      reason: 'reserved',
      error: `"${slug}" is a reserved system subdomain. Please choose a different shop name.`,
    };
  }
  return { ok: true, slug };
}

/**
 * STRICTLY builds the dedicated subdomain URL (`https://[shopname].arventaventures.online`)
 * used for QR code encoding and live sharing. Never produces a path under the main domain.
 */
export function buildShopSubdomainUrl(
  slug: string,
  options?: { protocol?: string | null; rootDomain?: string | null }
): string {
  const cleanSlug = sanitizeSubdomainSlug(slug);
  const { protocol, rootDomain } = buildDomainConfig(options);
  return `${protocol}://${cleanSlug}.${rootDomain}`;
}

/**
 * Extracts a single-level shop subdomain from an incoming HTTP Host / X-Forwarded-Host header.
 * Returns null for:
 *  - apex domain (arventaventures.online)
 *  - www subdomain (www.arventaventures.online)
 *  - bare localhost / 127.0.0.1 / preview hosts (*.run.app)
 *  - malformed or nested multi-level subdomains
 *
 * Also recognizes `<shop>.localhost` for local wildcard testing.
 */
export function extractSubdomainFromHost(
  rawHostHeader: string | string[] | undefined | null,
  rootDomainInput?: string | null
): string | null {
  if (!rawHostHeader) return null;
  const firstHeader = Array.isArray(rawHostHeader) ? rawHostHeader[0] : rawHostHeader;
  const primaryHost = (firstHeader || '').split(',')[0]?.trim().toLowerCase() || '';
  if (!primaryHost) return null;

  // Strip optional port number (ignore IPv6 bracketed literals safely)
  if (primaryHost.startsWith('[')) return null;
  const hostname = primaryHost.replace(/:\d+$/, '').replace(/\.$/, '');
  if (!hostname) return null;

  const rootDomain = normalizeRootDomain(rootDomainInput);

  // Main apex domain or www -> always serve normal main site
  if (hostname === rootDomain || hostname === `www.${rootDomain}`) {
    return null;
  }

  // Wildcard production subdomain: <shopname>.arventaventures.online
  const rootSuffix = `.${rootDomain}`;
  if (hostname.endsWith(rootSuffix)) {
    const label = hostname.slice(0, -rootSuffix.length);
    if (!label || label.includes('.')) return null;
    if (label === 'www') return null;
    if (!DNS_LABEL_REGEX.test(label)) return null;
    return label;
  }

  // Local development wildcard testing: <shopname>.localhost (e.g. chai-house.localhost:3000)
  // Ignore Tauri's internal desktop host (tauri.localhost).
  if (hostname.endsWith('.localhost')) {
    const label = hostname.slice(0, -'.localhost'.length);
    if (!label || label.includes('.')) return null;
    if (label === 'www' || label === 'tauri') return null;
    if (!DNS_LABEL_REGEX.test(label)) return null;
    return label;
  }

  return null;
}

export function normalizeShopContactPhone(raw: string): {
  ok: boolean;
  formatted: string;
  whatsappDigits: string;
  error?: string;
} {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: true, formatted: '', whatsappDigits: '' };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      ok: false,
      formatted: trimmed,
      whatsappDigits: '',
      error: 'Enter a valid Contact / WhatsApp number (7 to 15 digits).',
    };
  }
  const whatsappDigits =
    digits.length === 10
      ? `91${digits}`
      : digits.length === 11 && digits.startsWith('0')
      ? `91${digits.slice(1)}`
      : digits;
  return { ok: true, formatted: trimmed, whatsappDigits };
}

export function buildShopWhatsAppUrl(phone: string, shopName: string): string {
  const normalized = normalizeShopContactPhone(phone);
  const message = encodeURIComponent(`Hi ${shopName}, I found your shop online and would like to connect!`);
  if (normalized.ok && normalized.whatsappDigits) {
    return `https://wa.me/${normalized.whatsappDigits}?text=${message}`;
  }
  return '';
}

export function isValidShopPhotoUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 1_200_000) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  if (/^\/(?:src\/)?assets\/[A-Za-z0-9/_\-.]+$/.test(trimmed) && !trimmed.includes('..')) {
    return true;
  }
  return false;
}

export function escapeHtmlAttr(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function serializeForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
