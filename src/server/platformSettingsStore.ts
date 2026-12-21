import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformSettings } from '../db/schema.ts';
import {
  DEFAULT_PLATFORM_SETTINGS,
  normalizePlatformFeatureFlags,
  type PlatformSettingsDto,
} from '../lib/platform-settings.ts';

export async function getPlatformSettings(): Promise<PlatformSettingsDto> {
  try {
    const [row] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1))
      .limit(1);

    if (!row) {
      return {
        ...DEFAULT_PLATFORM_SETTINGS,
        updatedAt: new Date().toISOString(),
      };
    }

    const tone =
      row.publicBannerTone === 'warning' || row.publicBannerTone === 'feature'
        ? row.publicBannerTone
        : 'info';

    return {
      id: row.id,
      brandName: row.brandName || DEFAULT_PLATFORM_SETTINGS.brandName,
      tagline: row.tagline ?? DEFAULT_PLATFORM_SETTINGS.tagline,
      supportEmail: row.supportEmail ?? DEFAULT_PLATFORM_SETTINGS.supportEmail,
      supportPhone: row.supportPhone ?? '',
      defaultCurrency: row.defaultCurrency || 'INR',
      defaultTrialDays: Math.min(90, Math.max(1, Number(row.defaultTrialDays) || 14)),
      registrationsEnabled: row.registrationsEnabled !== false,
      maintenanceMode: Boolean(row.maintenanceMode),
      maintenanceMessage: row.maintenanceMessage || DEFAULT_PLATFORM_SETTINGS.maintenanceMessage,
      publicBannerEnabled: Boolean(row.publicBannerEnabled),
      publicBannerText: row.publicBannerText || '',
      publicBannerTone: tone,
      featureFlagsJson: normalizePlatformFeatureFlags(row.featureFlagsJson),
      seoMetaTitle: row.seoMetaTitle || '',
      seoMetaDescription: row.seoMetaDescription || '',
      seoKeywords: row.seoKeywords || '',
      googleAnalyticsId: row.googleAnalyticsId || '',
      googleSiteVerification: row.googleSiteVerification || '',
      updatedByEmail: row.updatedByEmail || '',
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : new Date().toISOString(),
    };
  } catch (err) {
    console.error('Failed to load platform_settings:', err);
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      updatedAt: new Date().toISOString(),
    };
  }
}
