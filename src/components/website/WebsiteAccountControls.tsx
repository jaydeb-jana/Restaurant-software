import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { IndianRupee, User } from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { formatInr } from '../../lib/restaurant-engine';
import {
  formatCompactRupeeBalance,
  isGoogleSignedInCustomer,
  type CustomerComplaintCategory,
} from '../../lib/qr-customer-auth';
import {
  buildRestaurantWebsitePath,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
} from '../../lib/restaurant-website';
import { useAppStore } from '../../store/useAppStore';
import {
  QrAccountModal,
  QrWalletModal,
  type QrAccountModalView,
  type QrCustomerHistoryResponse,
} from '../qr/QrCustomerModals';

interface WebsiteAccountControlsProps {
  restaurant: PublicRestaurantSitePayload['restaurant'];
  overDarkHero: boolean;
}

/**
 * Shared Customer Wallet Balance (₹) & Profile Account controls for the
 * 6-Page Restaurant Website top bar — mirrors the Digital QR Menu header
 * with real-time Socket.IO balance updates and full Google account/wallet modals.
 */
export function WebsiteAccountControls({
  restaurant,
  overDarkHero,
}: WebsiteAccountControlsProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const firebaseUser = useAppStore((s) => s.firebaseUser);
  const setFirebaseUser = useAppStore((s) => s.setFirebaseUser);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalView, setAccountModalView] = useState<QrAccountModalView>('account');
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState('');

  const isGoogleSignedIn = isGoogleSignedInCustomer(firebaseUser);
  const customerScopeToken = restaurant.primaryQrToken || `site:${restaurant.slug}`;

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
    queryKey: ['qr-customer-history', customerScopeToken, firebaseUser?.uid],
    enabled: Boolean(restaurant.id && isGoogleSignedIn && firebaseUser?.uid),
    queryFn: async () => {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(
        `/api/qr/${encodeURIComponent(customerScopeToken)}/customer-history`,
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Could not load account balance and history');
      }
      return res.json();
    },
  });

  // Live Socket.IO listener so wallet credits/debits from POS/CRM reflect immediately
  useEffect(() => {
    if (!restaurant.id || !isGoogleSignedIn) return;
    const sock = io({ path: '/socket.io' });
    sock.emit('join:tenant', restaurant.id);

    const refreshCustomer = () => {
      queryClient.invalidateQueries({
        queryKey: ['qr-customer-history', customerScopeToken],
      });
    };

    sock.on('customer:wallet_updated', refreshCustomer);
    sock.on('order:updated', refreshCustomer);

    return () => {
      sock.disconnect();
    };
  }, [restaurant.id, isGoogleSignedIn, customerScopeToken, queryClient]);

  async function handleGoogleSignIn() {
    setGoogleAuthError('');
    setGoogleSigningIn(true);
    try {
      googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();

      let existingRole = 'customer';
      let existingTenantId = restaurant.id || 1;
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

      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', customerScopeToken] });
      addToast({
        type: 'success',
        title: `Welcome, ${result.user.displayName || result.user.email}`,
        description: 'Your wallet balance, profile, and dining history are connected.',
      });
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setGoogleAuthError(
          'Google sign-in was closed. Please tap Continue with Google to select your Gmail account.'
        );
      } else if (code === 'auth/popup-blocked') {
        setGoogleAuthError(
          'Popup was blocked by your browser. Please allow popups and tap Continue with Google again.'
        );
      } else {
        setGoogleAuthError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setGoogleSigningIn(false);
    }
  }

  async function handleSignOut() {
    try {
      await signOut(auth);
    } catch {
      // ignore signOut errors
    }
    setFirebaseUser(null);
    setAccountModalOpen(false);
    setWalletModalOpen(false);
    queryClient.removeQueries({ queryKey: ['qr-customer-history'] });
    addToast({ type: 'info', title: 'Logged out of Google account' });
  }

  async function handleSaveProfile(payload: {
    fullName: string;
    phone: string;
    avatarUrl?: string;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(
        `/api/qr/${encodeURIComponent(customerScopeToken)}/customer-profile`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast({
          type: 'error',
          title: 'Could not update profile',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', customerScopeToken] });
      addToast({ type: 'success', title: 'Account profile updated' });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not update profile' });
      return false;
    }
  }

  async function handleSubmitComplaint(payload: {
    category: CustomerComplaintCategory;
    subject: string;
    description: string;
    orderId: number | null;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(`/api/qr/${encodeURIComponent(customerScopeToken)}/complaints`, {
        method: 'POST',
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
          title: 'Could not submit complaint',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      queryClient.invalidateQueries({ queryKey: ['qr-customer-history', customerScopeToken] });
      addToast({
        type: 'success',
        title: 'Complaint sent to restaurant management',
      });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not submit complaint' });
      return false;
    }
  }

  async function handleDeleteAccount(payload: {
    understandDataLoss: boolean;
    grantPermission: boolean;
    confirmText: string;
  }): Promise<boolean> {
    try {
      const idToken = await getFreshGoogleIdToken();
      const res = await fetch(
        `/api/qr/${encodeURIComponent(customerScopeToken)}/customer-account`,
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast({
          type: 'error',
          title: 'Could not delete account',
          description: body.error || 'Please try again.',
        });
        return false;
      }
      try {
        await signOut(auth);
      } catch {
        // ignore
      }
      setFirebaseUser(null);
      setAccountModalOpen(false);
      queryClient.removeQueries({ queryKey: ['qr-customer-history'] });
      addToast({ type: 'info', title: 'Your account has been permanently deleted' });
      return true;
    } catch {
      addToast({ type: 'error', title: 'Could not delete account' });
      return false;
    }
  }

  function handleOpenOrderingMenu() {
    setWalletModalOpen(false);
    setAccountModalOpen(false);
    if (restaurant.primaryQrToken) {
      navigate(`/qr/${encodeURIComponent(restaurant.primaryQrToken)}`);
    } else {
      navigate(buildRestaurantWebsitePath(restaurant.slug, 'menu'));
    }
  }

  function handleBrowseWebsiteMenu() {
    setAccountModalOpen(false);
    navigate(buildRestaurantWebsitePath(restaurant.slug, 'menu'));
  }

  const walletBalanceInr = isGoogleSignedIn
    ? Number(historyData?.customer?.walletBalanceInr || 0)
    : 0;
  const effectiveCustomerAvatar =
    historyData?.customer?.avatarUrl || firebaseUser?.photoURL || '';
  const effectiveCustomerName =
    historyData?.customer?.fullName || firebaseUser?.displayName || 'Guest';

  const accent = sanitizeBrandHex(restaurant.brandColor);
  const wrapperSurfaceClass = overDarkHero
    ? 'border-white/25 bg-white/10 text-white backdrop-blur-xs'
    : 'border-stone-200/90 bg-white text-stone-900 shadow-[0_1px_2px_rgba(20,18,16,0.04)]';
  const itemHoverClass = overDarkHero ? 'hover:bg-white/15' : 'hover:bg-stone-50';
  const dividerClass = overDarkHero ? 'bg-white/25' : 'bg-stone-200';

  return (
    <>
      <div
        className={`inline-flex items-center h-9 sm:h-10 rounded-xl border overflow-hidden shrink-0 ${wrapperSurfaceClass}`}
      >
        {/* Indian Rupee (₹) Wallet Balance segment */}
        <button
          type="button"
          onClick={() => setWalletModalOpen(true)}
          aria-label={`Account wallet balance ${formatInr(walletBalanceInr)}`}
          data-testid="website-wallet-balance-btn"
          className={`inline-flex items-center justify-center gap-0.5 h-full px-2.5 bg-transparent text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${itemHoverClass}`}
        >
          <IndianRupee
            className={`w-3.5 h-3.5 shrink-0 ${overDarkHero ? 'text-amber-300' : ''}`}
            style={overDarkHero ? undefined : { color: accent }}
          />
          <span className="font-mono-num">{formatCompactRupeeBalance(walletBalanceInr)}</span>
        </button>

        <span aria-hidden="true" className={`w-px h-4 shrink-0 ${dividerClass}`} />

        {/* Customer Profile / Account Icon segment */}
        <button
          type="button"
          onClick={() => {
            setGoogleAuthError('');
            setAccountModalView('account');
            setAccountModalOpen(true);
          }}
          aria-label={
            isGoogleSignedIn
              ? 'Open customer profile and account details'
              : 'Sign in or open customer profile'
          }
          data-testid={isGoogleSignedIn ? 'website-account-btn' : 'website-profile-btn'}
          className={`inline-flex items-center justify-center gap-1.5 h-full px-2.5 xl:px-3 bg-transparent text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${itemHoverClass}`}
        >
          {isGoogleSignedIn && effectiveCustomerAvatar ? (
            <img
              src={effectiveCustomerAvatar}
              alt={effectiveCustomerName}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-full object-cover shrink-0 ring-1 ring-stone-200/80"
            />
          ) : (
            <User
              className={`w-4 h-4 shrink-0 ${overDarkHero ? 'text-white' : ''}`}
              style={overDarkHero ? undefined : { color: accent }}
            />
          )}
          <span className="hidden xl:inline">Account</span>
        </button>
      </div>

      {/* Shared Customer Account, Profile, Order History & Complaints Modal */}
      <QrAccountModal
        open={accountModalOpen}
        view={accountModalView}
        onChangeView={setAccountModalView}
        onClose={() => setAccountModalOpen(false)}
        restaurantName={restaurant.name}
        cartCount={0}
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
        onSignOut={handleSignOut}
        historyLoading={historyLoading}
        historyData={historyData}
        onSaveProfile={handleSaveProfile}
        onSubmitComplaint={handleSubmitComplaint}
        onDeleteAccount={handleDeleteAccount}
        onOpenCart={handleOpenOrderingMenu}
        onBrowseMenu={handleBrowseWebsiteMenu}
        onReorder={handleOpenOrderingMenu}
      />

      {/* Shared Indian Rupee (₹) Wallet Balance & Ledger Modal */}
      <QrWalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        restaurantName={restaurant.name}
        isGoogleSignedIn={isGoogleSignedIn}
        historyLoading={historyLoading}
        historyData={historyData}
        cartCount={0}
        cartTotalInr={0}
        googleSigningIn={googleSigningIn}
        onGoogleSignIn={handleGoogleSignIn}
        onOpenCart={handleOpenOrderingMenu}
        onOpenOrderHistory={() => {
          setWalletModalOpen(false);
          setAccountModalView('orders');
          setAccountModalOpen(true);
        }}
      />
    </>
  );
}
