import React from 'react';

export function SkeletonWebsite({
  variant = 'storefront',
}: {
  variant?: 'storefront' | 'qr';
}) {
  return (
    <div
      className="min-h-screen bg-[#FAF8F4] dark:bg-[#0D1117] flex flex-col"
      role="status"
      aria-label="Loading website"
    >
      <span className="sr-only">Loading...</span>

      {/* Top Navigation Shimmer */}
      <header className="h-16 border-b border-stone-200/80 dark:border-stone-800 bg-white/90 dark:bg-[#14191F]/90 backdrop-blur-sm">
        <div className="max-w-6xl h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl rc-skeleton shrink-0" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 sm:w-36 rounded-md rc-skeleton" />
              <div className="h-2.5 w-20 rounded-md rc-skeleton-soft hidden sm:block" />
            </div>
          </div>
          {variant === 'storefront' ? (
            <div className="hidden md:flex items-center gap-5">
              <div className="h-3 w-12 rounded-md rc-skeleton-soft" />
              <div className="h-3 w-12 rounded-md rc-skeleton-soft" />
              <div className="h-3 w-14 rounded-md rc-skeleton-soft" />
              <div className="h-3 w-12 rounded-md rc-skeleton-soft" />
            </div>
          ) : null}
          <div className="h-9 w-24 sm:w-28 rounded-xl rc-skeleton shrink-0" />
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8">
        {/* Hero Banner Shimmer */}
        <section className="relative overflow-hidden rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26]">
          <div className={`${variant === 'qr' ? 'h-48 sm:h-60' : 'h-64 sm:h-80'} w-full rc-skeleton`} />
          <div className="p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-3 flex-1 max-w-xl">
              <div className="h-3 w-28 rounded-md rc-skeleton-soft" />
              <div className="h-7 sm:h-8 w-4/5 rounded-lg rc-skeleton" />
              <div className="h-3.5 w-full rounded-md rc-skeleton-soft" />
              <div className="h-3.5 w-2/3 rounded-md rc-skeleton-soft" />
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="h-10 w-28 rounded-xl rc-skeleton" />
              <div className="h-10 w-24 rounded-xl rc-skeleton-soft" />
            </div>
          </div>
        </section>

        {/* Category Filter Strip Shimmer */}
        <div className="flex items-center gap-2.5 overflow-hidden">
          {[76, 96, 84, 110, 72, 92].map((w, idx) => (
            <div
              key={idx}
              style={{ width: `${w}px` }}
              className="h-9 rounded-lg rc-skeleton shrink-0"
            />
          ))}
        </div>

        {/* Dish / Feature Cards Grid Shimmer */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {Array.from({ length: variant === 'qr' ? 6 : 3 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] overflow-hidden"
            >
              <div className="h-40 sm:h-44 w-full rc-skeleton" />
              <div className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="h-4 w-3/5 rounded-md rc-skeleton" />
                  <div className="h-4 w-12 rounded-md rc-skeleton-soft shrink-0" />
                </div>
                <div className="space-y-1.5">
                  <div className="h-3 w-full rounded-md rc-skeleton-soft" />
                  <div className="h-3 w-4/5 rounded-md rc-skeleton-soft" />
                </div>
                <div className="pt-2 flex items-center justify-between gap-3">
                  <div className="h-5 w-16 rounded-md rc-skeleton" />
                  <div className="h-8 w-20 rounded-lg rc-skeleton" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export function SkeletonDashboard() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard">
      <span className="sr-only">Loading...</span>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 space-y-3"
          >
            <div className="h-3 w-24 sm:w-28 rounded-md rc-skeleton-soft" />
            <div className="h-7 w-28 sm:w-32 rounded-lg rc-skeleton" />
            <div className="h-2.5 w-32 sm:w-36 rounded-md rc-skeleton-soft max-w-full" />
          </div>
        ))}
      </div>

      {/* Main Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="lg:col-span-2 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="h-4 w-40 rounded-md rc-skeleton" />
              <div className="h-3 w-56 rounded-md rc-skeleton-soft" />
            </div>
            <div className="h-8 w-24 rounded-lg rc-skeleton-soft" />
          </div>
          <div className="h-56 w-full flex items-end gap-2 sm:gap-3 pt-4">
            {[42, 68, 55, 82, 62, 92, 74, 58, 86, 65, 78, 48].map((pct, i) => (
              <div
                key={i}
                style={{ height: `${pct}%` }}
                className="flex-1 rounded-t-md rc-skeleton"
              />
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-4">
          <div className="h-4 w-32 rounded-md rc-skeleton" />
          <div className="space-y-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg rc-skeleton shrink-0" />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="h-3 w-3/4 rounded-md rc-skeleton" />
                    <div className="h-2.5 w-1/2 rounded-md rc-skeleton-soft" />
                  </div>
                </div>
                <div className="h-3.5 w-12 rounded-md rc-skeleton shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Activity Rows */}
      <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5">
        <SkeletonTable rows={4} bare />
      </div>
    </div>
  );
}

export function SkeletonCardGrid({
  count = 6,
  variant = 'media',
  columnsClass = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
}: {
  count?: number;
  variant?: 'media' | 'ticket' | 'table-tile';
  columnsClass?: string;
}) {
  return (
    <div
      className={`grid ${columnsClass} gap-4`}
      role="status"
      aria-label="Loading items"
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, i) =>
        variant === 'media' ? (
          <div
            key={i}
            className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
          >
            <div className="h-32 w-full rc-skeleton" />
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="h-4 w-3/5 rounded-md rc-skeleton" />
                <div className="h-3.5 w-10 rounded-md rc-skeleton-soft" />
              </div>
              <div className="h-3 w-4/5 rounded-md rc-skeleton-soft" />
              <div className="pt-1 flex items-center justify-between">
                <div className="h-4 w-16 rounded-md rc-skeleton" />
                <div className="h-7 w-16 rounded-lg rc-skeleton" />
              </div>
            </div>
          </div>
        ) : variant === 'ticket' ? (
          <div
            key={i}
            className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="h-4 w-24 rounded-md rc-skeleton" />
                <div className="h-2.5 w-16 rounded-md rc-skeleton-soft" />
              </div>
              <div className="h-6 w-16 rounded-md rc-skeleton" />
            </div>
            <div className="border-t border-stone-100 dark:border-stone-800 pt-3 space-y-2">
              <div className="h-3.5 w-full rounded-md rc-skeleton-soft" />
              <div className="h-3.5 w-4/5 rounded-md rc-skeleton-soft" />
              <div className="h-3.5 w-2/3 rounded-md rc-skeleton-soft" />
            </div>
            <div className="pt-1 flex items-center gap-2">
              <div className="h-9 flex-1 rounded-lg rc-skeleton" />
              <div className="h-9 w-20 rounded-lg rc-skeleton-soft" />
            </div>
          </div>
        ) : (
          <div
            key={i}
            className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-5 w-16 rounded-md rc-skeleton" />
              <div className="h-4 w-12 rounded-md rc-skeleton-soft" />
            </div>
            <div className="h-3 w-24 rounded-md rc-skeleton-soft" />
            <div className="h-8 w-full rounded-lg rc-skeleton-soft" />
          </div>
        )
      )}
    </div>
  );
}

export function SkeletonTable({
  rows = 5,
  bare = false,
}: {
  rows?: number;
  bare?: boolean;
}) {
  const content = (
    <div className="space-y-3" role="status" aria-label="Loading records">
      <span className="sr-only">Loading...</span>
      {/* Column Header Row */}
      <div className="grid grid-cols-12 gap-3 pb-2.5 border-b border-stone-200/80 dark:border-stone-800">
        <div className="col-span-3 h-3 rounded-md rc-skeleton-soft" />
        <div className="col-span-3 h-3 rounded-md rc-skeleton-soft hidden sm:block" />
        <div className="col-span-3 sm:col-span-2 h-3 rounded-md rc-skeleton-soft" />
        <div className="col-span-3 sm:col-span-2 h-3 rounded-md rc-skeleton-soft" />
        <div className="col-span-3 sm:col-span-2 h-3 rounded-md rc-skeleton-soft" />
      </div>
      {/* Data Rows */}
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="grid grid-cols-12 gap-3 items-center py-2.5 border-b border-stone-100 dark:border-stone-800/60 last:border-b-0"
        >
          <div className="col-span-3 space-y-1.5">
            <div className="h-3.5 w-4/5 rounded-md rc-skeleton" />
            <div className="h-2.5 w-3/5 rounded-md rc-skeleton-soft" />
          </div>
          <div className="col-span-3 hidden sm:flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg rc-skeleton-soft shrink-0" />
            <div className="h-3.5 w-2/3 rounded-md rc-skeleton-soft" />
          </div>
          <div className="col-span-3 sm:col-span-2">
            <div className="h-6 w-16 rounded-md rc-skeleton" />
          </div>
          <div className="col-span-3 sm:col-span-2">
            <div className="h-3.5 w-14 rounded-md rc-skeleton" />
          </div>
          <div className="col-span-3 sm:col-span-2 flex justify-end">
            <div className="h-7 w-16 rounded-lg rc-skeleton-soft" />
          </div>
        </div>
      ))}
    </div>
  );

  if (bare) return content;

  return (
    <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5">
      {content}
    </div>
  );
}

export function SkeletonPricingGrid({ count = 3 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 md:grid-cols-3 gap-6"
      role="status"
      aria-label="Loading pricing plans"
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-6 sm:p-7 space-y-6"
        >
          <div className="space-y-3">
            <div className="h-4 w-24 rounded-md rc-skeleton-soft" />
            <div className="h-6 w-36 rounded-lg rc-skeleton" />
            <div className="h-3.5 w-full rounded-md rc-skeleton-soft" />
          </div>
          <div className="flex items-baseline gap-2">
            <div className="h-10 w-28 rounded-lg rc-skeleton" />
            <div className="h-3.5 w-14 rounded-md rc-skeleton-soft" />
          </div>
          <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
            {Array.from({ length: 5 }).map((_, j) => (
              <div key={j} className="flex items-center gap-2.5">
                <div className="w-4 h-4 rounded-full rc-skeleton shrink-0" />
                <div className="h-3 flex-1 rounded-md rc-skeleton-soft" />
              </div>
            ))}
          </div>
          <div className="h-11 w-full rounded-xl rc-skeleton" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonStudioForm() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading workspace settings">
      <span className="sr-only">Loading...</span>
      <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="h-4 w-36 rounded-md rc-skeleton" />
          <div className="h-3 w-64 rounded-md rc-skeleton-soft max-w-full" />
        </div>
        <div className="h-44 w-full rounded-xl rc-skeleton" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="h-3 w-24 rounded-md rc-skeleton-soft" />
            <div className="h-10 w-full rounded-lg rc-skeleton" />
          </div>
          <div className="space-y-2">
            <div className="h-3 w-24 rounded-md rc-skeleton-soft" />
            <div className="h-10 w-full rounded-lg rc-skeleton" />
          </div>
        </div>
      </div>
    </div>
  );
}
