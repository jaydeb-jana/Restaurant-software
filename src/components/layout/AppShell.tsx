import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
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
  ClipboardList,
  BellRing,
  ExternalLink,
  Globe,
  LifeBuoy,
  Settings,
  Blocks,
  BarChart3,
  FileSpreadsheet,
  UserCog,
  PlusCircle,
  Cctv,
  Wifi,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { auth } from '../../lib/firebase';
import {
  canAccessRoute,
  canManageTeam,
  getRoleMeta,
  userHasAnyPermission,
} from '../../lib/team-roles';
import { useAppStore } from '../../store/useAppStore';
import { NotificationsCenter } from './NotificationsCenter';
import { MyProfileModal } from './MyProfileModal';
import { RestoCraftLogo } from '../brand/RestoCraftBrand';
import { BusinessLogoAvatar } from '../brand/BusinessLogoAvatar';
import {
  getRequiredPlatformFlagForRoute,
  type PlatformFeatureFlags,
} from '../../lib/platform-settings';
import { getRequiredPlanFeatureForRoute, hasPlanFeature } from '../../lib/plan-features';
import type { Branch, SubscriptionPlan, Tenant } from '../../types/restaurant';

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
      { to: '/new-order', label: 'New Order', icon: PlusCircle },
      { to: '/orders', label: 'Live Orders', icon: ClipboardList },
      { to: '/kds', label: 'Kitchen Display', icon: ChefHat },
      { to: '/waiter', label: 'Waiter Service', icon: BellRing },
      { to: '/tables', label: 'Tables & Areas', icon: Grid2x2 },
      { to: '/cctv', label: 'CCTV Cameras', icon: Cctv },
      { to: '/wifi', label: 'Guest Wi-Fi', icon: Wifi },
    ],
  },
  {
    label: 'Menu & Growth',
    items: [
      { to: '/menu', label: 'Menu Catalog', icon: UtensilsCrossed },
      { to: '/crm', label: 'Users & Wallets', icon: Users },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/reports', label: 'Reports', icon: FileSpreadsheet },
      { to: '/integrations', label: 'Integrations', icon: Blocks },
      { to: '/ai-advisor', label: 'AI Advisor', icon: Sparkles },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/website', label: 'Website', icon: Globe },
      { to: '/settings/team', label: 'Team & Roles', icon: UserCog },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/plan', label: 'Plan', icon: CreditCard },
    ],
  },
];

export interface ActiveAuthSummary {
  userId?: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  role: string;
  permissions?: string[];
  isFirebaseAuthenticated: boolean;
  isPlatformAdmin?: boolean;
  homeTenantId?: number;
}

export function AppShell({
  authContext,
  tenant,
  plan,
  branches,
  unreadCount,
  platformFlags,
  children,
}: {
  authContext?: ActiveAuthSummary;
  tenant?: Tenant;
  plan?: SubscriptionPlan;
  branches: Branch[];
  unreadCount: number;
  platformFlags?: PlatformFeatureFlags;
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
    setActiveTenantId,
    firebaseUser,
    setFirebaseUser,
    addToast,
  } = useAppStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [myProfileOpen, setMyProfileOpen] = useState(false);

  const accountName = authContext?.fullName || firebaseUser?.displayName || 'Account';
  const accountEmail = authContext?.email || firebaseUser?.email || '';
  const accountAvatarUrl = authContext?.avatarUrl || firebaseUser?.photoURL || '';
  const businessName = tenant?.name?.trim() || 'Your Restaurant';
  const shopLogoUrl = tenant?.logoUrl || '';
  const userRole = authContext?.role || firebaseUser?.role || 'staff';
  const userPermissions = authContext?.permissions;
  const roleMeta = getRoleMeta(userRole);
  const activeRoleLabel = roleMeta.label;

  const isPlatformAdmin = Boolean(authContext?.isPlatformAdmin);
  const homeTenantId = authContext?.homeTenantId;
  const isInspectingOtherShop = Boolean(
    isPlatformAdmin && homeTenantId && tenant && tenant.id !== homeTenantId
  );

  const isPlatformModuleAllowed = (to: string) => {
    if (platformFlags) {
      const reqKey = getRequiredPlatformFlagForRoute(to);
      if (reqKey && platformFlags[reqKey] === false) return false;
    }
    if (plan) {
      const reqPlanFeature = getRequiredPlanFeatureForRoute(to);
      if (reqPlanFeature && !hasPlanFeature(plan, reqPlanFeature)) return false;
    }
    return true;
  };

  const visibleNavGroups = NAV_GROUPS.map((group) => {
    const items = group.items.filter(
      (item) => canAccessRoute(userRole, item.to, userPermissions) && isPlatformModuleAllowed(item.to)
    );
    if (group.label === 'Workspace' && isPlatformAdmin) {
      items.push({ to: '/admin', label: 'Admin', icon: Shield });
    }
    return { ...group, items };
  }).filter((group) => group.items.length > 0);

  const canUseWaiterQuickNav = userHasAnyPermission(userRole, userPermissions, [
    'waiter:serve',
    'tables:clean',
    'guest:calls',
  ]);

  const visibleMobileQuickNav = [
    { to: '/', label: 'Home', icon: LayoutDashboard },
    ...(canUseWaiterQuickNav ? [{ to: '/waiter', label: 'Waiter', icon: BellRing }] : []),
    { to: '/kds', label: 'Kitchen', icon: ChefHat },
    { to: '/orders', label: 'Orders', icon: ClipboardList },
    { to: '/tables', label: 'Tables', icon: Grid2x2 },
    { to: '/menu', label: 'Menu', icon: UtensilsCrossed },
  ]
    .filter(
      (item) => canAccessRoute(userRole, item.to, userPermissions) && isPlatformModuleAllowed(item.to)
    )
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
    location.pathname === '/admin' ||
    location.pathname.startsWith('/admin/') ||
    location.pathname === '/super-admin' ||
    location.pathname.startsWith('/super-admin/')
      ? 'Admin'
      : location.pathname === '/whatsapp' || location.pathname.startsWith('/whatsapp/')
      ? 'Integrations'
      : NAV_GROUPS.flatMap((g) => g.items)
          .filter(
            (i) => i.to === location.pathname || (i.to !== '/' && location.pathname.startsWith(`${i.to}/`))
          )
          .sort((a, b) => b.to.length - a.to.length)[0]?.label || 'Workspace';

  const renderSidebarNav = (isMobile = false) => {
    const isRail = sidebarCollapsed && !isMobile;
    return (
      <nav
        className={`flex-1 overflow-y-auto py-4 ${isRail ? 'px-2 space-y-3' : 'px-3 space-y-6'}`}
        aria-label="Main navigation"
      >
        {visibleNavGroups.map((group, groupIdx) => (
          <div
            key={group.label}
            className={
              isRail && groupIdx > 0
                ? 'pt-3 border-t border-stone-200/70 dark:border-stone-800/70'
                : undefined
            }
          >
            {!isRail && (
              <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider uppercase text-stone-400 dark:text-stone-500">
                {group.label}
              </div>
            )}
            <ul className={isRail ? 'space-y-1.5 flex flex-col items-center' : 'space-y-0.5'}>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to} className={isRail ? 'w-full flex justify-center' : undefined}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/' || item.to === '/settings'}
                      className={({ isActive }) => {
                        const active =
                          item.to === '/settings'
                            ? location.pathname === '/settings' ||
                              location.pathname.startsWith('/settings/support')
                            : isActive;
                        return isRail
                          ? `w-10 h-10 flex items-center justify-center rounded-xl transition-all ${
                              active
                                ? 'bg-amber-700 text-white shadow-[0_1px_3px_rgba(120,53,15,0.3)]'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100/80 dark:hover:bg-stone-800/60 hover:text-stone-900 dark:hover:text-stone-100'
                            }`
                          : `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                              active
                                ? 'bg-amber-700 text-white shadow-[0_1px_2px_rgba(120,53,15,0.28)]'
                                : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100/80 dark:hover:bg-stone-800/60 hover:text-stone-900 dark:hover:text-stone-100'
                            }`;
                      }}
                      title={isRail ? item.label : undefined}
                    >
                      <Icon className={isRail ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4 shrink-0'} />
                      {!isRail && (
                        <span className="truncate flex-1">{item.label}</span>
                      )}
                      {item.to === '/integrations' &&
                        Boolean(
                          tenant?.socialLinksJson?.whatsappAccount?.connected ||
                            tenant?.socialLinksJson?.whatsapp ||
                            tenant?.socialLinksJson?.paymentGateways?.razorpay?.enabled ||
                            tenant?.socialLinksJson?.paymentGateways?.pay0?.enabled
                        ) &&
                        !isRail && (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white/80 shrink-0"
                            aria-label="Integrations active"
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
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#181F26] border-r border-stone-200/80 dark:border-stone-800/80 sticky top-0 z-30 h-screen transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div
          className={`h-16 border-b border-stone-200/80 dark:border-stone-800/80 flex items-center ${
            sidebarCollapsed ? 'px-2 justify-center relative' : 'px-3.5 justify-between gap-2'
          }`}
        >
          <NavLink
            to="/"
            aria-label="RestoCraft Dashboard"
            className="inline-flex items-center min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600/50 rounded-lg"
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
            className={
              sidebarCollapsed
                ? 'absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 shadow-sm flex items-center justify-center text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors z-10'
                : 'p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors'
            }
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderSidebarNav(false)}

        {!sidebarCollapsed && (
          <div className="p-3.5 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
            <button
              type="button"
              onClick={() => setMyProfileOpen(true)}
              className="w-full flex items-center gap-2.5 min-w-0 text-left p-1 -m-1 rounded-lg hover:bg-stone-100/80 dark:hover:bg-stone-800/60 transition-colors"
              title="Open My Account"
            >
              {accountAvatarUrl ? (
                <img
                  src={accountAvatarUrl}
                  alt={accountName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <BusinessLogoAvatar
                  src={shopLogoUrl}
                  businessName={businessName}
                  size="sm"
                  testId="desktop-sidebar-shop-avatar"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {accountName}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {accountEmail}
                </div>
              </div>
            </button>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/70 dark:border-stone-800/80">
              <span
                data-testid="desktop-role-badge"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0 ${roleMeta.badgeClass}`}
              >
                <Shield className="w-3 h-3 shrink-0" />
                <span>{activeRoleLabel}</span>
              </span>
              <span
                data-testid="desktop-sidebar-business-name"
                className="inline-flex items-center justify-end gap-1 text-[10.5px] font-medium text-amber-800 dark:text-amber-300 min-w-0 flex-1"
                title={businessName}
              >
                <Store className="w-3 h-3 shrink-0 text-amber-700/80 dark:text-amber-400/80" />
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
                {canManageTeam(userRole, userPermissions) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate('/settings/team');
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
        <header className="h-14 lg:h-16 sticky top-0 z-30 bg-white/90 dark:bg-[#181F26]/90 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800/80 px-4 lg:px-6 flex items-center justify-between gap-4 no-print">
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
              <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                {currentPageLabel}
              </span>
            </div>
          </div>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
                className="flex items-center gap-2 p-1 sm:pl-1.5 sm:pr-2.5 sm:py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/60 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
              >
                <BusinessLogoAvatar
                  src={shopLogoUrl}
                  businessName={businessName}
                  size="xs"
                  testId="header-account-shop-avatar"
                />
                <span className="hidden sm:block text-left leading-tight">
                  <span
                    data-testid="header-account-business-name"
                    className="block text-xs font-semibold text-stone-900 dark:text-stone-100"
                  >
                    {businessName}
                  </span>
                  <span className="block text-[10px] text-stone-500 dark:text-stone-400">
                    {activeRoleLabel}
                  </span>
                </span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="p-4 border-b border-stone-100 dark:border-stone-800 space-y-2.5">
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
                          className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300 truncate max-w-[175px]"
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

                  {/* Quick Shortcuts */}
                  <div className="p-2 border-b border-stone-100 dark:border-stone-800 space-y-0.5">
                    <div className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      Shortcuts
                    </div>

                    {tenant?.slug && (
                      <div className="grid grid-cols-2 gap-1.5 px-1 pb-1.5">
                        <a
                          href={`/shop/${encodeURIComponent(tenant.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setAccountMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/60 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-xs font-medium text-stone-800 dark:text-stone-200 transition-colors whitespace-nowrap"
                        >
                          <Store className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>Open Shop</span>
                          <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
                        </a>
                        <a
                          href={`/shop/${encodeURIComponent(tenant.slug)}/menu`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setAccountMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900/60 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/60 dark:hover:bg-amber-950/30 text-xs font-medium text-stone-800 dark:text-stone-200 transition-colors whitespace-nowrap"
                        >
                          <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>Order Menu</span>
                          <ExternalLink className="w-3 h-3 text-stone-400 shrink-0" />
                        </a>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setMyProfileOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/80 transition-colors text-left"
                    >
                      <UserCog className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span className="flex-1 truncate">My Account &amp; Password</span>
                      <ChevronRight className="w-3.5 h-3.5 text-stone-300 dark:text-stone-600 shrink-0" />
                    </button>

                    {[
                      { to: '/website', label: 'Website Studio', icon: Globe },
                      ...(userRole === 'owner' || userRole === 'super_admin'
                        ? [{ to: '/settings', label: 'General Settings', icon: Settings }]
                        : []),
                      { to: '/settings/team', label: 'Team & Roles', icon: Users },
                      { to: '/settings/support', label: 'Support Tickets', icon: LifeBuoy },
                      ...(userRole === 'owner' || userRole === 'super_admin'
                        ? [{ to: '/plan', label: 'Plan & Billing', icon: CreditCard }]
                        : []),
                      ...(isPlatformAdmin ? [{ to: '/admin', label: 'Admin Console', icon: Shield }] : []),
                    ]
                      .filter(
                        (item) =>
                          item.to === '/admin' || canAccessRoute(userRole, item.to, userPermissions)
                      )
                      .map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.to}
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              navigate(item.to);
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/80 transition-colors text-left"
                          >
                            <Icon className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 shrink-0" />
                            <span className="flex-1 truncate">{item.label}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-stone-300 dark:text-stone-600 shrink-0" />
                          </button>
                        );
                      })}
                  </div>

                  <div className="p-2.5 bg-stone-50/70 dark:bg-stone-900/30">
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

        {/* Admin Shop Login Banner when Platform Admin enters a shop account */}
        {isInspectingOtherShop && homeTenantId && (
          <div className="bg-amber-700 text-white px-4 lg:px-6 py-2 flex items-center justify-between gap-3 text-xs font-medium no-print">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Logged in as <strong>Admin</strong> · {tenant?.name}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTenantId(homeTenantId);
                queryClient.invalidateQueries();
                navigate('/admin/shops');
              }}
              className="px-3 py-1 rounded-md bg-white/20 hover:bg-white/30 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Exit
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main
          className={
            location.pathname === '/pos' || location.pathname === '/new-order'
              ? 'flex-1 p-4 sm:p-5 lg:px-6 lg:py-4 pb-24 lg:pb-4 w-full'
              : 'flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Bar (height 56px = ~6.6% of 844px mobile viewport) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 h-14 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-md border-t border-stone-200/80 dark:border-stone-800/80 flex items-stretch justify-around z-30 no-print"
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

      <MyProfileModal
        open={myProfileOpen}
        onClose={() => setMyProfileOpen(false)}
      />
    </div>
  );
}
