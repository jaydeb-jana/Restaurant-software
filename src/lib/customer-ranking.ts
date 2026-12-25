export type CustomerRankId = 'regular' | 'good' | 'premium' | 'vip';

export interface CustomerRankOption {
  id: CustomerRankId;
  /** Value persisted in customers.membership_tier */
  dbValue: 'Normal' | 'Good' | 'Premium' | 'VIP';
  /** Short badge label */
  shortLabel: string;
  /** Full descriptive label */
  label: string;
  /** Relative tier order (higher = better) */
  level: number;
  /** Concise description for the ranking modal */
  description: string;
  /** Badge styles for light & dark modes */
  badgeClass: string;
  /** Selected option card border/tint in modal */
  activeCardClass: string;
  /** Icon container style */
  iconClass: string;
}

/**
 * Clean hospitality customer ranking scale ordered from highest (VIP, above Premium) to standard (Normal).
 * Automatically maps any legacy metal tier values in the database without exposing old labels in the UI.
 */
export const CUSTOMER_RANK_OPTIONS: ReadonlyArray<CustomerRankOption> = [
  {
    id: 'vip',
    dbValue: 'VIP',
    shortLabel: 'VIP',
    label: 'VIP Customer',
    level: 4,
    description: 'Top rank above Premium · Highest priority hospitality guest',
    badgeClass:
      'bg-amber-100/90 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300/90 dark:border-amber-700/75',
    activeCardClass:
      'border-amber-500 bg-amber-50/85 dark:bg-amber-950/40 ring-1 ring-amber-500/30',
    iconClass:
      'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border-amber-300/70 dark:border-amber-700/60',
  },
  {
    id: 'premium',
    dbValue: 'Premium',
    shortLabel: 'Premium',
    label: 'Premium Customer',
    level: 3,
    description: 'High-value preferred guest with special care',
    badgeClass:
      'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border-indigo-200/90 dark:border-indigo-800/70',
    activeCardClass:
      'border-indigo-500 bg-indigo-50/75 dark:bg-indigo-950/35 ring-1 ring-indigo-500/25',
    iconClass:
      'bg-indigo-100/90 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700/60',
  },
  {
    id: 'good',
    dbValue: 'Good',
    shortLabel: 'Good',
    label: 'Good Customer',
    level: 2,
    description: 'Trusted repeat customer with positive history',
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-200 border-emerald-200/90 dark:border-emerald-800/65',
    activeCardClass:
      'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35 ring-1 ring-emerald-500/25',
    iconClass:
      'bg-emerald-100/80 dark:bg-emerald-900/45 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60',
  },
  {
    id: 'regular',
    dbValue: 'Normal',
    shortLabel: 'Normal',
    label: 'Normal',
    level: 1,
    description: 'Standard registered customer',
    badgeClass:
      'bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-400 border-stone-200/90 dark:border-stone-700',
    activeCardClass:
      'border-stone-500 bg-stone-50 dark:bg-stone-800/50 ring-1 ring-stone-400/30',
    iconClass:
      'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700',
  },
] as const;

export function normalizeCustomerRank(raw?: string | null): CustomerRankId {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'vip' || val === 'elite' || val === 'platinum') return 'vip';
  if (val === 'premium' || val === 'gold') return 'premium';
  if (val === 'good' || val === 'valued' || val === 'silver') return 'good';
  if (val === 'normal' || val === 'regular' || val === 'bronze') return 'regular';
  return 'regular';
}

export function getCustomerRankMeta(raw?: string | null): CustomerRankOption {
  const id = normalizeCustomerRank(raw);
  return CUSTOMER_RANK_OPTIONS.find((opt) => opt.id === id) || CUSTOMER_RANK_OPTIONS[3];
}
