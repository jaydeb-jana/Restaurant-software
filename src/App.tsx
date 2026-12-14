import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { onAuthStateChanged } from 'firebase/auth';
import { io } from 'socket.io-client';
import { auth } from './lib/firebase';
import { apiFetch } from './lib/api';
import { useAppStore } from './store/useAppStore';
import { AppShell } from './components/layout/AppShell';
import { ToastStack } from './components/ui/Primitives';
import { RestoCraftLoadingScreen } from './components/brand/RestoCraftBrand';
import { LandingPageView } from './views/LandingPageView';
import { AuthView } from './views/AuthView';
import { CustomerPortalView } from './views/CustomerPortalView';
import { DashboardView } from './views/DashboardView';
import { PosView } from './views/PosView';
import { KdsView } from './views/KdsView';
import { TablesReservationsView } from './views/TablesReservationsView';
import { MenuCatalogView } from './views/MenuCatalogView';
import { CrmLoyaltyView } from './views/CrmLoyaltyView';
import { QrCustomerView } from './views/QrCustomerView';
import { AiAssistantView } from './views/AiAssistantView';
import { WhatsAppView } from './views/WhatsAppView';
import { SettingsStorefrontView } from './views/SettingsStorefrontView';
import { PlanView } from './views/PlanView';
import { InviteAcceptView } from './views/InviteAcceptView';
import { ShopSubdomainCreatorView } from './views/ShopSubdomainCreatorView';
import { SubdomainStorefrontView } from './views/SubdomainStorefrontView';
import { RestaurantWebsiteView } from './views/RestaurantWebsiteView';
import { canAccessRoute, getDefaultRouteForRole } from './lib/team-roles';
import {
  extractSubdomainFromHost,
  type SubdomainBootstrapPayload,
} from './lib/subdomain';
import type { Branch, SubscriptionPlan, Tenant } from './types/restaurant';

declare global {
  interface Window {
    __SHOP_SUBDOMAIN_CONTEXT__?: SubdomainBootstrapPayload;
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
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
    tenantId: number;
    branchId: number | null;
    isFirebaseAuthenticated: boolean;
  };
  tenant?: Tenant;
  plan?: SubscriptionPlan;
  plans: SubscriptionPlan[];
  branches: Branch[];
  unreadNotificationsCount: number;
}

function AuthenticatedWorkspace() {
  const qc = useQueryClient();
  const { activeTenantId, setSocketConnected } = useAppStore();

  // Real-time Socket.IO tenant synchronization (only active while signed in)
  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('join:tenant', activeTenantId);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    const invalidateOrders = () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['kds-orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    };

    const invalidateTables = () => {
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['table-zones'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    };

    const invalidateMenu = () => {
      qc.invalidateQueries({ queryKey: ['menu'] });
      qc.invalidateQueries({ queryKey: ['qr-menu'] });
      qc.invalidateQueries({ queryKey: ['public-restaurant-site'] });
    };

    const invalidateNotifications = () => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['bootstrap'] });
    };

    socket.on('order:created', invalidateOrders);
    socket.on('order:updated', invalidateOrders);
    socket.on('table:updated', invalidateTables);
    socket.on('menu:availability_updated', invalidateMenu);
    socket.on('notification:created', invalidateNotifications);

    return () => {
      socket.disconnect();
    };
  }, [activeTenantId, qc, setSocketConnected]);

  const { data: bootstrap } = useQuery<BootstrapResponse>({
    queryKey: ['bootstrap', activeTenantId],
    queryFn: () => apiFetch('/api/bootstrap'),
  });

  const tenant = bootstrap?.tenant;
  const plan = bootstrap?.plan;
  const plans = bootstrap?.plans || [];
  const branches = bootstrap?.branches || [];
  const unreadCount = bootstrap?.unreadNotificationsCount || 0;
  const firebaseUser = useAppStore((s) => s.firebaseUser);
  const effectiveRole = bootstrap?.auth?.role || firebaseUser?.role || 'staff';
  const defaultRoute = getDefaultRouteForRole(effectiveRole);

  const guardRoute = (path: string, element: React.ReactElement) =>
    canAccessRoute(effectiveRole, path) ? element : <Navigate to={defaultRoute} replace />;

  return (
    <AppShell
      authContext={bootstrap?.auth}
      tenant={tenant}
      branches={branches}
      unreadCount={unreadCount}
    >
      <Routes>
        <Route path="/" element={guardRoute('/', <DashboardView />)} />
        <Route path="/dashboard" element={guardRoute('/dashboard', <DashboardView />)} />
        <Route path="/pos" element={guardRoute('/pos', <PosView tenant={tenant} branches={branches} />)} />
        <Route path="/kds" element={guardRoute('/kds', <KdsView />)} />
        <Route
          path="/tables"
          element={guardRoute('/tables', <TablesReservationsView tenant={tenant} branches={branches} />)}
        />
        <Route path="/menu" element={guardRoute('/menu', <MenuCatalogView />)} />
        <Route path="/expenses" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/financials" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/inventory" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/staff" element={<Navigate to={defaultRoute} replace />} />
        <Route path="/crm" element={guardRoute('/crm', <CrmLoyaltyView />)} />
        <Route path="/whatsapp" element={guardRoute('/whatsapp', <WhatsAppView tenant={tenant} />)} />
        <Route path="/ai-advisor" element={guardRoute('/ai-advisor', <AiAssistantView />)} />
        <Route
          path="/settings"
          element={guardRoute(
            '/settings',
            <SettingsStorefrontView tenant={tenant} userRole={effectiveRole} />
          )}
        />
        <Route
          path="/plan"
          element={guardRoute(
            '/plan',
            <PlanView tenant={tenant} plan={plan} plans={plans} />
          )}
        />
        <Route path="/super-admin" element={<Navigate to={defaultRoute} replace />} />
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Routes>
    </AppShell>
  );
}

function WorkspaceRouter() {
  const { firebaseUser, authReady, setFirebaseUser, setAuthReady } = useAppStore();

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
          const isQrRoute = window.location.pathname.startsWith('/qr/');
          const sessionUrl = isQrRoute ? '/api/auth/session?checkOnly=1' : '/api/auth/session';
          const res = await fetch(sessionUrl, {
            headers: { Authorization: `Bearer ${idToken}` },
            credentials: 'include',
          });
          const data = res.ok ? await res.json() : null;
          if (!active) return;
          setFirebaseUser({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email || 'Guest',
            photoURL: user.photoURL || '',
            idToken,
            authProvider: 'google',
            role: data?.authenticated && data?.user?.role ? data.user.role : isQrRoute ? 'customer' : 'owner',
            tenantId: data?.authenticated && data?.user?.tenantId ? data.user.tenantId : 1,
          });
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
    return (
      <RestoCraftLoadingScreen
        message="Checking session..."
        sublabel="Securing your RestoCraft workspace"
      />
    );
  }

  const isBusinessAuthenticated = Boolean(firebaseUser && firebaseUser.role !== 'customer');
  const isCustomerAuthenticated = Boolean(firebaseUser && firebaseUser.role === 'customer');

  return (
    <>
      <Routes>
        {/* Dedicated Separate Dining Customer Portal, Table QR Ordering, 5-Page Public Restaurant Website, Subdomain Studio & Team Invite */}
        <Route path="/customer" element={<CustomerPortalView />} />
        <Route path="/qr/:token" element={<QrCustomerView />} />
        <Route path="/site/:slug" element={<RestaurantWebsiteView />} />
        <Route path="/site/:slug/:page" element={<RestaurantWebsiteView />} />
        <Route path="/invite/:token" element={<InviteAcceptView />} />
        <Route path="/create-shop" element={<ShopSubdomainCreatorView />} />

        {/* Public Landing & Restaurant Owner/Staff Auth routes */}
        <Route path="/landing" element={<LandingPageView />} />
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
          path="/register"
          element={
            isBusinessAuthenticated ? (
              <Navigate to="/" replace />
            ) : (
              <AuthView initialMode="register" />
            )
          }
        />

        {/* Root & Business Workspace: strictly logged-out Landing Page unless signed in as Owner/Staff */}
        {!isBusinessAuthenticated ? (
          <>
            <Route path="/" element={<LandingPageView />} />
            <Route
              path="*"
              element={<Navigate to={isCustomerAuthenticated ? '/customer' : '/login'} replace />}
            />
          </>
        ) : (
          <Route path="/*" element={<AuthenticatedWorkspace />} />
        )}
      </Routes>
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

  if (!isSubdomainRequest) {
    return (
      <BrowserRouter>
        <WorkspaceRouter />
      </BrowserRouter>
    );
  }

  if (loading || !payload) {
    return (
      <RestoCraftLoadingScreen
        message="Loading shop storefront..."
        sublabel="Powered by RestoCraft"
      />
    );
  }

  return (
    <>
      <SubdomainStorefrontView payload={payload} />
      <ToastStack />
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SubdomainHostShell />
    </QueryClientProvider>
  );
}
