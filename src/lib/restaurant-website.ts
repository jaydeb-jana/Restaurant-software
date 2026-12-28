export type WebsitePageKey = 'home' | 'menu' | 'gallery' | 'about' | 'contact' | 'privacy';

export interface WebsitePageMeta {
  key: WebsitePageKey;
  label: string;
  shortLabel: string;
  segment: string;
  description: string;
}

export const WEBSITE_PAGES: readonly WebsitePageMeta[] = [
  {
    key: 'home',
    label: 'Home',
    shortLabel: 'Home',
    segment: '',
    description: 'Editorial overview, signature dishes, and restaurant highlights',
  },
  {
    key: 'menu',
    label: 'Menu',
    shortLabel: 'Menu',
    segment: 'menu',
    description: 'Full live menu with categories, dietary filters, and pricing',
  },
  {
    key: 'gallery',
    label: 'Gallery',
    shortLabel: 'Gallery',
    segment: 'gallery',
    description: 'Curated dining room photography, signature plates, and kitchen moments',
  },
  {
    key: 'about',
    label: 'Our Story',
    shortLabel: 'Story',
    segment: 'about',
    description: 'Kitchen philosophy, daily craft, dining spaces, and guest voices',
  },
  {
    key: 'contact',
    label: 'Contact',
    shortLabel: 'Contact',
    segment: 'contact',
    description: 'Location, operating hours, WhatsApp, and direct guest inquiries',
  },
  {
    key: 'privacy',
    label: 'Privacy Policy',
    shortLabel: 'Privacy',
    segment: 'privacy',
    description: 'Comprehensive guest privacy, data security, billing, and rights policy',
  },
] as const;

export const WEBSITE_GALLERY_CATEGORIES = [
  'Ambience',
  'Signature Dishes',
  'Kitchen',
  'Celebrations',
] as const;

export interface PublicWebsiteGalleryItem {
  id: string;
  url: string;
  caption: string;
  category: string;
}

export interface PublicWebsiteSeoConfig {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  googleTagId: string;
  googleSiteVerification: string;
}

export interface PublicSiteCategory {
  id: number;
  name: string;
  description: string;
  menuPeriod: string;
}

export interface PublicSiteMenuItem {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string;
  description: string;
  priceInr: number;
  offerPriceInr?: number | null;
  imageUrl: string;
  dietaryType: 'veg' | 'non_veg' | 'vegan' | 'egg' | string;
  allergens: string[];
  ingredientsSummary: string;
  variants: Array<{ name: string; priceDelta: number; offerPrice?: number | null }>;
  addons?: Array<{ name: string; price: number }>;
  isFeatured: boolean;
  isBestseller: boolean;
  prepTimeMins: number;
  availabilityStatus: string;
}

export interface PublicSiteZoneSummary {
  name: string;
  description: string;
  tableCount: number;
  availableTablesNow: number;
  totalSeats: number;
}

export interface PublicSiteBranchSummary {
  id: number;
  name: string;
  city: string;
  address: string;
  phone: string;
  openingHours: string;
  managerName: string;
}

export interface PublicSiteCoupon {
  id: number;
  code: string;
  title: string;
  discountType: 'percentage' | 'fixed' | string;
  discountValue: number;
  minOrderInr: number;
  maxDiscountInr: number;
  isFirstOrderOnly: boolean;
  expiresAt: string;
}

export interface PublicSiteTopDish {
  menuItemId: number;
  name: string;
  orderCount: number;
}

export interface PublicSiteReview {
  id: number;
  customerName: string;
  rating: number;
  foodRating: number;
  serviceRating: number;
  comment: string;
  createdAt: string;
}

export interface PublicRestaurantSitePayload {
  found: boolean;
  restaurant: {
    id: number;
    slug: string;
    name: string;
    tagline: string;
    description: string;
    logoUrl: string;
    coverImageUrl: string;
    brandColor: string;
    phone: string;
    address: string;
    city: string;
    gstin: string;
    businessHours: string;
    currency: string;
    onlineOrderingEnabled: boolean;
    taxRatePercent: number;
    taxInclusive?: boolean;
    serviceChargePercent: number;
    deliveryChargeInr: number;
    loyaltyPointsPer100Inr: number;
    loyaltyRedeemValueInr: number;
    socialLinks: { instagram?: string; website?: string; whatsapp?: string };
    whatsapp?: {
      connected: boolean;
      showOnWebsite: boolean;
      e164Digits: string;
      displayNumber: string;
      greetingMessage: string;
    };
    primaryQrToken: string | null;
    customSubdomainUrl: string | null;
    galleryImages?: PublicWebsiteGalleryItem[];
    seo?: PublicWebsiteSeoConfig;
  };
  stats: {
    totalDishes: number;
    totalCategories: number;
    totalTables: number;
    availableTablesNow: number;
    totalSeats: number;
    diningRoomCount: number;
    averageRating: number | null;
    averageFoodRating: number | null;
    averageServiceRating: number | null;
    reviewCount: number;
    vegDishCount: number;
    nonVegDishCount: number;
    eggDishCount: number;
    minDishPriceInr: number | null;
    maxDishPriceInr: number | null;
    avgPrepTimeMins: number | null;
    completedOrderCount: number;
    teamCount: number;
    branchCount: number;
  };
  branches: PublicSiteBranchSummary[];
  categories: PublicSiteCategory[];
  menuItems: PublicSiteMenuItem[];
  diningZones: PublicSiteZoneSummary[];
  activeCoupons: PublicSiteCoupon[];
  topOrderedDishes: PublicSiteTopDish[];
  reviews: PublicSiteReview[];
}

export interface GalleryPhoto {
  id?: string;
  url: string;
  caption: string;
  category?: string;
  kind: 'uploaded' | 'cover' | 'dish' | 'ambience';
}

export function normalizeWebsitePageKey(raw?: string | null): WebsitePageKey {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned === 'menu') return 'menu';
  if (cleaned === 'gallery' || cleaned === 'photos') return 'gallery';
  if (cleaned === 'about' || cleaned === 'story') return 'about';
  if (cleaned === 'contact' || cleaned === 'visit' || cleaned === 'reservations' || cleaned === 'reserve' || cleaned === 'book') {
    return 'contact';
  }
  if (cleaned === 'privacy' || cleaned === 'privacy-policy' || cleaned === 'legal') {
    return 'privacy';
  }
  return 'home';
}

export function buildRestaurantWebsitePath(slug: string, page: WebsitePageKey = 'home'): string {
  const safeSlug = encodeURIComponent((slug || '').trim().toLowerCase());
  const meta = WEBSITE_PAGES.find((p) => p.key === page);
  return meta && meta.segment ? `/shop/${safeSlug}/${meta.segment}` : `/shop/${safeSlug}`;
}

export function getPublicSiteOrigin(): string {
  const configured =
    typeof import.meta !== 'undefined'
      ? (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_SITE_URL
      : undefined;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { hostname, port, protocol, origin } = window.location;
    if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '3002') {
      return `${protocol}//${hostname}:3005`;
    }
    return origin;
  }
  return '';
}

export function buildRestaurantWebsiteUrl(
  slug: string,
  page: WebsitePageKey = 'home',
  origin = ''
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const path = buildRestaurantWebsitePath(slug, page);
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

const WEBSITE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/;
const RESERVED_WEBSITE_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'billing',
  'contact',
  'customer',
  'dashboard',
  'demo',
  'help',
  'home',
  'inventory',
  'invite',
  'kds',
  'kitchen',
  'login',
  'menu',
  'onboarding',
  'orders',
  'plan',
  'pos',
  'pricing',
  'privacy',
  'register',
  'settings',
  'site',
  'staff',
  'storefront',
  'super-admin',
  'support',
  'terms',
  'waiter',
  'www',
]);

export function formatWebsiteSlugInput(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 63);
}

export function sanitizeWebsiteSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/, '');
}

export function validateWebsiteSlug(raw: string): {
  ok: boolean;
  slug: string;
  error?: string;
} {
  const slug = sanitizeWebsiteSlug(raw);
  if (!slug) {
    return { ok: false, slug: '', error: 'Enter a website link slug (letters, numbers, and hyphens).' };
  }
  if (slug.length < 3) {
    return { ok: false, slug, error: 'Website link slug must be at least 3 characters long.' };
  }
  if (!WEBSITE_SLUG_REGEX.test(slug)) {
    return {
      ok: false,
      slug,
      error: 'Use lowercase letters (a-z), numbers (0-9), and hyphens (-) only.',
    };
  }
  if (RESERVED_WEBSITE_SLUGS.has(slug)) {
    return {
      ok: false,
      slug,
      error: `"${slug}" is a reserved system path. Please pick a unique link for your restaurant.`,
    };
  }
  return { ok: true, slug };
}

export function sanitizeBrandHex(raw?: string | null): string {
  const value = (raw || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#B45309';
}

/**
 * Returns '#FFFFFF' or '#18181B' based on WCAG relative luminance so buttons
 * colored with any owner-selected brand accent remain legible.
 */
export function getReadableTextOnHex(hex: string): '#FFFFFF' | '#18181B' {
  const safe = sanitizeBrandHex(hex).slice(1);
  const r = parseInt(safe.slice(0, 2), 16) / 255;
  const g = parseInt(safe.slice(2, 4), 16) / 255;
  const b = parseInt(safe.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.42 ? '#18181B' : '#FFFFFF';
}

export function filterPublicMenuItems(
  items: PublicSiteMenuItem[],
  opts: {
    categoryId: number | 'all';
    dietary: string;
    search: string;
  }
): PublicSiteMenuItem[] {
  const q = opts.search.trim().toLowerCase();
  return items.filter((item) => {
    if (opts.categoryId !== 'all' && item.categoryId !== opts.categoryId) return false;
    if (opts.dietary !== 'all') {
      const normalized =
        item.dietaryType === 'non_veg' || item.dietaryType === 'egg' ? 'non_veg' : 'veg';
      if (normalized !== opts.dietary) return false;
    }
    if (q) {
      const hay = `${item.name} ${item.description} ${item.categoryName} ${item.ingredientsSummary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function selectSignatureDishes(
  items: PublicSiteMenuItem[],
  limit = 6,
  topOrderedDishes: PublicSiteTopDish[] = []
): PublicSiteMenuItem[] {
  const available = items.filter((i) => i.availabilityStatus === 'available');
  const pool = available.length > 0 ? available : items;
  const orderCountById = new Map<number, number>();
  for (const top of topOrderedDishes) {
    orderCountById.set(top.menuItemId, top.orderCount);
  }
  const sorted = [...pool].sort((a, b) => {
    const orderBoostA = orderCountById.has(a.id) ? 5 : 0;
    const orderBoostB = orderCountById.has(b.id) ? 5 : 0;
    const scoreA = orderBoostA + (a.isBestseller ? 4 : 0) + (a.isFeatured ? 2 : 0) + (a.imageUrl ? 1 : 0);
    const scoreB = orderBoostB + (b.isBestseller ? 4 : 0) + (b.isFeatured ? 2 : 0) + (b.imageUrl ? 1 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (orderCountById.get(b.id) || 0) - (orderCountById.get(a.id) || 0);
  });
  return sorted.slice(0, limit);
}

export function buildEditorialGallery(
  restaurantName: string,
  coverImageUrl: string,
  menuItems: PublicSiteMenuItem[],
  fallbacks: Array<{ url: string; caption: string }>
): GalleryPhoto[] {
  const seen = new Set<string>();
  const photos: GalleryPhoto[] = [];

  const pushUnique = (photo: GalleryPhoto) => {
    const key = photo.url.trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    photos.push(photo);
  };

  if (coverImageUrl.trim()) {
    pushUnique({
      url: coverImageUrl.trim(),
      caption: `${restaurantName} dining atmosphere`,
      kind: 'cover',
    });
  }

  for (const item of menuItems) {
    if (photos.length >= 6) break;
    if (item.imageUrl && item.imageUrl.trim()) {
      pushUnique({
        url: item.imageUrl.trim(),
        caption: item.name,
        kind: 'dish',
      });
    }
  }

  for (const fb of fallbacks) {
    if (photos.length >= 6) break;
    pushUnique({
      url: fb.url,
      caption: fb.caption,
      kind: 'ambience',
    });
  }

  return photos;
}

export function buildGoogleMapsDirectionsUrl(name: string, address: string): string {
  const query = [name, address].map((s) => s.trim()).filter(Boolean).join(', ');
  if (!query) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function getDietaryLabel(dietaryType?: string | null): string {
  const dt = (dietaryType || '').toLowerCase();
  if (dt === 'non_veg' || dt === 'egg') return 'Non-Veg';
  if (dt === 'veg' || dt === 'vegan') return 'Vegetarian';
  return 'Kitchen Special';
}

export function validateWebsiteReservationInput(input: {
  customerName: string;
  customerPhone: string;
  guestCount: number;
  reservationDate: string;
  startTime: string;
  todayIso: string;
}): { ok: true } | { ok: false; error: string } {
  if (input.customerName.trim().length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  const phoneDigits = input.customerPhone.replace(/\D/g, '');
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    return { ok: false, error: 'Please enter a valid contact phone number.' };
  }
  if (!Number.isInteger(input.guestCount) || input.guestCount < 1 || input.guestCount > 20) {
    return { ok: false, error: 'Party size must be between 1 and 20 guests.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.reservationDate)) {
    return { ok: false, error: 'Please choose a valid reservation date.' };
  }
  if (input.reservationDate < input.todayIso) {
    return { ok: false, error: 'Reservation date cannot be in the past.' };
  }
  if (!/^\d{2}:\d{2}$/.test(input.startTime)) {
    return { ok: false, error: 'Please choose a preferred dining time.' };
  }
  return { ok: true };
}

/**
 * Strips internal workspace registration boilerplate (e.g. "Official RestoCraft workspace for ...")
 * so customer-facing restaurant websites always read like genuine hospitality copy.
 */
export function sanitizePublicWebsiteDescription(
  rawDescription: string | null | undefined,
  fallbackCopy: string
): string {
  const trimmed = (rawDescription || '').trim();
  if (!trimmed) return fallbackCopy;
  if (/^official\s+(?:rasoios|restocraft)\s+workspace\s+for\b/i.test(trimmed)) {
    return fallbackCopy;
  }
  return trimmed;
}

/**
 * Formats the hero eyebrow from city + tagline without repeating the city name
 * when the tagline already starts with or contains it.
 */
export function buildHeroEyebrow(
  city: string | null | undefined,
  tagline: string | null | undefined
): string {
  const cleanCity = (city || '').trim();
  const cleanTagline = (tagline || '').trim();
  if (!cleanCity && !cleanTagline) return '';
  if (!cleanCity) return cleanTagline;
  if (!cleanTagline) return cleanCity;
  if (cleanTagline.toLowerCase().includes(cleanCity.toLowerCase())) {
    return cleanTagline;
  }
  return `${cleanCity} · ${cleanTagline}`;
}

export interface PrivacyPolicySection {
  id: string;
  number: string;
  title: string;
  summary: string;
  points: string[];
}

/**
 * Generates comprehensive, 10-chapter legal-grade privacy policy sections
 * dynamically hydrated for every restaurant (100% flexible, zero manual editing).
 */
export function buildPrivacyPolicySections(restaurant: {
  name: string;
  address?: string;
  city?: string;
  phone?: string;
  gstin?: string;
  businessHours?: string;
  onlineOrderingEnabled?: boolean;
  loyaltyPointsPer100Inr?: number;
  loyaltyRedeemValueInr?: number;
  taxRatePercent?: number;
  branchCount?: number;
}): PrivacyPolicySection[] {
  const brand = restaurant.name.trim() || 'Our Restaurant';
  const locationLine = restaurant.address?.trim()
    ? `located at ${restaurant.address.trim()}`
    : restaurant.city?.trim()
      ? `operating in ${restaurant.city.trim()}`
      : 'at our dining location';
  const branchClause =
    restaurant.branchCount && restaurant.branchCount > 1
      ? `across all ${restaurant.branchCount} active dining outlets operated by ${brand}`
      : `at ${brand} (${locationLine})`;

  const loyaltyPointText =
    'Promotional Offers & Guest Wallets: Discount codes redeemed, wallet credit adjustments, and voluntary guest records when you choose to create or use a guest account.';

  return [
    {
      id: 'scope-and-applicability',
      number: '01.',
      title: 'Scope, Purpose & Applicability',
      summary: `This Privacy Policy explains how ${brand} collects, uses, stores, protects, and respects personal information whenever you dine with us, browse our official website, order through our digital menu, or communicate with our hospitality team.`,
      points: [
        `This policy applies uniformly to all guest interactions ${branchClause}, including in-person dine-in visits, digital QR table ordering, takeaway or delivery requests, direct WhatsApp or telephone inquiries, and website contact submissions.`,
        `By accessing ${brand}'s website, placing an order, or submitting a direct message to our team, you acknowledge that your personal information is handled in accordance with this policy and applicable Indian data protection and commercial laws.`,
        `This policy covers personal data controlled directly by ${brand}. External third-party services you choose to open from our pages (such as Google Maps directions, WhatsApp messaging, or external payment apps) operate under their own independent privacy policies.`,
        `We maintain a straightforward commitment: guest information is collected solely to serve you accurately, maintain food safety and billing transparency, and deliver dependable hospitality.`,
      ],
    },
    {
      id: 'information-collected',
      number: '02.',
      title: 'Categories of Information We Collect',
      summary: `${brand} follows strict data minimization — we collect only the details genuinely required to prepare your food accurately, communicate with you, and issue compliant dining receipts.`,
      points: [
        'Identity & Contact Details: Your full name, mobile phone number, email address (when provided), and delivery address if you place a takeaway or delivery request.',
        'Dining & Order Preferences: Selected dishes, portion variants, dietary preferences (Vegetarian, Non-Veg), allergen or spice-level notes, table numbers, and special celebration instructions.',
        loyaltyPointText,
        'Direct Inquiries & Guest Feedback: Messages, event or group dining details, service ratings, food ratings, and voluntary reviews you submit via our Contact page or post-dining feedback forms.',
        'Essential Technical & Security Logs: Basic browser request metadata, IP-based rate-limiting counters to prevent automated spam, and essential session identifiers required to keep your active cart and digital menu functioning smoothly.',
      ],
    },
    {
      id: 'how-we-use',
      number: '03.',
      title: 'How We Use Your Personal Information',
      summary: `Every piece of information entrusted to ${brand} is put to clear, operational use directly tied to your dining experience.`,
      points: [
        'Kitchen Preparation & Order Fulfillment: Routing your exact dish choices, customizations, and dietary or allergy instructions accurately to our kitchen and table service staff.',
        'Billing, Receipts & Tax Compliance: Generating accurate itemized dining invoices, applying eligible promo codes or wallet credits, and calculating applicable taxes transparently.',
        'Direct Hospitality Support: Responding promptly to questions about private gatherings, group seating, menu ingredients, order status, or service feedback submitted through our website or host desk.',
        'Service Quality & Menu Improvement: Reviewing anonymized ordering trends and verified guest ratings so our kitchen can refine dish consistency, preparation speed, and hospitality standards.',
        'Fraud Prevention & Platform Safety: Protecting our ordering systems, guest wallets, and inquiry channels from unauthorized access, duplicate abuse, or automated spam.',
      ],
    },
    {
      id: 'legal-basis-consent',
      number: '04.',
      title: 'Legal Basis, Transparency & Guest Consent',
      summary: 'We process guest information lawfully, fairly, and transparently with respect for your choices at every touchpoint.',
      points: [
        'Service Fulfillment: Processing your order details, contact number, and table information is necessary to prepare and deliver the meal or response you explicitly requested.',
        'Explicit Guest Consent: Creating a verified guest account or opting into seasonal dining announcements is completely voluntary and based on your clear consent.',
        'Statutory & Regulatory Obligations: Maintaining accurate financial ledgers, GST tax records, and transaction receipts is required under applicable Indian commercial, food safety, and taxation statutes.',
        'Right to Withdraw Consent: Where processing relies on your consent (such as promotional notifications or optional guest profiles), you may withdraw consent at any time without affecting your ability to dine with us.',
      ],
    },
    {
      id: 'digital-ordering-payments',
      number: '05.',
      title: 'Digital Menu, Payments & Guest Wallets',
      summary: `Whether you settle your bill at the table or interact with ${brand}'s digital ordering experience, financial accuracy and payment security remain top priorities.`,
      points: [
        restaurant.onlineOrderingEnabled
          ? `Digital QR & Online Ordering: When you browse or place orders via ${brand}'s Digital QR Menu, your order selections sync directly with our kitchen and cashier desk over encrypted HTTPS connections.`
          : 'In-Person Billing & Digital Receipts: All dine-in and takeaway orders are billed transparently at our cashier desk with clear itemization of dishes and applicable charges.',
        'Payment Method Protection: We record only essential payment references (such as payment method—Cash, UPI, Card, or Wallet—amount settled, and transaction reference ID). Sensitive bank credentials, UPI PINs, or full card CVV details are never stored on our restaurant servers.',
        'Guest Wallet & Credit Ledger: Any promotional credit, refund, or wallet deduction applied to your guest profile is logged with a timestamp and balance summary so you can inspect your complete history with full transparency.',
        'Clear Pricing & Charges: Applicable taxes, service policies, and delivery fees (where applicable) are shown clearly before order confirmation so there are no hidden charges.',
      ],
    },
    {
      id: 'sharing-and-third-parties',
      number: '06.',
      title: 'Information Sharing & Strict No-Sale Guarantee',
      summary: `${brand} treats guest trust as sacred. We never sell, rent, trade, or broker your personal contact information or dining history to third-party marketers or data brokers.`,
      points: [
        'Authorized Restaurant Personnel: Access to guest orders, contact inquiries, and billing records is limited strictly to authorized management, front-of-house hosts, kitchen coordinators, and cashiers who need it to serve you.',
        'Trusted Infrastructure Partners: We work with vetted cloud hosting, authentication, and database infrastructure providers solely to operate our website, digital menu, and receipt systems under strict confidentiality and security controls.',
        'Legal & Regulatory Disclosure: We may disclose limited records only when strictly required to comply with a valid legal order, tax audit, law enforcement request, or to protect the safety and legal rights of our guests and staff.',
        'Business Continuity: In the event of an internal restructuring or branch transition, any successor operating entity will remain bound to honor the privacy commitments outlined in this policy.',
      ],
    },
    {
      id: 'data-security',
      number: '07.',
      title: 'Data Security & Operational Safeguards',
      summary: 'We combine modern technical encryption with disciplined restaurant-floor access controls to keep guest records protected.',
      points: [
        'Encrypted Transmission: All pages on our website, digital menu submissions, and contact forms communicate exclusively over encrypted HTTPS/TLS connections.',
        'Role-Based Staff Permissions: Staff accounts are governed by least-privilege role controls, ensuring kitchen, service, and billing personnel access only the specific operational views required for their duties.',
        'Input Validation & Abuse Prevention: All public forms apply strict server-side validation, sanitization, and rate limiting to guard against unauthorized scripts or automated attacks.',
        'Continuous Monitoring & Auditability: Sensitive administrative actions—such as wallet adjustments, billing updates, and guest support replies—are recorded in internal audit trails for accountability.',
      ],
    },
    {
      id: 'data-retention',
      number: '08.',
      title: 'Data Retention & Statutory Recordkeeping',
      summary: 'We retain personal records only for as long as needed to serve you, honor wallet balances, and meet statutory accounting requirements.',
      points: [
        `Tax Invoices & Financial Records: Order receipts, payment summaries, and GST tax documents${restaurant.gstin ? ` issued under GSTIN ${restaurant.gstin}` : ''} are retained for the mandatory statutory period prescribed under Indian tax and commercial laws.`,
        'Guest Accounts & Wallet Balances: Active guest profiles and wallet histories are maintained while your account remains active so your available credits remain accessible whenever you return.',
        'Website Inquiries & General Messages: Direct contact messages and event inquiries are retained only as long as reasonably necessary to coordinate your visit, resolve your request, and maintain service quality.',
        'Safe Deletion & Anonymization: Once retention periods expire or a verified deletion request is completed, personal identifiers are permanently removed or irreversibly anonymized.',
      ],
    },
    {
      id: 'guest-rights',
      number: '09.',
      title: 'Your Privacy Rights & Control Over Your Data',
      summary: 'You remain in full control of the personal information you share with our restaurant at all times.',
      points: [
        'Right to Access & Confirmation: You may request a summary of the personal contact details, order history, or wallet records held by our restaurant under your phone number or email.',
        'Right to Correction & Updating: If your name, phone number, email address, or dietary preferences change, you may ask our management desk to correct or update your records promptly.',
        'Right to Deletion & Erasure: You may request deletion of your non-statutory contact details, inquiry history, or guest profile at any time, subject only to mandatory tax invoice retention laws.',
        'Communication Preferences: You may opt out of optional promotional announcements at any time while continuing to receive essential order receipts or direct responses to inquiries you initiate.',
      ],
    },
    {
      id: 'cookies-updates-contact',
      number: '10.',
      title: 'Cookies, Policy Updates & Grievance Desk',
      summary: 'Clear standards on browser storage, policy revisions, and how to reach our team directly for any privacy request.',
      points: [
        'Essential Browser Storage Only: Our website uses lightweight essential storage strictly to remember your active navigation state, digital menu cart, or sign-in session—we do not deploy intrusive third-party ad-tracking pixels.',
        'Children’s Privacy: Our digital ordering and contact forms are intended for adults and dining decision-makers. We do not knowingly collect personal data from children under 18 without parental or guardian involvement.',
        'Policy Revisions: As we introduce new guest services or as Indian privacy regulations evolve, we may update this Privacy Policy. The latest effective date is always displayed clearly at the top of this page.',
        `Direct Privacy & Grievance Contact: To exercise any privacy right or raise a concern, please contact ${brand}'s management desk directly${restaurant.phone ? ` by calling ${restaurant.phone}` : ''} or by submitting a request through our official Contact page. We aim to acknowledge and resolve all guest privacy inquiries promptly.`,
      ],
    },
  ];
}

export interface MenuChapterSummary {
  id: number;
  name: string;
  description: string;
  itemCount: number;
  startingPriceInr: number | null;
  sampleDishNames: string[];
}

/**
 * Summarizes live menu categories with real dish counts, lowest price, and
 * sample dish names for the Home page Menu Chapters editorial showcase.
 */
export function buildCategoryChapterSummaries(
  categories: PublicSiteCategory[],
  menuItems: PublicSiteMenuItem[],
  limit = 6
): MenuChapterSummary[] {
  const byCat = new Map<number, PublicSiteMenuItem[]>();
  for (const item of menuItems) {
    const list = byCat.get(item.categoryId) || [];
    list.push(item);
    byCat.set(item.categoryId, list);
  }

  const summaries: MenuChapterSummary[] = [];
  for (const cat of categories) {
    const items = byCat.get(cat.id) || [];
    if (items.length === 0) continue;
    const minPrice = items.reduce(
      (min, item) => (item.priceInr < min ? item.priceInr : min),
      items[0].priceInr
    );
    summaries.push({
      id: cat.id,
      name: cat.name,
      description: cat.description?.trim() || '',
      itemCount: items.length,
      startingPriceInr: Number.isFinite(minPrice) ? minPrice : null,
      sampleDishNames: items.slice(0, 3).map((i) => i.name),
    });
  }

  return summaries.slice(0, limit);
}

export interface HomeExperiencePillar {
  number: string;
  title: string;
  body: string;
}

/**
 * Builds three tailored hospitality pillars grounded in each restaurant's live
 * menu, dining capacity, prep time, and digital services (zero fabricated metrics).
 */
export function buildHomeExperiencePillars(
  site: PublicRestaurantSitePayload
): HomeExperiencePillar[] {
  const { restaurant, stats, menuItems } = site;
  const vegCount =
    stats.vegDishCount ||
    menuItems.filter((i) => i.dietaryType === 'veg' || i.dietaryType === 'vegan').length;
  const nonVegCount =
    stats.nonVegDishCount ||
    menuItems.filter((i) => i.dietaryType === 'non_veg' || i.dietaryType === 'egg').length;

  const dietaryNote =
    vegCount > 0 && nonVegCount > 0
      ? `(${vegCount} vegetarian & ${nonVegCount} non-vegetarian)`
      : vegCount > 0
        ? 'celebrating wholesome vegetarian craft'
        : 'featuring freshly prepared house specialties';

  const prepNote =
    stats.avgPrepTimeMins && stats.avgPrepTimeMins > 0
      ? ` with an average kitchen prep time of ${stats.avgPrepTimeMins} mins`
      : '';

  const dishClause =
    stats.totalDishes > 0
      ? `Across ${stats.totalDishes} live menu dish${stats.totalDishes === 1 ? '' : 'es'} ${dietaryNote}, every plate is seasoned and finished to order${prepNote}.`
      : `Every plate at ${restaurant.name} is prepared fresh to order with roasted spices, seasonal produce, and patient kitchen techniques.`;

  const liveOpenNote =
    stats.totalTables > 0 && stats.availableTablesNow > 0
      ? ` — with ${stats.availableTablesNow} table${stats.availableTablesNow === 1 ? '' : 's'} open right now`
      : '';

  const spaceClause =
    stats.totalSeats > 0
      ? `Our dining room welcomes guests across ${stats.totalTables} thoughtfully arranged table${stats.totalTables === 1 ? '' : 's'} (${stats.totalSeats} seats)${liveOpenNote} for unhurried conversation and attentive table service.`
      : `Whether you arrive for a relaxed weekday lunch or a candlelit weekend dinner, our team focuses on warm, attentive table hospitality.`;

  const loyaltyNote = '';

  const convenienceClause = restaurant.primaryQrToken
    ? `Browse our live menu with clear dietary tags, walk in for warm table service, or order seamlessly right from your table via our Digital QR Menu.${loyaltyNote}`
    : `Explore our live menu anytime, walk in during daily service hours, or reach our management desk directly for group celebrations and inquiries.${loyaltyNote}`;

  return [
    {
      number: '01.',
      title: 'Fresh Kitchen Craft',
      body: dishClause,
    },
    {
      number: '02.',
      title: 'Unhurried Hospitality',
      body: spaceClause,
    },
    {
      number: '03.',
      title: 'Seamless Modern Dining',
      body: convenienceClause,
    },
  ];
}

export function formatCouponBenefit(coupon: PublicSiteCoupon): string {
  if ((coupon.discountType || '').toLowerCase() === 'fixed') {
    return `₹${Math.round(coupon.discountValue)} OFF`;
  }
  return `${Math.round(coupon.discountValue)}% OFF`;
}

export interface HomeDiningFact {
  label: string;
  value: string;
  detail?: string;
}

/**
 * Generates a transparent, zero-fabrication specification ledger directly from
 * each restaurant's live database settings, menu catalog, floor status, and billing rules.
 */
export function buildHomeDiningFacts(site: PublicRestaurantSitePayload): HomeDiningFact[] {
  const { restaurant, stats } = site;
  const facts: HomeDiningFact[] = [];

  if (stats.totalDishes > 0) {
    const parts: string[] = [];
    const vegTotal = stats.vegDishCount || 0;
    const nonVegTotal = (stats.nonVegDishCount || 0) + (stats.eggDishCount || 0);
    if (vegTotal > 0) parts.push(`${vegTotal} Veg`);
    if (nonVegTotal > 0) parts.push(`${nonVegTotal} Non-Veg`);

    const priceRange =
      stats.minDishPriceInr != null && stats.maxDishPriceInr != null
        ? stats.minDishPriceInr === stats.maxDishPriceInr
          ? `₹${Math.round(stats.minDishPriceInr)}`
          : `₹${Math.round(stats.minDishPriceInr)} – ₹${Math.round(stats.maxDishPriceInr)}`
        : `${stats.totalDishes} live dishes`;

    facts.push({
      label: 'Menu Price Range',
      value: priceRange,
      detail:
        parts.length > 0
          ? `${stats.totalDishes} dishes across ${stats.totalCategories} chapter${stats.totalCategories === 1 ? '' : 's'} · ${parts.join(' · ')}`
          : `${stats.totalDishes} live dishes`,
    });
  }

  if (stats.avgPrepTimeMins && stats.avgPrepTimeMins > 0) {
    facts.push({
      label: 'Kitchen Prep Time',
      value: `~${stats.avgPrepTimeMins} mins avg`,
      detail: 'Cooked fresh to order upon confirmation',
    });
  }

  if (stats.totalTables > 0) {
    facts.push({
      label: 'Live Dining Floor',
      value: `${stats.availableTablesNow} of ${stats.totalTables} tables open now`,
      detail:
        stats.totalSeats > 0
          ? `${stats.totalSeats} total seats across ${Math.max(stats.diningRoomCount, 1)} dining zone${stats.diningRoomCount === 1 ? '' : 's'}`
          : undefined,
    });
  }

  const taxText =
    restaurant.taxRatePercent > 0 ? `${restaurant.taxRatePercent}% GST` : 'No extra GST listed';
  const serviceText =
    restaurant.serviceChargePercent > 0
      ? `${restaurant.serviceChargePercent}% service charge`
      : 'No service charge';
  facts.push({
    label: 'Billing & Taxes',
    value: `${taxText} · ${serviceText}`,
    detail: restaurant.gstin ? `Registered GSTIN ${restaurant.gstin}` : 'Transparent itemized dining receipts',
  });

  const modes: string[] = ['Walk-In Dining', 'Table Service'];
  if (restaurant.onlineOrderingEnabled) {
    modes.push(restaurant.primaryQrToken ? 'Digital QR Ordering' : 'Online Ordering');
  }
  facts.push({
    label: 'Dining Services',
    value: modes.join(' · '),
    detail:
      restaurant.onlineOrderingEnabled && restaurant.deliveryChargeInr > 0
        ? `Delivery fee ₹${restaurant.deliveryChargeInr}`
        : restaurant.businessHours
          ? `Hours: ${restaurant.businessHours}`
          : undefined,
  });

  if (stats.completedOrderCount > 0 || stats.teamCount > 0) {
    const valParts: string[] = [];
    if (stats.completedOrderCount > 0) {
      valParts.push(`${stats.completedOrderCount} guest order${stats.completedOrderCount === 1 ? '' : 's'} served`);
    }
    if (stats.teamCount > 0) {
      valParts.push(`${stats.teamCount} hospitality staff`);
    }
    facts.push({
      label: 'Live Track Record',
      value: valParts.join(' · '),
      detail:
        stats.branchCount > 1
          ? `Operating across ${stats.branchCount} active locations`
          : restaurant.city
            ? `Serving guests in ${restaurant.city}`
            : 'Real-time synced restaurant operations',
    });
  }

  return facts;
}

export interface HomeFaqItem {
  id: string;
  question: string;
  answer: string;
}

/**
 * Generates a consistent 5-question dining FAQ for every restaurant,
 * automatically hydrated with that restaurant's real hours, menu, capacity,
 * billing rules, and active rewards — requiring zero manual copywriting.
 */
export function buildHomeFaqItems(site: PublicRestaurantSitePayload): HomeFaqItem[] {
  const { restaurant, stats, diningZones, activeCoupons, branches } = site;
  const brand = restaurant.name.trim() || 'our restaurant';

  const locationAnswer = [
    restaurant.businessHours
      ? `${brand} welcomes guests daily during ${restaurant.businessHours}.`
      : `${brand} welcomes walk-in diners and group gatherings daily.`,
    restaurant.address
      ? `Our primary dining room is located at ${restaurant.address}${restaurant.city && !restaurant.address.toLowerCase().includes(restaurant.city.toLowerCase()) ? `, ${restaurant.city}` : ''}.`
      : '',
    branches.length > 1
      ? `We currently operate ${branches.length} active outlets so you can choose the location most convenient for your gathering.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const dietaryParts: string[] = [];
  if (stats.vegDishCount > 0) dietaryParts.push(`${stats.vegDishCount} vegetarian`);
  if (stats.nonVegDishCount > 0) dietaryParts.push(`${stats.nonVegDishCount} non-vegetarian`);
  if (stats.eggDishCount > 0) dietaryParts.push(`${stats.eggDishCount} egg`);

  const menuAnswer =
    stats.totalDishes > 0
      ? `Our live menu features ${stats.totalDishes} dish${stats.totalDishes === 1 ? '' : 'es'} across ${stats.totalCategories} category chapter${stats.totalCategories === 1 ? '' : 's'}${dietaryParts.length > 0 ? ` — including ${dietaryParts.join(', ')} selections` : ''}.${stats.minDishPriceInr != null && stats.maxDishPriceInr != null ? ` Dish prices range from ₹${Math.round(stats.minDishPriceInr)} to ₹${Math.round(stats.maxDishPriceInr)}.` : ''}${stats.avgPrepTimeMins ? ` Most plates are cooked fresh to order in approximately ${stats.avgPrepTimeMins} minutes.` : ''}`
      : `Every dish at ${brand} is clearly labelled with dietary tags, ingredients, and transparent portion pricing on our live digital menu.`;

  const zoneNames = diningZones
    .map((z) => z.name)
    .filter(Boolean)
    .slice(0, 4);
  const seatingAnswer = [
    'Walk-in guests are warmly welcomed throughout our operating hours, and for large family feasts or celebrations you can coordinate directly with our team via the Contact page.',
    stats.totalTables > 0
      ? `Our floor plan features ${stats.totalTables} table${stats.totalTables === 1 ? '' : 's'}${stats.totalSeats > 0 ? ` (${stats.totalSeats} total seats)` : ''}${zoneNames.length > 0 ? ` across ${zoneNames.join(', ')}` : ''}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const billingAnswer = [
    `Menu prices are listed transparently${restaurant.taxRatePercent > 0 ? `, with ${restaurant.taxRatePercent}% GST` : ''}${restaurant.serviceChargePercent > 0 ? ` and ${restaurant.serviceChargePercent}% service charge` : ' and zero service charge'} clearly itemized on your receipt.`,
    restaurant.primaryQrToken
      ? 'At your table, you can also browse live availability and place orders smoothly using our Digital QR Menu.'
      : restaurant.onlineOrderingEnabled
        ? 'Digital ordering is active for convenient service.'
        : '',
    restaurant.gstin ? `Official GST billing is issued under GSTIN ${restaurant.gstin}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const rewardsAnswer = [
    `We focus on honest everyday pricing and direct guest hospitality at ${brand}.`,
    activeCoupons.length > 0
      ? `Right now, ${activeCoupons.length} active dining offer${activeCoupons.length === 1 ? ' is' : 's are'} available on this page (${activeCoupons.map((c) => c.code).join(', ')}) and can be applied directly during checkout.`
      : 'Seasonal dining privileges and promo codes published by our team automatically appear on our website whenever active.',
  ]
    .filter(Boolean)
    .join(' ');

  return [
    {
      id: 'hours-location',
      question: `What are ${brand}'s opening hours and location?`,
      answer: locationAnswer,
    },
    {
      id: 'menu-dietary',
      question: 'What vegetarian, non-vegetarian options and price range do you offer?',
      answer: menuAnswer,
    },
    {
      id: 'seating-groups',
      question: 'How do dining spaces, walk-ins, and group gatherings work?',
      answer: seatingAnswer,
    },
    {
      id: 'billing-ordering',
      question: 'What taxes, service charges, and digital ordering options apply?',
      answer: billingAnswer,
    },
    {
      id: 'loyalty-offers',
      question: 'Do you offer active dining promo codes or offers?',
      answer: rewardsAnswer,
    },
  ];
}

export interface StoryEditorialContent {
  leadParagraphs: string[];
  kitchenPillars: Array<{ number: string; title: string; body: string }>;
  dailyRhythm: Array<{ phase: string; title: string; body: string }>;
  commitments: Array<{ title: string; body: string }>;
}

/**
 * Generates rich, text-only editorial storytelling for the Our Story page,
 * uniform in quality across all restaurants while automatically grounded in
 * each shop's real catalog, capacity, billing transparency, and team.
 */
export function buildStoryEditorialContent(
  site: PublicRestaurantSitePayload
): StoryEditorialContent {
  const { restaurant, stats } = site;
  const brand = restaurant.name.trim() || 'Our Restaurant';
  const cityPhrase = restaurant.city ? ` in ${restaurant.city}` : '';

  const primaryStory = sanitizePublicWebsiteDescription(
    restaurant.description,
    `${brand} was founded around a timeless belief: great hospitality needs no pretension—only fresh seasonal ingredients, disciplined kitchen craft, and a warm dining room where guests feel genuinely cared for.`
  );

  const menuBreadthParagraph =
    stats.totalDishes > 0
      ? `Today, our kitchen prepares ${stats.totalDishes} thoughtfully curated dish${stats.totalDishes === 1 ? '' : 'es'} across ${Math.max(stats.totalCategories, 1)} menu chapter${stats.totalCategories === 1 ? '' : 's'}${stats.vegDishCount > 0 && stats.nonVegDishCount > 0 ? `, balancing ${stats.vegDishCount} vegetarian and ${stats.nonVegDishCount} non-vegetarian recipes` : ''}. Every plate is seasoned fresh to order rather than rushed from pre-cooked batches, preserving real aroma, texture, and warmth all the way to your table.`
      : `Every recipe served at ${brand} reflects patience and balance—respecting traditional spice profiles while keeping portions generous, flavors honest, and service attentive for guests of every age.`;

  const roomParagraph =
    stats.totalSeats > 0
      ? `Whether you are stopping by for a quiet weekday lunch or bringing family together for a festive evening${cityPhrase}, our ${stats.totalTables} table${stats.totalTables === 1 ? '' : 's'} (${stats.totalSeats} total seats) are arranged for comfortable acoustics, unhurried conversation, and reliable hospitality from welcome to farewell.`
      : `Whether you visit for an everyday meal or a milestone celebration${cityPhrase}, our dining room is arranged around comfortable pacing, warm lighting, and attentive table service from welcome to farewell.`;

  return {
    leadParagraphs: [primaryStory, menuBreadthParagraph, roomParagraph],
    kitchenPillars: [
      {
        number: '01.',
        title: 'Fresh Ingredients, Honest Sourcing',
        body: `We begin every service with fresh produce, whole spices, and trusted pantry staples. Quality starts well before the stove is lit—ensuring clean flavors without artificial shortcuts.`,
      },
      {
        number: '02.',
        title: 'Cooked Fresh to Order',
        body: stats.avgPrepTimeMins
          ? `With an average preparation time of roughly ${stats.avgPrepTimeMins} minutes, each order is cooked and finished fresh when requested so courses arrive hot, fragrant, and balanced.`
          : 'Every dish is finished fresh to order upon confirmation so starters stay crisp, gravies stay vibrant, and breads arrive warm right from the kitchen.',
      },
      {
        number: '03.',
        title: 'Inclusive Dietary Care',
        body:
          stats.vegDishCount > 0 && stats.nonVegDishCount > 0
            ? `Our menu clearly distinguishes all ${stats.vegDishCount} vegetarian and ${stats.nonVegDishCount} non-vegetarian dishes alongside ingredient and allergen guidance so mixed-preference tables dine with complete confidence.`
            : 'Every menu item is clearly labeled with dietary guidance, ingredients, and portion sizes so every guest around the table can order effortlessly and safely.',
      },
      {
        number: '04.',
        title: 'Consistency Across Every Visit',
        body:
          stats.teamCount > 0
            ? `Backed by ${stats.teamCount} dedicated team member${stats.teamCount === 1 ? '' : 's'}, we follow disciplined kitchen and service checklists so your favorite dish tastes just as memorable on your tenth visit as on your first.`
            : 'We follow disciplined recipe standards and attentive floor coordination so every visit—weekday or weekend—delivers the same dependable warmth and flavor.',
      },
    ],
    dailyRhythm: [
      {
        phase: 'Preparation',
        title: 'Morning Pantry & Spice Craft',
        body: 'Before doors open, our kitchen inspects fresh deliveries, roasts and grinds aromatics, prepares slow-simmered bases, and verifies every menu item’s live availability.',
      },
      {
        phase: 'Midday & Afternoon',
        title: 'Crisp, Welcoming Lunch Service',
        body: `During daytime service (${restaurant.businessHours || 'daily service hours'}), we prioritize attentive pacing for office lunches, solo diners, and neighborhood families looking for wholesome, freshly cooked meals.`,
      },
      {
        phase: 'Evening & Celebrations',
        title: 'Unhurried Dinner Hospitality',
        body: 'As evening settles in, our dining room shifts into warm, unhurried hospitality—ideal for multi-course family feasts, intimate dinners, and celebratory gatherings around shared plates.',
      },
    ],
    commitments: [
      {
        title: 'Transparent Billing & Clear Policies',
        body: `Every receipt at ${brand} is clearly itemized with ${restaurant.taxRatePercent > 0 ? `${restaurant.taxRatePercent}% GST` : 'transparent pricing'}${restaurant.serviceChargePercent > 0 ? ` and ${restaurant.serviceChargePercent}% service charge` : ' and zero service charge'}${restaurant.gstin ? ` under registered GSTIN ${restaurant.gstin}` : ''}.`,
      },
      {
        title: 'Kitchen Hygiene & Food Safety',
        body: 'Strict food-handling standards, clean preparation stations, separate dietary care, and fresh daily stock rotation guide every hour of our kitchen operations.',
      },
      {
        title: 'Modern Convenience Without Losing Warmth',
        body: restaurant.primaryQrToken
          ? 'Technology serves our guests quietly—our live Digital QR Menu lets you browse real-time availability and order smoothly while our staff remain right by your table whenever you need a personal recommendation.'
          : 'Our official website keeps live menu prices, hours, and direct contact details always up to date so planning your next visit is simple and dependable.',
      },
      {
        title: 'Appreciating Returning Guests',
        body: `Every guest impression—whether a quick compliment or constructive feedback—is read directly by ${brand}'s leadership so we continue earning your trust visit after visit.`,
      },
    ],
  };
}

export const DEFAULT_WEBSITE_FRONT_IMAGE =
  '/src/assets/images/site_tasting_spread_1797009773486.jpg';
const LEGACY_DEFAULT_COVER_PATHS = new Set([
  '/src/assets/images/hero_restaurant_interior_1796816384229.jpg',
  '/src/assets/images/site_luxury_hero_dining_1797009772729.jpg',
]);

/**
 * Resolves the restaurant's primary front/cover photograph consistently across
 * Home Hero, Craft Showcase, Menu Masthead, Our Story, Privacy Policy, and OG cards.
 */
export function resolveRestaurantFrontImage(
  coverImageUrl?: string | null,
  fallbackUrl: string = DEFAULT_WEBSITE_FRONT_IMAGE
): string {
  const trimmed = (coverImageUrl || '').trim();
  if (!trimmed || LEGACY_DEFAULT_COVER_PATHS.has(trimmed)) {
    return fallbackUrl;
  }
  return trimmed;
}

/**
 * Assembles the complete restaurant Photo Gallery page feed:
 * 1) Owner-uploaded Website Gallery photos (first & prioritized)
 * 2) Custom uploaded front/cover photo (if set)
 * 3) Live menu dish photos
 * 4) Curated hospitality fallback photos so the Gallery page is never empty
 */
export function buildFullWebsiteGallery(params: {
  restaurantName: string;
  coverImageUrl?: string | null;
  uploadedImages?: PublicWebsiteGalleryItem[];
  menuItems: PublicSiteMenuItem[];
  fallbacks: Array<{ url: string; caption: string; category: string }>;
}): GalleryPhoto[] {
  const seen = new Set<string>();
  const photos: GalleryPhoto[] = [];

  const pushUnique = (photo: GalleryPhoto) => {
    const key = photo.url.trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    photos.push(photo);
  };

  for (const item of params.uploadedImages || []) {
    if (item && item.url && item.url.trim()) {
      pushUnique({
        id: item.id,
        url: item.url.trim(),
        caption: (item.caption || '').trim() || `${params.restaurantName} gallery`,
        category: (item.category || '').trim() || 'Ambience',
        kind: 'uploaded',
      });
    }
  }

  const customCover = resolveRestaurantFrontImage(params.coverImageUrl, '');
  if (customCover) {
    pushUnique({
      id: 'front-cover',
      url: customCover,
      caption: `${params.restaurantName} signature presentation`,
      category: 'Ambience',
      kind: 'cover',
    });
  }

  for (const dish of params.menuItems) {
    if (dish.imageUrl && dish.imageUrl.trim()) {
      pushUnique({
        id: `dish-${dish.id}`,
        url: dish.imageUrl.trim(),
        caption: dish.name,
        category: 'Signature Dishes',
        kind: 'dish',
      });
    }
  }

  if (photos.length < 6) {
    for (let i = 0; i < params.fallbacks.length; i += 1) {
      const fb = params.fallbacks[i];
      pushUnique({
        id: `editorial-${i}`,
        url: fb.url,
        caption: fb.caption,
        category: fb.category,
        kind: 'ambience',
      });
    }
  }

  return photos;
}

/**
 * Validates and normalizes Google Analytics / Google Ads Tag IDs (GA4 G-..., AW-..., GT-...).
 * Returns empty string if blank; returns null if malformed.
 */
export function normalizeGoogleTagId(raw?: string | null): string | null {
  const trimmed = (raw || '').trim().toUpperCase();
  if (!trimmed) return '';
  if (/^(G|AW|GT)-[A-Z0-9]{4,20}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Accepts either a raw Google Search Console verification token OR a pasted full
 * `<meta name="google-site-verification" content="..." />` snippet and extracts the clean token.
 */
export function extractGoogleVerificationCode(raw?: string | null): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const metaMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  const candidate = (metaMatch ? metaMatch[1] : trimmed).trim();
  if (/^[A-Za-z0-9._-]{8,128}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

export function buildRestaurantSitemapPath(slug: string): string {
  const safeSlug = encodeURIComponent((slug || '').trim().toLowerCase());
  return `/shop/${safeSlug}/sitemap.xml`;
}

export function buildRestaurantSitemapUrl(slug: string, origin = ''): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const path = buildRestaurantSitemapPath(slug);
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a standards-compliant XML Sitemap 0.9 document containing all 6 pages
 * for a restaurant website so Google Search Console can index it automatically.
 */
export function buildRestaurantSitemapXml(
  slug: string,
  origin: string,
  lastModIso: string = new Date().toISOString().slice(0, 10)
): string {
  const priorities: Record<WebsitePageKey, { priority: string; changefreq: string }> = {
    home: { priority: '1.0', changefreq: 'daily' },
    menu: { priority: '0.9', changefreq: 'daily' },
    gallery: { priority: '0.8', changefreq: 'weekly' },
    about: { priority: '0.7', changefreq: 'monthly' },
    contact: { priority: '0.8', changefreq: 'monthly' },
    privacy: { priority: '0.4', changefreq: 'yearly' },
  };

  const urlNodes = WEBSITE_PAGES.map((page) => {
    const loc = buildRestaurantWebsiteUrl(slug, page.key, origin);
    const meta = priorities[page.key];
    return [
      '  <url>',
      `    <loc>${escapeXmlText(loc)}</loc>`,
      `    <lastmod>${escapeXmlText(lastModIso)}</lastmod>`,
      `    <changefreq>${meta.changefreq}</changefreq>`,
      `    <priority>${meta.priority}</priority>`,
      '  </url>',
    ].join('\n');
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urlNodes,
    '</urlset>',
  ].join('\n');
}

export interface ResolvedWebsiteSeoMeta {
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  sitemapUrl: string;
  ogImage: string;
  googleTagId: string;
  googleSiteVerification: string;
}

/**
 * Builds optimal SEO title, description, canonical URL, OpenGraph image, and Google Tag
 * metadata for any of the 6 restaurant website pages.
 */
export function buildRestaurantSeoMeta(params: {
  restaurant: {
    slug: string;
    name: string;
    tagline?: string;
    description?: string;
    city?: string;
    address?: string;
    coverImageUrl?: string;
    seo?: Partial<PublicWebsiteSeoConfig>;
  };
  page: WebsitePageKey;
  origin: string;
}): ResolvedWebsiteSeoMeta {
  const { restaurant, page, origin } = params;
  const brand = restaurant.name.trim() || 'Restaurant';
  const seo = restaurant.seo || {};
  const pageMeta = WEBSITE_PAGES.find((p) => p.key === page) || WEBSITE_PAGES[0];
  const canonicalUrl = buildRestaurantWebsiteUrl(restaurant.slug, page, origin);
  const sitemapUrl = buildRestaurantSitemapUrl(restaurant.slug, origin);

  const defaultHomeTitle = restaurant.tagline?.trim()
    ? `${brand} — ${restaurant.tagline.trim()}`
    : restaurant.city?.trim()
      ? `${brand} · Official Restaurant & Live Menu in ${restaurant.city.trim()}`
      : `${brand} · Official Restaurant Website & Live Menu`;

  const customTitle = (seo.metaTitle || '').trim();
  const title =
    page === 'home'
      ? customTitle || defaultHomeTitle
      : `${pageMeta.label} · ${brand}${restaurant.city?.trim() ? ` (${restaurant.city.trim()})` : ''}`;

  const fallbackDesc = sanitizePublicWebsiteDescription(
    restaurant.description,
    `Discover ${brand}${restaurant.city ? ` in ${restaurant.city}` : ''} — explore our live menu, photo gallery, dining hours, and direct contact desk.`
  );
  const customDesc = (seo.metaDescription || '').trim();
  const description =
    page === 'home'
      ? (customDesc || fallbackDesc).slice(0, 160)
      : `${pageMeta.description} at ${brand}${restaurant.city ? `, ${restaurant.city}` : ''}.`.slice(
          0,
          160
        );

  const autoKeywords = [
    brand,
    page !== 'home' ? pageMeta.label : '',
    restaurant.city,
    restaurant.tagline,
    'restaurant menu',
    'dining',
    'food gallery',
  ]
    .filter(Boolean)
    .join(', ');

  const keywords = page === 'home' ? (seo.keywords || '').trim() || autoKeywords : autoKeywords;

  const frontImage = resolveRestaurantFrontImage(restaurant.coverImageUrl);
  const ogImage =
    frontImage.startsWith('http://') || frontImage.startsWith('https://') || frontImage.startsWith('data:')
      ? frontImage
      : `${origin.replace(/\/+$/, '')}${frontImage.startsWith('/') ? '' : '/'}${frontImage}`;

  return {
    title,
    description,
    keywords,
    canonicalUrl,
    sitemapUrl,
    ogImage,
    googleTagId: normalizeGoogleTagId(seo.googleTagId) || '',
    googleSiteVerification: extractGoogleVerificationCode(seo.googleSiteVerification) || '',
  };
}

/**
 * Generates Schema.org Restaurant structured data (JSON-LD) for rich Google Search snippets.
 */
export function buildRestaurantJsonLd(
  site: Pick<PublicRestaurantSitePayload, 'restaurant' | 'stats'>,
  origin: string
): Record<string, unknown> {
  const { restaurant, stats } = site;
  const homeUrl = buildRestaurantWebsiteUrl(restaurant.slug, 'home', origin);
  const menuUrl = buildRestaurantWebsiteUrl(restaurant.slug, 'menu', origin);
  const frontImage = resolveRestaurantFrontImage(restaurant.coverImageUrl);
  const imageUrl =
    frontImage.startsWith('http://') || frontImage.startsWith('https://')
      ? frontImage
      : frontImage.startsWith('data:')
        ? undefined
        : `${origin.replace(/\/+$/, '')}${frontImage.startsWith('/') ? '' : '/'}${frontImage}`;

  const priceRange =
    stats.minDishPriceInr != null && stats.maxDishPriceInr != null
      ? `₹${Math.round(stats.minDishPriceInr)}–₹${Math.round(stats.maxDishPriceInr)}`
      : '₹₹';

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: restaurant.name,
    description: sanitizePublicWebsiteDescription(
      restaurant.description,
      `Official dining website for ${restaurant.name}.`
    ),
    url: homeUrl,
    hasMenu: menuUrl,
    priceRange,
    servesCuisine: restaurant.tagline || 'Indian & Contemporary Dining',
  };

  if (imageUrl) schema.image = imageUrl;
  if (restaurant.phone) schema.telephone = restaurant.phone;
  if (restaurant.businessHours) schema.openingHours = restaurant.businessHours;
  if (restaurant.address || restaurant.city) {
    schema.address = {
      '@type': 'PostalAddress',
      streetAddress: restaurant.address || restaurant.city,
      addressLocality: restaurant.city || undefined,
      addressCountry: 'IN',
    };
  }
  if (stats.averageRating && stats.reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: stats.averageRating,
      reviewCount: stats.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}



