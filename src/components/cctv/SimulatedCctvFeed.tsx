import React, { useEffect, useRef, useState } from 'react';
import type { CctvCamera } from '../../types/cctv';

interface SimulatedCctvFeedProps {
  camera: CctvCamera;
  playing?: boolean;
  muted?: boolean;
  nightVision?: boolean;
  zoom?: number;
  panX?: number;
  panY?: number;
  compact?: boolean;
  showOsd?: boolean;
  onCanvasRef?: (el: HTMLCanvasElement | null) => void;
  className?: string;
}

function formatOsdClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hrs = pad(date.getHours());
  const mins = pad(date.getMinutes());
  const secs = pad(date.getSeconds());
  return `${day}-${month}-${year}  ${hrs}:${mins}:${secs}`;
}

export function SimulatedCctvFeed({
  camera,
  playing = true,
  muted = true,
  nightVision = false,
  zoom = 1,
  panX = 0,
  panY = 0,
  compact = false,
  showOsd = true,
  onCanvasRef,
  className = 'w-full h-full block',
}: SimulatedCctvFeedProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imageReady, setImageReady] = useState(false);

  // Subtle motion & sensor noise references so pausing preserves exact frame
  const timeRef = useRef<number>(Math.random() * 100);
  const prefersReducedMotionRef = useRef(false);
  const propsRef = useRef({
    camera,
    playing,
    muted,
    nightVision,
    zoom,
    panX,
    panY,
    compact,
    showOsd,
  });

  propsRef.current = {
    camera,
    playing,
    muted,
    nightVision,
    zoom,
    panX,
    panY,
    compact,
    showOsd,
  };

  useEffect(() => {
    if (onCanvasRef) onCanvasRef(canvasRef.current);
    return () => {
      if (onCanvasRef) onCanvasRef(null);
    };
  }, [onCanvasRef]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      prefersReducedMotionRef.current = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
    }
  }, []);

  useEffect(() => {
    const src = camera.demoImageUrl || '/assets/cctv/main-dining.jpg';
    setImageReady(false);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imgRef.current = img;
      setImageReady(true);
    };
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [camera.demoImageUrl]);

  useEffect(() => {
    if (!imageReady) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const targetW = compact ? 480 : 1280;
    const targetH = compact ? 270 : 720;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    // Seed stable subtle grain overlay once per resolution
    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 160;
    grainCanvas.height = 90;
    const gCtx = grainCanvas.getContext('2d');
    const regenerateGrain = () => {
      if (!gCtx) return;
      const imgData = gCtx.createImageData(grainCanvas.width, grainCanvas.height);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = propsRef.current.nightVision ? 26 : 11;
      }
      gCtx.putImageData(imgData, 0, 0);
    };
    regenerateGrain();

    let rafId = 0;
    let lastDraw = 0;
    let lastGrainTick = 0;

    const drawFrame = (nowMs: number) => {
      const p = propsRef.current;
      const img = imgRef.current;
      if (!img) return;

      const reduce = prefersReducedMotionRef.current;
      if (p.playing && !reduce) {
        timeRef.current += 0.016;
      }
      const t = timeRef.current;

      ctx.save();
      ctx.clearRect(0, 0, targetW, targetH);

      // Compute cover-fit base dimensions
      const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const canvasAspect = targetW / targetH;
      let baseW = targetW;
      let baseH = targetH;
      if (imgAspect > canvasAspect) {
        baseH = targetH;
        baseW = baseH * imgAspect;
      } else {
        baseW = targetW;
        baseH = baseW / imgAspect;
      }

      // Subtle camera breathing + user PTZ digital zoom/pan
      const microBreath = !reduce && p.playing ? 1.015 + Math.sin(t * 0.45) * 0.008 : 1.01;
      const effectiveZoom = Math.max(1, Math.min(3, p.zoom)) * microBreath;
      const drawW = baseW * effectiveZoom;
      const drawH = baseH * effectiveZoom;

      const maxOffsetX = Math.max(0, (drawW - targetW) / 2);
      const maxOffsetY = Math.max(0, (drawH - targetH) / 2);
      const driftX = !reduce && p.playing ? Math.sin(t * 0.31) * Math.min(6, maxOffsetX * 0.4) : 0;
      const driftY = !reduce && p.playing ? Math.cos(t * 0.23) * Math.min(4, maxOffsetY * 0.4) : 0;

      const panOffsetX = Math.max(-maxOffsetX, Math.min(maxOffsetX, p.panX * maxOffsetX));
      const panOffsetY = Math.max(-maxOffsetY, Math.min(maxOffsetY, p.panY * maxOffsetY));

      const dx = (targetW - drawW) / 2 + panOffsetX + driftX;
      const dy = (targetH - drawH) / 2 + panOffsetY + driftY;

      // Apply authentic CCTV lens color / IR night-vision filter
      if (p.nightVision) {
        ctx.filter = 'grayscale(100%) contrast(1.22) brightness(1.06)';
      } else {
        const expShimmer = !reduce && p.playing ? 0.99 + Math.sin(t * 1.1) * 0.015 : 1;
        ctx.filter = `contrast(1.06) saturate(0.9) brightness(${expShimmer.toFixed(3)})`;
      }

      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.filter = 'none';

      // Subtle IR tint when Night Vision is active
      if (p.nightVision) {
        ctx.fillStyle = 'rgba(20, 48, 32, 0.20)';
        ctx.fillRect(0, 0, targetW, targetH);
      }

      // Subtle live sensor grain (regenerated every ~140ms when playing)
      if (!reduce && p.playing && nowMs - lastGrainTick > 140) {
        regenerateGrain();
        lastGrainTick = nowMs;
      }
      if (!p.compact) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.drawImage(grainCanvas, 0, 0, targetW, targetH);
        ctx.restore();
      }

      // Ultra-subtle CRT/CCTV scanlines
      if (!p.compact) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
        for (let y = 0; y < targetH; y += 4) {
          ctx.fillRect(0, y, targetW, 1);
        }
      }

      // Realistic wide-angle camera lens vignette
      const grad = ctx.createRadialGradient(
        targetW / 2,
        targetH / 2,
        targetW * 0.28,
        targetW / 2,
        targetH / 2,
        targetW * 0.68
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, p.nightVision ? 'rgba(0,0,0,0.52)' : 'rgba(0,0,0,0.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, targetW, targetH);

      // Authentic NVR On-Screen Display (OSD) baked directly into the canvas (and snapshots!)
      if (p.showOsd && !p.compact) {
        const ch = String(p.camera.channel || 1).padStart(2, '0');
        const dateNow = new Date();
        const clockStr = formatOsdClock(dateNow);
        const recBlink = p.playing ? Math.floor(dateNow.getTime() / 600) % 2 === 0 : false;
        const baseBitrate = p.camera.demoBitrateKbps || 1920;
        const liveBitrate = p.playing
          ? Math.round(baseBitrate + Math.sin(t * 2.1) * 145)
          : 0;

        // Top-left live REC + CH indicator (clean OSD typography)
        const osdY = 26;
        ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';

        // Shadow scrim for effortless readability
        const leftText = p.playing ? `REC  CH-${ch}` : `PAUSED  CH-${ch}`;
        const rightText = `${clockStr}`;
        const bottomRightText = `${liveBitrate} kbps · ${p.camera.resolutionLabel || '1080p'} · ${
          p.camera.fps || 25
        }fps${p.nightVision ? ' · IR' : ''}`;

        // Top-right ticking clock OSD
        const clockW = ctx.measureText(rightText).width;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        ctx.fillRect(targetW - clockW - 36, targetH - 48, clockW + 22, 30);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.fillText(rightText, targetW - clockW - 25, targetH - 33);

        // Top-left REC dot / paused indicator right under the card header area? Place lower-left above bottom bar
        const recBoxW = ctx.measureText(leftText).width + 38;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        ctx.fillRect(16, targetH - 48, recBoxW, 30);
        if (p.playing) {
          ctx.beginPath();
          ctx.arc(30, targetH - 33, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = recBlink ? '#EF4444' : 'rgba(239, 68, 68, 0.45)';
          ctx.fill();
        } else {
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(25, targetH - 39, 4, 12);
          ctx.fillRect(32, targetH - 39, 4, 12);
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(leftText, 42, targetH - 33);

        // Subtle live bitrate readout on bottom-left (just above the timestamp line)
        ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        const brW = ctx.measureText(bottomRightText).width;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(16, osdY + 42, brW + 16, 22);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.fillText(bottomRightText, 24, osdY + 53);

        // Live audio level bars when unmuted
        if (!p.muted && p.camera.supportsAudio && p.playing) {
          const barX = 16;
          const barBaseY = targetH - 60;
          for (let b = 0; b < 5; b++) {
            const h = 4 + Math.abs(Math.sin(t * (4.5 + b) + b * 1.4)) * 14;
            ctx.fillStyle = b > 3 ? '#F59E0B' : '#34D399';
            ctx.fillRect(barX + b * 7, barBaseY - h, 4.5, h);
          }
        }
      }

      ctx.restore();
    };

    const tick = (nowMs: number) => {
      // Smooth ~12fps throttle keeps motion fluid & CPU very light across 6 cameras
      if (nowMs - lastDraw >= 80) {
        drawFrame(nowMs);
        lastDraw = nowMs;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    drawFrame(performance.now());
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [imageReady, compact]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-label={`Simulated live CCTV feed for ${camera.name}`}
    />
  );
}
