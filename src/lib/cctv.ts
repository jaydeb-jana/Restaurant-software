import type {
  CctvBrandDefinition,
  CctvBrandId,
  CctvCamera,
  CctvStreamKind,
  CctvZoneOption,
} from '../types/cctv';
import type { DiningTable, DiningZone } from '../types/restaurant';

/**
 * Brand RTSP URL builders configured for sub-stream playback by default
 * so multi-camera grids load fast with lower bandwidth overhead.
 */
export const CCTV_BRANDS: CctvBrandDefinition[] = [
  {
    id: 'hikvision',
    label: 'Hikvision',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: true,
    subStreamHint: 'Uses /Streaming/Channels/X02 sub-stream',
    buildSubStreamPath: (ch) => `/Streaming/Channels/${Math.max(1, ch)}02`,
  },
  {
    id: 'cp_plus',
    label: 'CP Plus',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: true,
    subStreamHint: 'Uses subtype=1 sub-stream for fast loading',
    buildSubStreamPath: (ch) => `/cam/realmonitor?channel=${Math.max(1, ch)}&subtype=1`,
  },
  {
    id: 'dahua',
    label: 'Dahua',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: true,
    subStreamHint: 'Uses subtype=1 sub-stream for fast loading',
    buildSubStreamPath: (ch) => `/cam/realmonitor?channel=${Math.max(1, ch)}&subtype=1`,
  },
  {
    id: 'tapo',
    label: 'TP-Link Tapo',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: true,
    subStreamHint: 'Uses /stream2 (low-latency sub-stream)',
    buildSubStreamPath: () => '/stream2',
  },
  {
    id: 'ezviz',
    label: 'EZVIZ',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: true,
    subStreamHint: 'Uses /h264/chX/sub/av_stream sub-stream',
    buildSubStreamPath: (ch) => `/h264/ch${Math.max(1, ch)}/sub/av_stream`,
  },
  {
    id: 'custom',
    label: 'Other / Custom RTSP',
    defaultPort: 554,
    defaultUsername: 'admin',
    supportsAudio: false,
    subStreamHint: 'Generic sub-stream path — switch to Advanced for full URL',
    buildSubStreamPath: (ch) => `/live/ch${Math.max(1, ch)}/sub`,
  },
];

export function getBrandDefinition(brand: CctvBrandId): CctvBrandDefinition {
  return CCTV_BRANDS.find((b) => b.id === brand) || CCTV_BRANDS[CCTV_BRANDS.length - 1];
}

export function getBrandLabel(brand: CctvBrandId): string {
  return getBrandDefinition(brand).label;
}

/**
 * Constructs a sub-stream RTSP URL automatically from standard camera inputs.
 */
export function buildRtspUrl(params: {
  brand: CctvBrandId;
  host: string;
  port: number;
  channel: number;
  username: string;
  password?: string;
}): string {
  const brandDef = getBrandDefinition(params.brand);
  const cleanHost = (params.host || '').trim().replace(/^rtsps?:\/\//i, '').replace(/\/+$/, '');
  if (!cleanHost) return '';

  const safePort = Number.isFinite(params.port) && params.port > 0 && params.port <= 65535
    ? Math.round(params.port)
    : brandDef.defaultPort;
  const safeChannel = Number.isFinite(params.channel) && params.channel > 0
    ? Math.round(params.channel)
    : 1;

  const user = encodeURIComponent((params.username || '').trim());
  const pass = params.password ? encodeURIComponent(params.password) : '';

  let authPrefix = '';
  if (user && pass) {
    authPrefix = `${user}:${pass}@`;
  } else if (user) {
    authPrefix = `${user}@`;
  }

  const path = brandDef.buildSubStreamPath(safeChannel);
  return `rtsp://${authPrefix}${cleanHost}:${safePort}${path}`;
}

/**
 * Replaces plaintext credentials in an RTSP/HTTP URL before displaying in the UI.
 */
export function maskRtspCredentials(streamUrl: string): string {
  if (!streamUrl) return '';
  return streamUrl.replace(/^(rtsps?|https?):\/\/([^:@/\s]+):([^@/\s]+)@/i, '$1://$2:••••••@');
}

export function isValidHostOrIp(host: string): boolean {
  const value = host.trim();
  if (!value) return false;
  if (/\s/.test(value)) return false;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (ipv4) {
    return ipv4.slice(1).every((oct) => {
      const n = Number(oct);
      return n >= 0 && n <= 255;
    });
  }
  return /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
    value
  );
}

export function isValidRtspUrl(url: string): boolean {
  const value = url.trim();
  if (!value) return false;
  return /^rtsps?:\/\/[^\s/]+(:\d{1,5})?(\/.*)?$/i.test(value);
}

export function isDirectHlsUrl(url: string): boolean {
  const value = url.trim();
  if (!value) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return /\.m3u8(\?.*)?$/i.test(parsed.pathname + parsed.search) || parsed.pathname.toLowerCase().includes('m3u8');
  } catch {
    return false;
  }
}

export function isValidStreamUrl(url: string): boolean {
  return isValidRtspUrl(url) || isDirectHlsUrl(url);
}

export function detectStreamKind(url: string): CctvStreamKind {
  return isDirectHlsUrl(url) ? 'hls' : 'rtsp';
}

export function extractHostFromStreamUrl(url: string): string {
  const trimmed = url.trim();
  const match = /^(?:rtsps?|https?):\/\/(?:[^@/\s]+@)?(\[[^\]]+\]|[^:/?#\s]+)/i.exec(trimmed);
  return match?.[1] || '';
}

export function isPrivateLanHost(host: string): boolean {
  const value = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!value) return false;
  if (value.endsWith('.local')) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value);
  if (!ipv4) return false;
  const a = Number(ipv4[1]);
  const b = Number(ipv4[2]);
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Role-based visibility gate for the CCTV Cameras section.
 * Strictly allows only Owner, Manager, and platform Super Admin roles.
 */
export function canViewCctvSection(role: string | undefined | null): boolean {
  const normalized = (role || '').trim().toLowerCase();
  return normalized === 'owner' || normalized === 'manager' || normalized === 'super_admin';
}

const DEFAULT_AREA_ZONES = [
  'Main Dining Hall',
  'Kitchen',
  'Cash Counter',
  'Entrance',
  'VIP Lounge',
  'Outdoor Patio',
  'Storage Room',
];

const DEFAULT_TABLE_LABELS = [
  'Table 1',
  'Table 2',
  'Table 3',
  'Table 4',
  'Table 5',
  'Table 6',
];

export function buildCctvZoneOptions(
  tables: DiningTable[] = [],
  zones: DiningZone[] = []
): CctvZoneOption[] {
  const seen = new Set<string>();
  const options: CctvZoneOption[] = [];

  const pushUnique = (label: string, category: 'zone' | 'table') => {
    const clean = label.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    options.push({
      id: `${category}:${clean}`,
      label: clean,
      category,
    });
  };

  DEFAULT_AREA_ZONES.forEach((z) => pushUnique(z, 'zone'));
  zones.forEach((z) => pushUnique(z.name, 'zone'));

  if (tables.length > 0) {
    tables.forEach((t) => {
      const normalized = /^table\s*/i.test(t.tableNumber)
        ? t.tableNumber
        : `Table ${t.tableNumber}`;
      pushUnique(normalized, 'table');
    });
  } else {
    DEFAULT_TABLE_LABELS.forEach((t) => pushUnique(t, 'table'));
  }

  return options;
}

export function formatSnapshotFilename(cameraName: string): string {
  const slug = cameraName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'camera';
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  return `restocraft-${slug}-${stamp}.png`;
}

/**
 * Captures the real currently playing video frame from an HTMLVideoElement
 * (or fetches a real JPEG frame from the authenticated backend snapshot endpoint)
 * and downloads it as a timestamped PNG. Never fabricates placeholder frames.
 */
export async function captureCameraSnapshot(params: {
  camera: CctvCamera;
  videoEl?: HTMLVideoElement | null;
  canvasEl?: HTMLCanvasElement | null;
  authHeaders?: Record<string, string>;
}): Promise<{ ok: boolean; filename: string; error?: string }> {
  const { camera, videoEl, canvasEl, authHeaders } = params;
  const filename = formatSnapshotFilename(camera.name);

  const triggerDownload = (dataUrl: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  try {
    // 0. If capturing from simulated CCTV canvas feed, export exact live frame (with OSD clock/zoom/IR)
    if (canvasEl && canvasEl.width > 0 && canvasEl.height > 0) {
      triggerDownload(canvasEl.toDataURL('image/png'));
      return { ok: true, filename };
    }

    // 1. Prefer live frame directly from active video player
    if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return { ok: false, filename, error: 'Canvas unavailable' };
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

      const stampText = `${camera.name}  •  ${new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`;
      const fontSize = Math.max(14, Math.round(canvas.width * 0.015));
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const padX = Math.round(fontSize * 0.8);
      const padY = Math.round(fontSize * 0.45);
      const textWidth = ctx.measureText(stampText).width;
      const x = Math.round(canvas.width * 0.02);
      const y = canvas.height - Math.round(canvas.height * 0.04) - fontSize - padY;

      ctx.fillStyle = 'rgba(12, 10, 9, 0.72)';
      ctx.fillRect(x, y, textWidth + padX * 2, fontSize + padY * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      ctx.fillText(stampText, x + padX, y + (fontSize + padY * 2) / 2);

      triggerDownload(canvas.toDataURL('image/png'));
      return { ok: true, filename };
    }

    // 2. Otherwise grab a real JPEG frame from the backend ffmpeg snapshot endpoint
    if (camera.snapshotApiUrl) {
      const res = await fetch(camera.snapshotApiUrl, {
        credentials: 'include',
        headers: authHeaders,
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        return {
          ok: false,
          filename,
          error: errBody?.error || `Camera returned HTTP ${res.status}`,
        };
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename.replace(/\.png$/, '.jpg');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      return { ok: true, filename: filename.replace(/\.png$/, '.jpg') };
    }

    return { ok: false, filename, error: 'Live video frame is not ready yet.' };
  } catch (err) {
    return {
      ok: false,
      filename,
      error: err instanceof Error ? err.message : 'Unable to capture live frame.',
    };
  }
}

export function formatRelativeCheckTime(isoString: string): string {
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
