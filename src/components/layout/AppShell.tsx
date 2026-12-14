import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  ChefHat,
  Grid2x2,
  UtensilsCrossed,
  Users,
  Sparkles,
  Store,
  CreditCard,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Shield,
  MessageCircle,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { auth } from '../../lib/firebase';
import { canAccessRoute, canManageTeam, getRoleMeta } from '../../lib/team-roles';
import { useAppStore } from '../../store/useAppStore';
import { NotificationsCenter } from './NotificationsCenter';
import { RestoCraftLogo } from '../brand/RestoCraftBrand';
import { BusinessLogoAvatar } from '../brand/BusinessLogoAvatar';
import type { Branch, Tenant } from '../../types/restaurant';

interface NavGroup {
  label: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Live Operations',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/pos', label: 'POS Billing', icon: ShoppingBag },
      { to: '/kds', label: 'Kitchen Display', icon: ChefHat },
      { to: '/tables', label: 'Tables & Areas', icon: Grid2x2 },
    ],
  },
  {
    label: 'Menu & Growth',
    items: [
      { to: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
      { to: '/crm', label: 'Users & Wallets', icon: Users },
      { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
      { to: '/ai-advisor', label: 'AI Advisor', icon: Sparkles },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/settings', label: 'Storefront', icon: Store },
      { to: '/plan', label: 'Plan', icon: CreditCard },
    ],
  },
];

export interface ActiveAuthSummary {
  userId?: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  isFirebaseAuthenticated: boolean;
}

export function AppShell({
  authContext,
  tenant,
  branches,
  unreadCount,
  children,
}: {
  authContext?: ActiveAuthSummary;
  tenant?: Tenant;
  branches: Branch[];
  unreadCount: number;
  children: React.ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    firebaseUser,
    setFirebaseUser,
    addToast,
  } = useAppStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const accountName = firebaseUser?.displayName || authContext?.fullName || 'Account';
  const accountEmail = firebaseUser?.email || authContext?.email || '';
  const businessName = tenant?.name?.trim() || 'Your Restaurant';
  const shopLogoUrl = tenant?.logoUrl || '';
  const userRole = authContext?.role || firebaseUser?.role || 'staff';
  const roleMeta = getRoleMeta(userRole);
  const activeRoleLabel = roleMeta.label;

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessRoute(userRole, item.to)),
  })).filter((group) => group.items.length > 0);

  const visibleMobileQuickNav = [
    { to: '/', label: 'Home', icon: LayoutDashboard },
    { to: '/pos', label: 'POS', icon: ShoppingBag },
    { to: '/kds', label: 'Kitchen', icon: ChefHat },
    { to: '/tables', label: 'Tables', icon: Grid2x2 },
    { to: '/menu', label: 'Menu', icon: UtensilsCrossed },
  ]
    .filter((item) => canAccessRoute(userRole, item.to))
    .slice(0, 4);

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  async function handleSignOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore network error during logout cleanup
    }
    try {
      await signOut(auth);
    } catch {
      // ignore if signed in via password rather than Firebase
    }
    setFirebaseUser(null);
    setAccountMenuOpen(false);
    queryClient.clear();
    addToast({
      type: 'info',
      title: 'Signed out completely',
      description: 'Returned to the RestoCraft landing page.',
    });
    navigate('/', { replace: true });
  }

  const currentPageLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.to === location.pathname)?.label || 'Workspace';

  const renderSidebarNav = (isMobile = false) => (
    <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6" aria-label="Main navigation">
      {visibleNavGroups.map((group) => (
        <div key={group.label}>
          {(!sidebarCollapsed || isMobile) && (
            <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider uppercase text-stone-400 dark:text-stone-500">
              {group.label}
            </div>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-amber-700 text-white'
                          : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70 hover:text-stone-900 dark:hover:text-stone-100'
                      }`
                    }
                    title={sidebarCollapsed && !isMobile ? item.label : undefined}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {(!sidebarCollapsed || isMobile) && (
                      <span className="truncate flex-1">{item.label}</span>
                    )}
                    {item.to === '/whatsapp' &&
                      Boolean(
                        tenant?.socialLinksJson?.whatsappAccount?.connected ||
                          tenant?.socialLinksJson?.whatsapp
                      ) &&
                      (!sidebarCollapsed || isMobile) && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white/80 shrink-0"
                          aria-label="WhatsApp connected"
                        />
                      )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#181F26] border-r border-stone-200 dark:border-stone-800 sticky top-0 h-screen transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
          <NavLink
            to="/"
            aria-label="RestoCraft Dashboard"
            className="inline-flex items-center min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-lg"
          >
            {sidebarCollapsed ? (
              <RestoCraftLogo variant="icon" size="sm" />
            ) : (
              <RestoCraftLogo variant="horizontal" size="sm" />
            )}
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderSidebarNav(false)}

        {!sidebarCollapsed && (
          <div className="p-3.5 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <BusinessLogoAvatar
                src={shopLogoUrl}
                businessName={businessName}
                size="sm"
                testId="desktop-sidebar-shop-avatar"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {accountName}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {accountEmail}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                data-testid="desktop-role-badge"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
              >
                <Shield className="w-3 h-3 shrink-0" />
                <span>{activeRoleLabel}</span>
              </span>
              <span
                data-testid="desktop-sidebar-business-name"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 truncate max-w-[125px]"
                title={businessName}
              >
                <Store className="w-3 h-3 shrink-0" />
                <span className="truncate">{businessName}</span>
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-stone-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-[#181F26] h-full flex flex-col shadow-2xl">
            <div className="h-14 px-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
              <RestoCraftLogo variant="horizontal" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {/* Mobile Account & Business Summary */}
            <div className="px-3.5 py-2.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
              <div className="flex items-center gap-2.5 min-w-0">
                <BusinessLogoAvatar
                  src={shopLogoUrl}
                  businessName={businessName}
                  size="md"
                  testId="mobile-drawer-shop-avatar"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {accountName}
                    </span>
                    <span
                      data-testid="mobile-role-badge"
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none shrink-0 ${roleMeta.badgeClass}`}
                    >
                      <Shield className="w-2.5 h-2.5 shrink-0" />
                      <span>{activeRoleLabel}</span>
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                    {accountEmail}
                  </div>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2">
                <div
                  data-testid="mobile-drawer-business-name"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200 min-w-0"
                  title={businessName}
                >
                  <Store className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="truncate">{businessName}</span>
                </div>
                {canManageTeam(userRole) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/settings?tab=team');
                    }}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-700 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/60 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Manage Team</span>
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  </button>
                )}
              </div>
            </div>
            {renderSidebarNav(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Header */}
        <header className="h-14 lg:h-16 sticky top-0 z-30 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen(false);
                setNotifOpen(false);
                setMobileMenuOpen(true);
              }}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              {tenant?.logoUrl && (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.name}
                  data-testid="header-shop-logo"
                  className="hidden sm:block w-6 h-6 rounded-md object-contain bg-stone-50 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-700 p-0.5 shrink-0"
                />
              )}
              <span className="hidden sm:inline text-stone-500 dark:text-stone-400 truncate max-w-[180px]">
                {tenant?.name || 'RestoCraft'}
              </span>
              <span className="hidden sm:inline text-stone-300 dark:text-stone-700">/</span>
              <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap truncate">
                {currentPageLabel}
              </span>
            </div>
          </div>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Responsive Notifications Center (Auto-read on open, Single Detail View, Left/Right Swipe Delete) */}
            <NotificationsCenter
              tenantId={tenant?.id}
              unreadCount={unreadCount}
              open={notifOpen}
              onOpenChange={(next) => {
                setNotifOpen(next);
                if (next) setAccountMenuOpen(false);
              }}
            />

            {/* Theme Switch */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Active Workspace & Account Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(!accountMenuOpen);
                  setNotifOpen(false);
                }}
                aria-label="Account details and sign in"
                aria-expanded={accountMenuOpen}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/60 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
              >
                <BusinessLogoAvatar
                  src={shopLogoUrl}
                  businessName={businessName}
                  size="xs"
                  testId="header-account-shop-avatar"
                />
                <span className="text-left leading-tight">
                  <span
                    data-testid="header-account-business-name"
                    className="block text-xs font-semibold text-stone-900 dark:text-stone-100 max-w-[120px] sm:max-w-[160px] truncate"
                  >
                    {businessName}
                  </span>
                  <span className="hidden sm:block text-[10px] text-stone-500 dark:text-stone-400 max-w-[160px] truncate">
                    {activeRoleLabel}
                  </span>
                </span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="p-4 border-b border-stone-200 dark:border-stone-800 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <BusinessLogoAvatar
                        src={shopLogoUrl}
                        businessName={businessName}
                        size="lg"
                        testId="account-dropdown-shop-avatar"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {accountName}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                          {accountEmail}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-stone-500 dark:text-stone-400">Business</span>
                        <span
                          data-testid="account-dropdown-business-name"
                          className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300 truncate max-w-[185px]"
                          title={businessName}
                        >
                          <Store className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{businessName}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-stone-500 dark:text-stone-400">Assigned Role</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                        >
                          {activeRoleLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-stone-50/70 dark:bg-stone-900/30">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200 text-xs font-semibold transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Bar (height 56px = ~6.6% of 844px mobile viewport) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-white dark:bg-[#181F26] border-t border-stone-200 dark:border-stone-800 flex items-stretch justify-around z-30 no-print"
        aria-label="Mobile quick navigation"
      >
        {visibleMobileQuickNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  isActive
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-stone-500 dark:text-stone-400'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
