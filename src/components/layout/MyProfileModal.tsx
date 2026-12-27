import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Shield,
  Trash2,
  User,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { getRoleMeta } from '../../lib/team-roles';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog, SkeletonBlock } from '../ui/Primitives';
import { InlineForgotPassword } from '../auth/InlineForgotPassword';

interface SelfProfile {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  role: string;
  jobTitle: string;
  hasPassword: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function resizeImageToDataUrl(file: File, maxSize = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function MyProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const addToast = useAppStore((s) => s.addToast);
  const firebaseUser = useAppStore((s) => s.firebaseUser);
  const setFirebaseUser = useAppStore((s) => s.setFirebaseUser);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'profile' | 'password'>('profile');
  const [forgotMode, setForgotMode] = useState(false);

  // Profile fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [profileError, setProfileError] = useState('');

  // Password fields
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const { data: profile, isLoading } = useQuery<SelfProfile>({
    queryKey: ['me-profile'],
    queryFn: () => apiFetch('/api/me/profile'),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setTab('profile');
    setProfileError('');
    setPasswordError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  }, [open]);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || '');
    setPhone(profile.phone || '');
    setAvatarUrl(profile.avatarUrl || '');
  }, [profile]);

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      apiFetch<SelfProfile>('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          avatarUrl,
        }),
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['me-profile'] });
      queryClient.invalidateQueries({ queryKey: ['bootstrap'] });
      queryClient.invalidateQueries({ queryKey: ['team-members'] });
      if (firebaseUser) {
        setFirebaseUser({
          ...firebaseUser,
          displayName: updated.fullName,
          photoURL: updated.avatarUrl || firebaseUser.photoURL,
        });
      }
      setProfileError('');
      addToast({
        type: 'success',
        title: 'Profile updated',
        description: 'Your account details have been saved.',
      });
    },
    onError: (err: Error) => {
      setProfileError(err.message);
    },
  });

  const updatePasswordMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/me/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['me-profile'] });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError('');
      addToast({
        type: 'success',
        title: 'Password updated',
        description: 'Use your new password the next time you sign in.',
      });
    },
    onError: (err: Error) => {
      setPasswordError(err.message);
    },
  });

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Please choose a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileError('Image must be smaller than 5 MB.');
      return;
    }
    try {
      setProfileError('');
      const dataUrl = await resizeImageToDataUrl(file, 320);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to load image.');
    }
  }

  const roleMeta = getRoleMeta(profile?.role || firebaseUser?.role || 'staff');
  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="My Account"
      subtitle="Update your profile details, photo, and password."
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {/* Segmented Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800">
          <button
            type="button"
            onClick={() => {
              setTab('profile');
              setProfileError('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'profile'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-2xs'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Profile</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('password');
              setPasswordError('');
            }}
            className={`inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'password'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-2xs'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Password</span>
          </button>
        </div>

        {isLoading && !profile ? (
          <SkeletonBlock rows={4} />
        ) : tab === 'profile' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setProfileError('');
              if (fullName.trim().length < 2) {
                setProfileError('Enter your full name.');
                return;
              }
              updateProfileMutation.mutate();
            }}
            className="space-y-4"
          >
            {profileError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {profileError}
              </div>
            )}

            {/* Avatar Picker */}
            <div className="flex items-center gap-4 p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40">
              <div className="relative shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName || 'Profile picture'}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-lg font-bold flex items-center justify-center border border-amber-200/80 dark:border-amber-800/60">
                    {getInitials(fullName || profile?.fullName || 'U')}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{avatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      title="Remove photo"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  PNG, JPG, or WEBP (max 5 MB).
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3 py-2">
                  <div className="text-[10.5px] font-medium uppercase tracking-wide text-stone-400">
                    Email
                  </div>
                  <div className="text-xs font-medium text-stone-700 dark:text-stone-200 truncate mt-0.5">
                    {profile?.email || firebaseUser?.email || '—'}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-3 py-2">
                  <div className="text-[10.5px] font-medium uppercase tracking-wide text-stone-400">
                    Role
                  </div>
                  <div className="mt-0.5">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-semibold ${roleMeta.badgeClass}`}
                    >
                      <Shield className="w-3 h-3 shrink-0" />
                      <span>{roleMeta.label}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateProfileMutation.isPending}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{updateProfileMutation.isPending ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        ) : forgotMode ? (
          <InlineForgotPassword
            identifier={profile?.email || firebaseUser?.email || profile?.phone || ''}
            accent="amber"
            onCancel={() => setForgotMode(false)}
            onSuccess={() => {
              setForgotMode(false);
              setCurrentPassword('');
              setNewPassword('');
              setConfirmPassword('');
              queryClient.invalidateQueries({ queryKey: ['my-profile'] });
            }}
          />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPasswordError('');
              if (profile?.hasPassword && !currentPassword) {
                setPasswordError('Enter your current password.');
                return;
              }
              if (newPassword.length < 8) {
                setPasswordError('New password must be at least 8 characters.');
                return;
              }
              if (newPassword !== confirmPassword) {
                setPasswordError('New password and confirm password do not match.');
                return;
              }
              updatePasswordMutation.mutate();
            }}
            className="space-y-4"
          >
            {passwordError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {passwordError}
              </div>
            )}

            <div className="space-y-3">
              {profile?.hasPassword && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Current Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordError('');
                        setForgotMode(true);
                      }}
                      className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showCurrent ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className={`${inputClass} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((v) => !v)}
                      aria-label={showCurrent ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    >
                      {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className={`${inputClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updatePasswordMutation.isPending}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-60"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{updatePasswordMutation.isPending ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalDialog>
  );
}
