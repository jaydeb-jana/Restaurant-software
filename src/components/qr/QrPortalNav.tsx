import React from 'react';
import {
  UtensilsCrossed,
  ShoppingBag,
  Ticket,
  User,
  ChevronRight,
} from 'lucide-react';
import { formatInr } from '../../lib/restaurant-engine';

export type QrPortalTabKey = 'menu' | 'orders' | 'rewards' | 'profile';

const NAV_TABS: Array<{
  key: QrPortalTabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { key: 'menu', label: 'Menu', Icon: UtensilsCrossed },
  { key: 'orders', label: 'Orders', Icon: ShoppingBag },
  { key: 'rewards', label: 'Rewards', Icon: Ticket },
  { key: 'profile', label: 'Profile', Icon: User },
];

export function QrPortalBottomNav({
  activeTab,
  onTabChange,
  accent,
  hasActiveOrder,
  cartCount,
  cartTotalInr,
  showCartBar,
  onOpenCart,
  accentText,
}: {
  activeTab: QrPortalTabKey;
  onTabChange: (tab: QrPortalTabKey) => void;
  accent: string;
  accentText: string;
  hasActiveOrder: boolean;
  cartCount: number;
  cartTotalInr: number;
  showCartBar: boolean;
  onOpenCart: () => void;
}) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2">
      <div className="max-w-lg mx-auto space-y-2 pointer-events-auto">
        {showCartBar && cartCount > 0 && (
          <button
            type="button"
            onClick={onOpenCart}
            data-testid="qr-floating-cart-bar"
            className="w-full h-12 px-4 rounded-2xl shadow-[0_12px_28px_-8px_rgba(15,23,42,0.35)] flex items-center justify-between gap-3 text-sm font-bold active:scale-[0.985] transition-all hover:brightness-105"
            style={{ backgroundColor: accent, color: accentText }}
          >
            <span className="font-mono-num">
              {cartCount} {cartCount === 1 ? 'item' : 'items'}
            </span>
            <span className="inline-flex items-center gap-1 font-mono-num">
              <span>View Cart · {formatInr(cartTotalInr)}</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </span>
          </button>
        )}

        <nav
          aria-label="Customer portal navigation"
          data-testid="qr-portal-bottom-nav"
          className="grid grid-cols-4 gap-1 p-1.5 rounded-2xl bg-white/95 dark:bg-[#161C24]/95 backdrop-blur-md border border-stone-200/80 dark:border-stone-800 shadow-[0_10px_30px_-10px_rgba(15,23,42,0.18)]"
        >
          {NAV_TABS.map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onTabChange(key)}
                aria-current={active ? 'page' : undefined}
                data-testid={`qr-nav-${key}`}
                className="relative flex flex-col items-center justify-center min-h-[52px] rounded-xl transition-all active:scale-[0.97]"
                style={
                  active
                    ? {
                        backgroundColor: `${accent}1A`,
                        color: accent,
                      }
                    : undefined
                }
              >
                <span className="relative flex items-center justify-center">
                  <Icon
                    className={`w-[20px] h-[20px] transition-colors ${
                      active ? '' : 'text-stone-500 dark:text-stone-400'
                    }`}
                    strokeWidth={active ? 2.3 : 1.9}
                  />
                  {key === 'orders' && hasActiveOrder && (
                    <span
                      aria-label="Active order"
                      className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-[#161C24]"
                      style={{ backgroundColor: accent }}
                    />
                  )}
                </span>
                <span
                  className={`text-[11px] mt-1 leading-none tracking-tight ${
                    active
                      ? 'font-bold'
                      : 'font-medium text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
