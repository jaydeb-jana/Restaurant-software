import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  Plus,
  Minus,
  Search,
  X,
  UtensilsCrossed,
  IndianRupee,
  User,
  MapPin,
} from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import {
  formatAddonPriceLabel,
  resolveDishCardPricing,
  resolveVariantSellingPricing,
} from '../lib/menu-variants';
import { calculateOrderTotals, formatInr } from '../lib/restaurant-engine';
import {
  buildQrHeroMeta,
  filterQrMenuItems,
  sanitizeGuestStorefrontSubtitle,
  type QrDietFilter,
} from '../lib/qr-menu-helpers';
import {
  computeQrWalletCheckoutSplit,
  formatCompactRupeeBalance,
  isGoogleSignedInCustomer,
  restoreQrCartLines,
  serializeQrCartLines,
  type CustomerComplaintCategory,
} from '../lib/qr-customer-auth';
import { normalizeAreaTableNumberInput } from '../lib/qr-area-helpers';
import { getCustomerDeviceHeaders } from '../lib/device-info';
import { getReadableTextOnHex, sanitizeBrandHex } from '../lib/restaurant-website';
import { useAppStore } from '../store/useAppStore';
import {
  DishImage,
  ModalDialog,
} from '../components/ui/Primitives';
import { SkeletonWebsite } from '../components/ui/Skeletons';
import {
  QrCheckoutModal,
  QrAccountModal,
  type QrAccountModalView,
  type QrCartLineView,
  type QrCustomerHistoryResponse,
} from '../components/qr/QrCustomerModals';
import { QrPortalBottomNav, type QrPortalTabKey } from '../components/qr/QrPortalNav';
import {
  QrOrdersTab,
  QrProfileTab,
  QrRewardsTab,
} from '../components/qr/QrPortalTabs';
import {
  MaintenanceNoticeScreen,
  ModuleDisabledNoticeScreen,
} from '../components/ui/PlatformNotices';
import {
  PaymentPreviewModal,
  type PaymentPreviewSuccessPayload,
} from '../components/integrations/PaymentPreviewModal';
import type { ActiveOnlineGatewayMeta } from '../lib/payment-gateways';
import type {
  Branch,
  CouponRecord,
  DiningTable,
  MenuCategory,
  MenuItem,
  OrderRecord,
} from '../types/restaurant';

interface QrContextResponse {
  qrMode?: 'table' | 'zone';
  tenant: {
    id: number;
    name: string;
    tagline: string;
    description: string;
    logoUrl?: string;
    coverImageUrl: string;
    brandColor: string;
    phone: string;
    address: string;
    businessHours: string;
    taxRatePercent: number;
    taxInclusive?: boolean;
    serviceChargePercent: number;
    serviceChargeLabel?: string;
    deliveryChargeInr: number;
    loyaltyPointsPer100Inr: number;
  };
  branch: Branch;
  table: DiningTable | null;
  zone?: {
    id: number;
    name: string;
    description: string;
    qrToken: string;
  } | null;
  zoneTables?: Array<{
    id: number;
    tableNumber: string;
    capacity: number;
    status: string;
  }>;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  coupons: CouponRecord[];
  onlineOrderingEnabled?: boolean;
  onlinePayment?: ActiveOnlineGatewayMeta;
}

function getBrandInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function FssaiDietDot({ type, className = '' }: { type: string; className?: string }) {
  const isNonVeg = type === 'non_veg' || type === 'egg';
  const label = isNonVeg ? 'Non-Veg' : 'Veg';
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`w-[15px] h-[15px] rounded-[4px] border-[1.5px] inline-flex items-center justify-center shrink-0 bg-white dark:bg-stone-950 ${
        isNonVeg
          ? 'border-red-600 dark:border-red-500'
          : 'border-emerald-600 dark:border-emerald-500'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`w-[7px] h-[7px] rounded-full ${
          isNonVeg
            ? 'bg-red-600 dark:bg-red-500'
            : 'bg-emerald-600 dark:bg-emerald-500'
        }`}
      />
    </span>
  );
}

function compactPriceRange(display: string): string {
  return display.replace(/\s*–\s*/g, '–');
}

export function QrCustomerView({ tokenOverride }: { tokenOverride?: string } = {}) {
  const { token: paramToken = 'SE-BLR-T1-A9X2' } = useParams();
  const token = tokenOverride || paramToken;
  const queryClient = useQueryClient();
  const { firebaseUser, setFirebaseUser, addToast } = useAppStore();

  const [activeTab, setActiveTab] = useState<QrPortalTabKey>('menu');
  const [dietFilter, setDietFilter] = useState<QrDietFilter>('all');
  const [catFilter, setCatFilter] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<QrCartLineView[]>([]);
  const [cartHydratedKey, setCartHydratedKey] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalView, setAccountModalView] = useState<QrAccountModalView>('edit');
  const [customItem, setCustomItem] = useState<MenuItem | null>(null);
  const [selVariant, setSelVariant] = useState('');
  const [selAddons, setSelAddons] = useState<string[]>([]);
  const [selInstructions, setSelInstructions] = useState('');

  // Google Sign-In state
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState('');

  // Checkout preference fields
  const [areaTableNumber, setAreaTableNumber] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(`rasoios_area_table_${token}`) || '';
    } catch {
      return '';
    }
  });
  const [areaTableError, setAreaTableError] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [useWalletBalance, setUseWalletBalance] = useState(false);
  const [walletAmountRaw, setWalletAmountRaw] = useState('');
  const [paymentMode, setPaymentMode] = useState<'online' | 'pay_later'>('online');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);

  // Feedback & table cleaning state
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [ratedOrderNumbers, setRatedOrderNumbers] = useState<string[]>([]);
  const [cleaningSubmitting, setCleaningSubmitting] = useState(false);
  const [cleanedTableKey, setCleanedTableKey] = useState<string | null>(null);
  const [areaCleanPromptOpen, setAreaCleanPromptOpen] = useState(false);
  const [areaCleanTableDraft, setAreaCleanTableDraft] = useState('');
  const previousCartCountRef = useRef(0);

  const isGoogleSignedIn = isGoogleSignedInCustomer(firebaseUser);

  const { data, isLoading, error } = useQuery<QrContextResponse>({
    queryKey: ['qr-menu', token],
    queryFn: async () => {
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const err = new Error(body.error || 'Invalid QR Code') as Error & { code?: string };
        err.code = body.code;
        throw err;
      }
      return res.json();
    },
    staleTime: 0,
    retry: false,
  });

  async function getFreshGoogleIdToken(): Promise<string> {
    if (auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        // fallback to in-memory token
      }
    }
    return firebaseUser?.idToken || '';
  }

  const { data: historyData, isLoading: historyLoading } = useQuery<QrCustomerHistoryResponse>({
    queryKey: ['qr-customer-history', token, firebaseUser?.uid],
    enabled: Boolean(data?.tenant?.id && isGoogleSignedIn && firebaseUser?.uid),
    queryFn: async () => {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/customer-history`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load saved order history');
      }
      return res.json();
    },
  });

  useEffect(() => {
    if (historyData?.activeOrder && !activeOrder) {
      setActiveOrder(historyData.activeOrder);
    }
  }, [historyData?.activeOrder, activeOrder]);

  const cartStorageKey = data?.tenant?.id
    ? `rasoios_qr_cart_${data.tenant.id}_${isGoogleSignedIn && firebaseUser?.uid ? firebaseUser.uid : 'guest'}`
    : '';

  useEffect(() => {
    if (!cartStorageKey || !data?.menuItems || cartHydratedKey === cartStorageKey) return;
    if (cart.length > 0) {
      setCartHydratedKey(cartStorageKey);
      return;
    }
    try {
      const raw = window.localStorage.getItem(cartStorageKey);
      if (raw) {
        const restored = restoreQrCartLines(raw, data.menuItems);
        if (restored.length > 0) {
          setCart(restored);
        }
      }
    } catch {
      // ignore storage access issues
    }
    setCartHydratedKey(cartStorageKey);
  }, [cartStorageKey, data?.menuItems, cartHydratedKey, cart.length]);

  useEffect(() => {
    if (!cartStorageKey || cartHydratedKey !== cartStorageKey) return;
    try {
      if (cart.length === 0 && previousCartCountRef.current > 0) {
        window.localStorage.removeItem(cartStorageKey);
      } else if (cart.length > 0) {
        window.localStorage.setItem(cartStorageKey, serializeQrCartLines(cart));
      }
      previousCartCountRef.current = cart.length;
    } catch {
      // ignore storage quota errors
    }
  }, [cart, cartStorageKey, cartHydratedKey]);

  useEffect(() => {
    try {
      if (areaTableNumber.trim()) {
        window.sessionStorage.setItem(`rasoios_area_table_${token}`, areaTableNumber);
      } else {
        window.sessionStorage.removeItem(`rasoios_area_table_${token}`);
      }
    } catch {
      // ignore sessionStorage restrictions
    }
  }, [areaTableNumber, token]);

  useEffect(() => {
    if (!data?.tenant?.id) return;
    const sock = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
    });

    const joinRooms = () => {
      sock.emit('join:tenant', data.tenant.id);
      const roomNumbers = new Set<string>();
      if (activeOrder?.orderNumber) roomNumbers.add(activeOrder.orderNumber);
      for (const o of historyData?.orders || []) {
        if (o.status !== 'completed' && o.status !== 'cancelled' && o.orderNumber) {
          roomNumbers.add(o.orderNumber);
        }
      }
      for (const num of roomNumbers) {
        sock.emit('join:order', num);
      }
    };

    sock.on('connect', joinRooms);
    joinRooms();

    sock.on('menu:availability_updated', () => {
      queryClient.invalidateQueries({ queryKey: ['qr-menu', token] });
    });

    sock.on('order:updated', (evt: { data?: OrderRecord }) => {
      if (evt?.data) {
        if (activeOrder && evt.data.orderNumber === activeOrder.orderNumber) {
          setActiveOrder(evt.data);
        }
        queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      }
    });

    sock.on('customer:wallet_updated', () => {
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
    });

    const handleVisibilitySync = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!sock.connected) {
        sock.connect();
      } else {
        joinRooms();
      }
      queryClient.invalidateQueries({ queryKey: ['qr-menu', token] });
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilitySync);
    }
    window.addEventListener('focus', handleVisibilitySync);

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilitySync);
      }
      window.removeEventListener('focus', handleVisibilitySync);
      sock.disconnect();
    };
  }, [data?.tenant?.id, activeOrder?.orderNumber, token, queryClient]);

  const filteredItems = useMemo(() => {
    return filterQrMenuItems(data?.menuItems || [], {
      categoryId: catFilter,
      dietary: dietFilter,
      searchQuery,
    });
  }, [data?.menuItems, catFilter, dietFilter, searchQuery]);

  const cartQtyByItemId = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.item.id, (map.get(line.item.id) || 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const matchedCoupon = useMemo(() => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return null;
    return (data?.coupons || []).find((c) => c.code === code) || null;
  }, [data?.coupons, couponCode]);

  const pricing = useMemo(() => {
    return calculateOrderTotals({
      items: cart.map((c) => {
        const matchedVariant = c.variantName
          ? (c.item.variantsJson || []).find((v) => v.name === c.variantName)
          : (c.item.variantsJson || [])[0];
        const sellingBase = resolveVariantSellingPricing(
          c.item.effectivePriceInr ?? c.item.priceInr,
          matchedVariant || null,
          c.item.offerPriceInr
        ).sellingPriceInr;
        return {
          unitPriceInr: sellingBase,
          variantDeltaInr: 0,
          addonsTotalInr: c.addons.reduce((s, a) => s + a.price, 0),
          quantity: c.quantity,
        };
      }),
      orderType: 'qr_table',
      taxRatePercent: data?.tenant.taxRatePercent ?? 0,
      taxInclusive: Boolean(data?.tenant.taxInclusive),
      serviceChargePercent: data?.tenant.serviceChargePercent ?? 0,
      deliveryChargeInr: 0,
      coupon: matchedCoupon
        ? {
            discountType: matchedCoupon.discountType,
            discountValue: matchedCoupon.discountValue,
            minOrderInr: matchedCoupon.minOrderInr,
            maxOrderInr: matchedCoupon.maxOrderInr ?? null,
            maxDiscountInr: matchedCoupon.maxDiscountInr,
            isActive: matchedCoupon.isActive,
            usageLimit: matchedCoupon.usageLimit,
            usageCount: matchedCoupon.usageCount,
            perUserLimit: matchedCoupon.perUserLimit ?? 0,
            rewardMode: matchedCoupon.rewardMode ?? 'direct_discount',
            expiresAt: matchedCoupon.expiresAt,
          }
        : null,
    });
  }, [cart, data?.tenant, matchedCoupon]);

  const cartCount = cart.reduce((s, l) => s + l.quantity, 0);

  async function handleGoogleSignIn() {
    setGoogleAuthError('');
    setGoogleSigningIn(true);
    try {
      googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();

      let existingRole = 'customer';
      let existingTenantId = data?.tenant?.id || 1;
      try {
        const sessRes = await fetch('/api/auth/session?checkOnly=1', {
          headers: { Authorization: `Bearer ${idToken}` },
          credentials: 'include',
        });
        if (sessRes.ok) {
          const sessData = await sessRes.json();
          if (sessData?.authenticated && sessData?.user?.role) {
            existingRole = sessData.user.role;
            existingTenantId = sessData.user.tenantId || existingTenantId;
          }
        }
      } catch {
        // stay customer
      }

      setFirebaseUser({
        uid: result.user.uid,
        email: result.user.email || '',
        displayName: result.user.displayName || result.user.email || 'Guest',
        photoURL: result.user.photoURL || '',
        idToken,
        authProvider: 'google',
        role: existingRole,
        tenantId: existingTenantId,
      });

      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      addToast({
        type: 'success',
        title: `Welcome, ${result.user.displayName || result.user.email}`,
        description: 'Your saved orders and wallet balance are connected.',
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleAuthError('Google sign-in was closed. Please try again to continue.');
      } else if (code === 'auth/popup-blocked') {
        setGoogleAuthError('Popup was blocked. Please allow popups and try again.');
      } else {
        setGoogleAuthError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setGoogleSigningIn(false);
    }
  }

  async function handleCustomerSignOut() {
    try {
      await signOut(auth);
    } catch {
      // ignore signOut errors
    }
    setFirebaseUser(null);
    setActiveOrder(null);
    setAccountModalOpen(false);
    queryClient.removeQueries({ queryKey: ['qr-customer-history'] });
    addToast({ type: 'info', title: 'Signed out of Google account' });
  }

  async function handleSaveCustomerProfile(payload: {
    fullName: string;
    phone: string;
    avatarUrl?: string;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const deviceHeaders = await getCustomerDeviceHeaders();
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/customer-profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...deviceHeaders,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast({
          type: 'error',
          title: 'Could not update profile',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      addToast({ type: 'success', title: 'Profile updated' });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not update profile' });
      return false;
    }
  }

  async function handleSubmitCustomerComplaint(payload: {
    category: CustomerComplaintCategory;
    subject: string;
    description: string;
    orderId: number | null;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const deviceHeaders = await getCustomerDeviceHeaders();
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...deviceHeaders,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast({
          type: 'error',
          title: 'Could not submit issue',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      addToast({
        type: 'success',
        title: 'Issue submitted',
        description: 'The restaurant manager has been notified.',
      });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not submit issue' });
      return false;
    }
  }

  async function handleDeleteCustomerAccount(payload: {
    understandDataLoss: boolean;
    grantPermission: boolean;
    confirmText: string;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/customer-account`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast({
          type: 'error',
          title: 'Account deletion failed',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      try {
        if (cartStorageKey) window.localStorage.removeItem(cartStorageKey);
        await signOut(auth);
      } catch {
        // ignore cleanup errors
      }
      setFirebaseUser(null);
      setActiveOrder(null);
      setCart([]);
      setAccountModalOpen(false);
      setAccountModalView('edit');
      queryClient.removeQueries({ queryKey: ['qr-customer-history'] });
      addToast({ type: 'info', title: 'Your account has been permanently deleted' });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Account deletion failed' });
      return false;
    }
  }

  function handleOpenItem(item: MenuItem) {
    if (item.availabilityStatus !== 'available') return;
    setCustomItem(item);
    setSelVariant(item.variantsJson?.[0]?.name || '');
    setSelAddons([]);
    setSelInstructions('');
  }

  function addItemDirect(item: MenuItem) {
    if (item.availabilityStatus !== 'available') return;
    const hasCustomOptions =
      (item.variantsJson && item.variantsJson.length > 0) ||
      (item.addonsJson && item.addonsJson.length > 0);
    if (hasCustomOptions) {
      handleOpenItem(item);
      return;
    }
    const key = `${item.id}|||`;
    setCart((prev) => {
      const exists = prev.find((l) => l.key === key);
      if (exists) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          item,
          variantName: '',
          variantDeltaInr: 0,
          addons: [],
          quantity: 1,
          specialInstructions: '',
        },
      ];
    });
  }

  function decrementItemFromCard(itemId: number) {
    setCart((prev) => {
      const idx = [...prev].reverse().findIndex((l) => l.item.id === itemId);
      if (idx === -1) return prev;
      const realIdx = prev.length - 1 - idx;
      return prev
        .map((l, i) => (i === realIdx ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0);
    });
  }

  function confirmAddToCart() {
    if (!customItem) return;
    const variantObj = customItem.variantsJson.find((v) => v.name === selVariant);
    const addonObjs = customItem.addonsJson.filter((a) => selAddons.includes(a.name));
    const key = `${customItem.id}|${selVariant}|${[...selAddons].sort().join(',')}|${selInstructions}`;
    setCart((prev) => {
      const exists = prev.find((l) => l.key === key);
      if (exists) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          item: customItem,
          variantName: variantObj?.name || '',
          variantDeltaInr: variantObj?.priceDelta || 0,
          addons: addonObjs,
          quantity: 1,
          specialInstructions: selInstructions,
        },
      ];
    });
    setCustomItem(null);
    addToast({ type: 'success', title: `Added ${customItem.name}` });
  }

  function handleReorderPastOrder(order: OrderRecord) {
    if (!data?.menuItems || !order.items || order.items.length === 0) return;
    const menuById = new Map(data.menuItems.map((m) => [m.id, m]));
    let addedCount = 0;

    setCart((prev) => {
      const next = [...prev];
      for (const line of order.items) {
        if (line.kitchenStatus === 'cancelled') continue;
        const menuItem = line.menuItemId ? menuById.get(line.menuItemId) : undefined;
        if (!menuItem || menuItem.availabilityStatus !== 'available') continue;
        const variantObj = line.variantName
          ? (menuItem.variantsJson || []).find((v) => v.name === line.variantName)
          : undefined;
        const addonNames = (line.addonsJson || []).map((a) => a.name);
        const addons = (menuItem.addonsJson || []).filter((a) => addonNames.includes(a.name));
        const key = `${menuItem.id}|${variantObj?.name || ''}|${addons
          .map((a) => a.name)
          .sort()
          .join(',')}|${line.specialInstructions || ''}`;
        const existingIdx = next.findIndex((c) => c.key === key);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: next[existingIdx].quantity + Math.max(1, line.quantity),
          };
        } else {
          next.push({
            key,
            item: menuItem,
            variantName: variantObj?.name || '',
            variantDeltaInr: variantObj?.priceDelta || 0,
            addons,
            quantity: Math.max(1, line.quantity),
            specialInstructions: line.specialInstructions || '',
          });
        }
        addedCount += Math.max(1, line.quantity);
      }
      return next;
    });

    if (addedCount > 0) {
      setCartOpen(true);
      addToast({
        type: 'success',
        title: `Added ${addedCount} ${addedCount === 1 ? 'dish' : 'dishes'} from #${order.orderNumber}`,
      });
    } else {
      addToast({
        type: 'info',
        title: 'Items from this past order are currently unavailable',
      });
    }
  }

  function handleApplyCouponFromRewards(code: string) {
    const clean = code.trim().toUpperCase();
    if (couponCode.trim().toUpperCase() === clean) {
      setCouponCode('');
      addToast({ type: 'info', title: `Removed coupon ${clean}` });
      return;
    }
    setCouponCode(clean);
    addToast({
      type: 'success',
      title: `Coupon ${clean} applied`,
      description: cartCount > 0 ? 'Discount is ready in your cart.' : 'Add dishes to use this offer.',
    });
    if (cartCount > 0) {
      setCartOpen(true);
    } else {
      setActiveTab('menu');
    }
  }

  async function submitQrOrderToServer(
    chosenPaymentMode: 'online' | 'pay_later',
    onlinePaymentResult?: PaymentPreviewSuccessPayload
  ) {
    const isAreaMode = data?.qrMode === 'zone' || (!data?.table && Boolean(data?.zone));
    let submittedTableNumber: string | undefined;
    if (isAreaMode) {
      const check = normalizeAreaTableNumberInput(areaTableNumber);
      if (!check.valid) {
        setAreaTableError(check.error || 'Please enter your table number before confirming.');
        throw new Error(check.error || 'Please enter your table number before confirming.');
      }
      setAreaTableError('');
      submittedTableNumber = check.tableNumber;
    }

    setPlacing(true);
    try {
      const idToken = await getFreshGoogleIdToken();
      const deviceHeaders = await getCustomerDeviceHeaders();
      const parsedWalletAmt =
        useWalletBalance && walletAmountRaw.trim() ? Number(walletAmountRaw.trim()) : undefined;
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...deviceHeaders,
        },
        body: JSON.stringify({
          orderType: 'qr_table',
          tableNumber: submittedTableNumber,
          couponCode: couponCode.trim() || undefined,
          notes: orderNotes.trim(),
          useWalletBalance: Boolean(useWalletBalance && walletBalanceInr > 0),
          walletAmountInr:
            typeof parsedWalletAmt === 'number' &&
            Number.isFinite(parsedWalletAmt) &&
            parsedWalletAmt > 0
              ? parsedWalletAmt
              : undefined,
          paymentMode: chosenPaymentMode,
          onlinePayment:
            chosenPaymentMode === 'online' && onlinePaymentResult
              ? {
                  provider: onlinePaymentResult.provider,
                  method: onlinePaymentResult.method,
                  referenceId: onlinePaymentResult.referenceId,
                }
              : undefined,
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            variantName: c.variantName,
            addonNames: c.addons.map((a) => a.name),
            quantity: c.quantity,
            specialInstructions: c.specialInstructions,
          })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not submit order');

      setActiveOrder(body);
      setCart([]);
      setCouponCode('');
      setOrderNotes('');
      setUseWalletBalance(false);
      setWalletAmountRaw('');
      setActiveTab('orders');
      if (chosenPaymentMode !== 'online') {
        setCartOpen(false);
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      const walletMsg =
        typeof body.walletDeductedInr === 'number' && body.walletDeductedInr > 0
          ? `${formatInr(body.walletDeductedInr)} deducted from wallet.`
          : '';
      const onlineMsg =
        typeof body.onlinePaidInr === 'number' && body.onlinePaidInr > 0
          ? `Paid ${formatInr(body.onlinePaidInr)} online.`
          : '';
      addToast({
        type: 'success',
        title: `Order ${body.orderNumber} sent to kitchen`,
        description: [
          submittedTableNumber ? `Table ${submittedTableNumber}` : 'Live status ready in Orders.',
          walletMsg,
          onlineMsg,
        ]
          .filter(Boolean)
          .join(' '),
      });

      return {
        orderNumber: String(body.orderNumber || ''),
        note:
          onlineMsg || walletMsg
            ? [onlineMsg, walletMsg, 'Sent straight to the kitchen.'].filter(Boolean).join(' ')
            : undefined,
      };
    } finally {
      setPlacing(false);
    }
  }

  async function handlePlaceQrOrder(e: React.FormEvent) {
    e.preventDefault();
    if (data?.onlineOrderingEnabled === false) {
      addToast({
        type: 'error',
        title: 'Online ordering temporarily disabled',
        description: 'This feature is temporarily paused by the administrator.',
      });
      return;
    }
    if (cart.length === 0) return;
    if (!isGoogleSignedIn) {
      setGoogleAuthError('Please sign in with Google to confirm your order.');
      return;
    }

    const isAreaMode = data?.qrMode === 'zone' || (!data?.table && Boolean(data?.zone));
    if (isAreaMode) {
      const check = normalizeAreaTableNumberInput(areaTableNumber);
      if (!check.valid) {
        setAreaTableError(check.error || 'Please enter your table number before confirming.');
        return;
      }
      setAreaTableError('');
    }

    const walletSplit = computeQrWalletCheckoutSplit({
      orderTotalInr: pricing.totalInr,
      walletBalanceInr,
      useWallet: useWalletBalance,
      requestedAmountRaw: walletAmountRaw,
    });
    if (!walletSplit.valid) return;

    if (
      paymentMode === 'online' &&
      !walletSplit.fullyPaidByWallet &&
      walletSplit.remainingPayableInr > 0
    ) {
      setPaymentModalOpen(true);
      return;
    }

    try {
      await submitQrOrderToServer('pay_later');
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Could not place order',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  async function handleSendFeedback(targetOrder: OrderRecord, e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/qr/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: targetOrder.orderNumber,
        customerName: targetOrder.customerName,
        rating,
        foodRating: rating,
        serviceRating: rating,
        comment: feedbackComment,
      }),
    });
    if (res.ok) {
      setRatedOrderNumbers((prev) =>
        prev.includes(targetOrder.orderNumber) ? prev : [...prev, targetOrder.orderNumber]
      );
      setFeedbackComment('');
      addToast({ type: 'success', title: 'Thank you for rating your meal' });
    }
  }

  async function handleCancelQrOrder(targetOrder: OrderRecord) {
    if (!token || !targetOrder?.orderNumber) return;
    try {
      const headers: Record<string, string> = {};
      if (isGoogleSignedIn) {
        const idToken = await getFreshGoogleIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      }
      const res = await fetch(
        `/api/qr/${encodeURIComponent(token)}/orders/${encodeURIComponent(
          targetOrder.orderNumber
        )}/cancel`,
        {
          method: 'POST',
          headers,
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not cancel this order.');
      }

      const cancelledOrder = body as OrderRecord;
      if (activeOrder?.orderNumber === cancelledOrder.orderNumber) {
        setActiveOrder(cancelledOrder);
      }
      void queryClient.invalidateQueries({
        queryKey: ['qr-customer-history', token, firebaseUser?.uid],
      });
      addToast({
        type: 'success',
        title: `Order #${targetOrder.orderNumber} cancelled`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Cannot cancel order',
        description: err instanceof Error ? err.message : 'Please ask restaurant staff for help.',
      });
    }
  }

  async function handleCancelQrOrderItem(
    targetOrder: OrderRecord,
    targetItem: OrderRecord['items'][number]
  ) {
    if (!token || !targetOrder?.orderNumber || !targetItem?.id) return;
    try {
      const headers: Record<string, string> = {};
      if (isGoogleSignedIn) {
        const idToken = await getFreshGoogleIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      }
      const res = await fetch(
        `/api/qr/${encodeURIComponent(token)}/orders/${encodeURIComponent(
          targetOrder.orderNumber
        )}/items/${encodeURIComponent(String(targetItem.id))}/cancel`,
        {
          method: 'POST',
          headers,
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not cancel this dish.');
      }

      const updatedOrder = body as OrderRecord & { orderAutoCancelled?: boolean };
      if (activeOrder?.orderNumber === updatedOrder.orderNumber) {
        setActiveOrder(updatedOrder);
      }
      void queryClient.invalidateQueries({
        queryKey: ['qr-customer-history', token, firebaseUser?.uid],
      });
      addToast({
        type: 'success',
        title: updatedOrder.orderAutoCancelled
          ? `Order #${targetOrder.orderNumber} cancelled`
          : `${targetItem.itemName} cancelled`,
        description: updatedOrder.orderAutoCancelled
          ? 'That was the last dish in the order.'
          : 'Your bill and kitchen ticket are updated.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Cannot cancel dish',
        description: err instanceof Error ? err.message : 'Please ask restaurant staff for help.',
      });
    }
  }

  async function handleRequestCleanTable(explicitTableNumber?: string) {
    if (cleaningSubmitting || !token) return;
    const isZoneQr = data?.qrMode === 'zone' || (!data?.table && Boolean(data?.zone));
    const resolvedInput = (
      explicitTableNumber !== undefined ? explicitTableNumber : areaTableNumber
    ).trim();

    if (isZoneQr && !resolvedInput) {
      setAreaCleanTableDraft('');
      setAreaCleanPromptOpen(true);
      return;
    }

    if (isZoneQr && explicitTableNumber !== undefined) {
      const check = normalizeAreaTableNumberInput(resolvedInput);
      if (!check.valid) {
        addToast({
          type: 'error',
          title: 'Invalid table number',
          description: check.error || 'Enter a valid table number (e.g. T1 or 4).',
        });
        return;
      }
      setAreaTableNumber(check.tableNumber);
    }

    setCleaningSubmitting(true);
    try {
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/clean-table`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableNumber: isZoneQr ? resolvedInput : undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not send table cleaning request.');
      }

      const key = isZoneQr
        ? (resolvedInput || 'zone').toLowerCase()
        : `table-${data?.table?.id || 'current'}`;
      setCleanedTableKey(key);
      setAreaCleanPromptOpen(false);
      addToast({
        type: 'success',
        title: body.alreadyRequested
          ? `Waiter already notified for ${body.tableLabel || 'your table'}`
          : 'Cleaning request sent',
        description: body.alreadyRequested
          ? 'A waiter is already on the way.'
          : `${body.tableLabel || 'Your table'} added to Waiter Service.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Request failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setCleaningSubmitting(false);
    }
  }

  if (isLoading) {
    return <SkeletonWebsite variant="qr" />;
  }

  if (error || !data) {
    const errCode = (error as (Error & { code?: string }) | null)?.code;
    if (errCode === 'MAINTENANCE') {
      return (
        <MaintenanceNoticeScreen
          message={error instanceof Error ? error.message : undefined}
        />
      );
    }
    if (errCode === 'MODULE_DISABLED') {
      return (
        <ModuleDisabledNoticeScreen
          fullScreen
          moduleName="QR Table Ordering"
          description={error instanceof Error ? error.message : undefined}
          backTo="/"
          backLabel="Return Home"
        />
      );
    }
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0F1419] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#171D24] border border-stone-200 dark:border-stone-800 rounded-3xl p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-amber-700/10 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
            <UtensilsCrossed className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
            Table Menu Unavailable
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-2 leading-relaxed">
            {error instanceof Error
              ? error.message
              : 'Please scan the QR code on your table again or ask your server for assistance.'}
          </p>
        </div>
      </div>
    );
  }

  const accent = sanitizeBrandHex(data.tenant.brandColor);
  const accentText = getReadableTextOnHex(accent);

  const isAreaQr = data.qrMode === 'zone' || (!data.table && Boolean(data.zone));
  const effectiveTableNumber = isAreaQr
    ? areaTableNumber.trim()
    : data.table?.tableNumber || '';
  const effectiveZoneName = isAreaQr
    ? data.zone?.name || ''
    : data.table?.zone || '';

  const heroMeta = buildQrHeroMeta({
    tableNumber: effectiveTableNumber,
    zone: effectiveZoneName,
    address: data.tenant.address,
    city: data.branch.city,
    businessHours: data.tenant.businessHours,
  });

  const guestSubtitle = sanitizeGuestStorefrontSubtitle(
    data.tenant.tagline,
    data.tenant.description
  );

  const historyCount = historyData?.orders?.length || 0;
  const walletBalanceInr = isGoogleSignedIn
    ? Number(historyData?.customer?.walletBalanceInr || 0)
    : 0;
  const effectiveCustomerAvatar =
    historyData?.customer?.avatarUrl || firebaseUser?.photoURL || '';
  const effectiveCustomerName =
    historyData?.customer?.fullName || firebaseUser?.displayName || '';

  const liveOrderNumbersSet = new Set<string>();
  for (const o of historyData?.orders || []) {
    if (o.status !== 'completed' && o.status !== 'cancelled' && o.orderNumber) {
      liveOrderNumbersSet.add(o.orderNumber);
    }
  }
  if (
    activeOrder?.orderNumber &&
    activeOrder.status !== 'completed' &&
    activeOrder.status !== 'cancelled'
  ) {
    liveOrderNumbersSet.add(activeOrder.orderNumber);
  }
  const liveOrdersCount = liveOrderNumbersSet.size;

  const currentCleanKey = isAreaQr
    ? (areaTableNumber.trim() || 'zone').toLowerCase()
    : `table-${data.table?.id || 'current'}`;
  const alreadyCleaned = Boolean(cleanedTableKey) && cleanedTableKey === currentCleanKey;

  const hasActiveFilters =
    catFilter !== 'all' || dietFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div
      className={`min-h-screen bg-[#FAF8F5] dark:bg-[#0E1318] text-stone-900 dark:text-stone-100 ${
        cartCount > 0 ? 'pb-40' : 'pb-32'
      }`}
    >
      {/* Clean Soft Brand-Tinted Header Band */}
      <header
        className="w-full pt-[max(0.9rem,env(safe-area-inset-top))] pb-4"
        style={{
          backgroundImage: `linear-gradient(180deg, ${accent}22 0%, ${accent}08 75%, transparent 100%)`,
        }}
      >
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {data.tenant.logoUrl ? (
              <img
                src={data.tenant.logoUrl}
                alt={data.tenant.name}
                referrerPolicy="no-referrer"
                data-testid="qr-header-logo"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-contain bg-white border border-stone-200/80 dark:border-stone-700 p-1 shadow-xs shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl font-display font-extrabold text-base sm:text-lg flex items-center justify-center border shadow-xs shrink-0 bg-white dark:bg-[#171D24]"
                style={{ borderColor: `${accent}66`, color: accent }}
              >
                {getBrandInitials(data.tenant.name)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[17px] sm:text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100 truncate leading-tight">
                {data.tenant.name}
              </h1>
              {heroMeta.eyebrow ? (
                <div
                  data-testid="qr-table-area-badge"
                  className="inline-flex items-center gap-1 mt-1 max-w-full px-2.5 py-0.5 rounded-full bg-white/95 dark:bg-[#1A212A] border shadow-[0_1px_3px_rgba(15,23,42,0.06)]"
                  style={{ borderColor: `${accent}45` }}
                >
                  <MapPin
                    className="w-3 h-3 shrink-0"
                    style={{ color: accent }}
                    strokeWidth={2.4}
                  />
                  <span className="text-[11.5px] font-bold tracking-[-0.01em] text-stone-900 dark:text-stone-100 truncate">
                    {heroMeta.eyebrow}
                  </span>
                </div>
              ) : (
                <p className="text-xs font-medium text-stone-600 dark:text-stone-400 truncate mt-0.5">
                  {guestSubtitle || data.branch.name}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <div className="inline-flex items-center h-10 rounded-xl border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-[#171D24] shadow-[0_2px_8px_-3px_rgba(15,23,42,0.12)] overflow-hidden">
              <button
                type="button"
                onClick={() => setActiveTab('rewards')}
                aria-label={`Wallet balance ${formatInr(walletBalanceInr)}`}
                data-testid="qr-wallet-balance-btn"
                className="inline-flex items-center gap-0.5 h-full px-2.5 bg-transparent hover:bg-stone-50 dark:hover:bg-stone-800/80 text-[13px] font-extrabold tracking-tight transition-colors whitespace-nowrap touch-manipulation active:scale-95"
              >
                <IndianRupee className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} strokeWidth={2.4} />
                <span className="tabular-nums text-stone-900 dark:text-stone-100">
                  {formatCompactRupeeBalance(walletBalanceInr)}
                </span>
              </button>
              <span aria-hidden="true" className="w-px h-5 bg-stone-200/90 dark:bg-stone-700 shrink-0" />
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                aria-label={isGoogleSignedIn ? 'Open profile' : 'Sign in'}
                data-testid="qr-account-btn"
                className="inline-flex items-center justify-center h-full px-2 bg-transparent hover:bg-stone-50 dark:hover:bg-stone-800/80 transition-colors touch-manipulation active:scale-95"
              >
                {isGoogleSignedIn && effectiveCustomerAvatar ? (
                  <img
                    src={effectiveCustomerAvatar}
                    alt={effectiveCustomerName}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-lg object-cover ring-1 ring-black/5"
                  />
                ) : (
                  <span
                    className="w-7 h-7 rounded-lg inline-flex items-center justify-center"
                    style={{ backgroundColor: `${accent}14`, color: accent }}
                  >
                    <User className="w-4 h-4" strokeWidth={2.2} />
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3.5 sm:px-6 space-y-4">
        {activeTab === 'menu' && (
          <>
            {/* Compact "Our Menu" Search, Inline Diet Pills & Category Filter Card */}
            <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-3.5 sm:p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[15px] sm:text-base font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 shrink-0">
                  <UtensilsCrossed className="w-4 h-4 shrink-0" style={{ color: accent }} />
                  <span>Our Menu</span>
                </h2>

                {/* Compact Inline Dietary Pills (All · Veg · Non-Veg) */}
                <div
                  role="group"
                  aria-label="Dietary preference"
                  className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-stone-100/90 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setDietFilter('all')}
                    aria-pressed={dietFilter === 'all'}
                    data-testid="qr-all-diet-filter-btn"
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition-all touch-manipulation whitespace-nowrap ${
                      dietFilter === 'all'
                        ? 'bg-white dark:bg-[#1E2630] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietFilter((prev) => (prev === 'veg' ? 'all' : 'veg'))}
                    aria-pressed={dietFilter === 'veg'}
                    data-testid="qr-veg-filter-btn"
                    className={`h-7 px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all touch-manipulation whitespace-nowrap ${
                      dietFilter === 'veg'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-stone-800/70'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        dietFilter === 'veg' ? 'bg-white' : 'bg-emerald-600'
                      }`}
                    />
                    <span>Veg</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDietFilter((prev) => (prev === 'non_veg' ? 'all' : 'non_veg'))}
                    aria-pressed={dietFilter === 'non_veg'}
                    data-testid="qr-nonveg-filter-btn"
                    className={`h-7 px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all touch-manipulation whitespace-nowrap ${
                      dietFilter === 'non_veg'
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-stone-800/70'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        dietFilter === 'non_veg' ? 'bg-white' : 'bg-red-600'
                      }`}
                    />
                    <span>Non-Veg</span>
                  </button>
                </div>
              </div>

              {/* Full-width Compact Search Input */}
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dishes, biryani, dosa..."
                  aria-label="Search dishes"
                  className="w-full h-10 pl-10 pr-16 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-stone-900 focus:border-stone-400 dark:focus:border-stone-500 transition-colors"
                />
                {hasActiveFilters && (
                  <button
                    type="button"
                    aria-label="Clear filters"
                    onClick={() => {
                      setCatFilter('all');
                      setDietFilter('all');
                      setSearchQuery('');
                    }}
                    className="h-7 px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-0.5 hover:bg-stone-200/70 dark:hover:bg-stone-800 absolute right-1.5 top-1/2 -translate-y-1/2 touch-manipulation"
                    style={{ color: accent }}
                  >
                    <X className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {/* Polished Category Filter Strip */}
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(() => {
                  const totalItemsCount = (data.menuItems || []).length;
                  const activeAll = catFilter === 'all';
                  return (
                    <button
                      type="button"
                      onClick={() => setCatFilter('all')}
                      className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                        activeAll
                          ? 'shadow-[0_3px_10px_-3px_rgba(15,23,42,0.3)] border-transparent'
                          : 'bg-white dark:bg-stone-900 border-stone-200/90 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600 hover:bg-stone-50 dark:hover:bg-stone-800'
                      }`}
                      style={
                        activeAll
                          ? { backgroundColor: accent, color: accentText }
                          : undefined
                      }
                    >
                      <span>All Dishes</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                          activeAll
                            ? 'bg-white/20'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {totalItemsCount}
                      </span>
                    </button>
                  );
                })()}
                {data.categories.map((cat) => {
                  const active = catFilter === cat.id;
                  const count = (data.menuItems || []).filter((m) => m.categoryId === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCatFilter(cat.id)}
                      className={`h-9 px-3.5 rounded-xl border text-xs font-bold shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                        active
                          ? 'shadow-[0_3px_10px_-3px_rgba(15,23,42,0.3)] border-transparent'
                          : 'bg-white dark:bg-stone-900 border-stone-200/90 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-300 dark:hover:border-stone-600 hover:bg-stone-50 dark:hover:bg-stone-800'
                      }`}
                      style={
                        active
                          ? { backgroundColor: accent, color: accentText }
                          : undefined
                      }
                    >
                      <span>{cat.name}</span>
                      {count > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                            active
                              ? 'bg-white/20'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Dish List (Clean Horizontal Cards, responsive multi-column on desktop) */}
            {filteredItems.length === 0 ? (
              <section className="bg-white dark:bg-[#171D24] rounded-3xl border border-stone-200/80 dark:border-stone-800 p-10 text-center space-y-3 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.08)]">
                <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center mx-auto">
                  <UtensilsCrossed className="w-6 h-6 text-stone-400 dark:text-stone-500" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-stone-800 dark:text-stone-200">
                    No dishes found
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    Try another search or switch category filters.
                  </p>
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setCatFilter('all');
                      setDietFilter('all');
                      setSearchQuery('');
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-bold transition-all hover:brightness-105 active:scale-95 touch-manipulation"
                    style={{ backgroundColor: accent, color: accentText }}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reset Filters</span>
                  </button>
                )}
              </section>
            ) : (
              <section
                aria-label="Menu dishes"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-3"
              >
                {filteredItems.map((item) => {
                  const available = item.availabilityStatus === 'available';
                  const qtyInCart = cartQtyByItemId.get(item.id) || 0;
                  const hasCustomOptions =
                    (item.variantsJson && item.variantsJson.length > 0) ||
                    (item.addonsJson && item.addonsJson.length > 0);
                  const cardPricing = resolveDishCardPricing(
                    item.effectivePriceInr ?? item.priceInr,
                    item.variantsJson,
                    item.offerPriceInr
                  );

                  return (
                    <article
                      key={item.id}
                      className={`bg-white dark:bg-[#171D24] rounded-2xl border border-stone-200/80 dark:border-stone-800 p-3.5 flex items-stretch gap-3.5 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.12)] transition-all hover:shadow-[0_10px_26px_-14px_rgba(15,23,42,0.2)] hover:border-stone-300/90 dark:hover:border-stone-700 ${
                        available ? '' : 'opacity-65'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!available}
                        onClick={() => handleOpenItem(item)}
                        className="w-[96px] h-[96px] sm:w-[104px] sm:h-[104px] rounded-2xl overflow-hidden bg-[#F5F1EB] dark:bg-stone-800 ring-1 ring-black/5 dark:ring-white/10 shrink-0 focus:outline-none self-center"
                      >
                        <DishImage
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
                        <div className="space-y-1">
                          <div className="flex items-start gap-2">
                            <FssaiDietDot type={item.dietaryType} className="mt-[2.5px]" />
                            <h3 className="text-[14.5px] font-bold text-stone-900 dark:text-stone-100 leading-[1.3] tracking-[-0.01em] line-clamp-2">
                              {item.name}
                            </h3>
                          </div>
                          {hasCustomOptions && available && (
                            <p className="pl-[23px] text-[11px] font-medium text-stone-500 dark:text-stone-400">
                              {(item.variantsJson || []).length > 0
                                ? `${item.variantsJson.length} ${
                                    item.variantsJson.length === 1 ? 'portion option' : 'options'
                                  }`
                                : 'Customizable'}
                            </p>
                          )}
                          {!available && (
                            <p className="pl-[23px] text-[11px] font-semibold text-rose-600 dark:text-rose-400 capitalize">
                              {item.availabilityStatus.replace(/_/g, ' ')}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2.5">
                          <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-[15px] font-extrabold text-stone-900 dark:text-stone-100 tabular-nums tracking-[-0.015em] whitespace-nowrap">
                              {compactPriceRange(cardPricing.sellingDisplay)}
                            </span>
                            {cardPricing.hasOffer && cardPricing.originalDisplay && (
                              <span className="text-[11px] text-stone-400 line-through tabular-nums whitespace-nowrap">
                                {compactPriceRange(cardPricing.originalDisplay)}
                              </span>
                            )}
                            {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                {cardPricing.maxDiscountPercent}% OFF
                              </span>
                            )}
                          </div>

                          {available && (
                            qtyInCart > 0 && !hasCustomOptions ? (
                              <div
                                className="inline-flex items-center h-10 rounded-xl overflow-hidden shadow-[0_3px_12px_-3px_rgba(15,23,42,0.32)] shrink-0"
                                style={{ backgroundColor: accent, color: accentText }}
                              >
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.name} quantity`}
                                  onClick={() => decrementItemFromCard(item.id)}
                                  className="w-9 h-full flex items-center justify-center hover:brightness-95 active:scale-90 transition-transform duration-100 touch-manipulation select-none"
                                >
                                  <Minus className="w-4 h-4" strokeWidth={2.6} />
                                </button>
                                <span className="text-[13px] font-extrabold tabular-nums min-w-[24px] text-center select-none">
                                  {qtyInCart}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase ${item.name} quantity`}
                                  onClick={() => addItemDirect(item)}
                                  className="w-9 h-full flex items-center justify-center hover:brightness-95 active:scale-90 transition-transform duration-100 touch-manipulation select-none"
                                >
                                  <Plus className="w-4 h-4" strokeWidth={2.6} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Add ${item.name}`}
                                onClick={() => addItemDirect(item)}
                                className="h-10 min-w-[84px] px-4 rounded-xl border text-[12px] font-extrabold uppercase tracking-wide inline-flex items-center justify-center gap-1 shrink-0 active:scale-95 transition-transform duration-100 touch-manipulation select-none shadow-[0_2px_6px_rgba(15,23,42,0.06)] hover:brightness-95"
                                style={{
                                  borderColor: `${accent}85`,
                                  color: accent,
                                  backgroundColor: `${accent}0E`,
                                }}
                              >
                                <span>{qtyInCart > 0 ? `Add (${qtyInCart})` : 'Add'}</span>
                                <Plus className="w-3.5 h-3.5" strokeWidth={2.8} />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}

        {activeTab === 'orders' && (
          <QrOrdersTab
            accent={accent}
            accentText={accentText}
            activeOrder={activeOrder}
            isGoogleSignedIn={isGoogleSignedIn}
            googleSigningIn={googleSigningIn}
            googleAuthError={googleAuthError}
            onGoogleSignIn={handleGoogleSignIn}
            historyLoading={historyLoading}
            orders={historyData?.orders || []}
            menuItems={data.menuItems || []}
            onReorder={handleReorderPastOrder}
            onCancelOrder={handleCancelQrOrder}
            onCancelOrderItem={handleCancelQrOrderItem}
            onBrowseMenu={() => setActiveTab('menu')}
            rating={rating}
            onRatingChange={setRating}
            feedbackComment={feedbackComment}
            onFeedbackCommentChange={setFeedbackComment}
            ratedOrderNumbers={ratedOrderNumbers}
            onSubmitFeedback={handleSendFeedback}
          />
        )}

        {activeTab === 'rewards' && (
          <QrRewardsTab
            accent={accent}
            accentText={accentText}
            walletBalanceInr={walletBalanceInr}
            loyaltyPointsPer100Inr={data.tenant.loyaltyPointsPer100Inr || 0}
            isGoogleSignedIn={isGoogleSignedIn}
            googleSigningIn={googleSigningIn}
            onGoogleSignIn={handleGoogleSignIn}
            coupons={data.coupons || []}
            appliedCouponCode={couponCode}
            onApplyCoupon={handleApplyCouponFromRewards}
            historyData={historyData}
          />
        )}

        {activeTab === 'profile' && (
          <QrProfileTab
            accent={accent}
            accentText={accentText}
            isGoogleSignedIn={isGoogleSignedIn}
            googleSigningIn={googleSigningIn}
            googleAuthError={googleAuthError}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleCustomerSignOut}
            customerName={effectiveCustomerName}
            customerEmail={historyData?.customer?.email || firebaseUser?.email || ''}
            customerPhone={historyData?.customer?.phone || ''}
            customerAvatar={effectiveCustomerAvatar}
            totalOrders={historyData?.customer?.totalOrders || historyCount}
            totalSpentInr={historyData?.customer?.totalSpentInr || 0}
            onOpenAccountView={(view) => {
              setAccountModalView(view);
              setAccountModalOpen(true);
            }}
            isAreaQr={isAreaQr}
            effectiveTableNumber={effectiveTableNumber}
            areaCleanPromptOpen={areaCleanPromptOpen}
            areaCleanTableDraft={areaCleanTableDraft}
            onAreaCleanTableDraftChange={setAreaCleanTableDraft}
            onCancelAreaCleanPrompt={() => setAreaCleanPromptOpen(false)}
            cleaningSubmitting={cleaningSubmitting}
            alreadyCleaned={alreadyCleaned}
            onRequestCleanTable={handleRequestCleanTable}
          />
        )}
      </main>

      {/* Strictly 4-Tab Floating Bottom Nav + Floating Cart Bar */}
      <QrPortalBottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        accent={accent}
        accentText={accentText}
        hasActiveOrder={liveOrdersCount > 0}
        activeOrderCount={liveOrdersCount}
        cartCount={cartCount}
        cartTotalInr={pricing.totalInr}
        tableLabel={heroMeta.eyebrow || undefined}
        showCartBar={!cartOpen && !accountModalOpen && !customItem}
        onOpenCart={() => {
          setGoogleAuthError('');
          setCartOpen(true);
        }}
      />

      {/* Customize Dish Modal */}
      <ModalDialog
        open={Boolean(customItem)}
        onClose={() => setCustomItem(null)}
        title={customItem?.name || ''}
        subtitle={customItem?.ingredientsSummary || customItem?.description}
      >
        {customItem && (() => {
          const itemBase = customItem.effectivePriceInr ?? customItem.priceInr;
          const activeVariant = (customItem.variantsJson || []).find(
            (v) => v.name === selVariant
          );
          const addonsTotal = (customItem.addonsJson || [])
            .filter((a) => selAddons.includes(a.name))
            .reduce((s, a) => s + a.price, 0);
          const liveBase = resolveVariantSellingPricing(
            itemBase,
            activeVariant || null,
            customItem.offerPriceInr
          ).sellingPriceInr;
          const liveOrderPrice = liveBase + addonsTotal;

          return (
            <div className="space-y-4">
              {(customItem.variantsJson || []).length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                    Choose Portion / Size
                  </div>
                  <div className="space-y-2">
                    {customItem.variantsJson.map((v) => {
                      const optionPricing = resolveVariantSellingPricing(itemBase, v);
                      return (
                        <label
                          key={v.name}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer text-sm transition-colors ${
                            selVariant === v.name ? '' : 'border-stone-200 dark:border-stone-700'
                          }`}
                          style={
                            selVariant === v.name
                              ? { borderColor: accent, backgroundColor: `${accent}10` }
                              : undefined
                          }
                        >
                          <span className="flex items-center gap-2.5">
                            <input
                              type="radio"
                              name="qr-variant"
                              checked={selVariant === v.name}
                              onChange={() => setSelVariant(v.name)}
                              style={{ accentColor: accent }}
                            />
                            <span className="font-medium">{v.name}</span>
                          </span>
                          <span className="inline-flex items-baseline gap-1.5 font-mono-num text-xs font-semibold">
                            {optionPricing.hasOffer && (
                              <span className="text-stone-400 line-through font-normal">
                                {formatInr(optionPricing.originalPriceInr)}
                              </span>
                            )}
                            <span
                              className={
                                optionPricing.hasOffer
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-900 dark:text-stone-100'
                              }
                            >
                              {formatInr(optionPricing.sellingPriceInr)}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {(customItem.addonsJson || []).length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                    Add-ons &amp; Extras
                  </div>
                  <div className="space-y-2">
                    {customItem.addonsJson.map((a) => {
                      const isFree = !a.price || a.price <= 0;
                      return (
                        <label
                          key={a.name}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer text-sm transition-colors ${
                            selAddons.includes(a.name)
                              ? ''
                              : 'border-stone-200 dark:border-stone-700'
                          }`}
                          style={
                            selAddons.includes(a.name)
                              ? { borderColor: accent, backgroundColor: `${accent}10` }
                              : undefined
                          }
                        >
                          <span className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={selAddons.includes(a.name)}
                              onChange={(e) =>
                                setSelAddons((prev) =>
                                  e.target.checked ? [...prev, a.name] : prev.filter((x) => x !== a.name)
                                )
                              }
                              style={{ accentColor: accent }}
                            />
                            <span className="font-medium">{a.name}</span>
                          </span>
                          <span
                            className={`font-mono-num text-xs font-semibold ${
                              isFree
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            {formatAddonPriceLabel(a.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="qr-instr"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  Cooking Preference / Allergies
                </label>
                <input
                  id="qr-instr"
                  value={selInstructions}
                  onChange={(e) => setSelInstructions(e.target.value)}
                  placeholder="e.g. Medium spice, no coriander"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>

              <button
                type="button"
                onClick={confirmAddToCart}
                className="w-full py-3 rounded-xl hover:brightness-110 text-sm font-semibold transition-all"
                style={{ backgroundColor: accent, color: accentText }}
              >
                Add to Order · {formatInr(liveOrderPrice)}
              </button>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Cart & Checkout Modal */}
      <QrCheckoutModal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        tableNumber={effectiveTableNumber}
        isAreaQr={isAreaQr}
        areaName={effectiveZoneName}
        areaTableNumber={areaTableNumber}
        onAreaTableNumberChange={(v) => {
          setAreaTableNumber(v);
          if (areaTableError) setAreaTableError('');
        }}
        areaTableError={areaTableError}
        restaurantName={data.tenant.name}
        cart={cart}
        cartCount={cartCount}
        pricing={pricing}
        serviceChargeLabel={data.tenant.serviceChargeLabel || 'Service Charge'}
        isGoogleSignedIn={isGoogleSignedIn}
        googleUser={
          isGoogleSignedIn && firebaseUser
            ? {
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: effectiveCustomerName || firebaseUser.displayName,
                photoURL: effectiveCustomerAvatar || firebaseUser.photoURL,
              }
            : null
        }
        googleSigningIn={googleSigningIn}
        googleAuthError={googleAuthError}
        onGoogleSignIn={handleGoogleSignIn}
        onDecrementLine={(key) =>
          setCart((prev) =>
            prev
              .map((l) => (l.key === key ? { ...l, quantity: l.quantity - 1 } : l))
              .filter((l) => l.quantity > 0)
          )
        }
        onIncrementLine={(key) =>
          setCart((prev) =>
            prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l))
          )
        }
        couponCode={couponCode}
        onCouponCodeChange={setCouponCode}
        availableCoupons={data.coupons || []}
        orderNotes={orderNotes}
        onOrderNotesChange={setOrderNotes}
        walletBalanceInr={walletBalanceInr}
        useWalletBalance={useWalletBalance}
        onUseWalletBalanceChange={setUseWalletBalance}
        walletAmountRaw={walletAmountRaw}
        onWalletAmountRawChange={setWalletAmountRaw}
        placing={placing}
        paymentMode={paymentMode}
        onPaymentModeChange={setPaymentMode}
        onlinePaymentLabel={data.onlinePayment?.label || 'Online UPI'}
        onlinePaymentSubtitle={data.onlinePayment?.subtitle || 'UPI, Cards & instant confirm'}
        onPlaceOrder={handlePlaceQrOrder}
        onOpenHistory={() => setActiveTab('orders')}
        historyCount={historyCount}
      />

      {/* Online Payment Popup */}
      <PaymentPreviewModal
        open={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          if (cart.length === 0) setCartOpen(false);
        }}
        provider={data.onlinePayment?.provider || 'none'}
        restaurantName={data.tenant.name}
        pay0Label={data.onlinePayment?.label || 'Instant UPI Pay'}
        pay0BaseUrl={data.onlinePayment?.pay0BaseUrl || 'https://pro.pay0.shop'}
        lockAmount
        defaultAmountInr={
          computeQrWalletCheckoutSplit({
            orderTotalInr: pricing.totalInr,
            walletBalanceInr,
            useWallet: useWalletBalance,
            requestedAmountRaw: walletAmountRaw,
          }).remainingPayableInr
        }
        orderSummaryText={`${cartCount} ${cartCount === 1 ? 'item' : 'items'}${
          effectiveTableNumber ? ` · Table ${effectiveTableNumber}` : ''
        }`}
        confirmLabel="OK · Pay & Place Order"
        doneLabel="Track Live Order"
        onConfirmed={(result) => submitQrOrderToServer('online', result)}
      />

      {/* Profile Editor, Issues & Privacy Sub-Modal */}
      <QrAccountModal
        open={accountModalOpen}
        view={accountModalView}
        onChangeView={setAccountModalView}
        onClose={() => setAccountModalOpen(false)}
        restaurantName={data.tenant.name}
        cartCount={cartCount}
        isGoogleSignedIn={isGoogleSignedIn}
        googleUser={
          isGoogleSignedIn && firebaseUser
            ? {
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                photoURL: firebaseUser.photoURL,
              }
            : null
        }
        googleSigningIn={googleSigningIn}
        googleAuthError={googleAuthError}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleCustomerSignOut}
        historyLoading={historyLoading}
        historyData={historyData}
        onSaveProfile={handleSaveCustomerProfile}
        onSubmitComplaint={handleSubmitCustomerComplaint}
        onDeleteAccount={handleDeleteCustomerAccount}
        onOpenCart={() => {
          setGoogleAuthError('');
          setCartOpen(true);
        }}
        onBrowseMenu={() => {
          setAccountModalOpen(false);
          setActiveTab('menu');
        }}
        onReorder={handleReorderPastOrder}
      />
    </div>
  );
}
