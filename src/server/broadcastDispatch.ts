import { and, asc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  broadcastCampaigns,
  broadcastDeliveries,
  notifications,
  platformAnnouncements,
  subscriptionPlans,
  tenants,
  users,
} from '../db/schema.ts';
import {
  matchesBroadcastAudience,
  renderBroadcastTemplate,
  type BroadcastChannel,
} from '../lib/broadcast-templates.ts';
import { recordAuditLog } from './automation.ts';
import { emitGlobalEvent, emitTenantEvent } from './realtime.ts';
import {
  getPlatformMessagingSettingsRaw,
  sendViaResend,
  sendViaWhatsAppGateway,
} from './platformMessaging.ts';

let nextWakeupTimer: NodeJS.Timeout | null = null;
let publishSweepRunning = false;
const MAX_TIMEOUT_MS = 30 * 60 * 1000; // Re-arm every 30 min max to avoid 32-bit overflow

export async function resolveBroadcastRecipients(audienceType: string, targetIds: number[]) {
  const [allTenants, allPlans, allUsers, orderAggRows] = await Promise.all([
    db
      .select({
        id: tenants.id,
        name: tenants.name,
        email: tenants.email,
        phone: tenants.phone,
        status: tenants.status,
        planId: tenants.planId,
        billingCycle: tenants.billingCycle,
        trialEndsAt: tenants.trialEndsAt,
        subscriptionRenewsAt: tenants.subscriptionRenewsAt,
        createdAt: tenants.createdAt,
      })
      .from(tenants),
    db
      .select({
        id: subscriptionPlans.id,
        name: subscriptionPlans.name,
        monthlyPriceInr: subscriptionPlans.monthlyPriceInr,
        yearlyPriceInr: subscriptionPlans.yearlyPriceInr,
      })
      .from(subscriptionPlans),
    db
      .select({
        tenantId: users.tenantId,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        role: users.role,
      })
      .from(users),
    db.execute(sql`
      SELECT tenant_id, count(*)::int AS order_count, coalesce(sum(total_inr), 0)::float AS gmv_inr
      FROM orders
      GROUP BY tenant_id
    `),
  ]);

  const planMap = new Map(allPlans.map((p) => [p.id, p]));
  const orderStats = new Map<number, { count: number; gmv: number }>();
  for (const row of (orderAggRows.rows || []) as Array<Record<string, unknown>>) {
    orderStats.set(Number(row.tenant_id), {
      count: Number(row.order_count || 0),
      gmv: Number(row.gmv_inr || 0),
    });
  }

  const ownerByTenant = new Map<number, { fullName: string; email: string; phone: string }>();
  for (const u of allUsers) {
    if (!u.tenantId || u.role === 'super_admin') continue;
    if (u.role === 'owner' || !ownerByTenant.has(u.tenantId)) {
      if (u.role === 'owner' || u.role === 'admin' || u.role === 'manager') {
        ownerByTenant.set(u.tenantId, {
          fullName: u.fullName || '',
          email: u.email || '',
          phone: u.phone || '',
        });
      }
    }
  }

  const targetIdSet = new Set(targetIds);
  const nowMs = Date.now();
  const recipients = allTenants.filter((t) => {
    const plan = t.planId ? planMap.get(t.planId) : undefined;
    const mrr =
      t.status === 'active' && plan
        ? t.billingCycle === 'yearly'
          ? Math.round(plan.yearlyPriceInr / 12)
          : plan.monthlyPriceInr
        : 0;
    return matchesBroadcastAudience(
      {
        id: t.id,
        status: t.status,
        planId: t.planId,
        billingCycle: t.billingCycle,
        mrrInr: mrr,
        trialEndsAt: t.trialEndsAt,
        subscriptionRenewsAt: t.subscriptionRenewsAt,
        createdAt: t.createdAt,
      },
      audienceType,
      targetIdSet,
      nowMs
    );
  });

  return { recipients, planMap, orderStats, ownerByTenant };
}

export async function dispatchBroadcastDeliveries(params: {
  campaign: typeof broadcastCampaigns.$inferSelect;
  channels: BroadcastChannel[];
  recipients: Awaited<ReturnType<typeof resolveBroadcastRecipients>>['recipients'];
  planMap: Awaited<ReturnType<typeof resolveBroadcastRecipients>>['planMap'];
  orderStats: Awaited<ReturnType<typeof resolveBroadcastRecipients>>['orderStats'];
  ownerByTenant: Awaited<ReturnType<typeof resolveBroadcastRecipients>>['ownerByTenant'];
}) {
  const { campaign, channels, recipients, planMap, orderStats, ownerByTenant } = params;
  const now = new Date();
  const deliveryValues: Array<typeof broadcastDeliveries.$inferInsert> = [];

  for (const shop of recipients) {
    const owner = ownerByTenant.get(shop.id);
    const plan = shop.planId ? planMap.get(shop.planId) : undefined;
    const mrr =
      shop.status === 'active' && plan
        ? shop.billingCycle === 'yearly'
          ? Math.round(plan.yearlyPriceInr / 12)
          : plan.monthlyPriceInr
        : 0;
    const ord = orderStats.get(shop.id) || { count: 0, gmv: 0 };

    const ownerName = owner?.fullName || shop.name;
    const recipientEmail = owner?.email || shop.email || '';
    const recipientPhone = owner?.phone || shop.phone || '';

    const ctx = {
      ownerName,
      shopName: shop.name,
      email: recipientEmail,
      phone: recipientPhone,
      balanceInr: mrr,
      planName: shop.status === 'active' && plan ? plan.name : 'No Plan',
      expiryDate: shop.subscriptionRenewsAt || shop.trialEndsAt || null,
      status: shop.status,
      orderCount: ord.count,
      gmvInr: ord.gmv,
    };

    const renderedTitle = renderBroadcastTemplate(campaign.title, ctx);
    const renderedBody = renderBroadcastTemplate(campaign.body, ctx);

    for (const channel of channels) {
      if (channel === 'in_app') {
        const [notif] = await db
          .insert(notifications)
          .values({
            tenantId: shop.id,
            targetRole: 'owner',
            title: renderedTitle,
            message: renderedBody,
            type: 'system',
            isRead: false,
          })
          .returning({ id: notifications.id });

        emitTenantEvent(shop.id, 'notification:created', {
          notificationId: notif?.id,
          title: renderedTitle,
          type: 'broadcast',
        });

        deliveryValues.push({
          campaignId: campaign.id,
          tenantId: shop.id,
          tenantName: shop.name,
          ownerName,
          recipientEmail,
          recipientPhone,
          channel: 'in_app',
          renderedTitle,
          renderedBody,
          notificationId: notif?.id ?? null,
          status: 'sent',
          statusNote: 'Delivered live to shop inbox',
          sentAt: now,
          updatedAt: now,
        });
      } else if (channel === 'whatsapp') {
        const digits = recipientPhone.replace(/\D/g, '');
        const hasPhone = digits.length >= 10;
        deliveryValues.push({
          campaignId: campaign.id,
          tenantId: shop.id,
          tenantName: shop.name,
          ownerName,
          recipientEmail,
          recipientPhone,
          channel: 'whatsapp',
          renderedTitle,
          renderedBody,
          status: hasPhone ? 'queued' : 'skipped',
          statusNote: hasPhone
            ? 'Queued for WhatsApp API'
            : 'Failed — no valid mobile number',
          updatedAt: now,
        });
      } else if (channel === 'email') {
        const hasEmail = recipientEmail.includes('@');
        deliveryValues.push({
          campaignId: campaign.id,
          tenantId: shop.id,
          tenantName: shop.name,
          ownerName,
          recipientEmail,
          recipientPhone,
          channel: 'email',
          renderedTitle,
          renderedBody,
          status: hasEmail ? 'queued' : 'skipped',
          statusNote: hasEmail
            ? 'Queued for Email API'
            : 'Failed — no email address',
          updatedAt: now,
        });
      }
    }
  }

  if (deliveryValues.length > 0) {
    await db.insert(broadcastDeliveries).values(deliveryValues);
    if (channels.includes('email')) void armEmailDeliveryWorker(500);
    if (channels.includes('whatsapp')) void armWhatsAppDeliveryWorker(1_000);
  }
  return deliveryValues.length;
}

export async function publishScheduledOrDraftCampaign(
  campaignId: number,
  actorEmail: string,
  options?: { isScheduledAuto?: boolean }
): Promise<{
  campaign: typeof broadcastCampaigns.$inferSelect | null;
  deliveryCount: number;
  skipped?: 'not_found' | 'already_published' | 'no_recipients';
}> {
  // Atomically claim the campaign so concurrent calls cannot double-publish
  const [claimed] = await db
    .update(broadcastCampaigns)
    .set({ status: 'published', scheduledAt: null })
    .where(
      and(
        eq(broadcastCampaigns.id, campaignId),
        inArray(broadcastCampaigns.status, ['scheduled', 'draft'])
      )
    )
    .returning();

  if (!claimed) {
    const [exists] = await db
      .select({ id: broadcastCampaigns.id })
      .from(broadcastCampaigns)
      .where(eq(broadcastCampaigns.id, campaignId))
      .limit(1);
    return {
      campaign: null,
      deliveryCount: 0,
      skipped: exists ? 'already_published' : 'not_found',
    };
  }

  const channels = (claimed.channelsJson || ['in_app']) as BroadcastChannel[];
  const targetIds = claimed.targetTenantIdsJson || [];
  const { recipients, planMap, orderStats, ownerByTenant } = await resolveBroadcastRecipients(
    claimed.audienceType,
    targetIds
  );

  if (recipients.length === 0) {
    // Restore previous count cleanly
    await db
      .update(broadcastCampaigns)
      .set({ totalRecipients: 0 })
      .where(eq(broadcastCampaigns.id, campaignId));
    return {
      campaign: { ...claimed, totalRecipients: 0 },
      deliveryCount: 0,
      skipped: 'no_recipients',
    };
  }

  let announcementId: number | null = claimed.announcementId;
  if (channels.includes('in_app')) {
    const mappedSeverity =
      claimed.type === 'maintenance' || claimed.type === 'alert'
        ? 'maintenance'
        : claimed.type === 'feature' || claimed.type === 'offer'
        ? 'feature'
        : 'info';
    const [ann] = await db
      .insert(platformAnnouncements)
      .values({
        title: claimed.title,
        body: claimed.body.slice(0, 600),
        severity: mappedSeverity,
        isActive: true,
      })
      .returning({ id: platformAnnouncements.id });
    announcementId = ann?.id ?? null;
  }

  const [finalCampaign] = await db
    .update(broadcastCampaigns)
    .set({
      announcementId,
      totalRecipients: recipients.length,
    })
    .where(eq(broadcastCampaigns.id, campaignId))
    .returning();

  const deliveryCount = await dispatchBroadcastDeliveries({
    campaign: finalCampaign,
    channels,
    recipients,
    planMap,
    orderStats,
    ownerByTenant,
  });

  emitGlobalEvent('broadcast:published', { campaignId: finalCampaign.id });

  void recordAuditLog({
    tenantId: null,
    actorEmail,
    actorRole: options?.isScheduledAuto ? 'system' : 'super_admin',
    action: options?.isScheduledAuto ? 'BROADCAST_SCHEDULED_PUBLISHED' : 'BROADCAST_PUBLISHED',
    entityType: 'broadcast',
    entityId: finalCampaign.id,
    details: `${options?.isScheduledAuto ? 'Auto-published scheduled' : 'Published'} "${finalCampaign.title}" via ${channels.join(', ')} to ${recipients.length} shops`,
  }).catch((err) => console.error('Non-blocking audit log error:', err));

  return { campaign: finalCampaign, deliveryCount };
}

export async function publishDueScheduledBroadcasts(): Promise<number> {
  if (publishSweepRunning) return 0;
  publishSweepRunning = true;
  let publishedCount = 0;
  try {
    const now = new Date();
    const dueRows = await db
      .select({ id: broadcastCampaigns.id })
      .from(broadcastCampaigns)
      .where(
        and(
          eq(broadcastCampaigns.status, 'scheduled'),
          isNotNull(broadcastCampaigns.scheduledAt),
          lte(broadcastCampaigns.scheduledAt, now)
        )
      )
      .orderBy(asc(broadcastCampaigns.scheduledAt))
      .limit(20);

    for (const row of dueRows) {
      const res = await publishScheduledOrDraftCampaign(row.id, 'scheduler', {
        isScheduledAuto: true,
      });
      if (res.campaign) publishedCount += 1;
    }
    return publishedCount;
  } finally {
    publishSweepRunning = false;
  }
}

export function clearScheduledBroadcastTimer(): void {
  if (nextWakeupTimer) {
    clearTimeout(nextWakeupTimer);
    nextWakeupTimer = null;
  }
}

export async function armNextScheduledBroadcastWakeup(): Promise<void> {
  clearScheduledBroadcastTimer();
  try {
    const [next] = await db
      .select({
        id: broadcastCampaigns.id,
        scheduledAt: broadcastCampaigns.scheduledAt,
      })
      .from(broadcastCampaigns)
      .where(
        and(
          eq(broadcastCampaigns.status, 'scheduled'),
          isNotNull(broadcastCampaigns.scheduledAt)
        )
      )
      .orderBy(asc(broadcastCampaigns.scheduledAt))
      .limit(1);

    if (!next || !next.scheduledAt) return;

    const delayMs = next.scheduledAt.getTime() - Date.now();
    const waitMs = Math.max(0, Math.min(delayMs + 250, MAX_TIMEOUT_MS));

    nextWakeupTimer = setTimeout(() => {
      nextWakeupTimer = null;
      void publishDueScheduledBroadcasts()
        .catch((err) => console.error('Scheduled broadcast publish failed:', err))
        .finally(() => {
          void armNextScheduledBroadcastWakeup();
        });
    }, waitMs);
    nextWakeupTimer.unref?.();
  } catch (err) {
    console.error('Failed to arm scheduled broadcast wakeup:', err);
  }
}

let emailWorkerTimer: NodeJS.Timeout | null = null;
let waWorkerTimer: NodeJS.Timeout | null = null;
let emailBusy = false;
let waBusy = false;

export function armEmailDeliveryWorker(delayMs = 1_000): void {
  if (emailWorkerTimer) return;
  emailWorkerTimer = setTimeout(() => {
    emailWorkerTimer = null;
    void runNextEmailDelivery();
  }, Math.max(200, delayMs));
  emailWorkerTimer.unref?.();
}

export function armWhatsAppDeliveryWorker(delayMs = 1_000): void {
  if (waWorkerTimer) return;
  waWorkerTimer = setTimeout(() => {
    waWorkerTimer = null;
    void runNextWhatsAppDelivery();
  }, Math.max(200, delayMs));
  waWorkerTimer.unref?.();
}

async function runNextEmailDelivery(): Promise<void> {
  if (emailBusy) return;
  emailBusy = true;
  try {
    const cfg = await getPlatformMessagingSettingsRaw();
    if (!cfg.resendEnabled || !cfg.resendApiKey || !cfg.resendFromEmail) {
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'failed',
          statusNote: 'Email API not connected — configure Resend in Connect',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(broadcastDeliveries.channel, 'email'),
            eq(broadcastDeliveries.status, 'queued')
          )
        );
      return;
    }

    const [next] = await db
      .select()
      .from(broadcastDeliveries)
      .where(
        and(
          eq(broadcastDeliveries.channel, 'email'),
          eq(broadcastDeliveries.status, 'queued')
        )
      )
      .orderBy(asc(broadcastDeliveries.createdAt), asc(broadcastDeliveries.id))
      .limit(1);

    if (!next) return;

    const sendRes = await sendViaResend({
      to: next.recipientEmail,
      subject: next.renderedTitle,
      text: next.renderedBody,
    });

    const now = new Date();
    if (sendRes.ok) {
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'sent',
          statusNote: `Sent via Resend${sendRes.id ? ` (${sendRes.id.slice(0, 10)})` : ''}`,
          sentAt: now,
          updatedAt: now,
        })
        .where(eq(broadcastDeliveries.id, next.id));
    } else {
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'failed',
          statusNote: sendRes.error.slice(0, 220),
          updatedAt: now,
        })
        .where(eq(broadcastDeliveries.id, next.id));
    }

    const delayMs = Math.max(1, cfg.emailDelaySeconds || 3) * 1000;
    armEmailDeliveryWorker(delayMs);
  } catch (err) {
    console.error('Email delivery worker error:', err);
  } finally {
    emailBusy = false;
  }
}

async function runNextWhatsAppDelivery(): Promise<void> {
  if (waBusy) return;
  waBusy = true;
  try {
    const cfg = await getPlatformMessagingSettingsRaw();
    if (!cfg.waEnabled || !cfg.waGatewayUrl || !cfg.waGatewayApiKey || cfg.waConnectionState !== 'open') {
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'failed',
          statusNote: 'WhatsApp API not connected — connect QR gateway in Connect',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(broadcastDeliveries.channel, 'whatsapp'),
            eq(broadcastDeliveries.status, 'queued')
          )
        );
      return;
    }

    const [next] = await db
      .select()
      .from(broadcastDeliveries)
      .where(
        and(
          eq(broadcastDeliveries.channel, 'whatsapp'),
          eq(broadcastDeliveries.status, 'queued')
        )
      )
      .orderBy(asc(broadcastDeliveries.createdAt), asc(broadcastDeliveries.id))
      .limit(1);

    if (!next) return;

    const sendRes = await sendViaWhatsAppGateway({
      phone: next.recipientPhone,
      text: `${next.renderedTitle}\n\n${next.renderedBody}`,
    });

    const now = new Date();
    if (sendRes.ok) {
      const typedSec = Math.round(sendRes.typingMs / 100) / 10;
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'sent',
          statusNote: `Sent via WhatsApp API (typed ${typedSec}s)`,
          sentAt: now,
          updatedAt: now,
        })
        .where(eq(broadcastDeliveries.id, next.id));
    } else {
      await db
        .update(broadcastDeliveries)
        .set({
          status: 'failed',
          statusNote: sendRes.error.slice(0, 220),
          updatedAt: now,
        })
        .where(eq(broadcastDeliveries.id, next.id));
    }

    const intervalMs = Math.max(1, cfg.whatsappIntervalMinutes || 10) * 60_000;
    armWhatsAppDeliveryWorker(intervalMs);
  } catch (err) {
    console.error('WhatsApp delivery worker error:', err);
  } finally {
    waBusy = false;
  }
}
