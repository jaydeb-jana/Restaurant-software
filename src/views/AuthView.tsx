import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithPopup } from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Store,
  Sun,
  Trash2,
  Upload,
  User,
  UserPlus,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { INDIAN_STATE_ENTRIES } from '../lib/indian-states';
import { compressShopLogoFile } from '../lib/image-upload';
import { isSamePhoneNumber } from '../lib/phone-utils';
import {
  ALL_PERMISSION_KEYS,
  TEAM_ROLES,
  getDefaultPermissionsForRole,
  type AssignableTeamRoleId,
  type PermissionKey,
} from '../lib/team-roles';
import {
  ROLE_HELP_UI,
  type RoleHelpLanguage,
  getRoleHelpCopy,
  loadRoleHelpLanguage,
  saveRoleHelpLanguage,
} from '../lib/team-roles-i18n';
import { useAppStore } from '../store/useAppStore';
import { RestoCraftLogo } from '../components/brand/RestoCraftBrand';
import { CustomSelect } from '../components/ui/CustomSelect';
import { PermissionEditor, samePermissionSet } from '../components/settings/TeamRolesPanel';

function GoogleBrandMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

interface PendingOwnerSession {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  idToken: string;
  role: string;
  tenantId: number;
}

interface GoogleDraft {
  idToken: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

type RegisterStep = 'owner' | 'otp' | 'whatsapp_otp' | 'restaurant' | 'quick_setup';
type ForgotStep = 'lookup' | 'profile' | 'otp' | 'reset';

function resolveRegisterStepFromPath(pathname: string): RegisterStep {
  if (pathname.startsWith('/register/team')) return 'quick_setup';
  if (pathname.startsWith('/register/business')) return 'restaurant';
  if (pathname.startsWith('/register/verify-whatsapp')) return 'whatsapp_otp';
  if (pathname.startsWith('/register/verify')) return 'otp';
  return 'owner';
}

function resolveForgotStepFromPath(pathname: string): ForgotStep | null {
  if (!pathname.startsWith('/forgot-password')) return null;
  if (pathname.startsWith('/forgot-password/reset')) return 'reset';
  if (pathname.startsWith('/forgot-password/verify')) return 'otp';
  if (pathname.startsWith('/forgot-password/profile')) return 'profile';
  return 'lookup';
}

interface QuickStaffDraft {
  id: string;
  role: AssignableTeamRoleId;
  email: string;
  phone: string;
  permissions: PermissionKey[];
}

const BUSINESS_HOUR_SLOTS: Array<{ value: string; label: string }> = (() => {
  const slots: Array<{ value: string; label: string }> = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      const hour12 = h % 12 === 0 ? 12 : h % 12;
      const ampm = h < 12 ? 'AM' : 'PM';
      const label = `${hour12}:${m === 0 ? '00' : '30'} ${ampm}`;
      slots.push({ value: label, label });
    }
  }
  return slots;
})();

interface MaskedRecoveryProfile {
  initials: string;
  avatarUrl: string;
  maskedName: string;
  roleLabel: string;
  maskedWorkspace: string;
  maskedEmail: string;
  maskedPhone: string;
  hasPhone: boolean;
}

export function AuthView({ initialMode = 'login' }: { initialMode?: 'login' | 'register' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { setFirebaseUser, addToast, theme, toggleTheme } = useAppStore();

  const locationState = (location.state as {
    googleDraft?: GoogleDraft;
    prefillEmail?: string;
  } | null) || null;

  const isForgotRoute = location.pathname.startsWith('/forgot-password');
  const isRegisterRoute = location.pathname.startsWith('/register');
  const mode: 'login' | 'register' = isRegisterRoute
    ? 'register'
    : isForgotRoute
    ? 'login'
    : initialMode;
  const registerStep: RegisterStep = isRegisterRoute
    ? resolveRegisterStepFromPath(location.pathname)
    : 'owner';
  const forgotStep: ForgotStep | null = isForgotRoute
    ? resolveForgotStepFromPath(location.pathname)
    : null;

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Pending Google OAuth draft (Step 1 = Google email selection -> Steps 2..4 of 4, no OTP)
  const [googleDraft, setGoogleDraft] = useState<GoogleDraft | null>(
    () => locationState?.googleDraft || null
  );
  const [otpVerified, setOtpVerified] = useState(false);
  const [emailOtpToken, setEmailOtpToken] = useState('');
  const [whatsappOtpToken, setWhatsappOtpToken] = useState('');
  const [waOtpSent, setWaOtpSent] = useState(false);
  const [emailOtpTestHint, setEmailOtpTestHint] = useState('');
  const [waOtpTestHint, setWaOtpTestHint] = useState('');
  const [forgotOtpTestHint, setForgotOtpTestHint] = useState('');

  const isGoogleFlow =
    mode === 'register' &&
    Boolean(googleDraft) &&
    location.pathname !== '/register' &&
    location.pathname !== '/register/';

  // Owner Details (Register) + Login fields
  const [fullName, setFullName] = useState(() => locationState?.googleDraft?.displayName || '');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(() => locationState?.googleDraft?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Step 2 WhatsApp 6-digit OTP Verification
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendSeconds, setResendSeconds] = useState(30);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Step 3 Business & Restaurant Details (required before account creation; strictly separate from owner contact)
  const [pendingOwnerSession, setPendingOwnerSession] = useState<PendingOwnerSession | null>(null);
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [restaurantName, setRestaurantName] = useState('');
  const [businessDisplayPhone, setBusinessDisplayPhone] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [openTime, setOpenTime] = useState('');
  const [closeTime, setCloseTime] = useState('');
  const [isOpen24Hours, setIsOpen24Hours] = useState(false);
  const [gstin, setGstin] = useState('');
  const [taxRatePercent, setTaxRatePercent] = useState('');
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [upiId, setUpiId] = useState('');
  const [businessDescription, setBusinessDescription] = useState('');

  // Step 4 Team Setup (Optional: Invite Employees with customizable permissions)
  const [staffDraftRole, setStaffDraftRole] = useState<AssignableTeamRoleId>('manager');
  const [staffDraftEmail, setStaffDraftEmail] = useState('');
  const [staffDraftPhone, setStaffDraftPhone] = useState('');
  const [staffDraftPermissions, setStaffDraftPermissions] = useState<PermissionKey[]>(() =>
    getDefaultPermissionsForRole('manager')
  );
  const [staffPermsOpen, setStaffPermsOpen] = useState(false);
  const [staffHelpLang, setStaffHelpLang] = useState<RoleHelpLanguage>(() => loadRoleHelpLanguage());
  const [starterStaff, setStarterStaff] = useState<QuickStaffDraft[]>([]);

  const ownerAllowedPermSet = useMemo(() => new Set<PermissionKey>(ALL_PERMISSION_KEYS), []);
  const staffHelpUi = ROLE_HELP_UI.en;

  function handleStaffHelpLangChange(next: RoleHelpLanguage) {
    setStaffHelpLang(next);
    saveRoleHelpLanguage(next);
  }

  // Forgot Password Recovery Flow
  const [forgotIdentifier, setForgotIdentifier] = useState(() => locationState?.prefillEmail || '');
  const [forgotRecoveryToken, setForgotRecoveryToken] = useState('');
  const [forgotResetToken, setForgotResetToken] = useState('');
  const [forgotProfile, setForgotProfile] = useState<MaskedRecoveryProfile | null>(null);
  const [forgotOtpDigits, setForgotOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [forgotResendSeconds, setForgotResendSeconds] = useState(30);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const forgotOtpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const selectedPlanCode = searchParams.get('plan') || undefined;

  const stateOptions = useMemo(
    () =>
      INDIAN_STATE_ENTRIES.map((st) => ({
        value: st.name,
        label: st.name,
        description: `${st.kind} · GST Code ${st.gstCode}`,
      })),
    []
  );

  const assignableRoleOptions = useMemo(
    () =>
      TEAM_ROLES.filter((r) => r.id !== 'owner').map((r) => ({
        value: r.id,
        label: r.label,
        description: r.accessSummary,
      })),
    []
  );

  const formattedBusinessHours = isOpen24Hours
    ? 'Open 24 Hours'
    : openTime && closeTime
    ? `${openTime} – ${closeTime}`
    : '';

  const passwordsMatch =
    confirmPassword.length > 0 && password.length >= 8 && password === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const otpCode = otpDigits.join('');

  const forgotOtpCode = forgotOtpDigits.join('');
  const forgotPasswordsMatch =
    forgotConfirmPassword.length > 0 &&
    forgotNewPassword.length >= 8 &&
    forgotNewPassword === forgotConfirmPassword;
  const forgotPasswordsMismatch =
    forgotConfirmPassword.length > 0 && forgotNewPassword !== forgotConfirmPassword;

  const planQuery = selectedPlanCode ? `?plan=${encodeURIComponent(selectedPlanCode)}` : '';

  useEffect(() => {
    setErrorMsg('');
  }, [location.pathname]);

  useEffect(() => {
    if (locationState?.googleDraft) {
      setGoogleDraft(locationState.googleDraft);
      setFullName((prev) => prev || locationState.googleDraft?.displayName || '');
      setEmail((prev) => prev || locationState.googleDraft?.email || '');
    }
    if (locationState?.prefillEmail && !forgotIdentifier) {
      setForgotIdentifier(locationState.prefillEmail);
    }
  }, [locationState, forgotIdentifier]);

  // Enforce step prerequisites when users reload or directly open intermediate auth URLs
  useEffect(() => {
    if (mode === 'register') {
      const effectiveOwnerEmail = isGoogleFlow && googleDraft ? googleDraft.email : email.trim();
      const ownerStartPath =
        isGoogleFlow && googleDraft ? `/register/owner${planQuery}` : `/register${planQuery}`;
      const hasOwnerContact =
        fullName.trim().length >= 2 &&
        phone.replace(/\D/g, '').length >= 10 &&
        effectiveOwnerEmail.length >= 3;

      if (location.pathname.startsWith('/register/owner') && !googleDraft) {
        navigate(`/register${planQuery}`, { replace: true });
      } else if (registerStep === 'otp' && isGoogleFlow) {
        navigate(
          hasOwnerContact
            ? otpVerified && whatsappOtpToken
              ? `/register/business${planQuery}`
              : `/register/verify-whatsapp${planQuery}`
            : ownerStartPath,
          { replace: true }
        );
      } else if (registerStep === 'otp' && !hasOwnerContact) {
        navigate(ownerStartPath, { replace: true });
      } else if (
        registerStep === 'whatsapp_otp' &&
        (!hasOwnerContact || (!isGoogleFlow && !emailOtpToken))
      ) {
        navigate(
          !hasOwnerContact
            ? ownerStartPath
            : isGoogleFlow
            ? ownerStartPath
            : `/register/verify${planQuery}`,
          { replace: true }
        );
      } else if (
        registerStep === 'restaurant' &&
        (!hasOwnerContact || !otpVerified || !whatsappOtpToken || (!isGoogleFlow && !emailOtpToken))
      ) {
        navigate(
          !hasOwnerContact
            ? ownerStartPath
            : !isGoogleFlow && !emailOtpToken
            ? `/register/verify${planQuery}`
            : `/register/verify-whatsapp${planQuery}`,
          {
            replace: true,
          }
        );
      } else if (registerStep === 'quick_setup' && !pendingOwnerSession) {
        navigate(
          otpVerified && whatsappOtpToken && (isGoogleFlow || emailOtpToken)
            ? `/register/business${planQuery}`
            : !hasOwnerContact
            ? ownerStartPath
            : !isGoogleFlow && !emailOtpToken
            ? `/register/verify${planQuery}`
            : `/register/verify-whatsapp${planQuery}`,
          { replace: true }
        );
      }
    } else if (forgotStep !== null) {
      if (forgotStep === 'profile' && (!forgotRecoveryToken || !forgotProfile)) {
        navigate('/forgot-password', { replace: true });
      } else if (forgotStep === 'otp' && (!forgotRecoveryToken || !forgotProfile)) {
        navigate('/forgot-password', { replace: true });
      } else if (forgotStep === 'reset' && (!forgotResetToken || !forgotProfile)) {
        navigate(forgotRecoveryToken ? '/forgot-password/verify' : '/forgot-password', {
          replace: true,
        });
      }
    }
  }, [
    mode,
    registerStep,
    forgotStep,
    isGoogleFlow,
    googleDraft,
    fullName,
    phone,
    email,
    otpVerified,
    emailOtpToken,
    whatsappOtpToken,
    pendingOwnerSession,
    forgotRecoveryToken,
    forgotProfile,
    forgotResetToken,
    navigate,
    planQuery,
    location.pathname,
  ]);

  useEffect(() => {
    if (mode !== 'register') {
      document.title = forgotStep
        ? 'Reset Password — RestoCraft'
        : 'Owner & Staff Sign In — RestoCraft';
    } else if (registerStep === 'quick_setup') {
      document.title = 'Team Setup — RestoCraft';
    } else if (registerStep === 'restaurant') {
      document.title = 'Business Details — RestoCraft';
    } else if (registerStep === 'whatsapp_otp') {
      document.title = 'WhatsApp Verification — RestoCraft';
    } else if (registerStep === 'otp') {
      document.title = 'Email Verification — RestoCraft';
    } else {
      document.title = 'Create Your Restaurant — RestoCraft';
    }
  }, [mode, registerStep, forgotStep]);

  useEffect(() => {
    if (mode !== 'register' || (registerStep !== 'otp' && registerStep !== 'whatsapp_otp')) return;
    const focusTimer = window.setTimeout(() => {
      otpInputRefs.current[0]?.focus();
    }, 60);
    return () => window.clearTimeout(focusTimer);
  }, [mode, registerStep]);

  useEffect(() => {
    if (
      mode !== 'register' ||
      (registerStep !== 'otp' && registerStep !== 'whatsapp_otp') ||
      resendSeconds <= 0
    ) {
      return;
    }
    const interval = window.setInterval(() => {
      setResendSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [mode, registerStep, resendSeconds]);

  useEffect(() => {
    if (mode !== 'login' || forgotStep !== 'otp') return;
    const focusTimer = window.setTimeout(() => {
      forgotOtpInputRefs.current[0]?.focus();
    }, 60);
    return () => window.clearTimeout(focusTimer);
  }, [mode, forgotStep]);

  useEffect(() => {
    if (mode !== 'login' || forgotStep !== 'otp' || forgotResendSeconds <= 0) return;
    const interval = window.setInterval(() => {
      setForgotResendSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [mode, forgotStep, forgotResendSeconds]);

  function goBackOrTo(fallbackPath: string) {
    setErrorMsg('');
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackPath);
    }
  }

  function switchMode(nextMode: 'login' | 'register') {
    setErrorMsg('');
    setPendingOwnerSession(null);
    setOtpVerified(false);
    setEmailOtpToken('');
    setOtpDigits(['', '', '', '', '', '']);
    navigate(nextMode === 'register' ? `/register${planQuery}` : '/login');
  }

  function openForgotPassword() {
    setErrorMsg('');
    setForgotRecoveryToken('');
    setForgotResetToken('');
    setForgotProfile(null);
    setForgotOtpDigits(['', '', '', '', '', '']);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    navigate('/forgot-password', { state: { prefillEmail: email.trim() } });
  }

  function closeForgotPassword() {
    setErrorMsg('');
    navigate('/login');
  }

  function finalizeOwnerLogin(session: PendingOwnerSession, customToastTitle?: string) {
    setFirebaseUser({
      uid: session.uid,
      email: session.email,
      displayName: session.displayName,
      photoURL: session.photoURL,
      idToken: session.idToken,
      authProvider: googleDraft ? 'google' : 'password',
      role: session.role,
      tenantId: session.tenantId,
    });
    queryClient.clear();
    addToast({
      type: 'success',
      title: customToastTitle || `Welcome to RestoCraft, ${session.displayName}`,
      description: session.email,
    });
    navigate('/', { replace: true });
  }

  async function handleGoogleAuth() {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();

      // Strictly verify with the server whether this Google email already has an account before opening /register/owner
      const sessionRes = await fetch('/api/auth/session?checkOnly=1', {
        headers: { Authorization: `Bearer ${idToken}` },
        credentials: 'include',
      });
      const sessionData = await sessionRes.json().catch(() => null);

      if (!sessionRes.ok) {
        setGoogleDraft(null);
        await auth.signOut().catch(() => {});
        throw new Error(
          sessionData?.error || 'Could not verify your Google account right now. Please try again.'
        );
      }

      if (sessionData?.authenticated && sessionData?.user) {
        if (sessionData.user.role === 'customer') {
          setGoogleDraft(null);
          await auth.signOut().catch(() => {});
          setErrorMsg(
            'This Google account is already registered as a customer account. Please use a different Google account for a restaurant workspace.'
          );
          return;
        }

        setFirebaseUser({
          uid: result.user.uid,
          email: sessionData.user.email || result.user.email || '',
          displayName: sessionData.user.fullName || result.user.displayName || result.user.email || 'User',
          photoURL: sessionData.user.avatarUrl || result.user.photoURL || '',
          idToken,
          authProvider: 'google',
          role: sessionData.user.role,
          tenantId: sessionData.user.tenantId,
        });

        queryClient.clear();
        addToast({
          type: 'success',
          title: `Signed in as ${sessionData.user.fullName || result.user.displayName || result.user.email}`,
          description: sessionData.user.email || result.user.email || undefined,
        });
        navigate('/', { replace: true });
        return;
      }

      // Immediately block existing email+password, customer, or inactive accounts before showing Step 2
      if (sessionData?.emailExists) {
        setGoogleDraft(null);
        await auth.signOut().catch(() => {});
        const existingEmail = sessionData.email || result.user.email || '';
        if (existingEmail && sessionData.reason === 'password_account') {
          setEmail(existingEmail);
        }
        setErrorMsg(
          sessionData.message || 'An account with this email already exists. Please sign in instead.'
        );
        return;
      }

      if (sessionData?.emailExists !== false) {
        setGoogleDraft(null);
        await auth.signOut().catch(() => {});
        setErrorMsg('Could not verify whether this Google account already exists. Please try again.');
        return;
      }

      // Confirmed brand-new Google user: Step 1 (Google email select) complete -> Step 2 of 4 Owner Details (no OTP needed)
      const draft: GoogleDraft = {
        idToken,
        uid: result.user.uid,
        email: sessionData.email || result.user.email || '',
        displayName: result.user.displayName || '',
        photoURL: result.user.photoURL || '',
      };
      setGoogleDraft(draft);
      setOtpVerified(false);
      setEmailOtpToken('');
      setWhatsappOtpToken('');
      setWaOtpSent(false);
      setWaOtpTestHint('');
      setPendingOwnerSession(null);
      if (draft.displayName) setFullName(draft.displayName);
      if (draft.email) setEmail(draft.email);
      setPassword('');
      setConfirmPassword('');
      addToast({
        type: 'info',
        title: 'Google email verified',
        description: 'Complete owner details, then verify your WhatsApp number — no email OTP needed.',
      });
      navigate(`/register/owner${planQuery}`, { state: { googleDraft: draft } });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      setErrorMsg(message);
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleStep1OrLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    const activeGoogleDraft = isGoogleFlow ? googleDraft : null;
    const submittedEmail = activeGoogleDraft ? activeGoogleDraft.email : email.trim();

    if (mode === 'register') {
      if (!isGoogleFlow && googleDraft) {
        // User navigated back to /register and chose to register normally without Google
        setGoogleDraft(null);
      }
      if (fullName.trim().length < 2) {
        setErrorMsg('Please enter the owner full name.');
        return;
      }
      if (phone.replace(/\D/g, '').length < 10) {
        setErrorMsg('Please enter a valid 10-digit mobile number.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Password and Re-enter Password do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await fetch('/api/auth/register/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            fullName: fullName.trim(),
            phone: phone.trim(),
            email: submittedEmail,
            password,
            confirmPassword,
            googleIdToken: activeGoogleDraft?.idToken,
            planCode: selectedPlanCode,
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error || 'Could not initiate verification.');
        }

        if (body?.emailOtpRequired === false && body?.whatsappOtpRequired !== false) {
          setOtpDigits(['', '', '', '', '', '']);
          setEmailOtpToken('');
          setWhatsappOtpToken('');
          setOtpVerified(false);
          setWaOtpSent(false);
          setEmailOtpTestHint('');
          addToast({
            type: 'success',
            title: 'Google email verified',
            description: 'No email OTP needed. Now verify your WhatsApp number.',
          });
          await sendWhatsAppOtp('', {
            navigateToStep: true,
            googleIdToken: activeGoogleDraft?.idToken,
          });
        } else if (body?.otpRequired === false) {
          setOtpDigits(['', '', '', '', '', '']);
          setEmailOtpToken('');
          setWhatsappOtpToken('');
          setWaOtpSent(false);
          setOtpVerified(true);
          navigate(`/register/business${planQuery}`);
          addToast({
            type: 'success',
            title: 'Google email verified',
            description: 'Complete your business details to create your account.',
          });
        } else {
          setOtpDigits(['', '', '', '', '', '']);
          setOtpVerified(false);
          setEmailOtpToken('');
          setWhatsappOtpToken('');
          setWaOtpSent(false);
          const hint = body?.deliverySkipped && typeof body?.testHint === 'string' ? body.testHint : '';
          setEmailOtpTestHint(hint);
          setWaOtpTestHint('');
          setResendSeconds(hint ? 0 : 30);
          navigate(`/register/verify${planQuery}`);
          addToast({
            type: hint ? 'info' : 'success',
            title: hint ? 'OTP sending paused for now' : 'Verification code sent to email',
            description: hint ? `Use code ${hint} to verify your email.` : submittedEmail,
          });
        }
      } else {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const body = await res.json();
        if (!res.ok) {
          throw new Error(body?.error || 'Authentication failed.');
        }

        finalizeOwnerLogin(
          {
            uid: body.user.uid,
            email: body.user.email,
            displayName: body.user.fullName,
            photoURL: body.user.avatarUrl || '',
            idToken: body.token,
            role: body.user.role,
            tenantId: body.user.tenantId,
          },
          `Welcome back, ${body.user.fullName}`
        );
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to proceed.');
    } finally {
      setLoading(false);
    }
  }

  function handleOtpDigitChange(index: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, '');
    setErrorMsg('');

    if (cleaned.length > 1) {
      const nextDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        if (index + i < 6 && cleaned[i]) {
          nextDigits[index + i] = cleaned[i];
        }
      }
      setOtpDigits(nextDigits);
      const nextFocus = Math.min(5, index + cleaned.length);
      otpInputRefs.current[nextFocus]?.focus();
      return;
    }

    const nextDigits = [...otpDigits];
    nextDigits[index] = cleaned;
    setOtpDigits(nextDigits);
    if (cleaned && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (otpDigits[index]) {
        const nextDigits = [...otpDigits];
        nextDigits[index] = '';
        setOtpDigits(nextDigits);
      } else if (index > 0) {
        const nextDigits = [...otpDigits];
        nextDigits[index - 1] = '';
        setOtpDigits(nextDigits);
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    setErrorMsg('');
    const nextDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      nextDigits[i] = pasted[i];
    }
    setOtpDigits(nextDigits);
    const focusIdx = Math.min(5, pasted.length >= 6 ? 5 : pasted.length);
    otpInputRefs.current[focusIdx]?.focus();
  }

  async function sendWhatsAppOtp(
    activeEmailOtpToken: string,
    options?: { navigateToStep?: boolean; silentError?: boolean; googleIdToken?: string }
  ): Promise<boolean> {
    const activeGoogleIdToken = options?.googleIdToken || (isGoogleFlow ? googleDraft?.idToken : '') || '';
    const submittedEmail = (isGoogleFlow && googleDraft ? googleDraft.email : email).trim();
    const submittedPhone = phone.trim();
    try {
      const res = await fetch('/api/auth/register/send-whatsapp-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: submittedEmail,
          fullName: fullName.trim(),
          phone: submittedPhone,
          emailOtpToken: activeGoogleIdToken ? '' : activeEmailOtpToken,
          googleIdToken: activeGoogleIdToken,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (typeof body?.retryAfterSeconds === 'number' && body.retryAfterSeconds > 0) {
          setResendSeconds(body.retryAfterSeconds);
        }
        const message = body?.error || 'Could not send WhatsApp verification code.';
        if (options?.navigateToStep) {
          setWaOtpSent(false);
          setResendSeconds(0);
          setErrorMsg(message);
          navigate(`/register/verify-whatsapp${planQuery}`);
        } else if (!options?.silentError) {
          setErrorMsg(message);
        }
        return false;
      }
      setWaOtpSent(true);
      setOtpDigits(['', '', '', '', '', '']);
      const hint = body?.deliverySkipped && typeof body?.testHint === 'string' ? body.testHint : '';
      setWaOtpTestHint(hint);
      setResendSeconds(hint ? 0 : 30);
      setErrorMsg('');
      if (options?.navigateToStep) {
        navigate(`/register/verify-whatsapp${planQuery}`);
      }
      addToast({
        type: hint ? 'info' : 'success',
        title: hint ? 'OTP sending paused for now' : 'Verification code sent on WhatsApp',
        description: hint ? `Use code ${hint} to verify your WhatsApp number.` : submittedPhone,
      });
      return true;
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to send WhatsApp verification code right now.';
      if (options?.navigateToStep) {
        setWaOtpSent(false);
        setResendSeconds(0);
        setErrorMsg(message);
        navigate(`/register/verify-whatsapp${planQuery}`);
      } else if (!options?.silentError) {
        setErrorMsg(message);
      }
      return false;
    }
  }

  async function handleResendEmailOtp() {
    if (resendSeconds > 0 || loading) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const submittedEmail = email.trim();
      const res = await fetch('/api/auth/register/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: submittedEmail,
          password,
          confirmPassword,
          planCode: selectedPlanCode,
          channel: 'email',
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (typeof body?.retryAfterSeconds === 'number' && body.retryAfterSeconds > 0) {
          setResendSeconds(body.retryAfterSeconds);
        }
        throw new Error(body?.error || 'Could not resend email verification code.');
      }
      setOtpDigits(['', '', '', '', '', '']);
      const hint = body?.deliverySkipped && typeof body?.testHint === 'string' ? body.testHint : '';
      setEmailOtpTestHint(hint);
      setResendSeconds(hint ? 0 : 30);
      addToast({
        type: hint ? 'info' : 'success',
        title: hint ? 'OTP sending paused for now' : 'Verification code resent to email',
        description: hint ? `Use code ${hint} to verify your email.` : submittedEmail,
      });
      otpInputRefs.current[0]?.focus();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to resend email verification code right now.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendWhatsAppOtp() {
    if (resendSeconds > 0 || loading) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const ok = await sendWhatsAppOtp(emailOtpToken, {
        googleIdToken: isGoogleFlow ? googleDraft?.idToken : '',
      });
      if (ok) {
        otpInputRefs.current[0]?.focus();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError('');
    setUploadingLogo(true);
    try {
      const compressed = await compressShopLogoFile(file);
      setLogoUrl(compressed);
    } catch (err: unknown) {
      setLogoError(err instanceof Error ? err.message : 'Could not process selected logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleEmailOtpVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (otpCode.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setLoading(true);
    try {
      const submittedEmail = email.trim();
      const res = await fetch('/api/auth/register/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: submittedEmail,
          phone: phone.trim(),
          otp: otpCode,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Verification failed. Please check the code and try again.');
      }

      const issuedEmailToken = typeof body?.emailOtpToken === 'string' ? body.emailOtpToken : '';
      setEmailOtpToken(issuedEmailToken);
      setWhatsappOtpToken('');
      setOtpVerified(false);
      setOtpDigits(['', '', '', '', '', '']);
      addToast({
        type: 'success',
        title: 'Email verified',
        description: 'Now verify your WhatsApp number.',
      });

      await sendWhatsAppOtp(issuedEmailToken, { navigateToStep: true });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid verification code. Please try again.'
      );
      otpInputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function handleWhatsAppOtpVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (otpCode.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code sent to your WhatsApp.');
      return;
    }

    setLoading(true);
    try {
      const activeGoogleIdToken = isGoogleFlow && googleDraft ? googleDraft.idToken : '';
      const submittedEmail = (isGoogleFlow && googleDraft ? googleDraft.email : email).trim();
      const res = await fetch('/api/auth/register/verify-whatsapp-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: submittedEmail,
          phone: phone.trim(),
          otp: otpCode,
          emailOtpToken: activeGoogleIdToken ? '' : emailOtpToken,
          googleIdToken: activeGoogleIdToken,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Verification failed. Please check the code and try again.');
      }

      setWhatsappOtpToken(typeof body?.whatsappOtpToken === 'string' ? body.whatsappOtpToken : '');
      setOtpVerified(true);
      navigate(`/register/business${planQuery}`);
      addToast({
        type: 'success',
        title: 'WhatsApp number verified',
        description: 'Complete your business details to create your account.',
      });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid verification code. Please try again.'
      );
      otpInputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function handleStep3Submit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    // If account was already created on Step 3 and user navigated Back then Forward, proceed to Step 4 cleanly
    if (pendingOwnerSession) {
      navigate(`/register/team${planQuery}`);
      return;
    }

    if (restaurantName.trim().length < 2) {
      setErrorMsg('Please enter your restaurant or business name.');
      return;
    }
    if (businessDisplayPhone.replace(/\D/g, '').length < 10) {
      setErrorMsg('Please enter a valid 10-digit business public mobile number.');
      return;
    }
    if (address.trim().length < 5) {
      setErrorMsg('Please enter your complete business address.');
      return;
    }
    if (!selectedState) {
      setErrorMsg('Please select your business state.');
      return;
    }

    const rawTax = taxRatePercent.trim();
    const parsedTax = rawTax === '' ? 0 : Number(rawTax);
    const safeTax = Number.isFinite(parsedTax) ? Math.min(28, Math.max(0, parsedTax)) : 0;

    setLoading(true);
    try {
      const activeGoogleDraft = isGoogleFlow ? googleDraft : null;
      const submittedEmail = activeGoogleDraft ? activeGoogleDraft.email : email.trim();
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: submittedEmail,
          password,
          confirmPassword,
          googleIdToken: activeGoogleDraft?.idToken,
          planCode: selectedPlanCode,
          otp: activeGoogleDraft ? '' : otpCode,
          emailOtpToken: activeGoogleDraft ? '' : emailOtpToken,
          whatsappOtpToken,
          restaurantName: restaurantName.trim(),
          businessPhone: businessDisplayPhone.trim(),
          businessEmail: businessEmail.trim(),
          state: selectedState,
          city: city.trim(),
          address: address.trim(),
          businessHours: formattedBusinessHours,
          taxRatePercent: safeTax,
          taxInclusive,
          gstin: gstin.trim().toUpperCase(),
          upiId: upiId.trim().toLowerCase(),
          description: businessDescription.trim(),
          logoUrl,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Could not create your restaurant account.');
      }

      setPendingOwnerSession({
        uid: body.user.uid,
        email: body.user.email,
        displayName: body.user.fullName,
        photoURL: body.user.avatarUrl || '',
        idToken: body.token,
        role: body.user.role,
        tenantId: body.user.tenantId,
      });
      navigate(`/register/team${planQuery}`);
      addToast({
        type: 'success',
        title: 'Restaurant account created',
        description: 'Optional: invite your team members below or skip to Dashboard.',
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not complete registration.');
    } finally {
      setLoading(false);
    }
  }

  function handleAddStarterStaff() {
    setErrorMsg('');
    const trimmedEmail = staffDraftEmail.trim().toLowerCase();
    const trimmedPhone = staffDraftPhone.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Enter a valid staff email address.');
      return;
    }
    if (trimmedPhone.replace(/\D/g, '').length < 10) {
      setErrorMsg('Enter a valid 10-digit staff mobile number.');
      return;
    }
    const ownerEmailLower = (isGoogleFlow && googleDraft ? googleDraft.email : email).trim().toLowerCase();
    if (trimmedEmail === ownerEmailLower) {
      setErrorMsg('This email is already registered as the owner account.');
      return;
    }
    if (starterStaff.some((s) => s.email === trimmedEmail)) {
      setErrorMsg('This staff email is already in your invite list.');
      return;
    }
    if (isSamePhoneNumber(trimmedPhone, phone)) {
      setErrorMsg('This mobile number is already registered to the owner account. One mobile number cannot be used twice.');
      return;
    }
    if (starterStaff.some((s) => isSamePhoneNumber(s.phone, trimmedPhone))) {
      setErrorMsg('This mobile number is already in your invite list. One mobile number cannot be used twice.');
      return;
    }
    setStarterStaff((prev) => [
      ...prev,
      {
        id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: staffDraftRole,
        email: trimmedEmail,
        phone: trimmedPhone,
        permissions: [...staffDraftPermissions],
      },
    ]);
    setStaffDraftEmail('');
    setStaffDraftPhone('');
    setStaffDraftPermissions(getDefaultPermissionsForRole(staffDraftRole));
    setStaffPermsOpen(false);
  }

  async function handleStep4Submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingOwnerSession) return;
    setErrorMsg('');

    const invitesToSend: QuickStaffDraft[] = [...starterStaff];
    const draftEmail = staffDraftEmail.trim().toLowerCase();
    const draftPhone = staffDraftPhone.trim();
    if (draftEmail || draftPhone) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draftEmail)) {
        setErrorMsg('Enter a valid staff email address or clear the draft fields.');
        return;
      }
      if (draftPhone.replace(/\D/g, '').length < 10) {
        setErrorMsg('Enter a valid 10-digit staff mobile number or clear the draft fields.');
        return;
      }
      const ownerEmailLower = (isGoogleFlow && googleDraft ? googleDraft.email : email).trim().toLowerCase();
      if (draftEmail === ownerEmailLower) {
        setErrorMsg('This email is already registered as the owner account.');
        return;
      }
      if (isSamePhoneNumber(draftPhone, phone)) {
        setErrorMsg('This mobile number is already registered to the owner account. One mobile number cannot be used twice.');
        return;
      }
      if (invitesToSend.some((s) => isSamePhoneNumber(s.phone, draftPhone))) {
        setErrorMsg('This mobile number is already in your invite list. One mobile number cannot be used twice.');
        return;
      }
      if (!invitesToSend.some((s) => s.email === draftEmail)) {
        invitesToSend.push({
          id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: staffDraftRole,
          email: draftEmail,
          phone: draftPhone,
          permissions: [...staffDraftPermissions],
        });
      }
    }

    setLoading(true);
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${pendingOwnerSession.idToken}`,
    };

    const sentIds = new Set<string>();
    try {
      for (const staff of invitesToSend) {
        const invRes = await fetch('/api/team/invites', {
          method: 'POST',
          headers: authHeaders,
          credentials: 'include',
          body: JSON.stringify({
            role: staff.role,
            email: staff.email,
            phone: staff.phone,
            permissions: staff.permissions,
          }),
        });
        if (!invRes.ok) {
          const invErr = await invRes.json().catch(() => ({}));
          throw new Error(invErr?.error || `Could not invite ${staff.email}.`);
        }
        sentIds.add(staff.id);
      }

      finalizeOwnerLogin(
        pendingOwnerSession,
        invitesToSend.length > 0
          ? `${invitesToSend.length} team invite${invitesToSend.length === 1 ? '' : 's'} sent for ${restaurantName.trim()}`
          : `Welcome to ${restaurantName.trim()}`
      );
    } catch (err: unknown) {
      if (sentIds.size > 0) {
        setStarterStaff((prev) => prev.filter((s) => !sentIds.has(s.id)));
        if (draftEmail && invitesToSend.some((s) => sentIds.has(s.id) && s.email === draftEmail)) {
          setStaffDraftEmail('');
          setStaffDraftPhone('');
          setStaffDraftPermissions(getDefaultPermissionsForRole(staffDraftRole));
          setStaffPermsOpen(false);
        }
      }
      setErrorMsg(err instanceof Error ? err.message : 'Team setup could not be completed.');
    } finally {
      setLoading(false);
    }
  }

  // ---------- FORGOT PASSWORD HANDLERS ----------

  async function handleForgotLookup(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (forgotIdentifier.trim().length < 5) {
      setErrorMsg('Please enter your registered mobile number or email.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: forgotIdentifier.trim() }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Account not found.');
      }
      setForgotRecoveryToken(body.recoveryToken);
      setForgotProfile(body.profile);
      navigate('/forgot-password/profile');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to locate account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotGetOtp() {
    if (!forgotRecoveryToken) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryToken: forgotRecoveryToken }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Could not send OTP.');
      }
      setForgotOtpDigits(['', '', '', '', '', '']);
      const hint = body?.deliverySkipped && typeof body?.testHint === 'string' ? body.testHint : '';
      setForgotOtpTestHint(hint);
      setForgotResendSeconds(hint ? 0 : 30);
      navigate('/forgot-password/verify');
      addToast({
        type: hint ? 'info' : 'success',
        title: hint ? 'OTP sending paused for now' : 'Verification code sent on WhatsApp',
        description: hint
          ? `Use code ${hint} to verify your request.`
          : body.maskedPhone !== 'Not linked'
          ? body.maskedPhone
          : body.maskedEmail,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  }

  function handleForgotOtpDigitChange(index: number, rawValue: string) {
    const cleaned = rawValue.replace(/\D/g, '');
    setErrorMsg('');
    if (cleaned.length > 1) {
      const nextDigits = [...forgotOtpDigits];
      for (let i = 0; i < 6; i++) {
        if (index + i < 6 && cleaned[i]) {
          nextDigits[index + i] = cleaned[i];
        }
      }
      setForgotOtpDigits(nextDigits);
      const nextFocus = Math.min(5, index + cleaned.length);
      forgotOtpInputRefs.current[nextFocus]?.focus();
      return;
    }
    const nextDigits = [...forgotOtpDigits];
    nextDigits[index] = cleaned;
    setForgotOtpDigits(nextDigits);
    if (cleaned && index < 5) {
      forgotOtpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleForgotOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (forgotOtpDigits[index]) {
        const nextDigits = [...forgotOtpDigits];
        nextDigits[index] = '';
        setForgotOtpDigits(nextDigits);
      } else if (index > 0) {
        const nextDigits = [...forgotOtpDigits];
        nextDigits[index - 1] = '';
        setForgotOtpDigits(nextDigits);
        forgotOtpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      forgotOtpInputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      forgotOtpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleForgotOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    setErrorMsg('');
    const nextDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      nextDigits[i] = pasted[i];
    }
    setForgotOtpDigits(nextDigits);
    const focusIdx = Math.min(5, pasted.length >= 6 ? 5 : pasted.length);
    forgotOtpInputRefs.current[focusIdx]?.focus();
  }

  async function handleForgotVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (forgotOtpCode.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recoveryToken: forgotRecoveryToken,
          otp: forgotOtpCode,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Invalid verification code.');
      }
      setForgotResetToken(body.resetToken);
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      navigate('/forgot-password/reset');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid verification code.');
      forgotOtpInputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (forgotNewPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters.');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setErrorMsg('New Password and Re-enter Password do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken: forgotResetToken,
          newPassword: forgotNewPassword,
          confirmPassword: forgotConfirmPassword,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body?.error || 'Could not update password.');
      }
      if (body.email) {
        setEmail(body.email);
      }
      setPassword('');
      navigate('/login');
      addToast({
        type: 'success',
        title: 'Password changed successfully',
        description: 'Sign in with your new password.',
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'w-full h-11 xl:h-12 rounded-xl border border-stone-200/90 dark:border-[#26303D] bg-stone-50/40 dark:bg-[#0E141B] px-3.5 text-sm xl:text-[15px] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 hover:border-stone-300 dark:hover:border-[#374557] hover:bg-white dark:hover:bg-[#111821] focus:outline-none focus:bg-white dark:focus:bg-[#111821] focus:border-amber-700 dark:focus:border-amber-500 focus:ring-4 focus:ring-amber-700/10 dark:focus:ring-amber-500/15 transition-all';

  const primaryContinueBtnClass =
    'w-full h-11 sm:h-12 xl:h-[50px] flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-b from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 active:scale-[0.99] dark:from-amber-500 dark:to-amber-600 dark:hover:from-amber-400 dark:hover:to-amber-500 text-white text-sm xl:text-[15px] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(180,83,9,0.28)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-700/25 transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap';

  return (
    <div className="min-h-screen bg-[#F7F6F2] dark:bg-[#090D12] text-stone-900 dark:text-stone-100 grid grid-cols-1 lg:grid-cols-12 relative overflow-x-clip">
      {/* Subtle Ambient Background Accent (Mobile / Tablet / Right Surface) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-32 right-0 w-[520px] h-[520px] rounded-full bg-amber-400/[0.08] dark:bg-amber-500/[0.06] blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-[420px] h-[420px] rounded-full bg-stone-400/[0.08] dark:bg-sky-500/[0.04] blur-3xl" />
      </div>

      {/* Left Framed Editorial Brand Showcase (Laptop & Wide Screens) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-6 p-3.5 xl:p-5 relative z-10 lg:h-screen lg:sticky lg:top-0">
        <div className="relative w-full h-full rounded-[24px] xl:rounded-[28px] overflow-hidden bg-stone-950 text-white flex flex-col justify-between p-8 xl:p-12 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)] ring-1 ring-white/10">
          <img
            src="/src/assets/images/restocraft_customers_dining_1797524607996.jpg"
            alt="Contemporary restaurant dining hall running live RestoCraft table QR and floor service"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-50 scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/55 to-stone-950/35" />
          <div className="absolute inset-0 bg-gradient-to-tr from-amber-950/30 via-transparent to-transparent" />

          {/* Top Brand Row */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <Link to="/" aria-label="RestoCraft Home" className="inline-flex items-center">
              <RestoCraftLogo variant="full" size="md" onDarkSurface />
            </Link>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.08] backdrop-blur-md border border-white/15 text-[11px] font-medium text-stone-100">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Live Workspace
            </span>
          </div>

          {/* Bottom Glass Editorial Caption */}
          <div className="relative z-10 space-y-5 max-w-lg">
            <div className="rounded-2xl bg-stone-950/45 backdrop-blur-xl border border-white/12 p-6 xl:p-7 space-y-4 shadow-[0_12px_32px_rgba(0,0,0,0.28)]">
              <div className="space-y-2.5">
                <h2 className="font-display text-2xl xl:text-[32px] font-semibold tracking-tight leading-[1.18] text-white">
                  Run your entire restaurant from one calm workspace.
                </h2>
                <p className="text-xs xl:text-sm text-stone-300/90 leading-relaxed">
                  Real-time POS billing, kitchen display, QR ordering, and team roles built for fast service.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/12">
                <div>
                  <div className="font-mono-num text-base xl:text-lg font-semibold text-white">
                    &lt;200ms
                  </div>
                  <div className="text-[11px] text-stone-300/75 mt-0.5">
                    Kitchen sync
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-base xl:text-lg font-semibold text-white">
                    6 Roles
                  </div>
                  <div className="text-[11px] text-stone-300/75 mt-0.5">
                    Staff access
                  </div>
                </div>
                <div>
                  <div className="font-mono-num text-base xl:text-lg font-semibold text-white">
                    99.9%
                  </div>
                  <div className="text-[11px] text-stone-300/75 mt-0.5">
                    POS uptime
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-stone-300/80 px-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>256-bit encrypted · Isolated per-restaurant database</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Focused Authentication Surface */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between min-h-screen relative z-10">
        {/* Ultra-Clean Top Bar */}
        <header className="px-4 sm:px-8 h-14 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center min-w-0">
            <Link
              to="/"
              aria-label="RestoCraft Home"
              className="lg:hidden inline-flex items-center group focus:outline-none"
            >
              <RestoCraftLogo variant="full" size="md" />
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="w-9 h-9 rounded-xl border border-stone-200/90 dark:border-[#242E3B] bg-white/85 dark:bg-[#141B23]/85 backdrop-blur-sm text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-white dark:hover:bg-[#1C2530] flex items-center justify-center transition-all shrink-0 cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Centered Responsive Auth Card */}
        <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 lg:px-10 py-3 sm:py-4">
          <div
            className={`w-full ${
              mode === 'register' && (registerStep === 'restaurant' || registerStep === 'quick_setup')
                ? 'max-w-[580px] xl:max-w-[620px]'
                : mode === 'register'
                ? 'max-w-[460px] sm:max-w-[540px] xl:max-w-[580px]'
                : 'max-w-[440px] xl:max-w-[500px] 2xl:max-w-[540px]'
            } ${
              mode === 'login' && !forgotStep
                ? 'bg-white/95 dark:bg-[#11171F]/95 backdrop-blur-xl border border-stone-200/90 dark:border-[#222B37] rounded-2xl sm:rounded-3xl p-6 sm:p-8 xl:p-11 2xl:p-12 shadow-[0_20px_50px_-20px_rgba(28,25,23,0.12)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)]'
                : 'bg-white/95 dark:bg-[#11171F]/95 backdrop-blur-xl border border-stone-200/90 dark:border-[#222B37] rounded-2xl sm:rounded-3xl p-5 sm:p-7 xl:p-8 shadow-[0_20px_50px_-20px_rgba(28,25,23,0.12)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)]'
            } transition-all`}
          >
            {mode === 'register' && registerStep === 'quick_setup' && pendingOwnerSession ? (
              /* STEP 4: TEAM SETUP (ONLY SKIPPABLE STEP — ADD EMPLOYEES ONLY) */
              <div data-testid="register-step-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.13em] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Step 5 of 5 · Team Setup (Optional)</span>
                    </div>
                  </div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                    Add your team members
                  </h1>
                  <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                    Your account is created. Invite managers, cashiers, chefs, or waiters now — or skip and add your team later.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleStep4Submit} className="mt-6 space-y-6">
                  {/* Add Employees / Team Members */}
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserPlus className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                        <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          Add Employees
                        </h2>
                      </div>
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                        {starterStaff.length} invite{starterStaff.length === 1 ? '' : 's'} queued
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor="quick-staff-role"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Role
                        </label>
                        <CustomSelect
                          id="quick-staff-role"
                          ariaLabel="Employee role"
                          value={staffDraftRole}
                          onChange={(val) => {
                            const nextRole = val as AssignableTeamRoleId;
                            setStaffDraftRole(nextRole);
                            setStaffDraftPermissions(getDefaultPermissionsForRole(nextRole));
                          }}
                          options={assignableRoleOptions}
                          unstyledTrigger
                          triggerClassName={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-7">
                        <label
                          htmlFor="quick-staff-email"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Staff Email
                        </label>
                        <input
                          id="quick-staff-email"
                          type="email"
                          value={staffDraftEmail}
                          onChange={(e) => setStaffDraftEmail(e.target.value)}
                          placeholder="chef@restaurant.com"
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-12">
                        <label
                          htmlFor="quick-staff-phone"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Mobile Number
                        </label>
                        <input
                          id="quick-staff-phone"
                          type="tel"
                          value={staffDraftPhone}
                          onChange={(e) => setStaffDraftPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    {/* Customize permissions accordion (reuses exact TeamRolesPanel editor) */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        aria-expanded={staffPermsOpen}
                        data-testid="quick-customize-permissions-btn"
                        onClick={() => setStaffPermsOpen((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-[#2B3644] bg-stone-50/75 dark:bg-[#10161D] hover:bg-stone-100/80 dark:hover:bg-[#1B232D] flex items-center justify-between gap-2 text-xs sm:text-[13px] transition-colors cursor-pointer"
                      >
                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-stone-800 dark:text-stone-100 text-left">
                          <Shield className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>{staffHelpUi.customizePermissions}</span>
                          <span className="font-normal text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                            · {staffHelpUi.enabledSummary(staffDraftPermissions.length, ALL_PERMISSION_KEYS.length)}
                          </span>
                          {!samePermissionSet(
                            staffDraftPermissions,
                            getDefaultPermissionsForRole(staffDraftRole)
                          ) && (
                            <span className="text-amber-700 dark:text-amber-400 text-xs font-semibold">
                              · {staffHelpUi.customBadge}
                            </span>
                          )}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-stone-400 transition-transform shrink-0 ${
                            staffPermsOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {staffPermsOpen && (
                        <PermissionEditor
                          role={staffDraftRole}
                          selected={staffDraftPermissions}
                          actorAllowedSet={ownerAllowedPermSet}
                          language={staffHelpLang}
                          onLanguageChange={handleStaffHelpLangChange}
                          onChange={setStaffDraftPermissions}
                          testIdPrefix="quick-staff"
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="quick-add-staff-btn"
                      onClick={handleAddStarterStaff}
                      className="w-full min-h-[46px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-[#2B3644] bg-stone-50 dark:bg-[#10161D] hover:bg-stone-100 dark:hover:bg-[#1B232D] text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Staff</span>
                    </button>

                    {starterStaff.length > 0 && (
                      <div className="divide-y divide-stone-200/80 dark:divide-[#26303D] rounded-xl border border-stone-200 dark:border-[#2B3644] bg-stone-50/50 dark:bg-[#10161D] px-3.5">
                        {starterStaff.map((staff) => {
                          const isCustom = !samePermissionSet(
                            staff.permissions,
                            getDefaultPermissionsForRole(staff.role)
                          );
                          const roleLabel = getRoleHelpCopy(staff.role, 'en').label;
                          return (
                            <div key={staff.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                                    {roleLabel}
                                  </span>
                                  <span className="text-stone-400">·</span>
                                  <span className="text-stone-600 dark:text-stone-300 break-all">
                                    {staff.email}
                                  </span>
                                </div>
                                <div className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                                  {staff.phone} · {staff.permissions.length}/{ALL_PERMISSION_KEYS.length} permissions
                                  {isCustom && (
                                    <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                      {' '}· Custom
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                aria-label={`Remove ${staff.email}`}
                                onClick={() =>
                                  setStarterStaff((prev) => prev.filter((s) => s.id !== staff.id))
                                }
                                className="text-stone-400 hover:text-red-600 dark:hover:text-red-400 p-1 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <div className="pt-2 space-y-2.5">
                    <button
                      type="submit"
                      disabled={loading}
                      data-testid="quick-setup-submit-btn"
                      className={primaryContinueBtnClass}
                    >
                      <UserPlus className="w-4 h-4 shrink-0" />
                      <span>
                        {loading
                          ? 'Sending invites...'
                          : starterStaff.length > 0 || staffDraftEmail.trim() || staffDraftPhone.trim()
                          ? 'Send Invites & Go to Dashboard'
                          : 'Continue to Dashboard'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={loading}
                      data-testid="quick-setup-skip-btn"
                      onClick={() => finalizeOwnerLogin(pendingOwnerSession)}
                      className="w-full min-h-[42px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#1B232D] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Skip for now and go to Dashboard</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              </div>
            ) : mode === 'register' && registerStep === 'restaurant' ? (
              /* STEP 3: BUSINESS & RESTAURANT DETAILS (MANDATORY BEFORE ACCOUNT CREATION) */
              <div data-testid="register-step-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.13em] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Step 4 of 5 · Business Details</span>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => goBackOrTo(`/register/verify-whatsapp${planQuery}`)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                      <span>Back</span>
                    </button>
                  </div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                    Complete your business profile
                  </h1>
                  <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                    {pendingOwnerSession
                      ? `Your restaurant account for ${restaurantName.trim() || 'your workspace'} is created. Continue to team setup when ready.`
                      : 'All business details below are required to create your restaurant account and billing setup.'}
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleStep3Submit} className="mt-6 space-y-4">
                  {/* Restaurant / Shop Logo Upload */}
                  <div className="pb-3 border-b border-stone-200/80 dark:border-[#26303D]">
                    <span className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-2">
                      Restaurant Logo <span className="font-normal text-stone-400">(Optional)</span>
                    </span>
                    <div className="flex items-center gap-3.5">
                      <div className="w-16 h-16 rounded-xl border border-stone-200 dark:border-[#2B3644] bg-stone-50 dark:bg-[#10161D] flex items-center justify-center overflow-hidden shrink-0">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={`${restaurantName || 'Restaurant'} logo`}
                            data-testid="register-logo-preview"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Store className="w-6 h-6 text-stone-400 dark:text-stone-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input
                          ref={logoInputRef}
                          id="setup-logo-input"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoFileChange}
                          className="sr-only"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingLogo || loading}
                            data-testid="register-logo-upload-btn"
                            onClick={() => logoInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-[#2B3644] bg-white dark:bg-[#10161D] hover:bg-stone-50 dark:hover:bg-[#1B232D] text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{uploadingLogo ? 'Processing...' : logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                          </button>
                          {logoUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setLogoUrl('');
                                setLogoError('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-400 dark:text-stone-500">
                          PNG, JPG, or WEBP shown on invoices, QR menus &amp; storefront.
                        </p>
                        {logoError && (
                          <p className="text-xs font-medium text-red-600 dark:text-red-400">
                            {logoError}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-restaurant-name"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                    >
                      Restaurant / Business Name
                    </label>
                    <input
                      id="setup-restaurant-name"
                      type="text"
                      required
                      minLength={2}
                      autoFocus
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="e.g., Saffron Courtyard"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="setup-display-phone"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        Business Public Mobile
                      </label>
                      <input
                        id="setup-display-phone"
                        type="tel"
                        required
                        value={businessDisplayPhone}
                        onChange={(e) => setBusinessDisplayPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="setup-business-email"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        Business Public Email <span className="font-normal text-stone-400">(Optional)</span>
                      </label>
                      <input
                        id="setup-business-email"
                        type="email"
                        value={businessEmail}
                        onChange={(e) => setBusinessEmail(e.target.value)}
                        placeholder="contact@restaurant.com"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-address"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                    >
                      Business Address
                    </label>
                    <input
                      id="setup-address"
                      type="text"
                      required
                      minLength={5}
                      autoComplete="street-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop / Building No., Street, Landmark, PIN Code"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="setup-city"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        City / Locality
                      </label>
                      <input
                        id="setup-city"
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g., Kolkata"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="setup-state"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        State / Union Territory
                      </label>
                      <CustomSelect
                        id="setup-state"
                        testId="auth-state-select"
                        ariaLabel="Select business state or union territory"
                        value={selectedState}
                        onChange={setSelectedState}
                        options={stateOptions}
                        placeholder="Select state or UT"
                        searchable
                        searchPlaceholder="Search state or GST code..."
                        unstyledTrigger
                        triggerClassName={inputClass}
                      />
                    </div>
                  </div>

                  {/* Structured Operating Hours Picker (No manual typing) */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
                        <Clock className="w-3.5 h-3.5 text-stone-400" />
                        <span>Opening &amp; Closing Time</span>
                      </span>
                      <button
                        type="button"
                        data-testid="toggle-24hours-btn"
                        onClick={() => setIsOpen24Hours((prev) => !prev)}
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                          isOpen24Hours
                            ? 'border-amber-700 bg-amber-700 text-white'
                            : 'border-stone-300 dark:border-[#2B3644] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#1B232D]'
                        }`}
                      >
                        {isOpen24Hours ? '24 Hours Active' : 'Set 24 Hours'}
                      </button>
                    </div>
                    {isOpen24Hours ? (
                      <div className="min-h-[46px] rounded-xl border border-stone-300 dark:border-[#2B3644] bg-stone-50/70 dark:bg-[#10161D] px-3.5 py-2.5 flex items-center justify-between text-sm font-medium text-stone-800 dark:text-stone-200">
                        <span>Open 24 Hours (All Day &amp; Night)</span>
                        <button
                          type="button"
                          onClick={() => setIsOpen24Hours(false)}
                          className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                        >
                          Pick specific hours
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                            Opens at
                          </span>
                          <CustomSelect
                            id="setup-open-time"
                            testId="setup-open-time"
                            ariaLabel="Select opening time"
                            value={openTime}
                            onChange={setOpenTime}
                            options={BUSINESS_HOUR_SLOTS}
                            placeholder="Select opening time"
                            searchable
                            searchPlaceholder="Search opening time..."
                            unstyledTrigger
                            triggerClassName={inputClass}
                          />
                        </div>
                        <div>
                          <span className="block text-[11px] text-stone-500 dark:text-stone-400 mb-1">
                            Closes at
                          </span>
                          <CustomSelect
                            id="setup-close-time"
                            testId="setup-close-time"
                            ariaLabel="Select closing time"
                            value={closeTime}
                            onChange={setCloseTime}
                            options={BUSINESS_HOUR_SLOTS}
                            placeholder="Select closing time"
                            searchable
                            searchPlaceholder="Search closing time..."
                            unstyledTrigger
                            triggerClassName={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* GST Rate & Default Tax-Inclusive Toggle */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="setup-tax-rate"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        Default GST Rate (%)
                      </label>
                      <input
                        id="setup-tax-rate"
                        type="number"
                        min={0}
                        max={28}
                        step="0.5"
                        value={taxRatePercent}
                        onChange={(e) => setTaxRatePercent(e.target.value)}
                        placeholder="0"
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={taxInclusive}
                      data-testid="tax-inclusive-toggle"
                      onClick={() => setTaxInclusive((prev) => !prev)}
                      className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                        taxInclusive
                          ? 'border-amber-600/70 dark:border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/25'
                          : 'border-stone-300 dark:border-[#2B3644] bg-stone-50/70 dark:bg-[#10161D]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          taxInclusive
                            ? 'bg-amber-700 border-amber-700 text-white'
                            : 'bg-white dark:bg-[#161D24] border-stone-300 dark:border-[#3D4C5E]'
                        }`}
                      >
                        {taxInclusive && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-stone-900 dark:text-stone-100">
                          All menu prices include GST (Tax-Inclusive)
                        </span>
                        <span className="block text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed mt-0.5">
                          {!(Number(taxRatePercent) > 0)
                            ? 'No GST applied (0%). Enter a GST rate above 0% if applicable.'
                            : taxInclusive
                            ? `Included: ${taxRatePercent}% GST is already included inside food prices (no extra tax added on top).`
                            : `Extra tax: ${taxRatePercent}% GST will be calculated and added on top of food prices at checkout.`}
                        </span>
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="setup-gstin"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        GSTIN <span className="font-normal text-stone-400">(Optional)</span>
                      </label>
                      <input
                        id="setup-gstin"
                        type="text"
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value)}
                        placeholder="22AAAAA0000A1Z5"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="setup-upi"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                      >
                        Business UPI ID <span className="font-normal text-stone-400">(Optional)</span>
                      </label>
                      <input
                        id="setup-upi"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="restaurant@okaxis"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-description"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                    >
                      About Your Restaurant <span className="font-normal text-stone-400">(Optional)</span>
                    </label>
                    <textarea
                      id="setup-description"
                      rows={2}
                      value={businessDescription}
                      onChange={(e) => setBusinessDescription(e.target.value)}
                      placeholder="Short introduction shown on your customer storefront and QR menu..."
                      className={`${inputClass} min-h-[76px] resize-y`}
                    />
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={loading}
                      data-testid="setup-submit-btn"
                      className={primaryContinueBtnClass}
                    >
                      <Store className="w-4 h-4 shrink-0" />
                      <span>{loading ? 'Creating restaurant account...' : 'Create Account & Continue'}</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : mode === 'login' && forgotStep !== null ? (
              /* FORGOT PASSWORD RECOVERY FLOW */
              <div data-testid="forgot-password-flow">
                {forgotStep === 'lookup' && (
                  <>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                        Account Recovery
                      </div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        Find your account
                      </h1>
                      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                        Enter your registered mobile number or email address to locate your workspace profile.
                      </p>
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                      >
                        {errorMsg}
                      </div>
                    )}

                    <form onSubmit={handleForgotLookup} className="mt-6 space-y-4">
                      <div>
                        <label
                          htmlFor="forgot-identifier"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Mobile Number or Email
                        </label>
                        <div className="relative">
                          <Mail
                            className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="forgot-identifier"
                            type="text"
                            required
                            autoFocus
                            value={forgotIdentifier}
                            onChange={(e) => setForgotIdentifier(e.target.value)}
                            placeholder="e.g., +91 98765 43210 or owner@restaurant.com"
                            className={`${inputClass} pl-10`}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        data-testid="forgot-lookup-btn"
                        className={primaryContinueBtnClass}
                      >
                        <ArrowRight className="w-4 h-4 shrink-0" />
                        <span>{loading ? 'Searching account...' : 'Continue'}</span>
                      </button>
                    </form>
                  </>
                )}

                {forgotStep === 'profile' && forgotProfile && (
                  <div data-testid="forgot-masked-profile">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                        Account Found
                      </div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        Confirm your profile
                      </h1>
                      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                        Sensitive details are hidden for security. Verify via WhatsApp OTP to reset your password.
                      </p>
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                      >
                        {errorMsg}
                      </div>
                    )}

                    <div className="mt-5 rounded-2xl border border-stone-200 dark:border-[#2B3644] bg-stone-50/70 dark:bg-[#10161D] p-4 space-y-4">
                      <div className="flex items-center gap-3.5">
                        {forgotProfile.avatarUrl ? (
                          <img
                            src={forgotProfile.avatarUrl}
                            alt={forgotProfile.maskedName}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-full object-cover border border-stone-200 dark:border-[#2B3644] shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-amber-700 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                            {forgotProfile.initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-base text-stone-900 dark:text-stone-100 truncate">
                            {forgotProfile.maskedName}
                          </div>
                          <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                            {forgotProfile.roleLabel}
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-stone-200/80 dark:border-[#26303D] pt-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-stone-500 dark:text-stone-400">Workspace</span>
                          <span className="font-medium text-stone-800 dark:text-stone-200 truncate">
                            {forgotProfile.maskedWorkspace}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-stone-500 dark:text-stone-400">Email</span>
                          <span className="font-mono-num font-medium text-stone-800 dark:text-stone-200 truncate">
                            {forgotProfile.maskedEmail}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-stone-500 dark:text-stone-400">WhatsApp / Mobile</span>
                          <span className="font-mono-num font-medium text-stone-800 dark:text-stone-200 truncate">
                            {forgotProfile.maskedPhone}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 space-y-2.5">
                      <button
                        type="button"
                        disabled={loading}
                        data-testid="forgot-get-otp-btn"
                        onClick={handleForgotGetOtp}
                        className={primaryContinueBtnClass}
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>{loading ? 'Sending OTP...' : 'Get OTP'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => goBackOrTo('/forgot-password')}
                        className="w-full min-h-[40px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#1B232D] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Not your account? Try another search</span>
                      </button>
                    </div>
                  </div>
                )}

                {forgotStep === 'otp' && forgotProfile && (
                  <div data-testid="forgot-otp-step">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                          WhatsApp Verification
                        </div>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => goBackOrTo('/forgot-password/profile')}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                          <span>Back</span>
                        </button>
                      </div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        Enter verification code
                      </h1>
                      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                        {forgotOtpTestHint ? (
                          <>
                            OTP sending is paused for now for{' '}
                            <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              {forgotProfile.hasPhone ? forgotProfile.maskedPhone : forgotProfile.maskedEmail}
                            </span>
                            . Enter code{' '}
                            <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                              {forgotOtpTestHint}
                            </span>{' '}
                            to continue.
                          </>
                        ) : (
                          <>
                            We sent a 6-digit verification code on WhatsApp to{' '}
                            <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              {forgotProfile.hasPhone ? forgotProfile.maskedPhone : forgotProfile.maskedEmail}
                            </span>
                            .
                          </>
                        )}
                      </p>
                    </div>

                    <div className="mt-4 rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/25 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                      <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {forgotOtpTestHint
                          ? `Temporary OTP mode: use ${forgotOtpTestHint} (no WhatsApp message sent).`
                          : 'Check your WhatsApp messages for the 6-digit security code.'}
                      </span>
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                      >
                        {errorMsg}
                      </div>
                    )}

                    <form onSubmit={handleForgotVerifyOtp} className="mt-6 space-y-5">
                      <div>
                        <label
                          htmlFor="forgot-otp-0"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-2.5"
                        >
                          6-Digit Verification Code
                        </label>
                        <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                          {forgotOtpDigits.map((digit, index) => (
                            <input
                              key={index}
                              id={`forgot-otp-${index}`}
                              ref={(el) => {
                                forgotOtpInputRefs.current[index] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              maxLength={1}
                              autoComplete={index === 0 ? 'one-time-code' : 'off'}
                              aria-label={`Verification digit ${index + 1}`}
                              value={digit}
                              onChange={(e) => handleForgotOtpDigitChange(index, e.target.value)}
                              onKeyDown={(e) => handleForgotOtpKeyDown(index, e)}
                              onPaste={handleForgotOtpPaste}
                              className="w-full h-12 sm:h-[52px] rounded-xl border border-stone-300 dark:border-[#2B3644] bg-white dark:bg-[#10161D] text-center font-mono-num text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] hover:border-stone-400 dark:hover:border-[#3D4C5E] focus:outline-none focus:bg-white dark:focus:bg-[#131A22] focus:border-amber-700 dark:focus:border-amber-500 focus:ring-4 focus:ring-amber-600/12 dark:focus:ring-amber-500/15 transition-all"
                            />
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 text-xs">
                        {forgotResendSeconds > 0 ? (
                          <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                            Resend code in {forgotResendSeconds}s
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={handleForgotGetOtp}
                            className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                            <span>Resend code</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        data-testid="forgot-verify-otp-btn"
                        className={primaryContinueBtnClass}
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>{loading ? 'Verifying code...' : 'Verify OTP'}</span>
                      </button>
                    </form>
                  </div>
                )}

                {forgotStep === 'reset' && (
                  <div data-testid="forgot-reset-step">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Verified · New Password</span>
                      </div>
                      <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                        Set new password
                      </h1>
                      <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                        Create a strong new password of at least 8 characters for your account.
                      </p>
                    </div>

                    {errorMsg && (
                      <div
                        role="alert"
                        className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                      >
                        {errorMsg}
                      </div>
                    )}

                    <form onSubmit={handleForgotResetSubmit} className="mt-6 space-y-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="forgot-new-password"
                            className="block text-xs font-semibold text-stone-700 dark:text-stone-200"
                          >
                            New Password
                          </label>
                          <span className="text-[11px] text-stone-400 dark:text-stone-500">
                            Min. 8 characters
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            id="forgot-new-password"
                            type={showForgotNewPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoFocus
                            autoComplete="new-password"
                            value={forgotNewPassword}
                            onChange={(e) => setForgotNewPassword(e.target.value)}
                            placeholder="Enter new password"
                            className={`${inputClass} pr-11`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowForgotNewPassword((prev) => !prev)}
                            aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {showForgotNewPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="forgot-confirm-password"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Re-enter Password
                        </label>
                        <div className="relative">
                          <input
                            id="forgot-confirm-password"
                            type={showForgotConfirmPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={forgotConfirmPassword}
                            onChange={(e) => setForgotConfirmPassword(e.target.value)}
                            placeholder="Re-enter new password"
                            className={`${inputClass} pr-11 ${
                              forgotPasswordsMismatch
                                ? '!border-red-500 dark:!border-red-500 focus:!ring-red-500/15'
                                : forgotPasswordsMatch
                                ? '!border-emerald-600 dark:!border-emerald-500'
                                : ''
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowForgotConfirmPassword((prev) => !prev)}
                            aria-label={showForgotConfirmPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {showForgotConfirmPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {forgotPasswordsMismatch && (
                          <p className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                            Passwords do not match.
                          </p>
                        )}
                        {forgotPasswordsMatch && (
                          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Passwords match</span>
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        data-testid="forgot-reset-submit-btn"
                        className={primaryContinueBtnClass}
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>{loading ? 'Updating password...' : 'Change Password'}</span>
                      </button>
                    </form>
                  </div>
                )}

                <div className="mt-5 text-center">
                  <button
                    type="button"
                    disabled={loading}
                    data-testid="forgot-back-signin-btn"
                    onClick={closeForgotPassword}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-amber-800 dark:hover:text-amber-300 hover:bg-amber-50/80 dark:hover:bg-amber-500/10 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>Back to Sign In</span>
                  </button>
                </div>
              </div>
            ) : mode === 'register' && registerStep === 'otp' ? (
              /* STEP 2 OF 5: DEDICATED EMAIL OTP VERIFICATION PAGE */
              <div data-testid="register-step-otp">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.13em] text-amber-800 dark:text-amber-400">
                      Step 2 of 5 · Email Verification
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      data-testid="otp-edit-details-btn"
                      onClick={() => goBackOrTo(`/register${planQuery}`)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit details</span>
                    </button>
                  </div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                    Verify your email address
                  </h1>
                  <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                    {emailOtpTestHint ? (
                      <>
                        OTP sending is paused for{' '}
                        <span className="font-semibold text-stone-900 dark:text-stone-100 break-all">
                          {email.trim()}
                        </span>
                        . Enter{' '}
                        <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                          {emailOtpTestHint}
                        </span>{' '}
                        below to verify and proceed to WhatsApp verification.
                      </>
                    ) : (
                      <>
                        We sent a 6-digit verification code to{' '}
                        <span className="font-semibold text-stone-900 dark:text-stone-100 break-all">
                          {email.trim()}
                        </span>
                        . After this, you&apos;ll verify your WhatsApp number.
                      </>
                    )}
                  </p>
                </div>

                <div className="mt-4 rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/25 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <Mail className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    {emailOtpTestHint
                      ? `Temporary OTP mode: use ${emailOtpTestHint} (no email sent).`
                      : 'Check your email inbox (and spam folder) for the 6-digit code.'}
                  </span>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleEmailOtpVerifySubmit} className="mt-6 space-y-5">
                  <div>
                    <label
                      htmlFor="auth-otp-0"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-2.5"
                    >
                      6-Digit Email Code
                    </label>
                    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                      {otpDigits.map((digit, index) => (
                        <input
                          key={index}
                          id={`auth-otp-${index}`}
                          ref={(el) => {
                            otpInputRefs.current[index] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={1}
                          autoComplete={index === 0 ? 'one-time-code' : 'off'}
                          aria-label={`Email verification digit ${index + 1}`}
                          value={digit}
                          onChange={(e) => handleOtpDigitChange(index, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(index, e)}
                          onPaste={handleOtpPaste}
                          className="w-full h-12 sm:h-[52px] rounded-xl border border-stone-300 dark:border-[#2B3644] bg-white dark:bg-[#10161D] text-center font-mono-num text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] hover:border-stone-400 dark:hover:border-[#3D4C5E] focus:outline-none focus:bg-white dark:focus:bg-[#131A22] focus:border-amber-700 dark:focus:border-amber-500 focus:ring-4 focus:ring-amber-600/12 dark:focus:ring-amber-500/15 transition-all"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 text-xs">
                    {resendSeconds > 0 ? (
                      <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                        Resend code in {resendSeconds}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleResendEmailOtp}
                        className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>{loading ? 'Sending...' : 'Resend email code'}</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    data-testid="otp-verify-btn"
                    className={primaryContinueBtnClass}
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{loading ? 'Verifying email...' : 'Verify Email & Continue'}</span>
                  </button>
                </form>
              </div>
            ) : mode === 'register' && registerStep === 'whatsapp_otp' ? (
              /* STEP 3 OF 5: DEDICATED WHATSAPP OTP VERIFICATION PAGE */
              <div data-testid="register-step-whatsapp-otp">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] sm:tracking-[0.13em] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Step 3 of 5 · WhatsApp Verification</span>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      data-testid="wa-otp-edit-details-btn"
                      onClick={() =>
                        goBackOrTo(
                          isGoogleFlow ? `/register/owner${planQuery}` : `/register${planQuery}`
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit details</span>
                    </button>
                  </div>
                  <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-stone-900 dark:text-stone-100">
                    Verify your WhatsApp number
                  </h1>
                  <p className="text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                    {waOtpTestHint ? (
                      <>
                        Your email is verified. OTP sending is paused for{' '}
                        <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                          {phone.trim()}
                        </span>
                        . Enter{' '}
                        <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                          {waOtpTestHint}
                        </span>{' '}
                        below to continue.
                      </>
                    ) : waOtpSent ? (
                      <>
                        Your email is verified. We sent a 6-digit code on WhatsApp to{' '}
                        <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                          {phone.trim()}
                        </span>
                        . Enter the code below to continue.
                      </>
                    ) : (
                      <>
                        Your email is verified. Tap below to send a 6-digit verification code on WhatsApp to{' '}
                        <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                          {phone.trim()}
                        </span>
                        .
                      </>
                    )}
                  </p>
                </div>

                <div className="mt-4 rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/25 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {waOtpTestHint
                      ? `Temporary OTP mode: use ${waOtpTestHint} (no WhatsApp message sent).`
                      : waOtpSent
                      ? 'Check your WhatsApp messages for the 6-digit code.'
                      : 'Verify your WhatsApp number to unlock business setup.'}
                  </span>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleWhatsAppOtpVerifySubmit} className="mt-6 space-y-5">
                  <div>
                    <label
                      htmlFor="auth-wa-otp-0"
                      className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-2.5"
                    >
                      6-Digit WhatsApp Code
                    </label>
                    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                      {otpDigits.map((digit, index) => (
                        <input
                          key={index}
                          id={`auth-wa-otp-${index}`}
                          ref={(el) => {
                            otpInputRefs.current[index] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={1}
                          autoComplete={index === 0 ? 'one-time-code' : 'off'}
                          aria-label={`WhatsApp verification digit ${index + 1}`}
                          value={digit}
                          onChange={(e) => handleOtpDigitChange(index, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(index, e)}
                          onPaste={handleOtpPaste}
                          className="w-full h-12 sm:h-[52px] rounded-xl border border-stone-300 dark:border-[#2B3644] bg-white dark:bg-[#10161D] text-center font-mono-num text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100 shadow-[0_1px_2px_rgba(28,25,23,0.04)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] hover:border-stone-400 dark:hover:border-[#3D4C5E] focus:outline-none focus:bg-white dark:focus:bg-[#131A22] focus:border-emerald-700 dark:focus:border-emerald-500 focus:ring-4 focus:ring-emerald-600/12 dark:focus:ring-emerald-500/15 transition-all"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 text-xs">
                    {resendSeconds > 0 ? (
                      <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                        Resend code in {resendSeconds}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        data-testid="wa-otp-resend-btn"
                        onClick={handleResendWhatsAppOtp}
                        className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {loading
                            ? 'Sending...'
                            : waOtpSent
                            ? 'Resend WhatsApp code'
                            : 'Send WhatsApp code'}
                        </span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    data-testid="wa-otp-verify-btn"
                    className={primaryContinueBtnClass}
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{loading ? 'Verifying WhatsApp...' : 'Verify WhatsApp & Continue'}</span>
                  </button>
                </form>
              </div>
            ) : (
              /* STEP 1 (NORMAL) OR STEP 2 OF 4 (GOOGLE) · SIGN IN OR OWNER REGISTRATION */
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-800 dark:text-amber-400">
                      {mode === 'register'
                        ? isGoogleFlow
                          ? 'Step 2 of 5 · Owner Details'
                          : 'Step 1 of 5 · Owner Details'
                        : 'Restaurant Owner & Staff'}
                    </div>
                    {isGoogleFlow && (
                      <button
                        type="button"
                        disabled={loading}
                        data-testid="google-step2-back-btn"
                        onClick={() => goBackOrTo(`/register${planQuery}`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>Back</span>
                      </button>
                    )}
                  </div>
                  <h1 className="font-display text-[22px] sm:text-2xl xl:text-[28px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                    {mode === 'login' ? 'Sign in to your workspace' : 'Create your restaurant'}
                  </h1>
                  <p className="text-[13px] xl:text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
                    {mode === 'login'
                      ? 'Welcome back. Enter your details to continue.'
                      : isGoogleFlow
                      ? 'Your email is verified with Google (no email OTP needed). Next, verify your WhatsApp number.'
                      : "Enter the owner details below. We'll verify your email first, then your WhatsApp number."}
                  </p>
                  {mode === 'register' && selectedPlanCode && (
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-400 pt-0.5">
                      Selected plan: {selectedPlanCode.toUpperCase()} · Monthly &amp; yearly available
                    </p>
                  )}
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mt-5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-700 dark:text-red-300 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                {mode === 'register' && !isGoogleFlow && (
                  <>
                    <div className="mt-4">
                      <button
                        type="button"
                        disabled={googleLoading || loading}
                        data-testid="auth-google-btn"
                        onClick={handleGoogleAuth}
                        className="w-full h-11 flex items-center justify-center gap-2.5 px-4 rounded-xl border border-stone-200/90 dark:border-[#26303D] bg-white dark:bg-[#151D27] hover:bg-stone-50 dark:hover:bg-[#1C2633] hover:border-stone-300 dark:hover:border-[#344254] active:scale-[0.99] text-sm font-medium text-stone-800 dark:text-stone-100 transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                      >
                        <GoogleBrandMark />
                        <span>{googleLoading ? 'Opening Google Sign-In...' : 'Sign up with Google'}</span>
                      </button>
                    </div>

                    <div className="relative flex items-center my-4">
                      <div className="flex-1 border-t border-stone-200/80 dark:border-[#222B37]" />
                      <span className="px-3 text-[11px] uppercase tracking-wider text-stone-400 dark:text-stone-500 whitespace-nowrap">
                        or register with details
                      </span>
                      <div className="flex-1 border-t border-stone-200/80 dark:border-[#222B37]" />
                    </div>
                  </>
                )}

                {/* Form */}
                <form
                  onSubmit={handleStep1OrLoginSubmit}
                  className={`${mode === 'login' || isGoogleFlow ? 'mt-5' : ''} ${mode === 'register' ? 'space-y-3.5' : 'space-y-4'}`}
                >
                  {mode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="auth-fullname"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Owner Full Name
                        </label>
                        <div className="relative">
                          <User
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-stone-500"
                          />
                          <input
                            id="auth-fullname"
                            type="text"
                            required
                            minLength={2}
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="e.g., Ananya Sharma"
                            className={`${inputClass} pl-10`}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-phone"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Mobile Number
                        </label>
                        <div className="relative">
                          <Phone
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-stone-500"
                          />
                          <input
                            id="auth-phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => {
                              setPhone(e.target.value);
                              setOtpVerified(false);
                              setWhatsappOtpToken('');
                              setWaOtpSent(false);
                            }}
                            placeholder="+91 98765 43210"
                            className={`${inputClass} pl-10`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="auth-email"
                        className="block text-xs font-semibold text-stone-700 dark:text-stone-200"
                      >
                        {mode === 'register' ? 'Owner Email' : 'Work Email'}
                      </label>
                      {isGoogleFlow && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>Locked to Google</span>
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Mail
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-stone-500"
                      />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        readOnly={isGoogleFlow}
                        disabled={isGoogleFlow}
                        aria-readonly={isGoogleFlow || undefined}
                        autoComplete="email"
                        value={isGoogleFlow && googleDraft ? googleDraft.email : email}
                          onChange={(e) => {
                            if (isGoogleFlow) return;
                            setEmail(e.target.value);
                            if (mode === 'register') {
                              setOtpVerified(false);
                              setEmailOtpToken('');
                            }
                          }}
                        placeholder={mode === 'register' ? 'owner@restaurant.com' : 'you@restaurant.com'}
                        className={`${inputClass} pl-10 ${
                          isGoogleFlow
                            ? 'opacity-80 cursor-not-allowed select-none bg-stone-50 dark:bg-[#141B23]'
                            : ''
                        }`}
                      />
                    </div>
                  </div>

                  <div className={mode === 'register' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start' : ''}>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200"
                        >
                          Password
                        </label>
                        {mode === 'register' ? (
                          <span className="text-[11px] text-stone-400 dark:text-stone-500">
                            Min. 8 chars
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-testid="forgot-password-link"
                            onClick={openForgotPassword}
                            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock
                          aria-hidden="true"
                          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-stone-500"
                        />
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={mode === 'register' ? 8 : 1}
                          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            mode === 'register' ? 'Min. 8 characters' : 'Enter your password'
                          }
                          className={`${inputClass} pl-10 pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {mode === 'register' && (
                      <div>
                        <label
                          htmlFor="auth-confirm-password"
                          className="block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5"
                        >
                          Re-enter Password
                        </label>
                        <div className="relative">
                          <Lock
                            aria-hidden="true"
                            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 dark:text-stone-500"
                          />
                          <input
                            id="auth-confirm-password"
                            type={showConfirmPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Confirm password"
                            className={`${inputClass} pl-10 pr-11 ${
                              passwordsMismatch
                                ? '!border-red-500 dark:!border-red-500 focus:!ring-red-500/15'
                                : passwordsMatch
                                ? '!border-emerald-600 dark:!border-emerald-500'
                                : ''
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                            aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {passwordsMismatch && (
                          <p
                            data-testid="password-mismatch-msg"
                            className="mt-1 text-xs font-medium text-red-600 dark:text-red-400"
                          >
                            Passwords do not match.
                          </p>
                        )}
                        {passwordsMatch && (
                          <p
                            data-testid="password-match-msg"
                            className="mt-1 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Passwords match</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={loading || googleLoading}
                      data-testid="auth-submit-btn"
                      className={primaryContinueBtnClass}
                    >
                      {mode === 'register' ? (
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      ) : (
                        <LogIn className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {loading
                          ? mode === 'register'
                            ? isGoogleFlow
                              ? 'Preparing WhatsApp code...'
                              : 'Sending email code...'
                            : 'Signing in...'
                          : mode === 'register'
                          ? isGoogleFlow
                            ? 'Continue to WhatsApp Verification'
                            : 'Continue to Verification'
                          : 'Sign In to Workspace'}
                      </span>
                    </button>
                  </div>
                </form>

                {mode === 'login' && (
                  <>
                    {/* Hairline Divider */}
                    <div className="relative flex items-center my-5">
                      <div className="flex-1 border-t border-stone-200/80 dark:border-[#222B37]" />
                      <span className="px-3 text-[11px] uppercase tracking-wider text-stone-400 dark:text-stone-500 whitespace-nowrap">
                        or
                      </span>
                      <div className="flex-1 border-t border-stone-200/80 dark:border-[#222B37]" />
                    </div>

                    {/* Google Sign-In Below Form on Login Page */}
                    <div>
                      <button
                        type="button"
                        disabled={googleLoading || loading}
                        data-testid="auth-google-btn"
                        onClick={handleGoogleAuth}
                        className="w-full h-11 sm:h-12 xl:h-[50px] flex items-center justify-center gap-2.5 px-4 rounded-xl border border-stone-200/90 dark:border-[#26303D] bg-white dark:bg-[#151D27] hover:bg-stone-50 dark:hover:bg-[#1C2633] hover:border-stone-300 dark:hover:border-[#344254] active:scale-[0.99] text-sm xl:text-[15px] font-medium text-stone-800 dark:text-stone-100 transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                      >
                        <GoogleBrandMark />
                        <span>
                          {googleLoading ? 'Opening Google Sign-In...' : 'Continue with Google'}
                        </span>
                      </button>
                    </div>
                  </>
                )}

                {/* Bottom Account Mode Switch */}
                {mode === 'login' ? (
                  <p className="mt-6 text-center text-xs text-stone-500 dark:text-stone-400">
                    New to RestoCraft?{' '}
                    <button
                      type="button"
                      data-testid="auth-switch-register-btn"
                      onClick={() => switchMode('register')}
                      className="inline-flex items-center ml-1 px-3 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-200/80 dark:hover:bg-amber-500/25 hover:border-amber-400 dark:hover:border-amber-400/50 shadow-[0_1px_2px_rgba(180,83,9,0.08)] transition-all cursor-pointer"
                    >
                      Register Restaurant
                    </button>
                  </p>
                ) : (
                  <p className="mt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                    Already have a workspace?{' '}
                    <button
                      type="button"
                      data-testid="auth-switch-login-btn"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center ml-1 px-3 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/35 font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-200/80 dark:hover:bg-amber-500/25 hover:border-amber-400 dark:hover:border-amber-400/50 shadow-[0_1px_2px_rgba(180,83,9,0.08)] transition-all cursor-pointer"
                    >
                      Sign In
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
          {mode === 'login' && !forgotStep && (
            <p className="mt-5 inline-flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-stone-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600/80 dark:text-emerald-400/80 shrink-0" />
              <span>Secured with 256-bit encryption · Role-based access</span>
            </p>
          )}
        </main>

        {/* Minimal Bottom Legal Bar */}
        <footer className="px-5 sm:px-8 py-3.5 flex items-center justify-center sm:justify-end text-[11px] text-stone-400 dark:text-stone-500 shrink-0">
          <div className="flex items-center gap-3 whitespace-nowrap">
            <Link to="/privacy" className="hover:text-stone-700 dark:hover:text-stone-300 transition-colors">
              Privacy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="hover:text-stone-700 dark:hover:text-stone-300 transition-colors">
              Terms
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/contact" className="hover:text-stone-700 dark:hover:text-stone-300 transition-colors">
              Support
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
