import { useState } from 'react';
import { RESTOCRAFT_ICON_MARK } from '../brand/RestoCraftBrand';

export const RESTOCRAFT_IMAGES = {
  heroPos: '/src/assets/images/restocraft-hero-pos.webp',
  qrStandee: '/src/assets/images/restocraft-qr-standee.webp',
  kdsKitchen: '/src/assets/images/restocraft-kds-kitchen.webp',
  billingTerminal: '/src/assets/images/restocraft-billing-terminal.webp',
  diningLounge: '/src/assets/images/restocraft-dining-lounge.webp',
  waiterService: '/src/assets/images/restocraft-waiter-service.webp',
  analyticsLaptop: '/src/assets/images/restocraft-analytics-laptop.webp',
  inventoryBom: '/src/assets/images/restocraft-inventory-bom.webp',
  websiteSubdomain: '/src/assets/images/restocraft-website-subdomain.webp',
  cleaningFloor: '/src/assets/images/restocraft-cleaning-floor.webp',
  cafeBar: '/src/assets/images/restocraft-cafe-bar.webp',
  cloudKitchen: '/src/assets/images/restocraft-cloud-kitchen.webp',
  printerSoundbox: '/src/assets/images/restocraft-printer-soundbox.webp',
  securityDesk: '/src/assets/images/restocraft-security-desk.webp',
  onboardingDesk: '/src/assets/images/restocraft-onboarding-desk.webp',
  customersDining: '/src/assets/images/restocraft-customers-dining.webp',
} as const;

function buildResponsiveSrcSet(src: string): string | undefined {
  if (!src.endsWith('.webp')) return undefined;
  const mobileSrc = src.replace(/\.webp$/, '-640.webp');
  return `${mobileSrc} 640w, ${src} 1200w`;
}

export function BrandedImage({
  src,
  alt,
  caption,
  aspectClassName = 'aspect-[4/3]',
  className = '',
  priority = false,
}: {
  src: string;
  alt: string;
  caption?: string;
  aspectClassName?: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure
      className={`group relative overflow-hidden rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#141A20] shadow-sm ${className}`}
    >
      <div className={`relative w-full ${aspectClassName} overflow-hidden bg-stone-900`}>
        {failed ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-gradient-to-br from-[#0D1B2A] via-[#181F26] to-[#271C15]">
            <img
              src={RESTOCRAFT_ICON_MARK}
              alt="RestoCraft"
              loading="lazy"
              decoding="async"
              className="w-12 h-12 object-contain opacity-90"
            />
            <span className="text-xs font-medium text-stone-300 max-w-xs">{alt}</span>
          </div>
        ) : (
          <img
            src={src}
            srcSet={buildResponsiveSrcSet(src)}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 600px"
            width={1200}
            height={750}
            alt={alt}
            loading={priority ? 'eager' : 'lazy'}
            decoding={priority ? 'sync' : 'async'}
            fetchPriority={priority ? 'high' : 'auto'}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
          />
        )}
      </div>

      {caption && (
        <figcaption className="px-4 py-2.5 bg-white/95 dark:bg-[#161C23]/95 border-t border-stone-200/80 dark:border-stone-800 text-[11px] font-medium text-stone-600 dark:text-stone-300 flex items-center justify-between gap-3">
          <span className="truncate">{caption}</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-400 shrink-0">
            RestoCraft
          </span>
        </figcaption>
      )}
    </figure>
  );
}
