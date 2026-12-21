import os from 'os';
import fs from 'fs';
import v8 from 'v8';
import { monitorEventLoopDelay } from 'perf_hooks';
import type { NextFunction, Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { getSocketServer } from './realtime.ts';

// ---------- Request & Traffic Metrics (in-memory, zero DB overhead) ----------

interface TrafficCounters {
  startedAt: number;
  totalRequests: number;
  inFlight: number;
  status2xx: number;
  status3xx: number;
  status4xx: number;
  status5xx: number;
  recentTimestamps: number[];
  recentDurationsMs: number[];
  maxDurationMs: number;
}

const traffic: TrafficCounters = {
  startedAt: Date.now(),
  totalRequests: 0,
  inFlight: 0,
  status2xx: 0,
  status3xx: 0,
  status4xx: 0,
  status5xx: 0,
  recentTimestamps: [],
  recentDurationsMs: [],
  maxDurationMs: 0,
};

const MAX_DURATION_SAMPLES = 200;
const MINUTE_WINDOW_MS = 60_000;

function pruneMinuteWindow(now: number) {
  const cutoff = now - MINUTE_WINDOW_MS;
  while (traffic.recentTimestamps.length > 0 && traffic.recentTimestamps[0] < cutoff) {
    traffic.recentTimestamps.shift();
  }
}

export function recordRequestMetricsMiddleware(req: Request, res: Response, next: NextFunction) {
  // Only track API requests and exclude the polling endpoint itself so stats stay honest.
  const url = req.originalUrl || req.url || '';
  if (!url.startsWith('/api/') || url.startsWith('/api/super-admin/system-health')) {
    return next();
  }

  const startNs = process.hrtime.bigint();
  traffic.inFlight += 1;
  let finished = false;

  const finalize = () => {
    if (finished) return;
    finished = true;
    traffic.inFlight = Math.max(0, traffic.inFlight - 1);
    traffic.totalRequests += 1;

    const now = Date.now();
    traffic.recentTimestamps.push(now);
    pruneMinuteWindow(now);

    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    traffic.recentDurationsMs.push(durationMs);
    if (traffic.recentDurationsMs.length > MAX_DURATION_SAMPLES) {
      traffic.recentDurationsMs.shift();
    }
    if (durationMs > traffic.maxDurationMs) {
      traffic.maxDurationMs = durationMs;
    }

    const code = res.statusCode || 200;
    if (code >= 500) traffic.status5xx += 1;
    else if (code >= 400) traffic.status4xx += 1;
    else if (code >= 300) traffic.status3xx += 1;
    else traffic.status2xx += 1;
  };

  res.on('finish', finalize);
  res.on('close', finalize);
  next();
}

// ---------- Event Loop Lag Monitor ----------

let eventLoopHistogram: ReturnType<typeof monitorEventLoopDelay> | null = null;
try {
  eventLoopHistogram = monitorEventLoopDelay({ resolution: 20 });
  eventLoopHistogram.enable();
} catch {
  eventLoopHistogram = null;
}

// ---------- Continuous CPU Delta Sampler ----------

interface CpuSnapshot {
  cpus: os.CpuInfo[];
  processUsage: NodeJS.CpuUsage;
  atMs: number;
}

let prevCpuSnapshot: CpuSnapshot = {
  cpus: os.cpus(),
  processUsage: process.cpuUsage(),
  atMs: Date.now(),
};

let lastComputedCpu = {
  usagePercent: 0,
  processPercent: 0,
  perCore: [] as number[],
};

function calcCpuPercent(prev: os.CpuInfo['times'], curr: os.CpuInfo['times']): number {
  const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
  const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq;
  const totalDiff = currTotal - prevTotal;
  const idleDiff = curr.idle - prev.idle;
  if (totalDiff <= 0) return 0;
  const pct = ((totalDiff - idleDiff) / totalDiff) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

function sampleCpu() {
  const nowMs = Date.now();
  const elapsedMs = nowMs - prevCpuSnapshot.atMs;
  if (elapsedMs < 250) {
    return lastComputedCpu;
  }

  const currCpus = os.cpus();
  const currProc = process.cpuUsage();

  const perCore: number[] = [];
  let sumPct = 0;
  const len = Math.min(prevCpuSnapshot.cpus.length, currCpus.length);
  for (let i = 0; i < len; i++) {
    const corePct = calcCpuPercent(prevCpuSnapshot.cpus[i].times, currCpus[i].times);
    perCore.push(corePct);
    sumPct += corePct;
  }

  const usagePercent = len > 0 ? Math.round((sumPct / len) * 10) / 10 : 0;

  const userDeltaUs = currProc.user - prevCpuSnapshot.processUsage.user;
  const sysDeltaUs = currProc.system - prevCpuSnapshot.processUsage.system;
  const elapsedUs = elapsedMs * 1000;
  const coreCount = Math.max(1, currCpus.length);
  const processPercentRaw = ((userDeltaUs + sysDeltaUs) / (elapsedUs * coreCount)) * 100;
  const processPercent = Math.max(0, Math.min(100, Math.round(processPercentRaw * 10) / 10));

  prevCpuSnapshot = {
    cpus: currCpus,
    processUsage: currProc,
    atMs: nowMs,
  };
  lastComputedCpu = { usagePercent, processPercent, perCore };
  return lastComputedCpu;
}

// Keep a gentle background baseline every 15s (unref so it never blocks shutdown)
const bgCpuTimer = setInterval(() => {
  try {
    sampleCpu();
  } catch {
    // ignore transient OS read error
  }
}, 15_000);
if (typeof bgCpuTimer.unref === 'function') bgCpuTimer.unref();

// ---------- Lightweight Cached CPU & RAM Snapshot (zero DB / disk overhead) ----------

interface CachedLightSnapshot {
  atMs: number;
  data: {
    sampledAt: string;
    cpu: {
      usagePercent: number;
      processPercent: number;
      cores: number;
      loadAvg1m: number;
    };
    memory: {
      systemTotalBytes: number;
      systemUsedBytes: number;
      systemUsedPercent: number;
    };
    runtime: {
      processUptimeSec: number;
    };
  };
}

const SNAPSHOT_CACHE_MS = 3_000;
let cachedSnapshot: CachedLightSnapshot | null = null;

export async function getSystemHealthSnapshot() {
  const nowMs = Date.now();
  if (cachedSnapshot && nowMs - cachedSnapshot.atMs < SNAPSHOT_CACHE_MS) {
    return cachedSnapshot.data;
  }

  const cpuSample = sampleCpu();
  const cores = os.cpus().length;
  const loadAvg = os.loadavg();

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const memUsedPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 1000) / 10 : 0;

  const data = {
    sampledAt: new Date(nowMs).toISOString(),
    cpu: {
      usagePercent: cpuSample.usagePercent,
      processPercent: cpuSample.processPercent,
      cores,
      loadAvg1m: Math.round((loadAvg[0] || 0) * 100) / 100,
    },
    memory: {
      systemTotalBytes: totalMem,
      systemUsedBytes: usedMem,
      systemUsedPercent: memUsedPct,
    },
    runtime: {
      processUptimeSec: Math.round(process.uptime()),
    },
  };

  cachedSnapshot = { atMs: nowMs, data };
  return data;
}
