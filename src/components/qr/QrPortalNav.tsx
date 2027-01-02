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
  activeOrderCount = 0,
  cartCount,
  cartTotalInr,
  tableLabel,
  showCartBar,
  onOpenCart,
  accentText,
}: {
  activeTab: QrPortalTabKey;
  onTabChange: (tab: QrPortalTabKey) => void;
  accent: string;
  accentText: string;
  hasActiveOrder: boolean;
  activeOrderCount?: number;
  cartCount: number;
  cartTotalInr: number;
  tableLabel?: string;
  showCartBar: boolean;
  onOpenCart: () => void;
}) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2">
      <div className="max-w-lg mx-auto space-y-2.5 pointer-events-auto">
        {showCartBar && cartCount > 0 && (
          <button
            type="button"
            onClick={onOpenCart}
            data-testid="qr-floating-cart-bar"
            className="w-full min-h-[60px] px-3.5 py-2.5 rounded-2xl shadow-[0_14px_34px_-10px_rgba(15,23,42,0.45)] ring-1 ring-white/15 flex items-center justify-between gap-3 text-left active:scale-[0.985] transition-all hover:brightness-105"
            style={{
              backgroundColor: accent,
              color: accentText,
              backgroundImage:
                'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.06) 100%)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/18 backdrop-blur-xs flex items-center justify-center shrink-0 ring-1 ring-white/20">
                <ShoppingBag className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight tabular-nums">
                  <span>
                    {cartCount} {cartCount === 1 ? 'Item' : 'Items'}
                  </span>
                  <span className="opacity-55">•</span>
                  <span>{formatInr(cartTotalInr)}</span>
                </div>
                <div className="text-[11px] font-medium opacity-85 truncate mt-0.5">
                  {tableLabel ? tableLabel : 'Tap to review & place order'}
                </div>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1 h-9 px-3.5 rounded-xl text-[12px] font-extrabold tracking-tight shadow-xs shrink-0 ${
                accentText.toLowerCase() === '#ffffff' || accentText.toLowerCase() === '#fff'
                  ? 'bg-white'
                  : 'bg-stone-900 text-white'
              }`}
              style={
                accentText.toLowerCase() === '#ffffff' || accentText.toLowerCase() === '#fff'
                  ? { color: accent }
                  : undefined
              }
            >
              <span>View Cart</span>
              <ChevronRight className="w-3.5 h-3.5 -mr-0.5" strokeWidth={2.6} />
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
                  {key === 'orders' && (activeOrderCount > 0 || hasActiveOrder) && (
                    activeOrderCount > 1 ? (
                      <span
                        aria-label={`${activeOrderCount} active orders`}
                        className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-extrabold leading-none flex items-center justify-center ring-2 ring-white dark:ring-[#161C24] tabular-nums"
                        style={{ backgroundColor: accent, color: accentText }}
                      >
                        {activeOrderCount}
                      </span>
                    ) : (
                      <span
                        aria-label="Active order"
                        className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-[#161C24]"
                        style={{ backgroundColor: accent }}
                      />
                    )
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
