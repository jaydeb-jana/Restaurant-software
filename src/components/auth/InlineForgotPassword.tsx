import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, MessageCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

interface InlineForgotPasswordProps {
  identifier: string;
  accent?: 'amber' | 'slate';
  onCancel: () => void;
  onSuccess: () => void;
}

type ResetStep = 'confirm' | 'otp' | 'new_password';

export function InlineForgotPassword({
  identifier,
  accent = 'amber',
  onCancel,
  onSuccess,
}: InlineForgotPasswordProps) {
  const addToast = useAppStore((s) => s.addToast);

  const [step, setStep] = useState<ResetStep>('confirm');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const primaryBtn =
    accent === 'slate'
      ? 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900'
      : 'bg-amber-700 hover:bg-amber-800 text-white';

  const ringClass =
    accent === 'slate'
      ? 'focus:ring-slate-900/15 focus:border-slate-500'
      : 'focus:ring-amber-700/20 focus:border-amber-700 dark:focus:border-amber-500';

  const inputClass = `w-full h-10 px-3 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 ${ringClass}`;

  async function handleSendOtp() {
    setError('');
    setBusy(true);
    try {
      const lookupRes = await fetch('/api/auth/forgot-password/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier }),
      });
      const lookupData = await lookupRes.json().catch(() => ({}));
      if (!lookupRes.ok || !lookupData?.recoveryToken) {
        setError(lookupData?.error || 'Could not locate your account for password reset.');
        return;
      }

      const otpRes = await fetch('/api/auth/forgot-password/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryToken: lookupData.recoveryToken }),
      });
      const otpData = await otpRes.json().catch(() => ({}));
      if (!otpRes.ok) {
        setError(otpData?.error || 'Unable to send verification code.');
        return;
      }

      setRecoveryToken(lookupData.recoveryToken);
      setMaskedTarget(
        otpData.maskedPhone || lookupData.profile?.maskedPhone || lookupData.profile?.maskedEmail || identifier
      );
      setStep('otp');
      addToast({ type: 'success', title: 'WhatsApp OTP sent' });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryToken, otp: cleanOtp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.resetToken) {
        setError(data?.error || 'Invalid verification code.');
        return;
      }
      setResetToken(data.resetToken);
      setStep('new_password');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Failed to reset password.');
        return;
      }
      addToast({ type: 'success', title: 'Password reset successfully' });
      onSuccess();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Password</span>
        </button>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">
          {step === 'confirm' ? 'Step 1 of 3' : step === 'otp' ? 'Step 2 of 3' : 'Step 3 of 3'}
        </span>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {step === 'confirm' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3.5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <MessageCircle className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                Reset via WhatsApp OTP
              </div>
              <p className="text-[11.5px] text-stone-600 dark:text-stone-400 mt-0.5 leading-snug break-all">
                We’ll send a 6-digit OTP on WhatsApp for{' '}
                <strong className="text-stone-800 dark:text-stone-200">{identifier}</strong> without needing your current password.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSendOtp()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{busy ? 'Sending...' : 'Send WhatsApp OTP'}</span>
            </button>
          </div>
        </div>
      )}

      {step === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              Enter the 6-digit <strong className="text-emerald-700 dark:text-emerald-400">WhatsApp OTP</strong> sent to{' '}
              <span className="font-semibold font-mono-num">{maskedTarget}</span>.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className={`${inputClass} text-center font-mono-num text-base tracking-[0.35em]`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={() => void handleSendOtp()}
              disabled={busy}
              className="h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              Resend OTP
            </button>
            <button
              type="submit"
              disabled={busy || otp.length !== 6}
              className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold disabled:opacity-60 ${primaryBtn}`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{busy ? 'Verifying...' : 'Verify OTP'}</span>
            </button>
          </div>
        </form>
      )}

      {step === 'new_password' && (
        <form onSubmit={handleResetPassword} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              New Password
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                autoFocus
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

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-3.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold disabled:opacity-60 ${primaryBtn}`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{busy ? 'Resetting...' : 'Reset Password'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
