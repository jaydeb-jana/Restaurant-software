import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { auth } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';
import { AdminBrandLogo } from '../components/admin/AdminBrandLogo';
import adminHeroImage from '../assets/images/site_craft_lounge_1797009773505.jpg';

interface AdminAuthStatus {
  envPasscodeConfigured: boolean;
  hasAdminPassword: boolean;
  needsSetup: boolean;
  primaryEmailHint: string;
}

export function AdminAuthGate({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setFirebaseUser, setActiveTenantId, addToast } = useAppStore();

  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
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
    if (user.tenantId) {
      setActiveTenantId(user.tenantId);
    }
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
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'bootstrap' });
    void queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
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

  const isSetup = Boolean(status?.needsSetup);

  return (
    <div className="min-h-[100dvh] grid grid-cols-1 lg:grid-cols-12 bg-[#F5F6F8] dark:bg-[#080C12] text-slate-900 dark:text-slate-100 relative overflow-x-clip">
      {/* Subtle Ambient Background Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-28 right-0 w-[520px] h-[520px] rounded-full bg-amber-500/[0.06] dark:bg-amber-500/[0.05] blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-[440px] h-[440px] rounded-full bg-slate-400/[0.09] dark:bg-indigo-500/[0.05] blur-3xl" />
      </div>

      {/* Left Framed Editorial Command Panel (Laptop & Wide Screens) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-6 p-3.5 xl:p-5 relative z-10 lg:h-[100dvh] lg:sticky lg:top-0">
        <div className="relative w-full h-full rounded-[24px] xl:rounded-[28px] overflow-hidden bg-[#0A0F1A] text-white flex flex-col justify-between p-8 xl:p-12 shadow-[0_24px_64px_-24px_rgba(2,6,23,0.55)] ring-1 ring-white/10">
          <img
            src={adminHeroImage}
            alt="Architectural private executive lounge representing RestoCraft platform operations"
            className="absolute inset-0 w-full h-full object-cover opacity-55 scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060911] via-[#0A0F1A]/65 to-[#060911]/45" />
          <div className="absolute inset-0 bg-gradient-to-tr from-amber-950/25 via-transparent to-slate-950/20" />

          {/* Top Brand Row */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-3">
              <AdminBrandLogo size="lg" surface="dark" />
              <div>
                <div className="text-[15px] font-semibold tracking-tight text-white leading-tight">
                  RestoCraft
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-300/80 mt-0.5">
                  Admin Portal
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/45 backdrop-blur-md border border-emerald-400/30 text-[11px] font-medium text-emerald-300 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Protected
            </span>
          </div>

          {/* Bottom Frosted Glass Governance Card */}
          <div className="relative z-10 space-y-4 max-w-lg">
            <div className="rounded-2xl bg-slate-950/55 backdrop-blur-xl border border-white/12 p-6 xl:p-7 space-y-4 shadow-[0_14px_36px_rgba(0,0,0,0.34)]">
              <div className="space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-amber-400">
                  Platform Governance
                </div>
                <h2 className="font-display text-2xl xl:text-[32px] font-semibold tracking-tight text-white leading-[1.16]">
                  Centralized control for every restaurant tenant.
                </h2>
                <p className="text-xs xl:text-sm text-slate-300/85 leading-relaxed">
                  Manage subscriptions, audit security events, monitor system health, and oversee platform operations.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/12">
                <div>
                  <div className="font-mono-num text-sm xl:text-base font-semibold text-white">
                    RBAC
                  </div>
                  <div className="text-[11px] text-slate-300/75 mt-0.5">
                    Role-verified
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-sm xl:text-base font-semibold text-white">
                    100%
                  </div>
                  <div className="text-[11px] text-slate-300/75 mt-0.5">
                    Audit logged
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-sm xl:text-base font-semibold text-white">
                    HMAC
                  </div>
                  <div className="text-[11px] text-slate-300/75 mt-0.5">
                    SHA-256 auth
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-300/80 px-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Restricted internal console · Authorized admins only</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Panel */}
      <main className="lg:col-span-7 xl:col-span-6 relative z-10 flex flex-col justify-between px-4 sm:px-8 py-4 sm:py-5 min-h-[100dvh] overflow-y-auto overscroll-y-contain">
        <div className="w-full max-w-[440px] xl:max-w-[470px] mx-auto my-auto py-2 sm:py-3">
          <div className="bg-white/95 dark:bg-[#0F1622]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800/90 rounded-2xl sm:rounded-3xl p-5 sm:p-8 xl:p-10 space-y-5 shadow-[0_20px_56px_-20px_rgba(15,23,42,0.12)] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.55)]">
            <div className="space-y-2.5">
              {/* Brand lockup shown on mobile/tablet where left panel is hidden */}
              <div className="flex lg:hidden items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800/80">
                <div className="inline-flex items-center gap-3 min-w-0">
                  <AdminBrandLogo size="lg" />
                  <div className="min-w-0 leading-tight">
                    <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                      RestoCraft
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 mt-0.5">
                      Admin Portal
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Protected
                </span>
              </div>

              <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                <Lock className="w-3 h-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Admin Access
              </div>

              <h1 className="font-display text-2xl xl:text-[26px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 pt-0.5">
                {loadingStatus
                  ? 'Loading console...'
                  : isSetup
                  ? 'Configure Admin Password'
                  : 'Sign in to Admin Console'}
              </h1>
              {!loadingStatus && (
                <p className="text-[13.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isSetup
                    ? 'First-time setup. Choose a strong password for your administrator account.'
                    : 'Enter your administrator credentials to access platform controls.'}
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50/90 dark:bg-red-950/40 border border-red-200/90 dark:border-red-900/70 rounded-xl px-3.5 py-2.5"
              >
                {error}
              </div>
            )}

            {!loadingStatus && (
              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    Admin Email
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="help.ecomart01@gmail.com"
                      className="w-full h-11 xl:h-12 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/60 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    {isSetup ? 'New Password (min 8 chars)' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isSetup ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full h-11 xl:h-12 pl-10 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/60 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isSetup && (
                  <div>
                    <label
                      htmlFor="admin-confirm-password"
                      className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-600 dark:text-slate-400 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="admin-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full h-11 xl:h-12 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/60 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 xl:h-[50px] rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 active:scale-[0.99] dark:from-slate-100 dark:to-white dark:hover:from-white dark:hover:to-slate-100 disabled:opacity-60 text-white dark:text-slate-900 text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.16),0_6px_16px_-4px_rgba(15,23,42,0.32)] transition-all cursor-pointer"
                  >
                    {submitting
                      ? isSetup
                        ? 'Saving credentials...'
                        : 'Authenticating...'
                      : isSetup
                      ? 'Save & Open Console'
                      : 'Sign In to Console'}
                  </button>
                </div>
              </form>
            )}
          </div>

          <p className="mt-3.5 text-center text-[11px] text-slate-500/85 dark:text-slate-400/80 max-w-xs mx-auto leading-relaxed [text-wrap:balance]">
            Authorized personnel only. All sign-in events are recorded in the platform audit log.
          </p>
        </div>

        <div className="pt-2 text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
          RestoCraft Platform Operations
        </div>
      </main>
    </div>
  );
}
