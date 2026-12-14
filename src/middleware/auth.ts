import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, tenants, branches, subscriptionPlans, diningTables } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

export interface AuthContext {
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string;
  role: string;
  tenantId: number;
  branchId: number | null;
  authProvider: 'google' | 'password';
  isFirebaseAuthenticated: boolean;
  userId: number;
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

export function extractSessionCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      return decodeURIComponent(rest.join('='));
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

  const requestedTenantId = req.headers['x-tenant-id']
    ? Number(req.headers['x-tenant-id'])
    : undefined;

  // 1. Check RasoiOS HMAC-signed session token (Bearer or HttpOnly cookie)
  const localToken = bearerToken.startsWith('ros_')
    ? bearerToken
    : cookieToken.startsWith('ros_')
    ? cookieToken
    : '';

  if (localToken) {
    const payload = verifySessionToken(localToken);
    if (payload) {
      const [user] = await db.select().from(users).where(eq(users.id, payload.userId));
      if (user && user.status !== 'inactive') {
        const allTenants = await db.select().from(tenants);
        const canSwitchTenant =
          user.role === 'super_admin' || user.responsibilitiesJson.includes('super_admin');
        const resolvedTenantId =
          canSwitchTenant &&
          requestedTenantId &&
          allTenants.some((t) => t.id === requestedTenantId)
            ? requestedTenantId
            : user.tenantId || allTenants[0]?.id || 1;

        const tenantBranches = await db
          .select()
          .from(branches)
          .where(eq(branches.tenantId, resolvedTenantId));

        return {
          uid: user.uid,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          role: user.role,
          tenantId: resolvedTenantId,
          branchId: user.branchId ?? tenantBranches[0]?.id ?? null,
          authProvider: 'password',
          isFirebaseAuthenticated: false,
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

      // If this Google email matches a pre-created team member (added in Settings -> Team & Roles), link their account
      if (!existingUser) {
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

      // Provision a brand-new, isolated restaurant workspace with ZERO default categories for first-time Google owners
      if (!existingUser || !baseTenantId) {
        if (options.autoProvision === false) {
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
            tagline: 'Modern Dining & Hospitality',
            description: `Official RestoCraft workspace for ${restaurantName}.`,
            coverImageUrl: '/src/assets/images/hero_restaurant_interior_1796816384229.jpg',
            brandColor: '#B45309',
            email: email.toLowerCase(),
            phone: '',
            address: '',
            gstin: '',
            businessHours: '11:00 AM – 11:00 PM',
            currency: 'INR',
            taxRatePercent: 5,
            serviceChargePercent: 5,
            status: 'trial',
            planId: starterPlan?.id ?? null,
            billingCycle: 'monthly',
            trialEndsAt: new Date(Date.now() + 14 * 86400000),
            onlineOrderingEnabled: true,
            deliveryChargeInr: 40,
            loyaltyPointsPer100Inr: 10,
            loyaltyRedeemValueInr: 1,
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
            openingHours: '11:00 AM – 11:00 PM',
          })
          .returning();

        const tokenPrefix = uniqueSlug.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, 'R');
        await db.insert(diningTables).values([
          {
            tenantId: createdTenant.id,
            branchId: createdBranch.id,
            tableNumber: 'T1',
            zone: 'Main Hall',
            capacity: 4,
            status: 'available',
            qrToken: `${tokenPrefix}-T1-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          },
          {
            tenantId: createdTenant.id,
            branchId: createdBranch.id,
            tableNumber: 'T2',
            zone: 'Main Hall',
            capacity: 4,
            status: 'available',
            qrToken: `${tokenPrefix}-T2-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          },
          {
            tenantId: createdTenant.id,
            branchId: createdBranch.id,
            tableNumber: 'T3',
            zone: 'Window',
            capacity: 2,
            status: 'available',
            qrToken: `${tokenPrefix}-T3-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          },
        ]);

        baseTenantId = createdTenant.id;
        defaultBranchId = createdBranch.id;
      }

      const allTenants = await db.select().from(tenants);
      const canSwitchTenant =
        Boolean(existingUser) &&
        (existingUser.role === 'super_admin' ||
          existingUser.responsibilitiesJson.includes('super_admin'));

      const resolvedTenantId =
        canSwitchTenant &&
        requestedTenantId &&
        allTenants.some((t) => t.id === requestedTenantId)
          ? requestedTenantId
          : baseTenantId;

      const tenantBranches = await db
        .select()
        .from(branches)
        .where(eq(branches.tenantId, resolvedTenantId));

      const [syncedUser] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email: email.toLowerCase(),
          fullName,
          avatarUrl: decoded.picture || '',
          tenantId: baseTenantId,
          branchId: defaultBranchId ?? tenantBranches[0]?.id ?? null,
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
            branchId: defaultBranchId ?? tenantBranches[0]?.id ?? null,
          },
        })
        .returning();

      return {
        uid: syncedUser.uid,
        email: syncedUser.email,
        fullName: syncedUser.fullName,
        avatarUrl: syncedUser.avatarUrl,
        role: syncedUser.role,
        tenantId: resolvedTenantId,
        branchId: syncedUser.branchId ?? tenantBranches[0]?.id ?? null,
        authProvider: 'google',
        isFirebaseAuthenticated: true,
        userId: syncedUser.id,
      };
    } catch (err) {
      console.error('Firebase token verification failed:', err);
      return null;
    }
  }

  return null;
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
  try {
    const resolved = await resolveOptionalSession(req);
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
