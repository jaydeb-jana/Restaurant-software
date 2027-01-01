/**
 * Modular CCTV camera domain types shared between the frontend UI
 * and Node.js + Express backend API (/api/cctv/*).
 *
 * Security guarantee:
 * - Plaintext `password` and credential-bearing `rtspUrl` values are encrypted
 *   server-side with AES-256-GCM and are NEVER returned by GET API routes.
 */

export type CctvBrandId =
  | 'hikvision'
  | 'cp_plus'
  | 'dahua'
  | 'tapo'
  | 'ezviz'
  | 'custom';

export type CctvConnectionMode = 'standard' | 'advanced' | 'demo';

export type CctvStatus = 'online' | 'offline' | 'connecting';

export type CctvLayoutMode = '2x2' | '3x3' | 'list';

export type CctvStatusFilter = 'all' | 'online' | 'offline';

export type CctvStreamKind = 'rtsp' | 'hls' | 'demo';

export interface CctvBrandDefinition {
  id: CctvBrandId;
  label: string;
  defaultPort: number;
  defaultUsername: string;
  supportsAudio: boolean;
  subStreamHint: string;
  buildSubStreamPath: (channel: number) => string;
}

export interface CctvZoneOption {
  id: string;
  label: string;
  category: 'zone' | 'table';
}

export interface CctvCamera {
  id: string;
  name: string;
  brand: CctvBrandId;
  connectionMode: CctvConnectionMode;
  streamKind: CctvStreamKind;
  host: string;
  port: number;
  channel: number;
  username: string;
  hasPassword: boolean;
  /** Credential-masked RTSP/HLS URL safe for display in the UI */
  rtspUrl: string;
  /** Authenticated backend HLS playlist URL (/api/cctv/cameras/:id/stream.m3u8) or direct HLS URL */
  hlsUrl: string;
  /** Real JPEG snapshot endpoint on the backend (when stream is RTSP) */
  snapshotApiUrl?: string;
  /** Simulated demo camera fields (when streamKind === 'demo') */
  isDemo?: boolean;
  demoSceneId?: string;
  demoImageUrl?: string;
  demoBitrateKbps?: number;
  assignedZones: string[];
  status: CctvStatus;
  supportsAudio: boolean;
  resolutionLabel?: string;
  fps?: number;
  lastError?: string;
  isPrivateLan?: boolean;
  lastCheckedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CctvCameraFormPayload {
  id?: string;
  name: string;
  brand: CctvBrandId;
  connectionMode: CctvConnectionMode;
  host: string;
  port: number;
  channel: number;
  username: string;
  password?: string;
  keepExistingPassword?: boolean;
  directRtspUrl: string;
  assignedZones: string[];
  supportsAudio: boolean;
  isDemo?: boolean;
  demoSceneId?: string;
}

export interface CctvConnectionTestResult {
  ok: boolean;
  status: CctvStatus;
  message: string;
  /** Real JPEG preview captured by ffprobe/ffmpeg as a data URL (never fake) */
  snapshotDataUrl?: string;
  resolvedRtspUrl: string;
  streamKind?: CctvStreamKind;
  resolutionLabel?: string;
  fps?: number;
  supportsAudio?: boolean;
  isPrivateLan?: boolean;
  latencyMs?: number;
}
