import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Save,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { SkeletonStudioForm } from '../ui/Skeletons';
import { InlineForgotPassword } from '../auth/InlineForgotPassword';
import {
  capitalize,
  formatAuditAction,
  formatCompactDateTime,
  getInitials,
  type AdminAccountPayload,
} from './adminTypes';

export function AdminAccountTab() {
  const queryClient = useQueryClient();
  const { addToast, firebaseUser, setFirebaseUser } = useAppStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error } = useQuery<AdminAccountPayload>({
    queryKey: ['super-admin-account'],
    queryFn: () => apiFetch('/api/super-admin/account'),
  });

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileError, setProfileError] = useState('');
  const [photoError, setPhotoError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [forgotMode, setForgotMode] = useState(false);

  useEffect(() => {
    if (!data?.admin) return;
    setFullName(data.admin.fullName || '');
    setPhone(data.admin.phone || '');
  }, [data?.admin]);

  const profileMutation = useMutation({
    mutationFn: (payload: { fullName: string; phone: string }) =>
      apiFetch<AdminAccountPayload>('/api/super-admin/account', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      setProfileError('');
      queryClient.setQueryData(['super-admin-account'], updated);
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      addToast({ type: 'success', title: 'Admin profile updated' });
    },
    onError: (err: Error) => {
      setProfileError(err.message || 'Failed to save changes.');
    },
  });

  const avatarMutation = useMutation({
    mutationFn: (avatarUrl: string) =>
      apiFetch<AdminAccountPayload>('/api/super-admin/account', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl }),
      }),
    onSuccess: (updated, nextAvatarUrl) => {
      setPhotoError('');
      queryClient.setQueryData(['super-admin-account'], updated);
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-overview'] });
      if (firebaseUser) {
        setFirebaseUser({ ...firebaseUser, photoURL: nextAvatarUrl });
      }
      addToast({
        type: 'success',
        title: nextAvatarUrl ? 'Profile photo updated' : 'Profile photo removed',
      });
    },
    onError: (err: Error) => {
      setPhotoError(err.message || 'Failed to update profile photo.');
    },
  });

  async function processAndUploadPhoto(file: File) {
    setPhotoError('');
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setPhotoError('Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('Image must be smaller than 10 MB.');
      return;
    }

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Invalid image file.'));
          img.onload = () => {
            const target = 320;
            const canvas = document.createElement('canvas');
            canvas.width = target;
            canvas.height = target;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Unable to process image in browser.'));
              return;
            }
            const side = Math.min(img.width, img.height);
            const sx = (img.width - side) / 2;
            const sy = (img.height - side) / 2;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, target, target);
            ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
            const webp = canvas.toDataURL('image/webp', 0.86);
            if (webp.startsWith('data:image/webp')) {
              resolve(webp);
            } else {
              resolve(canvas.toDataURL('image/jpeg', 0.86));
            }
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });

      avatarMutation.mutate(dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to upload photo.');
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void processAndUploadPhoto(file);
  }

  const passwordMutation = useMutation({
    mutationFn: (payload: {
      currentPassword?: string;
      newPassword: string;
      confirmPassword: string;
    }) =>
      apiFetch<{ ok: boolean; message: string }>('/api/super-admin/account/password', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setPasswordError('');
      setPasswordSuccess(res.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      queryClient.invalidateQueries({ queryKey: ['super-admin-account'] });
      addToast({ type: 'success', title: res.message || 'Password updated successfully' });
    },
    onError: (err: Error) => {
      setPasswordSuccess('');
      setPasswordError(err.message || 'Failed to update password.');
    },
  });

  if (isLoading) {
    return <SkeletonStudioForm />;
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-[#111827] border border-red-200 dark:border-red-900/60 rounded-2xl p-5 text-sm text-red-700 dark:text-red-400">
        {error instanceof Error ? error.message : 'Unable to load admin account.'}
      </div>
    );
  }

  const { admin, recentActivity } = data;
  const initials = getInitials(admin.fullName, admin.email);
  const isProfileDirty =
    fullName.trim() !== (admin.fullName || '').trim() ||
    phone.trim() !== (admin.phone || '').trim();

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError('');
    if (fullName.trim().length < 2) {
      setProfileError('Full name must be at least 2 characters.');
      return;
    }
    profileMutation.mutate({
      fullName: fullName.trim(),
      phone: phone.trim(),
    });
  }

  function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    if (admin.hasPassword && !currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    passwordMutation.mutate({
      currentPassword: admin.hasPassword ? currentPassword : undefined,
      newPassword,
      confirmPassword,
    });
  }

  return (
    <div className="space-y-5" data-testid="admin-account-tab">
      {/* Clean Admin Identity Header with Profile Photo Upload */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload profile photo"
        />

        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarMutation.isPending}
              aria-label="Change profile photo"
              className="group relative block w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-slate-900/20 dark:focus:ring-slate-100/20 disabled:opacity-70"
            >
              {admin.avatarUrl ? (
                <img
                  src={admin.avatarUrl}
                  alt={admin.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover border border-slate-200 dark:border-slate-700 rounded-2xl"
                />
              ) : (
                <div className="w-full h-full rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold text-xl flex items-center justify-center">
                  {initials}
                </div>
              )}
              <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                {avatarMutation.isPending ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Camera className="w-5 h-5" />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarMutation.isPending}
              aria-label="Upload new profile photo"
              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              {avatarMutation.isPending ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Camera className="w-3 h-3" />
              )}
            </button>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 truncate">
                {admin.fullName || 'Admin'}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/60 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                <BadgeCheck className="w-3 h-3" />
                <span>{capitalize(admin.status || 'active')}</span>
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{admin.email}</span>
              </span>
              {admin.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-mono-num">{admin.phone}</span>
                </span>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarMutation.isPending}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>
                  {avatarMutation.isPending
                    ? 'Saving...'
                    : admin.avatarUrl
                    ? 'Change Photo'
                    : 'Upload Photo'}
                </span>
              </button>
              {admin.avatarUrl && (
                <button
                  type="button"
                  onClick={() => avatarMutation.mutate('')}
                  disabled={avatarMutation.isPending}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[11.5px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {photoError && (
          <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            {photoError}
          </div>
        )}
      </section>

      {/* Main Split: Profile Information + Password & Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]"
        >
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Profile Information
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Update your name and contact number.
            </p>
          </div>

          {profileError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              {profileError}
            </div>
          )}

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Email Address (Read-only)
              </label>
              <input
                type="email"
                value={admin.email}
                readOnly
                disabled
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="admin-full-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="admin-full-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter full name"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-phone"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Phone Number
              </label>
              <input
                id="admin-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end">
            <button
              type="submit"
              disabled={!isProfileDirty || profileMutation.isPending}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{profileMutation.isPending ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        <form
          onSubmit={handleUpdatePassword}
          className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)]"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Password &amp; Security
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {admin.hasPassword
                  ? 'Change your Admin Console sign-in password.'
                  : 'Set a password for direct email sign-in to the Admin Console.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
            >
              {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {passwordError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              {passwordError}
            </div>
          )}

          {passwordSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          <div className="space-y-3.5">
            {admin.hasPassword && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="admin-current-pw"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Current Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordError('');
                      setPasswordSuccess('');
                      setForgotMode((prev) => !prev);
                    }}
                    className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                  >
                    {forgotMode ? 'Use current password' : 'Forgot password?'}
                  </button>
                </div>
                {!forgotMode && (
                  <input
                    id="admin-current-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
                  />
                )}
              </div>
            )}

            {forgotMode ? (
              <InlineForgotPassword
                identifier={admin.email || admin.phone || ''}
                accent="slate"
                onCancel={() => setForgotMode(false)}
                onSuccess={() => {
                  setForgotMode(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPasswordSuccess('Password reset successfully.');
                  queryClient.invalidateQueries({ queryKey: ['super-admin-account'] });
                }}
              />
            ) : (
              <>
                <div>
                  <label
                    htmlFor="admin-new-pw"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    New Password
                  </label>
                  <input
                    id="admin-new-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-confirm-pw"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="admin-confirm-pw"
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-900/15 dark:focus:ring-slate-100/20"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={passwordMutation.isPending || !newPassword || !confirmPassword}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{passwordMutation.isPending ? 'Updating...' : 'Update Password'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </form>
      </div>

      {/* Recent Account Activity */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Activity className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Recent Account Activity
          </h3>
        </div>
        {recentActivity.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No recent activity recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentActivity.map((item) => (
              <div key={item.id} className="px-5 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {formatAuditAction(item.action)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.details || item.entityType}
                  </div>
                </div>
                <span className="font-mono-num text-[10.5px] text-slate-400 whitespace-nowrap shrink-0 mt-0.5">
                  {formatCompactDateTime(item.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
