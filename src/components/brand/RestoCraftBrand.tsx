import React from 'react';

export const BRAND_NAME = 'RestoCraft';
export const BRAND_TAGLINE = 'Restaurant Automation & Management';

/** Transparent RGBA horizontal lockup: R cloche icon + RestoCraft wordmark */
export const RESTOCRAFT_LOGO_HORIZONTAL =
  '/assets/aistudio/file_00000000473c82089c4dc291c14df6ec_69cbe174.png';

/** Transparent RGBA full lockup with tagline: R cloche icon + RestoCraft + Restaurant Automation & Management */
export const RESTOCRAFT_LOGO_FULL =
  '/assets/aistudio/file_00000000aa54821196925376430a1c02_8a120789.png';

/** Transparent RGBA square R cloche emblem */
export const RESTOCRAFT_ICON_MARK =
  '/assets/aistudio/file_000000001ae48208871448b294b2d1f3_e81cf945.png';

interface RestoCraftLogoProps {
  /** horizontal = emblem + RestoCraft; full = emblem + RestoCraft + tagline; icon = square R emblem */
  variant?: 'horizontal' | 'full' | 'icon';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Force light-on-dark typography when placed on permanently dark surfaces (e.g. dark hero overlay) */
  onDarkSurface?: boolean;
  className?: string;
}

const ICON_SIZES: Record<NonNullable<RestoCraftLogoProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
  xl: 'w-14 h-14',
};

const WORDMARK_TEXT: Record<NonNullable<RestoCraftLogoProps['size']>, string> = {
  xs: 'text-base',
  sm: 'text-lg',
  md: 'text-xl',
  lg: 'text-2xl',
  xl: 'text-3xl',
};

/**
 * Adaptive RestoCraft Brand Logo.
 * Uses the same crisp rounded emblem tile + high-contrast RestoCraft typography lockup
 * consistently across both Light Mode and Dark Mode.
 */
export function RestoCraftLogo({
  variant = 'horizontal',
  size = 'md',
  onDarkSurface = false,
  className = '',
}: RestoCraftLogoProps) {
  const tileSurfaceClass = onDarkSurface
    ? 'bg-white shadow-sm'
    : 'bg-white border border-stone-200/85 dark:border-white/15 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.10),0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-sm';

  if (variant === 'icon') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 rounded-xl p-1 ${tileSurfaceClass} ${ICON_SIZES[size]} ${className}`}
      >
        <img
          src={RESTOCRAFT_ICON_MARK}
          alt={BRAND_NAME}
          className="w-full h-full object-contain block select-none"
          draggable={false}
        />
      </span>
    );
  }

  const restoTextClass = onDarkSurface ? 'text-white' : 'text-[#0D1B2A] dark:text-white';
  const taglineTextClass = onDarkSurface
    ? 'text-stone-300'
    : 'text-stone-500 dark:text-stone-300';

  return (
    <span
      className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}
      aria-label={variant === 'full' ? `${BRAND_NAME} — ${BRAND_TAGLINE}` : BRAND_NAME}
    >
      <span
        className={`inline-flex items-center justify-center rounded-xl p-1 shrink-0 ${tileSurfaceClass} ${ICON_SIZES[size]}`}
      >
        <img
          src={RESTOCRAFT_ICON_MARK}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-contain block"
          draggable={false}
        />
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-display font-extrabold tracking-tight ${WORDMARK_TEXT[size]}`}>
          <span className={restoTextClass}>Resto</span>
          <span className="bg-gradient-to-r from-[#FF9900] to-[#FF4D00] bg-clip-text text-transparent">
            Craft
          </span>
        </span>
        {variant === 'full' && (
          <span className={`text-[10px] font-medium tracking-wide mt-1 ${taglineTextClass}`}>
            {BRAND_TAGLINE}
          </span>
        )}
      </span>
    </span>
  );
}

interface RestoCraftLoadingScreenProps {
  message?: string;
  sublabel?: string;
  fullScreen?: boolean;
}

/**
 * Branded, animated RestoCraft loading splash screen.
 * Designed for instant visual polish on both mobile and desktop screens.
 */
export function RestoCraftLoadingScreen({
  message = 'Preparing your workspace...',
  sublabel,
  fullScreen = true,
}: RestoCraftLoadingScreenProps) {
  return (
    <div
      data-testid="restocraft-loading-screen"
      role="status"
      aria-live="polite"
      className={`${
        fullScreen ? 'min-h-screen' : 'min-h-[360px] rounded-2xl'
      } relative w-full overflow-hidden bg-[#FAF8F4] dark:bg-[#0F1419] flex flex-col items-center justify-center px-6 py-12 select-none`}
    >
      {/* Subtle warm hospitality ambient backdrop glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full opacity-50 dark:opacity-25 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(255,122,0,0.22) 0%, rgba(255,168,0,0.08) 45%, rgba(250,248,244,0) 74%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Breathing Icon Emblem Card */}
        <div className="relative mb-6 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="restocraft-halo-pulse absolute inset-0 rounded-[26px] border-2 border-orange-500/35"
          />
          <div className="restocraft-float relative w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-[24px] bg-white border border-orange-200/70 shadow-[0_20px_48px_-14px_rgba(234,88,12,0.28),0_4px_12px_-2px_rgba(20,18,16,0.06)] p-2.5 flex items-center justify-center">
            <img
              src={RESTOCRAFT_ICON_MARK}
              alt={BRAND_NAME}
              className="w-full h-full object-contain block"
              draggable={false}
            />
          </div>
        </div>

        {/* Brand Wordmark + Tagline (pairs cleanly with the R emblem above, zero icon duplication) */}
        <div className="mb-6 flex flex-col items-center">
          <div className="font-display font-extrabold text-[2rem] sm:text-[2.25rem] tracking-tight leading-none">
            <span className="text-[#0D1B2A] dark:text-white">Resto</span>
            <span className="bg-gradient-to-r from-[#FF9500] via-[#FF5E00] to-[#F23800] bg-clip-text text-transparent">
              Craft
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2.5 text-[11px] sm:text-xs font-medium tracking-wide text-stone-600 dark:text-stone-400">
            <span aria-hidden="true" className="w-5 h-[2px] rounded-full bg-gradient-to-r from-[#FF9500] to-[#FF4D00]" />
            <span>{BRAND_TAGLINE}</span>
            <span aria-hidden="true" className="w-5 h-[2px] rounded-full bg-gradient-to-r from-[#FF4D00] to-[#FF9500]" />
          </div>
        </div>

        {/* Precision Animated Progress Rail */}
        <div className="w-48 sm:w-56 h-[3.5px] rounded-full bg-stone-200/90 dark:bg-stone-800 overflow-hidden relative mb-3.5">
          <div className="restocraft-progress-slide absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#FF9900] via-[#FF5E00] to-[#FF9900]" />
        </div>

        <p className="text-xs sm:text-[13px] font-medium text-stone-600 dark:text-stone-300 tracking-wide">
          {message}
        </p>
        {sublabel && (
          <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">{sublabel}</p>
        )}
      </div>
    </div>
  );
}
