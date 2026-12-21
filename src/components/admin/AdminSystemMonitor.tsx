import { useQuery } from '@tanstack/react-query';
import { Cpu, MemoryStick, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface SystemHealthSnapshot {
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
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function formatUptime(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${remSec}s`;
  return `${remSec}s`;
}

function formatTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function usageColor(pct: number): { bar: string; text: string } {
  if (pct >= 85) return { bar: 'bg-red-500', text: 'text-red-600 dark:text-red-400' };
  if (pct >= 65) return { bar: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400' };
  return { bar: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400' };
}

export function AdminSystemMonitor() {
  const { data, isLoading, isFetching, error, refetch } = useQuery<SystemHealthSnapshot>({
    queryKey: ['super-admin-system-health'],
    queryFn: () => apiFetch('/api/super-admin/system-health'),
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });

  if (isLoading) {
    return (
      <section className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="h-5 w-40 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="bg-white dark:bg-[#111827] border border-red-200 dark:border-red-900/70 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="text-xs text-red-700 dark:text-red-300">
          {error instanceof Error ? error.message : 'Unable to load system telemetry.'}
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </section>
    );
  }

  const cpuTone = usageColor(data.cpu.usagePercent);
  const ramTone = usageColor(data.memory.systemUsedPercent);

  return (
    <div className="space-y-3.5">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              System Monitor
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-900/70 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
            Updated {formatTime(data.sampledAt)} · Uptime {formatUptime(data.runtime.processUptimeSec)}
          </p>
        </div>

        <button
          type="button"
          disabled={isFetching}
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* CPU & RAM Cards Only */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">CPU Usage</span>
            <Cpu className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className={`text-2xl font-bold font-mono-num ${cpuTone.text}`}>
            {data.cpu.usagePercent}%
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${cpuTone.bar}`}
              style={{ width: `${Math.min(100, Math.max(2, data.cpu.usagePercent))}%` }}
            />
          </div>
          <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
            {data.cpu.cores} cores · Load {data.cpu.loadAvg1m}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Memory (RAM)</span>
            <MemoryStick className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className={`text-2xl font-bold font-mono-num ${ramTone.text}`}>
            {data.memory.systemUsedPercent}%
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${ramTone.bar}`}
              style={{ width: `${Math.min(100, Math.max(2, data.memory.systemUsedPercent))}%` }}
            />
          </div>
          <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
            {formatBytes(data.memory.systemUsedBytes)} / {formatBytes(data.memory.systemTotalBytes)}
          </div>
        </div>
      </div>
    </div>
  );
}
