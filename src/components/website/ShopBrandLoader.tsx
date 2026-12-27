import { useMemo } from 'react';
import { Store } from 'lucide-react';

export interface CachedShopBrand {
  name: string;
  logoUrl?: string;
  brandColor?: string;
}

const STORAGE_PREFIX = 'rc_shop_brand:';

export function formatShopNameFromSlug(slug: string): string {
  return decodeURIComponent(slug || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function saveCachedShopBrand(slug: string, brand: CachedShopBrand): void {
  if (!slug || typeof window === 'undefined') return;
  try {
    const payload: CachedShopBrand = {
      name: brand.name,
      logoUrl: brand.logoUrl || '',
      brandColor: brand.brandColor || '#B45309',
    };
    window.localStorage.setItem(`${STORAGE_PREFIX}${slug.toLowerCase()}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedShopBrand(slug: string): CachedShopBrand | null {
  if (typeof window === 'undefined') return null;
  const boot = (window as unknown as {
    __SHOP_BRAND_BOOT__?: { slug?: string; name?: string; logoUrl?: string; brandColor?: string };
  }).__SHOP_BRAND_BOOT__;
  if (boot?.name && (!slug || !boot.slug || boot.slug.toLowerCase() === slug.toLowerCase())) {
    return {
      name: boot.name,
      logoUrl: boot.logoUrl || '',
      brandColor: boot.brandColor || '#B45309',
    };
  }
  if (!slug) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${slug.toLowerCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedShopBrand;
    if (!parsed || typeof parsed !== 'object' || !parsed.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeHex(hex?: string): string {
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#B45309';
}

export function ShopBrandLoader({
  slug = '',
  restaurant,
}: {
  slug?: string;
  restaurant?: CachedShopBrand | null;
}) {
  const brand = useMemo<CachedShopBrand>(() => {
    if (restaurant?.name) return restaurant;
    const cached = getCachedShopBrand(slug);
    if (cached) return cached;
    return {
      name: formatShopNameFromSlug(slug) || 'Loading Menu',
      logoUrl: '',
      brandColor: '#B45309',
    };
  }, [slug, restaurant]);

  const accent = sanitizeHex(brand.brandColor);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading ${brand.name}`}
      className="fixed inset-0 z-50 min-h-[100dvh] w-full bg-[#FAF8F4] flex flex-col items-center justify-center p-6 text-center select-none"
    >
      {/* Soft ambient radial tint matching the shop's brand color */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-72 h-72 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: accent }}
      />

      <div className="relative z-10 flex flex-col items-center gap-5">
        {/* Centered Shop Logo Tile with Subtle Orbit Ring */}
        <div className="relative w-24 h-24 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-[26px] border-2 border-stone-200/70"
          />
          <div
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-[30px] border-2 border-transparent animate-spin"
            style={{
              borderTopColor: accent,
              borderRightColor: `${accent}44`,
              animationDuration: '1.15s',
            }}
          />
          <div className="w-20 h-20 rounded-[22px] bg-white border border-stone-200/80 shadow-[0_14px_34px_-12px_rgba(20,18,16,0.16)] flex items-center justify-center overflow-hidden p-2">
            {brand.logoUrl ? (
              <img
                src={brand.logoUrl}
                alt={brand.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            ) : (
              <div
                className="w-full h-full rounded-[14px] flex items-center justify-center text-white"
                style={{ backgroundColor: accent }}
              >
                <Store className="w-8 h-8" />
              </div>
            )}
          </div>
        </div>

        {/* Shop Name */}
        <div className="space-y-1.5 max-w-xs">
          <h1 className="font-editorial text-xl sm:text-2xl font-semibold text-stone-950 tracking-tight leading-snug">
            {brand.name}
          </h1>
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-stone-500">
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: accent }}
            />
            <span>Opening restaurant...</span>
          </div>
        </div>
      </div>
    </div>
  );
}
