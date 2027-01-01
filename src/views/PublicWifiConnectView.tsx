import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Loader2, Power, Wifi, WifiOff, AlertTriangle } from 'lucide-react';
import type { PublicWifiPortalInfo } from '../types/wifi';

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PublicWifiConnectView() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<PublicWifiPortalInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const loadInfo = async () => {
    if (!token) {
      setError('Invalid Wi-Fi link.');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/public/wifi/${encodeURIComponent(token)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error || 'Wi-Fi access link not found or expired.');
        setInfo(null);
      } else {
        setInfo(data as PublicWifiPortalInfo);
        setRemainingSeconds(Math.max(0, Number(data.remainingSeconds || 0)));
        setError('');
      }
    } catch {
      setError('Could not reach the Wi-Fi portal. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInfo();
  }, [token]);

  // Smooth 1-second local countdown synced to expiresAt
  useEffect(() => {
    if (!info) return;
    if (info.status === 'expired' || info.status === 'revoked') {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const expMs = new Date(info.expiresAt).getTime();
      if (!Number.isFinite(expMs)) return;
      const secs = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      setRemainingSeconds(secs);
      if (secs <= 0 && (info.status === 'active' || info.status === 'pending')) {
        setInfo((prev) => (prev ? { ...prev, status: 'expired', remainingSeconds: 0 } : prev));
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [info?.expiresAt, info?.status]);

  const handleConnect = async () => {
    if (!token) return;
    setActionLoading(true);
    setActionError('');
    try {
      const res = await fetch(`/api/public/wifi/${encodeURIComponent(token)}/connect`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (data?.info) {
          setInfo(data.info as PublicWifiPortalInfo);
          setRemainingSeconds(Math.max(0, Number(data.info.remainingSeconds || 0)));
        }
        setActionError(data?.error || 'Could not activate Wi-Fi access.');
        return;
      }
      setInfo(data as PublicWifiPortalInfo);
      setRemainingSeconds(Math.max(0, Number(data.remainingSeconds || 0)));
    } catch {
      setActionError('Network error while connecting. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!token) return;
    setActionLoading(true);
    setActionError('');
    try {
      const res = await fetch(`/api/public/wifi/${encodeURIComponent(token)}/disconnect`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(data?.error || 'Could not disconnect Wi-Fi session.');
        return;
      }
      setInfo(data as PublicWifiPortalInfo);
      setRemainingSeconds(0);
    } catch {
      setActionError('Network error while disconnecting. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-stone-50 dark:bg-[#0F1419] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-stone-500 dark:text-stone-400">
          <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
          <span className="text-sm font-medium">Loading Wi-Fi pass...</span>
        </div>
      </div>
    );
  }

  if (error || !info) {
    return (
      <div className="min-h-[100dvh] bg-stone-50 dark:bg-[#0F1419] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-3xl p-7 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
            <WifiOff className="w-6 h-6" />
          </div>
          <h1 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
            Wi-Fi Link Unavailable
          </h1>
          <p className="mt-2 text-sm text-stone-500 dark:text-stone-400 leading-relaxed">
            {error || 'This guest Wi-Fi pass could not be found.'}
          </p>
        </div>
      </div>
    );
  }

  const totalSecs = Math.max(1, info.durationMinutes * 60);
  const progressPct = Math.min(100, Math.max(0, (remainingSeconds / totalSecs) * 100));
  const isActive = info.status === 'active' && remainingSeconds > 0;
  const isPending = info.status === 'pending' && remainingSeconds > 0;
  const isEnded = !isActive && !isPending;

  return (
    <div className="min-h-[100dvh] bg-stone-50 dark:bg-[#0F1419] flex items-center justify-center p-4 sm:p-6">
      <main className="w-full max-w-md bg-white dark:bg-[#181F26] border border-stone-200/90 dark:border-stone-800 rounded-3xl shadow-sm overflow-hidden">
        {/* Top Restaurant Brand Header */}
        <div className="px-6 pt-7 pb-5 text-center border-b border-stone-100 dark:border-stone-800/90">
          {info.restaurantLogoUrl ? (
            <img
              src={info.restaurantLogoUrl}
              alt={info.restaurantName}
              className="w-14 h-14 rounded-2xl object-cover mx-auto mb-3 border border-stone-200 dark:border-stone-700"
            />
          ) : (
            <div
              className={`w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center ${
                isActive
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : isPending
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                  : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
              }`}
            >
              {isEnded ? <WifiOff className="w-7 h-7" /> : <Wifi className="w-7 h-7" />}
            </div>
          )}

          <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100">
            {info.restaurantName}
          </h1>
          <p className="mt-1 text-xs font-medium text-stone-500 dark:text-stone-400">
            Direct Guest Wi-Fi · No Password Required
          </p>

          <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-200">
            <Wifi className="w-3.5 h-3.5 text-amber-600" />
            {info.ssid}
          </div>
        </div>

        <div className="px-6 py-6 space-y-5">
          {/* Welcome Text */}
          {info.welcomeMessage && !isEnded && (
            <p className="text-center text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              {info.welcomeMessage}
            </p>
          )}

          {/* Status & Countdown */}
          <div
            className={`rounded-2xl p-5 text-center border ${
              isActive
                ? 'bg-emerald-50/70 border-emerald-200/80 dark:bg-emerald-950/30 dark:border-emerald-800/60'
                : isPending
                ? 'bg-amber-50/70 border-amber-200/80 dark:bg-amber-950/30 dark:border-amber-800/60'
                : 'bg-stone-100/80 border-stone-200 dark:bg-stone-900/70 dark:border-stone-800'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wide mb-2">
              {isActive ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300">Connected</span>
                </>
              ) : isPending ? (
                <>
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-amber-700 dark:text-amber-300">Ready to Connect</span>
                </>
              ) : info.status === 'revoked' ? (
                <span className="text-red-600 dark:text-red-400">Disconnected</span>
              ) : (
                <span className="text-stone-600 dark:text-stone-400">Time Expired</span>
              )}
            </div>

            <div className="font-display text-4xl font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
              {formatTimer(remainingSeconds)}
            </div>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {isEnded
                ? 'Your Wi-Fi session has ended automatically.'
                : `Automatically disconnects when timer hits 00:00 (${info.durationMinutes} min pass).`}
            </p>

            <div className="mt-4 h-2 rounded-full bg-white/80 dark:bg-stone-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${
                  isActive
                    ? remainingSeconds < 300
                      ? 'bg-red-500'
                      : 'bg-emerald-500'
                    : isPending
                    ? 'bg-amber-500'
                    : 'bg-stone-400'
                }`}
                style={{ width: `${isEnded ? 0 : progressPct}%` }}
              />
            </div>
          </div>

          {/* Guest & Order Summary */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 p-3">
              <div className="text-stone-500 dark:text-stone-400">Guest</div>
              <div className="mt-0.5 font-semibold text-stone-900 dark:text-stone-100 truncate">
                {info.customerName}
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 p-3">
              <div className="text-stone-500 dark:text-stone-400">Table / Order</div>
              <div className="mt-0.5 font-semibold text-stone-900 dark:text-stone-100 truncate">
                {[info.tableLabel, info.orderNumber ? `#${info.orderNumber}` : null].filter(Boolean).join(' · ') ||
                  `Up to ${info.maxDevices} devices`}
              </div>
            </div>
          </div>

          {actionError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300">
              {actionError}
            </div>
          )}

          {/* Primary Action */}
          {isPending && (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={actionLoading}
              className="w-full py-3.5 px-4 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
              Connect Wi-Fi Now
            </button>
          )}

          {isActive && (
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              disabled={actionLoading}
              className="w-full py-3 px-4 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4 text-red-500" />}
              Disconnect
            </button>
          )}

          {isEnded && (
            <div className="text-center text-xs text-stone-500 dark:text-stone-400 leading-relaxed pt-1">
              Need more time? Place another order or ask our staff to extend your Wi-Fi pass.
            </div>
          )}

          {/* Honest Router Sync Note */}
          {!info.routerConfigured && !isEnded && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-300 leading-relaxed">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                Connect your phone to the open network <strong>{info.ssid}</strong>. Automatic router-level cut-off activates once the venue connects its Wi-Fi controller webhook.
              </span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
