import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { signOut } from 'firebase/auth';
import {
  LayoutGrid,
  Store,
  CreditCard,
  Globe,
  Inbox,
  Megaphone,
  FileText,
  Menu,
  X,
  Moon,
  Sun,
  LogOut,
  ExternalLink,
  MoreHorizontal,
  Plug,
  StickyNote,
  UserCog,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { getInitials, type AdminOverviewPayload, type AdminTabId } from '../components/admin/adminTypes';
import { AdminBrandLogo } from '../components/admin/AdminBrandLogo';
import { SuperAdminView } from './SuperAdminView';

interface NavItem {
  id: AdminTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Platform',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutGrid },
      { id: 'shops', label: 'Shops', icon: Store },
      { id: 'plans', label: 'Plans', icon: CreditCard },
    ],
  },
  {
    title: 'Site & Support',
    items: [
      { id: 'website', label: 'Website', icon: Globe },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
      { id: 'broadcasts', label: 'Broadcasts', icon: Megaphone },
      { id: 'connect', label: 'Connect', icon: Plug },
      { id: 'logs', label: 'Audit Logs', icon: FileText },
      { id: 'notes', label: 'Notes', icon: StickyNote },
      { id: 'account', label: 'Admin Account', icon: UserCog },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const VALID_TABS = new Set<AdminTabId>(ALL_NAV_ITEMS.map((i) => i.id));

const MOBILE_BOTTOM_TABS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'shops', label: 'Shops', icon: Store },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
];

export function AdminConsoleShell({
  currentUserId,
  homeTenantId,
  adminEmail,
  adminName,
  adminAvatarUrl = '',
}: {
  currentUserId: number;
  homeTenantId: number;
  adminEmail: string;
  adminName: string;
  adminAvatarUrl?: string;
}) {
  const params = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme, toggleTheme, setFirebaseUser, addToast } = useAppStore();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const routeTab = (params.tab || 'overview') as AdminTabId;
  const activeTab: AdminTabId = VALID_TABS.has(routeTab) ? routeTab : 'overview';

  const { data: overview } = useQuery<AdminOverviewPayload>({
    queryKey: ['super-admin-overview'],
    queryFn: () => apiFetch('/api/super-admin/overview'),
  });

  const inboxCount = overview?.summary?.openSupportTickets || 0;

  const currentItem = ALL_NAV_ITEMS.find((i) => i.id === activeTab) || ALL_NAV_ITEMS[0];
  const initials = getInitials(adminName, adminEmail);

  useEffect(() => {
    setDrawerOpen(false);
    setAccountOpen(false);
  }, [activeTab]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    }
    if (accountOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      return () => document.removeEventListener('mousedown', handleOutsideClick);
    }
  }, [accountOpen]);

  function selectTab(next: AdminTabId) {
    setDrawerOpen(false);
    navigate(next === 'overview' ? '/admin' : `/admin/${next}`, { replace: true });
  }

  async function handleSignOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore network error during logout cleanup
    }
    try {
      await signOut(auth);
    } catch {
      // ignore if password session
    }
    setFirebaseUser(null);
    queryClient.clear();
    addToast({ type: 'info', title: 'Signed out of Admin Console' });
    navigate('/admin', { replace: true });
  }

  const renderSidebarNav = () => (
    <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            {group.title}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = item.id === 'inbox' && inboxCount > 0 ? inboxCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 h-10 px-3 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {count > 0 && (
                  <span
                    className={`font-mono-num text-[11px] shrink-0 ${
                      isActive
                        ? 'text-white/80 dark:text-slate-900/80'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const renderSidebarFooter = () => (
    <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2">
      <a
        href="/landing"
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between h-9 px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
      >
        <span>Public Website</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
      </a>
      <button
        type="button"
        onClick={() => selectTab('account')}
        className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {adminAvatarUrl ? (
          <img
            src={adminAvatarUrl}
            alt={adminName || 'Admin'}
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center text-[11px] font-semibold shrink-0">
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {adminName || 'Platform Admin'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {adminEmail}
          </div>
        </div>
      </button>
      <button
        type="button"
        onClick={handleSignOut}
        className="w-full flex items-center justify-center gap-2 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        <LogOut className="w-3.5 h-3.5" />
        <span>Sign Out</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Dedicated Admin Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#111827] border-r border-slate-200/90 dark:border-slate-800 z-30">
        <div className="h-14 px-4 flex items-center gap-3 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
          <AdminBrandLogo size="md" />
          <div className="min-w-0 leading-tight">
            <div className="text-[13.5px] font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              RestoCraft
            </div>
            <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
              Admin Portal
            </div>
          </div>
        </div>
        {renderSidebarNav()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Slide-Over Admin Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] site-backdrop-enter"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10 shadow-xl">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <AdminBrandLogo size="md" />
                <div className="min-w-0 leading-tight">
                  <div className="text-[13.5px] font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    RestoCraft
                  </div>
                  <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    Admin Portal
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close admin menu"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarNav()}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Slim Dedicated Admin Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm border-b border-slate-200/90 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open admin menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden w-9 h-9 -ml-1.5 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                Admin
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Toggle theme"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <a
              href="/landing"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
            >
              <span>View Site</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>

            <div className="relative" ref={accountRef}>
              <button
                type="button"
                aria-label="Admin account menu"
                onClick={() => setAccountOpen((v) => !v)}
                className="inline-flex items-center gap-2 h-9 pl-1 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {adminAvatarUrl ? (
                  <img
                    src={adminAvatarUrl}
                    alt={adminName || 'Admin'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center text-[10px] font-semibold shrink-0">
                    {initials}
                  </span>
                )}
                <span className="hidden sm:inline text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[140px] truncate">
                  {adminName || 'Admin'}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-lg p-2 z-40">
                  <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 mb-1.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {adminName || 'Platform Admin'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {adminEmail}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      selectTab('account');
                    }}
                    className="w-full flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <UserCog className="w-3.5 h-3.5 text-slate-400" />
                    <span>Admin Account</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      selectTab('website');
                    }}
                    className="w-full flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    <span>Website Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      selectTab('notes');
                    }}
                    className="w-full flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-slate-400" />
                    <span>Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      selectTab('logs');
                    }}
                    className="w-full flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>Audit Logs</span>
                  </button>
                  <div className="h-px bg-slate-100 dark:bg-slate-800 my-1.5" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2 h-9 px-2.5 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Admin Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 lg:px-8 py-5 lg:py-7 pb-20 lg:pb-10">
          <SuperAdminView
            activeTab={activeTab}
            onSelectTab={selectTab}
            currentUserId={currentUserId}
            homeTenantId={homeTenantId}
          />
        </main>
      </div>

      {/* Dedicated Admin Mobile Bottom Navigation (Zero Restaurant POS/Kitchen/Waiter items) */}
      <nav
        aria-label="Admin mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 grid grid-cols-4"
      >
        {MOBILE_BOTTOM_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const badge = item.id === 'inbox' && inboxCount > 0 ? inboxCount : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                isActive
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              <span className="relative inline-flex">
                <Icon className="w-[18px] h-[18px]" />
                {badge > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </span>
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            ['plans', 'website', 'broadcasts', 'connect', 'logs', 'notes', 'account'].includes(activeTab)
              ? 'text-slate-900 dark:text-slate-100'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          <MoreHorizontal className="w-[18px] h-[18px]" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
