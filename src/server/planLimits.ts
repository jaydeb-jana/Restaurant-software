import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { subscriptionPlans, tenants } from '../db/schema.ts';
import {
  getEffectivePlanLimits,
  getPlanFeatureLabel,
  hasPlanFeature,
  resolveEffectiveTenantPlan,
  type EffectiveAllPlanLimits,
} from '../lib/plan-features.ts';

export async function getTenantEffectivePlan(tenantId: number) {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return null;
  const [catalogPlan] = tenant.planId
    ? await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, tenant.planId))
        .limit(1)
    : [];
  return resolveEffectiveTenantPlan(tenant, catalogPlan) || catalogPlan || null;
}

export async function enforcePlanLimit(params: {
  tenantId: number;
  limitKey: keyof EffectiveAllPlanLimits;
  currentCount: number;
  resourceLabel: string;
  incomingCount?: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const plan = await getTenantEffectivePlan(params.tenantId);
  if (!plan) return { ok: true };

  const limits = getEffectivePlanLimits(plan);
  const maxAllowed = limits[params.limitKey];
  if (maxAllowed < 0) return { ok: true }; // -1 = Unlimited

  const nextTotal =
    params.incomingCount !== undefined ? params.incomingCount : params.currentCount + 1;

  if (nextTotal > maxAllowed) {
    return {
      ok: false,
      status: 403,
      error: `Your ${plan.name} plan allows up to ${maxAllowed.toLocaleString('en-IN')} ${params.resourceLabel}. Upgrade your plan or ask your platform admin to raise this limit.`,
    };
  }

  return { ok: true };
}

export async function enforcePlanFeature(
  tenantId: number,
  featureKey: string
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const plan = await getTenantEffectivePlan(tenantId);
  if (!plan) return { ok: true };

  if (!hasPlanFeature(plan, featureKey)) {
    const label = getPlanFeatureLabel(featureKey);
    return {
      ok: false,
      status: 403,
      error: `${label} is not included in your ${plan.name} plan. Upgrade your plan to unlock this feature.`,
    };
  }

  return { ok: true };
}
