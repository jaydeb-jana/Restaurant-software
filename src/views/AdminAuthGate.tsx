import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithPopup, signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { Shield, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';

interface AdminAuthStatus {
  envPasscodeConfigured: boolean;
  hasAdminPassword: boolean;
  needsSetup: boolean;
  primaryEmailHint: string;
}

export function AdminAuthGate({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setFirebaseUser, addToast } = useAppStore();

  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/admin-auth/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AdminAuthStatus | null) => {
        if (!active) return;
        if (data) {
          setStatus(data);
          setEmail((prev) => prev || data.primaryEmailHint || '');
        }
        setLoadingStatus(false);
      })
      .catch(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function completeAdminLogin(user: {
    uid: string;
    email: string;
    fullName: string;
    avatarUrl?: string;
    role: string;
    tenantId: number;
    authProvider: 'google' | 'password';
  }) {
    setFirebaseUser({
      uid: user.uid,
      email: user.email,
      displayName: user.fullName,
      photoURL: user.avatarUrl || '',
      idToken: '', // Cookie carries verified HMAC session securely
      authProvider: user.authProvider,
      role: user.role,
      tenantId: user.tenantId,
    });
    queryClient.clear();
    addToast({ type: 'success', title: 'Signed in to Admin Console' });
    if (onAuthenticated) {
      onAuthenticated();
    } else {
      navigate('/admin', { replace: true });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const isSetup = Boolean(status?.needsSetup);
    if (!email.trim()) {
      setError('Enter your admin email address.');
      return;
    }
    if (isSetup && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (isSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/admin-auth/setup' : '/api/admin-auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(
          isSetup ? { email: email.trim(), password, confirmPassword } : { email: email.trim(), password }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        setError(data?.error || 'Unable to sign in.');
        return;
      }
      await signOut(auth).catch(() => {});
      completeAdminLogin(data.user);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleAdminSignIn() {
    if (googleLoading) return;
    setError('');
    setGoogleLoading(true);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();
      const res = await fetch('/api/admin-auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        setError(data?.error || 'This Google account does not have Admin access.');
        return;
      }
      completeAdminLogin(data.user);
    } catch {
      setError('Google sign-in was cancelled or failed.');
    } finally {
      setGoogleLoading(false);
    }
  }

  const isSetup = Boolean(status?.needsSetup);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7] dark:bg-[#0B1120] px-4 py-10 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-[380px] space-y-6">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </span>
            <span className="text-sm font-bold tracking-tight">RestoCraft Admin</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5 shadow-xs">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {loadingStatus
                ? 'Loading...'
                : isSetup
                ? 'Set Admin Password'
                : 'Sign in to Admin'}
            </h1>
            {!loadingStatus && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isSetup
                  ? 'First-time setup. Choose a password for your admin account.'
                  : 'Authorized platform administrators only.'}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
            >
              {error}
            </div>
          )}

          {!loadingStatus && (
            <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="help.ecomart01@gmail.com"
                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  {isSetup ? 'New Password (min 8 chars)' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-10 pl-3 pr-10 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div>
                  <label
                    htmlFor="admin-confirm-password"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-500/20 focus:border-slate-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white disabled:opacity-60 text-white dark:text-slate-900 text-sm font-semibold transition-colors"
              >
                {submitting
                  ? isSetup
                    ? 'Saving...'
                    : 'Signing in...'
                  : isSetup
                  ? 'Save & Open Admin'
                  : 'Sign In'}
              </button>
            </form>
          )}

          {!loadingStatus && (
            <>
              <div className="relative flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                <span className="text-[11px] text-slate-400">or</span>
                <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={googleLoading}
                onClick={handleGoogleAdminSignIn}
                className="w-full h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-60"
              >
                {googleLoading ? 'Connecting...' : 'Continue with Google'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
