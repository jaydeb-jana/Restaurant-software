import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  ShoppingBag,
  Plus,
  Minus,
  Star,
  Clock,
  CheckCircle2,
  MapPin,
  Search,
  X,
  Tag,
  UtensilsCrossed,
  ChevronRight,
  User,
  IndianRupee,
  RefreshCw,
  Sparkles,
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
  DietaryMark,
  DishImage,
  ModalDialog,
} from '../components/ui/Primitives';
import { SkeletonWebsite } from '../components/ui/Skeletons';
import {
  GoogleMark,
  QrCheckoutModal,
  QrAccountModal,
  QrWalletModal,
  type QrAccountModalView,
  type QrCartLineView,
  type QrCustomerHistoryResponse,
} from '../components/qr/QrCustomerModals';
import {
  MaintenanceNoticeScreen,
  ModuleDisabledNoticeScreen,
} from '../components/ui/PlatformNotices';
import {
  PaymentPreviewModal,
  type PaymentPreviewSuccessPayload,
} from '../components/integrations/PaymentPreviewModal';
import { computeQrWalletCheckoutSplit } from '../lib/qr-customer-auth';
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

const ORDER_STEPS = [
  { key: 'new', label: 'Placed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
  { key: 'completed', label: 'Done' },
];

export function QrCustomerView({ tokenOverride }: { tokenOverride?: string } = {}) {
  const { token: paramToken = 'SE-BLR-T1-A9X2' } = useParams();
  const token = tokenOverride || paramToken;
  const queryClient = useQueryClient();
  const { firebaseUser, setFirebaseUser, addToast } = useAppStore();

  const [dietFilter, setDietFilter] = useState<QrDietFilter>('all');
  const [catFilter, setCatFilter] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<QrCartLineView[]>([]);
  const [cartHydratedKey, setCartHydratedKey] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalView, setAccountModalView] = useState<QrAccountModalView>('account');
  const [customItem, setCustomItem] = useState<MenuItem | null>(null);
  const [selVariant, setSelVariant] = useState('');
  const [selAddons, setSelAddons] = useState<string[]>([]);
  const [selInstructions, setSelInstructions] = useState('');

  // Google Sign-In state
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState('');

  // Checkout preference fields (no manual personal info fields!)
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

  // Feedback state
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [cleaningSubmitting, setCleaningSubmitting] = useState(false);
  const [cleanedTableKey, setCleanedTableKey] = useState<string | null>(null);
  const [areaCleanPromptOpen, setAreaCleanPromptOpen] = useState(false);
  const [areaCleanTableDraft, setAreaCleanTableDraft] = useState('');
  const previousCartCountRef = useRef(0);
  const menuSectionRef = useRef<HTMLElement | null>(null);

  const isGoogleSignedIn = isGoogleSignedInCustomer(firebaseUser);

  const { data, isLoading, isFetching: qrFetching, error, refetch: refetchQrMenu } = useQuery<QrContextResponse>({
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

  // Helper to get a fresh verified Firebase Google ID token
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

  // Automatically load returning Google customer's saved profile, active order & full order history
  const { data: historyData, isLoading: historyLoading } = useQuery<QrCustomerHistoryResponse>({
    queryKey: ['qr-customer-history', token, firebaseUser?.uid],
    enabled: Boolean(data?.tenant?.id && isGoogleSignedIn && firebaseUser?.uid),
    queryFn: async () => {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(`/api/qr/${encodeURIComponent(token)}/customer-history`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load saved order history');
      }
      return res.json();
    },
  });

  // Restore any active live kitchen order when returning customer loads the page
  useEffect(() => {
    if (historyData?.activeOrder && !activeOrder) {
      setActiveOrder(historyData.activeOrder);
    }
  }, [historyData?.activeOrder, activeOrder]);

  // Persist & restore unsent cart per restaurant + Google account across revisits
  const cartStorageKey = data?.tenant?.id
    ? `rasoios_qr_cart_${data.tenant.id}_${isGoogleSignedIn && firebaseUser?.uid ? firebaseUser.uid : 'guest'}`
    : '';

  useEffect(() => {
    if (!cartStorageKey || !data?.menuItems || cartHydratedKey === cartStorageKey) return;
    // If guest already added dishes before signing into Google, keep those dishes and save them under their Google account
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

  // Live Socket.IO subscription for live menu availability + order status tracking
  useEffect(() => {
    if (!data?.tenant?.id) return;
    const sock = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
    });

    const joinRooms = () => {
      sock.emit('join:tenant', data.tenant.id);
      if (activeOrder?.orderNumber) {
        sock.emit('join:order', activeOrder.orderNumber);
      }
    };

    sock.on('connect', joinRooms);
    joinRooms();

    sock.on('menu:availability_updated', () => {
      queryClient.invalidateQueries({ queryKey: ['qr-menu', token] });
    });

    sock.on('order:updated', (evt: { data?: OrderRecord }) => {
      if (evt?.data && activeOrder && evt.data.orderNumber === activeOrder.orderNumber) {
        setActiveOrder(evt.data);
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

  const categoryCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of data?.menuItems || []) {
      counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
    }
    return counts;
  }, [data?.menuItems]);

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
      // prompt: 'select_account' opens the full Gmail account picker with zero manual typing
      googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();

      // Check existing business role read-only without ever creating a restaurant tenant for guests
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
        description: 'Your saved orders and dining history are connected.',
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleAuthError('Google sign-in was closed. Please tap Continue with Google to select your Gmail account.');
      } else if (code === 'auth/popup-blocked') {
        setGoogleAuthError('Popup was blocked by your browser. Please allow popups and tap Continue with Google again.');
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
    addToast({ type: 'info', title: 'Logged out of Google account' });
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
      addToast({
        type: 'success',
        title: 'Account profile updated',
      });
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
          title: 'Could not submit complaint',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
      addToast({
        type: 'success',
        title: 'Complaint submitted',
        description: 'The restaurant manager has been notified.',
      });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not submit complaint' });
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
        if (cartStorageKey) {
          window.localStorage.removeItem(cartStorageKey);
        }
        await signOut(auth);
      } catch {
        // ignore cleanup errors
      }
      setFirebaseUser(null);
      setActiveOrder(null);
      setCart([]);
      setAccountModalOpen(false);
      setAccountModalView('account');
      queryClient.removeQueries({ queryKey: ['qr-customer-history'] });
      addToast({
        type: 'info',
        title: 'Your account has been permanently deleted',
      });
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
    addToast({ type: 'success', title: `Added ${item.name}` });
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
    addToast({ type: 'success', title: `Added ${customItem.name} to order` });
  }

  function handleReorderPastOrder(order: OrderRecord) {
    if (!data?.menuItems || !order.items || order.items.length === 0) return;
    const menuById = new Map(data.menuItems.map((m) => [m.id, m]));
    let addedCount = 0;

    setCart((prev) => {
      const next = [...prev];
      for (const line of order.items) {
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
      setAccountModalOpen(false);
      setCartOpen(true);
      addToast({
        type: 'success',
        title: `Added ${addedCount} ${addedCount === 1 ? 'dish' : 'dishes'} from ${order.orderNumber}`,
      });
    } else {
      addToast({
        type: 'info',
        title: 'Items from this past order are currently unavailable',
      });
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
            typeof parsedWalletAmt === 'number' && Number.isFinite(parsedWalletAmt) && parsedWalletAmt > 0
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
      setFeedbackSent(false);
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
          submittedTableNumber
            ? `Sent for Table ${submittedTableNumber} (${data?.zone?.name || 'Area'}).`
            : 'Live preparation status is saved to your Google account.',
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

    // If online payment is selected and there is a remaining amount due, open the Payment Gateway Popup first
    if (paymentMode === 'online' && !walletSplit.fullyPaidByWallet && walletSplit.remainingPayableInr > 0) {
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

  async function handleSendFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrder) return;
    const res = await fetch('/api/qr/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: activeOrder.orderNumber,
        customerName: activeOrder.customerName,
        rating,
        foodRating: rating,
        serviceRating: rating,
        comment: feedbackComment,
      }),
    });
    if (res.ok) {
      setFeedbackSent(true);
      addToast({ type: 'success', title: 'Thank you for rating your dining experience' });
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
          : `Cleaning request sent to waiter`,
        description: body.alreadyRequested
          ? 'A waiter is already on the way to clean your table.'
          : `${body.tableLabel || 'Your table'} has been added directly to Waiter Service.`,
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
        <div className="max-w-md w-full bg-white dark:bg-[#171D24] border border-stone-200 dark:border-stone-800 rounded-2xl p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-amber-700/10 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto mb-4">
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

  const activeStepIdx = activeOrder
    ? Math.max(
        0,
        ORDER_STEPS.findIndex(
          (s) => s.key === (activeOrder.status === 'out_for_delivery' ? 'ready' : activeOrder.status)
        )
      )
    : -1;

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

  const hasActiveFilters =
    catFilter !== 'all' || dietFilter !== 'all' || searchQuery.trim().length > 0;

  const historyCount = historyData?.orders?.length || 0;
  const walletBalanceInr = isGoogleSignedIn
    ? Number(historyData?.customer?.walletBalanceInr || 0)
    : 0;
  const effectiveCustomerAvatar =
    historyData?.customer?.avatarUrl || firebaseUser?.photoURL || '';
  const effectiveCustomerName =
    historyData?.customer?.fullName || firebaseUser?.displayName || '';

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-[#0E1318] text-stone-900 dark:text-stone-100 pb-28">
      {/* Guest Sticky Top Header — Compact 56px, Restaurant Identity Left, Wallet, Profile & Cart Right */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#14191F]/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            {data.tenant.logoUrl ? (
              <img
                src={data.tenant.logoUrl}
                alt={data.tenant.name}
                data-testid="qr-header-logo"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-contain bg-white border border-stone-200/90 dark:border-stone-700 p-0.5 shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg font-display font-bold text-sm flex items-center justify-center shrink-0"
                style={{ backgroundColor: accent, color: accentText }}
              >
                {data.tenant.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="font-display text-[13.5px] sm:text-base font-bold tracking-[-0.015em] text-stone-900 dark:text-stone-100 truncate leading-tight">
                {data.tenant.name}
              </div>
              <div className="text-[10.5px] sm:text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate leading-tight mt-0.5">
                {heroMeta.eyebrow}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Unified Wallet Balance + Account Box */}
            <div className="inline-flex items-center h-9 sm:h-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                aria-label={`Account wallet balance ${formatInr(walletBalanceInr)}`}
                data-testid="qr-wallet-balance-btn"
                className="inline-flex items-center justify-center gap-0.5 h-full px-2 sm:px-2.5 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-bold transition-colors whitespace-nowrap"
              >
                <IndianRupee
                  className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0"
                  style={{ color: accent }}
                />
                <span className="font-mono-num text-stone-900 dark:text-stone-100">
                  {formatCompactRupeeBalance(walletBalanceInr)}
                </span>
              </button>

              <span
                aria-hidden="true"
                className="w-px h-4 bg-stone-200 dark:bg-stone-700 shrink-0"
              />

              {isGoogleSignedIn && firebaseUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setAccountModalView('account');
                    setAccountModalOpen(true);
                  }}
                  aria-label="Open account details"
                  data-testid="qr-account-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-full px-2 sm:px-2.5 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors whitespace-nowrap"
                >
                  {effectiveCustomerAvatar ? (
                    <img
                      src={effectiveCustomerAvatar}
                      alt={effectiveCustomerName}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-stone-200/80 dark:ring-stone-700"
                    />
                  ) : (
                    <User className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                  )}
                  <span className="hidden sm:inline">Account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setGoogleAuthError('');
                    setAccountModalView('account');
                    setAccountModalOpen(true);
                  }}
                  aria-label="Sign in with Google for account details"
                  data-testid="qr-header-google-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-full px-2 sm:px-2.5 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors whitespace-nowrap"
                >
                  <GoogleMark className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Account</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setGoogleAuthError('');
                setCartOpen(true);
              }}
              aria-label={`Open order cart with ${cartCount} items`}
              className="inline-flex items-center gap-1.5 sm:gap-2 h-9 sm:h-10 px-2.5 sm:px-4 rounded-xl hover:brightness-110 active:scale-[0.98] text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shadow-xs"
              style={{ backgroundColor: accent, color: accentText }}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Cart</span>
              <span
                className="font-mono-num min-w-[20px] px-1.5 py-0.5 rounded-md text-[11px] leading-none text-center"
                style={{
                  backgroundColor:
                    accentText === '#FFFFFF' ? 'rgba(255,255,255,0.2)' : 'rgba(24,24,27,0.12)',
                }}
              >
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Restaurant Cover Banner Hero (Tighter for mobile first-fold menu visibility) */}
      <section className="relative h-44 sm:h-64 lg:h-72 w-full overflow-hidden bg-stone-900">
        {data.tenant.coverImageUrl ? (
          <img
            src={data.tenant.coverImageUrl}
            alt={`${data.tenant.name} cover`}
            data-testid="qr-hero-cover"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div
            data-testid="qr-hero-cover-fallback"
            className="w-full h-full"
            style={{ background: `linear-gradient(135deg, #0D1B2A 0%, ${accent} 100%)` }}
          />
        )}

        {/* Measured Editorial Gradient Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D1B2A]/95 via-[#0D1B2A]/50 to-[#0D1B2A]/15" />

        <div className="absolute inset-x-0 bottom-0 max-w-6xl mx-auto px-4 sm:px-6 pb-4 sm:pb-7 text-white">
          {heroMeta.eyebrow && (
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full backdrop-blur-xs text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] text-white border"
              style={{
                backgroundColor: `${accent}44`,
                borderColor: `${accent}88`,
              }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>{heroMeta.eyebrow}</span>
            </div>
          )}

          <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white mt-2 leading-[1.08]">
            {data.tenant.name}
          </h1>

          {guestSubtitle && (
            <p className="text-xs sm:text-sm text-stone-200/90 mt-1 max-w-2xl line-clamp-1 sm:line-clamp-2 leading-relaxed">
              {guestSubtitle}
            </p>
          )}

          {(heroMeta.location || heroMeta.hours) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-stone-200/85">
              {heroMeta.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate max-w-[190px] sm:max-w-md">{heroMeta.location}</span>
                </span>
              )}
              {heroMeta.location && heroMeta.hours && (
                <span className="text-stone-400" aria-hidden="true">
                  ·
                </span>
              )}
              {heroMeta.hours && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" />
                  <span>{heroMeta.hours}</span>
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 sm:pt-6 pb-24 space-y-4 sm:space-y-5">
        {data.onlineOrderingEnabled === false && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong className="font-semibold">Online Ordering Temporarily Disabled:</strong>{' '}
            Ordering is temporarily paused by the administrator. You can still browse the menu.
          </div>
        )}
        {/* Direct Table Cleaning Request Bar (Notifies Waiter Service Instantly) */}
        {(() => {
          const currentCleanKey = isAreaQr
            ? (areaTableNumber.trim() || 'zone').toLowerCase()
            : `table-${data.table?.id || 'current'}`;
          const alreadyCleaned =
            Boolean(cleanedTableKey) &&
            cleanedTableKey === currentCleanKey &&
            (!isAreaQr || areaTableNumber.trim().length > 0);
          const locationText = effectiveTableNumber
            ? `Table ${effectiveTableNumber.replace(/^table\s*/i, '')}${
                effectiveZoneName ? ` · ${effectiveZoneName}` : ''
              }`
            : effectiveZoneName
            ? `${effectiveZoneName} · Need table wiped or reset?`
            : 'Need your table cleaned or wiped?';

          return (
            <section
              data-testid="qr-table-service-bar"
              className="bg-white dark:bg-[#161C23] border border-stone-200/80 dark:border-stone-800 rounded-2xl px-3.5 py-2.5 space-y-2 shadow-[0_1px_4px_rgba(13,27,42,0.03)]"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${accent}14`,
                      borderColor: `${accent}33`,
                      color: accent,
                    }}
                  >
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0D1B2A] dark:text-stone-100 truncate">
                      {locationText}
                    </div>
                    <div className="text-[10.5px] text-stone-500 dark:text-stone-400 truncate">
                      Need table wiped or reset?
                    </div>
                  </div>
                </div>

                {alreadyCleaned ? (
                  <div
                    data-testid="qr-clean-requested-badge"
                    className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Notified</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={cleaningSubmitting}
                    onClick={() => void handleRequestCleanTable()}
                    data-testid="qr-clean-table-btn"
                    className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-xl border hover:brightness-95 active:scale-[0.97] text-[11.5px] font-semibold disabled:opacity-60 transition-all whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: `${accent}14`,
                      borderColor: `${accent}44`,
                      color: accent,
                    }}
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>{cleaningSubmitting ? 'Sending...' : 'Clean Table'}</span>
                  </button>
                )}
              </div>

              {areaCleanPromptOpen && isAreaQr && !alreadyCleaned && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRequestCleanTable(areaCleanTableDraft);
                  }}
                  className="pt-2.5 border-t border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="text"
                    value={areaCleanTableDraft}
                    onChange={(e) => setAreaCleanTableDraft(e.target.value)}
                    placeholder="Enter your table number (e.g. T1 or 4)"
                    aria-label="Enter table number for cleaning"
                    data-testid="qr-clean-table-input"
                    className="w-full sm:flex-1 h-10 px-3 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/80 dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-700"
                    autoFocus
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAreaCleanPromptOpen(false)}
                      className="h-10 px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={cleaningSubmitting}
                      data-testid="qr-clean-submit-btn"
                      className="h-10 px-4 rounded-xl hover:brightness-110 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                      style={{ backgroundColor: accent, color: accentText }}
                    >
                      {cleaningSubmitting ? 'Sending...' : 'Send to Waiter'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          );
        })()}

        {/* Returning Customer Welcome Strip (when signed in with Google and has saved past orders) */}
        {isGoogleSignedIn && firebaseUser && historyCount > 0 && (
          <section className="bg-white dark:bg-[#171D24] border border-stone-200/85 dark:border-stone-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <div className="flex items-center gap-2.5 min-w-0">
              {effectiveCustomerAvatar ? (
                <img
                  src={effectiveCustomerAvatar}
                  alt={effectiveCustomerName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-full font-display font-bold text-xs flex items-center justify-center shrink-0"
                  style={{ backgroundColor: accent, color: accentText }}
                >
                  {(effectiveCustomerName || firebaseUser.email).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  Welcome back, {effectiveCustomerName}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {historyCount} saved {historyCount === 1 ? 'order' : 'orders'} linked to {firebaseUser.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAccountModalView('orders');
                setAccountModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200/80 dark:hover:bg-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-100 whitespace-nowrap shrink-0 transition-colors"
            >
              View History
            </button>
          </section>
        )}

        {/* Live Kitchen Order Status Tracker */}
        {activeOrder && (
          <section className="bg-white dark:bg-[#171D24] border border-emerald-200 dark:border-emerald-900/70 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Live Kitchen Status ·{' '}
                  {activeOrder.tableNumber || effectiveTableNumber
                    ? `Table ${activeOrder.tableNumber || effectiveTableNumber}`
                    : effectiveZoneName || 'Dine-In'}
                </div>
                <h2 className="font-display text-lg font-bold font-mono-num text-stone-900 dark:text-stone-100 mt-0.5">
                  {activeOrder.orderNumber}
                </h2>
              </div>
              <div className="flex items-start gap-2.5">
                <div className="text-right">
                  <div className="font-mono-num text-base font-bold text-stone-900 dark:text-stone-100">
                    {formatInr(activeOrder.totalInr)}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5 flex-wrap">
                    <span
                      className={`text-[11px] font-semibold ${
                        activeOrder.paymentStatus === 'paid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : activeOrder.paymentStatus === 'partial'
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {activeOrder.paymentStatus === 'paid'
                        ? (activeOrder.payments || []).some(
                            (p) =>
                              p.recordedByName?.includes('Online') ||
                              /^(RZP|PAY0|UPI|ONL)-/i.test(p.referenceNo || '')
                          )
                          ? 'Paid Online'
                          : (activeOrder.payments || []).some((p) => p.method === 'wallet')
                          ? 'Paid via Wallet'
                          : 'Paid'
                        : activeOrder.paymentStatus === 'partial'
                        ? 'Partly Paid'
                        : 'Pay at Table'}
                    </span>
                    <span className="text-stone-300 dark:text-stone-700">·</span>
                    <span className="text-xs text-stone-500 dark:text-stone-400 capitalize">
                      {activeOrder.status === 'out_for_delivery'
                        ? 'On the way to your table'
                        : activeOrder.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void refetchQrMenu();
                    void queryClient.invalidateQueries({ queryKey: ['qr-customer-history', token] });
                  }}
                  data-testid="qr-refresh-order-btn"
                  aria-label="Refresh order status"
                  title="Refresh order status"
                  className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${qrFetching ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {ORDER_STEPS.map((step, idx) => {
                const reached = idx <= activeStepIdx;
                return (
                  <div key={step.key} className="space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        reached ? 'bg-emerald-600' : 'bg-stone-200 dark:bg-stone-800'
                      }`}
                    />
                    <div
                      className={`text-[11px] font-medium truncate ${
                        reached
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-stone-400 dark:text-stone-500'
                      }`}
                    >
                      {step.label}
                    </div>
                  </div>
                );
              })}
            </div>

            {!feedbackSent ? (
              <form
                onSubmit={handleSendFeedback}
                className="pt-3.5 border-t border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <div className="flex items-center gap-1 shrink-0">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          n <= rating
                            ? 'fill-amber-500 text-amber-500'
                            : 'text-stone-300 dark:text-stone-700'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Share quick feedback for our kitchen..."
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-900"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold whitespace-nowrap"
                >
                  Submit Rating
                </button>
              </form>
            ) : (
              <div className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 pt-2">
                <CheckCircle2 className="w-4 h-4" /> Thank you! Your feedback has been shared with our team.
              </div>
            )}
          </section>
        )}

        {/* Active Dining Offers Strip */}
        {data.coupons.length > 0 && (
          <section aria-label="Available offers" className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {data.coupons.map((c) => {
              const isApplied = couponCode.trim().toUpperCase() === c.code;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCouponCode(c.code);
                    addToast({ type: 'info', title: `Promo code ${c.code} ready at checkout` });
                  }}
                  className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border border-dashed transition-colors ${
                    isApplied
                      ? ''
                      : 'bg-white dark:bg-[#171D24] border-stone-300 dark:border-stone-700'
                  }`}
                  style={
                    isApplied
                      ? { backgroundColor: `${accent}12`, borderColor: accent }
                      : undefined
                  }
                >
                  <div
                    className="inline-flex items-center gap-1.5 font-mono-num text-xs font-bold"
                    style={{ color: accent }}
                  >
                    <Tag className="w-3 h-3" />
                    <span>{c.code}</span>
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">{c.title}</div>
                </button>
              );
            })}
          </section>
        )}

        {/* Sleek Frameless Search, Dietary & Category Toolbar */}
        <section
          ref={menuSectionRef}
          aria-label="Menu search and filters"
          className="space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {/* Dish Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search menu dishes"
                placeholder="Search dishes, ingredients..."
                className="w-full h-11 pl-10 pr-9 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#161C23] text-sm text-[#0D1B2A] dark:text-stone-100 placeholder:text-stone-400 shadow-[0_1px_4px_rgba(13,27,42,0.03)] focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear dish search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Dietary Segmented Control */}
            <div
              role="group"
              aria-label="Dietary preference"
              className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-white dark:bg-[#161C23] border border-stone-200/90 dark:border-stone-800 rounded-2xl shrink-0 shadow-[0_1px_4px_rgba(13,27,42,0.03)]"
            >
              {(
                [
                  { id: 'all', label: 'All', dot: '' },
                  { id: 'veg', label: 'Veg', dot: 'bg-emerald-600' },
                  { id: 'non_veg', label: 'Non-Veg', dot: 'bg-red-600' },
                ] as const
              ).map((d) => {
                const active = dietFilter === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDietFilter(d.id)}
                    className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 text-[11.5px] sm:text-xs font-semibold rounded-xl whitespace-nowrap transition-all ${
                      active
                        ? 'shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-[#0D1B2A] dark:hover:text-stone-200'
                    }`}
                    style={
                      active ? { backgroundColor: accent, color: accentText } : undefined
                    }
                  >
                    {d.dot && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${active ? '' : d.dot}`}
                        style={active ? { backgroundColor: accentText } : undefined}
                        aria-hidden="true"
                      />
                    )}
                    <span>{d.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smooth Horizontal Category Pills (No ugly scrollbar!) */}
          {data.categories.length > 0 && (
            <div
              role="tablist"
              aria-label="Menu categories"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={catFilter === 'all'}
                onClick={() => setCatFilter('all')}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] border ${
                  catFilter === 'all'
                    ? 'shadow-xs'
                    : 'bg-white dark:bg-[#161C23] border-stone-200/90 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
                style={
                  catFilter === 'all'
                    ? { backgroundColor: accent, borderColor: accent, color: accentText }
                    : undefined
                }
              >
                All Dishes ({data.menuItems.length})
              </button>
              {data.categories.map((cat) => {
                const count = categoryCounts.get(cat.id) || 0;
                const active = catFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCatFilter(cat.id)}
                    className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] border ${
                      active
                        ? 'shadow-xs'
                        : 'bg-white dark:bg-[#161C23] border-stone-200/90 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                    style={
                      active
                        ? { backgroundColor: accent, borderColor: accent, color: accentText }
                        : undefined
                    }
                  >
                    {cat.name}
                    {count > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Results Header */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="font-display text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100">
            {catFilter === 'all'
              ? 'Menu'
              : data.categories.find((c) => c.id === catFilter)?.name || 'Menu'}
          </h2>
          <span className="text-xs font-medium text-stone-500 dark:text-stone-400 font-mono-num">
            {filteredItems.length} {filteredItems.length === 1 ? 'dish' : 'dishes'}
          </span>
        </div>

        {/* Menu Dish List / Editorial Grid */}
        {filteredItems.length === 0 ? (
          <div className="bg-white dark:bg-[#171D24] border border-stone-200/85 dark:border-stone-800 rounded-2xl py-12 px-6 text-center">
            <UtensilsCrossed className="w-7 h-7 text-stone-400 mx-auto mb-3" />
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              No matching dishes found
            </h3>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1 max-w-sm mx-auto">
              Try a different dish name or clear your active dietary and category filters.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setCatFilter('all');
                  setDietFilter('all');
                  setSearchQuery('');
                }}
                className="mt-4 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {filteredItems.map((item) => {
              const available = item.availabilityStatus === 'available';
              const price = item.effectivePriceInr ?? item.priceInr;
              const qtyInCart = cartQtyByItemId.get(item.id) || 0;
              const hasCustomOptions =
                (item.variantsJson && item.variantsJson.length > 0) ||
                (item.addonsJson && item.addonsJson.length > 0);

              return (
                <article
                  key={item.id}
                  data-testid={`qr-dish-card-${item.id}`}
                  className={`group bg-white dark:bg-[#161C23] border border-stone-200/80 dark:border-stone-800 rounded-2xl overflow-hidden flex flex-row-reverse sm:flex-col p-3.5 sm:p-0 gap-3.5 sm:gap-0 shadow-[0_1px_4px_rgba(13,27,42,0.03)] transition-all duration-200 ${
                    available
                      ? 'hover:border-stone-300 dark:hover:border-stone-700 sm:hover:-translate-y-0.5 sm:hover:shadow-md'
                      : 'opacity-65'
                  }`}
                >
                  {/* Dish Photography + Mobile-friendly anchored Add button */}
                  <div className="relative shrink-0 w-[112px] sm:w-full flex flex-col items-center">
                    <button
                      type="button"
                      disabled={!available}
                      onClick={() => handleOpenItem(item)}
                      aria-label={`View details for ${item.name}`}
                      className="w-[112px] h-[108px] sm:w-full sm:h-auto sm:aspect-[4/3] rounded-2xl sm:rounded-none overflow-hidden shrink-0 bg-stone-100 dark:bg-stone-800 relative text-left focus:outline-none ring-1 ring-black/5 sm:ring-0"
                    >
                      <DishImage
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {!available && (
                        <div className="absolute inset-0 bg-stone-950/55 flex items-center justify-center p-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-white text-center">
                            {item.availabilityStatus.replace(/_/g, ' ')}
                          </span>
                        </div>
                      )}
                    </button>

                    {/* Mobile Floating + Add / Stepper Pill anchored cleanly beneath photo */}
                    <div className="sm:hidden -mt-4 relative z-10 flex flex-col items-center">
                      {!available ? (
                        <span className="px-2.5 py-1 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-500 text-[10px] font-semibold capitalize shadow-xs">
                          Unavailable
                        </span>
                      ) : qtyInCart > 0 && !hasCustomOptions ? (
                        <div
                          className="inline-flex items-center rounded-xl border bg-white dark:bg-[#1E2630] shadow-[0_4px_12px_-2px_rgba(13,27,42,0.18)] overflow-hidden"
                          style={{ borderColor: `${accent}66` }}
                        >
                          <button
                            type="button"
                            aria-label={`Decrease ${item.name} quantity`}
                            onClick={() => decrementItemFromCard(item.id)}
                            className="w-8 h-8 flex items-center justify-center transition-colors"
                            style={{ color: accent }}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span
                            className="font-mono-num text-xs font-extrabold min-w-[20px] text-center"
                            style={{ color: accent }}
                          >
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${item.name} quantity`}
                            onClick={() => addItemDirect(item)}
                            className="w-8 h-8 flex items-center justify-center transition-colors"
                            style={{ color: accent }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Add ${item.name} to order`}
                          onClick={() => addItemDirect(item)}
                          className="inline-flex items-center justify-center gap-1 min-w-[82px] h-8 px-3 rounded-xl bg-white dark:bg-[#1E2630] border active:scale-[0.96] text-xs font-extrabold shadow-[0_4px_12px_-2px_rgba(13,27,42,0.18)] transition-all whitespace-nowrap"
                          style={{ borderColor: `${accent}77`, color: accent }}
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>{qtyInCart > 0 ? `ADD (${qtyInCart})` : 'ADD'}</span>
                        </button>
                      )}
                      {hasCustomOptions && available && (
                        <span className="text-[9.5px] font-medium text-stone-400 dark:text-stone-500 mt-1 leading-none">
                          {(item.variantsJson || []).length > 0
                            ? `${item.variantsJson.length} options`
                            : 'Customizable'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Dish Content & Action Bar */}
                  <div className="flex-1 min-w-0 sm:p-4 flex flex-col justify-between gap-2 sm:gap-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        <DietaryMark type={item.dietaryType} />
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="w-3 h-3" />
                          {item.prepTimeMins}m
                        </span>
                        {item.isBestseller && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/60 text-[9.5px] font-bold text-amber-800 dark:text-amber-400 leading-none">
                            Bestseller
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-[15px] sm:text-base font-bold text-[#0D1B2A] dark:text-stone-100 leading-snug mt-1.5">
                        <button
                          type="button"
                          disabled={!available}
                          onClick={() => handleOpenItem(item)}
                          className="text-left hover:text-amber-700 dark:hover:text-amber-400 transition-colors disabled:cursor-default"
                        >
                          {item.name}
                        </button>
                      </h3>

                      {item.description && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}

                      {item.allergensJson.length > 0 && (
                        <div className="text-[10.5px] text-stone-400 dark:text-stone-500 mt-1.5 truncate">
                          Contains: {item.allergensJson.join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 sm:pt-3 sm:border-t sm:border-stone-100 dark:sm:border-stone-800/80">
                      <div className="min-w-0">
                        {(() => {
                          const cardPricing = resolveDishCardPricing(
                            price,
                            item.variantsJson,
                            item.offerPriceInr
                          );
                          return (
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              {cardPricing.hasOffer && cardPricing.originalDisplay && (
                                <span className="font-mono-num text-xs text-stone-400 line-through">
                                  {cardPricing.originalDisplay}
                                </span>
                              )}
                              <span
                                className={`font-mono-num text-[15px] sm:text-base font-extrabold ${
                                  cardPricing.hasOffer
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-[#0D1B2A] dark:text-stone-100'
                                }`}
                              >
                                {cardPricing.sellingDisplay}
                              </span>
                              {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                  {cardPricing.maxDiscountPercent}% OFF
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {hasCustomOptions && available && (
                          <div className="hidden sm:block text-[10px] font-medium text-stone-400 leading-tight">
                            {(item.variantsJson || []).length > 0
                              ? `${item.variantsJson.length} ${
                                  item.variantsJson.length === 1 ? 'option' : 'options'
                                }`
                              : 'Customizable'}
                          </div>
                        )}
                      </div>

                      {/* Desktop Add / Stepper Button */}
                      <div className="hidden sm:block">
                        {!available ? (
                          <span className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-500 text-xs font-semibold capitalize">
                            {item.availabilityStatus.replace(/_/g, ' ')}
                          </span>
                        ) : qtyInCart > 0 && !hasCustomOptions ? (
                          <div
                            className="inline-flex items-center rounded-xl border overflow-hidden"
                            style={{
                              borderColor: `${accent}55`,
                              backgroundColor: `${accent}12`,
                            }}
                          >
                            <button
                              type="button"
                              aria-label={`Decrease ${item.name} quantity`}
                              onClick={() => decrementItemFromCard(item.id)}
                              className="w-9 h-9 flex items-center justify-center transition-colors"
                              style={{ color: accent }}
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className="font-mono-num text-xs font-bold min-w-[22px] text-center"
                              style={{ color: accent }}
                            >
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${item.name} quantity`}
                              onClick={() => addItemDirect(item)}
                              className="w-9 h-9 flex items-center justify-center transition-colors"
                              style={{ color: accent }}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Add ${item.name} to order`}
                            onClick={() => addItemDirect(item)}
                            className="inline-flex items-center justify-center gap-1 min-h-[38px] px-4 rounded-xl hover:brightness-110 active:scale-[0.98] text-xs font-semibold transition-all whitespace-nowrap shadow-xs"
                            style={{ backgroundColor: accent, color: accentText }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{qtyInCart > 0 ? `Add (${qtyInCart})` : 'Add'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Bottom Order Bar (Safe-area padded for Android/iOS nav bars) */}
      {cartCount > 0 && !cartOpen && !accountModalOpen && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] inset-x-3.5 max-w-xl mx-auto z-40">
          <button
            type="button"
            onClick={() => {
              setGoogleAuthError('');
              setCartOpen(true);
            }}
            className="w-full h-[56px] px-4 sm:px-5 rounded-2xl bg-[#0D1B2A] hover:bg-[#15283d] text-white shadow-[0_16px_38px_-10px_rgba(13,27,42,0.55)] border border-white/10 flex items-center justify-between gap-3 text-sm font-semibold active:scale-[0.985] transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="font-mono-num px-2 py-0.5 rounded-lg text-xs font-bold shrink-0"
                style={{ backgroundColor: accent, color: accentText }}
              >
                {cartCount}
              </span>
              <div className="min-w-0 text-left leading-tight">
                <div className="text-xs sm:text-sm font-bold truncate">
                  {cartCount === 1 ? '1 item' : `${cartCount} items`} ·{' '}
                  {effectiveTableNumber
                    ? `Table ${effectiveTableNumber}`
                    : effectiveZoneName || 'Enter Table No.'}
                </div>
                <div className="text-[10.5px] text-stone-300 dark:text-amber-100 font-normal">
                  Tap to review &amp; confirm
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 font-mono-num text-sm font-bold shrink-0 bg-white/10 px-2.5 py-1 rounded-xl">
              <span>{formatInr(pricing.totalInr)}</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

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
                Add to Table Order · {formatInr(liveOrderPrice)}
              </button>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Cart & Google-Only Verified Checkout Modal */}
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
        onOpenHistory={() => {
          setAccountModalView('orders');
          setAccountModalOpen(true);
        }}
        historyCount={historyCount}
      />

      {/* Reusable Online Payment Gateway Popup (Preview Mode until live keys are connected) */}
      <PaymentPreviewModal
        open={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          if (cart.length === 0) {
            setCartOpen(false);
          }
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

      {/* Account Details, Profile Editor, Order History, Complaints & Privacy Modal */}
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
          menuSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onReorder={handleReorderPastOrder}
      />

      {/* Indian Rupee (₹) Account Wallet Balance Modal */}
      <QrWalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        restaurantName={data.tenant.name}
        isGoogleSignedIn={isGoogleSignedIn}
        historyLoading={historyLoading}
        historyData={historyData}
        cartCount={cartCount}
        cartTotalInr={pricing.totalInr}
        googleSigningIn={googleSigningIn}
        onGoogleSignIn={handleGoogleSignIn}
        onOpenCart={() => {
          setGoogleAuthError('');
          setCartOpen(true);
        }}
        onOpenOrderHistory={() => {
          setAccountModalView('orders');
          setAccountModalOpen(true);
        }}
      />
    </div>
  );
}
