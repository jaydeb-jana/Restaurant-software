import { buildRtspUrl, maskRtspCredentials } from './cctv';
import type { CctvBrandId, CctvCamera, CctvCameraFormPayload } from '../types/cctv';

export interface DemoCctvScene {
  id: string;
  label: string;
  shortLabel: string;
  imageUrl: string;
  defaultBrand: CctvBrandId;
  defaultZones: string[];
  resolutionLabel: string;
  fps: number;
  bitrateKbps: number;
  supportsAudio: boolean;
}

export const DEMO_CCTV_SCENES: DemoCctvScene[] = [
  {
    id: 'main_dining',
    label: 'Main Dining Hall',
    shortLabel: 'Dining Hall',
    imageUrl: '/assets/cctv/main-dining.jpg',
    defaultBrand: 'hikvision',
    defaultZones: ['Main Dining Hall', 'Table 1', 'Table 2', 'Table 3'],
    resolutionLabel: '1920×1080',
    fps: 25,
    bitrateKbps: 2048,
    supportsAudio: true,
  },
  {
    id: 'kitchen',
    label: 'Open Kitchen Pass',
    shortLabel: 'Kitchen',
    imageUrl: '/assets/cctv/kitchen.jpg',
    defaultBrand: 'cp_plus',
    defaultZones: ['Kitchen'],
    resolutionLabel: '1920×1080',
    fps: 25,
    bitrateKbps: 2304,
    supportsAudio: true,
  },
  {
    id: 'cash_counter',
    label: 'Cash Counter & POS',
    shortLabel: 'Cash Counter',
    imageUrl: '/assets/cctv/cash-counter.jpg',
    defaultBrand: 'dahua',
    defaultZones: ['Cash Counter'],
    resolutionLabel: '2560×1440',
    fps: 30,
    bitrateKbps: 2816,
    supportsAudio: true,
  },
  {
    id: 'entrance',
    label: 'Entrance & Lobby',
    shortLabel: 'Entrance',
    imageUrl: '/assets/cctv/entrance.jpg',
    defaultBrand: 'tapo',
    defaultZones: ['Entrance'],
    resolutionLabel: '1920×1080',
    fps: 25,
    bitrateKbps: 1792,
    supportsAudio: true,
  },
  {
    id: 'vip_lounge',
    label: 'VIP Family Lounge',
    shortLabel: 'VIP Lounge',
    imageUrl: '/assets/cctv/vip-lounge.jpg',
    defaultBrand: 'ezviz',
    defaultZones: ['VIP Lounge', 'Table 4', 'Table 5'],
    resolutionLabel: '1920×1080',
    fps: 20,
    bitrateKbps: 1536,
    supportsAudio: true,
  },
  {
    id: 'outdoor_patio',
    label: 'Outdoor Patio Terrace',
    shortLabel: 'Outdoor Patio',
    imageUrl: '/assets/cctv/outdoor-patio.jpg',
    defaultBrand: 'hikvision',
    defaultZones: ['Outdoor Patio', 'Table 6'],
    resolutionLabel: '1920×1080',
    fps: 25,
    bitrateKbps: 1920,
    supportsAudio: true,
  },
];

export function getDemoSceneById(sceneId?: string): DemoCctvScene {
  return DEMO_CCTV_SCENES.find((s) => s.id === sceneId) || DEMO_CCTV_SCENES[0];
}

function demoStorageKey(tenantId: number): string {
  return `restocraft:cctv_demo_feeds:v2:${tenantId || 1}`;
}

function demoDismissedKey(tenantId: number): string {
  return `restocraft:cctv_demo_dismissed:v2:${tenantId || 1}`;
}

export function createDefaultDemoCameras(): CctvCamera[] {
  const nowIso = new Date().toISOString();
  return DEMO_CCTV_SCENES.map((scene, idx) => {
    const channel = idx + 1;
    const host = `192.168.1.${101 + idx}`;
    const port = 554;
    const isOfflineDefault = scene.id === 'outdoor_patio';
    const rawRtsp = buildRtspUrl({
      brand: scene.defaultBrand,
      host,
      port,
      channel,
      username: 'admin',
      password: 'demo-password',
    });

    return {
      id: `demo-cam-${scene.id}`,
      name: scene.label,
      brand: scene.defaultBrand,
      connectionMode: 'demo',
      streamKind: 'demo',
      host,
      port,
      channel,
      username: 'admin',
      hasPassword: true,
      rtspUrl: maskRtspCredentials(rawRtsp),
      hlsUrl: '',
      isDemo: true,
      demoSceneId: scene.id,
      demoImageUrl: scene.imageUrl,
      demoBitrateKbps: scene.bitrateKbps,
      assignedZones: [...scene.defaultZones],
      status: isOfflineDefault ? 'offline' : 'online',
      supportsAudio: scene.supportsAudio,
      resolutionLabel: scene.resolutionLabel,
      fps: scene.fps,
      lastError: isOfflineDefault
        ? 'No heartbeat from patio relay for 42s. Click Retry to reconnect.'
        : undefined,
      isPrivateLan: true,
      lastCheckedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  });
}

export function loadDemoCameras(tenantId: number): CctvCamera[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(demoStorageKey(tenantId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((c): c is CctvCamera => Boolean(c && c.id && c.isDemo));
      }
    }
    const dismissed = window.localStorage.getItem(demoDismissedKey(tenantId)) === '1';
    if (dismissed) return [];
    const defaults = createDefaultDemoCameras();
    window.localStorage.setItem(demoStorageKey(tenantId), JSON.stringify(defaults));
    return defaults;
  } catch {
    return createDefaultDemoCameras();
  }
}

export function saveDemoCameras(tenantId: number, cameras: CctvCamera[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(demoStorageKey(tenantId), JSON.stringify(cameras));
    if (cameras.length === 0) {
      window.localStorage.setItem(demoDismissedKey(tenantId), '1');
    } else {
      window.localStorage.removeItem(demoDismissedKey(tenantId));
    }
  } catch {
    // ignore storage errors
  }
}

export function resetDemoCameras(tenantId: number): CctvCamera[] {
  const defaults = createDefaultDemoCameras();
  saveDemoCameras(tenantId, defaults);
  return defaults;
}

export function clearAllDemoCameras(tenantId: number): void {
  saveDemoCameras(tenantId, []);
}

export function buildDemoCameraFromPayload(
  payload: CctvCameraFormPayload,
  existing?: CctvCamera | null
): CctvCamera {
  const nowIso = new Date().toISOString();
  const scene = getDemoSceneById(payload.demoSceneId || existing?.demoSceneId);
  const host = payload.host.trim() || existing?.host || '192.168.1.110';
  const port = Number.isFinite(payload.port) && payload.port > 0 ? payload.port : 554;
  const channel = Number.isFinite(payload.channel) && payload.channel > 0 ? payload.channel : 1;
  const rawRtsp = buildRtspUrl({
    brand: payload.brand,
    host,
    port,
    channel,
    username: payload.username.trim() || 'admin',
    password: 'demo-password',
  });

  return {
    id: existing?.id || `demo-cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: payload.name.trim() || scene.label,
    brand: payload.brand,
    connectionMode: 'demo',
    streamKind: 'demo',
    host,
    port,
    channel,
    username: payload.username.trim() || 'admin',
    hasPassword: true,
    rtspUrl: maskRtspCredentials(rawRtsp),
    hlsUrl: '',
    isDemo: true,
    demoSceneId: scene.id,
    demoImageUrl: scene.imageUrl,
    demoBitrateKbps: scene.bitrateKbps,
    assignedZones:
      payload.assignedZones.length > 0 ? [...payload.assignedZones] : [...scene.defaultZones],
    status: existing?.status === 'offline' ? 'offline' : 'online',
    supportsAudio: payload.supportsAudio,
    resolutionLabel: scene.resolutionLabel,
    fps: scene.fps,
    lastError: existing?.status === 'offline' ? existing.lastError : undefined,
    isPrivateLan: true,
    lastCheckedAt: nowIso,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
}
