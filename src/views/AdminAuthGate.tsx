import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, Mail, Activity, FileCheck2, KeyRound } from 'lucide-react';
import { auth } from '../lib/firebase';
import { useAppStore } from '../store/useAppStore';
import { AdminBrandLogo } from '../components/admin/AdminBrandLogo';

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

  const isSetup = Boolean(status?.needsSetup);

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F1F5F9] dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {/* Left Enterprise Command Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-10 xl:p-14 bg-[#0B1120] text-slate-100 overflow-hidden border-r border-slate-800/80">
        {/* Subtle Technical Grid Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.2) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-28 w-[420px] h-[420px] rounded-full bg-indigo-500/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -right-28 w-[420px] h-[420px] rounded-full bg-amber-500/10 blur-3xl"
        />

        {/* Top Brand */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-3.5">
            <AdminBrandLogo size="lg" surface="dark" />
            <div>
              <div className="text-[15px] font-semibold tracking-tight text-white leading-tight">
                RestoCraft
              </div>
              <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-slate-400 mt-0.5">
                Admin Portal
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-medium text-emerald-300 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Protected
          </span>
        </div>

        {/* Center Statement */}
        <div className="relative z-10 space-y-8 my-auto py-12 max-w-md">
          <div className="space-y-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-400">
              Platform Governance
            </div>
            <h2 className="text-3xl xl:text-[36px] font-semibold tracking-tight text-white leading-[1.15]">
              Centralized control for every restaurant tenant.
            </h2>
            <p className="text-[14px] text-slate-300/80 leading-relaxed">
              Manage subscriptions, audit security events, monitor system health, and broadcast announcements from one restricted console.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {[
              { icon: KeyRound, label: 'Role-Based Access', desc: 'Super Admin verification required' },
              { icon: FileCheck2, label: 'Full Audit Trail', desc: 'Every login & action is logged' },
              { icon: Activity, label: 'Live Telemetry', desc: 'Real-time tenant & system metrics' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-3.5 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.08]"
                >
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.08] shrink-0">
                    <Icon className="w-4 h-4 text-slate-300" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-white leading-tight">{item.label}</div>
                    <div className="text-xs text-slate-400 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Legal */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400/80 border-t border-white/[0.08] pt-4">
          <span>Restricted Internal Portal</span>
          <span className="font-mono-num tracking-wide text-slate-300/80">HMAC-SHA256</span>
        </div>
      </aside>

      {/* Right Authentication Panel */}
      <main className="lg:col-span-7 relative flex flex-col justify-between px-5 sm:px-8 py-6 bg-[#F4F6F9] dark:bg-[#090D16] bg-[radial-gradient(#cbd5e1_0.75px,transparent_0.75px)] dark:bg-[radial-gradient(#1e293b_0.75px,transparent_0.75px)] [background-size:20px_20px]">
        <div className="w-full max-w-[440px] mx-auto my-auto py-6">
          <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-7 sm:p-9 space-y-6 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.5)]">
            <div className="space-y-2.5">
              {/* Brand lockup shown on mobile/tablet where left panel is hidden */}
              <div className="flex lg:hidden items-center gap-3 pb-2">
                <AdminBrandLogo size="lg" />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    RestoCraft
                  </div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400 mt-0.5">
                    Admin Portal
                  </div>
                </div>
              </div>

              <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300">
                <Lock className="w-3 h-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                Admin Access
              </div>

              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 pt-0.5">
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
                      className="w-full h-11 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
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
                      className="w-full h-11 pl-10 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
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
                        className="w-full h-11 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-800 dark:focus:border-slate-400 transition-all"
                      />
                    </div>
                  </div>
                )}

                <div className="pt-1.5">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] dark:bg-slate-100 dark:hover:bg-white disabled:opacity-60 text-white dark:text-slate-900 text-sm font-semibold shadow-sm transition-all cursor-pointer"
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

          <p className="mt-5 text-center text-[11.5px] text-slate-500/80 dark:text-slate-400/80 max-w-xs mx-auto leading-relaxed [text-wrap:balance]">
            Authorized personnel only. All sign-in events are recorded in the platform audit log.
          </p>
        </div>

        <div className="text-center text-[11px] font-medium text-slate-400 dark:text-slate-500">
          RestoCraft Platform Operations
        </div>
      </main>
    </div>
  );
}
