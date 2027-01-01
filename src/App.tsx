import React, { Suspense, lazy, useCallback, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { io } from 'socket.io-client';
import { LogOut, ShieldOff } from 'lucide-react';
import { auth } from './lib/firebase';
import { apiFetch } from './lib/api';
import {
  closeDesktopSplashscreen,
  getSocketServerUrl,
  isTauriDesktop,
  notifyDesktop,
} from './lib/desktop';
import { isCapacitorMobile, notifyMobile } from './lib/mobile';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './components/layout/AppShell';
import { DesktopTitlebar } from './components/layout/DesktopTitlebar';
import { ToastStack } from './components/ui/Primitives';
import { AutoGrowTextareas } from './components/ui/AutoGrowTextareas';
import { SkeletonWebsite } from './components/ui/Skeletons';
import { RestoCraftLoadingScreen } from './components/brand/RestoCraftBrand';
import { AuthView } from './views/AuthView';
import { ShopBrandLoader } from './components/website/ShopBrandLoader';

const CustomerPortalView = lazy(() =>
  import('./views/CustomerPortalView').then((m) => ({ default: m.CustomerPortalView }))
);
const DashboardView = lazy(() =>
  import('./views/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const NewOrderView = lazy(() =>
  import('./views/NewOrderView').then((m) => ({ default: m.NewOrderView }))
);
const OrdersView = lazy(() =>
  import('./views/OrdersView').then((m) => ({ default: m.OrdersView }))
);
const KdsView = lazy(() =>
  import('./views/KdsView').then((m) => ({ default: m.KdsView }))
);
const WaiterView = lazy(() =>
  import('./views/WaiterView').then((m) => ({ default: m.WaiterView }))
);
const TablesReservationsView = lazy(() =>
  import('./views/TablesReservationsView').then((m) => ({ default: m.TablesReservationsView }))
);
const CctvCamerasView = lazy(() =>
  import('./views/CctvCamerasView').then((m) => ({ default: m.CctvCamerasView }))
);
const GuestWifiView = lazy(() =>
  import('./views/GuestWifiView').then((m) => ({ default: m.GuestWifiView }))
);
const PublicWifiConnectView = lazy(() =>
  import('./views/PublicWifiConnectView').then((m) => ({ default: m.PublicWifiConnectView }))
);
const MenuCatalogView = lazy(() =>
  import('./views/MenuCatalogView').then((m) => ({ default: m.MenuCatalogView }))
);
const CrmLoyaltyView = lazy(() =>
  import('./views/CrmLoyaltyView').then((m) => ({ default: m.CrmLoyaltyView }))
);
const QrCustomerView = lazy(() =>
  import('./views/QrCustomerView').then((m) => ({ default: m.QrCustomerView }))
);
const AiAssistantView = lazy(() =>
  import('./views/AiAssistantView').then((m) => ({ default: m.AiAssistantView }))
);
const AnalyticsView = lazy(() =>
  import('./views/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const GstFilingView = lazy(() =>
  import('./views/GstFilingView').then((m) => ({ default: m.GstFilingView }))
);
const ReportsView = lazy(() =>
  import('./views/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const WhatsAppView = lazy(() =>
  import('./views/WhatsAppView').then((m) => ({ default: m.WhatsAppView }))
);
const WebsiteView = lazy(() =>
  import('./views/WebsiteView').then((m) => ({ default: m.WebsiteView }))
);
const SettingsStorefrontView = lazy(() =>
  import('./views/SettingsStorefrontView').then((m) => ({ default: m.SettingsStorefrontView }))
);
const PlanView = lazy(() =>
  import('./views/PlanView').then((m) => ({ default: m.PlanView }))
);
const BillingHistoryView = lazy(() =>
  import('./views/BillingHistoryView').then((m) => ({ default: m.BillingHistoryView }))
);
const AdminConsoleShell = lazy(() =>
  import('./views/AdminConsoleShell').then((m) => ({ default: m.AdminConsoleShell }))
);
const AdminAuthGate = lazy(() =>
  import('./views/AdminAuthGate').then((m) => ({ default: m.AdminAuthGate }))
);
const InviteAcceptView = lazy(() =>
  import('./views/InviteAcceptView').then((m) => ({ default: m.InviteAcceptView }))
);
const ShopSubdomainCreatorView = lazy(() =>
  import('./views/ShopSubdomainCreatorView').then((m) => ({ default: m.ShopSubdomainCreatorView }))
);
const SubdomainStorefrontView = lazy(() =>
  import('./views/SubdomainStorefrontView').then((m) => ({ default: m.SubdomainStorefrontView }))
);
const RestaurantWebsiteView = lazy(() =>
  import('./views/RestaurantWebsiteView').then((m) => ({ default: m.RestaurantWebsiteView }))
);
import {
  canAccessRoute,
  getDefaultRouteForRole,
  getRoleMeta,
  summarizePermissionChange,
} from './lib/team-roles';
import {
  extractSubdomainFromHost,
  type SubdomainBootstrapPayload,
} from './lib/subdomain';
import { formatInr } from './lib/restaurant-engine';
import {
  claimOrderAnnouncement,
  configureSoundboxAuthHeaders,
  getOrdersAudioPreference,
  installGlobalAudioUnlocker,
  markOrdersAlreadySeen,
  playNewOrderChime,
} from './lib/order-sound';
import {
  getPlatformFeatureLabel,
  getRequiredPlatformFlagForRoute,
  normalizePlatformFeatureFlags,
  type PlatformFeatureFlags,
} from './lib/platform-settings';
import {
  getPlanFeatureLabel,
  getRequiredPlanFeatureForRoute,
  hasPlanFeature,
} from './lib/plan-features';
import {
  MaintenanceNoticeScreen,
  ModuleDisabledNoticeScreen,
} from './components/ui/PlatformNotices';
import type { Branch, OrderRecord, SubscriptionPlan, Tenant } from './types/restaurant';

declare global {
  interface Window {
    __SHOP_SUBDOMAIN_CONTEXT__?: SubdomainBootstrapPayload;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

interface BootstrapResponse {
  auth?: {
    userId?: number;
    uid: string;
    email: string;
    fullName: string;
    role: string;
    permissions?: string[];
    tenantId: number;
    homeTenantId?: number;
    branchId: number | null;
    isFirebaseAuthenticated: boolean;
    isPlatformAdmin?: boolean;
    avatarUrl?: string;
  };
  owner?: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
    avatarUrl?: string;
    status?: string;
  } | null;
  tenant?: Tenant;
  plan?: SubscriptionPlan;
  plans: SubscriptionPlan[];
  branches: Branch[];
  unreadNotificationsCount: number;
  platform?: {
    maintenanceMode: boolean;
    maintenanceMessage: string;
    publicBannerEnabled: boolean;
    publicBannerText: string;
    publicBannerTone: 'info' | 'warning' | 'feature';
    featureFlags: PlatformFeatureFlags;
  };
}

function AdminRouteHost() {
  const { activeTenantId, firebaseUser, setFirebaseUser } = useAppStore();
  const isBusinessAuthenticated = Boolean(firebaseUser && firebaseUser.role !== 'customer');

  const {
    data: bootstrap,
    isLoading,
    isPending,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery<BootstrapResponse>({
    queryKey: ['bootstrap', activeTenantId],
    queryFn: () => apiFetch('/api/bootstrap'),
    enabled: isBusinessAuthenticated,
  });

  if (!isBusinessAuthenticated) {
    return <AdminAuthGate onAuthenticated={() => void refetch()} />;
  }

  if (!bootstrap && (isLoading || isPending || isFetching)) {
    return (
      <RestoCraftLoadingScreen
        message="Opening Admin Console..."
        sublabel="Verifying administrator session"
      />
    );
  }

  if (isError && !bootstrap) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#F5F6F8] dark:bg-[#080C12] p-6">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F1622] border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4 shadow-sm">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Unable to load Admin Console
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {error instanceof Error ? error.message : 'Session verification failed.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setFirebaseUser(null)}
              className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Back to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!bootstrap?.auth?.isPlatformAdmin) {
    return <AdminAuthGate onAuthenticated={() => void refetch()} />;
  }

  return (
    <AdminConsoleShell
      currentUserId={bootstrap.auth.userId || 0}
      homeTenantId={bootstrap.auth.homeTenantId || bootstrap.tenant?.id || 1}
      adminEmail={bootstrap.auth.email || firebaseUser?.email || ''}
      adminName={bootstrap.auth.fullName || firebaseUser?.displayName || 'Admin'}
      adminAvatarUrl={bootstrap.auth.avatarUrl || ''}
    />
  );
}

function AuthenticatedWorkspace() {
  const qc = useQueryClient();
  const location = useLocation();
  const { activeTenantId, setSocketConnected, addToast } = useAppStore();

  const { data: bootstrap } = useQuery<BootstrapResponse>({
    queryKey: ['bootstrap', activeTenantId],
    queryFn: () => apiFetch('/api/bootstrap'),
    staleTime: 10_000,
  });

  const effectiveTenantId = bootstrap?.auth?.tenantId || activeTenantId;
  const currentUserIdRef = useRef<number | undefined>(bootstrap?.auth?.userId);
  const prevAuthSnapshotRef = useRef<{
    userId?: number;
    role: string;
    permissions: string[];
  } | null>(null);
  const signingOutForAccessRef = useRef(false);

  currentUserIdRef.current = bootstrap?.auth?.userId;

  const forceSignOutForAccessChange = useCallback(
    async (title: string, description: string) => {
      if (signingOutForAccessRef.current) return;
      signingOutForAccessRef.current = true;
      try {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      } catch {
        // ignore logout cleanup error
      }
      try {
        await signOut(auth);
      } catch {
        // ignore if password-authenticated
      }
      useAppStore.getState().setFirebaseUser(null);
      qc.clear();
      addToast({
        type: 'info',
        title,
        description,
      });
    },
    [qc, addToast]
  );

  // Detect live role or permission changes for the currently signed-in user
  useEffect(() => {
    const authInfo = bootstrap?.auth;
    if (!authInfo?.role) return;

    const nextPermissions = Array.isArray(authInfo.permissions) ? authInfo.permissions : [];
    const prev = prevAuthSnapshotRef.current;

    if (prev && prev.userId === authInfo.userId) {
      const summary = summarizePermissionChange(prev, {
        role: authInfo.role,
        permissions: nextPermissions,
      });
      if (summary) {
        addToast({
          type: summary.removed > 0 && summary.added === 0 ? 'info' : 'success',
          title: summary.title,
          description: summary.description,
        });
      }
    }

    prevAuthSnapshotRef.current = {
      userId: authInfo.userId,
      role: authInfo.role,
      permissions: [...nextPermissions],
    };

    const currentStoreUser = useAppStore.getState().firebaseUser;
    if (currentStoreUser && currentStoreUser.role !== authInfo.role) {
      useAppStore.getState().setFirebaseUser({
        ...currentStoreUser,
        role: authInfo.role,
      });
    }
  }, [bootstrap?.auth?.userId, bootstrap?.auth?.role, bootstrap?.auth?.permissions, addToast]);

  // Configure Soundbox TTS auth headers & persistent mobile/desktop audio unlocker once
  useEffect(() => {
    configureSoundboxAuthHeaders(() => {
      const { activeTenantId: tid, firebaseUser: user } = useAppStore.getState();
      const headers: Record<string, string> = {
        'x-tenant-id': String(tid),
      };
      if (user?.idToken) {
        headers.Authorization = `Bearer ${user.idToken}`;
      }
      return headers;
    });
    installGlobalAudioUnlocker();
  }, []);

  // Silent real-time Socket.IO sync strictly for live operational views (Orders, KDS, Waiter, Tables, Notifications)
  useEffect(() => {
    const invalidateOrders = () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['kds-orders'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['staff-workspace'] });
    };

    const isDedicatedStationScreen = () =>
      typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/kds') ||
        window.location.pathname.startsWith('/waiter'));

    const announceIncomingOrder = (incoming: Partial<OrderRecord> | null | undefined) => {
      if (!incoming) return;
      if (incoming.status === 'held') {
        if (incoming.riskAssessment?.verdict === 'flagged' && !isDedicatedStationScreen()) {
          if (!claimOrderAnnouncement(incoming.id)) return;
          const reasons = (incoming.riskAssessment.reasons || []).map((r) => r.label).join(', ');
          addToast({
            type: 'error',
            title: `Held for Verification: #${incoming.orderNumber || incoming.id || ''}`,
            description: reasons
              ? `${reasons} — blocked from Kitchen until verified.`
              : 'Flagged by Auto Filter — check Pending Verification tab.',
          });
        }
        return;
      }
      if (!claimOrderAnnouncement(incoming.id)) return;
      if (isDedicatedStationScreen()) return;

      const tableSuffix = incoming.tableNumber
        ? ` · Table ${String(incoming.tableNumber).replace(/^table\s*/i, '')}`
        : '';

      addToast({
        type: 'info',
        title: `New order received: #${incoming.orderNumber || incoming.id || ''}`,
        description: `${incoming.customerName || 'Walk-in Guest'}${tableSuffix} · ${formatInr(
          Number(incoming.totalInr) || 0
        )}`,
      });

      if (getOrdersAudioPreference()) {
        void playNewOrderChime({
          orderId: incoming.id,
          amountInr: incoming.totalInr,
          tableNumber: incoming.tableNumber,
          orderType: incoming.orderType,
          customerName: incoming.customerName,
        });
      }

      if (isTauriDesktop()) {
        void notifyDesktop(
          `New Order #${incoming.orderNumber || incoming.id || ''}`,
          `${(incoming.orderType === 'dine_in' || incoming.orderType === 'qr_table') && incoming.tableNumber ? `Table ${incoming.tableNumber}` : incoming.customerName || 'Guest'} • ${formatInr(Number(incoming.totalInr || 0))}`,
          { critical: true }
        );
      } else if (isCapacitorMobile()) {
        void notifyMobile(
          `New Order #${incoming.orderNumber || incoming.id || ''}`,
          `${(incoming.orderType === 'dine_in' || incoming.orderType === 'qr_table') && incoming.tableNumber ? `Table ${incoming.tableNumber}` : incoming.customerName || 'Guest'} • ${formatInr(Number(incoming.totalInr || 0))}`,
          { critical: true }
        );
      }
    };

    const socket = io(getSocketServerUrl(), {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    let hasConnectedOnce = false;

    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('join:tenant', effectiveTenantId);
      if (hasConnectedOnce) {
        qc.invalidateQueries({ queryKey: ['bootstrap'] });
        qc.invalidateQueries({ queryKey: ['team-members'] });
        invalidateOrders();
        invalidateNotifications();
      }
      hasConnectedOnce = true;
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    const handleOrderCreated = (eventPayload: unknown) => {
      invalidateOrders();
      invalidateNotifications();
      const wrapped = eventPayload as { data?: Partial<OrderRecord> } | Partial<OrderRecord> | null;
      const incoming =
        wrapped && typeof wrapped === 'object' && 'data' in wrapped && wrapped.data
          ? wrapped.data
          : (wrapped as Partial<OrderRecord> | null);
      announceIncomingOrder(incoming);
    };

    const invalidateTables = () => {
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['table-zones'] });
      qc.invalidateQueries({ queryKey: ['reservations'] });
      qc.invalidateQueries({ queryKey: ['staff-workspace'] });
    };

    const invalidateMenu = () => {
      qc.invalidateQueries({ queryKey: ['menu'] });
      qc.invalidateQueries({ queryKey: ['qr-menu'] });
    };

    const invalidateNotifications = () => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
    };

    const invalidateStaffTasks = () => {
      qc.invalidateQueries({ queryKey: ['staff-workspace'] });
      qc.invalidateQueries({ queryKey: ['tables'] });
      invalidateNotifications();
    };

    const invalidateInventory = () => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
    };

    const invalidateFinance = () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    };

    const invalidateCrm = () => {
      qc.invalidateQueries({ queryKey: ['crm'] });
      qc.invalidateQueries({ queryKey: ['customers'] });
      invalidateNotifications();
    };

    const invalidateSupport = () => {
      qc.invalidateQueries({ queryKey: ['support-tickets'] });
      qc.invalidateQueries({ queryKey: ['support-ticket-detail'] });
    };

    const handleOrderUpdated = () => {
      invalidateOrders();
      invalidateNotifications();
    };

    socket.on('order:created', handleOrderCreated);
    socket.on('order:updated', handleOrderUpdated);
    socket.on('table:updated', invalidateTables);
    socket.on('reservation:updated', invalidateTables);
    socket.on('wifi:updated', () => {
      qc.invalidateQueries({ queryKey: ['wifi-dashboard'] });
    });
    socket.on('task:created', invalidateStaffTasks);
    socket.on('task:updated', invalidateStaffTasks);
    socket.on('menu:availability_updated', invalidateMenu);
    socket.on('inventory:updated', invalidateInventory);
    socket.on('expense:updated', invalidateFinance);
    socket.on('complaint:updated', invalidateCrm);
    socket.on('customer:wallet_updated', invalidateCrm);
    const invalidatePlatform = () => {
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      qc.invalidateQueries({ queryKey: ['public-platform-config'] });
      qc.invalidateQueries({ queryKey: ['super-admin-overview'] });
    };

    socket.on('notification:created', invalidateNotifications);
    socket.on('support:updated', invalidateSupport);
    socket.on('platform:settings_updated', invalidatePlatform);
    socket.on('tenant:settings_updated', () => {
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
    });

    const handleTeamUpdated = () => {
      qc.invalidateQueries({ queryKey: ['team-members'] });
    };

    const handleTeamMemberUpdated = (eventPayload: unknown) => {
      qc.invalidateQueries({ queryKey: ['team-members'] });
      const wrapped = eventPayload as {
        data?: { userId?: number; status?: string };
        userId?: number;
        status?: string;
      } | null;
      const payload = wrapped && typeof wrapped === 'object' && 'data' in wrapped && wrapped.data
        ? wrapped.data
        : wrapped;
      if (!payload || typeof payload.userId !== 'number') return;
      if (currentUserIdRef.current && payload.userId === currentUserIdRef.current) {
        if (payload.status === 'inactive') {
          void forceSignOutForAccessChange(
            'Account access paused',
            'Your account was deactivated by the restaurant Owner or Manager.'
          );
          return;
        }
        qc.invalidateQueries({ queryKey: ['bootstrap'] });
        qc.invalidateQueries({ queryKey: ['dashboard'] });
        qc.invalidateQueries({ queryKey: ['analytics'] });
        qc.invalidateQueries({ queryKey: ['payment-gateways'] });
        qc.invalidateQueries({ queryKey: ['whatsapp'] });
        qc.invalidateQueries({ queryKey: ['whatsflow'] });
        qc.invalidateQueries({ queryKey: ['shop-subdomains'] });
        qc.invalidateQueries({ queryKey: ['team-members'] });
        invalidateOrders();
        invalidateTables();
        invalidateMenu();
        invalidateCrm();
        invalidateInventory();
        invalidateFinance();
        invalidateNotifications();
      }
    };

    const handleTeamMemberDeleted = (eventPayload: unknown) => {
      qc.invalidateQueries({ queryKey: ['team-members'] });
      const wrapped = eventPayload as {
        data?: { userId?: number };
        userId?: number;
      } | null;
      const payload = wrapped && typeof wrapped === 'object' && 'data' in wrapped && wrapped.data
        ? wrapped.data
        : wrapped;
      if (!payload || typeof payload.userId !== 'number') return;
      if (currentUserIdRef.current && payload.userId === currentUserIdRef.current) {
        void forceSignOutForAccessChange(
          'Account access removed',
          'Your account was removed from this restaurant team.'
        );
      }
    };

    socket.on('team:updated', handleTeamUpdated);
    socket.on('team:member_updated', handleTeamMemberUpdated);
    socket.on('team:member_deleted', handleTeamMemberDeleted);

    let lastAuthRefreshAt = 0;
    const handleAuthRefreshEvent = () => {
      const now = Date.now();
      if (now - lastAuthRefreshAt < 800) return;
      lastAuthRefreshAt = now;
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      qc.invalidateQueries({ queryKey: ['team-members'] });
    };

    const handleAuthUnauthorizedEvent = () => {
      void forceSignOutForAccessChange(
        'Session ended',
        'Your access changed or your account is no longer active. Please sign in again.'
      );
    };

    window.addEventListener('rasoios:auth-refresh', handleAuthRefreshEvent);
    window.addEventListener('rasoios:auth-unauthorized', handleAuthUnauthorizedEvent);

    // Silent fallback watcher: runs ONLY when Socket.IO is disconnected and tab is visible
    let active = true;
    let watcherBootstrapped = false;

    const checkLatestOrders = async () => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const recent = await apiFetch<OrderRecord[]>('/api/orders?limit=15');
        if (!active || !Array.isArray(recent)) return;
        if (!watcherBootstrapped) {
          watcherBootstrapped = true;
          markOrdersAlreadySeen(recent.map((o) => o.id));
          return;
        }
        const newlyFound = recent.filter(
          (ord) => ord.status !== 'held' && claimOrderAnnouncement(ord.id)
        );
        if (newlyFound.length > 0) {
          if (!isDedicatedStationScreen()) {
            const latest = newlyFound[0];
            const tableSuffix = latest.tableNumber
              ? ` · Table ${String(latest.tableNumber).replace(/^table\s*/i, '')}`
              : '';
            addToast({
              type: 'info',
              title: `New order received: #${latest.orderNumber || latest.id}`,
              description: `${latest.customerName || 'Walk-in Guest'}${tableSuffix} · ${formatInr(
                Number(latest.totalInr) || 0
              )}`,
            });
            if (getOrdersAudioPreference()) {
              void playNewOrderChime({
                orderId: latest.id,
                amountInr: latest.totalInr,
                tableNumber: latest.tableNumber,
                orderType: latest.orderType,
                customerName: latest.customerName,
                orderCount: newlyFound.length,
              });
            }
          }
          invalidateOrders();
        }
      } catch {
        // Ignore transient network hiccups; next fallback check will catch up
      }
    };

    // Initial seed so existing orders aren't announced as new when Socket.IO emits
    void checkLatestOrders();
    const pollTimer = window.setInterval(() => {
      if (socket.connected) return;
      void checkLatestOrders();
    }, 20_000);

    const handleResumeSync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      if (!socket.connected) {
        socket.connect();
        void checkLatestOrders();
      } else {
        socket.emit('join:tenant', effectiveTenantId);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleResumeSync);
    }
    window.addEventListener('online', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleResumeSync);
      }
      window.removeEventListener('online', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
      window.removeEventListener('rasoios:auth-refresh', handleAuthRefreshEvent);
      window.removeEventListener('rasoios:auth-unauthorized', handleAuthUnauthorizedEvent);
      socket.disconnect();
    };
  }, [effectiveTenantId, qc, setSocketConnected, addToast, forceSignOutForAccessChange]);

  const tenant = bootstrap?.tenant;
  const plan = bootstrap?.plan;
  const plans = bootstrap?.plans || [];
  const branches = bootstrap?.branches || [];
  const unreadCount = bootstrap?.unreadNotificationsCount || 0;
  const firebaseUser = useAppStore((s) => s.firebaseUser);
  const effectiveRole = bootstrap?.auth?.role || firebaseUser?.role || 'staff';
  const effectivePermissions = bootstrap?.auth?.permissions;
  const defaultRoute = getDefaultRouteForRole(effectiveRole, effectivePermissions);
  const hasAnyAccessibleModule = canAccessRoute(effectiveRole, defaultRoute, effectivePermissions);

  const platformFlags = bootstrap?.platform?.featureFlags
    ? normalizePlatformFeatureFlags(bootstrap.platform.featureFlags)
    : undefined;
  const isPlatformAdmin = Boolean(bootstrap?.auth?.isPlatformAdmin);
  const maintenanceActive = Boolean(bootstrap?.platform?.maintenanceMode && !isPlatformAdmin);

  const handleZeroAccessSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore logout cleanup error
    }
    try {
      await signOut(auth);
    } catch {
      // ignore if password-authenticated
    }
    useAppStore.getState().setFirebaseUser(null);
    qc.clear();
  };

  const guardRoute = (path: string, element: React.ReactElement) => {
    if (!hasAnyAccessibleModule) {
      const roleMeta = getRoleMeta(effectiveRole);
      return (
        <div className="max-w-lg mx-auto my-12 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <ShieldOff className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              No Modules Assigned
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Your account ({roleMeta.label}) currently has no workspace permissions enabled. Ask
              your restaurant Owner or Manager to enable access under{' '}
              <span className="font-semibold text-stone-800 dark:text-stone-200">
                Team &amp; Roles
              </span>
              .
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleZeroAccessSignOut}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-stone-200 text-white dark:text-stone-900 text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      );
    }
    if (!canAccessRoute(effectiveRole, path, effectivePermissions)) {
      return <Navigate to={defaultRoute} replace />;
    }
    if (platformFlags) {
      const reqKey = getRequiredPlatformFlagForRoute(path);
      if (reqKey && platformFlags[reqKey] === false) {
        return (
          <ModuleDisabledNoticeScreen
            moduleName={getPlatformFeatureLabel(reqKey)}
            backTo="/"
            backLabel="Back to Dashboard"
          />
        );
      }
    }
    const reqPlanFeature = getRequiredPlanFeatureForRoute(path);
    if (reqPlanFeature && bootstrap?.plan && !hasPlanFeature(bootstrap.plan, reqPlanFeature)) {
      return (
        <ModuleDisabledNoticeScreen
          moduleName={getPlanFeatureLabel(reqPlanFeature)}
          description={`${getPlanFeatureLabel(reqPlanFeature)} is not included in your ${bootstrap.plan.name} plan. Upgrade your plan or contact your platform admin to enable this module.`}
          backTo="/plan"
          backLabel="View Plan & Upgrade"
        />
      );
    }
    return element;
  };

  // Never let an admin path render inside the restaurant owner's AppShell
  if (
    location.pathname === '/admin' ||
    location.pathname.startsWith('/admin/') ||
    location.pathname === '/super-admin' ||
    location.pathname.startsWith('/super-admin/')
  ) {
    return <AdminRouteHost />;
  }

  if (maintenanceActive) {
    return (
      <MaintenanceNoticeScreen
        message={bootstrap?.platform?.maintenanceMessage}
        showAdminLink={isPlatformAdmin}
      />
    );
  }

  return (
    <AppShell
      authContext={bootstrap?.auth}
      tenant={tenant}
      plan={bootstrap?.plan}
      branches={branches}
      unreadCount={unreadCount}
      platformFlags={platformFlags}
    >
      <Suspense
        fallback={
          /^\/(?:shop|site|qr)\//i.test(location.pathname) ? (
            <ShopBrandLoader
              slug={location.pathname.match(/^\/(?:shop|site)\/([^/]+)/i)?.[1] || ''}
            />
          ) : (
            <RestoCraftLoadingScreen message="Loading..." />
          )
        }
      >
      <Routes>
        <Route
          path="/"
          element={guardRoute(
            '/',
            <DashboardView
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
              userName={bootstrap?.auth?.fullName || firebaseUser?.displayName || undefined}
            />
          )}
        />
        <Route
          path="/dashboard"
          element={guardRoute(
            '/dashboard',
            <DashboardView
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
              userName={bootstrap?.auth?.fullName || firebaseUser?.displayName || undefined}
            />
          )}
        />
        <Route
          path="/new-order"
          element={guardRoute(
            '/new-order',
            <NewOrderView
              tenant={tenant}
              branches={branches}
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
            />
          )}
        />
        <Route
          path="/orders"
          element={guardRoute(
            '/orders',
            <OrdersView
              tenant={tenant}
              branches={branches}
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
            />
          )}
        />
        <Route
          path="/orders/:tab"
          element={guardRoute(
            '/orders',
            <OrdersView
              tenant={tenant}
              branches={branches}
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
            />
          )}
        />
        <Route path="/kds" element={guardRoute('/kds', <KdsView tenant={tenant} />)} />
        <Route
          path="/waiter"
          element={guardRoute('/waiter', <WaiterView tenant={tenant} branches={branches} />)}
        />
        <Route
          path="/waiter/:tab"
          element={guardRoute('/waiter', <WaiterView tenant={tenant} branches={branches} />)}
        />
        <Route
          path="/tables"
          element={guardRoute(
            '/tables',
            <TablesReservationsView
              tenant={tenant}
              branches={branches}
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
            />
          )}
        />
        <Route
          path="/cctv"
          element={guardRoute(
            '/cctv',
            <CctvCamerasView userRole={effectiveRole} />
          )}
        />
        <Route
          path="/wifi"
          element={guardRoute(
            '/wifi',
            <GuestWifiView userRole={effectiveRole} />
          )}
        />
        <Route
          path="/menu"
          element={guardRoute(
            '/menu',
            <MenuCatalogView
              userRole={effectiveRole}
              userPermissions={effectivePermissions}
            />
          )}
        />
        <Route path="/expenses" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/financials" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/inventory" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/staff" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/crm" element={guardRoute('/crm', <CrmLoyaltyView />)} />
        <Route path="/crm/:tab" element={guardRoute('/crm', <CrmLoyaltyView />)} />
        <Route
          path="/integrations"
          element={guardRoute('/integrations', <WhatsAppView tenant={tenant} defaultTab="whatsapp" />)}
        />
        <Route
          path="/integrations/:tab"
          element={guardRoute('/integrations', <WhatsAppView tenant={tenant} />)}
        />
        <Route
          path="/whatsapp"
          element={guardRoute('/whatsapp', <WhatsAppView tenant={tenant} defaultTab="whatsapp" />)}
        />
        <Route path="/ai-advisor" element={guardRoute('/ai-advisor', <AiAssistantView />)} />
        <Route path="/analytics" element={guardRoute('/analytics', <AnalyticsView />)} />
        <Route path="/analytics/gst-filing" element={guardRoute('/analytics', <GstFilingView />)} />
        <Route
          path="/analytics/reports"
          element={guardRoute('/reports', <ReportsView initialTab="catalogue" />)}
        />
        <Route
          path="/reports"
          element={guardRoute('/reports', <ReportsView initialTab="catalogue" />)}
        />
        <Route
          path="/reports/catalogue"
          element={guardRoute('/reports', <ReportsView initialTab="catalogue" />)}
        />
        <Route
          path="/reports/custom"
          element={guardRoute('/reports', <ReportsView initialTab="custom" />)}
        />
        <Route
          path="/reports/:reportId"
          element={guardRoute('/reports', <ReportsView initialTab="catalogue" />)}
        />
        <Route
          path="/website"
          element={guardRoute('/website', <WebsiteView tenant={tenant} />)}
        />
        <Route
          path="/website/:tab"
          element={guardRoute('/website', <WebsiteView tenant={tenant} />)}
        />
        <Route
          path="/settings"
          element={guardRoute(
            '/settings',
            <SettingsStorefrontView
              tenant={tenant}
              owner={bootstrap?.owner}
              userRole={effectiveRole}
            />
          )}
        />
        <Route
          path="/settings/:tab"
          element={guardRoute(
            '/settings',
            <SettingsStorefrontView
              tenant={tenant}
              owner={bootstrap?.owner}
              userRole={effectiveRole}
            />
          )}
        />
        <Route
          path="/settings/:tab/:itemId"
          element={guardRoute(
            '/settings',
            <SettingsStorefrontView
              tenant={tenant}
              owner={bootstrap?.owner}
              userRole={effectiveRole}
            />
          )}
        />
        <Route
          path="/plan"
          element={guardRoute(
            '/plan',
            <PlanView tenant={tenant} plan={plan} plans={plans} />
          )}
        />
        <Route
          path="/plan/history"
          element={guardRoute(
            '/plan/history',
            <BillingHistoryView />
          )}
        />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
      </Suspense>
    </AppShell>
  );
}

function WorkspaceRouter() {
  const location = useLocation();
  const qc = useQueryClient();
  const { firebaseUser, authReady, setFirebaseUser, setAuthReady } = useAppStore();

  const { data: publicPlatform } = useQuery<{
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    featureFlags?: PlatformFeatureFlags;
  }>({
    queryKey: ['public-platform-config'],
    queryFn: async () => {
      const res = await fetch('/api/public/platform-config');
      if (!res.ok) return {};
      return res.json();
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  // Live sync whenever Super Admin toggles Maintenance Mode or any global module switch
  useEffect(() => {
    const socket = io(getSocketServerUrl(), {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    const onSettingsUpdated = () => {
      qc.invalidateQueries({ queryKey: ['public-platform-config'] });
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
      qc.invalidateQueries({ queryKey: ['qr-menu'] });
      qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
    };
    socket.on('platform:settings_updated', onSettingsUpdated);
    return () => {
      socket.off('platform:settings_updated', onSettingsUpdated);
      socket.disconnect();
    };
  }, [qc]);

  // Strictly check existing Firebase Google OR HttpOnly cookie session without ever auto-logging in
  useEffect(() => {
    let active = true;

    async function hydrateSessionCookie() {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.authenticated && data?.user) {
          setFirebaseUser({
            uid: data.user.uid,
            email: data.user.email,
            displayName: data.user.fullName,
            photoURL: data.user.avatarUrl || '',
            idToken: '', // Cookie carries session securely
            authProvider: data.user.authProvider || 'password',
            role: data.user.role,
            tenantId: data.user.tenantId,
          });
        }
      } catch {
        // remain logged out
      }
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const isQrRoute =
            window.location.pathname.startsWith('/qr/') ||
            window.location.pathname.startsWith('/wifi/');
          // Never auto-provision an unverified Google account before Step 3 business onboarding completes
          const res = await fetch('/api/auth/session?checkOnly=1', {
            headers: { Authorization: `Bearer ${idToken}` },
            credentials: 'include',
          });
          const data = res.ok ? await res.json() : null;
          if (!active) return;
          if (data?.authenticated && data?.user) {
            setFirebaseUser({
              uid: user.uid,
              email: data.user.email || user.email || '',
              displayName: data.user.fullName || user.displayName || user.email || 'User',
              photoURL: data.user.avatarUrl || user.photoURL || '',
              idToken,
              authProvider: 'google',
              role: data.user.role,
              tenantId: data.user.tenantId,
            });
          } else if (isQrRoute) {
            setFirebaseUser({
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || user.email || 'Guest',
              photoURL: user.photoURL || '',
              idToken,
              authProvider: 'google',
              role: 'customer',
              tenantId: 1,
            });
          } else {
            await hydrateSessionCookie();
          }
        } catch {
          if (active) setFirebaseUser(null);
        }
      } else {
        await hydrateSessionCookie();
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [setFirebaseUser, setAuthReady]);

  if (!authReady) {
    const isShopRoute =
      /^\/(?:shop|site|qr)\//i.test(location.pathname) ||
      Boolean((window as unknown as { __SHOP_BRAND_BOOT__?: unknown }).__SHOP_BRAND_BOOT__);
    if (isShopRoute) {
      return (
        <ShopBrandLoader
          slug={location.pathname.match(/^\/(?:shop|site)\/([^/]+)/i)?.[1] || ''}
        />
      );
    }
    return <RestoCraftLoadingScreen message="Loading..." />;
  }

  const isBusinessAuthenticated = Boolean(firebaseUser && firebaseUser.role !== 'customer');
  const isCustomerAuthenticated = Boolean(firebaseUser && firebaseUser.role === 'customer');
  const isAdminPath =
    location.pathname === '/admin' ||
    location.pathname.startsWith('/admin/') ||
    location.pathname === '/super-admin' ||
    location.pathname.startsWith('/super-admin/');
  const isPlatformAdminUser = firebaseUser?.role === 'super_admin';

  // Maintenance Mode closes EVERY public page, shop website, QR menu & login page — Admin ALWAYS stays open
  if (publicPlatform?.maintenanceMode && !isAdminPath && !isPlatformAdminUser) {
    return (
      <>
        <MaintenanceNoticeScreen message={publicPlatform.maintenanceMessage} showAdminLink />
        <ToastStack />
      </>
    );
  }

  return (
    <>
      <Suspense
        fallback={
          /^\/(?:shop|site|qr)\//i.test(location.pathname) ? (
            <ShopBrandLoader
              slug={location.pathname.match(/^\/(?:shop|site)\/([^/]+)/i)?.[1] || ''}
            />
          ) : (
            <RestoCraftLoadingScreen message="Loading..." />
          )
        }
      >
      <Routes>
        {/* Dedicated Separate Dining Customer Portal, Table QR Ordering, 5-Page Public Restaurant Website, Subdomain Studio & Team Invite */}
        <Route path="/customer" element={<CustomerPortalView />} />
        <Route path="/qr/:token" element={<QrCustomerView />} />
        <Route path="/wifi/:token" element={<PublicWifiConnectView />} />
        <Route path="/shop/:slug" element={<RestaurantWebsiteView />} />
        <Route path="/shop/:slug/:page" element={<RestaurantWebsiteView />} />
        <Route path="/site/:slug" element={<RestaurantWebsiteView />} />
        <Route path="/site/:slug/:page" element={<RestaurantWebsiteView />} />
        <Route path="/invite/:token" element={<InviteAcceptView />} />
        <Route path="/create-shop" element={<ShopSubdomainCreatorView />} />

        {/* Restaurant Owner/Staff Auth routes (public landing site extracted to ./landing-site) */}
        <Route
          path="/login"
          element={
            isBusinessAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <AuthView initialMode="login" />
            )
          }
        />
        <Route
          path="/forgot-password/*"
          element={
            isBusinessAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <AuthView initialMode="login" />
            )
          }
        />
        <Route
          path="/register/*"
          element={
            isBusinessAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <AuthView initialMode="register" />
            )
          }
        />

        {/* Dedicated Isolated Platform Admin Console — completely separate from restaurant workspace */}
        <Route path="/admin" element={<AdminRouteHost />} />
        <Route path="/admin/:tab" element={<AdminRouteHost />} />
        <Route path="/super-admin" element={<AdminRouteHost />} />
        <Route path="/super-admin/:tab" element={<AdminRouteHost />} />

        {/* Root & Business Workspace: redirect unauthenticated visitors to /login (or /customer) */}
        {!isBusinessAuthenticated ? (
          <Route
            path="*"
            element={<Navigate to={isCustomerAuthenticated ? '/customer' : '/login'} replace />}
          />
        ) : (
          <Route path="/*" element={<AuthenticatedWorkspace />} />
        )}
      </Routes>
      </Suspense>
      <ToastStack />
    </>
  );
}

function SubdomainHostShell() {
  const initialBootstrap =
    typeof window !== 'undefined' ? window.__SHOP_SUBDOMAIN_CONTEXT__ || null : null;
  const detectedHostSlug =
    typeof window !== 'undefined' ? extractSubdomainFromHost(window.location.host) : null;

  const isSubdomainRequest = Boolean(initialBootstrap?.isSubdomain || detectedHostSlug);

  const [payload, setPayload] = React.useState<SubdomainBootstrapPayload | null>(
    initialBootstrap?.isSubdomain ? initialBootstrap : null
  );
  const [loading, setLoading] = React.useState<boolean>(
    isSubdomainRequest && !initialBootstrap?.isSubdomain
  );

  useEffect(() => {
    if (!isSubdomainRequest || initialBootstrap?.isSubdomain) return;
    let active = true;
    fetch('/api/public/subdomain-context')
      .then((res) => res.json())
      .then((data: SubdomainBootstrapPayload) => {
        if (active) {
          setPayload(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setPayload({
            isSubdomain: true,
            found: false,
            subdomain: detectedHostSlug || '',
            rootDomain: 'arventaventures.online',
            protocol: 'https',
            mainSiteUrl: 'https://arventaventures.online',
            shop: null,
          });
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [isSubdomainRequest, initialBootstrap, detectedHostSlug]);

  const { data: subdomainPlatform } = useQuery<{
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    featureFlags?: PlatformFeatureFlags;
  }>({
    queryKey: ['public-platform-config'],
    queryFn: async () => {
      const res = await fetch('/api/public/platform-config');
      if (!res.ok) return {};
      return res.json();
    },
    enabled: isSubdomainRequest,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  if (!isSubdomainRequest) {
    return (
      <BrowserRouter>
        <DesktopRouteListener />
        <WorkspaceRouter />
      </BrowserRouter>
    );
  }

  if (loading || !payload) {
    return <SkeletonWebsite variant="storefront" />;
  }

  if (subdomainPlatform?.maintenanceMode) {
    return (
      <>
        <MaintenanceNoticeScreen
          message={subdomainPlatform.maintenanceMessage}
          showAdminLink={false}
        />
        <ToastStack />
      </>
    );
  }

  if (subdomainPlatform?.featureFlags?.restaurantWebsite === false) {
    return (
      <>
        <ModuleDisabledNoticeScreen
          fullScreen
          moduleName="Shop Websites"
          description="Shop websites have been temporarily turned off by the administrator. Please check back shortly."
        />
        <ToastStack />
      </>
    );
  }

  return (
    <>
      <SubdomainStorefrontView payload={payload} />
      <ToastStack />
    </>
  );
}

function DesktopRouteListener() {
  const navigate = useNavigate();

  useEffect(() => {
    if (!isTauriDesktop()) return;
    const onDesktopNavigate = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      if (typeof target === 'string' && target.startsWith('/')) {
        navigate(target);
      }
    };
    window.addEventListener('rasoios:desktop-navigate', onDesktopNavigate);
    return () => window.removeEventListener('rasoios:desktop-navigate', onDesktopNavigate);
  }, [navigate]);

  return null;
}

export default function App() {
  useEffect(() => {
    if (!isTauriDesktop()) return;
    const timer = window.setTimeout(() => {
      void closeDesktopSplashscreen();
    }, 550);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AutoGrowTextareas />
      <DesktopTitlebar />
      <SubdomainHostShell />
    </QueryClientProvider>
  );
}
