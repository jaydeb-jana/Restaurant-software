import { formatInr, roundInr } from './restaurant-engine';

export interface MenuPriceVariant {
  name: string;
  priceDelta: number;
  offerPrice?: number | null;
}

export interface VariantPriceDraft {
  id: string;
  name: string;
  price: string;
  offerPrice?: string;
}

export interface MenuAddon {
  name: string;
  price: number;
}

export interface AddonDraft {
  id: string;
  name: string;
  price: string;
}

export interface ResolvedPricePair {
  originalPriceInr: number;
  sellingPriceInr: number;
  hasOffer: boolean;
  discountPercent: number;
}

export interface DishCardDisplayPricing {
  sellingDisplay: string;
  originalDisplay: string | null;
  hasOffer: boolean;
  maxDiscountPercent: number;
}

export const MAX_PRICE_VARIANTS = 20;
export const MAX_MENU_ADDONS = 20;

let draftCounter = 0;

export function createVariantDraft(
  name = '',
  price = '',
  offerPrice = ''
): VariantPriceDraft {
  draftCounter += 1;
  return {
    id: `variant-draft-${draftCounter}`,
    name,
    price,
    offerPrice,
  };
}

export function createAddonDraft(name = '', price = ''): AddonDraft {
  draftCounter += 1;
  return {
    id: `addon-draft-${draftCounter}`,
    name,
    price,
  };
}

/**
 * Resolves the original (regular) price in INR for a menu item variant,
 * clamping safely to at least ₹1 if an invalid negative delta is ever encountered.
 */
export function resolveEffectiveVariantPrice(
  basePriceInr: number,
  variant: Pick<MenuPriceVariant, 'priceDelta'> | null | undefined
): number {
  const safeBase = Number.isFinite(basePriceInr) && basePriceInr > 0 ? basePriceInr : 1;
  if (!variant || !Number.isFinite(variant.priceDelta)) {
    return roundInr(safeBase);
  }
  return Math.max(1, roundInr(safeBase + variant.priceDelta));
}

/**
 * Computes original vs selling offer pricing for a single rupee amount and optional offer price.
 * An offer is active strictly when `offerPriceInr` is finite, > 0, and < `originalPriceInr`.
 */
export function resolveOfferPricing(
  originalPriceInr: number,
  offerPriceInr: number | null | undefined
): ResolvedPricePair {
  const safeOriginal =
    Number.isFinite(originalPriceInr) && originalPriceInr > 0 ? roundInr(originalPriceInr) : 1;

  if (
    typeof offerPriceInr === 'number' &&
    Number.isFinite(offerPriceInr) &&
    offerPriceInr > 0 &&
    roundInr(offerPriceInr) < safeOriginal
  ) {
    const safeOffer = roundInr(offerPriceInr);
    const discountPercent = Math.max(
      1,
      Math.round(((safeOriginal - safeOffer) / safeOriginal) * 100)
    );
    return {
      originalPriceInr: safeOriginal,
      sellingPriceInr: safeOffer,
      hasOffer: true,
      discountPercent,
    };
  }

  return {
    originalPriceInr: safeOriginal,
    sellingPriceInr: safeOriginal,
    hasOffer: false,
    discountPercent: 0,
  };
}

/**
 * Resolves the authoritative original & selling (offer) price for a dish + optional variant.
 * - If a variant is provided and has its own valid `offerPrice`, uses that variant's offer price.
 * - If no variants exist (single-price dish), uses the dish's `offerPriceInr`.
 */
export function resolveVariantSellingPricing(
  basePriceInr: number,
  variant: Pick<MenuPriceVariant, 'priceDelta' | 'offerPrice'> | null | undefined,
  itemOfferPriceInr?: number | null
): ResolvedPricePair {
  const original = resolveEffectiveVariantPrice(basePriceInr, variant);
  if (variant) {
    return resolveOfferPricing(original, variant.offerPrice ?? null);
  }
  return resolveOfferPricing(original, itemOfferPriceInr ?? null);
}

/**
 * Converts persisted `{ name, priceDelta, offerPrice }[]` variants into UI form drafts
 * showing exact rupee selling prices (e.g. `450`, `850`) and optional offer prices.
 */
export function variantsToPriceDrafts(
  basePriceInr: number,
  variantsJson: MenuPriceVariant[] | null | undefined
): VariantPriceDraft[] {
  if (!Array.isArray(variantsJson) || variantsJson.length === 0) {
    return [];
  }
  return variantsJson.map((v) => {
    const regularPrice = resolveEffectiveVariantPrice(basePriceInr, v);
    const validOffer =
      typeof v.offerPrice === 'number' &&
      Number.isFinite(v.offerPrice) &&
      v.offerPrice > 0 &&
      v.offerPrice < regularPrice
        ? String(roundInr(v.offerPrice))
        : '';
    return createVariantDraft(v.name || '', String(regularPrice), validOffer);
  });
}

/**
 * Creates two clean starter rows when the owner ticks "Multiple Prices / Portions"
 * on an item that does not yet have any saved price options.
 */
export function createStarterVariantDrafts(): VariantPriceDraft[] {
  return [createVariantDraft('', '', ''), createVariantDraft('', '', '')];
}

/**
 * Creates two clean starter rows when the owner ticks "Add-ons & Extras".
 */
export function createStarterAddonDrafts(): AddonDraft[] {
  return [createAddonDraft('', ''), createAddonDraft('', '')];
}

export function addonsToDrafts(addonsJson: MenuAddon[] | null | undefined): AddonDraft[] {
  if (!Array.isArray(addonsJson) || addonsJson.length === 0) {
    return [];
  }
  return addonsJson.map((a) =>
    createAddonDraft(a.name || '', String(Math.max(0, roundInr(Number(a.price) || 0))))
  );
}

export function isAddonFree(price: number | string | null | undefined): boolean {
  if (price === '' || price === null || price === undefined) return true;
  const n = Number(price);
  return Number.isFinite(n) && n === 0;
}

export function formatAddonPriceLabel(price: number): string {
  const safe = Number.isFinite(price) && price > 0 ? roundInr(price) : 0;
  return safe === 0 ? 'Free' : `+${formatInr(safe)}`;
}

/**
 * Computes the canonical base price (minimum valid regular price across configured options)
 * while Multiple Prices mode is enabled and the Base Price field is disabled.
 */
export function resolveBasePriceFromDrafts(drafts: VariantPriceDraft[]): number | null {
  const validPrices = drafts
    .map((row) => Number(row.price))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => roundInr(n));
  if (validPrices.length === 0) return null;
  return Math.min(...validPrices);
}

export type BuildVariantsResult =
  | {
      ok: true;
      basePriceInr: number;
      offerPriceInr: number | null;
      variantsJson: MenuPriceVariant[];
    }
  | { ok: false; error: string };

/**
 * Validates the user's multi-price + special offer editor fields and converts them into the
 * canonical `{ basePriceInr, offerPriceInr, variantsJson }` payload compatible with POS,
 * QR Menu, Public Website, and server-side order pricing.
 */
export function buildVariantsPayloadFromDrafts(
  enabled: boolean,
  basePriceInr: number,
  drafts: VariantPriceDraft[],
  specialOfferEnabled = false,
  singleOfferPriceInput = ''
): BuildVariantsResult {
  if (!enabled) {
    if (!Number.isFinite(basePriceInr) || basePriceInr <= 0) {
      return { ok: false, error: 'Enter a valid Base Price greater than 0.' };
    }
    const normalizedBase = roundInr(basePriceInr);

    if (!specialOfferEnabled) {
      return { ok: true, basePriceInr: normalizedBase, offerPriceInr: null, variantsJson: [] };
    }

    const offerVal = Number(singleOfferPriceInput);
    if (singleOfferPriceInput.trim() === '' || !Number.isFinite(offerVal) || offerVal <= 0) {
      return {
        ok: false,
        error: 'Enter a valid Offer Price greater than ₹0, or uncheck Special Offer.',
      };
    }
    const normalizedOffer = roundInr(offerVal);
    if (normalizedOffer >= normalizedBase) {
      return {
        ok: false,
        error: `Offer Price (${formatInr(normalizedOffer)}) must be lower than Base Price (${formatInr(normalizedBase)}).`,
      };
    }

    return {
      ok: true,
      basePriceInr: normalizedBase,
      offerPriceInr: normalizedOffer,
      variantsJson: [],
    };
  }

  // Ignore rows that are completely blank
  const populated = drafts.filter(
    (row) =>
      row.name.trim() !== '' ||
      row.price.trim() !== '' ||
      (row.offerPrice || '').trim() !== ''
  );
  if (populated.length === 0) {
    return {
      ok: false,
      error: 'Add at least one portion name and price, or uncheck Multiple Prices.',
    };
  }

  if (populated.length > MAX_PRICE_VARIANTS) {
    return {
      ok: false,
      error: `You can add up to ${MAX_PRICE_VARIANTS} price options per dish.`,
    };
  }

  const seenNames = new Set<string>();
  const validatedRows: Array<{
    name: string;
    sellingPrice: number;
    offerPrice?: number | null;
  }> = [];
  let validVariantOffersCount = 0;

  for (let i = 0; i < populated.length; i += 1) {
    const row = populated[i];
    const trimmedName = row.name.trim();
    if (!trimmedName) {
      return {
        ok: false,
        error: `Enter a portion or size name for price option #${i + 1} (e.g. 1 Kg Biryani).`,
      };
    }
    if (trimmedName.length > 80) {
      return {
        ok: false,
        error: `Portion name "${trimmedName.slice(0, 24)}..." must be 80 characters or fewer.`,
      };
    }

    const normalizedKey = trimmedName.toLowerCase();
    if (seenNames.has(normalizedKey)) {
      return {
        ok: false,
        error: `Duplicate portion name "${trimmedName}". Each price option must have a unique label.`,
      };
    }
    seenNames.add(normalizedKey);

    const parsedPrice = Number(row.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      return {
        ok: false,
        error: `Enter a valid price greater than ₹0 for "${trimmedName}".`,
      };
    }
    const roundedPrice = roundInr(parsedPrice);

    let parsedOfferPrice: number | null = null;
    if (specialOfferEnabled && (row.offerPrice || '').trim() !== '') {
      const offerNum = Number(row.offerPrice);
      if (!Number.isFinite(offerNum) || offerNum <= 0) {
        return {
          ok: false,
          error: `Enter a valid Offer Price greater than ₹0 for "${trimmedName}".`,
        };
      }
      const roundedOffer = roundInr(offerNum);
      if (roundedOffer >= roundedPrice) {
        return {
          ok: false,
          error: `Offer Price for "${trimmedName}" must be lower than ${formatInr(roundedPrice)}.`,
        };
      }
      parsedOfferPrice = roundedOffer;
      validVariantOffersCount += 1;
    }

    validatedRows.push({
      name: trimmedName,
      sellingPrice: roundedPrice,
      offerPrice: parsedOfferPrice,
    });
  }

  if (specialOfferEnabled && validVariantOffersCount === 0) {
    return {
      ok: false,
      error: 'Enter an Offer Price for at least one portion, or uncheck Special Offer.',
    };
  }

  const canonicalBasePrice = Math.min(...validatedRows.map((r) => r.sellingPrice));
  const variantsJson: MenuPriceVariant[] = validatedRows.map((r) => ({
    name: r.name,
    priceDelta: roundInr(r.sellingPrice - canonicalBasePrice),
    ...(r.offerPrice !== null && r.offerPrice !== undefined ? { offerPrice: r.offerPrice } : {}),
  }));

  // Derive lowest effective offer price across portions for quick card sorting/reference if any
  const lowestSelling = Math.min(
    ...validatedRows.map((r) => (r.offerPrice != null ? r.offerPrice : r.sellingPrice))
  );
  const derivedOfferPrice =
    specialOfferEnabled && lowestSelling < canonicalBasePrice ? lowestSelling : null;

  return {
    ok: true,
    basePriceInr: canonicalBasePrice,
    offerPriceInr: derivedOfferPrice,
    variantsJson,
  };
}

export type BuildAddonsResult =
  | { ok: true; addonsJson: MenuAddon[] }
  | { ok: false; error: string };

/**
 * Validates and normalizes Menu Item Add-ons.
 * - Entering `0` or leaving Price empty sets `price: 0` (displayed as **Free** everywhere).
 * - Rejects negative numbers, missing names, or duplicate add-on names.
 */
export function buildAddonsPayloadFromDrafts(
  enabled: boolean,
  drafts: AddonDraft[]
): BuildAddonsResult {
  if (!enabled) {
    return { ok: true, addonsJson: [] };
  }

  const populated = drafts.filter(
    (row) => row.name.trim() !== '' || row.price.trim() !== ''
  );
  if (populated.length === 0) {
    return {
      ok: false,
      error: 'Add at least one add-on name (e.g. Extra Mozzarella), or uncheck Add-ons.',
    };
  }

  if (populated.length > MAX_MENU_ADDONS) {
    return {
      ok: false,
      error: `You can add up to ${MAX_MENU_ADDONS} add-ons per dish.`,
    };
  }

  const seenNames = new Set<string>();
  const addonsJson: MenuAddon[] = [];

  for (let i = 0; i < populated.length; i += 1) {
    const row = populated[i];
    const trimmedName = row.name.trim();
    if (!trimmedName) {
      return {
        ok: false,
        error: `Enter a name for add-on #${i + 1} (e.g. Extra Mozzarella, Extra Spicy).`,
      };
    }
    if (trimmedName.length > 80) {
      return {
        ok: false,
        error: `Add-on name "${trimmedName.slice(0, 24)}..." must be 80 characters or fewer.`,
      };
    }

    const key = trimmedName.toLowerCase();
    if (seenNames.has(key)) {
      return {
        ok: false,
        error: `Duplicate add-on "${trimmedName}". Each add-on must have a unique name.`,
      };
    }
    seenNames.add(key);

    const rawPrice = row.price.trim();
    const parsedPrice = rawPrice === '' ? 0 : Number(rawPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return {
        ok: false,
        error: `Enter ₹0 (Free) or a valid positive price for "${trimmedName}".`,
      };
    }

    addonsJson.push({
      name: trimmedName,
      price: parsedPrice === 0 ? 0 : roundInr(parsedPrice),
    });
  }

  return { ok: true, addonsJson };
}

/**
 * Formats a compact typographic summary of saved portion prices for Menu Catalog cards & rows,
 * e.g. "1 Kg Biryani ₹450 · 2 Kg Biryani ₹850" (using offer price when active).
 */
export function formatVariantPriceSummary(
  basePriceInr: number,
  variantsJson: MenuPriceVariant[] | null | undefined,
  maxItems = 3
): string {
  if (!Array.isArray(variantsJson) || variantsJson.length === 0) return '';
  const visible = variantsJson.slice(0, maxItems);
  const parts = visible.map((v) => {
    const pair = resolveVariantSellingPricing(basePriceInr, v);
    return `${v.name} ${formatInr(pair.sellingPriceInr)}`;
  });
  const remaining = variantsJson.length - visible.length;
  if (remaining > 0) {
    parts.push(`+${remaining} more`);
  }
  return parts.join(' · ');
}

/**
 * Formats a compact summary of add-ons for Menu Catalog cards & rows,
 * e.g. "Extra Mozzarella +₹45 · Extra Spicy Free".
 */
export function formatAddonSummary(
  addonsJson: MenuAddon[] | null | undefined,
  maxItems = 3
): string {
  if (!Array.isArray(addonsJson) || addonsJson.length === 0) return '';
  const visible = addonsJson.slice(0, maxItems);
  const parts = visible.map((a) => `${a.name} ${formatAddonPriceLabel(a.price)}`);
  const remaining = addonsJson.length - visible.length;
  if (remaining > 0) {
    parts.push(`+${remaining} more`);
  }
  return parts.join(' · ');
}

/**
 * Computes rich display pricing for dish cards (Catalog, POS, QR Menu, Public Website),
 * supporting strikethrough original prices when a Special Offer is active.
 */
export function resolveDishCardPricing(
  basePriceInr: number,
  variantsJson: MenuPriceVariant[] | null | undefined,
  offerPriceInr?: number | null
): DishCardDisplayPricing {
  if (!Array.isArray(variantsJson) || variantsJson.length === 0) {
    const pair = resolveOfferPricing(basePriceInr, offerPriceInr);
    return {
      sellingDisplay: formatInr(pair.sellingPriceInr),
      originalDisplay: pair.hasOffer ? formatInr(pair.originalPriceInr) : null,
      hasOffer: pair.hasOffer,
      maxDiscountPercent: pair.discountPercent,
    };
  }

  const pairs = variantsJson.map((v) => resolveVariantSellingPricing(basePriceInr, v));
  const sellingPrices = pairs.map((p) => p.sellingPriceInr);
  const originalPrices = pairs.map((p) => p.originalPriceInr);
  const hasOffer = pairs.some((p) => p.hasOffer);
  const maxDiscountPercent = Math.max(0, ...pairs.map((p) => p.discountPercent));

  const minSell = Math.min(...sellingPrices);
  const maxSell = Math.max(...sellingPrices);
  const sellingDisplay =
    minSell === maxSell ? formatInr(minSell) : `${formatInr(minSell)} – ${formatInr(maxSell)}`;

  let originalDisplay: string | null = null;
  if (hasOffer) {
    const minOrig = Math.min(...originalPrices);
    const maxOrig = Math.max(...originalPrices);
    originalDisplay =
      minOrig === maxOrig ? formatInr(minOrig) : `${formatInr(minOrig)} – ${formatInr(maxOrig)}`;
  }

  return {
    sellingDisplay,
    originalDisplay,
    hasOffer,
    maxDiscountPercent,
  };
}

/**
 * Computes a clean display selling price or price range for dish cards on POS, QR Menu & Website.
 */
export function formatDishDisplayPrice(
  basePriceInr: number,
  variantsJson: MenuPriceVariant[] | null | undefined,
  offerPriceInr?: number | null
): string {
  return resolveDishCardPricing(basePriceInr, variantsJson, offerPriceInr).sellingDisplay;
}
