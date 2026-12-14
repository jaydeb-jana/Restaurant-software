import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  Shield,
  Store,
} from 'lucide-react';
import { getDefaultRouteForRole, getRoleMeta } from '../lib/team-roles';
import { useAppStore } from '../store/useAppStore';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';

interface PublicInvitePayload {
  invite: {
    token: string;
    email: string;
    phone: string;
    role: string;
    expiresAt: string;
  };
  restaurant: {
    id: number;
    name: string;
    logoUrl: string;
    brandColor: string;
    tagline: string;
  };
}

export function InviteAcceptView() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setFirebaseUser = useAppStore((s) => s.setFirebaseUser);
  const addToast = useAppStore((s) => s.addToast);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [data, setData] = useState<PublicInvitePayload | null>(null);

  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadInvite() {
      setLoading(true);
      setLoadError('');
      try {
        const res = await fetch(`/api/public/invites/${encodeURIComponent(token)}`, {
          credentials: 'include',
        });
        const body = await res.json();
        if (!active) return;
        if (!res.ok) {
          setLoadError(body?.error || 'This invitation link is invalid or expired.');
          setData(null);
        } else {
          setData(body as PublicInvitePayload);
        }
      } catch {
        if (active) {
          setLoadError('Unable to verify invitation link. Please check your internet connection.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) {
      loadInvite();
    } else {
      setLoadError('Missing invitation token.');
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [token]);

  async function handleAcceptInvite(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');

    if (fullName.trim().length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setSubmitError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Passwords do not match. Please re-enter carefully.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/invites/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          password,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setSubmitError(body?.error || 'Unable to complete registration.');
        setSubmitting(false);
        return;
      }

      const user = body.user;
      queryClient.clear();
      setFirebaseUser({
        uid: user.uid,
        email: user.email,
        displayName: user.fullName,
        photoURL: user.avatarUrl || '',
        idToken: '',
        authProvider: 'password',
        role: user.role,
        tenantId: user.tenantId,
      });

      addToast({
        type: 'success',
        title: `Connected to ${data?.restaurant.name || 'Restaurant'}`,
        description: `Signed in as ${getRoleMeta(user.role).label}.`,
      });

      navigate(getDefaultRouteForRole(user.role), { replace: true });
    } catch {
      setSubmitError('Network error while completing registration. Please try again.');
      setSubmitting(false);
    }
  }

  const roleMeta = data ? getRoleMeta(data.invite.role) : null;

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#0F1419] text-stone-900 dark:text-stone-100 flex flex-col justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-6 flex justify-center">
          <Link to="/" aria-label="RestoCraft Home" className="inline-flex items-center">
            <RestoCraftLogo variant="full" size="md" />
          </Link>
        </div>

        <div className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-700/15 text-amber-700 mx-auto flex items-center justify-center animate-pulse">
                <Shield className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-stone-600 dark:text-stone-400">
                Verifying your invitation link...
              </p>
            </div>
          ) : loadError || !data || !roleMeta ? (
            <div className="p-7 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                  Invitation Unavailable
                </h1>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {loadError || 'This invitation link is no longer active.'}
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center w-full px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors"
                >
                  Go to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Restaurant Invite Header */}
              <div className="px-6 pt-6 pb-5 border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/30">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center overflow-hidden shrink-0">
                    {data.restaurant.logoUrl ? (
                      <img
                        src={data.restaurant.logoUrl}
                        alt={data.restaurant.name}
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <Store className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Team Invitation
                    </div>
                    <h1 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 truncate">
                      {data.restaurant.name}
                    </h1>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#181F26] px-3.5 py-2.5">
                  <div className="text-xs text-stone-600 dark:text-stone-400">Assigned Role</div>
                  <span
                    data-testid="invite-assigned-role"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${roleMeta.badgeClass}`}
                  >
                    <Shield className="w-3 h-3 shrink-0" />
                    <span>{roleMeta.label}</span>
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-2">
                  Access: {roleMeta.accessSummary}
                </p>
              </div>

              {/* Registration Form */}
              <form onSubmit={handleAcceptInvite} className="p-6 space-y-4">
                {submitError && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Locked Pre-filled Email */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="invite-locked-email"
                      className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                    >
                      Email Address
                    </label>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Locked</span>
                    </span>
                  </div>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="invite-locked-email"
                      data-testid="invite-locked-email"
                      type="email"
                      value={data.invite.email}
                      readOnly
                      aria-readonly="true"
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300 pl-9 pr-3 py-2.5 text-sm cursor-not-allowed select-all focus:outline-none"
                    />
                  </div>
                </div>

                {/* Locked Pre-filled Phone */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="invite-locked-phone"
                      className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                    >
                      Phone Number
                    </label>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Locked</span>
                    </span>
                  </div>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="invite-locked-phone"
                      data-testid="invite-locked-phone"
                      type="tel"
                      value={data.invite.phone}
                      readOnly
                      aria-readonly="true"
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300 pl-9 pr-3 py-2.5 text-sm font-mono-num cursor-not-allowed select-all focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-1 border-t border-stone-200/80 dark:border-stone-800 space-y-4">
                  {/* Remaining Details: Full Name & Password */}
                  <div>
                    <label
                      htmlFor="invite-full-name"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Your Full Name
                    </label>
                    <input
                      id="invite-full-name"
                      type="text"
                      required
                      autoFocus
                      minLength={2}
                      placeholder="e.g., Suman Roy"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="invite-password"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Create Password
                    </label>
                    <div className="relative">
                      <input
                        id="invite-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        placeholder="Minimum 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 pl-3.5 pr-10 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="invite-confirm-password"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="invite-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      placeholder="Re-enter your password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {submitting ? 'Connecting your account...' : 'Complete Registration & Join'}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
