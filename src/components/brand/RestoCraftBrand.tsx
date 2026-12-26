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
          ? 'fixed inset-0 z-[100] h-full h-[100dvh] py-8 overscroll-none touch-none'
          : 'relative min-h-[340px] rounded-2xl py-12'
      } w-full overflow-hidden bg-[#FAF9F7] dark:bg-[#0B0F14] flex flex-col items-center justify-center px-6 select-none`}
    >
      {/* Clean ambient radial glow + subtle architectural dot pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 dark:hidden"
        style={{
          backgroundImage:
            'radial-gradient(560px circle at 50% 46%, rgba(234,88,12,0.10), transparent 65%), radial-gradient(rgba(28,25,23,0.055) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 24px 24px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden dark:block"
        style={{
          backgroundImage:
            'radial-gradient(560px circle at 50% 46%, rgba(249,115,22,0.14), transparent 65%), radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 24px 24px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-[340px] w-full">
        {/* Elevated Emblem Tile with Subtle Pulse Halo */}
        <div className="relative w-20 h-20 mb-6 flex items-center justify-center">
          <span
            aria-hidden="true"
            className="restocraft-halo-pulse pointer-events-none absolute -inset-1.5 rounded-[26px] border-2 border-orange-500/35"
          />
          <div className="relative w-20 h-20 rounded-[22px] bg-white border border-stone-200/90 dark:border-white/15 shadow-[0_2px_6px_rgba(15,23,42,0.06),0_14px_32px_-12px_rgba(15,23,42,0.14),0_20px_44px_-16px_rgba(234,88,12,0.22)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.45),0_18px_40px_-14px_rgba(249,115,22,0.32)] p-2.5 flex items-center justify-center">
            <img
              src={RESTOCRAFT_ICON_MARK}
              alt={BRAND_NAME}
              className="w-full h-full object-contain block"
              draggable={false}
            />
          </div>
        </div>

        {/* Crisp Brand Wordmark & Tagline */}
        <div className="font-display font-extrabold text-[30px] sm:text-[34px] tracking-[-0.03em] leading-none">
          <span className="text-[#0D1B2A] dark:text-white">Resto</span>
          <span className="bg-gradient-to-r from-[#FF8A00] to-[#EA580C] bg-clip-text text-transparent">
            Craft
          </span>
        </div>
        <p className="mt-2.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-stone-500 dark:text-stone-400">
          {BRAND_TAGLINE}
        </p>

        {/* Crisp Visible Progress Rail */}
        <div
          aria-hidden="true"
          className="mt-7 w-[184px] h-[3.5px] rounded-full bg-stone-200/95 dark:bg-white/12 overflow-hidden relative shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]"
        >
          <div className="restocraft-progress-slide absolute inset-y-0 left-0 w-[46%] rounded-full bg-gradient-to-r from-amber-400 via-orange-600 to-amber-500" />
        </div>

        {/* Clear Status Copy */}
        <p className="mt-4 text-[13px] font-medium tracking-[0.005em] text-stone-700 dark:text-stone-200">
          {message}
        </p>
        {sublabel && (
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {sublabel}
          </p>
        )}
      </div>

      {/* Clean Centered Enterprise Footer */}
      {fullScreen && (
        <div
          aria-hidden="true"
          className="absolute bottom-[max(24px,env(safe-area-inset-bottom))] inset-x-0 flex items-center justify-center"
        >
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/75 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/10 backdrop-blur-sm text-[11px] font-medium tracking-[0.02em] text-stone-500 dark:text-stone-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Secure Cloud Workspace</span>
          </span>
        </div>
      )}
    </div>
  );
}

