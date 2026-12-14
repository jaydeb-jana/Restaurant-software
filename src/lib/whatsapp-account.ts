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
}

export interface WhatsAppCountryOption {
  code: string;
  label: string;
  shortLabel: string;
}

export const WHATSAPP_COUNTRY_CODES: readonly WhatsAppCountryOption[] = [
  { code: '91', label: 'India (+91)', shortLabel: '+91 (IN)' },
  { code: '880', label: 'Bangladesh (+880)', shortLabel: '+880 (BD)' },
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

  // Match known country codes longest-first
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
  };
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
