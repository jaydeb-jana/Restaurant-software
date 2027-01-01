import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq, gt, or, sql } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import {
  subscriptionPlans,
  tenants,
  branches,
  users,
  diningTables,
  customers,
  orders,
  reservations,
  teamInvitations,
  auditLogs,
  contactInquiries,
} from '../../db/schema.ts';
import { emitTenantEvent } from '../realtime.ts';
import {
  clearSessionCookie,
  createScopedToken,
  createSessionToken,
  hashPassword,
  inspectGoogleAccountForSessionCheck,
  isPlatformAdminUser,
  resolveOptionalSession,
  setSessionCookie,
  verifyPassword,
  verifyScopedToken,
} from '../../middleware/auth.ts';
import { hasReservationOverlap, isValidDishImageUrl } from '../../lib/restaurant-engine.ts';
import { fireAutoBroadcastForTenant } from '../autoBroadcastService.ts';
import {
  getDefaultPermissionsForRole,
  getRoleDefaultJobTitle,
  serializeCustomPermissions,
  TeamRoleId,
} from '../../lib/team-roles.ts';
import { findDuplicatePhoneAccount } from '../lib/phoneUniqueness.ts';
import {
  buildRegistrationOtpEmailContent,
  clearEmailOtpChallenge,
  createEmailOtpChallenge,
  createRegistrationEmailProofToken,
  createRegistrationWhatsAppProofToken,
  getTestModeStaticOtp,
  verifyEmailOtpChallenge,
  verifyRegistrationEmailProofToken,
  verifyRegistrationWhatsAppProofToken,
} from '../lib/emailOtp.ts';
import { isResendEmailConfigured, sendViaResend } from '../platformMessaging.ts';
import { sendWhatsAppOtpMessage } from '../lib/whatsappOtp.ts';
import { getPlatformSettings } from '../platformSettingsStore.ts';
import {
  checkCustomerRestriction,
  extractClientDeviceId,
  recordCustomerDeviceTouch,
} from '../customerAccess.ts';
import { recordAuditLog } from '../auditLog.ts';

export const publicAuthRouter = Router();

// ---------- PUBLIC LANDING DATA ----------

publicAuthRouter.get('/public/platform-config', async (_req, res) => {
  try {
    const s = await getPlatformSettings();
    res.json({
      brandName: s.brandName,
      tagline: s.tagline,
      supportEmail: s.supportEmail,
      supportPhone: s.supportPhone,
      registrationsEnabled: s.registrationsEnabled,
      maintenanceMode: s.maintenanceMode,
      maintenanceMessage: s.maintenanceMessage,
      publicBannerEnabled: s.publicBannerEnabled,
      publicBannerText: s.publicBannerText,
      publicBannerTone: s.publicBannerTone,
      featureFlags: s.featureFlagsJson,
      defaultTrialDays: s.defaultTrialDays,
    });
  } catch (error) {
    console.error('Platform config load failed:', error);
    res.status(500).json({ error: 'Failed to load platform configuration.' });
  }
});

publicAuthRouter.get('/public/landing', async (_req, res) => {
  try {
    const [plans, allTenants, allBranches, settings] = await Promise.all([
      db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isActive, true))
        .orderBy(subscriptionPlans.monthlyPriceInr),
      db.select({ id: tenants.id }).from(tenants),
      db.select({ id: branches.id }).from(branches),
      getPlatformSettings(),
    ]);

    res.json({
      plans,
      stats: {
        activeWorkspaces: allTenants.length,
        connectedBranches: allBranches.length,
        sampleQrToken: 'SE-BLR-T1-A9X2',
      },
      platform: {
        brandName: settings.brandName,
        tagline: settings.tagline,
        supportEmail: settings.supportEmail,
        supportPhone: settings.supportPhone,
        registrationsEnabled: settings.registrationsEnabled,
        maintenanceMode: settings.maintenanceMode,
        maintenanceMessage: settings.maintenanceMessage,
        publicBannerEnabled: settings.publicBannerEnabled,
        publicBannerText: settings.publicBannerText,
        publicBannerTone: settings.publicBannerTone,
        defaultTrialDays: settings.defaultTrialDays,
      },
    });
  } catch (error) {
    console.error('Public landing load failed:', error);
    res.status(500).json({ error: 'Failed to load platform pricing and details.' });
  }
});

publicAuthRouter.post('/public/contact', async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Please enter your full name').max(120),
      email: z.string().trim().email('Please enter a valid email address').max(140),
      phone: z
        .string()
        .trim()
        .max(30)
        .refine(
          (val) => !val || val.replace(/\D/g, '').length >= 7,
          'Enter a valid phone or WhatsApp number'
        )
        .optional()
        .default(''),
      restaurantName: z.string().trim().max(140).optional().default(''),
      outletsCount: z
        .enum(['1', '2-5', '6-20', '20+'])
        .optional()
        .default('1'),
      topic: z
        .enum([
          'Sales & Demo',
          'Enterprise Multi-Branch',
          'Onboarding Support',
          'Billing & Plans',
          'Partnership',
        ])
        .optional()
        .default('Sales & Demo'),
      message: z
        .string()
        .trim()
        .min(10, 'Please include at least 10 characters describing your inquiry')
        .max(2000),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your contact form details.',
      });
    }

    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const referenceId = `RC-INQ-${new Date().getFullYear()}-${suffix}`;

    const [created] = await db
      .insert(contactInquiries)
      .values({
        referenceId,
        fullName: parsed.data.fullName,
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone || '',
        restaurantName: parsed.data.restaurantName || '',
        outletsCount: parsed.data.outletsCount,
        topic: parsed.data.topic,
        message: parsed.data.message,
        status: 'new',
      })
      .returning();

    await db
      .insert(auditLogs)
      .values({
        tenantId: null,
        actorEmail: parsed.data.email.toLowerCase(),
        actorRole: 'public_lead',
        action: 'PUBLIC_CONTACT_INQUIRY',
        entityType: 'contact_inquiry',
        entityId: referenceId,
        details: `${parsed.data.topic} · ${parsed.data.restaurantName || 'Independent'} (${parsed.data.outletsCount} outlet(s))`,
      })
      .catch(() => {});

    res.status(201).json({
      ok: true,
      referenceId: created.referenceId,
      createdAt: created.createdAt,
      message: 'Your message has been received. Our team will respond within 4 business hours.',
    });
  } catch (error) {
    console.error('Public contact inquiry failed:', error);
    res.status(500).json({ error: 'Unable to submit your message right now. Please try again.' });
  }
});

// ---------- SESSION CHECK & LOGOUT ----------

publicAuthRouter.get('/auth/session', async (req, res) => {
  try {
    const checkOnly = req.query.checkOnly === '1' || req.query.checkOnly === 'true';
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (checkOnly && bearerToken && !bearerToken.startsWith('ros_')) {
      const check = await inspectGoogleAccountForSessionCheck(bearerToken);
      if (check.status === 'invalid_token') {
        return res.status(401).json({
          authenticated: false,
          error: check.message,
          user: null,
        });
      }
      if (check.status === 'email_unverified') {
        return res.status(403).json({
          authenticated: false,
          emailExists: false,
          reason: 'email_unverified',
          error: check.message,
          user: null,
        });
      }
      if (check.status === 'exists_blocked' || check.status === 'exists_customer' || check.status === 'exists_password_account') {
        return res.json({
          authenticated: false,
          emailExists: true,
          reason: check.reason,
          email: check.email,
          message: check.message,
          user: null,
        });
      }
      if (check.status === 'new_account') {
        return res.json({
          authenticated: false,
          emailExists: false,
          email: check.email,
          user: null,
        });
      }
      // check.status === 'session_ready' falls through to resolveOptionalSession to return active session (and link invited team members)
    }

    const session = await resolveOptionalSession(req, { autoProvision: false });
    if (!session) {
      return res.json({ authenticated: false, emailExists: false, user: null });
    }
    return res.json({
      authenticated: true,
      emailExists: true,
      user: {
        userId: session.userId,
        uid: session.uid,
        email: session.email,
        fullName: session.fullName,
        avatarUrl: session.avatarUrl,
        role: session.role,
        tenantId: session.tenantId,
        branchId: session.branchId,
        authProvider: session.authProvider,
        isPlatformAdmin: session.isPlatformAdmin,
      },
    });
  } catch (error) {
    console.error('Session check failed:', error);
    return res.status(500).json({ authenticated: false, error: 'Unable to verify your session right now.', user: null });
  }
});

publicAuthRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- RESTAURANT OWNER & STAFF PORTAL AUTH ----------

const ownerRegisterBaseSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter owner full name').max(100),
  state: z.string().trim().min(2, 'Select your state').max(80).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().min(5, 'Enter your full address').max(260).optional(),
  phone: z
    .string()
    .trim()
    .max(25)
    .refine(
      (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
      'Enter a valid 10-digit mobile number'
    ),
  restaurantName: z.string().trim().max(120).optional(),
  email: z.string().trim().email('Enter a valid owner email address').max(140),
  password: z.string().max(128).optional().default(''),
  confirmPassword: z.string().max(128).optional(),
  googleIdToken: z.string().trim().optional().default(''),
  planCode: z.string().trim().max(40).optional(),
  channel: z.enum(['email', 'whatsapp']).optional().default('email'),
});

async function verifyGoogleRegistrationToken(
  googleIdToken: string,
  expectedEmail: string
): Promise<
  | { status: 'ok'; uid: string; email: string; picture: string }
  | { status: 'mismatch' }
  | { status: 'invalid' }
> {
  try {
    const decoded = await adminAuth.verifyIdToken(googleIdToken);
    const tokenEmail = (decoded.email || '').trim().toLowerCase();
    if (!tokenEmail || decoded.email_verified === false) {
      return { status: 'invalid' };
    }
    if (tokenEmail !== expectedEmail.trim().toLowerCase()) {
      return { status: 'mismatch' };
    }
    return {
      status: 'ok',
      uid: decoded.uid,
      email: tokenEmail,
      picture: decoded.picture || '',
    };
  } catch {
    return { status: 'invalid' };
  }
}

publicAuthRouter.post('/auth/register/prepare', async (req, res) => {
  try {
    const platformSettings = await getPlatformSettings();
    if (!platformSettings.registrationsEnabled) {
      return res.status(403).json({
        error: 'New restaurant registrations are temporarily paused by the administrator.',
      });
    }
    const parsed = ownerRegisterBaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
    }

    if (parsed.data.password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    if (parsed.data.confirmPassword !== undefined && parsed.data.password !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    let verifiedGoogle: { uid: string; email: string; picture: string } | null = null;
    if (parsed.data.googleIdToken) {
      const check = await verifyGoogleRegistrationToken(
        parsed.data.googleIdToken,
        parsed.data.email
      );
      if (check.status === 'mismatch') {
        return res.status(403).json({ error: 'Google email cannot be changed.' });
      }
      if (check.status !== 'ok') {
        return res.status(401).json({ error: 'Google verification failed. Please sign in with Google again.' });
      }
      verifiedGoogle = { uid: check.uid, email: check.email, picture: check.picture };
    }

    const normalizedEmail = verifiedGoogle ? verifiedGoogle.email : parsed.data.email.toLowerCase();
    const existing = await db
      .select()
      .from(users)
      .where(
        verifiedGoogle
          ? or(eq(users.email, normalizedEmail), eq(users.uid, verifiedGoogle.uid))
          : eq(users.email, normalizedEmail)
      )
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error:
          duplicatePhone.source === 'invite'
            ? 'This mobile number already has an active team invitation. Please use a different mobile number.'
            : 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    // Google accounts already have a verified email — skip email OTP, still require WhatsApp OTP
    if (verifiedGoogle) {
      return res.json({
        ok: true,
        otpRequired: true,
        emailOtpRequired: false,
        whatsappOtpRequired: true,
        channel: 'google_verified',
        email: normalizedEmail,
      });
    }

    const requestedChannel: 'email' | 'whatsapp' =
      parsed.data.channel === 'whatsapp' ? 'whatsapp' : 'email';
    const staticTestOtp = getTestModeStaticOtp();

    if (staticTestOtp) {
      const challenge = createEmailOtpChallenge(normalizedEmail, {
        channel: requestedChannel,
        enforceCooldown: false,
        fixedOtp: staticTestOtp,
      });
      if (!challenge.ok) {
        return res.status(429).json({
          error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new verification code.`,
          retryAfterSeconds: challenge.retryAfterSeconds,
        });
      }
      return res.json({
        ok: true,
        otpRequired: true,
        channel: requestedChannel,
        deliverySkipped: true,
        testHint: staticTestOtp,
        phone: requestedChannel === 'whatsapp' ? parsed.data.phone : undefined,
        email: normalizedEmail,
        expiresInSeconds: challenge.expiresInSeconds,
      });
    }

    if (requestedChannel === 'whatsapp') {
      const challenge = createEmailOtpChallenge(normalizedEmail, { channel: 'whatsapp' });
      if (!challenge.ok) {
        return res.status(429).json({
          error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new WhatsApp code.`,
          retryAfterSeconds: challenge.retryAfterSeconds,
        });
      }

      const sentWa = await sendWhatsAppOtpMessage({
        phone: parsed.data.phone,
        otp: challenge.otp,
        fullName: parsed.data.fullName,
        brandName: platformSettings.brandName || 'RestoCraft',
        expiresMinutes: Math.max(1, Math.round(challenge.expiresInSeconds / 60)),
        purpose: 'register',
      });

      if (!sentWa.ok) {
        clearEmailOtpChallenge(normalizedEmail);
        return res.status(sentWa.status).json({ error: sentWa.error });
      }

      return res.json({
        ok: true,
        otpRequired: true,
        channel: 'whatsapp',
        phone: parsed.data.phone,
        email: normalizedEmail,
        expiresInSeconds: challenge.expiresInSeconds,
      });
    }

    const emailConfigured = await isResendEmailConfigured();
    if (!emailConfigured) {
      return res.status(503).json({
        error:
          'Email OTP service is not configured yet. Please configure Resend Email in Admin → Connect, or use Sign up with Google.',
      });
    }

    const challenge = createEmailOtpChallenge(normalizedEmail, { channel: 'email' });
    if (!challenge.ok) {
      return res.status(429).json({
        error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new verification code.`,
        retryAfterSeconds: challenge.retryAfterSeconds,
      });
    }

    const emailContent = buildRegistrationOtpEmailContent({
      fullName: parsed.data.fullName,
      otp: challenge.otp,
      expiresMinutes: Math.max(1, Math.round(challenge.expiresInSeconds / 60)),
      brandName: platformSettings.brandName || 'RestoCraft',
    });

    const sent = await sendViaResend({
      to: normalizedEmail,
      subject: emailContent.subject,
      text: emailContent.text,
      html: emailContent.html,
    });

    if (!sent.ok) {
      clearEmailOtpChallenge(normalizedEmail);
      console.error('Register email OTP send failed:', sent.error);
      return res.status(502).json({
        error:
          'Could not send the verification email right now. Please check the email address and Resend configuration, or try Sign up with Google.',
      });
    }

    return res.json({
      ok: true,
      otpRequired: true,
      channel: 'email',
      email: normalizedEmail,
      expiresInSeconds: challenge.expiresInSeconds,
    });
  } catch (err) {
    console.error('Register prepare error:', err);
    return res.status(500).json({ error: 'Unable to send email verification code. Please try again.' });
  }
});

publicAuthRouter.post('/auth/register/verify-otp', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid owner email address').max(140),
      phone: z.string().trim().max(25).optional(),
      otp: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter the 6-digit verification code sent to your email.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification request.' });
    }
    const normalizedEmail = parsed.data.email.toLowerCase();
    const verification = verifyEmailOtpChallenge(normalizedEmail, parsed.data.otp);
    if (!verification.ok) {
      return res.status(400).json({
        error: verification.message,
      });
    }
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }
    if (parsed.data.phone) {
      const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
      if (duplicatePhone.duplicate) {
        return res.status(409).json({
          error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
        });
      }
    }
    const emailOtpToken = createRegistrationEmailProofToken(normalizedEmail);
    return res.json({ ok: true, verified: true, channel: 'email', emailOtpToken });
  } catch (err) {
    console.error('Register verify OTP error:', err);
    return res.status(500).json({ error: 'Unable to verify code right now.' });
  }
});

publicAuthRouter.post('/auth/register/send-whatsapp-otp', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid owner email address').max(140),
      fullName: z.string().trim().max(100).optional().default(''),
      phone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
          'Enter a valid 10-digit WhatsApp mobile number.'
        ),
      emailOtpToken: z.string().trim().max(600).optional().default(''),
      googleIdToken: z.string().trim().max(4000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid WhatsApp verification request.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    let emailProofOk = false;
    if (parsed.data.googleIdToken) {
      const check = await verifyGoogleRegistrationToken(parsed.data.googleIdToken, normalizedEmail);
      if (check.status === 'mismatch') {
        return res.status(403).json({ error: 'Google email cannot be changed.' });
      }
      if (check.status !== 'ok') {
        return res.status(401).json({ error: 'Google verification expired. Please sign in with Google again.' });
      }
      emailProofOk = true;
    } else if (parsed.data.emailOtpToken) {
      emailProofOk = verifyRegistrationEmailProofToken(parsed.data.emailOtpToken, normalizedEmail);
    }

    if (!emailProofOk) {
      return res.status(403).json({
        error: 'Verify your email address first before requesting a WhatsApp OTP.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error:
          duplicatePhone.source === 'invite'
            ? 'This mobile number already has an active team invitation. Please use a different mobile number.'
            : 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const platformSettings = await getPlatformSettings();
    const challengeKey = `reg_wa:${normalizedEmail}`;
    const staticTestOtp = getTestModeStaticOtp();
    if (staticTestOtp) {
      const challenge = createEmailOtpChallenge(challengeKey, {
        channel: 'whatsapp',
        enforceCooldown: false,
        fixedOtp: staticTestOtp,
      });
      if (!challenge.ok) {
        return res.status(429).json({
          error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new WhatsApp code.`,
          retryAfterSeconds: challenge.retryAfterSeconds,
        });
      }
      return res.json({
        ok: true,
        sent: true,
        channel: 'whatsapp',
        deliverySkipped: true,
        testHint: staticTestOtp,
        phone: parsed.data.phone,
        expiresInSeconds: challenge.expiresInSeconds,
      });
    }

    const challenge = createEmailOtpChallenge(challengeKey, { channel: 'whatsapp' });
    if (!challenge.ok) {
      return res.status(429).json({
        error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new WhatsApp code.`,
        retryAfterSeconds: challenge.retryAfterSeconds,
      });
    }

    const sentWa = await sendWhatsAppOtpMessage({
      phone: parsed.data.phone,
      otp: challenge.otp,
      fullName: parsed.data.fullName,
      brandName: platformSettings.brandName || 'RestoCraft',
      expiresMinutes: Math.max(1, Math.round(challenge.expiresInSeconds / 60)),
      purpose: 'register',
    });

    if (!sentWa.ok) {
      clearEmailOtpChallenge(challengeKey);
      return res.status(sentWa.status).json({ error: sentWa.error });
    }

    return res.json({
      ok: true,
      sent: true,
      channel: 'whatsapp',
      phone: parsed.data.phone,
      expiresInSeconds: challenge.expiresInSeconds,
    });
  } catch (err) {
    console.error('Register send WhatsApp OTP error:', err);
    return res.status(500).json({ error: 'Unable to send WhatsApp verification code. Please try again.' });
  }
});

publicAuthRouter.post('/auth/register/verify-whatsapp-otp', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid owner email address').max(140),
      phone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
          'Enter a valid 10-digit WhatsApp mobile number.'
        ),
      otp: z
        .string()
        .trim()
        .regex(/^\d{6}$/, 'Enter the 6-digit verification code sent to your WhatsApp.'),
      emailOtpToken: z.string().trim().max(600).optional().default(''),
      googleIdToken: z.string().trim().max(4000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification request.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    let emailProofOk = false;
    if (parsed.data.googleIdToken) {
      const check = await verifyGoogleRegistrationToken(parsed.data.googleIdToken, normalizedEmail);
      if (check.status === 'mismatch') {
        return res.status(403).json({ error: 'Google email cannot be changed.' });
      }
      if (check.status !== 'ok') {
        return res.status(401).json({ error: 'Google verification expired. Please sign in with Google again.' });
      }
      emailProofOk = true;
    } else if (parsed.data.emailOtpToken) {
      emailProofOk = verifyRegistrationEmailProofToken(parsed.data.emailOtpToken, normalizedEmail);
    }

    if (!emailProofOk) {
      return res.status(403).json({
        error: 'Verify your email address first before verifying your WhatsApp number.',
      });
    }

    const verification = verifyEmailOtpChallenge(`reg_wa:${normalizedEmail}`, parsed.data.otp);
    if (!verification.ok) {
      return res.status(400).json({ error: verification.message });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const whatsappOtpToken = createRegistrationWhatsAppProofToken(normalizedEmail, parsed.data.phone);
    return res.json({ ok: true, verified: true, channel: 'whatsapp', whatsappOtpToken });
  } catch (err) {
    console.error('Register verify WhatsApp OTP error:', err);
    return res.status(500).json({ error: 'Unable to verify WhatsApp code right now.' });
  }
});

publicAuthRouter.post('/auth/register', async (req, res) => {
  try {
    const platformSettings = await getPlatformSettings();
    if (!platformSettings.registrationsEnabled) {
      return res.status(403).json({
        error: 'New restaurant registrations are temporarily paused by the administrator.',
      });
    }
    const schema = ownerRegisterBaseSchema.extend({
      otp: z.string().trim().max(12).optional().default(''),
      emailOtpToken: z.string().trim().max(600).optional().default(''),
      whatsappOtpToken: z.string().trim().max(600).optional().default(''),
      restaurantName: z.string().trim().min(2, 'Enter your restaurant or business name').max(120),
      state: z.string().trim().min(2, 'Select your business state').max(80),
      city: z.string().trim().max(80).optional().default(''),
      address: z.string().trim().min(5, 'Enter your complete business address').max(260),
      businessPhone: z
        .string()
        .trim()
        .max(25)
        .refine(
          (val) => Boolean(val && val.replace(/\D/g, '').length >= 10),
          'Enter a valid 10-digit business public mobile number'
        ),
      businessEmail: z.string().trim().email('Enter a valid business public email').max(140).optional().or(z.literal('')),
      businessHours: z.string().trim().max(80).optional().default(''),
      taxRatePercent: z.number().min(0).max(28).optional().default(0),
      taxInclusive: z.boolean().optional().default(false),
      gstin: z.string().trim().max(30).optional().default(''),
      upiId: z
        .string()
        .trim()
        .max(120)
        .refine(
          (val) => val === '' || /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(val),
          'Enter a valid UPI ID (for example: restaurant@okaxis).'
        )
        .optional()
        .default(''),
      description: z.string().trim().max(500).optional().default(''),
      logoUrl: z
        .string()
        .trim()
        .refine((val) => val === '' || isValidDishImageUrl(val), 'Logo must be a valid PNG, JPG, or WEBP image.')
        .optional()
        .default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Complete all required business details.' });
    }

    if (parsed.data.password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    if (parsed.data.confirmPassword !== undefined && parsed.data.password !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    let verifiedGoogle: { uid: string; email: string; picture: string } | null = null;
    if (parsed.data.googleIdToken) {
      const check = await verifyGoogleRegistrationToken(
        parsed.data.googleIdToken,
        parsed.data.email
      );
      if (check.status === 'mismatch') {
        return res.status(403).json({ error: 'Google email cannot be changed.' });
      }
      if (check.status !== 'ok') {
        return res.status(401).json({ error: 'Google authentication expired. Please re-verify with Google.' });
      }
      verifiedGoogle = { uid: check.uid, email: check.email, picture: check.picture };
    }

    // Email OTP is skipped for Google-verified emails; WhatsApp OTP is required for ALL registrations
    const normalizedCheckEmail = (verifiedGoogle ? verifiedGoogle.email : parsed.data.email).trim().toLowerCase();
    if (!verifiedGoogle) {
      const emailProofValid = parsed.data.emailOtpToken
        ? verifyRegistrationEmailProofToken(parsed.data.emailOtpToken, normalizedCheckEmail)
        : false;
      if (!emailProofValid) {
        return res.status(400).json({
          error: 'Please verify your email address with the 6-digit OTP code before creating your account.',
        });
      }
    }
    const waProofValid = parsed.data.whatsappOtpToken
      ? verifyRegistrationWhatsAppProofToken(
          parsed.data.whatsappOtpToken,
          normalizedCheckEmail,
          parsed.data.phone
        )
      : false;
    if (!waProofValid) {
      return res.status(400).json({
        error: 'Please verify your WhatsApp mobile number with the 6-digit OTP code before creating your account.',
      });
    }

    const resolvedState = parsed.data.state.trim();
    const resolvedCity = (parsed.data.city || '').trim();
    const rawAddress = parsed.data.address.trim();
    const resolvedAddress = [rawAddress, resolvedCity, resolvedState]
      .filter((part, idx) => Boolean(part) && (idx === 0 || !rawAddress.toLowerCase().includes(part.toLowerCase())))
      .filter(Boolean)
      .join(', ');
    const resolvedRestaurantName = parsed.data.restaurantName.trim();
    const resolvedBusinessPhone = parsed.data.businessPhone.trim();
    const normalizedEmail = verifiedGoogle ? verifiedGoogle.email : parsed.data.email.toLowerCase();
    const resolvedBusinessEmail = (parsed.data.businessEmail || '').trim().toLowerCase();

    const existing = await db
      .select()
      .from(users)
      .where(
        verifiedGoogle
          ? or(eq(users.email, normalizedEmail), eq(users.uid, verifiedGoogle.uid))
          : eq(users.email, normalizedEmail)
      )
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error:
          duplicatePhone.source === 'invite'
            ? 'This mobile number already has an active team invitation. Please use a different mobile number.'
            : 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const allPlans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceInr);
    const chosenPlan =
      allPlans.find((p) => p.code === parsed.data.planCode) || allPlans[1] || allPlans[0];

    const baseSlug =
      resolvedRestaurantName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'restaurant';
    const uniqueSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

    const initialSocial: {
      upiId?: string;
      taxInclusive: boolean;
    } = {
      taxInclusive: parsed.data.taxInclusive,
    };
    if (parsed.data.upiId) {
      initialSocial.upiId = parsed.data.upiId.toLowerCase();
    }

    const [createdTenant] = await db
      .insert(tenants)
      .values({
        slug: uniqueSlug,
        name: resolvedRestaurantName,
        tagline: '',
        description: parsed.data.description || '',
        logoUrl: parsed.data.logoUrl || '',
        coverImageUrl: '',
        brandColor: '#B45309',
        email: resolvedBusinessEmail,
        phone: resolvedBusinessPhone,
        address: resolvedAddress,
        gstin: parsed.data.gstin.toUpperCase(),
        businessHours: parsed.data.businessHours || '',
        currency: 'INR',
        taxRatePercent: parsed.data.taxRatePercent,
        serviceChargePercent: 0,
        status: 'trial',
        planId: chosenPlan?.id ?? null,
        billingCycle: 'monthly',
        trialEndsAt: new Date(Date.now() + platformSettings.defaultTrialDays * 86400000),
        onlineOrderingEnabled: false,
        deliveryChargeInr: 0,
        loyaltyPointsPer100Inr: 0,
        loyaltyRedeemValueInr: 0,
        socialLinksJson: initialSocial,
      })
      .returning();

    const [createdBranch] = await db
      .insert(branches)
      .values({
        tenantId: createdTenant.id,
        slug: 'main-outlet',
        name: resolvedCity || resolvedState ? `${resolvedCity || resolvedState} Main Outlet` : 'Main Outlet',
        city: resolvedCity || resolvedState,
        address: resolvedAddress,
        phone: resolvedBusinessPhone,
        managerName: parsed.data.fullName,
        openingHours: parsed.data.businessHours || '',
      })
      .returning();

    const uid = verifiedGoogle ? verifiedGoogle.uid : `owner-${crypto.randomUUID()}`;
    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || '',
        avatarUrl: verifiedGoogle ? verifiedGoogle.picture : '',
        tenantId: createdTenant.id,
        branchId: createdBranch.id,
        role: 'owner',
        jobTitle: 'Founder & Owner',
        responsibilitiesJson: ['owner', 'manager'],
        permissionsJson: ['*'],
      })
      .returning();

    const token = createSessionToken({
      userId: createdUser.id,
      uid: createdUser.uid,
      tenantId: createdTenant.id,
    });
    setSessionCookie(req, res, token);

    void fireAutoBroadcastForTenant({
      triggerKey: 'new_account_created',
      tenantId: createdTenant.id,
    }).catch((err) => console.error('Auto broadcast (new_account_created) failed:', err));

    return res.status(201).json({
      token,
      user: {
        userId: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        fullName: createdUser.fullName,
        avatarUrl: createdUser.avatarUrl,
        role: createdUser.role,
        tenantId: createdTenant.id,
        branchId: createdBranch.id,
        authProvider: verifiedGoogle ? ('google' as const) : ('password' as const),
      },
      tenant: {
        id: createdTenant.id,
        slug: createdTenant.slug,
        name: createdTenant.name,
        logoUrl: createdTenant.logoUrl,
      },
    });
  } catch (error) {
    console.error('Owner registration error:', error);
    return res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
  }
});

publicAuthRouter.post('/auth/login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid email address'),
      password: z.string().min(1, 'Enter your password'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const candidates = await db.select().from(users).where(eq(users.email, normalizedEmail));
    const user = candidates.find(
      (u) => u.passwordHash && verifyPassword(parsed.data.password, u.passwordHash)
    );

    if (!user) {
      void recordAuditLog({
        tenantId: candidates[0]?.tenantId ?? null,
        actorEmail: normalizedEmail,
        actorRole: 'unknown',
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        entityId: normalizedEmail,
        req,
        details: `Failed sign-in attempt for ${normalizedEmail}`,
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.role === 'customer') {
      return res.status(403).json({
        error: 'This is a Dining Customer account. Please sign in through the dedicated Customer Portal.',
      });
    }
    if (user.status === 'inactive') {
      return res.status(403).json({ error: 'This account is inactive. Contact your restaurant administrator.' });
    }

    const tenantId = user.tenantId || 1;
    const token = createSessionToken({
      userId: user.id,
      uid: user.uid,
      tenantId,
    });
    setSessionCookie(req, res, token);

    return res.json({
      token,
      user: {
        userId: user.id,
        uid: user.uid,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        tenantId,
        branchId: user.branchId,
        authProvider: 'password' as const,
      },
    });
  } catch (error) {
    console.error('Owner login error:', error);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

// ---------- DEDICATED PLATFORM ADMIN (/admin) AUTH & FIRST-RUN SETUP ----------

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function getPlatformAdminAccounts() {
  const allUsers = await db.select().from(users);
  return allUsers.filter((u) =>
    isPlatformAdminUser({
      role: u.role,
      responsibilitiesJson: u.responsibilitiesJson,
      email: u.email,
    })
  );
}

publicAuthRouter.get('/admin-auth/status', async (_req, res) => {
  try {
    const admins = await getPlatformAdminAccounts();
    const envPasscodeConfigured = getEnvAdminPasscode().length > 0;
    const hasAdminPassword = admins.some((u) => Boolean(u.passwordHash && u.passwordHash.length > 0));
    const primaryAdmin = admins[0];

    res.json({
      envPasscodeConfigured,
      hasAdminPassword,
      needsSetup: !envPasscodeConfigured && !hasAdminPassword,
      primaryEmailHint: primaryAdmin?.email || 'help.ecomart01@gmail.com',
    });
  } catch (error) {
    console.error('Admin auth status failed:', error);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

publicAuthRouter.post('/admin-auth/setup', async (req, res) => {
  try {
    const envPasscodeConfigured = getEnvAdminPasscode().length > 0;
    if (envPasscodeConfigured) {
      return res.status(403).json({
        error: 'Admin passcode is managed by server environment configuration.',
      });
    }

    const admins = await getPlatformAdminAccounts();
    const alreadyClaimed = admins.some((u) => Boolean(u.passwordHash && u.passwordHash.length > 0));
    if (alreadyClaimed) {
      return res.status(403).json({
        error: 'Admin password is already set. Please sign in instead.',
      });
    }

    const schema = z.object({
      email: z.string().trim().email('Enter a valid admin email address').max(140),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
      confirmPassword: z.string().min(8, 'Confirm your password').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Enter a valid email and password.',
      });
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const emailLower = parsed.data.email.toLowerCase();
    const matchingAdmin = admins.find((u) => u.email.toLowerCase() === emailLower);
    if (!matchingAdmin) {
      return res.status(403).json({
        error: 'Enter the primary platform admin email address to complete first-time setup.',
      });
    }

    const nextResponsibilities = Array.from(
      new Set([...(matchingAdmin.responsibilitiesJson || []), 'super_admin'])
    );
    const newHash = hashPassword(parsed.data.password);

    const [updated] = await db
      .update(users)
      .set({
        passwordHash: newHash,
        responsibilitiesJson: nextResponsibilities,
        status: 'active',
      })
      .where(eq(users.id, matchingAdmin.id))
      .returning();

    const tenantId = updated.tenantId || 1;
    const token = createSessionToken({
      userId: updated.id,
      uid: updated.uid,
      tenantId,
    });
    setSessionCookie(req, res, token);

    await db
      .insert(auditLogs)
      .values({
        tenantId: null,
        actorEmail: updated.email,
        actorRole: 'super_admin',
        action: 'ADMIN_PASSWORD_CLAIMED',
        entityType: 'user',
        entityId: String(updated.id),
        details: 'First-run platform admin password configured',
      })
      .catch(() => {});

    return res.status(201).json({
      token,
      user: {
        userId: updated.id,
        uid: updated.uid,
        email: updated.email,
        fullName: updated.fullName,
        avatarUrl: updated.avatarUrl,
        role: updated.role,
        tenantId,
        branchId: updated.branchId,
        authProvider: 'password' as const,
        isPlatformAdmin: true,
      },
    });
  } catch (error) {
    console.error('Admin setup failed:', error);
    return res.status(500).json({ error: 'Failed to set admin password.' });
  }
});

publicAuthRouter.post('/admin-auth/login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
      password: z.string().min(1, 'Enter your password'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const envPasscode = getEnvAdminPasscode();
    const admins = await getPlatformAdminAccounts();
    const hasAnyDbPassword = admins.some((u) => Boolean(u.passwordHash && u.passwordHash.trim().length > 0));
    const emailLower = (parsed.data.email || '').trim().toLowerCase();

    let matchedAdmin: typeof users.$inferSelect | undefined;

    if (!hasAnyDbPassword && envPasscode && timingSafeTextEqual(parsed.data.password, envPasscode)) {
      matchedAdmin =
        (emailLower ? admins.find((u) => u.email.toLowerCase() === emailLower) : undefined) ||
        admins[0];
    } else if (emailLower) {
      matchedAdmin = admins.find(
        (u) =>
          u.email.toLowerCase() === emailLower &&
          Boolean(u.passwordHash) &&
          verifyPassword(parsed.data.password, u.passwordHash)
      );
    }

    if (!matchedAdmin || matchedAdmin.status === 'inactive') {
      void recordAuditLog({
        tenantId: null,
        actorEmail: emailLower || 'unknown-admin',
        actorRole: 'unknown',
        action: 'ADMIN_LOGIN_FAILED',
        entityType: 'auth',
        entityId: emailLower || 'admin',
        req,
        details: `Failed Super Admin login attempt${emailLower ? ` for ${emailLower}` : ''}`,
      });
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    const tenantId = matchedAdmin.tenantId || 1;
    const token = createSessionToken({
      userId: matchedAdmin.id,
      uid: matchedAdmin.uid,
      tenantId,
    });
    setSessionCookie(req, res, token);

    void recordAuditLog({
      tenantId: null,
      actorUserId: matchedAdmin.id,
      actorName: matchedAdmin.fullName,
      actorEmail: matchedAdmin.email,
      actorRole: 'super_admin',
      action: 'ADMIN_LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: String(matchedAdmin.id),
      req,
      details: `Super Admin signed in`,
    });

    return res.json({
      token,
      user: {
        userId: matchedAdmin.id,
        uid: matchedAdmin.uid,
        email: matchedAdmin.email,
        fullName: matchedAdmin.fullName,
        avatarUrl: matchedAdmin.avatarUrl,
        role: matchedAdmin.role,
        tenantId,
        branchId: matchedAdmin.branchId,
        authProvider: 'password' as const,
        isPlatformAdmin: true,
      },
    });
  } catch (error) {
    console.error('Admin login failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

publicAuthRouter.post('/admin-auth/google', async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ error: 'Missing Google sign-in token.' });
    }
    const decoded = await adminAuth.verifyIdToken(idToken);
    const emailLower = (decoded.email || '').trim().toLowerCase();
    if (!emailLower) {
      return res.status(401).json({ error: 'Google account has no verified email.' });
    }

    const admins = await getPlatformAdminAccounts();
    const matched =
      admins.find((u) => u.uid === decoded.uid) ||
      admins.find((u) => u.email.toLowerCase() === emailLower);

    if (!matched || matched.status === 'inactive') {
      return res.status(403).json({
        error: `${emailLower} does not have Platform Admin access.`,
      });
    }

    const tenantId = matched.tenantId || 1;
    const token = createSessionToken({
      userId: matched.id,
      uid: matched.uid,
      tenantId,
    });
    setSessionCookie(req, res, token);

    return res.json({
      token,
      user: {
        userId: matched.id,
        uid: matched.uid,
        email: matched.email,
        fullName: matched.fullName,
        avatarUrl: decoded.picture || matched.avatarUrl,
        role: matched.role,
        tenantId,
        branchId: matched.branchId,
        authProvider: 'google' as const,
        isPlatformAdmin: true,
      },
    });
  } catch (error) {
    console.error('Admin Google sign-in failed:', error);
    return res.status(401).json({ error: 'Google verification failed. Please try again.' });
  }
});

// ---------- FORGOT PASSWORD & ACCOUNT RECOVERY ----------

function maskNameForRecovery(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'Account Owner';
  return words
    .map((word) => {
      if (word.length <= 2) return `${word[0]}•`;
      const visible = word.slice(0, 2);
      const hiddenCount = Math.min(4, word.length - 2);
      return `${visible}${'•'.repeat(hiddenCount)}`;
    })
    .join(' ');
}

function maskEmailForRecovery(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '••••@••••';
  const [local, domain] = parts;
  const maskedLocal =
    local.length <= 2 ? `${local[0] || '•'}•••` : `${local.slice(0, 2)}${'•'.repeat(Math.min(5, local.length - 2))}`;
  const dotIdx = domain.lastIndexOf('.');
  if (dotIdx <= 0) return `${maskedLocal}@••••`;
  const domName = domain.slice(0, dotIdx);
  const tld = domain.slice(dotIdx);
  const maskedDom =
    domName.length <= 2
      ? `${domName[0] || '•'}••`
      : `${domName.slice(0, 2)}${'•'.repeat(Math.min(4, domName.length - 2))}`;
  return `${maskedLocal}@${maskedDom}${tld}`;
}

function maskPhoneForRecovery(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return 'Not linked';
  const lastThree = digits.slice(-3);
  const hasIndiaPrefix = digits.length > 10 && digits.startsWith('91');
  return hasIndiaPrefix ? `+91 ••••• ••${lastThree}` : `••••••${lastThree}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

publicAuthRouter.post('/auth/forgot-password/lookup', async (req, res) => {
  try {
    const schema = z.object({
      identifier: z.string().trim().min(5, 'Enter your registered mobile number or email').max(140),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter mobile number or email.' });
    }

    const raw = parsed.data.identifier;
    let matchedUser: typeof users.$inferSelect | undefined;

    if (raw.includes('@')) {
      const normalizedEmail = raw.toLowerCase();
      const [found] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      matchedUser = found;
    } else {
      const digits = raw.replace(/\D/g, '');
      if (digits.length < 10) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number or email address.' });
      }
      const last10 = digits.slice(-10);
      const candidates = await db
        .select()
        .from(users)
        .where(sql`regexp_replace(COALESCE(${users.phone}, ''), '[^0-9]', '', 'g') LIKE ${'%' + last10}`)
        .limit(10);
      matchedUser = candidates.find((u) => {
        const uDigits = (u.phone || '').replace(/\D/g, '');
        return uDigits.slice(-10) === last10 && u.role !== 'customer';
      });
      if (!matchedUser) {
        matchedUser = candidates.find((u) => (u.phone || '').replace(/\D/g, '').slice(-10) === last10);
      }
    }

    if (!matchedUser || matchedUser.role === 'customer' || matchedUser.status === 'inactive') {
      return res.status(404).json({
        error: 'No active restaurant workspace account found for that mobile number or email.',
      });
    }

    let maskedWorkspace = 'RestoCraft Workspace';
    if (matchedUser.tenantId) {
      const [tenantRow] = await db
        .select({ name: tenants.name })
        .from(tenants)
        .where(eq(tenants.id, matchedUser.tenantId))
        .limit(1);
      if (tenantRow?.name) {
        maskedWorkspace = maskNameForRecovery(tenantRow.name);
      }
    }

    const recoveryToken = createScopedToken(matchedUser.id, 'pwd_lookup', 600);
    return res.json({
      recoveryToken,
      profile: {
        initials: getInitials(matchedUser.fullName),
        avatarUrl: matchedUser.avatarUrl || '',
        maskedName: maskNameForRecovery(matchedUser.fullName),
        roleLabel: matchedUser.jobTitle || matchedUser.role.toUpperCase(),
        maskedWorkspace,
        maskedEmail: maskEmailForRecovery(matchedUser.email),
        maskedPhone: maskPhoneForRecovery(matchedUser.phone || ''),
        hasPhone: Boolean(matchedUser.phone && matchedUser.phone.replace(/\D/g, '').length >= 10),
      },
    });
  } catch (error) {
    console.error('Forgot password lookup failed:', error);
    return res.status(500).json({ error: 'Unable to find account right now. Please try again.' });
  }
});

publicAuthRouter.post('/auth/forgot-password/send-otp', async (req, res) => {
  try {
    const schema = z.object({
      recoveryToken: z.string().min(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Recovery session expired. Please search your account again.' });
    }

    const payload = verifyScopedToken(parsed.data.recoveryToken, 'pwd_lookup');
    if (!payload) {
      return res.status(401).json({ error: 'Recovery session expired. Please search your account again.' });
    }

    const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (!user || user.role === 'customer' || user.status === 'inactive') {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const platformSettings = await getPlatformSettings();
    const challengeKey = `forgot:${user.id}`;
    const staticTestOtp = getTestModeStaticOtp();
    if (staticTestOtp) {
      const challenge = createEmailOtpChallenge(challengeKey, {
        channel: 'whatsapp',
        enforceCooldown: false,
        fixedOtp: staticTestOtp,
      });
      if (!challenge.ok) {
        return res.status(429).json({
          error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new WhatsApp code.`,
          retryAfterSeconds: challenge.retryAfterSeconds,
        });
      }
      return res.json({
        ok: true,
        channel: 'whatsapp',
        deliverySkipped: true,
        testHint: staticTestOtp,
        maskedPhone: maskPhoneForRecovery(user.phone || ''),
        maskedEmail: maskEmailForRecovery(user.email),
      });
    }

    const challenge = createEmailOtpChallenge(challengeKey, { channel: 'whatsapp' });
    if (!challenge.ok) {
      return res.status(429).json({
        error: `Please wait ${challenge.retryAfterSeconds}s before requesting a new WhatsApp code.`,
        retryAfterSeconds: challenge.retryAfterSeconds,
      });
    }

    const sentWa = await sendWhatsAppOtpMessage({
      phone: user.phone || '',
      otp: challenge.otp,
      fullName: user.fullName,
      brandName: platformSettings.brandName || 'RestoCraft',
      expiresMinutes: Math.max(1, Math.round(challenge.expiresInSeconds / 60)),
      purpose: 'forgot_password',
    });

    if (!sentWa.ok) {
      clearEmailOtpChallenge(challengeKey);
      return res.status(sentWa.status).json({ error: sentWa.error });
    }

    return res.json({
      ok: true,
      channel: 'whatsapp',
      maskedPhone: maskPhoneForRecovery(user.phone || ''),
      maskedEmail: maskEmailForRecovery(user.email),
    });
  } catch (error) {
    console.error('Forgot password send OTP failed:', error);
    return res.status(500).json({ error: 'Unable to send verification code. Please try again.' });
  }
});

publicAuthRouter.post('/auth/forgot-password/verify-otp', async (req, res) => {
  try {
    const schema = z.object({
      recoveryToken: z.string().min(10),
      otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter the 6-digit code.' });
    }

    const payload = verifyScopedToken(parsed.data.recoveryToken, 'pwd_lookup');
    if (!payload) {
      return res.status(401).json({ error: 'Recovery session expired. Please start again.' });
    }

    const verification = verifyEmailOtpChallenge(`forgot:${payload.userId}`, parsed.data.otp);
    if (!verification.ok) {
      return res.status(400).json({
        error: verification.message,
      });
    }

    const resetToken = createScopedToken(payload.userId, 'pwd_reset', 600);
    return res.json({ ok: true, resetToken });
  } catch (error) {
    console.error('Forgot password verify OTP failed:', error);
    return res.status(500).json({ error: 'Unable to verify code right now.' });
  }
});

publicAuthRouter.post('/auth/forgot-password/reset', async (req, res) => {
  try {
    const schema = z.object({
      resetToken: z.string().min(10),
      newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
      confirmPassword: z.string().min(8, 'Please re-enter your new password').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password.' });
    }

    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      return res.status(400).json({ error: 'New Password and Re-enter Password do not match.' });
    }

    const payload = verifyScopedToken(parsed.data.resetToken, 'pwd_reset');
    if (!payload) {
      return res.status(401).json({ error: 'Password reset session expired. Please verify OTP again.' });
    }

    const [updated] = await db
      .update(users)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
      })
      .where(eq(users.id, payload.userId))
      .returning({ id: users.id, email: users.email, tenantId: users.tenantId, role: users.role });

    if (!updated) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    await db
      .insert(auditLogs)
      .values({
        tenantId: updated.tenantId,
        actorEmail: updated.email,
        actorRole: updated.role,
        action: 'PASSWORD_RESET_OTP',
        entityType: 'user',
        entityId: String(updated.id),
        details: 'Password updated via WhatsApp OTP recovery',
      })
      .catch(() => {});

    return res.json({ ok: true, email: updated.email });
  } catch (error) {
    console.error('Forgot password reset failed:', error);
    return res.status(500).json({ error: 'Unable to update password right now. Please try again.' });
  }
});

// ---------- PUBLIC TEAM INVITATION ACCEPTANCE (SINGLE-USE LINK) ----------

publicAuthRouter.get('/public/invites/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(404).json({ error: 'This invitation link is invalid.' });
    }

    const [invite] = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.token, token))
      .limit(1);

    if (!invite) {
      return res.status(404).json({ error: 'This invitation link is invalid or does not exist.' });
    }
    if (invite.status === 'accepted') {
      return res.status(410).json({
        error: 'This invitation link has already been used. Please sign in with your account.',
      });
    }
    if (invite.status === 'revoked') {
      return res.status(410).json({
        error: 'This invitation link was cancelled by the restaurant.',
      });
    }
    if (new Date(invite.expiresAt).getTime() <= Date.now()) {
      return res.status(410).json({
        error: 'This invitation link has expired. Ask your restaurant owner for a fresh link.',
      });
    }

    const [tenant] = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        logoUrl: tenants.logoUrl,
        brandColor: tenants.brandColor,
        tagline: tenants.tagline,
      })
      .from(tenants)
      .where(eq(tenants.id, invite.tenantId))
      .limit(1);

    if (!tenant) {
      return res.status(404).json({ error: 'Restaurant workspace not found.' });
    }

    return res.json({
      invite: {
        token: invite.token,
        email: invite.email,
        phone: invite.phone,
        role: invite.role,
        expiresAt: invite.expiresAt,
      },
      restaurant: tenant,
    });
  } catch (error) {
    console.error('Load public team invite failed:', error);
    return res.status(500).json({ error: 'Unable to verify invitation link right now.' });
  }
});

publicAuthRouter.post('/public/invites/:token/accept', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      return res.status(404).json({ error: 'This invitation link is invalid.' });
    }

    // Strictly accept only remaining details from the invited staff member; email, phone, and role come exclusively from DB
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Enter your full name (at least 2 characters)').max(120),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please complete your name and password.',
      });
    }

    const [invite] = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.token, token))
      .limit(1);

    if (!invite) {
      return res.status(404).json({ error: 'This invitation link is invalid.' });
    }
    if (invite.status === 'accepted') {
      return res.status(410).json({
        error: 'This invitation link has already been used. Please sign in instead.',
      });
    }
    if (invite.status !== 'pending' || new Date(invite.expiresAt).getTime() <= Date.now()) {
      return res.status(410).json({
        error: 'This invitation link is expired or revoked. Ask your restaurant owner for a new link.',
      });
    }
    if (invite.role === 'owner' || invite.role === 'super_admin') {
      return res.status(403).json({ error: 'Invalid invitation role.' });
    }

    const normalizedEmail = invite.email.toLowerCase();
    const existingAccount = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existingAccount.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(invite.phone, {
      excludeInviteId: invite.id,
    });
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    // Atomically mark invitation accepted first (single-use + non-expired guard against concurrent requests)
    const claimNow = new Date();
    const [claimedInvite] = await db
      .update(teamInvitations)
      .set({
        status: 'accepted',
        acceptedAt: claimNow,
      })
      .where(
        and(
          eq(teamInvitations.id, invite.id),
          eq(teamInvitations.status, 'pending'),
          gt(teamInvitations.expiresAt, claimNow)
        )
      )
      .returning();

    if (!claimedInvite) {
      return res.status(410).json({
        error: 'This invitation link has already been used or has expired.',
      });
    }

    let createdUser: typeof users.$inferSelect;
    try {
      const [inserted] = await db
        .insert(users)
        .values({
          uid: `team-${invite.tenantId}-${crypto.randomUUID()}`,
          email: normalizedEmail,
          passwordHash: hashPassword(parsed.data.password),
          fullName: parsed.data.fullName,
          phone: invite.phone,
          tenantId: invite.tenantId,
          branchId: invite.branchId,
          role: invite.role,
          jobTitle: getRoleDefaultJobTitle(invite.role as TeamRoleId),
          responsibilitiesJson: [invite.role],
          permissionsJson:
            Array.isArray(invite.permissionsJson) && invite.permissionsJson.length > 0
              ? invite.permissionsJson
              : serializeCustomPermissions(getDefaultPermissionsForRole(invite.role)),
          status: 'active',
          joiningDate: new Date().toISOString().slice(0, 10),
        })
        .returning();
      createdUser = inserted;
    } catch (insertErr) {
      // Revert claim only if account creation failed so the owner does not lose a valid unused invite
      await db
        .update(teamInvitations)
        .set({ status: 'pending', acceptedAt: null })
        .where(and(eq(teamInvitations.id, invite.id), eq(teamInvitations.status, 'accepted')));
      throw insertErr;
    }

    await db
      .update(teamInvitations)
      .set({ acceptedUserId: createdUser.id })
      .where(eq(teamInvitations.id, invite.id));

    await db.insert(auditLogs).values({
      tenantId: invite.tenantId,
      actorEmail: createdUser.email,
      actorRole: createdUser.role,
      action: 'team.invite_accepted',
      entityType: 'user',
      entityId: String(createdUser.id),
      details: `${createdUser.fullName} registered via invite link as ${createdUser.role}`,
    });

    emitTenantEvent(invite.tenantId, 'team:updated', {
      type: 'invite_accepted',
      userId: createdUser.id,
    });

    const sessionToken = createSessionToken({
      userId: createdUser.id,
      uid: createdUser.uid,
      tenantId: invite.tenantId,
    });
    setSessionCookie(req, res, sessionToken);

    return res.status(201).json({
      token: sessionToken,
      user: {
        userId: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        fullName: createdUser.fullName,
        phone: createdUser.phone,
        avatarUrl: createdUser.avatarUrl,
        role: createdUser.role,
        tenantId: invite.tenantId,
        branchId: createdUser.branchId,
        authProvider: 'password' as const,
      },
    });
  } catch (error) {
    console.error('Accept team invite failed:', error);
    return res.status(500).json({ error: 'Unable to complete registration. Please try again.' });
  }
});

// ---------- DEDICATED DINING CUSTOMER PORTAL ROUTES (SEPARATE FROM OWNERS) ----------

publicAuthRouter.get('/customer/restaurants', async (_req, res) => {
  try {
    const [allTenants, allBranches, allTables] = await Promise.all([
      db.select().from(tenants).orderBy(tenants.id),
      db.select().from(branches).where(eq(branches.isActive, true)).orderBy(branches.id),
      db.select().from(diningTables).orderBy(diningTables.id),
    ]);

    const publicRestaurants = allTenants
      .filter((t) => t.status === 'active' || t.status === 'trial')
      .map((t) => {
        const tBranches = allBranches.filter((b) => b.tenantId === t.id);
        const tTables = allTables.filter((tbl) => tbl.tenantId === t.id);
        return {
          id: t.id,
          name: t.name,
          slug: t.slug,
          tagline: t.tagline,
          description: t.description,
          coverImageUrl: t.coverImageUrl || '',
          businessHours: t.businessHours,
          address: t.address,
          loyaltyPointsPer100Inr: t.loyaltyPointsPer100Inr,
          sampleQrToken: tTables[0]?.qrToken || null,
          branches: tBranches.map((b) => ({
            id: b.id,
            name: b.name,
            city: b.city,
            address: b.address,
            openingHours: b.openingHours,
            qrToken: tTables.find((tbl) => tbl.branchId === b.id)?.qrToken || null,
          })),
        };
      });

    res.json({ restaurants: publicRestaurants });
  } catch (error) {
    console.error('Customer restaurants load failed:', error);
    res.status(500).json({ error: 'Unable to load restaurants directory.' });
  }
});

publicAuthRouter.post('/customer/register', async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Enter your full name').max(100),
      phone: z.string().trim().min(7, 'Enter a valid phone number').max(25),
      email: z.string().trim().email('Enter a valid email address').max(140),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer details.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const duplicatePhone = await findDuplicatePhoneAccount(parsed.data.phone);
    if (duplicatePhone.duplicate) {
      return res.status(409).json({
        error: 'This mobile number is already registered to another account. One mobile number cannot be used twice.',
      });
    }

    const uid = `cust-${crypto.randomUUID()}`;
    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        tenantId: null,
        branchId: null,
        role: 'customer',
        jobTitle: 'Dining Guest',
        responsibilitiesJson: ['customer'],
        permissionsJson: ['customer:self'],
      })
      .returning();

    // Link a guest loyalty profile on the primary flagship restaurant so they start earning immediately
    const [firstTenant] = await db.select().from(tenants).orderBy(tenants.id).limit(1);
    if (firstTenant) {
      const regRestriction = await checkCustomerRestriction({
        tenantId: firstTenant.id,
        deviceId: extractClientDeviceId(req),
      });
      if (regRestriction.blocked) {
        return res.status(403).json({
          code: regRestriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
          error: regRestriction.message,
        });
      }
      const [createdCust] = await db
        .insert(customers)
        .values({
          tenantId: firstTenant.id,
          userUid: uid,
          fullName: parsed.data.fullName,
          email: normalizedEmail,
          phone: parsed.data.phone,
          loyaltyPoints: 0,
          membershipTier: 'Normal',
        })
        .returning({ id: customers.id });
      if (createdCust) {
        void recordCustomerDeviceTouch(firstTenant.id, createdCust.id, req);
      }
    }

    const token = createSessionToken({
      userId: createdUser.id,
      uid: createdUser.uid,
      tenantId: 0,
    });
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      user: {
        userId: createdUser.id,
        uid: createdUser.uid,
        email: createdUser.email,
        fullName: createdUser.fullName,
        phone: createdUser.phone,
        avatarUrl: '',
        role: 'customer',
        tenantId: 0,
        branchId: null,
        authProvider: 'password' as const,
      },
    });
  } catch (error) {
    console.error('Customer registration failed:', error);
    return res.status(500).json({ error: 'Unable to create customer account.' });
  }
});

publicAuthRouter.post('/customer/login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email('Enter a valid email address'),
      password: z.string().min(1, 'Enter your password'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.role !== 'customer') {
      return res.status(403).json({
        error: 'This is a Restaurant Owner/Staff account. Please sign in via the Restaurant Owner Portal.',
      });
    }

    const linkedProfiles = await db
      .select({ id: customers.id, tenantId: customers.tenantId })
      .from(customers)
      .where(or(eq(customers.userUid, user.uid), eq(customers.email, normalizedEmail)))
      .limit(10);
    const devId = extractClientDeviceId(req);
    for (const profile of linkedProfiles) {
      const loginRestriction = await checkCustomerRestriction({
        tenantId: profile.tenantId,
        customerId: profile.id,
        userUid: user.uid,
        email: normalizedEmail,
        deviceId: devId,
      });
      if (loginRestriction.blocked) {
        return res.status(403).json({
          code: loginRestriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
          error: loginRestriction.message,
        });
      }
      void recordCustomerDeviceTouch(profile.tenantId, profile.id, req);
    }

    const token = createSessionToken({
      userId: user.id,
      uid: user.uid,
      tenantId: 0,
    });
    setSessionCookie(req, res, token);

    return res.json({
      token,
      user: {
        userId: user.id,
        uid: user.uid,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        role: 'customer',
        tenantId: 0,
        branchId: null,
        authProvider: 'password' as const,
      },
    });
  } catch (error) {
    console.error('Customer login failed:', error);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

publicAuthRouter.get('/customer/me', async (req, res) => {
  try {
    const session = await resolveOptionalSession(req, { autoProvision: false });
    if (!session) {
      return res.status(401).json({ error: 'Please sign in to your customer account.' });
    }

    const [userRecord] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
    const customerProfiles = await db
      .select()
      .from(customers)
      .where(eq(customers.email, session.email.toLowerCase()));

    const totalLoyaltyPoints = customerProfiles.reduce((s, c) => s + c.loyaltyPoints, 0);
    const highestTier = customerProfiles[0]?.membershipTier || 'Silver';

    const phone = userRecord?.phone || customerProfiles[0]?.phone || '';
    const recentOrders = phone
      ? await db
          .select()
          .from(orders)
          .where(eq(orders.customerPhone, phone))
          .orderBy(desc(orders.createdAt))
          .limit(20)
      : [];

    const myReservations = await db
      .select()
      .from(reservations)
      .where(eq(reservations.customerEmail, session.email.toLowerCase()))
      .orderBy(desc(reservations.createdAt))
      .limit(20);

    res.json({
      profile: {
        fullName: session.fullName,
        email: session.email,
        phone,
        loyaltyPoints: totalLoyaltyPoints,
        membershipTier: highestTier,
      },
      orders: recentOrders,
      reservations: myReservations,
    });
  } catch (error) {
    console.error('Customer profile load failed:', error);
    res.status(500).json({ error: 'Unable to load customer activity.' });
  }
});

publicAuthRouter.post('/customer/reservations', async (req, res) => {
  try {
    const schema = z.object({
      tenantId: z.number().int().positive(),
      branchId: z.number().int().positive(),
      customerName: z.string().trim().min(2).max(100),
      customerPhone: z.string().trim().min(7).max(25),
      customerEmail: z.string().trim().email().optional().or(z.literal('')),
      guestCount: z.number().int().min(1).max(20),
      reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      specialRequests: z.string().trim().max(300).default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all reservation fields accurately.' });
    }

    const { tenantId, branchId, guestCount, reservationDate, startTime } = parsed.data;
    const resRestriction = await checkCustomerRestriction({
      tenantId,
      email: parsed.data.customerEmail || '',
      phone: parsed.data.customerPhone || '',
      deviceId: extractClientDeviceId(req),
    });
    if (resRestriction.blocked) {
      return res.status(403).json({
        code: resRestriction.status === 'suspended' ? 'CUSTOMER_SUSPENDED' : 'CUSTOMER_BLOCKED',
        error: resRestriction.message,
      });
    }
    const durationMins = 90;

    // Pick an available table of sufficient capacity without overlapping reservations
    const branchTables = await db
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.tenantId, tenantId), eq(diningTables.branchId, branchId)));

    const existingBookings = await db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.tenantId, tenantId),
          eq(reservations.branchId, branchId),
          eq(reservations.reservationDate, reservationDate)
        )
      );

    const eligibleTables = branchTables
      .filter((t) => t.capacity >= guestCount)
      .sort((a, b) => a.capacity - b.capacity);

    let assignedTableId: number | null = null;
    for (const tbl of eligibleTables) {
      const conflict = hasReservationOverlap(
        existingBookings.map((b) => ({
          id: b.id,
          tableId: b.tableId,
          reservationDate: b.reservationDate,
          startTime: b.startTime,
          durationMins: b.durationMins,
          status: b.status,
        })),
        {
          tableId: tbl.id,
          reservationDate,
          startTime,
          durationMins,
        }
      );
      if (!conflict) {
        assignedTableId = tbl.id;
        break;
      }
    }

    const status = assignedTableId ? 'confirmed' : 'waitlist';

    const [created] = await db
      .insert(reservations)
      .values({
        tenantId,
        branchId,
        tableId: assignedTableId,
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: (parsed.data.customerEmail || '').toLowerCase(),
        guestCount,
        reservationDate,
        startTime,
        durationMins,
        status,
        specialRequests: parsed.data.specialRequests,
        estimatedWaitMins: assignedTableId ? 0 : 25,
      })
      .returning();

    res.status(201).json({
      reservation: created,
      assignedTableNumber: branchTables.find((t) => t.id === assignedTableId)?.tableNumber || null,
    });
  } catch (error) {
    console.error('Customer reservation failed:', error);
    res.status(500).json({ error: 'Unable to submit table reservation.' });
  }
});
