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

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mb-6"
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
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center'
              : 'max-w-3xl'
          }
        >
          <div className={aside ? 'lg:col-span-6 space-y-5 animate-hero-fade-up' : 'space-y-5 animate-hero-fade-up'}>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50/90 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-800 dark:text-amber-300 shadow-[0_1px_2px_rgba(180,83,9,0.06)]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" aria-hidden="true" />
              <span>{eyebrow}</span>
            </div>
            <h1
              className="font-display text-3xl sm:text-4xl lg:text-[48px] font-extrabold tracking-[-0.025em] leading-[1.08] text-[#0D1B2A] dark:text-stone-50"
              style={{ textWrap: 'balance' }}
            >
              {title}
            </h1>
            <p className="text-[15px] sm:text-base lg:text-[17px] text-stone-600 dark:text-stone-300 leading-[1.7] max-w-2xl">
              {description}
            </p>
            {actions && <div className="pt-2 flex flex-wrap items-center gap-3">{actions}</div>}
          </div>

          {aside && (
            <div className="lg:col-span-6 relative animate-hero-fade-up-delay">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-[28px] bg-gradient-to-tr from-amber-500/10 via-transparent to-orange-400/10 blur-2xl"
              />
              <div className="relative [&>figure]:shadow-[0_20px_50px_-18px_rgba(28,25,23,0.16)] dark:[&>figure]:shadow-[0_20px_50px_-18px_rgba(0,0,0,0.5)]">
                {aside}
              </div>
            </div>
          )}
        </div>

        {metricsStrip && metricsStrip.length > 0 && (
          <div className="mt-10 lg:mt-14 rounded-2xl border border-stone-200/85 dark:border-stone-800 bg-white/90 dark:bg-[#181F26]/90 backdrop-blur-xs grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-stone-100 dark:divide-stone-800 overflow-hidden shadow-[0_2px_10px_rgba(28,25,23,0.03)]">
            {metricsStrip.map((item, idx) => (
              <div
                key={item.label}
                className={`px-4 py-4 sm:px-6 sm:py-5 ${idx % 2 === 0 ? 'border-r lg:border-r-0 border-stone-100 dark:border-stone-800' : ''} ${idx < 2 ? 'border-b lg:border-b-0 border-stone-100 dark:border-stone-800' : ''}`}
              >
                <div className="font-mono-num text-lg sm:text-2xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-100">
                  {item.value}
                </div>
                <div className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 mt-1 leading-snug">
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
