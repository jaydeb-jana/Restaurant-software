import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getBrandLabel } from '../../lib/cctv';
import { HlsVideoPlayer, type HlsPlayerState } from './HlsVideoPlayer';
import { SimulatedCctvFeed } from './SimulatedCctvFeed';
import type { CctvCamera } from '../../types/cctv';

interface CctvFullscreenModalProps {
  camera: CctvCamera | null;
  cameras: CctvCamera[];
  muted: boolean;
  playing?: boolean;
  retrying?: boolean;
  onSelectCamera: (camera: CctvCamera) => void;
  onTogglePlay?: (camera: CctvCamera) => void;
  onToggleMute: (camera: CctvCamera) => void;
  onToggleDemoOffline?: (camera: CctvCamera) => void;
  onSnapshot: (
    camera: CctvCamera,
    videoEl: HTMLVideoElement | null,
    canvasEl?: HTMLCanvasElement | null
  ) => Promise<void>;
  onEdit: (camera: CctvCamera) => void;
  onRetryConnection: (camera: CctvCamera) => void;
  onClose: () => void;
}

export function CctvFullscreenModal({
  camera,
  cameras,
  muted,
  playing = true,
  retrying = false,
  onSelectCamera,
  onTogglePlay,
  onToggleMute,
  onToggleDemoOffline,
  onSnapshot,
  onEdit,
  onRetryConnection,
  onClose,
}: CctvFullscreenModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [playerState, setPlayerState] = useState<HlsPlayerState>('connecting');
  const [streamError, setStreamError] = useState<string | undefined>(undefined);
  const [retryCounter, setRetryCounter] = useState(0);

  // Interactive PTZ & IR controls for theater inspection
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [nightVision, setNightVision] = useState(false);

  const isDemo = Boolean(camera?.isDemo || camera?.streamKind === 'demo');

  useEffect(() => {
    if (!camera) return;
    setStreamError(camera.lastError);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setNightVision(false);
    if (retrying) {
      setPlayerState('connecting');
    } else if (camera.status === 'offline') {
      setPlayerState('error');
    } else if (camera.isDemo || camera.streamKind === 'demo') {
      setPlayerState('playing');
    } else {
      setPlayerState('connecting');
    }
  }, [camera?.id, camera?.status, camera?.lastError, camera?.updatedAt, camera?.isDemo, camera?.streamKind, retrying]);

  useEffect(() => {
    if (!camera) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      } else if (e.key === 'ArrowRight' && cameras.length > 1) {
        const idx = cameras.findIndex((c) => c.id === camera.id);
        const next = cameras[(idx + 1) % cameras.length];
        if (next) onSelectCamera(next);
      } else if (e.key === 'ArrowLeft' && cameras.length > 1) {
        const idx = cameras.findIndex((c) => c.id === camera.id);
        const prev = cameras[(idx - 1 + cameras.length) % cameras.length];
        if (prev) onSelectCamera(prev);
      } else if (e.key === ' ' && isDemo && onTogglePlay) {
        e.preventDefault();
        onTogglePlay(camera);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [camera, cameras, isDemo, onClose, onSelectCamera, onTogglePlay]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  if (!camera) return null;

  const currentIdx = cameras.findIndex((c) => c.id === camera.id);
  const hasMultiple = cameras.length > 1;
  const effectiveStatus = retrying
    ? 'connecting'
    : playerState === 'playing'
      ? 'online'
      : playerState === 'error'
        ? 'offline'
        : 'connecting';
  const displayError = streamError || camera.lastError || 'No live video signal received.';

  const handleToggleNativeFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // ignore fullscreen denial in restricted iframes
    }
  };

  const handleSnapshotClick = async () => {
    if (effectiveStatus !== 'online') return;
    await onSnapshot(
      camera,
      isDemo ? null : videoElRef.current,
      isDemo ? canvasElRef.current : null
    );
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
  };

  const handleRetryClick = () => {
    setStreamError(undefined);
    setPlayerState('connecting');
    setRetryCounter((c) => c + 1);
    onRetryConnection(camera);
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3, Math.round((prev + delta) * 4) / 4));
      if (next === 1) {
        setPanX(0);
        setPanY(0);
      }
      return next;
    });
  };

  const handleResetPtz = () => {
    setZoom(1);
    setPanX(0);
    setPanY(0);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1 || !isDemo) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: panX,
      origY: panY,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active || zoom <= 1) return;
    const dx = (e.clientX - dragRef.current.startX) / 220;
    const dy = (e.clientY - dragRef.current.startY) / 140;
    setPanX(Math.max(-1, Math.min(1, dragRef.current.origX + dx)));
    setPanY(Math.max(-1, Math.min(1, dragRef.current.origY + dy)));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const node = (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Live view: ${camera.name}`}
      className="fixed inset-0 z-[80] bg-stone-950/96 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              {camera.name}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                effectiveStatus === 'online'
                  ? playing || !isDemo
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                  : effectiveStatus === 'connecting'
                    ? 'text-amber-400'
                    : 'text-red-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  effectiveStatus === 'online'
                    ? playing || !isDemo
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-amber-400'
                    : effectiveStatus === 'connecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-red-500'
                }`}
              />
              <span>
                {effectiveStatus === 'online'
                  ? isDemo && !playing
                    ? 'Paused'
                    : 'Live'
                  : effectiveStatus === 'connecting'
                    ? 'Connecting'
                    : 'Offline'}
              </span>
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-400">
            <span>{getBrandLabel(camera.brand)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              CH {String(camera.channel || 1).padStart(2, '0')}
              {camera.resolutionLabel ? ` · ${camera.resolutionLabel}` : ''}
              {camera.fps ? ` · ${camera.fps}fps` : ''}
            </span>
            {camera.assignedZones.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{camera.assignedZones.join(', ')}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (document.fullscreenElement) {
              void document.exitFullscreen().catch(() => {});
            }
            onClose();
          }}
          aria-label="Close live view"
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Theater Viewport */}
      <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center p-3 sm:p-5 gap-3">
        {hasMultiple && (
          <button
            type="button"
            onClick={() => {
              const prev = cameras[(currentIdx - 1 + cameras.length) % cameras.length];
              if (prev) onSelectCamera(prev);
            }}
            aria-label="Previous camera"
            className="hidden sm:flex absolute left-4 lg:left-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative w-full max-w-5xl aspect-video rounded-xl overflow-hidden bg-black border border-white/10 shadow-2xl ${
            isDemo && zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          {isDemo && !retrying && camera.status !== 'offline' && (
            <SimulatedCctvFeed
              camera={camera}
              playing={playing}
              muted={muted}
              nightVision={nightVision}
              zoom={zoom}
              panX={panX}
              panY={panY}
              showOsd
              onCanvasRef={(el) => {
                canvasElRef.current = el;
              }}
              className="w-full h-full object-contain block"
            />
          )}

          {!isDemo && camera.status !== 'offline' && camera.hlsUrl && (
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
              className={`w-full h-full object-contain bg-black transition-opacity duration-200 ${
                playerState === 'playing' ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {isDemo && zoom > 1 && effectiveStatus === 'online' && (
            <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-md bg-black/65 text-[11px] font-mono-num text-white/95">
              {zoom.toFixed(2)}× · Drag to pan
            </div>
          )}

          {effectiveStatus === 'connecting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black text-center px-6">
              <Loader2 className="w-9 h-9 animate-spin text-amber-400 mb-2" />
              <span className="text-sm font-medium text-white">
                {retrying ? 'Reconnecting to camera feed...' : 'Starting live stream...'}
              </span>
              <span className="mt-1 text-xs font-mono-num text-stone-400">
                {camera.host}:{camera.port}
              </span>
            </div>
          )}

          {effectiveStatus === 'offline' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950 text-stone-400 px-6 text-center">
              <VideoOff className="w-12 h-12 mb-3 text-stone-500" />
              <div className="text-base font-semibold text-white">Signal Lost</div>
              <p className="mt-1 text-sm text-stone-400 max-w-md leading-relaxed">
                {displayError}
              </p>
              <button
                type="button"
                onClick={handleRetryClick}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
            </div>
          )}
        </div>

        {/* Camera Quick-Switcher Strip */}
        {hasMultiple && (
          <div className="w-full max-w-5xl flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {cameras.map((cam) => {
              const active = cam.id === camera.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCamera(cam)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                    active
                      ? 'bg-amber-700/90 border-amber-500 text-white'
                      : 'bg-white/5 border-white/10 text-stone-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      cam.status === 'offline' ? 'bg-red-500' : 'bg-emerald-400'
                    }`}
                  />
                  <span>{cam.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {hasMultiple && (
          <button
            type="button"
            onClick={() => {
              const next = cameras[(currentIdx + 1) % cameras.length];
              if (next) onSelectCamera(next);
            }}
            aria-label="Next camera"
            className="hidden sm:flex absolute right-4 lg:right-6 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white items-center justify-center transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="px-4 sm:px-6 py-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {isDemo && onTogglePlay && (
            <button
              type="button"
              onClick={() => onTogglePlay(camera)}
              disabled={effectiveStatus !== 'online'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-amber-400" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSnapshotClick()}
            disabled={effectiveStatus !== 'online'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {savedFlash ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Saved</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" />
                <span>Snapshot</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleMute(camera)}
            disabled={!camera.supportsAudio}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {muted || !camera.supportsAudio ? (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>{camera.supportsAudio ? 'Unmute' : 'No Audio'}</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Mute</span>
              </>
            )}
          </button>

          {isDemo && (
            <>
              <div className="inline-flex items-center rounded-lg bg-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.25)}
                  disabled={zoom <= 1 || effectiveStatus !== 'online'}
                  aria-label="Zoom out"
                  className="p-2 text-white hover:bg-white/15 disabled:opacity-35 transition-colors"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 text-[11px] font-mono-num text-white/90 min-w-[40px] text-center">
                  {zoom.toFixed(1)}×
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.25)}
                  disabled={zoom >= 3 || effectiveStatus !== 'online'}
                  aria-label="Zoom in"
                  className="p-2 text-white hover:bg-white/15 disabled:opacity-35 transition-colors"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={handleResetPtz}
                    title="Reset zoom and pan"
                    aria-label="Reset zoom"
                    className="p-2 text-amber-300 hover:bg-white/15 border-l border-white/10 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setNightVision((prev) => !prev)}
                disabled={effectiveStatus !== 'online'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                  nightVision
                    ? 'bg-emerald-600/80 hover:bg-emerald-600 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>IR Night</span>
              </button>

              {onToggleDemoOffline && (
                <button
                  type="button"
                  onClick={() => onToggleDemoOffline(camera)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {camera.status === 'offline' ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Reconnect</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-red-400" />
                      <span>Test Offline</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(camera);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleNativeFullscreen()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {isNativeFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
