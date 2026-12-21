import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { Shield, Eye, EyeOff, Lock, Mail, Activity, FileCheck2, KeyRound } from 'lucide-react';
import { auth } from '../lib/firebase';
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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {/* Left Enterprise Command Panel (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-5 relative flex-col justify-between p-10 xl:p-12 bg-[#0B1120] text-slate-100 overflow-hidden border-r border-slate-800/80">
        {/* Subtle Technical Grid Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl"
        />

        {/* Top Brand */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="inline-flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 text-white flex items-center justify-center backdrop-blur-xs">
              <Shield className="w-4.5 h-4.5" />
            </span>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white leading-tight">
                RestoCraft
              </div>
              <div className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-slate-400">
                Admin Console
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-[10.5px] font-medium text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Protected
          </span>
        </div>

        {/* Center Statement */}
        <div className="relative z-10 space-y-6 my-auto py-10">
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-400/90">
              Platform Governance
            </div>
            <h2 className="text-3xl xl:text-[34px] font-semibold tracking-tight text-white leading-[1.15]">
              Centralized control for every restaurant tenant.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              Manage subscriptions, audit security events, monitor system health, and broadcast announcements from one restricted console.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2 max-w-sm">
            {[
              { icon: KeyRound, label: 'Role-Based Access', desc: 'Super Admin verification required' },
              { icon: FileCheck2, label: 'Full Audit Trail', desc: 'Every login & action is logged' },
              { icon: Activity, label: 'Live Telemetry', desc: 'Real-time tenant & system metrics' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-start gap-3 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                >
                  <Icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Legal */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-500 border-t border-white/[0.07] pt-4">
          <span>Restricted Internal Portal</span>
          <span className="font-mono-num">HMAC-SHA256</span>
        </div>
      </aside>

      {/* Right Authentication Panel */}
      <main className="lg:col-span-7 flex flex-col justify-between px-5 sm:px-8 py-6">
        <div className="flex lg:hidden items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center">
            <Shield className="w-4 h-4" />
          </span>
          <span className="text-sm font-semibold tracking-tight">RestoCraft Admin</span>
        </div>

        <div className="w-full max-w-[460px] mx-auto my-auto py-8">
          <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-7 sm:p-10 space-y-7 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                <Shield className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
                <span>Platform Administration</span>
              </div>
              <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {loadingStatus
                  ? 'Loading console...'
                  : isSetup
                  ? 'Configure Admin Password'
                  : 'Sign in to Admin Console'}
              </h1>
              {!loadingStatus && (
                <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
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
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 mb-1.5"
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
                      className="w-full h-12 pl-10 pr-3.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-500 dark:focus:border-slate-400 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-[11px] font-medium uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 mb-1.5"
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
                      className="w-full h-12 pl-10 pr-10 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-500 dark:focus:border-slate-400 transition-all"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isSetup && (
                  <div>
                    <label
                      htmlFor="admin-confirm-password"
                      className="block text-[11px] font-medium uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 mb-1.5"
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
                        className="w-full h-12 pl-10 pr-3.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/70 hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/15 focus:border-slate-500 dark:focus:border-slate-400 transition-all"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] dark:bg-slate-100 dark:hover:bg-white disabled:opacity-60 text-white dark:text-slate-900 text-sm font-semibold shadow-sm transition-all cursor-pointer"
                >
                  {submitting
                    ? isSetup
                      ? 'Saving credentials...'
                      : 'Authenticating...'
                    : isSetup
                    ? 'Save & Open Console'
                    : 'Sign In to Console'}
                </button>
              </form>
            )}
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-400 dark:text-slate-500">
            Authorized personnel only · All authentication events are recorded in the platform audit log.
          </p>
        </div>

        <div className="text-center lg:text-right text-[11px] text-slate-400 dark:text-slate-500">
          RestoCraft Platform Operations
        </div>
      </main>
    </div>
  );
}
