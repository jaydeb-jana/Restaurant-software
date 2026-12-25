import type { Request } from 'express';
import { and, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { customerDeviceRestrictions, customers } from '../db/schema.ts';
import { extractRequestAuditMeta } from './auditLog.ts';

export type CustomerBlockScope = 'account' | 'device' | 'both';

export interface RestrictionCheckResult {
  blocked: boolean;
  status: 'blocked' | 'suspended' | null;
  scope: '' | CustomerBlockScope;
  until: Date | null;
  reason: string;
  message: string;
}

const ACTIVE_RESULT: RestrictionCheckResult = {
  blocked: false,
  status: null,
  scope: '',
  until: null,
  reason: '',
  message: '',
};

export function extractClientDeviceId(req: Request): string {
  const raw = req.headers['x-device-id'];
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 8 ? cleaned : '';
}

function formatExpiry(dt: Date): string {
  try {
    return dt.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return dt.toISOString();
  }
}

function buildRestrictionMessage(
  status: 'blocked' | 'suspended',
  target: 'account' | 'device' | 'both',
  until: Date | null,
  reason: string
): string {
  const subject =
    target === 'device'
      ? 'This device'
      : target === 'both'
      ? 'Your account and device'
      : 'Your account';
  const base =
    status === 'suspended' && until
      ? `${subject} ${target === 'both' ? 'are' : 'is'} temporarily suspended until ${formatExpiry(until)}.`
      : `${subject} ${target === 'both' ? 'have' : 'has'} been blocked by the restaurant.`;
  return reason ? `${base} Reason: ${reason}` : base;
}

function isRestrictionCurrentlyActive(status: string, until: Date | null): boolean {
  if (status === 'blocked') return true;
  if (status === 'suspended') {
    if (!until) return true;
    return until.getTime() > Date.now();
  }
  return false;
}

/**
 * Records the customer's latest device ID, human-readable device model/browser, and IP.
 * If the customer previously had a pending device restriction set before their device ID was captured,
 * automatically binds and enforces it on this device record right away.
 */
export async function recordCustomerDeviceTouch(
  tenantId: number,
  customerId: number,
  req: Request
): Promise<{ deviceId: string; deviceName: string; ipAddress: string }> {
  const deviceId = extractClientDeviceId(req);
  const auditMeta = extractRequestAuditMeta(req);
  const deviceName = (auditMeta.deviceInfo?.model && auditMeta.deviceInfo?.browser
    ? `${auditMeta.deviceInfo.model} · ${auditMeta.deviceInfo.browser}`
    : auditMeta.deviceLabel || auditMeta.deviceInfo?.model || ''
  ).slice(0, 120);
  const ipAddress = (auditMeta.ipAddress || '').slice(0, 80);

  if (!deviceId && !deviceName && !ipAddress) {
    return { deviceId: '', deviceName: '', ipAddress: '' };
  }

  try {
    const [existing] = await db
      .select({
        id: customers.id,
        lastDeviceId: customers.lastDeviceId,
        lastDeviceName: customers.lastDeviceName,
        accessStatus: customers.accessStatus,
        blockScope: customers.blockScope,
        suspendedUntil: customers.suspendedUntil,
        restrictionReason: customers.restrictionReason,
        restrictedByName: customers.restrictedByName,
      })
      .from(customers)
      .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)))
      .limit(1);

    if (!existing) return { deviceId, deviceName, ipAddress };

    const updates: Partial<typeof customers.$inferInsert> = {};
    if (deviceId && deviceId !== existing.lastDeviceId) updates.lastDeviceId = deviceId;
    if (deviceName && deviceName !== existing.lastDeviceName) updates.lastDeviceName = deviceName;
    if (ipAddress) updates.lastIp = ipAddress;

    if (Object.keys(updates).length > 0) {
      await db
        .update(customers)
        .set(updates)
        .where(and(eq(customers.id, customerId), eq(customers.tenantId, tenantId)));
    }

    // If a device-level restriction was applied while lastDeviceId was empty, bind it now
    if (
      deviceId &&
      (existing.blockScope === 'device' || existing.blockScope === 'both') &&
      isRestrictionCurrentlyActive(existing.accessStatus, existing.suspendedUntil)
    ) {
      const [alreadyBound] = await db
        .select({ id: customerDeviceRestrictions.id })
        .from(customerDeviceRestrictions)
        .where(
          and(
            eq(customerDeviceRestrictions.tenantId, tenantId),
            eq(customerDeviceRestrictions.deviceId, deviceId)
          )
        )
        .limit(1);

      if (!alreadyBound) {
        await db.insert(customerDeviceRestrictions).values({
          tenantId,
          customerId,
          deviceId,
          deviceName: deviceName || existing.lastDeviceName || '',
          status: existing.accessStatus === 'suspended' ? 'suspended' : 'blocked',
          suspendedUntil: existing.accessStatus === 'suspended' ? existing.suspendedUntil : null,
          reason: existing.restrictionReason || '',
          createdByName: existing.restrictedByName || 'Owner',
        });
      }
    }
  } catch (error) {
    console.warn('recordCustomerDeviceTouch skipped:', error);
  }

  return { deviceId, deviceName, ipAddress };
}

/**
 * Checks whether the current customer account OR their device is blocked or temporarily suspended
 * for a given restaurant tenant. Auto-ignores expired temporary suspensions cleanly.
 */
export async function checkCustomerRestriction(params: {
  tenantId: number;
  customerId?: number | null;
  userUid?: string | null;
  email?: string | null;
  phone?: string | null;
  deviceId?: string | null;
}): Promise<RestrictionCheckResult> {
  const { tenantId } = params;
  const deviceId = (params.deviceId || '').trim();

  // 1) Check persistent device restrictions first (prevents bypassing via logout / new guest profile)
  if (deviceId) {
    const devRows = await db
      .select()
      .from(customerDeviceRestrictions)
      .where(
        and(
          eq(customerDeviceRestrictions.tenantId, tenantId),
          eq(customerDeviceRestrictions.deviceId, deviceId)
        )
      )
      .limit(5);

    for (const row of devRows) {
      if (isRestrictionCurrentlyActive(row.status, row.suspendedUntil)) {
        const status = row.status === 'suspended' ? 'suspended' : 'blocked';
        return {
          blocked: true,
          status,
          scope: 'device',
          until: row.suspendedUntil,
          reason: row.reason || '',
          message: buildRestrictionMessage(status, 'device', row.suspendedUntil, row.reason || ''),
        };
      }
      // Clean up expired suspension row lazily
      if (row.status === 'suspended' && row.suspendedUntil && row.suspendedUntil.getTime() <= Date.now()) {
        await db
          .delete(customerDeviceRestrictions)
          .where(eq(customerDeviceRestrictions.id, row.id))
          .catch(() => {});
      }
    }
  }

  // 2) Check customer account restriction
  const identityConditions = [];
  if (params.customerId && params.customerId > 0) {
    identityConditions.push(eq(customers.id, params.customerId));
  }
  if (params.userUid && params.userUid.trim()) {
    identityConditions.push(eq(customers.userUid, params.userUid.trim()));
  }
  if (params.email && params.email.trim()) {
    identityConditions.push(eq(customers.email, params.email.trim().toLowerCase()));
  }
  if (params.phone && params.phone.trim()) {
    identityConditions.push(eq(customers.phone, params.phone.trim()));
  }

  if (identityConditions.length === 0) {
    return ACTIVE_RESULT;
  }

  const custRows = await db
    .select({
      id: customers.id,
      accessStatus: customers.accessStatus,
      blockScope: customers.blockScope,
      suspendedUntil: customers.suspendedUntil,
      restrictionReason: customers.restrictionReason,
    })
    .from(customers)
    .where(and(eq(customers.tenantId, tenantId), or(...identityConditions)))
    .limit(5);

  for (const row of custRows) {
    if (isRestrictionCurrentlyActive(row.accessStatus, row.suspendedUntil)) {
      const scope = (row.blockScope === 'device' || row.blockScope === 'both'
        ? row.blockScope
        : 'account') as CustomerBlockScope;
      const status = row.accessStatus === 'suspended' ? 'suspended' : 'blocked';
      return {
        blocked: true,
        status,
        scope,
        until: row.suspendedUntil,
        reason: row.restrictionReason || '',
        message: buildRestrictionMessage(status, scope, row.suspendedUntil, row.restrictionReason || ''),
      };
    }

    // Lazily reset expired temporary suspension back to active
    if (
      row.accessStatus === 'suspended' &&
      row.suspendedUntil &&
      row.suspendedUntil.getTime() <= Date.now()
    ) {
      await db
        .update(customers)
        .set({
          accessStatus: 'active',
          blockScope: '',
          suspendedUntil: null,
          restrictionReason: '',
        })
        .where(eq(customers.id, row.id))
        .catch(() => {});
    }
  }

  return ACTIVE_RESULT;
}
