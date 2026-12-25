export type WhatsAppConnectionMode = 'official_api' | 'qr_gateway';

export type WhatsAppQrSlotNumber = 1 | 2;

export type WhatsAppQrConnectionStatus = 'disconnected' | 'qr_pending' | 'connected' | 'error';

export const MAX_QR_LINKED_ACCOUNTS = 2;

export const DEFAULT_WHATSAPP_GATEWAY_REPO_URL = 'https://github.com/WhiskeySockets/Baileys';

export type WhatsAppAutomationKey =
  | 'orderPlaced'
  | 'orderAccepted'
  | 'orderPreparing'
  | 'orderReady'
  | 'orderOutForDelivery'
  | 'orderCompletedBill'
  | 'orderCancelled'
  | 'paymentReceived'
  | 'reservationConfirmed'
  | 'reservationReminder'
  | 'guestCallAlert'
  | 'tableCleaningAlert'
  | 'websiteChatButton'
  | 'menuLinkSharing'
  | 'reviewFeedbackRequest';

export type WhatsAppAutomationGroup =
  | 'Orders'
  | 'Payments & Booking'
  | 'Floor & Staff Alerts'
  | 'Storefront & Sharing';

export interface WhatsAppAutomationDefinition {
  key: WhatsAppAutomationKey;
  group: WhatsAppAutomationGroup;
  label: string;
  description: string;
  defaultEnabled: boolean;
}

export const WHATSAPP_AUTOMATION_DEFINITIONS: readonly WhatsAppAutomationDefinition[] = [
  {
    key: 'orderPlaced',
    group: 'Orders',
    label: 'New Order Placed',
    description: 'Send a confirmation message with order number and summary when an order is created.',
    defaultEnabled: true,
  },
  {
    key: 'orderAccepted',
    group: 'Orders',
    label: 'Order Accepted',
    description: 'Notify the guest once the restaurant approves and accepts the order.',
    defaultEnabled: true,
  },
  {
    key: 'orderPreparing',
    group: 'Orders',
    label: 'Order Preparing',
    description: 'Let guests know the kitchen has started preparing their dishes.',
    defaultEnabled: false,
  },
  {
    key: 'orderReady',
    group: 'Orders',
    label: 'Order Ready for Pickup',
    description: 'Alert takeaway and counter guests as soon as their order is freshly packed.',
    defaultEnabled: true,
  },
  {
    key: 'orderOutForDelivery',
    group: 'Orders',
    label: 'Out for Delivery',
    description: 'Send a dispatch message when a delivery order leaves the outlet.',
    defaultEnabled: true,
  },
  {
    key: 'orderCompletedBill',
    group: 'Orders',
    label: 'Order Completed & Digital Bill',
    description: 'Send the thank-you summary and invoice details when an order finishes.',
    defaultEnabled: true,
  },
  {
    key: 'orderCancelled',
    group: 'Orders',
    label: 'Order Cancelled',
    description: 'Inform the guest if an order is cancelled along with any update note.',
    defaultEnabled: true,
  },
  {
    key: 'paymentReceived',
    group: 'Payments & Booking',
    label: 'Payment Received Receipt',
    description: 'Share instant payment confirmation after cash, card, or UPI settlement.',
    defaultEnabled: true,
  },
  {
    key: 'reservationConfirmed',
    group: 'Payments & Booking',
    label: 'Table Reservation Confirmed',
    description: 'Confirm guest name, table count, date, and arrival time on WhatsApp.',
    defaultEnabled: true,
  },
  {
    key: 'reservationReminder',
    group: 'Payments & Booking',
    label: 'Reservation Reminder',
    description: 'Send a friendly reminder ahead of an upcoming reserved dining slot.',
    defaultEnabled: false,
  },
  {
    key: 'guestCallAlert',
    group: 'Floor & Staff Alerts',
    label: 'Customer Call Alert',
    description: 'Notify staff on WhatsApp when a diner requests help from a table QR.',
    defaultEnabled: false,
  },
  {
    key: 'tableCleaningAlert',
    group: 'Floor & Staff Alerts',
    label: 'Table Cleaning Alert',
    description: 'Notify floor staff when a table is vacated and needs quick turnover.',
    defaultEnabled: false,
  },
  {
    key: 'websiteChatButton',
    group: 'Storefront & Sharing',
    label: 'Public Website Chat Button',
    description: 'Show your WhatsApp chat shortcut on your /shop website and contact page.',
    defaultEnabled: true,
  },
  {
    key: 'menuLinkSharing',
    group: 'Storefront & Sharing',
    label: 'Digital Menu Link Sharing',
    description: 'Allow one-tap sharing of your /shop menu link via WhatsApp messages.',
    defaultEnabled: true,
  },
  {
    key: 'reviewFeedbackRequest',
    group: 'Storefront & Sharing',
    label: 'Post-Meal Review Request',
    description: 'Send a polite feedback request after guests complete their meal.',
    defaultEnabled: false,
  },
] as const;

export const WHATSAPP_AUTOMATION_GROUPS: readonly WhatsAppAutomationGroup[] = [
  'Orders',
  'Payments & Booking',
  'Floor & Staff Alerts',
  'Storefront & Sharing',
] as const;

export type WhatsAppAutomationsMap = Record<WhatsAppAutomationKey, boolean>;

export function buildDefaultWhatsAppAutomations(): WhatsAppAutomationsMap {
  const map = {} as WhatsAppAutomationsMap;
  for (const def of WHATSAPP_AUTOMATION_DEFINITIONS) {
    map[def.key] = def.defaultEnabled;
  }
  return map;
}

export interface WhatsAppOfficialApiConfig {
  enabled: boolean;
  phoneNumberId: string;
  wabaId: string;
  displayNumber: string;
  hasAccessToken: boolean;
  accessTokenMasked: string;
  hasWebhookVerifyToken: boolean;
  webhookVerifyTokenMasked: string;
  updatedAt: string | null;
}

export interface WhatsAppQrGatewayConfig {
  configured: boolean;
  gatewayUrl: string;
  hasPin: boolean;
  pinMasked: string;
  updatedAt: string | null;
}

export interface WhatsAppQrLinkedAccount {
  slot: WhatsAppQrSlotNumber;
  label: string;
  status: WhatsAppQrConnectionStatus;
  phoneNumber: string;
  displayName: string;
  connectedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string;
}

export interface WhatsAppAccountConfig {
  connected: boolean;
  countryCode: string;
  phoneNumber: string;
  e164Digits: string;
  displayNumber: string;
  businessName: string;
  greetingMessage: string;
  showOnWebsite: boolean;
  enableOrderUpdates: boolean;
  enableTableBooking: boolean;
  enableMenuSharing: boolean;
  linkedAt: string | null;
  updatedAt: string | null;
  connectionMode?: WhatsAppConnectionMode;
  officialApi?: WhatsAppOfficialApiConfig;
  qrGateway?: WhatsAppQrGatewayConfig;
  qrAccounts?: WhatsAppQrLinkedAccount[];
  automations?: WhatsAppAutomationsMap;
}

export interface WhatsAppCountryOption {
  code: string;
  label: string;
  shortLabel: string;
}

export const WHATSAPP_COUNTRY_CODES: readonly WhatsAppCountryOption[] = [
  { code: '91', label: 'India (+91)', shortLabel: '+91 (IN)' },
  { code: '880', label: 'Bangladesh (+880)', shortLabel: '+880 (BD)' },
  { code: '92', label: 'Pakistan (+92)', shortLabel: '+92 (PK)' },
  { code: '971', label: 'UAE (+971)', shortLabel: '+971 (AE)' },
  { code: '1', label: 'United States / Canada (+1)', shortLabel: '+1 (US/CA)' },
  { code: '44', label: 'United Kingdom (+44)', shortLabel: '+44 (UK)' },
  { code: '65', label: 'Singapore (+65)', shortLabel: '+65 (SG)' },
  { code: '61', label: 'Australia (+61)', shortLabel: '+61 (AU)' },
  { code: '966', label: 'Saudi Arabia (+966)', shortLabel: '+966 (SA)' },
  { code: '977', label: 'Nepal (+977)', shortLabel: '+977 (NP)' },
  { code: '94', label: 'Sri Lanka (+94)', shortLabel: '+94 (LK)' },
] as const;

export const DEFAULT_COUNTRY_CODE = '91';

export function buildDefaultWhatsAppGreeting(restaurantName: string): string {
  const cleanName = (restaurantName || 'our restaurant').trim() || 'our restaurant';
  return `Hello ${cleanName}! I would like to view the menu or place an inquiry.`;
}

export function maskSecret(raw: unknown, visibleTail = 4): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= visibleTail) {
    return '•'.repeat(trimmed.length);
  }
  return `••••${trimmed.slice(-visibleTail)}`;
}

export function validateGatewayPin(raw: string): { ok: boolean; pin: string; error?: string } {
  const cleaned = (raw || '').trim();
  if (!/^\d{6}$/.test(cleaned)) {
    return {
      ok: false,
      pin: '',
      error: 'Enter an exact 6-digit numeric PIN (digits 0-9 only).',
    };
  }
  return { ok: true, pin: cleaned };
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = (ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (clean.startsWith('::ffff:')) {
    const v4Part = clean.slice('::ffff:'.length);
    return isPrivateOrReservedIp(v4Part);
  }

  // IPv6 loopback / unspecified / unique-local / link-local / multicast
  if (clean.includes(':')) {
    if (clean === '::1' || clean === '::') return true;
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(clean)) return true;
    return false;
  }

  const o = parseIpv4Octets(clean);
  if (!o) return false;
  const [a, b] = o;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function validateWhatsAppGatewayUrl(
  raw: string
): { ok: boolean; url: string; hostname?: string; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, url: '', error: 'Enter your hosted WhatsApp gateway URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      url: '',
      error: 'Enter a valid full URL starting with https:// (for example https://wa.yourdomain.com).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, url: '', error: 'Gateway URL must use https:// or http://.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, url: '', error: 'Remove embedded usernames or passwords from the URL.' };
  }

  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, url: '', error: 'Gateway URL must include a valid domain name.' };
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return {
      ok: false,
      url: '',
      error: 'Local or internal hostnames are not allowed. Use your publicly reachable server URL.',
    };
  }

  if (parseIpv4Octets(host) || host.includes(':')) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        url: '',
        error: 'Private, loopback, or metadata IP addresses are blocked for security.',
      };
    }
  }

  // Normalize away trailing slash, query, and hash so joining API paths is clean
  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const cleanUrl = `${parsed.protocol}//${parsed.host}${normalizedPath}`;
  return { ok: true, url: cleanUrl, hostname: host };
}

export function buildDefaultQrAccounts(): WhatsAppQrLinkedAccount[] {
  return [
    {
      slot: 1,
      label: 'Primary WhatsApp',
      status: 'disconnected',
      phoneNumber: '',
      displayName: '',
      connectedAt: null,
      lastCheckedAt: null,
      lastError: '',
    },
    {
      slot: 2,
      label: 'Secondary WhatsApp',
      status: 'disconnected',
      phoneNumber: '',
      displayName: '',
      connectedAt: null,
      lastCheckedAt: null,
      lastError: '',
    },
  ];
}

export function normalizeQrAccountsList(raw: unknown): WhatsAppQrLinkedAccount[] {
  const defaults = buildDefaultQrAccounts();
  if (!Array.isArray(raw)) return defaults;

  const validStatuses = new Set<WhatsAppQrConnectionStatus>([
    'disconnected',
    'qr_pending',
    'connected',
    'error',
  ]);

  const bySlot = new Map<WhatsAppQrSlotNumber, WhatsAppQrLinkedAccount>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const slotNum = Number(rec.slot);
    if (slotNum !== 1 && slotNum !== 2) continue;
    const slot = slotNum as WhatsAppQrSlotNumber;
    if (bySlot.has(slot)) continue;
    const rawStatus = typeof rec.status === 'string' ? (rec.status as WhatsAppQrConnectionStatus) : 'disconnected';
    bySlot.set(slot, {
      slot,
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim().slice(0, 40)
          : slot === 1
          ? 'Primary WhatsApp'
          : 'Secondary WhatsApp',
      status: validStatuses.has(rawStatus) ? rawStatus : 'disconnected',
      phoneNumber: typeof rec.phoneNumber === 'string' ? rec.phoneNumber.trim().slice(0, 32) : '',
      displayName: typeof rec.displayName === 'string' ? rec.displayName.trim().slice(0, 64) : '',
      connectedAt: typeof rec.connectedAt === 'string' ? rec.connectedAt : null,
      lastCheckedAt: typeof rec.lastCheckedAt === 'string' ? rec.lastCheckedAt : null,
      lastError: typeof rec.lastError === 'string' ? rec.lastError.trim().slice(0, 240) : '',
    });
    if (bySlot.size >= MAX_QR_LINKED_ACCOUNTS) break;
  }

  return defaults.map((def) => bySlot.get(def.slot) || def);
}

export function normalizeWhatsAppAutomations(
  raw: unknown,
  legacy?: {
    showOnWebsite?: boolean;
    enableOrderUpdates?: boolean;
    enableTableBooking?: boolean;
    enableMenuSharing?: boolean;
  }
): WhatsAppAutomationsMap {
  const result = buildDefaultWhatsAppAutomations();

  if (legacy) {
    if (typeof legacy.showOnWebsite === 'boolean') result.websiteChatButton = legacy.showOnWebsite;
    if (typeof legacy.enableOrderUpdates === 'boolean') {
      result.orderPlaced = legacy.enableOrderUpdates;
      result.orderAccepted = legacy.enableOrderUpdates;
      result.orderReady = legacy.enableOrderUpdates;
      result.orderOutForDelivery = legacy.enableOrderUpdates;
      result.orderCompletedBill = legacy.enableOrderUpdates;
      result.orderCancelled = legacy.enableOrderUpdates;
    }
    if (typeof legacy.enableTableBooking === 'boolean') {
      result.reservationConfirmed = legacy.enableTableBooking;
    }
    if (typeof legacy.enableMenuSharing === 'boolean') {
      result.menuLinkSharing = legacy.enableMenuSharing;
    }
  }

  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const def of WHATSAPP_AUTOMATION_DEFINITIONS) {
      if (typeof rec[def.key] === 'boolean') {
        result[def.key] = rec[def.key] as boolean;
      }
    }
  }

  return result;
}

export function syncLegacyFlagsFromAutomations(automations: WhatsAppAutomationsMap) {
  return {
    showOnWebsite: Boolean(automations.websiteChatButton),
    enableOrderUpdates: Boolean(
      automations.orderPlaced ||
        automations.orderAccepted ||
        automations.orderReady ||
        automations.orderOutForDelivery ||
        automations.orderCompletedBill ||
        automations.orderCancelled
    ),
    enableTableBooking: Boolean(automations.reservationConfirmed || automations.reservationReminder),
    enableMenuSharing: Boolean(automations.menuLinkSharing),
  };
}

export function formatWhatsAppDisplayNumber(countryCode: string, localNumber: string): string {
  const cc = (countryCode || '').replace(/\D/g, '');
  const local = (localNumber || '').replace(/\D/g, '');
  if (!local) return '';
  if (cc === '91' && local.length === 10) {
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  if (cc === '880' && local.length === 10) {
    return `+880 ${local.slice(0, 4)}-${local.slice(4)}`;
  }
  if (cc === '92' && local.length === 10) {
    return `+92 ${local.slice(0, 3)} ${local.slice(3)}`;
  }
  if (cc === '1' && local.length === 10) {
    return `+1 (${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  }
  if (cc) {
    return `+${cc} ${local}`;
  }
  return `+${local}`;
}

export interface NormalizedWhatsAppPhone {
  ok: boolean;
  countryCode: string;
  localNumber: string;
  e164Digits: string;
  displayNumber: string;
  error?: string;
}

export function normalizeWhatsAppInput(params: {
  countryCode?: string;
  phoneNumber: string;
}): NormalizedWhatsAppPhone {
  const rawCountry = (params.countryCode || DEFAULT_COUNTRY_CODE).replace(/\D/g, '');
  const countryCode = rawCountry.length >= 1 && rawCountry.length <= 4 ? rawCountry : DEFAULT_COUNTRY_CODE;
  const trimmedPhone = (params.phoneNumber || '').trim();
  const rawDigits = trimmedPhone.replace(/\D/g, '');

  if (!rawDigits) {
    return {
      ok: false,
      countryCode,
      localNumber: '',
      e164Digits: '',
      displayNumber: '',
      error: 'Enter your WhatsApp phone number to link your account.',
    };
  }

  let localDigits = rawDigits;

  // Strip duplicate country code if user pasted full international format like +91 9876543210
  if (trimmedPhone.startsWith('+') || trimmedPhone.startsWith('00')) {
    const withoutIntlPrefix = rawDigits.replace(/^00/, '');
    if (
      withoutIntlPrefix.startsWith(countryCode) &&
      withoutIntlPrefix.length - countryCode.length >= 7
    ) {
      localDigits = withoutIntlPrefix.slice(countryCode.length);
    } else {
      localDigits = withoutIntlPrefix;
    }
  } else if (
    localDigits.startsWith(countryCode) &&
    localDigits.length >= countryCode.length + 9 &&
    localDigits.length <= 15
  ) {
    localDigits = localDigits.slice(countryCode.length);
  }

  // Strip trunk leading zero (e.g. 09876543210 or 01712345678)
  if (localDigits.startsWith('0') && localDigits.length >= 8) {
    localDigits = localDigits.replace(/^0+/, '');
  }

  if (localDigits.length < 6 || localDigits.length > 14) {
    return {
      ok: false,
      countryCode,
      localNumber: localDigits,
      e164Digits: '',
      displayNumber: '',
      error: 'Enter a valid WhatsApp phone number (7 to 15 digits including country code).',
    };
  }

  const e164Digits = `${countryCode}${localDigits}`;
  if (e164Digits.length < 7 || e164Digits.length > 15) {
    return {
      ok: false,
      countryCode,
      localNumber: localDigits,
      e164Digits: '',
      displayNumber: '',
      error: 'WhatsApp number must be between 7 and 15 digits with country code.',
    };
  }

  return {
    ok: true,
    countryCode,
    localNumber: localDigits,
    e164Digits,
    displayNumber: formatWhatsAppDisplayNumber(countryCode, localDigits),
  };
}

export function buildWhatsAppChatUrl(e164Digits: string, message?: string): string {
  const digits = (e164Digits || '').replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  const cleanMsg = (message || '').trim();
  if (!cleanMsg) {
    return `https://wa.me/${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(cleanMsg)}`;
}

export function parseLegacyWhatsAppString(raw: string): {
  countryCode: string;
  phoneNumber: string;
  e164Digits: string;
  displayNumber: string;
} | null {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;

  const sortedCodes = [...WHATSAPP_COUNTRY_CODES]
    .map((c) => c.code)
    .sort((a, b) => b.length - a.length);

  for (const code of sortedCodes) {
    if (digits.startsWith(code) && digits.length - code.length >= 7) {
      const local = digits.slice(code.length);
      return {
        countryCode: code,
        phoneNumber: local,
        e164Digits: digits,
        displayNumber: formatWhatsAppDisplayNumber(code, local),
      };
    }
  }

  const normalized = normalizeWhatsAppInput({
    countryCode: DEFAULT_COUNTRY_CODE,
    phoneNumber: digits,
  });
  if (!normalized.ok) return null;
  return {
    countryCode: normalized.countryCode,
    phoneNumber: normalized.localNumber,
    e164Digits: normalized.e164Digits,
    displayNumber: normalized.displayNumber,
  };
}

function buildOfficialApiPublicConfig(
  rawOfficial: Record<string, unknown> | null,
  rawSecrets: Record<string, unknown> | null
): WhatsAppOfficialApiConfig {
  const tokenSecret =
    typeof rawSecrets?.officialAccessToken === 'string' ? rawSecrets.officialAccessToken : '';
  const webhookSecret =
    typeof rawSecrets?.officialWebhookVerifyToken === 'string'
      ? rawSecrets.officialWebhookVerifyToken
      : '';
  const phoneNumberId =
    typeof rawOfficial?.phoneNumberId === 'string' ? rawOfficial.phoneNumberId.trim() : '';
  const wabaId = typeof rawOfficial?.wabaId === 'string' ? rawOfficial.wabaId.trim() : '';
  const displayNumber =
    typeof rawOfficial?.displayNumber === 'string' ? rawOfficial.displayNumber.trim() : '';
  const hasAccessToken = Boolean(tokenSecret || rawOfficial?.hasAccessToken);
  const accessTokenMasked = tokenSecret
    ? maskSecret(tokenSecret, 4)
    : typeof rawOfficial?.accessTokenMasked === 'string'
    ? rawOfficial.accessTokenMasked
    : '';
  const hasWebhookVerifyToken = Boolean(webhookSecret || rawOfficial?.hasWebhookVerifyToken);
  const webhookVerifyTokenMasked = webhookSecret
    ? maskSecret(webhookSecret, 4)
    : typeof rawOfficial?.webhookVerifyTokenMasked === 'string'
    ? rawOfficial.webhookVerifyTokenMasked
    : '';

  return {
    enabled: Boolean(rawOfficial?.enabled && phoneNumberId && hasAccessToken),
    phoneNumberId,
    wabaId,
    displayNumber,
    hasAccessToken,
    accessTokenMasked,
    hasWebhookVerifyToken,
    webhookVerifyTokenMasked,
    updatedAt: typeof rawOfficial?.updatedAt === 'string' ? rawOfficial.updatedAt : null,
  };
}

function buildQrGatewayPublicConfig(
  rawGateway: Record<string, unknown> | null,
  rawSecrets: Record<string, unknown> | null
): WhatsAppQrGatewayConfig {
  const gatewayUrl =
    typeof rawGateway?.gatewayUrl === 'string' ? rawGateway.gatewayUrl.trim() : '';
  const pinSecret =
    typeof rawSecrets?.qrGatewayPin === 'string' ? rawSecrets.qrGatewayPin : '';
  const hasPin = Boolean(pinSecret || rawGateway?.hasPin);
  const pinMasked = pinSecret
    ? maskSecret(pinSecret, 2)
    : typeof rawGateway?.pinMasked === 'string'
    ? rawGateway.pinMasked
    : '';
  return {
    configured: Boolean(gatewayUrl && hasPin),
    gatewayUrl,
    hasPin,
    pinMasked,
    updatedAt: typeof rawGateway?.updatedAt === 'string' ? rawGateway.updatedAt : null,
  };
}

export function extractWhatsAppAccountFromSocialJson(
  socialJson: unknown,
  restaurantName: string
): WhatsAppAccountConfig {
  const rawSocial =
    socialJson && typeof socialJson === 'object' ? (socialJson as Record<string, unknown>) : {};
  const rawAccount =
    rawSocial.whatsappAccount && typeof rawSocial.whatsappAccount === 'object'
      ? (rawSocial.whatsappAccount as Record<string, unknown>)
      : null;
  const rawSecrets =
    rawSocial.whatsappSecrets && typeof rawSocial.whatsappSecrets === 'object'
      ? (rawSocial.whatsappSecrets as Record<string, unknown>)
      : null;

  const defaultGreeting = buildDefaultWhatsAppGreeting(restaurantName);

  if (rawAccount) {
    const connected = Boolean(rawAccount.connected);
    const countryCode =
      typeof rawAccount.countryCode === 'string' && rawAccount.countryCode.trim()
        ? rawAccount.countryCode.replace(/\D/g, '') || DEFAULT_COUNTRY_CODE
        : DEFAULT_COUNTRY_CODE;
    const phoneNumber =
      typeof rawAccount.phoneNumber === 'string' ? rawAccount.phoneNumber.replace(/\D/g, '') : '';
    const e164Digits =
      typeof rawAccount.e164Digits === 'string' ? rawAccount.e164Digits.replace(/\D/g, '') : '';
    const validConnected = connected && e164Digits.length >= 7 && e164Digits.length <= 15;
    const displayNumber =
      typeof rawAccount.displayNumber === 'string' && rawAccount.displayNumber.trim()
        ? rawAccount.displayNumber.trim()
        : validConnected
        ? formatWhatsAppDisplayNumber(countryCode, phoneNumber || e164Digits)
        : '';

    const connectionMode: WhatsAppConnectionMode =
      rawAccount.connectionMode === 'qr_gateway' ? 'qr_gateway' : 'official_api';
    const rawOfficial =
      rawAccount.officialApi && typeof rawAccount.officialApi === 'object'
        ? (rawAccount.officialApi as Record<string, unknown>)
        : null;
    const rawGateway =
      rawAccount.qrGateway && typeof rawAccount.qrGateway === 'object'
        ? (rawAccount.qrGateway as Record<string, unknown>)
        : null;

    const automations = normalizeWhatsAppAutomations(rawAccount.automations, {
      showOnWebsite:
        typeof rawAccount.showOnWebsite === 'boolean' ? rawAccount.showOnWebsite : undefined,
      enableOrderUpdates:
        typeof rawAccount.enableOrderUpdates === 'boolean'
          ? rawAccount.enableOrderUpdates
          : undefined,
      enableTableBooking:
        typeof rawAccount.enableTableBooking === 'boolean'
          ? rawAccount.enableTableBooking
          : undefined,
      enableMenuSharing:
        typeof rawAccount.enableMenuSharing === 'boolean'
          ? rawAccount.enableMenuSharing
          : undefined,
    });

    return {
      connected: validConnected,
      countryCode,
      phoneNumber,
      e164Digits: validConnected ? e164Digits : '',
      displayNumber,
      businessName:
        typeof rawAccount.businessName === 'string' && rawAccount.businessName.trim()
          ? rawAccount.businessName.trim()
          : restaurantName || '',
      greetingMessage:
        typeof rawAccount.greetingMessage === 'string' && rawAccount.greetingMessage.trim()
          ? rawAccount.greetingMessage.trim()
          : defaultGreeting,
      showOnWebsite: rawAccount.showOnWebsite !== false,
      enableOrderUpdates: rawAccount.enableOrderUpdates !== false,
      enableTableBooking: rawAccount.enableTableBooking !== false,
      enableMenuSharing: rawAccount.enableMenuSharing !== false,
      linkedAt: typeof rawAccount.linkedAt === 'string' ? rawAccount.linkedAt : null,
      updatedAt: typeof rawAccount.updatedAt === 'string' ? rawAccount.updatedAt : null,
      connectionMode,
      officialApi: buildOfficialApiPublicConfig(rawOfficial, rawSecrets),
      qrGateway: buildQrGatewayPublicConfig(rawGateway, rawSecrets),
      qrAccounts: normalizeQrAccountsList(rawAccount.qrAccounts),
      automations,
    };
  }

  // Backward compatibility: hydrate from legacy socialLinksJson.whatsapp string if present
  if (typeof rawSocial.whatsapp === 'string' && rawSocial.whatsapp.trim()) {
    const legacy = parseLegacyWhatsAppString(rawSocial.whatsapp);
    if (legacy) {
      return {
        connected: true,
        countryCode: legacy.countryCode,
        phoneNumber: legacy.phoneNumber,
        e164Digits: legacy.e164Digits,
        displayNumber: legacy.displayNumber,
        businessName: restaurantName || '',
        greetingMessage: defaultGreeting,
        showOnWebsite: true,
        enableOrderUpdates: true,
        enableTableBooking: true,
        enableMenuSharing: true,
        linkedAt: null,
        updatedAt: null,
        connectionMode: 'official_api',
        officialApi: buildOfficialApiPublicConfig(null, rawSecrets),
        qrGateway: buildQrGatewayPublicConfig(null, rawSecrets),
        qrAccounts: buildDefaultQrAccounts(),
        automations: buildDefaultWhatsAppAutomations(),
      };
    }
  }

  return {
    connected: false,
    countryCode: DEFAULT_COUNTRY_CODE,
    phoneNumber: '',
    e164Digits: '',
    displayNumber: '',
    businessName: restaurantName || '',
    greetingMessage: defaultGreeting,
    showOnWebsite: true,
    enableOrderUpdates: true,
    enableTableBooking: true,
    enableMenuSharing: true,
    linkedAt: null,
    updatedAt: null,
    connectionMode: 'official_api',
    officialApi: buildOfficialApiPublicConfig(null, rawSecrets),
    qrGateway: buildQrGatewayPublicConfig(null, rawSecrets),
    qrAccounts: buildDefaultQrAccounts(),
    automations: buildDefaultWhatsAppAutomations(),
  };
}

export function sanitizeTenantSocialLinksJson<T>(socialJson: T): T {
  if (!socialJson || typeof socialJson !== 'object') return socialJson;
  const clone = { ...(socialJson as Record<string, unknown>) };
  delete clone.whatsappSecrets;
  delete clone.paymentGatewaySecrets;
  return clone as T;
}

export interface PublicWhatsAppMetadata {
  connected: boolean;
  showOnWebsite: boolean;
  e164Digits: string;
  displayNumber: string;
  greetingMessage: string;
}

export function buildRestaurantPublicWhatsAppUrl(params: {
  whatsapp?: PublicWhatsAppMetadata | null;
  fallbackPhone?: string;
  restaurantName: string;
  customMessage?: string;
}): string {
  const { whatsapp, fallbackPhone, restaurantName, customMessage } = params;

  if (whatsapp?.connected) {
    if (!whatsapp.showOnWebsite) {
      return '';
    }
    const msg =
      (customMessage || '').trim() ||
      (whatsapp.greetingMessage || '').trim() ||
      buildDefaultWhatsAppGreeting(restaurantName);
    return buildWhatsAppChatUrl(whatsapp.e164Digits, msg);
  }

  const trimmedFallback = (fallbackPhone || '').trim();
  if (!trimmedFallback) return '';
  const parsed = parseLegacyWhatsAppString(trimmedFallback);
  if (!parsed) return '';
  const msg = (customMessage || '').trim() || buildDefaultWhatsAppGreeting(restaurantName);
  return buildWhatsAppChatUrl(parsed.e164Digits, msg);
}

export interface WhatsAppQuickTemplate {
  id: string;
  title: string;
  description: string;
  message: string;
  shareUrl: string;
}

export function buildWhatsAppQuickTemplates(params: {
  restaurantName: string;
  e164Digits: string;
  publicWebsiteUrl?: string;
  digitalMenuUrl?: string;
}): WhatsAppQuickTemplate[] {
  const name = (params.restaurantName || 'Our Restaurant').trim() || 'Our Restaurant';
  const menuLink = params.digitalMenuUrl || params.publicWebsiteUrl || '';
  const siteLink = params.publicWebsiteUrl || '';

  const templates: Array<{ id: string; title: string; description: string; message: string }> = [
    {
      id: 'share-menu',
      title: 'Share Digital Menu',
      description: 'Send guests a direct link to browse dishes and prices.',
      message: menuLink
        ? `Welcome to ${name}! Explore our live menu and daily specials here: ${menuLink}`
        : `Welcome to ${name}! Reply here to get our latest menu and chef specials.`,
    },
    {
      id: 'order-ready',
      title: 'Order Ready Update',
      description: 'Notify takeaway or delivery guests when their order is freshly packed.',
      message: `Hi from ${name}! Your order is freshly prepared and ready. Thank you for dining with us!`,
    },
    {
      id: 'table-confirm',
      title: 'Table Booking Confirmation',
      description: 'Confirm table reservations and dining timings quickly.',
      message: siteLink
        ? `Thank you for reserving a table at ${name}! We look forward to hosting you. Directions & details: ${siteLink}`
        : `Thank you for reserving a table at ${name}! Your booking is confirmed and we look forward to hosting you.`,
    },
    {
      id: 'group-inquiry',
      title: 'Family & Catering Inquiry',
      description: 'Invite guests to share party size, date, and menu preferences.',
      message: `Hello! Thank you for contacting ${name}. Please share your preferred date, guest count, and dish preferences for a tailored menu.`,
    },
  ];

  return templates.map((tpl) => ({
    ...tpl,
    shareUrl: params.e164Digits
      ? buildWhatsAppChatUrl(params.e164Digits, tpl.message)
      : `https://wa.me/?text=${encodeURIComponent(tpl.message)}`,
  }));
}
