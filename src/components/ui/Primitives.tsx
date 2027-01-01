import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { UtensilsCrossed, X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-stone-200/80 dark:border-stone-800/80">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400 max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function StatMetric({
  label,
  value,
  meta,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}) {
  const valueTone =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'warning'
      ? 'text-amber-700 dark:text-amber-400'
      : tone === 'danger'
      ? 'text-red-700 dark:text-red-400'
      : 'text-stone-900 dark:text-stone-100';

  return (
    <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0 shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300/80 dark:hover:border-stone-700 transition-colors">
      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-stone-500 dark:text-stone-400 truncate">
        {label}
      </span>
      <div className={`mt-2 font-display text-lg sm:text-2xl font-bold font-mono-num tracking-tight truncate ${valueTone}`}>
        {value}
      </div>
      {meta && (
        <span className="mt-1.5 text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 truncate">
          {meta}
        </span>
      )}
    </div>
  );
}

export function DataPanel({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.03)] ${className}`}
    >
      {(title || action) && (
        <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800/90 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="font-display text-base font-semibold tracking-tight text-stone-900 dark:text-stone-100 sm:truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 sm:truncate">
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="shrink-0 w-full sm:w-auto">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center">
      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</h3>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ rows = 4 }: { rows?: number }) {
  const widths = ['w-full', 'w-11/12', 'w-5/6', 'w-full', 'w-4/5', 'w-11/12'];
  return (
    <div className="space-y-3" role="status" aria-label="Loading content">
      <span className="sr-only">Loading...</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={`h-11 rounded-xl rc-skeleton ${widths[i % widths.length]}`}
        />
      ))}
    </div>
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-lg',
  hideCloseButton = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  hideCloseButton?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const dialogNode = (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/65 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-800 rounded-t-3xl sm:rounded-2xl shadow-[0_-12px_40px_-10px_rgba(28,25,23,0.28)] sm:shadow-2xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col overflow-hidden`}
      >
        {/* Subtle mobile bottom-sheet drag indicator */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-stone-300/90 dark:bg-stone-700" />
        </div>
        <div className="px-5 sm:px-6 pt-2.5 sm:pt-4 pb-3 sm:pb-3.5 border-b border-stone-100 dark:border-stone-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 break-words leading-snug">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-2 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          {!hideCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800/80 text-stone-500 hover:text-stone-900 hover:bg-stone-200/80 dark:hover:text-stone-100 dark:hover:bg-stone-700 flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div
          className={`relative z-0 flex-1 min-h-0 px-4 sm:px-6 pt-3.5 sm:pt-4 overflow-y-auto overscroll-contain no-scrollbar ${
            footer ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:py-5'
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="relative z-20 shrink-0 transform-gpu border-t border-stone-200/85 dark:border-stone-800 bg-white dark:bg-[#181F26] px-4 sm:px-6 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_-10px_rgba(28,25,23,0.12)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialogNode, document.body) : dialogNode;
}

export function DishImage({
  src,
  alt,
  className = 'w-full h-40',
  fit = 'cover',
}: {
  src?: string;
  alt: string;
  className?: string;
  fit?: 'cover' | 'contain';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-stone-100 dark:bg-stone-800/80 flex flex-col items-center justify-center text-stone-400 dark:text-stone-500 p-4 text-center`}
      >
        <UtensilsCrossed className="w-6 h-6 mb-1.5 opacity-70" />
        <span className="text-xs font-medium line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} ${
        fit === 'contain' ? 'object-contain bg-stone-100 dark:bg-stone-900' : 'object-cover'
      }`}
    />
  );
}

export function DietaryMark({ type }: { type: string }) {
  const isNonVeg = type === 'non_veg' || type === 'egg';
  const borderColor = isNonVeg
    ? 'border-red-700 dark:border-red-500'
    : 'border-emerald-700 dark:border-emerald-500';
  const fillColor = isNonVeg
    ? 'bg-red-700 dark:bg-red-500'
    : 'bg-emerald-700 dark:bg-emerald-500';
  const label = isNonVeg ? 'Non-Veg' : 'Veg';

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-400">
      <span
        className={`w-3.5 h-3.5 rounded-[3px] border ${borderColor} inline-flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <span className={`w-1.5 h-1.5 rounded-full ${fillColor}`} />
      </span>
      <span>{label}</span>
    </span>
  );
}

export function ToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-[72px] lg:top-auto lg:bottom-5 left-1/2 -translate-x-1/2 lg:left-auto lg:right-5 lg:translate-x-0 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="bg-stone-900/95 dark:bg-[#1E2630]/95 backdrop-blur-md text-white border border-white/10 rounded-2xl shadow-[0_14px_34px_-10px_rgba(28,25,23,0.45)] px-3.5 py-2.5 flex items-start gap-2.5"
        >
          {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
          {t.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />}
          {t.type === 'info' && <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-semibold text-white leading-snug">{t.title}</p>
            {t.description && (
              <p className="text-[11px] sm:text-xs text-stone-300 mt-0.5 leading-snug">{t.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            aria-label="Dismiss notification"
            className="text-stone-400 hover:text-white p-0.5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
