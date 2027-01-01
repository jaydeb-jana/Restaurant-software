import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Trash2,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatRelativeCheckTime, getBrandLabel } from '../../lib/cctv';
import { HlsVideoPlayer, type HlsPlayerState } from './HlsVideoPlayer';
import { SimulatedCctvFeed } from './SimulatedCctvFeed';
import type { CctvCamera } from '../../types/cctv';

interface CctvCameraCardProps {
  camera: CctvCamera;
  variant: 'grid' | 'list';
  muted: boolean;
  playing?: boolean;
  retrying?: boolean;
  onTogglePlay?: (camera: CctvCamera) => void;
  onToggleMute: (camera: CctvCamera) => void;
  onLiveView: (camera: CctvCamera) => void;
  onSnapshot: (
    camera: CctvCamera,
    videoEl: HTMLVideoElement | null,
    canvasEl?: HTMLCanvasElement | null
  ) => Promise<void>;
  onEdit: (camera: CctvCamera) => void;
  onDelete: (camera: CctvCamera) => void;
  onRetryConnection: (camera: CctvCamera) => void;
}

function StatusOverlay({ state, paused }: { state: 'online' | 'offline' | 'connecting'; paused?: boolean }) {
  if (state === 'online' && paused) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
        <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
        <span>Paused</span>
      </span>
    );
  }
  if (state === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" aria-hidden="true" />
        <span>Live</span>
      </span>
    );
  }
  if (state === 'connecting') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" aria-hidden="true" />
        <span>Connecting</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-200">
      <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
      <span>Offline</span>
    </span>
  );
}

function StatusInline({ state, paused }: { state: 'online' | 'offline' | 'connecting'; paused?: boolean }) {
  if (state === 'online' && paused) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
        <span>Paused</span>
      </span>
    );
  }
  if (state === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
        <span>Live</span>
      </span>
    );
  }
  if (state === 'connecting') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
        <span>Connecting</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
      <span>Offline</span>
    </span>
  );
}

export function CctvCameraCard({
  camera,
  variant,
  muted,
  playing = true,
  retrying = false,
  onTogglePlay,
  onToggleMute,
  onLiveView,
  onSnapshot,
  onEdit,
  onDelete,
  onRetryConnection,
}: CctvCameraCardProps) {
  const isDemo = Boolean(camera.isDemo || camera.streamKind === 'demo');
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const [playerState, setPlayerState] = useState<HlsPlayerState>(
    camera.status === 'offline' ? 'error' : isDemo ? 'playing' : 'connecting'
  );
  const [streamError, setStreamError] = useState<string | undefined>(camera.lastError);
  const [retryCounter, setRetryCounter] = useState(0);
  const [snapshotSaved, setSnapshotSaved] = useState(false);
  const [capturing, setCapturing] = useState(false);

  // Sync card state when backend probe or demo retry updates camera status
  useEffect(() => {
    if (retrying) {
      setPlayerState('connecting');
      setStreamError(undefined);
    } else if (camera.status === 'offline') {
      setPlayerState('error');
      setStreamError(camera.lastError || 'Camera is unreachable.');
    } else if (isDemo) {
      setStreamError(undefined);
      setPlayerState('playing');
    } else {
      setStreamError(undefined);
      setPlayerState('connecting');
      setRetryCounter((c) => c + 1);
    }
  }, [camera.status, camera.lastError, camera.updatedAt, isDemo, retrying]);

  const effectiveStatus: 'online' | 'offline' | 'connecting' =
    retrying
      ? 'connecting'
      : playerState === 'playing'
        ? 'online'
        : playerState === 'error'
          ? 'offline'
          : 'connecting';

  const shouldMountRealPlayer =
    !isDemo && !retrying && camera.status !== 'offline' && Boolean(camera.hlsUrl);
  const shouldMountDemoPlayer =
    isDemo && !retrying && camera.status !== 'offline';

  const handleCaptureClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (effectiveStatus !== 'online' || capturing) return;
    setCapturing(true);
    try {
      await onSnapshot(
        camera,
        isDemo ? null : videoElRef.current,
        isDemo ? canvasElRef.current : null
      );
      setSnapshotSaved(true);
      window.setTimeout(() => setSnapshotSaved(false), 1800);
    } finally {
      setCapturing(false);
    }
  };

  const handleRetryClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setStreamError(undefined);
    setPlayerState('connecting');
    setRetryCounter((c) => c + 1);
    onRetryConnection(camera);
  };

  const displayError =
    streamError || camera.lastError || 'No live video signal received from camera.';

  const renderViewport = (compact = false) => (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onLiveView(camera)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onLiveView(camera);
        }
      }}
      aria-label={`Open live view for ${camera.name}`}
      className="group/viewport relative aspect-video w-full overflow-hidden bg-stone-950 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
    >
      {/* Realistic simulated canvas CCTV feed */}
      {shouldMountDemoPlayer && (
        <SimulatedCctvFeed
          camera={camera}
          playing={playing}
          muted={muted}
          compact={compact}
          showOsd={!compact}
          onCanvasRef={(el) => {
            canvasElRef.current = el;
          }}
          className="w-full h-full object-cover block"
        />
      )}

      {/* Real HLS (.m3u8) live stream player */}
      {shouldMountRealPlayer && (
        <HlsVideoPlayer
          src={camera.hlsUrl}
          muted={muted}
          retryKey={retryCounter}
          onVideoRef={(el) => {
            videoElRef.current = el;
          }}
          onStateChange={(nextState, errMsg) => {
            setPlayerState(nextState);
            if (errMsg) setStreamError(errMsg);
            else if (nextState === 'playing') setStreamError(undefined);
          }}
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            playerState === 'playing' ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Buffering / Reconnecting state */}
      {effectiveStatus === 'connecting' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950 text-stone-300 px-4 text-center">
          <Loader2
            className={
              compact
                ? 'w-5 h-5 animate-spin text-amber-400'
                : 'w-7 h-7 animate-spin text-amber-400 mb-2'
            }
          />
          {!compact && (
            <>
              <span className="text-xs font-medium text-white">
                {retrying ? 'Reconnecting to camera...' : 'Connecting to live stream...'}
              </span>
              <span className="mt-1 text-[11px] text-stone-400 font-mono-num">
                {camera.host}:{camera.port}
              </span>
            </>
          )}
        </div>
      )}

      {/* Offline / Error fallback */}
      {effectiveStatus === 'offline' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-stone-900 via-stone-950 to-stone-900 text-stone-400 px-4 text-center">
          <VideoOff
            className={compact ? 'w-5 h-5 mb-1 text-stone-500' : 'w-8 h-8 mb-2 text-stone-500'}
          />
          <span
            className={`font-semibold text-stone-200 ${compact ? 'text-[11px]' : 'text-xs sm:text-sm'}`}
          >
            Signal Lost
          </span>
          {!compact && (
            <>
              <p className="mt-1 text-xs text-stone-400 max-w-sm line-clamp-2 leading-relaxed">
                {displayError}
              </p>
              <button
                type="button"
                onClick={handleRetryClick}
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Overlay info over measured dark scrims */}
      {!compact && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/75 via-black/35 to-transparent" />
          {!isDemo && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          )}

          <div className="absolute top-3 inset-x-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate drop-shadow-sm">
                {camera.name}
              </div>
              <div className="mt-0.5 text-[11px] text-white/85 truncate drop-shadow-sm">
                {[
                  getBrandLabel(camera.brand),
                  ...camera.assignedZones.slice(0, 2),
                  camera.assignedZones.length > 2
                    ? `+${camera.assignedZones.length - 2}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>

            <div className="shrink-0 px-2 py-1 rounded-md bg-black/55 backdrop-blur-sm">
              <StatusOverlay state={effectiveStatus} paused={isDemo && !playing} />
            </div>
          </div>

          {!isDemo && (
            <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-num text-white/90 drop-shadow-sm">
                {getBrandLabel(camera.brand)} · {camera.streamKind.toUpperCase()}
              </span>
              <span className="text-[11px] font-mono-num text-white/85 drop-shadow-sm">
                {camera.resolutionLabel || '—'}
                {camera.fps ? ` · ${camera.fps}fps` : ''}
              </span>
            </div>
          )}

          {effectiveStatus === 'online' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 group-hover/viewport:opacity-100 transition-opacity duration-150">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/65 backdrop-blur-sm text-white text-xs font-medium">
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Open Live View</span>
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (variant === 'list') {
    return (
      <div className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4 hover:border-stone-300 dark:hover:border-stone-700 transition-colors shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
        <div className="w-full sm:w-48 shrink-0 rounded-xl overflow-hidden">
          {renderViewport(true)}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm sm:text-base font-semibold text-stone-900 dark:text-stone-100 truncate">
              {camera.name}
            </h3>
            <span className="text-stone-300 dark:text-stone-700" aria-hidden="true">·</span>
            <StatusInline state={effectiveStatus} paused={isDemo && !playing} />
            {isDemo && (
              <>
                <span className="text-stone-300 dark:text-stone-700" aria-hidden="true">·</span>
                <span className="text-[11px] font-medium text-stone-400 dark:text-stone-500">
                  Demo Feed
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
            <span>{getBrandLabel(camera.brand)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {camera.host}:{camera.port} (CH {camera.channel})
            </span>
            {camera.assignedZones.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{camera.assignedZones.join(', ')}</span>
              </>
            )}
          </div>

          <div className="text-xs text-stone-400 dark:text-stone-500">
            {effectiveStatus === 'offline' ? (
              <span className="text-red-600 dark:text-red-400">{displayError}</span>
            ) : (
              <>
                {camera.resolutionLabel || '1920×1080'}
                {camera.fps ? ` · ${camera.fps}fps` : ''} · Checked{' '}
                {formatRelativeCheckTime(camera.lastCheckedAt)}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap sm:flex-nowrap border-t sm:border-t-0 pt-2.5 sm:pt-0 border-stone-100 dark:border-stone-800">
          {isDemo && effectiveStatus === 'online' && onTogglePlay && (
            <button
              type="button"
              onClick={() => onTogglePlay(camera)}
              title={playing ? 'Pause feed' : 'Resume feed'}
              aria-label={playing ? `Pause ${camera.name}` : `Resume ${camera.name}`}
              className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleRetryClick}
            disabled={retrying}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={() => onLiveView(camera)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Live View</span>
          </button>
          <button
            type="button"
            onClick={(e) => void handleCaptureClick(e)}
            disabled={effectiveStatus !== 'online' || capturing}
            title="Capture Snapshot"
            aria-label={`Capture snapshot from ${camera.name}`}
            className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 transition-colors"
          >
            {snapshotSaved ? (
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onToggleMute(camera)}
            disabled={!camera.supportsAudio}
            title={
              !camera.supportsAudio
                ? 'Audio not supported'
                : muted
                  ? 'Unmute audio'
                  : 'Mute audio'
            }
            aria-label={muted ? `Unmute ${camera.name}` : `Mute ${camera.name}`}
            className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 transition-colors"
          >
            {muted || !camera.supportsAudio ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onEdit(camera)}
            title="Camera settings"
            aria-label={`Edit ${camera.name}`}
            className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(camera)}
            title="Disconnect camera"
            aria-label={`Disconnect ${camera.name}`}
            className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-900/60 hover:bg-red-50/70 dark:hover:bg-red-950/30 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <article className="bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800/90 rounded-2xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(28,25,23,0.03)] hover:border-stone-300 dark:hover:border-stone-700 transition-colors">
      {renderViewport(false)}

      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-t border-stone-100 dark:border-stone-800/90">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => onLiveView(camera)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>Live View</span>
          </button>

          <button
            type="button"
            onClick={(e) => void handleCaptureClick(e)}
            disabled={effectiveStatus !== 'online' || capturing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {snapshotSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-400">Saved</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Snapshot</span>
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {isDemo && effectiveStatus === 'online' && onTogglePlay && (
            <button
              type="button"
              onClick={() => onTogglePlay(camera)}
              title={playing ? 'Pause live feed' : 'Resume live feed'}
              aria-label={playing ? `Pause ${camera.name}` : `Resume ${camera.name}`}
              className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 transition-colors"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 text-amber-700 dark:text-amber-400" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleMute(camera)}
            disabled={!camera.supportsAudio}
            title={
              !camera.supportsAudio
                ? 'Audio not supported'
                : muted
                  ? 'Unmute audio'
                  : 'Mute audio'
            }
            aria-label={muted ? `Unmute ${camera.name}` : `Mute ${camera.name}`}
            className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 disabled:opacity-35 transition-colors"
          >
            {muted || !camera.supportsAudio ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onEdit(camera)}
            title="Settings / Edit camera"
            aria-label={`Edit ${camera.name}`}
            className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-stone-800 dark:hover:text-stone-100 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(camera)}
            title="Disconnect camera"
            aria-label={`Disconnect ${camera.name}`}
            className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:bg-red-50 dark:hover:bg-red-950/35 hover:text-red-600 dark:hover:text-red-400 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
