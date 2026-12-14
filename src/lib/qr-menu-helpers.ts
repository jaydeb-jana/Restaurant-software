export interface QrFilterableDish {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  ingredientsSummary?: string;
  dietaryType: string;
}

export type QrDietFilter = 'all' | 'veg' | 'non_veg' | 'vegan';

const INTERNAL_WORKSPACE_PREFIX = /^official (?:rasoios|restocraft) workspace for\b/i;

/**
 * Picks clean guest-facing restaurant copy for the QR menu hero,
 * hiding internal workspace boilerplate descriptions.
 */
export function sanitizeGuestStorefrontSubtitle(
  tagline?: string | null,
  description?: string | null
): string {
  const cleanTagline = (tagline || '').trim();
  const cleanDescription = (description || '').trim();
  const isInternalBoilerplate = INTERNAL_WORKSPACE_PREFIX.test(cleanDescription);

  if (cleanTagline && !INTERNAL_WORKSPACE_PREFIX.test(cleanTagline)) {
    return cleanTagline;
  }
  if (cleanDescription && !isInternalBoilerplate) {
    return cleanDescription;
  }
  return '';
}

export interface QrHeroMeta {
  eyebrow: string;
  location: string;
  hours: string;
}

/**
 * Formats clean unboxed hero metadata for the customer QR menu without hanging dots
 * or empty placeholders.
 */
export function buildQrHeroMeta(params: {
  tableNumber?: string | null;
  zone?: string | null;
  address?: string | null;
  city?: string | null;
  businessHours?: string | null;
}): QrHeroMeta {
  const tableNum = (params.tableNumber || '').trim();
  const zone = (params.zone || '').trim();
  const tableLabel = tableNum
    ? /^table\b/i.test(tableNum)
      ? tableNum
      : `Table ${tableNum}`
    : '';
  const eyebrow = [tableLabel, zone].filter(Boolean).join(' · ');

  const rawAddress = (params.address || '').trim();
  const rawCity = (params.city || '').trim();
  const location = rawAddress || rawCity;

  const hours = (params.businessHours || '').trim();

  return { eyebrow, location, hours };
}

/**
 * Filters digital QR menu dishes by category, dietary preference, and guest search text.
 */
export function filterQrMenuItems<T extends QrFilterableDish>(
  items: T[],
  criteria: {
    categoryId: number | 'all';
    dietary: QrDietFilter;
    searchQuery: string;
  }
): T[] {
  const query = criteria.searchQuery.trim().toLowerCase();

  return items.filter((item) => {
    if (criteria.categoryId !== 'all' && item.categoryId !== criteria.categoryId) {
      return false;
    }
    if (criteria.dietary === 'veg' && item.dietaryType !== 'veg' && item.dietaryType !== 'vegan') {
      return false;
    }
    if (criteria.dietary === 'non_veg' && item.dietaryType !== 'non_veg') {
      return false;
    }
    if (criteria.dietary === 'vegan' && item.dietaryType !== 'vegan') {
      return false;
    }
    if (query) {
      const haystack = `${item.name} ${item.description || ''} ${item.ingredientsSummary || ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}
