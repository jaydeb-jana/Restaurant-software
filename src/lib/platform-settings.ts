export type PlatformFeatureFlags = {
  onlineOrdering: boolean;
  qrOrdering: boolean;
  kitchenDisplay: boolean;
  waiterService: boolean;
  menuCatalog: boolean;
  restaurantWebsite: boolean;
  whatsappIntegration: boolean;
  aiAdvisor: boolean;
};

export type PlatformFeatureKey = keyof PlatformFeatureFlags;

export type PlatformFeatureGroupId = 'operations' | 'catalog';

export interface PlatformFeatureGroup {
  id: PlatformFeatureGroupId;
  title: string;
}

export const PLATFORM_FEATURE_GROUPS: PlatformFeatureGroup[] = [
  { id: 'operations', title: 'Ordering & Operations' },
  { id: 'catalog', title: 'Catalog, Websites & Tools' },
];

export interface PlatformSettingsDto {
  id: number;
  brandName: string;
  tagline: string;
  supportEmail: string;
  supportPhone: string;
  defaultCurrency: string;
  defaultTrialDays: number;
  registrationsEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  publicBannerEnabled: boolean;
  publicBannerText: string;
  publicBannerTone: 'info' | 'warning' | 'feature';
  featureFlagsJson: PlatformFeatureFlags;
  seoMetaTitle: string;
  seoMetaDescription: string;
  seoKeywords: string;
  googleAnalyticsId: string;
  googleSiteVerification: string;
  updatedByEmail: string;
  updatedAt: string;
}

export const DEFAULT_PLATFORM_FEATURE_FLAGS: PlatformFeatureFlags = {
  onlineOrdering: true,
  qrOrdering: true,
  kitchenDisplay: true,
  waiterService: true,
  menuCatalog: true,
  restaurantWebsite: true,
  whatsappIntegration: true,
  aiAdvisor: true,
};

export const PLATFORM_FEATURE_DEFINITIONS: Array<{
  key: PlatformFeatureKey;
  label: string;
  group: PlatformFeatureGroupId;
}> = [
  { key: 'onlineOrdering', label: 'Online Ordering', group: 'operations' },
  { key: 'qrOrdering', label: 'QR Table Ordering', group: 'operations' },
  { key: 'kitchenDisplay', label: 'Kitchen Display (KDS)', group: 'operations' },
  { key: 'waiterService', label: 'Waiter Service', group: 'operations' },
  { key: 'menuCatalog', label: 'Menu Catalog', group: 'catalog' },
  { key: 'restaurantWebsite', label: 'Shop Websites', group: 'catalog' },
  { key: 'whatsappIntegration', label: 'WhatsApp Tools', group: 'catalog' },
  { key: 'aiAdvisor', label: 'AI Advisor', group: 'catalog' },
];

export const DEFAULT_PLATFORM_SETTINGS: Omit<PlatformSettingsDto, 'updatedAt'> = {
  id: 1,
  brandName: 'RestoCraft',
  tagline: 'Restaurant Management & Automation',
  supportEmail: 'help.ecomart01@gmail.com',
  supportPhone: '',
  defaultCurrency: 'INR',
  defaultTrialDays: 14,
  registrationsEnabled: true,
  maintenanceMode: false,
  maintenanceMessage: 'Scheduled maintenance in progress. Please check back shortly.',
  publicBannerEnabled: false,
  publicBannerText: '',
  publicBannerTone: 'info',
  featureFlagsJson: { ...DEFAULT_PLATFORM_FEATURE_FLAGS },
  seoMetaTitle: '',
  seoMetaDescription: '',
  seoKeywords: '',
  googleAnalyticsId: '',
  googleSiteVerification: '',
  updatedByEmail: '',
};

export function normalizePlatformFeatureFlags(
  raw?: Partial<PlatformFeatureFlags> | null
): PlatformFeatureFlags {
  return {
    onlineOrdering: raw?.onlineOrdering !== false,
    qrOrdering: raw?.qrOrdering !== false,
    kitchenDisplay: raw?.kitchenDisplay !== false,
    waiterService: raw?.waiterService !== false,
    menuCatalog: raw?.menuCatalog !== false,
    restaurantWebsite: raw?.restaurantWebsite !== false,
    whatsappIntegration: raw?.whatsappIntegration !== false,
    aiAdvisor: raw?.aiAdvisor !== false,
  };
}

export function getPlatformFeatureLabel(key: PlatformFeatureKey): string {
  return PLATFORM_FEATURE_DEFINITIONS.find((f) => f.key === key)?.label || 'This module';
}

export function getRequiredPlatformFlagForRoute(pathname: string): PlatformFeatureKey | null {
  if (pathname === '/kds' || pathname.startsWith('/kds/')) return 'kitchenDisplay';
  if (pathname === '/waiter' || pathname.startsWith('/waiter/')) return 'waiterService';
  if (pathname === '/menu' || pathname.startsWith('/menu/')) return 'menuCatalog';
  if (pathname === '/website' || pathname.startsWith('/website/')) return 'restaurantWebsite';
  if (
    pathname === '/whatsapp' ||
    pathname.startsWith('/whatsapp/') ||
    pathname === '/integrations' ||
    pathname.startsWith('/integrations/')
  ) {
    return 'whatsappIntegration';
  }
  if (pathname === '/ai-advisor' || pathname.startsWith('/ai-advisor/')) return 'aiAdvisor';
  if (pathname.startsWith('/qr/')) return 'qrOrdering';
  if (pathname.startsWith('/shop/') || pathname.startsWith('/site/')) return 'restaurantWebsite';
  return null;
}
