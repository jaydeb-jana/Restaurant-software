import { useState } from 'react';
import { RESTOCRAFT_ICON_MARK } from '../brand/RestoCraftBrand';

export const RESTOCRAFT_IMAGES = {
  heroPos: '/src/assets/images/restocraft_hero_pos_1797521904253.jpg',
  qrStandee: '/src/assets/images/restocraft_qr_standee_1797521906282.jpg',
  kdsKitchen: '/src/assets/images/restocraft_kds_kitchen_1797521909187.jpg',
  billingTerminal: '/src/assets/images/restocraft_billing_terminal_1797521908146.jpg',
  diningLounge: '/src/assets/images/restocraft_dining_lounge_1797521907804.jpg',
  waiterService: '/src/assets/images/restocraft_waiter_service_1797521907987.jpg',
  analyticsLaptop: '/src/assets/images/restocraft_analytics_laptop_1797523365357.jpg',
  inventoryBom: '/src/assets/images/restocraft_inventory_bom_1797523364964.jpg',
  websiteSubdomain: '/src/assets/images/restocraft_website_subdomain_1797523365142.jpg',
  cleaningFloor: '/src/assets/images/restocraft_cleaning_floor_1797523366464.jpg',
  cafeBar: '/src/assets/images/restocraft_cafe_bar_1797524603837.jpg',
  cloudKitchen: '/src/assets/images/restocraft_cloud_kitchen_1797524602110.jpg',
  printerSoundbox: '/src/assets/images/restocraft_printer_soundbox_1797524603789.jpg',
  securityDesk: '/src/assets/images/restocraft_security_desk_1797524604808.jpg',
  onboardingDesk: '/src/assets/images/restocraft_onboarding_desk_1797524604459.jpg',
  customersDining: '/src/assets/images/restocraft_customers_dining_1797524607996.jpg',
} as const;

export function BrandedImage({
  src,
  alt,
  caption,
  aspectClassName = 'aspect-[4/3]',
  className = '',
}: {
  src: string;
  alt: string;
  caption?: string;
  aspectClassName?: string;
  className?: string;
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
              className="w-12 h-12 object-contain opacity-90"
            />
            <span className="text-xs font-medium text-stone-300 max-w-xs">{alt}</span>
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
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
