import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithPopup } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LogIn, UserPlus, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';

export function AuthView({ initialMode = 'login' }: { initialMode?: 'login' | 'register' }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { setFirebaseUser, addToast } = useAppStore();

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const selectedPlanCode = searchParams.get('plan') || undefined;

  async function handleGoogleAuth() {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();

      // Verify with server & retrieve resolved tenant/role
      const sessionRes = await fetch('/api/auth/session', {
        headers: { Authorization: `Bearer ${idToken}` },
        credentials: 'include',
      });
      const sessionData = await sessionRes.json();

      setFirebaseUser({
        uid: result.user.uid,
        email: result.user.email || '',
        displayName: result.user.displayName || result.user.email || 'User',
        photoURL: result.user.photoURL || '',
        idToken,
        authProvider: 'google',
        role: sessionData?.user?.role || 'owner',
        tenantId: sessionData?.user?.tenantId || 1,
      });

      queryClient.clear();
      addToast({
        type: 'success',
        title: `Signed in as ${result.user.displayName || result.user.email}`,
        description: result.user.email || undefined,
      });
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      setErrorMsg(message);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { fullName, restaurantName, city, email, password, planCode: selectedPlanCode }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Authentication failed.');
      }

      setFirebaseUser({
        uid: body.user.uid,
        email: body.user.email,
        displayName: body.user.fullName,
        photoURL: body.user.avatarUrl || '',
        idToken: body.token,
        authProvider: 'password',
        role: body.user.role,
        tenantId: body.user.tenantId,
      });

      queryClient.clear();
      addToast({
        type: 'success',
        title:
          mode === 'register'
            ? `Workspace created for ${restaurantName}`
            : `Welcome back, ${body.user.fullName}`,
        description: body.user.email,
      });
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Visual Column (Desktop) */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-stone-900 text-white flex-col justify-between p-10 overflow-hidden">
        <img
          src="/src/assets/images/hero_restaurant_interior_1796816384229.jpg"
          alt="RestoCraft Restaurant Interior"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/60 to-stone-950/40" />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" aria-label="RestoCraft Home" className="inline-flex items-center">
            <RestoCraftLogo variant="full" size="md" onDarkSurface />
          </Link>
        </div>

        <div className="relative z-10 space-y-4 max-w-md">
          <h2 className="font-display text-3xl font-bold leading-tight">
            Your entire restaurant floor, kitchen, and books in one place.
          </h2>
          <p className="text-sm text-stone-300 leading-relaxed">
            Every restaurant workspace is strictly tenant-isolated in PostgreSQL with verified authentication, live Socket.IO station updates, and granular role access.
          </p>
          <div className="flex items-center gap-2 text-xs text-stone-300 pt-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Verified Google OAuth & salted scrypt credential security</span>
          </div>
        </div>
      </div>

      {/* Right Focused Authentication Card */}
      <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>

        <div className="w-full max-w-md mx-auto my-8 space-y-6">
          <div className="lg:hidden pb-1">
            <Link to="/" aria-label="RestoCraft Home" className="inline-flex items-center">
              <RestoCraftLogo variant="full" size="md" />
            </Link>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
              Restaurant Owner & Staff Portal
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {mode === 'login' ? 'Sign in to your restaurant' : 'Register your restaurant'}
            </h1>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {mode === 'login'
                ? 'For restaurant owners, managers, chefs, waiters, cashiers, and Super Admins.'
                : 'Launch your dedicated restaurant workspace with a 14-day free trial.'}
            </p>
          </div>

          {/* Mode Switch */}
          <div className="grid grid-cols-2 p-1 rounded-lg bg-stone-200/70 dark:bg-stone-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Owner & Staff Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Register Restaurant
            </button>
          </div>

          {/* Google Sign-In Primary Action */}
          <button
            type="button"
            disabled={googleLoading || loading}
            onClick={handleGoogleAuth}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-semibold text-stone-900 dark:text-stone-100 transition-colors disabled:opacity-50"
          >
            <LogIn className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>{googleLoading ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
          </button>

          <div className="relative flex items-center">
            <div className="flex-1 border-t border-stone-200 dark:border-stone-800" />
            <span className="px-3 text-xs text-stone-400">or with email & password</span>
            <div className="flex-1 border-t border-stone-200 dark:border-stone-800" />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Ananya Sharma"
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="auth-restaurant" className="block text-xs font-medium mb-1">
                      Restaurant Name
                    </label>
                    <input
                      id="auth-restaurant"
                      type="text"
                      required
                      minLength={2}
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="e.g., Saffron Courtyard"
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-city" className="block text-xs font-medium mb-1">
                      City
                    </label>
                    <input
                      id="auth-city"
                      type="text"
                      required
                      minLength={2}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Bengaluru"
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium mb-1">
                Work Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@restaurant.com"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] px-3.5 py-2.5 text-sm focus:outline-none focus:border-amber-700"
              />
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {mode === 'register' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? mode === 'register'
                    ? 'Creating workspace...'
                    : 'Signing in...'
                  : mode === 'register'
                  ? 'Create Restaurant Account'
                  : 'Sign In'}
              </span>
            </button>
          </form>
        </div>

        <div className="text-center text-xs text-stone-500 dark:text-stone-400">
          Are you a dining customer?{' '}
          <Link to="/customer" className="font-semibold text-amber-700 dark:text-amber-400 hover:underline">
            Go to the separate Customer Portal →
          </Link>
        </div>
      </div>
    </div>
  );
}
