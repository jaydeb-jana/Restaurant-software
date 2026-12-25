import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  Star,
  UserPlus,
  UtensilsCrossed,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';
import { ModalDialog, DishImage } from '../components/ui/Primitives';
import { CustomSelect } from '../components/ui/CustomSelect';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';
import { getCustomerDeviceHeaders } from '../lib/device-info';

interface PublicRestaurant {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  coverImageUrl: string;
  businessHours: string;
  address: string;
  loyaltyPointsPer100Inr: number;
  sampleQrToken: string | null;
  branches: Array<{
    id: number;
    name: string;
    city: string;
    address: string;
    openingHours: string;
    qrToken: string | null;
  }>;
}

interface CustomerDashboardPayload {
  profile: {
    fullName: string;
    email: string;
    phone: string;
    loyaltyPoints: number;
    membershipTier: string;
  };
  orders: Array<{
    id: number;
    orderNumber: string;
    orderType: string;
    status: string;
    totalInr: number;
    createdAt: string;
  }>;
  reservations: Array<{
    id: number;
    reservationDate: string;
    startTime: string;
    guestCount: number;
    status: string;
    specialRequests: string;
  }>;
}

export function CustomerPortalView() {
  const queryClient = useQueryClient();
  const { firebaseUser, setFirebaseUser, addToast } = useAppStore();

  const isCustomerSignedIn = Boolean(firebaseUser && firebaseUser.role === 'customer');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Customer Auth Fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Quick QR Code jump
  const [qrInput, setQrInput] = useState('');

  // Table Booking Modal
  const [bookingRestaurant, setBookingRestaurant] = useState<PublicRestaurant | null>(null);
  const [bookingBranchId, setBookingBranchId] = useState<number>(0);
  const [guestName, setGuestName] = useState(firebaseUser?.displayName || '');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState(firebaseUser?.email || '');
  const [guestCount, setGuestCount] = useState('2');
  const [bookingDate, setBookingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookingTime, setBookingTime] = useState('19:30');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);

  const { data: dirData } = useQuery<{ restaurants: PublicRestaurant[] }>({
    queryKey: ['customer-restaurants'],
    queryFn: async () => {
      const res = await fetch('/api/customer/restaurants');
      if (!res.ok) throw new Error('Unable to load restaurants');
      return res.json();
    },
  });

  const { data: myActivity } = useQuery<CustomerDashboardPayload>({
    queryKey: ['customer-me', firebaseUser?.uid],
    enabled: isCustomerSignedIn,
    queryFn: async () => {
      const headers: Record<string, string> = {};
      if (firebaseUser?.idToken) {
        headers.Authorization = `Bearer ${firebaseUser.idToken}`;
      }
      const res = await fetch('/api/customer/me', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) throw new Error('Unable to load customer activity');
      return res.json();
    },
  });

  const restaurants = dirData?.restaurants || [];

  async function handleCustomerAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = authMode === 'register' ? '/api/customer/register' : '/api/customer/login';
      const body =
        authMode === 'register'
          ? { fullName, phone, email, password }
          : { email, password };

      const deviceHeaders = await getCustomerDeviceHeaders();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...deviceHeaders },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to authenticate.');
      }

      setFirebaseUser({
        uid: data.user.uid,
        email: data.user.email,
        displayName: data.user.fullName,
        photoURL: data.user.avatarUrl || '',
        idToken: data.token,
        authProvider: 'password',
        role: 'customer',
        tenantId: 0,
      });

      setGuestName(data.user.fullName);
      setGuestEmail(data.user.email);
      if (data.user.phone) setGuestPhone(data.user.phone);

      setAuthModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customer-me'] });
      addToast({
        type: 'success',
        title:
          authMode === 'register'
            ? `Welcome to RestoCraft Dining, ${data.user.fullName}`
            : `Signed in as ${data.user.fullName}`,
        description: authMode === 'register' ? 'Your dining account is ready.' : data.user.email,
      });
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleCustomerSignOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      await signOut(auth);
    } catch {
      // ignore cleanup errors
    }
    setFirebaseUser(null);
    queryClient.clear();
    addToast({ type: 'info', title: 'Signed out of Customer Portal' });
  }

  function openBookingModal(rest: PublicRestaurant) {
    setBookingRestaurant(rest);
    setBookingBranchId(rest.branches[0]?.id || 0);
    setGuestName(myActivity?.profile.fullName || firebaseUser?.displayName || '');
    setGuestPhone(myActivity?.profile.phone || '');
    setGuestEmail(myActivity?.profile.email || firebaseUser?.email || '');
  }

  async function handleBookTable(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingRestaurant || !bookingBranchId) return;
    setBookingLoading(true);
    try {
      const deviceHeaders = await getCustomerDeviceHeaders();
      const res = await fetch('/api/customer/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...deviceHeaders },
        body: JSON.stringify({
          tenantId: bookingRestaurant.id,
          branchId: bookingBranchId,
          customerName: guestName,
          customerPhone: guestPhone,
          customerEmail: guestEmail,
          guestCount: Number(guestCount),
          reservationDate: bookingDate,
          startTime: bookingTime,
          specialRequests: bookingNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not confirm booking.');

      setBookingRestaurant(null);
      setBookingNotes('');
      queryClient.invalidateQueries({ queryKey: ['customer-me'] });
      addToast({
        type: 'success',
        title:
          data.reservation.status === 'confirmed'
            ? `Table ${data.assignedTableNumber || ''} Confirmed`
            : 'Added to Restaurant Waitlist',
        description: `${bookingRestaurant.name} · ${bookingDate} at ${bookingTime}`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Reservation notice',
        description: err instanceof Error ? err.message : 'Booking failed.',
      });
    } finally {
      setBookingLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100">
      {/* Dedicated Customer Header (Completely Separate from Restaurant Owner OS) */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-sm border-b border-stone-200 dark:border-stone-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 dark:hover:text-stone-100 dark:hover:bg-stone-800 transition-colors"
              aria-label="Back to RestoCraft Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="flex items-center gap-2.5 min-w-0">
              <RestoCraftLogo variant="icon" size="sm" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm sm:text-lg leading-tight whitespace-nowrap">
                  RestoCraft<span className="hidden sm:inline"> Dining</span>
                </div>
                <div className="hidden sm:block text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  Customer Portal · Menus, Table Bookings & Rewards
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link
              to="/login"
              className="hidden md:inline-flex text-xs font-medium text-stone-500 hover:text-stone-900 dark:hover:text-stone-200"
            >
              Restaurant Owner Login →
            </Link>

            {isCustomerSignedIn ? (
              <div className="flex items-center gap-2">
                <div className="text-right hidden sm:block leading-tight">
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    {firebaseUser?.displayName}
                  </div>
                  <div className="text-[11px] text-stone-500">{firebaseUser?.email}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCustomerSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError('');
                    setAuthModalOpen(true);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
                >
                  <span className="hidden sm:inline">Customer </span>Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthError('');
                    setAuthModalOpen(true);
                  }}
                  className="px-3 sm:px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Join Rewards
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Customer Hero & Table QR Code Entry */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="lg:col-span-6 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Dedicated Guest Experience
            </div>
            <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#0D1B2A] dark:text-stone-50">
              Browse partner restaurants, order from your table, and track live orders.
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
              This portal is strictly for dining guests. Restaurant owners and staff use the separate Business Portal.
            </p>

            <div className="space-y-3 bg-[#F8F7F4] dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 rounded-xl p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                <QrCode className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>Have a Table QR Code?</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <input
                  type="text"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="e.g., SE-BLR-T1-A9X2"
                  className="flex-1 h-10 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3 py-2 text-xs font-mono-num"
                />
                <Link
                  to={`/qr/${encodeURIComponent(qrInput.trim() || 'SE-BLR-T1-A9X2')}`}
                  className="h-10 inline-flex items-center justify-center px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Open Menu
                </Link>
              </div>
              <p className="text-[11px] text-stone-500">
                Leave blank and click Open Menu to try Table T1 at Spice &amp; Ember Kitchen.
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-900">
              <img
                src="/src/assets/images/restocraft_qr_standee_1797521906282.jpg"
                alt="RestoCraft matte white Table 04 QR standee beside smartphone menu"
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
            </div>
          </div>
        </section>

        {/* 3-Step Guest Dining Flow */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              step: '01',
              title: 'Scan Any Table or Area QR',
              detail: 'Browse full dietary menus, portions, and chef modifiers straight in your browser.',
            },
            {
              step: '02',
              title: 'Live Prep & Clean Table Button',
              detail: 'Watch live kitchen status updates and notify floor waiters to clean your table in one tap.',
            },
            {
              step: '03',
              title: 'Wallet & Order History',
              detail: 'Keep all your past dining orders, reservations, and wallet balance in one place.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181F26] p-5 space-y-1.5"
            >
              <div className="font-mono-num text-xs font-bold text-amber-800 dark:text-amber-400">
                {item.step} · Guest Feature
              </div>
              <div className="text-sm font-bold text-[#0D1B2A] dark:text-stone-100">
                {item.title}
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </section>

        {/* Signed-In Customer Loyalty, Orders & Reservations */}
        {isCustomerSignedIn && myActivity && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-stone-500">
                  Guest Account
                </span>
                <Star className="w-4 h-4 text-amber-600" />
              </div>
              <div className="font-mono-num text-2xl font-bold text-stone-900 dark:text-stone-100">
                {myActivity.orders.length} Orders
              </div>
              <div className="text-xs text-stone-500 truncate">
                {myActivity.profile.email}
              </div>
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold">My Recent Orders ({myActivity.orders.length})</h2>
              {myActivity.orders.length === 0 ? (
                <p className="text-xs text-stone-500">
                  No orders yet. Pick any restaurant below to place your first QR order.
                </p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                  {myActivity.orders.slice(0, 4).map((o) => (
                    <div key={o.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono-num font-semibold">{o.orderNumber}</div>
                        <div className="text-stone-500 capitalize">{o.status.replace(/_/g, ' ')}</div>
                      </div>
                      <div className="font-mono-num font-semibold">₹{o.totalInr}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold">
                My Table Bookings ({myActivity.reservations.length})
              </h2>
              {myActivity.reservations.length === 0 ? (
                <p className="text-xs text-stone-500">
                  No upcoming table reservations. Reserve a table below.
                </p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800 text-xs">
                  {myActivity.reservations.slice(0, 4).map((r) => (
                    <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono-num font-semibold">
                          {r.reservationDate} · {r.startTime}
                        </div>
                        <div className="text-stone-500">{r.guestCount} guests</div>
                      </div>
                      <span className="capitalize font-medium text-emerald-700 dark:text-emerald-400">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Partner Restaurants Directory */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold">Partner Restaurants</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Live menus, instant table QR ordering, and real-time seat availability
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {restaurants.map((rest) => (
              <article
                key={rest.id}
                className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden flex flex-col"
              >
                <DishImage src={rest.coverImageUrl} alt={rest.name} className="w-full h-44" />
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      {rest.name}
                    </h3>
                    <p className="text-xs text-stone-600 dark:text-stone-400">{rest.tagline}</p>
                    <div className="pt-2 space-y-1 text-xs text-stone-500">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {rest.branches.length > 0
                            ? rest.branches.map((b) => b.city).join(' · ')
                            : rest.address}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{rest.businessHours}</span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    {rest.sampleQrToken ? (
                      <Link
                        to={`/qr/${rest.sampleQrToken}`}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors"
                      >
                        <UtensilsCrossed className="w-3.5 h-3.5" />
                        <span>Order Now</span>
                      </Link>
                    ) : (
                      <span className="inline-flex items-center justify-center py-2 px-3 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-400 text-xs">
                        Menu Soon
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={rest.branches.length === 0}
                      onClick={() => openBookingModal(rest)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-45 transition-colors"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Book Table</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      {/* Customer Sign In / Sign Up Modal (Strictly for Dining Guests) */}
      <ModalDialog
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title={authMode === 'register' ? 'Create Customer Dining Account' : 'Customer Sign In'}
        subtitle="For dining guests only. Track live orders, bookings, and wallet history."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-stone-100 dark:bg-stone-800">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-1.5 rounded-md text-xs font-semibold ${
                authMode === 'login'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-500'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
              }}
              className={`py-1.5 rounded-md text-xs font-semibold ${
                authMode === 'register'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-500'
              }`}
            >
              New Customer
            </button>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          <form onSubmit={handleCustomerAuthSubmit} className="space-y-3">
            {authMode === 'register' && (
              <>
                <div>
                  <label htmlFor="cust-name" className="block text-xs font-medium mb-1">
                    Your Full Name
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Rahul Verma"
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="cust-phone" className="block text-xs font-medium mb-1">
                    WhatsApp Number
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    required
                    minLength={7}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="cust-email" className="block text-xs font-medium mb-1">
                Email Address
              </label>
              <input
                id="cust-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guest@example.com"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="cust-password" className="block text-xs font-medium mb-1">
                Password
              </label>
              <input
                id="cust-password"
                type="password"
                required
                minLength={authMode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={authMode === 'register' ? 'Minimum 8 characters' : 'Your password'}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              {authMode === 'register' ? (
                <UserPlus className="w-3.5 h-3.5" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              <span>
                {authLoading
                  ? 'Please wait...'
                  : authMode === 'register'
                  ? 'Create Customer Account'
                  : 'Sign In to Customer Portal'}
              </span>
            </button>
          </form>
        </div>
      </ModalDialog>

      {/* Book a Table Modal */}
      <ModalDialog
        open={Boolean(bookingRestaurant)}
        onClose={() => setBookingRestaurant(null)}
        title={`Reserve a Table · ${bookingRestaurant?.name || ''}`}
        subtitle="Real-time table availability with automatic overlap prevention."
      >
        {bookingRestaurant && (
          <form onSubmit={handleBookTable} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium mb-1">Select Outlet</label>
              <CustomSelect
                ariaLabel="Select Outlet"
                value={String(bookingBranchId)}
                onChange={(val) => setBookingBranchId(Number(val))}
                triggerClassName="border-stone-300 dark:border-stone-700"
                options={bookingRestaurant.branches.map((b) => ({
                  value: String(b.id),
                  label: `${b.name} (${b.city})`,
                }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Phone</label>
                <input
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Time</label>
                <input
                  type="time"
                  required
                  value={bookingTime}
                  onChange={(e) => setBookingTime(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Special Requests</label>
              <input
                type="text"
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Window seating, birthday dessert, high chair..."
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookingRestaurant(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bookingLoading}
                className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {bookingLoading ? 'Checking tables...' : 'Confirm Reservation'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
