import React, { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { useAppStore } from '../../store/useAppStore';

export type HlsPlayerState = 'connecting' | 'playing' | 'error';

interface HlsVideoPlayerProps {
  src: string;
  muted: boolean;
  retryKey?: number;
  className?: string;
  onVideoRef?: (el: HTMLVideoElement | null) => void;
  onStateChange?: (state: HlsPlayerState, errorMessage?: string) => void;
}

/**
 * Real HLS (.m3u8) live player powered by hls.js (with native Safari fallback).
 * Attaches RestoCraft auth credentials strictly to same-origin /api/cctv/* requests
 * and never forwards workspace tokens to third-party external stream hosts.
 */
export function HlsVideoPlayer({
  src,
  muted,
  retryKey = 0,
  className = 'w-full h-full object-cover',
  onVideoRef,
  onStateChange,
}: HlsVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  useEffect(() => {
    onVideoRef?.(videoRef.current);
    return () => {
      onVideoRef?.(null);
    };
  }, [onVideoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    const isInternalApi = src.startsWith('/api/cctv/');
    let hls: Hls | null = null;
    let cancelled = false;

    const notify = (state: HlsPlayerState, msg?: string) => {
      if (!cancelled) onStateChangeRef.current?.(state, msg);
    };

    const handlePlaying = () => notify('playing');
    const handleWaiting = () => notify('connecting');
    const handleVideoError = () => {
      notify('error', 'Browser failed to decode this video stream.');
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('error', handleVideoError);

    notify('connecting');

    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 6,
        backBufferLength: 0,
        manifestLoadingMaxRetry: 1,
        fragLoadingMaxRetry: 2,
        xhrSetup: (xhr, url) => {
          // Only attach workspace auth headers to our own backend CCTV endpoints
          const sameOriginInternal =
            isInternalApi &&
            (url.startsWith('/api/cctv/') ||
              (typeof window !== 'undefined' &&
                url.startsWith(`${window.location.origin}/api/cctv/`)));
          if (!sameOriginInternal) return;

          xhr.withCredentials = true;
          const { activeTenantId, firebaseUser } = useAppStore.getState();
          if (Number.isInteger(activeTenantId) && activeTenantId > 0) {
            xhr.setRequestHeader('x-tenant-id', String(activeTenantId));
          }
          if (firebaseUser?.idToken) {
            xhr.setRequestHeader('Authorization', `Bearer ${firebaseUser.idToken}`);
          }
        },
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        void video.play().catch(() => {
          // Browser may wait for user interaction if unmuted
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        let message = 'Unable to play live stream.';
        const responseText = (data.response as { text?: string } | undefined)?.text;
        const responseData = (data.response as { data?: unknown } | undefined)?.data;

        if (typeof responseText === 'string' && responseText.trim()) {
          try {
            const parsed = JSON.parse(responseText) as { error?: string };
            if (parsed.error) message = parsed.error;
          } catch {
            // keep default error message
          }
        } else if (typeof responseData === 'string' && responseData.trim()) {
          try {
            const parsed = JSON.parse(responseData) as { error?: string };
            if (parsed.error) message = parsed.error;
          } catch {
            // keep default error message
          }
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          message = 'Stream unreachable or camera is offline.';
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          message = 'Video codec error while decoding stream.';
        }

        hls?.destroy();
        hls = null;
        notify('error', message);
      });

      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      void video.play().catch(() => {});
    } else {
      notify('error', 'This browser does not support HLS live stream playback.');
    }

    return () => {
      cancelled = true;
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('error', handleVideoError);
      if (hls) {
        hls.destroy();
      } else {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [src, retryKey]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      crossOrigin={src.startsWith('/api/cctv/') ? 'use-credentials' : 'anonymous'}
      className={className}
    />
  );
}
