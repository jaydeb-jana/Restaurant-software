import { useEffect } from 'react';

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
 * Branded, precision-animated RestoCraft loading splash screen.
 * Mirrors the pre-React index.html boot screen pixel-for-pixel so initial
 * load transitions seamlessly with zero layout shift.
 */
export function RestoCraftLoadingScreen({
  message = 'Loading...',
  sublabel,
  fullScreen = true,
}: RestoCraftLoadingScreenProps) {
  useEffect(() => {
    if (!fullScreen || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [fullScreen]);

  return (
    <div
      data-testid="restocraft-loading-screen"
      role="status"
      aria-live="polite"
      className={`${
        fullScreen
          ? 'fixed inset-0 z-[100] h-full h-[100dvh] pt-8 pb-[max(72px,calc(56px+env(safe-area-inset-bottom)))] overscroll-none touch-none'
          : 'relative min-h-[360px] rounded-2xl py-12'
      } w-full overflow-hidden bg-[#FAF8F4] dark:bg-[#0D1117] flex flex-col items-center justify-center px-6 select-none`}
    >
      {/* Whisper-soft porcelain radial warmth + fine architectural dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 dark:hidden"
        style={{
          backgroundImage:
            'radial-gradient(640px circle at 50% 42%, rgba(249,115,22,0.085), transparent 68%), radial-gradient(rgba(28,25,23,0.045) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 22px 22px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden dark:block"
        style={{
          backgroundImage:
            'radial-gradient(640px circle at 50% 42%, rgba(249,115,22,0.12), transparent 68%), radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 22px 22px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-[320px] w-full">
        {/* Precision Emblem Tile with Concentric Hairline Ring */}
        <div className="relative w-[84px] h-[84px] mb-[26px] flex items-center justify-center">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-[28px] border border-stone-900/[0.055] dark:border-white/[0.07]"
          />
          <span
            aria-hidden="true"
            className="restocraft-halo-pulse pointer-events-none absolute -inset-[2px] rounded-[24px] border border-orange-600/35"
          />
          <div className="relative w-[84px] h-[84px] rounded-[22px] bg-white border border-stone-200/95 dark:border-white/15 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_28px_-10px_rgba(15,23,42,0.12),0_22px_48px_-16px_rgba(234,88,12,0.18)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.35),0_18px_44px_-12px_rgba(249,115,22,0.28)] p-[11px] flex items-center justify-center">
            <img
              src={RESTOCRAFT_ICON_MARK}
              alt={BRAND_NAME}
              className="w-full h-full object-contain block"
              draggable={false}
            />
          </div>
        </div>

        {/* Crisp Brand Wordmark + Tracked Minimalist Tagline */}
        <div className="font-display font-extrabold text-[32px] tracking-[-0.03em] leading-none">
          <span className="text-[#0D1B2A] dark:text-white">Resto</span>
          <span className="bg-gradient-to-r from-[#FF8A00] to-[#F95300] bg-clip-text text-transparent">
            Craft
          </span>
        </div>
        <p className="mt-[10px] text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-500 dark:text-gray-400">
          {BRAND_TAGLINE}
        </p>

        {/* Ultra-Slim Precision Shimmer Rail */}
        <div
          aria-hidden="true"
          className="mt-[30px] w-[168px] h-[2.5px] rounded-full bg-stone-900/[0.08] dark:bg-white/10 overflow-hidden relative"
        >
          <div className="restocraft-progress-slide absolute inset-y-0 left-0 w-[48%] rounded-full bg-gradient-to-r from-orange-500/20 via-orange-600 to-orange-400/35" />
        </div>

        {/* Calm Status Copy */}
        <p className="mt-[14px] text-[12px] font-medium tracking-[0.01em] text-stone-600 dark:text-gray-300">
          {message}
        </p>
        {sublabel && (
          <p className="mt-1 text-[11px] text-stone-400 dark:text-gray-500">
            {sublabel}
          </p>
        )}
      </div>

      {/* Anchored Minimal Enterprise Footer (balanced on tall mobile screens) */}
      {fullScreen && (
        <div
          aria-hidden="true"
          className="absolute bottom-[max(24px,env(safe-area-inset-bottom))] inset-x-0 flex items-center justify-center gap-[7px] text-[10.5px] font-medium tracking-[0.04em] text-stone-400 dark:text-gray-500"
        >
          <span className="w-[5px] h-[5px] rounded-full bg-emerald-500" />
          <span>Secure Cloud Workspace</span>
        </div>
      )}
    </div>
  );
}

