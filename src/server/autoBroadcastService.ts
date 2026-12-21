import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  autoBroadcastLogs,
  autoBroadcastRules,
  broadcastCampaigns,
  broadcastDeliveries,
  notifications,
  orders,
  subscriptionPlans,
  tenants,
  users,
} from '../db/schema.ts';
import {
  AUTO_BROADCAST_DEFAULT_RULES,
  getAutoBroadcastRuleMeta,
  matchesBroadcastAudience,
  renderBroadcastTemplate,
  type AutoBroadcastTriggerKey,
  type BroadcastChannel,
  type BroadcastType,
} from '../lib/broadcast-templates.ts';
import { emitTenantEvent } from './realtime.ts';
import {
  armNextScheduledBroadcastWakeup,
  publishDueScheduledBroadcasts,
} from './broadcastDispatch.ts';

let ensureDefaultsPromise: Promise<void> | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;
let startupTimer: NodeJS.Timeout | null = null;
let schedulerRunning = false;

const SCHEDULE_TRIGGER_KEYS: AutoBroadcastTriggerKey[] = AUTO_BROADCAST_DEFAULT_RULES.filter(
  (r) => r.mode === 'schedule'
).map((r) => r.triggerKey);

function formatIsoDay(value?: Date | string | null): string {
  if (!value) return 'none';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return 'none';
  return d.toISOString().slice(0, 10);
}

export async function ensureDefaultAutoBroadcastRules(): Promise<void> {
  if (!ensureDefaultsPromise) {
    ensureDefaultsPromise = (async () => {
      await db
        .insert(autoBroadcastRules)
        .values(
          AUTO_BROADCAST_DEFAULT_RULES.map((def) => ({
            triggerKey: def.triggerKey,
            name: def.name,
            description: def.description,
            isEnabled: false,
            type: def.defaultType,
            titleTemplate: def.defaultTitleTemplate,
            bodyTemplate: def.defaultBodyTemplate,
            channelsJson: def.defaultChannels,
          }))
        )
        .onConflictDoNothing({ target: autoBroadcastRules.triggerKey });
    })().catch((err) => {
      ensureDefaultsPromise = null;
      throw err;
    });
  }
  return ensureDefaultsPromise;
}

export async function listAutoBroadcastRules() {
  await ensureDefaultAutoBroadcastRules();
  const rows = await db.select().from(autoBroadcastRules);
  const orderMap = new Map<string, number>(
    AUTO_BROADCAST_DEFAULT_RULES.map((r) => [r.triggerKey, r.sortOrder])
  );
  return rows
    .map((row) => {
      const meta = getAutoBroadcastRuleMeta(row.triggerKey);
      return {
        ...row,
        mode: meta?.mode ?? 'schedule',
        sortOrder: orderMap.get(row.triggerKey) ?? 99,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function updateAutoBroadcastRule(
  id: number,
  patch: {
    isEnabled?: boolean;
    type?: BroadcastType;
    titleTemplate?: string;
    bodyTemplate?: string;
    channels?: BroadcastChannel[];
  },
  actorEmail: string
) {
  await ensureDefaultAutoBroadcastRules();
  const updateSet: Record<string, unknown> = {
    updatedAt: new Date(),
    updatedByEmail: actorEmail,
  };
  if (patch.isEnabled !== undefined) updateSet.isEnabled = patch.isEnabled;
  if (patch.type !== undefined) updateSet.type = patch.type;
  if (patch.titleTemplate !== undefined) updateSet.titleTemplate = patch.titleTemplate;
  if (patch.bodyTemplate !== undefined) updateSet.bodyTemplate = patch.bodyTemplate;
  if (patch.channels !== undefined) {
    updateSet.channelsJson = Array.from(new Set(patch.channels));
  }

  const [updated] = await db
    .update(autoBroadcastRules)
    .set(updateSet)
    .where(eq(autoBroadcastRules.id, id))
    .returning();

  if (!updated) return null;
  const meta = getAutoBroadcastRuleMeta(updated.triggerKey);
  return {
    ...updated,
    mode: meta?.mode ?? 'schedule',
    sortOrder: meta?.sortOrder ?? 99,
  };
}

function buildDedupeKey(
  triggerKey: AutoBroadcastTriggerKey,
  tenant: {
    id: number;
    planId: number | null;
    subscriptionRenewsAt: Date | null;
    trialEndsAt: Date | null;
  }
): string {
  const endDay = formatIsoDay(tenant.subscriptionRenewsAt || tenant.trialEndsAt);
  if (triggerKey === 'new_account_created') {
    return `${triggerKey}:${tenant.id}:signup`;
  }
  if (triggerKey === 'new_plan_subscribed') {
    return `${triggerKey}:${tenant.id}:plan_${tenant.planId ?? 0}:${endDay}`;
  }
  return `${triggerKey}:${tenant.id}:${endDay}`;
}

export async function fireAutoBroadcastForTenant(params: {
  triggerKey: AutoBroadcastTriggerKey;
  tenantId: number;
  forceRule?: typeof autoBroadcastRules.$inferSelect;
}): Promise<{ fired: boolean; skipped?: string; campaignId?: number }> {
  await ensureDefaultAutoBroadcastRules();

  const rule =
    params.forceRule ??
    (
      await db
        .select()
        .from(autoBroadcastRules)
        .where(eq(autoBroadcastRules.triggerKey, params.triggerKey))
        .limit(1)
    )[0];

  if (!rule || !rule.isEnabled) {
    return { fired: false, skipped: 'rule_disabled' };
  }

  const [shop] = await db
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
    .from(tenants)
    .where(eq(tenants.id, params.tenantId))
    .limit(1);

  if (!shop) return { fired: false, skipped: 'tenant_not_found' };

  const dedupeKey = buildDedupeKey(params.triggerKey, shop);

  // Atomically claim this (rule, tenant, cycle) slot so concurrent runs never duplicate
  const [claimedLog] = await db
    .insert(autoBroadcastLogs)
    .values({
      ruleId: rule.id,
      tenantId: shop.id,
      triggerKey: rule.triggerKey,
      dedupeKey,
    })
    .onConflictDoNothing({ target: autoBroadcastLogs.dedupeKey })
    .returning({ id: autoBroadcastLogs.id });

  if (!claimedLog) {
    return { fired: false, skipped: 'already_sent' };
  }

  try {
    const [[owner], planRows, [orderAgg]] = await Promise.all([
      db
        .select({
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
        })
        .from(users)
        .where(and(eq(users.tenantId, shop.id), eq(users.role, 'owner')))
        .limit(1),
      shop.planId
        ? db
            .select({
              id: subscriptionPlans.id,
              name: subscriptionPlans.name,
              monthlyPriceInr: subscriptionPlans.monthlyPriceInr,
              yearlyPriceInr: subscriptionPlans.yearlyPriceInr,
            })
            .from(subscriptionPlans)
            .where(eq(subscriptionPlans.id, shop.planId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          count: sql<number>`count(*)::int`,
          gmv: sql<number>`coalesce(sum(${orders.totalInr}), 0)::float`,
        })
        .from(orders)
        .where(eq(orders.tenantId, shop.id)),
    ]);

    const plan = planRows[0];
    const mrr =
      shop.status === 'active' && plan
        ? shop.billingCycle === 'yearly'
          ? Math.round(plan.yearlyPriceInr / 12)
          : plan.monthlyPriceInr
        : 0;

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
      orderCount: Number(orderAgg?.count || 0),
      gmvInr: Number(orderAgg?.gmv || 0),
    };

    const renderedTitle = renderBroadcastTemplate(rule.titleTemplate, ctx);
    const renderedBody = renderBroadcastTemplate(rule.bodyTemplate, ctx);
    const channels = (
      rule.channelsJson?.length ? rule.channelsJson : ['in_app']
    ) as BroadcastChannel[];

    const [campaign] = await db
      .insert(broadcastCampaigns)
      .values({
        announcementId: null,
        templateId: null,
        title: `[Auto] ${rule.name} — ${shop.name}`,
        body: renderedBody,
        type: rule.type,
        channelsJson: channels,
        audienceType: rule.triggerKey,
        targetTenantIdsJson: [shop.id],
        totalRecipients: 1,
        status: 'published',
        createdByEmail: 'auto-system',
      })
      .returning({ id: broadcastCampaigns.id });

    const now = new Date();
    const deliveryValues: Array<typeof broadcastDeliveries.$inferInsert> = [];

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
          statusNote: 'Auto-delivered live to shop inbox',
          sentAt: now,
          updatedAt: now,
        });
      } else if (channel === 'whatsapp') {
        const hasPhone = recipientPhone.replace(/\D/g, '').length >= 10;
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
            ? 'Auto-queued for WhatsApp'
            : 'Skipped — no valid mobile number',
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
            ? 'Auto-queued for Email'
            : 'Skipped — no email address',
          updatedAt: now,
        });
      }
    }

    if (deliveryValues.length > 0) {
      await db.insert(broadcastDeliveries).values(deliveryValues);
    }

    await Promise.all([
      db
        .update(autoBroadcastLogs)
        .set({ campaignId: campaign.id })
        .where(eq(autoBroadcastLogs.id, claimedLog.id)),
      db
        .update(autoBroadcastRules)
        .set({
          totalSentCount: sql`${autoBroadcastRules.totalSentCount} + 1`,
          lastTriggeredAt: now,
          updatedAt: now,
        })
        .where(eq(autoBroadcastRules.id, rule.id)),
    ]);

    return { fired: true, campaignId: campaign.id };
  } catch (err) {
    // Release dedupe lock on unexpected failure so it can retry cleanly
    await db.delete(autoBroadcastLogs).where(eq(autoBroadcastLogs.id, claimedLog.id)).catch(() => {});
    throw err;
  }
}

export async function runScheduledAutoBroadcastCheck(): Promise<{
  checkedRules: number;
  triggeredCount: number;
  skippedDuplicates: number;
}> {
  if (schedulerRunning) {
    return { checkedRules: 0, triggeredCount: 0, skippedDuplicates: 0 };
  }
  schedulerRunning = true;
  try {
    await ensureDefaultAutoBroadcastRules();

    const enabledRules = await db
      .select()
      .from(autoBroadcastRules)
      .where(
        and(
          eq(autoBroadcastRules.isEnabled, true),
          inArray(autoBroadcastRules.triggerKey, SCHEDULE_TRIGGER_KEYS)
        )
      );

    // Zero tenant queries if no schedule rule is enabled
    if (enabledRules.length === 0) {
      return { checkedRules: 0, triggeredCount: 0, skippedDuplicates: 0 };
    }

    const [allTenants, allPlans] = await Promise.all([
      db
        .select({
          id: tenants.id,
          status: tenants.status,
          planId: tenants.planId,
          billingCycle: tenants.billingCycle,
          trialEndsAt: tenants.trialEndsAt,
          subscriptionRenewsAt: tenants.subscriptionRenewsAt,
          createdAt: tenants.createdAt,
        })
        .from(tenants),
      db.select().from(subscriptionPlans),
    ]);

    const planMap = new Map(allPlans.map((p) => [p.id, p]));
    const nowMs = Date.now();
    let triggeredCount = 0;
    let skippedDuplicates = 0;

    for (const rule of enabledRules) {
      for (const t of allTenants) {
        const plan = t.planId ? planMap.get(t.planId) : undefined;
        const mrr =
          t.status === 'active' && plan
            ? t.billingCycle === 'yearly'
              ? Math.round(plan.yearlyPriceInr / 12)
              : plan.monthlyPriceInr
            : 0;

        const matches = matchesBroadcastAudience(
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
          rule.triggerKey,
          undefined,
          nowMs
        );
        if (!matches) continue;

        const res = await fireAutoBroadcastForTenant({
          triggerKey: rule.triggerKey as AutoBroadcastTriggerKey,
          tenantId: t.id,
          forceRule: rule,
        });
        if (res.fired) triggeredCount += 1;
        else if (res.skipped === 'already_sent') skippedDuplicates += 1;
      }
    }

    return {
      checkedRules: enabledRules.length,
      triggeredCount,
      skippedDuplicates,
    };
  } finally {
    schedulerRunning = false;
  }
}

export function startAutoBroadcastScheduler(): void {
  if (schedulerTimer || startupTimer) return;
  const HOUR_MS = 60 * 60 * 1000;

  // Quickly publish any overdue scheduled broadcasts & arm exact-second wakeup
  const scheduledBootTimer = setTimeout(() => {
    void publishDueScheduledBroadcasts()
      .catch((err) => console.error('Initial scheduled broadcast sweep failed:', err))
      .finally(() => {
        void armNextScheduledBroadcastWakeup();
      });
  }, 5_000);
  scheduledBootTimer.unref?.();

  // Delay initial auto-broadcast lifecycle check by 30s so server boot stays fast and quiet
  startupTimer = setTimeout(() => {
    startupTimer = null;
    void runScheduledAutoBroadcastCheck().catch((err) => {
      console.error('Auto broadcast scheduled check failed:', err);
    });
  }, 30_000);
  startupTimer.unref?.();

  schedulerTimer = setInterval(() => {
    void runScheduledAutoBroadcastCheck().catch((err) => {
      console.error('Auto broadcast hourly check failed:', err);
    });
  }, HOUR_MS);
  schedulerTimer.unref?.();
}
