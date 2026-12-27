import type { Request } from 'express';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { customerDeviceRestrictions, customerQrScans, customers } from '../db/schema.ts';
import { extractRequestAuditMeta } from './auditLog.ts';

let qrScansTableReady: Promise<void> | null = null;

export async function ensureCustomerQrScansTable(): Promise<void> {
  if (!qrScansTableReady) {
    qrScansTableReady = db
      .execute(sql`
        CREATE TABLE IF NOT EXISTS customer_qr_scans (
          id SERIAL PRIMARY KEY,
          tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
          customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
          qr_token TEXT NOT NULL,
          qr_mode TEXT NOT NULL DEFAULT 'table',
          table_id INTEGER REFERENCES dining_tables(id) ON DELETE SET NULL,
          table_label TEXT NOT NULL DEFAULT '',
          zone_name TEXT NOT NULL DEFAULT '',
          device_id TEXT NOT NULL DEFAULT '',
          device_name TEXT NOT NULL DEFAULT '',
          ip_address TEXT NOT NULL DEFAULT '',
          user_agent TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `)
      .then(() =>
        db.execute(sql`
          CREATE INDEX IF NOT EXISTS idx_customer_qr_scans_tenant_cust
          ON customer_qr_scans (tenant_id, customer_id, created_at DESC);
        `)
      )
      .then(() =>
        db.execute(sql`
          CREATE INDEX IF NOT EXISTS idx_customer_qr_scans_tenant_device
          ON customer_qr_scans (tenant_id, device_id, created_at DESC);
        `)
      )
      .then(() => undefined)
      .catch((err) => {
        qrScansTableReady = null;
        console.warn('ensureCustomerQrScansTable skipped:', err);
      });
  }
  await qrScansTableReady;
}

/**
 * Logs every real QR scan event (table/area QR, device model/browser, device ID, IP, timestamp).
 * Automatically associates the scan with a known customer if their deviceId matches.
 */
export async function recordCustomerQrScan(params: {
  tenantId: number;
  branchId?: number | null;
  qrToken: string;
  qrMode: 'table' | 'zone';
  tableId?: number | null;
  tableLabel?: string;
  zoneName?: string;
  customerId?: number | null;
  req: Request;
}): Promise<void> {
  try {
    await ensureCustomerQrScansTable();
    const deviceId = extractClientDeviceId(params.req);
    const auditMeta = extractRequestAuditMeta(params.req);
    const deviceName = (auditMeta.deviceInfo?.model && auditMeta.deviceInfo?.browser
      ? `${auditMeta.deviceInfo.model} · ${auditMeta.deviceInfo.browser}`
      : auditMeta.deviceLabel || auditMeta.deviceInfo?.model || ''
    ).slice(0, 120);
    const ipAddress = (auditMeta.ipAddress || '').slice(0, 80);
    const userAgent = String(params.req.headers['user-agent'] || '').slice(0, 280);

    let resolvedCustomerId = params.customerId || null;
    if (!resolvedCustomerId && deviceId) {
      const [matched] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(
          and(
            eq(customers.tenantId, params.tenantId),
            eq(customers.lastDeviceId, deviceId)
          )
        )
        .limit(1);
      if (matched) resolvedCustomerId = matched.id;
    }

    await db.insert(customerQrScans).values({
      tenantId: params.tenantId,
      branchId: params.branchId || null,
      customerId: resolvedCustomerId,
      qrToken: String(params.qrToken || '').slice(0, 120),
      qrMode: params.qrMode === 'zone' ? 'zone' : 'table',
      tableId: params.tableId || null,
      tableLabel: String(params.tableLabel || '').slice(0, 60),
      zoneName: String(params.zoneName || '').slice(0, 80),
      deviceId,
      deviceName,
      ipAddress,
      userAgent,
    });
  } catch (err) {
    console.warn('recordCustomerQrScan skipped:', err);
  }
}

/**
 * Links any previously anonymous QR scans from the same deviceId to this signed-in customer.
 */
export async function attributeRecentDeviceScansToCustomer(
  tenantId: number,
  customerId: number,
  req: Request
): Promise<void> {
  try {
    const deviceId = extractClientDeviceId(req);
    if (!deviceId) return;
    await ensureCustomerQrScansTable();
    await db
      .update(customerQrScans)
      .set({ customerId })
      .where(
        and(
          eq(customerQrScans.tenantId, tenantId),
          eq(customerQrScans.deviceId, deviceId),
          isNull(customerQrScans.customerId)
        )
      );
  } catch (err) {
    console.warn('attributeRecentDeviceScansToCustomer skipped:', err);
  }
}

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
