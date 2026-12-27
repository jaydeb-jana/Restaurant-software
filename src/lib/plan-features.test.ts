import { describe, expect, test } from 'bun:test';
import {
  getEffectivePlanLimits,
  getRequiredPlanFeatureForRoute,
  hasPlanFeature,
  resolveEffectiveTenantPlan,
} from './plan-features';

describe('plan-features helpers', () => {
  const basePlan = {
    id: 1,
    code: 'starter',
    name: 'Starter Cafe',
    tagline: 'For single-outlet cafes',
    monthlyPriceInr: 2499,
    yearlyPriceInr: 23990,
    maxBranches: 1,
    maxStaff: 12,
    maxOrdersPerMonth: 2500,
    featuresJson: ['GST POS Billing', 'Live Orders Management'],
    featureKeysJson: ['posBilling', 'liveOrders'],
    limitsJson: {
      maxTables: 20,
      maxMenuItems: 150,
      maxCustomers: 1000,
      maxWhatsAppAccounts: 1,
      maxGalleryPhotos: 12,
    },
  };

  test('resolveEffectiveTenantPlan applies shop-specific custom overrides when planSyncEnabled is false', () => {
    const tenant = {
      planId: 1,
      planSyncEnabled: false,
      customPlanJson: {
        name: 'Starter Custom',
        monthlyPriceInr: 2999,
        yearlyPriceInr: 29990,
        maxBranches: 3,
        maxStaff: 25,
        maxOrdersPerMonth: 5000,
        featuresJson: ['GST POS Billing'],
        featureKeysJson: ['posBilling'],
        limitsJson: {
          maxTables: 40,
          maxMenuItems: 300,
          maxCustomers: 2000,
          maxWhatsAppAccounts: 2,
          maxGalleryPhotos: 24,
        },
      },
    };

    const effective = resolveEffectiveTenantPlan(tenant, basePlan);
    expect(effective?.name).toBe('Starter Custom');
    expect(effective?.isCustomPlan).toBe(true);

    const limits = getEffectivePlanLimits(effective);
    expect(limits.maxBranches).toBe(3);
    expect(limits.maxStaff).toBe(25);
    expect(limits.maxOrdersPerMonth).toBe(5000);
    expect(limits.maxTables).toBe(40);
    expect(limits.maxMenuItems).toBe(300);
    expect(limits.maxCustomers).toBe(2000);
    expect(limits.maxWhatsAppAccounts).toBe(2);
    expect(limits.maxGalleryPhotos).toBe(24);
  });

  test('hasPlanFeature enforces explicit featureKeysJson accurately', () => {
    expect(hasPlanFeature(basePlan, 'posBilling')).toBe(true);
    expect(hasPlanFeature(basePlan, 'liveOrders')).toBe(true);
    expect(hasPlanFeature(basePlan, 'kitchenDisplay')).toBe(false);
    expect(hasPlanFeature(basePlan, 'aiAdvisor')).toBe(false);
  });

  test('hasPlanFeature preserves backward compatibility for legacy Everything-in plans', () => {
    const legacyGrowth = {
      featureKeysJson: [],
      featuresJson: ['Everything in Starter', 'AI Business Intelligence Assistant'],
    };
    expect(hasPlanFeature(legacyGrowth, 'posBilling')).toBe(true);
    expect(hasPlanFeature(legacyGrowth, 'kitchenDisplay')).toBe(true);
  });

  test('getRequiredPlanFeatureForRoute maps workspace routes to feature keys', () => {
    expect(getRequiredPlanFeatureForRoute('/pos')).toBe('posBilling');
    expect(getRequiredPlanFeatureForRoute('/kds')).toBe('kitchenDisplay');
    expect(getRequiredPlanFeatureForRoute('/tables')).toBe('tablesFloorPlan');
    expect(getRequiredPlanFeatureForRoute('/plan')).toBeNull();
  });
});
