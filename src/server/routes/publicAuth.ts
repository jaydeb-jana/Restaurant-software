import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { and, desc, eq } from 'drizzle-orm';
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
} from '../../db/schema.ts';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  resolveOptionalSession,
  setSessionCookie,
  verifyPassword,
} from '../../middleware/auth.ts';
import { hasReservationOverlap } from '../../lib/restaurant-engine.ts';
import { getRoleDefaultJobTitle, TeamRoleId } from '../../lib/team-roles.ts';

export const publicAuthRouter = Router();

// ---------- PUBLIC LANDING DATA ----------

publicAuthRouter.get('/public/landing', async (_req, res) => {
  try {
    const [plans, allTenants, allBranches] = await Promise.all([
      db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isActive, true))
        .orderBy(subscriptionPlans.monthlyPriceInr),
      db.select({ id: tenants.id }).from(tenants),
      db.select({ id: branches.id }).from(branches),
    ]);

    res.json({
      plans,
      stats: {
        activeWorkspaces: allTenants.length,
        connectedBranches: allBranches.length,
        sampleQrToken: 'SE-BLR-T1-A9X2',
      },
    });
  } catch (error) {
    console.error('Public landing load failed:', error);
    res.status(500).json({ error: 'Failed to load platform pricing and details.' });
  }
});

// ---------- SESSION CHECK & LOGOUT ----------

publicAuthRouter.get('/auth/session', async (req, res) => {
  try {
    const checkOnly = req.query.checkOnly === '1' || req.query.checkOnly === 'true';
    const session = await resolveOptionalSession(req, { autoProvision: !checkOnly });
    if (!session) {
      return res.json({ authenticated: false, user: null });
    }
    return res.json({
      authenticated: true,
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
      },
    });
  } catch (error) {
    console.error('Session check failed:', error);
    return res.json({ authenticated: false, user: null });
  }
});

publicAuthRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- RESTAURANT OWNER & STAFF PORTAL AUTH ----------

publicAuthRouter.post('/auth/register', async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2, 'Enter your full name').max(100),
      restaurantName: z.string().trim().min(2, 'Enter your restaurant name').max(120),
      city: z.string().trim().min(2, 'Enter your city').max(80).default('Bengaluru'),
      email: z.string().trim().email('Enter a valid email address').max(140),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
      planCode: z.string().trim().max(40).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const allPlans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceInr);
    const chosenPlan =
      allPlans.find((p) => p.code === parsed.data.planCode) || allPlans[1] || allPlans[0];

    const baseSlug =
      parsed.data.restaurantName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'restaurant';
    const uniqueSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

    const [createdTenant] = await db
      .insert(tenants)
      .values({
        slug: uniqueSlug,
        name: parsed.data.restaurantName,
        tagline: `${parsed.data.city} Culinary Hospitality`,
        description: `Official RestoCraft workspace for ${parsed.data.restaurantName}.`,
        coverImageUrl: '/src/assets/images/hero_restaurant_interior_1796816384229.jpg',
        brandColor: '#B45309',
        email: normalizedEmail,
        phone: '',
        address: parsed.data.city,
        gstin: '',
        businessHours: '11:00 AM – 11:00 PM',
        currency: 'INR',
        taxRatePercent: 5,
        serviceChargePercent: 5,
        status: 'trial',
        planId: chosenPlan?.id ?? null,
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
        name: `${parsed.data.city} Main Outlet`,
        city: parsed.data.city,
        address: parsed.data.city,
        managerName: parsed.data.fullName,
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

    const uid = `owner-${crypto.randomUUID()}`;
    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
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
        authProvider: 'password' as const,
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
    const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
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

    // Atomically mark invitation accepted first (single-use guard against concurrent requests)
    const [claimedInvite] = await db
      .update(teamInvitations)
      .set({
        status: 'accepted',
        acceptedAt: new Date(),
      })
      .where(and(eq(teamInvitations.id, invite.id), eq(teamInvitations.status, 'pending')))
      .returning();

    if (!claimedInvite) {
      return res.status(410).json({
        error: 'This invitation link has already been used.',
      });
    }

    const [createdUser] = await db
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
        permissionsJson: [`${invite.role}:operate`],
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10),
      })
      .returning();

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
          coverImageUrl: t.coverImageUrl || '/src/assets/images/hero_restaurant_interior_1796816384229.jpg',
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
      await db.insert(customers).values({
        tenantId: firstTenant.id,
        userUid: uid,
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        phone: parsed.data.phone,
        loyaltyPoints: 50, // Welcome bonus
        membershipTier: 'Silver',
      });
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
    const session = await resolveOptionalSession(req);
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
