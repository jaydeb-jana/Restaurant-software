import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function PublicPageHero({
  breadcrumbLabel,
  eyebrow,
  title,
  description,
  actions,
  aside,
  metricsStrip,
}: {
  breadcrumbLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
  aside?: ReactNode;
  metricsStrip?: Array<{ value: string; label: string }>;
}) {
  return (
    <section className="relative overflow-hidden border-b border-stone-200/80 dark:border-stone-800/80 bg-gradient-to-b from-white via-[#FBF9F5] to-[#F8F7F4] dark:from-[#141A20] dark:via-[#11161C] dark:to-[#0F1419]">
      {/* Subtle architectural warm top glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 w-[460px] h-[320px] rounded-full opacity-45 dark:opacity-20 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(217,119,6,0.16) 0%, rgba(180,83,9,0.04) 55%, transparent 75%)',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 lg:py-16">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mb-5"
        >
          <Link to="/" className="hover:text-[#0D1B2A] dark:hover:text-stone-200 transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span className="font-medium text-stone-800 dark:text-stone-200 truncate">
            {breadcrumbLabel}
          </span>
        </nav>

        <div
          className={
            aside
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center'
              : 'max-w-3xl'
          }
        >
          <div className={aside ? 'lg:col-span-6 space-y-4' : 'space-y-4'}>
            <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              {eyebrow}
            </div>
            <h1
              className="font-display text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight leading-[1.1] text-[#0D1B2A] dark:text-stone-50"
              style={{ textWrap: 'balance' }}
            >
              {title}
            </h1>
            <p className="text-sm sm:text-base lg:text-[17px] text-stone-600 dark:text-stone-300 leading-relaxed max-w-2xl">
              {description}
            </p>
            {actions && <div className="pt-2 flex flex-wrap items-center gap-3">{actions}</div>}
          </div>

          {aside && <div className="lg:col-span-6">{aside}</div>}
        </div>

        {metricsStrip && metricsStrip.length > 0 && (
          <div className="mt-8 sm:mt-10 pt-6 border-t border-stone-200/80 dark:border-stone-800/80 grid grid-cols-2 lg:grid-cols-4 gap-5">
            {metricsStrip.map((item) => (
              <div key={item.label}>
                <div className="font-mono-num text-xl sm:text-2xl font-bold text-[#0D1B2A] dark:text-stone-100">
                  {item.value}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
