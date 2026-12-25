export const ADMIN_PORTAL_LOGO_SRC = '/assets/aistudio/1797824118677_dd616155.png';

type AdminLogoSize = 'sm' | 'md' | 'lg' | 'xl';
type AdminLogoSurface = 'auto' | 'dark';

const SIZE_CLASS: Record<AdminLogoSize, string> = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-12 h-12 rounded-xl',
  xl: 'w-16 h-16 rounded-2xl',
};

const SURFACE_CLASS: Record<AdminLogoSurface, string> = {
  auto: 'bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:border-white/20 dark:ring-1 dark:ring-white/10 dark:shadow-[0_2px_10px_rgba(0,0,0,0.4)]',
  dark: 'bg-white border border-white/25 ring-1 ring-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.35)]',
};

export function AdminBrandLogo({
  size = 'md',
  surface = 'auto',
  className = '',
}: {
  size?: AdminLogoSize;
  surface?: AdminLogoSurface;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 p-0.5 ${SIZE_CLASS[size]} ${SURFACE_CLASS[surface]} ${className}`}
    >
      <img
        src={ADMIN_PORTAL_LOGO_SRC}
        alt="RestoCraft Admin Portal"
        decoding="async"
        draggable={false}
        className="w-full h-full object-contain scale-[1.12] select-none pointer-events-none"
      />
    </span>
  );
}
