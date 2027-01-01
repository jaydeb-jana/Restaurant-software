import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db, isTransientDbError } from '../db/index.ts';
import { users, tenants, branches, subscriptionPlans, diningTables } from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import {
  PermissionKey,
  resolveEffectivePermissions,
  userHasAnyPermission,
  userHasPermission,
} from '../lib/team-roles.ts';

export interface AuthContext {
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  role: string;
  permissions: string[];
  tenantId: number;
  homeTenantId: number;
  branchId: number | null;
  authProvider: 'google' | 'password';
  isFirebaseAuthenticated: boolean;
  isPlatformAdmin: boolean;
  userId: number;
}

function getConfiguredPlatformAdminEmails(): Set<string> {
  const raw = process.env.SUPER_ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isPlatformAdminUser(params: {
  role?: string | null;
  responsibilitiesJson?: string[] | null;
  email?: string | null;
}): boolean {
  const roleLower = (params.role || '').trim().toLowerCase();
  if (roleLower === 'super_admin') return true;
  if (Array.isArray(params.responsibilitiesJson) && params.responsibilitiesJson.includes('super_admin')) {
    return true;
  }
  const emailLower = (params.email || '').trim().toLowerCase();
  if (emailLower && getConfiguredPlatformAdminEmails().has(emailLower)) {
    return true;
  }
  return false;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const SESSION_COOKIE_NAME = 'rasoios_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): Buffer {
  const seed =
    process.env.SESSION_SECRET ||
    process.env.SQL_PASSWORD ||
    process.env.SQL_INSTANCE ||
    process.pid.toString();
  return crypto.createHash('sha256').update(`rasoios-session:${seed}`).digest();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

interface SessionPayload {
  userId: number;
  uid: string;
  tenantId: number;
  exp: number;
}

export function createSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `ros_${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('ros_')) return null;
  const raw = token.slice(4);
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface ScopedTokenPayload {
  userId: number;
  purpose: string;
  exp: number;
}

export function createScopedToken(userId: number, purpose: string, ttlSeconds = 600): string {
  const fullPayload: ScopedTokenPayload = {
    userId,
    purpose,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`scoped:${encoded}`)
    .digest('base64url');
  return `rcs_${encoded}.${sig}`;
}

export function verifyScopedToken(token: string, expectedPurpose: string): ScopedTokenPayload | null {
  if (!token.startsWith('rcs_')) return null;
  const raw = token.slice(4);
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`scoped:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ScopedTokenPayload;
    if (
      !parsed.userId ||
      parsed.purpose !== expectedPurpose ||
      !parsed.exp ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractSessionCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      const raw = rest.join('=');
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw || null;
      }
    }
  }
  return null;
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));

  const origin = String(req.headers.origin || '');
  if (
    origin === 'http://tauri.localhost' ||
    origin === 'https://tauri.localhost' ||
    origin === 'tauri://localhost' ||
    origin === 'capacitor://localhost' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost'
  ) {
    res.setHeader('X-Rasoi-Session', token);
  }
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export async function resolveOptionalSession(
  req: Request,
  options: { autoProvision?: boolean } = {}
): Promise<AuthContext | null> {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = extractSessionCookie(req) || '';

  const rawTenantHeader = req.headers['x-tenant-id'];
  const parsedTenantHeader =
    typeof rawTenantHeader === 'string' && rawTenantHeader.trim() !== ''
      ? Number(rawTenantHeader.trim())
      : NaN;
  const requestedTenantId =
    Number.isInteger(parsedTenantHeader) &&
    parsedTenantHeader > 0 &&
    parsedTenantHeader <= 2_147_483_647
      ? parsedTenantHeader
      : undefined;

  // 1. Check RasoiOS HMAC-signed session token (Bearer or HttpOnly cookie)
  const localToken = bearerToken.startsWith('ros_')
    ? bearerToken
    : cookieToken.startsWith('ros_')
    ? cookieToken
    : '';

  if (localToken) {
    const payload = verifySessionToken(localToken);
    if (
      payload &&
      Number.isInteger(payload.userId) &&
      payload.userId > 0 &&
      payload.userId <= 2_147_483_647
    ) {
      const [user] = await db.select().from(users).where(eq(users.id, payload.userId));
      if (user && user.status !== 'inactive') {
        const isPlatformAdmin = isPlatformAdminUser({
          role: user.role,
          responsibilitiesJson: user.responsibilitiesJson,
          email: user.email,
        });
        let homeTenantId = user.tenantId || 0;
        if (!homeTenantId) {
          const [firstTenant] = await db
            .select({ id: tenants.id })
            .from(tenants)
            .orderBy(tenants.id)
            .limit(1);
          homeTenantId = firstTenant?.id || 1;
        }
        let resolvedTenantId = homeTenantId;
        if (isPlatformAdmin && requestedTenantId && requestedTenantId !== homeTenantId) {
          const [reqTenant] = await db
            .select({ id: tenants.id })
            .from(tenants)
            .where(eq(tenants.id, requestedTenantId))
            .limit(1);
          if (reqTenant) resolvedTenantId = reqTenant.id;
        }

        let resolvedBranchId = user.branchId ?? null;
        if (resolvedBranchId == null || resolvedTenantId !== homeTenantId) {
          const [firstBranch] = await db
            .select({ id: branches.id })
            .from(branches)
            .where(eq(branches.tenantId, resolvedTenantId))
            .limit(1);
          resolvedBranchId = firstBranch?.id ?? null;
        }

        return {
          uid: user.uid,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          role: user.role,
          permissions: resolveEffectivePermissions(user.role, user.permissionsJson),
          tenantId: resolvedTenantId,
          homeTenantId,
          branchId: resolvedBranchId,
          authProvider: 'password',
          isFirebaseAuthenticated: false,
          isPlatformAdmin,
          userId: user.id,
        };
      }
    }
  }

  // 2. Check Firebase Google ID Token
  if (bearerToken && !bearerToken.startsWith('ros_')) {
    try {
      const decoded = await adminAuth.verifyIdToken(bearerToken);
      const email = (decoded.email || `${decoded.uid}@rasoios.local`).toLowerCase();
      const fullName = decoded.name || email.split('@')[0];

      let [existingUser] = await db.select().from(users).where(eq(users.uid, decoded.uid));

      // If this verified Google email matches a pre-created team member (added in Settings -> Team & Roles), link their account
      if (!existingUser && decoded.email_verified === true) {
        const emailMatches = await db.select().from(users).where(eq(users.email, email));
        const invitedTeamMember = emailMatches.find(
          (u) =>
            u.tenantId &&
            u.role !== 'customer' &&
            (u.uid.startsWith('team-') || u.uid.startsWith('staff-'))
        );
        if (invitedTeamMember) {
          if (invitedTeamMember.status === 'inactive') {
            return null;
          }
          const [linked] = await db
            .update(users)
            .set({
              uid: decoded.uid,
              avatarUrl: decoded.picture || invitedTeamMember.avatarUrl,
            })
            .where(eq(users.id, invitedTeamMember.id))
            .returning();
          existingUser = linked;
        }
      }

      if (existingUser && existingUser.status === 'inactive') {
        return null;
      }

      let baseTenantId = existingUser?.tenantId ?? null;
      let defaultBranchId = existingUser?.branchId ?? null;

      // Never silently auto-provision a workspace on arbitrary API calls; require explicit registration
      if (!existingUser || !baseTenantId) {
        if (options.autoProvision !== true) {
          return null;
        }
        const allPlans = await db
          .select()
          .from(subscriptionPlans)
          .orderBy(subscriptionPlans.monthlyPriceInr);
        const starterPlan = allPlans[1] || allPlans[0];
        const restaurantName = `${fullName}'s Restaurant`;
        const baseSlug =
          restaurantName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'restaurant';
        const uniqueSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

        const [createdTenant] = await db
          .insert(tenants)
          .values({
            slug: uniqueSlug,
            name: restaurantName,
            tagline: '',
            description: '',
            coverImageUrl: '',
            brandColor: '#B45309',
            email: email.toLowerCase(),
            phone: '',
            address: '',
            gstin: '',
            businessHours: '',
            currency: 'INR',
            taxRatePercent: 0,
            serviceChargePercent: 0,
            status: 'trial',
            planId: starterPlan?.id ?? null,
            billingCycle: 'monthly',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            onlineOrderingEnabled: false,
            deliveryChargeInr: 0,
            loyaltyPointsPer100Inr: 0,
            loyaltyRedeemValueInr: 0,
            socialLinksJson: {},
          })
          .returning();

        const [createdBranch] = await db
          .insert(branches)
          .values({
            tenantId: createdTenant.id,
            slug: 'main-outlet',
            name: 'Main Outlet',
            city: '',
            address: '',
            managerName: fullName,
            openingHours: '',
          })
          .returning();

        baseTenantId = createdTenant.id;
        defaultBranchId = createdBranch.id;
      }

      const isPlatformAdmin =
        Boolean(existingUser) &&
        isPlatformAdminUser({
          role: existingUser.role,
          responsibilitiesJson: existingUser.responsibilitiesJson,
          email: existingUser.email,
        });

      let resolvedTenantId = baseTenantId;
      if (isPlatformAdmin && requestedTenantId && requestedTenantId !== baseTenantId) {
        const [reqTenant] = await db
          .select({ id: tenants.id })
          .from(tenants)
          .where(eq(tenants.id, requestedTenantId))
          .limit(1);
        if (reqTenant) resolvedTenantId = reqTenant.id;
      }

      let resolvedBranchId = defaultBranchId;
      if (resolvedBranchId == null || resolvedTenantId !== baseTenantId) {
        const [firstBranch] = await db
          .select({ id: branches.id })
          .from(branches)
          .where(eq(branches.tenantId, resolvedTenantId))
          .limit(1);
        resolvedBranchId = firstBranch?.id ?? null;
      }

      const syncedUser = existingUser
        ? (decoded.picture && decoded.picture !== existingUser.avatarUrl
            ? (
                await db
                  .update(users)
                  .set({ avatarUrl: decoded.picture })
                  .where(eq(users.id, existingUser.id))
                  .returning()
              )[0] || existingUser
            : existingUser)
        : (
            await db
              .insert(users)
              .values({
                uid: decoded.uid,
                email: email.toLowerCase(),
                fullName,
                avatarUrl: decoded.picture || '',
                tenantId: baseTenantId,
                branchId: resolvedBranchId,
                role: 'owner',
                jobTitle: 'Founder & Owner',
                responsibilitiesJson: ['owner', 'manager'],
                permissionsJson: ['*'],
              })
              .onConflictDoUpdate({
                target: users.uid,
                set: {
                  email: email.toLowerCase(),
                  fullName,
                  avatarUrl: decoded.picture || '',
                  tenantId: baseTenantId,
                  branchId: defaultBranchId ?? resolvedBranchId,
                },
              })
              .returning()
          )[0];

      const syncedIsPlatformAdmin = isPlatformAdminUser({
        role: syncedUser.role,
        responsibilitiesJson: syncedUser.responsibilitiesJson,
        email: syncedUser.email,
      });

      return {
        uid: syncedUser.uid,
        email: syncedUser.email,
        fullName: syncedUser.fullName,
        avatarUrl: syncedUser.avatarUrl,
        role: syncedUser.role,
        permissions: resolveEffectivePermissions(syncedUser.role, syncedUser.permissionsJson),
        tenantId: resolvedTenantId,
        homeTenantId: baseTenantId,
        branchId: resolvedTenantId !== baseTenantId ? resolvedBranchId : (syncedUser.branchId ?? resolvedBranchId),
        authProvider: 'google',
        isFirebaseAuthenticated: true,
        isPlatformAdmin: syncedIsPlatformAdmin,
        userId: syncedUser.id,
      };
    } catch (err) {
      console.error('Firebase token verification failed:', err);
      return null;
    }
  }

  return null;
}

export type GoogleAccountCheckResult =
  | { status: 'invalid_token'; message: string }
  | { status: 'email_unverified'; message: string }
  | { status: 'session_ready'; email: string }
  | { status: 'exists_password_account'; reason: 'password_account'; email: string; message: string }
  | { status: 'exists_customer'; reason: 'customer'; email: string; message: string }
  | { status: 'exists_blocked'; reason: 'inactive'; email: string; message: string }
  | { status: 'new_account'; email: string };

/**
 * Read-only check for Google Sign-In / Sign-Up: verifies the ID token and checks
 * whether an account already exists by Firebase UID or verified email BEFORE
 * navigating to /register/owner. Never creates a tenant or user record.
 */
export async function inspectGoogleAccountForSessionCheck(
  bearerToken: string
): Promise<GoogleAccountCheckResult> {
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(bearerToken);
  } catch (err) {
    console.error('Google checkOnly token verification failed:', err);
    return {
      status: 'invalid_token',
      message: 'Google verification failed. Please sign in with Google again.',
    };
  }

  const email = (decoded.email || '').trim().toLowerCase();
  if (!email) {
    return {
      status: 'email_unverified',
      message: 'Your Google account did not return a verified email address.',
    };
  }

  const [byUid] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (byUid) {
    if (byUid.status === 'inactive') {
      return {
        status: 'exists_blocked',
        reason: 'inactive',
        email,
        message: 'This account is inactive. Please contact support or your restaurant administrator.',
      };
    }
    if (byUid.role === 'customer') {
      return {
        status: 'exists_customer',
        reason: 'customer',
        email,
        message:
          'This Google account is already registered as a customer account. Please use a different Google account for a restaurant workspace.',
      };
    }
    return { status: 'session_ready', email };
  }

  if (decoded.email_verified !== true) {
    return {
      status: 'email_unverified',
      message: 'Your Google email is not verified. Please verify it with Google or register with email.',
    };
  }

  const emailMatches = await db.select().from(users).where(eq(users.email, email));
  if (emailMatches.length === 0) {
    return { status: 'new_account', email };
  }

  const invitedTeamMember = emailMatches.find(
    (u) =>
      u.tenantId &&
      u.role !== 'customer' &&
      (u.uid.startsWith('team-') || u.uid.startsWith('staff-'))
  );
  if (invitedTeamMember) {
    if (invitedTeamMember.status === 'inactive') {
      return {
        status: 'exists_blocked',
        reason: 'inactive',
        email,
        message: 'This account is inactive. Please contact support or your restaurant administrator.',
      };
    }
    return { status: 'session_ready', email };
  }

  const primaryMatch = emailMatches.find((u) => u.role !== 'customer') || emailMatches[0];
  if (primaryMatch.status === 'inactive') {
    return {
      status: 'exists_blocked',
      reason: 'inactive',
      email,
      message: 'This account is inactive. Please contact support or your restaurant administrator.',
    };
  }
  if (primaryMatch.role === 'customer') {
    return {
      status: 'exists_customer',
      reason: 'customer',
      email,
      message:
        'This Google account is already registered as a customer account. Please use a different Google account for a restaurant workspace.',
    };
  }

  return {
    status: 'exists_password_account',
    reason: 'password_account',
    email,
    message: 'An account with this email already exists. Please sign in with your email and password.',
  };
}

/**
 * Strictly requires authentication on all restaurant workspace routes.
 * Public guest QR ordering routes (/qr/*) remain accessible to dining customers without staff login.
 */
export async function resolveAuthContext(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  // Avoid redundant DB lookups when multiple /api routers share this middleware on one request
  if (req.auth) {
    return next();
  }

  try {
    let resolved: AuthContext | null = null;
    try {
      resolved = await resolveOptionalSession(req, { autoProvision: false });
    } catch (firstErr) {
      if (isTransientDbError(firstErr)) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        resolved = await resolveOptionalSession(req, { autoProvision: false });
      } else {
        throw firstErr;
      }
    }

    if (resolved) {
      // Strictly separate Dining Customer accounts from Restaurant Owner/Staff workspace APIs
      if (resolved.role === 'customer' && !req.path.startsWith('/qr/')) {
        return res.status(403).json({
          error: 'Customer accounts cannot access the Restaurant Management workspace. Please use the Customer Portal.',
        });
      }
      req.auth = resolved;
      return next();
    }

    // Allow public customer QR table ordering routes without staff login
    if (req.path.startsWith('/qr/')) {
      return next();
    }

    return res.status(401).json({
      error: 'Authentication required. Please sign in to access your restaurant workspace.',
    });
  } catch (err) {
    console.error('Auth context resolution error:', err);
    if (isTransientDbError(err)) {
      return res.status(503).json({
        error: 'Database connection briefly interrupted. Please try again in a moment.',
      });
    }
    return res.status(500).json({ error: 'Failed to resolve authentication session.' });
  }
}

export function requireRoles(allowedRoles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const role = req.auth?.role;
    if (!role) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (role === 'super_admin' || role === 'owner' || allowedRoles.includes(role)) {
      return next();
    }
    return res.status(403).json({
      error: `Role "${role}" does not have permission for this operation.`,
    });
  };
}

export function requirePlatformAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.auth) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.auth.isPlatformAdmin) {
    return next();
  }
  return res.status(403).json({
    error: 'Platform Admin permissions are required for this action.',
  });
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth?.role) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (userHasPermission(auth.role, auth.permissions, permission)) {
      return next();
    }
    return res.status(403).json({
      error: 'You do not have permission for this action. Ask the restaurant owner or manager to update your permissions.',
    });
  };
}

export function requireAnyPermission(permissions: PermissionKey[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const auth = req.auth;
    if (!auth?.role) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (userHasAnyPermission(auth.role, auth.permissions, permissions)) {
      return next();
    }
    return res.status(403).json({
      error: 'You do not have permission for this action. Ask the restaurant owner or manager to update your permissions.',
    });
  };
}
