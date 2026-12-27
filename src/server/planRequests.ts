import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { getPlatformSettings } from './platformSettingsStore.ts';

let ensured = false;

export async function ensurePlanRequestsTable(): Promise<void> {
  if (ensured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS plan_upgrade_requests (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL,
      tenant_name TEXT NOT NULL DEFAULT '',
      requested_by_user_id INTEGER,
      requested_by_email TEXT NOT NULL DEFAULT '',
      plan_id INTEGER NOT NULL,
      plan_name TEXT NOT NULL DEFAULT '',
      billing_cycle TEXT NOT NULL DEFAULT 'monthly',
      amount_inr INTEGER NOT NULL DEFAULT 0,
      duration_days INTEGER NOT NULL DEFAULT 30,
      upi_id TEXT NOT NULL DEFAULT '',
      screenshot_url TEXT NOT NULL,
      utr_number TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      reviewed_at TIMESTAMP
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS platform_upi_config (
      id INTEGER PRIMARY KEY,
      upi_id TEXT NOT NULL DEFAULT 'restocraft@upi',
      payee_name TEXT NOT NULL DEFAULT 'RestoCraft',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  ensured = true;
}

export async function resolvePlatformUpiConfig(): Promise<{
  upiId: string;
  payeeName: string;
}> {
  await ensurePlanRequestsTable();
  const settings = await getPlatformSettings();
  const fallbackPayee = String(settings.brandName || 'RestoCraft').trim() || 'RestoCraft';
  const envUpi = String(process.env.PLATFORM_UPI_ID || process.env.UPI_ID || '').trim();
  try {
    const res = await db.execute(
      sql`SELECT upi_id, payee_name FROM platform_upi_config WHERE id = 1 LIMIT 1`
    );
    const rows = Array.isArray((res as any)?.rows)
      ? (res as any).rows
      : Array.isArray(res)
      ? res
      : [];
    if (rows[0]?.upi_id) {
      return {
        upiId: String(rows[0].upi_id).trim(),
        payeeName: String(rows[0].payee_name || fallbackPayee).trim() || fallbackPayee,
      };
    }
  } catch {
    // fallback below
  }
  return { upiId: envUpi || 'restocraft@upi', payeeName: fallbackPayee };
}

export async function savePlatformUpiConfig(params: {
  upiId: string;
  payeeName: string;
}): Promise<{ upiId: string; payeeName: string }> {
  await ensurePlanRequestsTable();
  const cleanUpi = params.upiId.trim().toLowerCase();
  const cleanPayee = params.payeeName.trim() || 'RestoCraft';
  await db.execute(sql`
    INSERT INTO platform_upi_config (id, upi_id, payee_name, updated_at)
    VALUES (1, ${cleanUpi}, ${cleanPayee}, NOW())
    ON CONFLICT (id) DO UPDATE
      SET upi_id = EXCLUDED.upi_id,
          payee_name = EXCLUDED.payee_name,
          updated_at = NOW()
  `);
  return { upiId: cleanUpi, payeeName: cleanPayee };
}

export function buildUpiPayUri(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note?: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId,
    pn: params.payeeName,
    am: String(Math.max(1, Math.round(params.amountInr))),
    cu: 'INR',
  });
  if (params.note) {
    qs.set('tn', params.note.slice(0, 60));
  }
  return `upi://pay?${qs.toString()}`;
}

export interface PlanUpgradeRequestRow {
  id: number;
  tenantId: number;
  tenantName: string;
  requestedByUserId: number | null;
  requestedByEmail: string;
  planId: number;
  planName: string;
  billingCycle: 'monthly' | 'yearly';
  amountInr: number;
  durationDays: number;
  upiId: string;
  screenshotUrl: string;
  utrNumber: string;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export function mapPlanRequestRow(row: any): PlanUpgradeRequestRow {
  return {
    id: Number(row.id),
    tenantId: Number(row.tenant_id),
    tenantName: String(row.tenant_name || ''),
    requestedByUserId: row.requested_by_user_id ? Number(row.requested_by_user_id) : null,
    requestedByEmail: String(row.requested_by_email || ''),
    planId: Number(row.plan_id),
    planName: String(row.plan_name || ''),
    billingCycle: row.billing_cycle === 'yearly' ? 'yearly' : 'monthly',
    amountInr: Number(row.amount_inr || 0),
    durationDays: Number(row.duration_days || 30),
    upiId: String(row.upi_id || ''),
    screenshotUrl: String(row.screenshot_url || ''),
    utrNumber: String(row.utr_number || ''),
    note: String(row.note || ''),
    status:
      row.status === 'approved'
        ? 'approved'
        : row.status === 'rejected'
        ? 'rejected'
        : 'pending',
    adminNote: String(row.admin_note || ''),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null,
  };
}

export const PENDING_PLAN_REQUEST_TTL_DAYS = 7;

/**
 * Automatically rejects any pending plan payment request older than 7 days.
 */
export async function expireStalePendingPlanRequests(): Promise<void> {
  await ensurePlanRequestsTable();
  await db.execute(sql`
    UPDATE plan_upgrade_requests
    SET status = 'rejected',
        admin_note = CASE
          WHEN COALESCE(TRIM(admin_note), '') = ''
          THEN 'Automatically rejected after 7 days without verification.'
          ELSE admin_note
        END,
        reviewed_at = NOW()
    WHERE status = 'pending'
      AND created_at <= NOW() - INTERVAL '7 days'
  `);
}
