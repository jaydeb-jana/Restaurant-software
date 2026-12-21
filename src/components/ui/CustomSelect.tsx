import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  computeSelectMenuPosition,
  getNextEnabledOptionIndex,
  type SelectMenuPosition,
} from '../../lib/select-helpers';

export interface CustomSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  testId?: string;
  size?: 'sm' | 'md';
  unstyledTrigger?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  disabled = false,
  id,
  name,
  ariaLabel,
  className = '',
  triggerClassName = '',
  menuClassName = '',
  testId,
  size = 'md',
  unstyledTrigger = false,
  searchable = false,
  searchPlaceholder = 'Search...',
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState<SelectMenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const visibleOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = searchQuery.trim().toLowerCase();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q))
    );
  }, [options, searchable, searchQuery]);

  const selectedIndex = useMemo(
    () => visibleOptions.findIndex((o) => o.value === value),
    [visibleOptions, value]
  );
  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const longestOptionChars = useMemo(
    () =>
      options.reduce((max, opt) => {
        const labelLen = opt.label ? opt.label.length : 0;
        const descLen = opt.description ? Math.round(opt.description.length * 0.8) : 0;
        return Math.max(max, labelLen, descLen);
      }, 0),
    [options]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setMenuPos(
      computeSelectMenuPosition(
        {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          width: rect.width,
          height: rect.height,
        },
        { width: window.innerWidth, height: window.innerHeight },
        options.length,
        longestOptionChars
      )
    );
  }, [options.length, longestOptionChars]);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setSearchQuery('');
    updatePosition();
    const initialIdx =
      selectedIndex >= 0 && !visibleOptions[selectedIndex]?.disabled
        ? selectedIndex
        : visibleOptions.findIndex((o) => !o.disabled);
    setHighlightedIndex(initialIdx);
    setOpen(true);
    if (searchable) {
      window.setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [disabled, visibleOptions, selectedIndex, updatePosition, searchable]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setSearchQuery('');
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitSelection = useCallback(
    (opt: CustomSelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [closeMenu, onChange]
  );

  useEffect(() => {
    if (!open) return;
    updatePosition();

    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    }

    function handleViewportChange(e: Event) {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    }

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIndex]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = getNextEnabledOptionIndex(visibleOptions, highlightedIndex < 0 ? -1 : highlightedIndex, 1);
        if (next >= 0) setHighlightedIndex(next);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = getNextEnabledOptionIndex(
          visibleOptions,
          highlightedIndex < 0 ? 0 : highlightedIndex,
          -1
        );
        if (prev >= 0) setHighlightedIndex(prev);
        break;
      }
      case 'Home': {
        e.preventDefault();
        const first = visibleOptions.findIndex((o) => !o.disabled);
        if (first >= 0) setHighlightedIndex(first);
        break;
      }
      case 'End': {
        e.preventDefault();
        for (let i = visibleOptions.length - 1; i >= 0; i--) {
          if (!visibleOptions[i].disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (highlightedIndex >= 0 && visibleOptions[highlightedIndex]) {
          commitSelection(visibleOptions[highlightedIndex]);
        } else {
          closeMenu(true);
        }
        break;
      }
      case 'Escape': {
        e.preventDefault();
        closeMenu(true);
        break;
      }
      case 'Tab': {
        setOpen(false);
        break;
      }
    }
  }

  const defaultSizeClasses =
    size === 'sm' ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-3 py-2 text-sm min-h-[40px]';

  return (
    <div className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        title={selectedOption ? selectedOption.label : undefined}
        data-testid={testId}
        disabled={disabled}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={
          unstyledTrigger
            ? `w-full inline-flex items-center justify-between gap-2 text-left transition-all focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${triggerClassName} ${
                open
                  ? '!border-amber-700 dark:!border-amber-500 ring-4 ring-amber-600/12 dark:ring-amber-500/15'
                  : ''
              }`
            : `w-full inline-flex items-center justify-between gap-2 rounded-lg border bg-white dark:bg-stone-900 text-left transition-all focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                open
                  ? 'border-amber-600 ring-2 ring-amber-600/20 dark:border-amber-500'
                  : 'border-stone-200 dark:border-stone-700 hover:border-stone-300 dark:hover:border-stone-600 focus-visible:border-amber-600 focus-visible:ring-2 focus-visible:ring-amber-600/20'
              } ${defaultSizeClasses} ${triggerClassName}`
        }
      >
        <span
          className={`truncate ${
            selectedOption
              ? 'text-stone-900 dark:text-stone-100'
              : 'text-stone-400 dark:text-slate-400/70'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-stone-400 dark:text-stone-500 transition-transform duration-150 ${
            open ? 'rotate-180 text-amber-700 dark:text-amber-400' : ''
          }`}
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-testid={testId ? `${testId}-menu` : 'custom-select-menu'}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
            className={`z-[120] overflow-y-auto rounded-xl border border-stone-200/95 dark:border-stone-700/90 bg-white dark:bg-[#181F26] shadow-xl shadow-stone-950/15 dark:shadow-black/50 p-1.5 space-y-0.5 ${menuClassName}`}
          >
            {searchable && (
              <div className="sticky top-0 z-10 bg-white dark:bg-[#181F26] pb-1.5 mb-1 border-b border-stone-200/80 dark:border-stone-800">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        closeMenu(true);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        const next = getNextEnabledOptionIndex(visibleOptions, -1, 1);
                        if (next >= 0) setHighlightedIndex(next);
                      } else if (e.key === 'Enter' && visibleOptions[highlightedIndex >= 0 ? highlightedIndex : 0]) {
                        e.preventDefault();
                        commitSelection(visibleOptions[highlightedIndex >= 0 ? highlightedIndex : 0]);
                      }
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#10161D] pl-8 pr-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>
            )}
            {visibleOptions.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-stone-400 dark:text-stone-500 text-center">
                No matching options
              </div>
            ) : (
              visibleOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => !opt.disabled && setHighlightedIndex(idx)}
                    onClick={() => commitSelection(opt)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-semibold'
                        : isHighlighted
                          ? 'bg-stone-100 dark:bg-stone-800/80 text-stone-900 dark:text-stone-100'
                          : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/80'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug break-words">{opt.label}</span>
                      {opt.description && (
                        <span className="block text-[11px] text-stone-500 dark:text-stone-400 leading-snug break-words mt-0.5 font-normal">
                          {opt.description}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
