export interface AutoFilterConfig {
  enabled: boolean;
  /** Hold subsequent orders placed within cooldown window from same table, IP, or device/session. */
  rateLimitEnabled: boolean;
  cooldownSeconds: number;
  /** Number of orders allowed within cooldownSeconds before holding the next order (default 3). */
  maxOrdersPerCooldown: number;
  /** Hold orders exceeding the order amount threshold from auto-KOT. */
  valueThresholdEnabled: boolean;
  maxOrderValueInr: number;
}

export interface AutoAcceptOrdersConfig {
  enabled: boolean;
  /** Seconds to wait before automatically accepting a new order (0 = instant). */
  delaySeconds: number;
  /** Default true: fully online-paid guest orders go directly to Kitchen (KOT). */
  autoSendPaidToKitchen?: boolean;
  autoFilter?: AutoFilterConfig;
  updatedAt?: string;
  updatedByName?: string;
}

export type OrderRiskReasonCode = 'rate_limit' | 'high_value';

export interface OrderRiskReason {
  code: OrderRiskReasonCode;
  label: string;
  detail: string;
  score: number;
}

export interface OrderRiskAssessment {
  verdict: 'clean' | 'flagged';
  riskScore: number;
  reasons: OrderRiskReason[];
  deviceId?: string;
  ipAddress?: string;
  tableKey?: string;
  autoAccepted?: boolean;
  verifiedAt?: string | null;
  verifiedByName?: string;
}

export const AUTO_ACCEPT_MIN_DELAY_SECONDS = 0;
export const AUTO_ACCEPT_MAX_DELAY_SECONDS = 3600; // 60 minutes

export const DEFAULT_AUTO_FILTER_CONFIG: AutoFilterConfig = {
  enabled: true,
  rateLimitEnabled: true,
  cooldownSeconds: 120,
  maxOrdersPerCooldown: 3,
  valueThresholdEnabled: true,
  maxOrderValueInr: 1500,
};

export const DEFAULT_AUTO_ACCEPT_CONFIG: AutoAcceptOrdersConfig = {
  enabled: false,
  delaySeconds: 30,
  autoSendPaidToKitchen: true,
  autoFilter: { ...DEFAULT_AUTO_FILTER_CONFIG },
};

export const AUTO_ACCEPT_DELAY_PRESETS: Array<{ label: string; seconds: number }> = [
  { label: 'Instant', seconds: 0 },
  { label: '15s', seconds: 15 },
  { label: '30s', seconds: 30 },
  { label: '1 min', seconds: 60 },
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
];

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function clampAcceptDelaySeconds(raw: unknown): number {
  return clampInt(
    raw,
    DEFAULT_AUTO_ACCEPT_CONFIG.delaySeconds,
    AUTO_ACCEPT_MIN_DELAY_SECONDS,
    AUTO_ACCEPT_MAX_DELAY_SECONDS
  );
}

export function normalizeAutoFilterConfig(raw: unknown): AutoFilterConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AUTO_FILTER_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    enabled:
      obj.enabled !== undefined ? Boolean(obj.enabled) : DEFAULT_AUTO_FILTER_CONFIG.enabled,
    rateLimitEnabled:
      obj.rateLimitEnabled !== undefined
        ? Boolean(obj.rateLimitEnabled)
        : DEFAULT_AUTO_FILTER_CONFIG.rateLimitEnabled,
    cooldownSeconds: clampInt(obj.cooldownSeconds, DEFAULT_AUTO_FILTER_CONFIG.cooldownSeconds, 30, 900),
    maxOrdersPerCooldown: clampInt(
      obj.maxOrdersPerCooldown,
      DEFAULT_AUTO_FILTER_CONFIG.maxOrdersPerCooldown,
      1,
      10
    ),
    valueThresholdEnabled:
      obj.valueThresholdEnabled !== undefined
        ? Boolean(obj.valueThresholdEnabled)
        : DEFAULT_AUTO_FILTER_CONFIG.valueThresholdEnabled,
    maxOrderValueInr: clampInt(
      obj.maxOrderValueInr,
      DEFAULT_AUTO_FILTER_CONFIG.maxOrderValueInr,
      100,
      100_000
    ),
  };
}

export function normalizeAutoAcceptConfig(raw: unknown): AutoAcceptOrdersConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_AUTO_ACCEPT_CONFIG,
      autoFilter: { ...DEFAULT_AUTO_FILTER_CONFIG },
    };
  }
  const obj = raw as Record<string, unknown>;
  const config: AutoAcceptOrdersConfig = {
    enabled: Boolean(obj.enabled),
    delaySeconds: clampAcceptDelaySeconds(
      obj.delaySeconds !== undefined ? obj.delaySeconds : DEFAULT_AUTO_ACCEPT_CONFIG.delaySeconds
    ),
    autoSendPaidToKitchen:
      obj.autoSendPaidToKitchen !== undefined
        ? Boolean(obj.autoSendPaidToKitchen)
        : DEFAULT_AUTO_ACCEPT_CONFIG.autoSendPaidToKitchen,
    autoFilter: normalizeAutoFilterConfig(obj.autoFilter),
  };
  if (typeof obj.updatedAt === 'string' && obj.updatedAt.trim()) {
    config.updatedAt = obj.updatedAt;
  }
  if (typeof obj.updatedByName === 'string' && obj.updatedByName.trim()) {
    config.updatedByName = obj.updatedByName;
  }
  return config;
}

export function formatAcceptDelayShort(seconds: number): string {
  const clamped = clampAcceptDelaySeconds(seconds);
  if (clamped === 0) return 'Instant';
  if (clamped < 60) return `${clamped}s`;
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function formatAcceptDelayLong(seconds: number): string {
  const clamped = clampAcceptDelaySeconds(seconds);
  if (clamped === 0) return 'immediately (no delay)';
  if (clamped < 60) return `${clamped} second${clamped === 1 ? '' : 's'}`;
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  if (rem === 0) return `${mins} minute${mins === 1 ? '' : 's'}`;
  return `${mins} min ${rem} sec`;
}

export function formatCountdownSeconds(remainingSeconds: number): string {
  const safe = Math.max(0, Math.ceil(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getAutoAcceptDeadlineMs(createdAtIso: string, delaySeconds: number): number {
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return Date.now();
  return createdMs + clampAcceptDelaySeconds(delaySeconds) * 1000;
}

export function getAutoAcceptRemainingSeconds(
  createdAtIso: string,
  delaySeconds: number,
  nowMs: number = Date.now()
): number {
  const deadlineMs = getAutoAcceptDeadlineMs(createdAtIso, delaySeconds);
  const remainingMs = deadlineMs - nowMs;
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

export function getAutoAcceptProgressPercent(
  createdAtIso: string,
  delaySeconds: number,
  nowMs: number = Date.now()
): number {
  const safeDelayMs = clampAcceptDelaySeconds(delaySeconds) * 1000;
  if (safeDelayMs <= 0) return 100;
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return 100;
  const elapsedMs = Math.max(0, nowMs - createdMs);
  return Math.min(100, Math.max(0, (elapsedMs / safeDelayMs) * 100));
}

export interface RiskEvaluationInput {
  config: AutoFilterConfig;
  orderType: string;
  actorRole: string;
  totalInr: number;
  /** True when the customer fully paid online (UPI, card, wallet) at order placement. */
  isPrepaidOnline?: boolean;
  recentCooldownMatchCount: {
    sameTable: number;
    sameIp: number;
    sameDeviceOrSession: number;
  };
}

export function evaluateOrderRiskSignals(input: RiskEvaluationInput): {
  verdict: 'clean' | 'flagged';
  riskScore: number;
  reasons: OrderRiskReason[];
} {
  const cfg = normalizeAutoFilterConfig(input.config);
  if (!cfg.enabled) {
    return { verdict: 'clean', riskScore: 0, reasons: [] };
  }

  // Prepaid online-paid orders carry zero risk and always bypass Auto Filter checks.
  if (input.isPrepaidOnline) {
    return { verdict: 'clean', riskScore: 0, reasons: [] };
  }

  // Staff orders (POS / Waiter) always bypass guest Auto Filter checks.
  const isGuestOrder =
    input.orderType === 'qr_table' ||
    input.orderType === 'online' ||
    input.actorRole === 'customer';
  if (!isGuestOrder) {
    return { verdict: 'clean', riskScore: 0, reasons: [] };
  }

  const reasons: OrderRiskReason[] = [];
  let totalScore = 0;

  // 1. Rate Limit / Cooldown (same table, IP, or device/session)
  if (cfg.rateLimitEnabled) {
    const hits: string[] = [];
    if (input.recentCooldownMatchCount.sameTable >= cfg.maxOrdersPerCooldown) {
      hits.push(`same table (${input.recentCooldownMatchCount.sameTable})`);
    }
    if (input.recentCooldownMatchCount.sameIp >= cfg.maxOrdersPerCooldown) {
      hits.push(`same IP (${input.recentCooldownMatchCount.sameIp})`);
    }
    if (input.recentCooldownMatchCount.sameDeviceOrSession >= cfg.maxOrdersPerCooldown) {
      hits.push(`same device/session (${input.recentCooldownMatchCount.sameDeviceOrSession})`);
    }
    if (hits.length > 0) {
      const score = 25;
      totalScore += score;
      reasons.push({
        code: 'rate_limit',
        label: 'Rate Limit',
        detail: `Exceeded ${cfg.maxOrdersPerCooldown} order${cfg.maxOrdersPerCooldown === 1 ? '' : 's'} within ${formatAcceptDelayShort(cfg.cooldownSeconds)} from ${hits.join(', ')}.`,
        score,
      });
    }
  }

  // 2. Order Amount Threshold
  if (cfg.valueThresholdEnabled) {
    const totalAmount = Number(input.totalInr) || 0;
    if (totalAmount > cfg.maxOrderValueInr) {
      const score = 25;
      totalScore += score;
      reasons.push({
        code: 'high_value',
        label: 'High Value',
        detail: `Order total ₹${Math.round(totalAmount).toLocaleString('en-IN')} exceeds ₹${cfg.maxOrderValueInr.toLocaleString('en-IN')} auto-KOT limit.`,
        score,
      });
    }
  }

  return {
    verdict: reasons.length > 0 ? 'flagged' : 'clean',
    riskScore: totalScore,
    reasons,
  };
}
