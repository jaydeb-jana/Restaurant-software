import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, EyeOff, MoreVertical } from 'lucide-react';
import type { MenuCategory } from '../../types/restaurant';

interface CategoryTabsBarProps {
  categories: MenuCategory[];
  selectedCat: number | 'all';
  totalItemsCount: number;
  categoryItemCounts: Map<number, number>;
  onSelectCategory: (catId: number | 'all') => void;
  onManageCategory?: (cat: MenuCategory) => void;
}

export function CategoryTabsBar({
  categories,
  selectedCat,
  totalItemsCount,
  categoryItemCounts,
  onSelectCategory,
  onManageCategory,
}: CategoryTabsBarProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;

    const ro = new ResizeObserver(() => updateScrollState());
    ro.observe(el);
    window.addEventListener('resize', updateScrollState);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [categories.length, updateScrollState]);

  function scrollByAmount(delta: number) {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  }

  return (
    <div
      data-testid="category-tabs-bar"
      className="relative border-b border-stone-200/90 dark:border-stone-800"
    >
      {/* Left overflow scroll control */}
      {canScrollLeft && (
        <div className="hidden sm:flex items-center absolute left-0 top-0 bottom-0 z-10 pr-5 bg-gradient-to-r from-[#F8F7F4] via-[#F8F7F4]/95 to-transparent dark:from-[#0F1419] dark:via-[#0F1419]/95">
          <button
            type="button"
            onClick={() => scrollByAmount(-240)}
            aria-label="Scroll categories left"
            className="w-7 h-7 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:border-stone-300 dark:hover:border-stone-600 shadow-xs inline-flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Scrollable Underline Tab Strip */}
      <div
        ref={scrollerRef}
        onScroll={updateScrollState}
        role="tablist"
        aria-label="Menu categories"
        className="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth -mb-px"
      >
        {/* All Dishes Tab */}
        <button
          type="button"
          role="tab"
          aria-selected={selectedCat === 'all'}
          onClick={() => onSelectCategory('all')}
          className={`relative inline-flex items-center gap-2 px-3 py-2.5 text-[13px] whitespace-nowrap shrink-0 transition-colors rounded-t-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${
            selectedCat === 'all'
              ? 'font-semibold text-stone-950 dark:text-stone-50'
              : 'font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
          }`}
        >
          <span>All Dishes</span>
          <span
            className={`font-mono-num text-[11px] transition-colors ${
              selectedCat === 'all'
                ? 'font-semibold text-amber-700 dark:text-amber-400'
                : 'text-stone-400 dark:text-stone-500'
            }`}
          >
            {totalItemsCount}
          </span>
          {selectedCat === 'all' && (
            <span
              aria-hidden="true"
              className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-amber-700 dark:bg-amber-400"
            />
          )}
        </button>

        {/* Dynamic Category Tabs */}
        {categories.map((c) => {
          const count = categoryItemCounts.get(c.id) || 0;
          const active = selectedCat === c.id;
          const isUnavailable = c.isActive === false;

          return (
            <div
              key={c.id}
              className="group relative inline-flex items-center shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                onClick={(e) => {
                  onSelectCategory(c.id);
                  e.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    inline: 'center',
                    block: 'nearest',
                  });
                }}
                className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-2.5 text-[13px] whitespace-nowrap transition-colors rounded-tl-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${
                  active
                    ? 'font-semibold text-stone-950 dark:text-stone-50'
                    : isUnavailable
                    ? 'font-medium text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300'
                    : 'font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                {isUnavailable && (
                  <EyeOff
                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className={isUnavailable ? 'line-through decoration-stone-400/80' : ''}>
                  {c.name}
                </span>
                <span
                  className={`font-mono-num text-[11px] transition-colors ${
                    active
                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                      : 'text-stone-400 dark:text-stone-500'
                  }`}
                >
                  {count}
                </span>
              </button>

              {onManageCategory && (
                <button
                  type="button"
                  onClick={() => onManageCategory(c)}
                  aria-label={`Manage category ${c.name}`}
                  title="Rename, hide, or delete category"
                  className={`p-1 mr-1 rounded-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                    active
                      ? 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-200/70 dark:hover:bg-stone-800 opacity-100'
                      : 'text-stone-400 dark:text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 opacity-55 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
              )}

              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-2 right-2 bottom-0 h-[2px] rounded-full bg-amber-700 dark:bg-amber-400"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Right overflow scroll control */}
      {canScrollRight && (
        <div className="hidden sm:flex items-center absolute right-0 top-0 bottom-0 z-10 pl-5 bg-gradient-to-l from-[#F8F7F4] via-[#F8F7F4]/95 to-transparent dark:from-[#0F1419] dark:via-[#0F1419]/95">
          <button
            type="button"
            onClick={() => scrollByAmount(240)}
            aria-label="Scroll categories right"
            className="w-7 h-7 rounded-full border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white hover:border-stone-300 dark:hover:border-stone-600 shadow-xs inline-flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
