import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import fsp from 'fs/promises';
import net from 'net';
import os from 'os';
import path from 'path';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  extractHostFromStreamUrl,
  isDirectHlsUrl,
  isPrivateLanHost,
  isValidStreamUrl,
} from '../lib/cctv.ts';
import type { CctvBrandId, CctvCamera, CctvConnectionMode, CctvStreamKind } from '../types/cctv.ts';

const HLS_ROOT_DIR = path.resolve(os.tmpdir(), 'restocraft-cctv-hls');
const IDLE_STREAM_TTL_MS = 90_000;
const REAPER_INTERVAL_MS = 20_000;

let tableEnsured = false;
let reaperTimer: NodeJS.Timeout | null = null;

interface ActiveHlsSession {
  key: string;
  tenantId: number;
  cameraId: string;
  dir: string;
  playlistPath: string;
  process: ChildProcess;
  lastAccessAt: number;
  startedAt: number;
  stderrTail: string;
  exited: boolean;
}

const activeSessions = new Map<string, ActiveHlsSession>();

function getEncryptionKey(): Buffer {
  const seed =
    process.env.CCTV_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.SQL_PASSWORD ||
    process.env.SQL_INSTANCE ||
    `pid:${process.pid}`;
  return crypto.createHash('sha256').update(`restocraft-cctv-v1:${seed}`).digest();
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(ciphertext: string): string {
  if (!ciphertext) return '';
  const parts = ciphertext.split('.');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export async function ensureCctvTable(): Promise<void> {
  if (tableEnsured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS cctv_cameras (
      id TEXT PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT 'hikvision',
      connection_mode TEXT NOT NULL DEFAULT 'standard',
      stream_kind TEXT NOT NULL DEFAULT 'rtsp',
      host TEXT NOT NULL DEFAULT '',
      port INTEGER NOT NULL DEFAULT 554,
      channel INTEGER NOT NULL DEFAULT 1,
      username TEXT NOT NULL DEFAULT '',
      encrypted_password TEXT NOT NULL DEFAULT '',
      has_password BOOLEAN NOT NULL DEFAULT false,
      encrypted_rtsp_url TEXT NOT NULL DEFAULT '',
      rtsp_url_masked TEXT NOT NULL DEFAULT '',
      direct_hls_url TEXT NOT NULL DEFAULT '',
      assigned_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
      supports_audio BOOLEAN NOT NULL DEFAULT true,
      status TEXT NOT NULL DEFAULT 'offline',
      resolution_label TEXT NOT NULL DEFAULT '',
      fps INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      is_private_lan BOOLEAN NOT NULL DEFAULT false,
      last_checked_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_cctv_cameras_tenant_id
    ON cctv_cameras (tenant_id)
  `);
  tableEnsured = true;
}

export interface CctvDbRow {
  id: string;
  tenant_id: number;
  name: string;
  brand: string;
  connection_mode: string;
  stream_kind: string;
  host: string;
  port: number;
  channel: number;
  username: string;
  encrypted_password: string;
  has_password: boolean;
  encrypted_rtsp_url: string;
  rtsp_url_masked: string;
  direct_hls_url: string;
  assigned_zones: unknown;
  supports_audio: boolean;
  status: string;
  resolution_label: string;
  fps: number;
  last_error: string;
  is_private_lan: boolean;
  last_checked_at: string | Date;
  created_at: string | Date;
  updated_at: string | Date;
}

function toIso(val: string | Date | null | undefined): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export function serializeCameraRow(row: CctvDbRow): CctvCamera {
  const zones = Array.isArray(row.assigned_zones)
    ? row.assigned_zones.filter((z): z is string => typeof z === 'string')
    : [];
  const streamKind: CctvStreamKind = row.stream_kind === 'hls' ? 'hls' : 'rtsp';
  const status =
    row.status === 'online' || row.status === 'connecting' ? row.status : 'offline';

  return {
    id: row.id,
    name: row.name,
    brand: (row.brand || 'custom') as CctvBrandId,
    connectionMode: (row.connection_mode === 'advanced' ? 'advanced' : 'standard') as CctvConnectionMode,
    streamKind,
    host: row.host || '',
    port: Number(row.port) || 554,
    channel: Number(row.channel) || 1,
    username: row.username || '',
    hasPassword: Boolean(row.has_password),
    rtspUrl: row.rtsp_url_masked || '',
    hlsUrl:
      streamKind === 'hls' && row.direct_hls_url
        ? row.direct_hls_url
        : `/api/cctv/cameras/${encodeURIComponent(row.id)}/stream.m3u8`,
    snapshotApiUrl: `/api/cctv/cameras/${encodeURIComponent(row.id)}/snapshot`,
    assignedZones: zones,
    status,
    supportsAudio: Boolean(row.supports_audio),
    resolutionLabel: row.resolution_label || undefined,
    fps: Number(row.fps) > 0 ? Number(row.fps) : undefined,
    lastError: row.last_error || undefined,
    isPrivateLan: Boolean(row.is_private_lan),
    lastCheckedAt: toIso(row.last_checked_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function isBlockedIpAddress(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('::ffff:127.') || clean.startsWith('::ffff:169.254.')) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!ipv4) return false;
  const a = Number(ipv4[1]);
  const b = Number(ipv4[2]);
  if (a === 127) return true; // loopback
  if (a === 0) return true; // unspecified
  if (a === 169 && b === 254) return true; // cloud link-local metadata
  return false;
}

export async function validateSafeStreamTarget(rawUrl: string): Promise<{
  ok: boolean;
  error?: string;
  host: string;
  isPrivateLan: boolean;
  streamKind: CctvStreamKind;
}> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Enter a valid RTSP or HLS stream URL.',
      host: '',
      isPrivateLan: false,
      streamKind: 'rtsp',
    };
  }
  if (!isValidStreamUrl(trimmed)) {
    return {
      ok: false,
      error: 'URL must start with rtsp://, rtsps://, or be an http(s):// .m3u8 HLS stream.',
      host: '',
      isPrivateLan: false,
      streamKind: 'rtsp',
    };
  }

  const host = extractHostFromStreamUrl(trimmed);
  const hostLower = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostLower ||
    hostLower === 'localhost' ||
    hostLower === 'metadata.google.internal' ||
    hostLower === 'metadata.internal' ||
    hostLower.endsWith('.localhost')
  ) {
    return {
      ok: false,
      error: 'Localhost and internal metadata addresses are not allowed for security.',
      host,
      isPrivateLan: false,
      streamKind: isDirectHlsUrl(trimmed) ? 'hls' : 'rtsp',
    };
  }

  if (net.isIP(hostLower) && isBlockedIpAddress(hostLower)) {
    return {
      ok: false,
      error: 'Loopback and link-local addresses cannot be used as CCTV camera targets.',
      host,
      isPrivateLan: false,
      streamKind: isDirectHlsUrl(trimmed) ? 'hls' : 'rtsp',
    };
  }

  if (!net.isIP(hostLower)) {
    try {
      const resolved = await dns.lookup(hostLower, { all: true });
      for (const entry of resolved) {
        if (isBlockedIpAddress(entry.address)) {
          return {
            ok: false,
            error: 'This hostname resolves to a blocked internal/loopback address.',
            host,
            isPrivateLan: false,
            streamKind: isDirectHlsUrl(trimmed) ? 'hls' : 'rtsp',
          };
        }
      }
    } catch {
      // Allow DNS failures to fall through to honest probe error messaging
    }
  }

  return {
    ok: true,
    host,
    isPrivateLan: isPrivateLanHost(host),
    streamKind: isDirectHlsUrl(trimmed) ? 'hls' : 'rtsp',
  };
}

function humanizeFfmpegError(stderr: string, isPrivateLan: boolean, host: string): string {
  const lower = (stderr || '').toLowerCase();

  if (lower.includes('enoent') && (lower.includes('ffprobe') || lower.includes('ffmpeg'))) {
    return 'FFmpeg / FFprobe is not installed on this server yet. Install FFmpeg (or use a direct public HTTPS .m3u8 HLS URL) to test live RTSP cameras.';
  }
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('authorization failed')) {
    return 'Authentication failed (401 Unauthorized). Check the camera username and password.';
  }
  if (lower.includes('403') || lower.includes('forbidden')) {
    return 'Camera refused access (403 Forbidden). Confirm RTSP permissions on the DVR/camera.';
  }
  if (lower.includes('404') || lower.includes('stream not found') || lower.includes('not found')) {
    return 'Stream path not found (404). Verify the brand, channel number, or direct RTSP URL.';
  }
  if (lower.includes('connection refused')) {
    return `Connection refused by ${host || 'camera'}. Confirm the RTSP port (default 554) is open.`;
  }
  if (lower.includes('name or service not known') || lower.includes('temporary failure in name resolution') || lower.includes('failed to resolve hostname')) {
    return `Could not resolve hostname "${host}". Check spelling or DDNS configuration.`;
  }
  if (isPrivateLan && (lower.includes('timed out') || lower.includes('unreachable') || lower.includes('no route') || lower.includes('network is unreachable') || lower.includes('timeout') || !stderr.trim())) {
    return `Cannot reach local LAN IP (${host}) from this cloud server. Forward your RTSP port using a public IP/DDNS, or paste a public HTTPS .m3u8 HLS stream URL.`;
  }
  if (lower.includes('timed out') || lower.includes('timeout')) {
    return `Connection to ${host || 'camera'} timed out. Check firewall, port forwarding, and camera power.`;
  }
  if (lower.includes('network is unreachable') || lower.includes('no route to host')) {
    return `Network route to ${host || 'camera'} is unreachable from the server.`;
  }
  if (lower.includes('invalid data found')) {
    return 'Connected to the host, but it did not return a valid video stream.';
  }

  const lastLine = stderr
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .pop();
  return lastLine
    ? lastLine.replace(/rtsps?:\/\/[^\s@]+@/gi, 'rtsp://•••@').slice(0, 220)
    : 'Unable to open live stream from this camera address.';
}

export interface StreamProbeResult {
  ok: boolean;
  status: 'online' | 'offline';
  message: string;
  resolutionLabel?: string;
  fps?: number;
  supportsAudio?: boolean;
  videoCodec?: string;
  latencyMs: number;
  snapshotDataUrl?: string;
}

function parseFrameRate(raw: string | undefined): number {
  if (!raw || raw === '0/0') return 0;
  const parts = raw.split('/').map(Number);
  if (parts.length === 2 && parts[1] > 0) {
    const val = Math.round(parts[0] / parts[1]);
    return val > 0 && val <= 120 ? val : 0;
  }
  const single = Math.round(Number(raw));
  return single > 0 && single <= 120 ? single : 0;
}

export async function probeRealStream(
  streamUrl: string,
  options: { capturePreview?: boolean; isPrivateLan?: boolean; timeoutMs?: number } = {}
): Promise<StreamProbeResult> {
  const startedAt = Date.now();
  const host = extractHostFromStreamUrl(streamUrl);
  const isPrivateLan = options.isPrivateLan ?? isPrivateLanHost(host);
  const isRtsp = /^rtsps?:\/\//i.test(streamUrl);
  const timeoutMs = options.timeoutMs ?? 8000;

  const args = [
    '-v', 'error',
    '-print_format', 'json',
    '-show_streams',
    ...(isRtsp
      ? ['-rtsp_transport', 'tcp', '-timeout', String(timeoutMs * 1000)]
      : ['-rw_timeout', String(timeoutMs * 1000)]),
    streamUrl,
  ];

  const probe = await new Promise<{ ok: boolean; stdout: string; stderr: string }>((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn('ffprobe', args, { shell: false });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({ ok: false, stdout, stderr: stderr || 'Connection timed out.' });
      }
    }, timeoutMs + 1500);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, stdout: '', stderr: err.message });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: code === 0, stdout, stderr });
      }
    });
  });

  if (!probe.ok) {
    return {
      ok: false,
      status: 'offline',
      message: humanizeFfmpegError(probe.stderr, isPrivateLan, host),
      latencyMs: Date.now() - startedAt,
    };
  }

  let resolutionLabel: string | undefined;
  let fps: number | undefined;
  let supportsAudio = false;
  let videoCodec: string | undefined;
  let hasVideo = false;

  try {
    const parsed = JSON.parse(probe.stdout) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        avg_frame_rate?: string;
        r_frame_rate?: string;
      }>;
    };
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    if (videoStream) {
      hasVideo = true;
      videoCodec = videoStream.codec_name;
      if (videoStream.height && videoStream.height > 0) {
        resolutionLabel = `${videoStream.height}p`;
      }
      const parsedFps = parseFrameRate(videoStream.avg_frame_rate) || parseFrameRate(videoStream.r_frame_rate);
      if (parsedFps > 0) fps = parsedFps;
    }
    supportsAudio = Boolean(audioStream);
  } catch {
    // ffprobe exited 0 even if json parsing was partial
  }

  if (!hasVideo) {
    return {
      ok: false,
      status: 'offline',
      message: 'Stream connected, but no video track was detected.',
      latencyMs: Date.now() - startedAt,
    };
  }

  let snapshotDataUrl: string | undefined;
  if (options.capturePreview) {
    const snap = await captureRealSnapshotBuffer(streamUrl, 9000);
    if (snap.ok && snap.buffer) {
      snapshotDataUrl = `data:image/jpeg;base64,${snap.buffer.toString('base64')}`;
    }
  }

  return {
    ok: true,
    status: 'online',
    message: snapshotDataUrl
      ? 'Live stream verified and real camera frame captured.'
      : 'Live video stream verified and ready for playback.',
    resolutionLabel,
    fps,
    supportsAudio,
    videoCodec,
    latencyMs: Date.now() - startedAt,
    snapshotDataUrl,
  };
}

export async function captureRealSnapshotBuffer(
  streamUrl: string,
  timeoutMs = 10000
): Promise<{ ok: boolean; buffer?: Buffer; error?: string }> {
  const isRtsp = /^rtsps?:\/\//i.test(streamUrl);
  const host = extractHostFromStreamUrl(streamUrl);
  const isPrivateLan = isPrivateLanHost(host);

  const args = [
    '-v', 'error',
    ...(isRtsp
      ? ['-rtsp_transport', 'tcp', '-timeout', String(timeoutMs * 1000)]
      : ['-rw_timeout', String(timeoutMs * 1000)]),
    '-i', streamUrl,
    '-frames:v', '1',
    '-q:v', '4',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    'pipe:1',
  ];

  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let stderr = '';
    let settled = false;

    const child = spawn('ffmpeg', args, { shell: false });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({
          ok: false,
          error: humanizeFfmpegError(stderr || 'Snapshot timed out.', isPrivateLan, host),
        });
      }
    }, timeoutMs + 1500);

    child.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, error: err.message });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        const buffer = Buffer.concat(chunks);
        if (code === 0 && buffer.length > 100) {
          resolve({ ok: true, buffer });
        } else {
          resolve({
            ok: false,
            error: humanizeFfmpegError(stderr, isPrivateLan, host),
          });
        }
      }
    });
  });
}

function getSessionKey(tenantId: number, cameraId: string): string {
  return `${tenantId}:${cameraId}`;
}

function getCameraHlsDir(tenantId: number, cameraId: string): string {
  const safeId = cameraId.replace(/[^a-zA-Z0-9_-]/g, '');
  const resolved = path.resolve(HLS_ROOT_DIR, `t${tenantId}_${safeId}`);
  if (!resolved.startsWith(HLS_ROOT_DIR + path.sep)) {
    throw new Error('Invalid camera HLS path');
  }
  return resolved;
}

function startReaperIfNeeded(): void {
  if (reaperTimer) return;
  reaperTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, session] of activeSessions.entries()) {
      if (session.exited || now - session.lastAccessAt > IDLE_STREAM_TTL_MS) {
        stopSessionByKey(key);
      }
    }
    if (activeSessions.size === 0 && reaperTimer) {
      clearInterval(reaperTimer);
      reaperTimer = null;
    }
  }, REAPER_INTERVAL_MS);
  if (typeof reaperTimer.unref === 'function') {
    reaperTimer.unref();
  }
}

export function stopCameraStream(tenantId: number, cameraId: string): void {
  stopSessionByKey(getSessionKey(tenantId, cameraId));
}

function stopSessionByKey(key: string): void {
  const session = activeSessions.get(key);
  if (!session) return;
  activeSessions.delete(key);
  try {
    if (!session.exited) {
      session.process.kill('SIGKILL');
    }
  } catch {
    // ignore process cleanup error
  }
  void fsp.rm(session.dir, { recursive: true, force: true }).catch(() => {});
}

export function stopAllCctvStreams(): void {
  if (reaperTimer) {
    clearInterval(reaperTimer);
    reaperTimer = null;
  }
  for (const key of Array.from(activeSessions.keys())) {
    stopSessionByKey(key);
  }
}

export async function ensureHlsStreamSession(params: {
  tenantId: number;
  cameraId: string;
  sourceUrl: string;
  supportsAudio: boolean;
}): Promise<{ ok: boolean; playlistPath?: string; dir?: string; error?: string }> {
  const { tenantId, cameraId, sourceUrl, supportsAudio } = params;
  const key = getSessionKey(tenantId, cameraId);
  const existing = activeSessions.get(key);

  if (existing && !existing.exited) {
    existing.lastAccessAt = Date.now();
    if (fs.existsSync(existing.playlistPath)) {
      return { ok: true, playlistPath: existing.playlistPath, dir: existing.dir };
    }
  } else if (existing) {
    stopSessionByKey(key);
  }

  let session = activeSessions.get(key);
  if (!session) {
    const dir = getCameraHlsDir(tenantId, cameraId);
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    await fsp.mkdir(dir, { recursive: true });

    const playlistPath = path.join(dir, 'index.m3u8');
    const segmentPattern = path.join(dir, 'seg_%06d.ts');
    const isRtsp = /^rtsps?:\/\//i.test(sourceUrl);

    const args = [
      '-hide_banner',
      '-loglevel', 'error',
      ...(isRtsp
        ? ['-rtsp_transport', 'tcp', '-timeout', '10000000']
        : ['-rw_timeout', '10000000']),
      '-i', sourceUrl,
      '-map', '0:v:0',
      ...(supportsAudio ? ['-map', '0:a:0?'] : []),
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-pix_fmt', 'yuv420p',
      '-g', '30',
      '-sc_threshold', '0',
      ...(supportsAudio ? ['-c:a', 'aac', '-b:a', '64k', '-ar', '44100', '-ac', '1'] : ['-an']),
      '-f', 'hls',
      '-hls_time', '2',
      '-hls_list_size', '5',
      '-hls_flags', 'delete_segments+append_list+omit_endlist',
      '-hls_base_url', `/api/cctv/cameras/${encodeURIComponent(cameraId)}/segments/`,
      '-hls_segment_filename', segmentPattern,
      playlistPath,
    ];

    const proc = spawn('ffmpeg', args, { shell: false });
    session = {
      key,
      tenantId,
      cameraId,
      dir,
      playlistPath,
      process: proc,
      lastAccessAt: Date.now(),
      startedAt: Date.now(),
      stderrTail: '',
      exited: false,
    };

    proc.stderr.on('data', (chunk: Buffer) => {
      if (!session) return;
      session.stderrTail = (session.stderrTail + chunk.toString('utf8')).slice(-1500);
    });
    proc.on('close', () => {
      if (session) session.exited = true;
    });
    proc.on('error', (err) => {
      if (session) {
        session.exited = true;
        session.stderrTail = err.message;
      }
    });

    activeSessions.set(key, session);
    startReaperIfNeeded();
  }

  // Wait up to 10s for the first real HLS playlist file to be written by ffmpeg
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    session.lastAccessAt = Date.now();
    if (fs.existsSync(session.playlistPath)) {
      const content = await fsp.readFile(session.playlistPath, 'utf8').catch(() => '');
      if (content.includes('.ts')) {
        return { ok: true, playlistPath: session.playlistPath, dir: session.dir };
      }
    }
    if (session.exited) {
      const host = extractHostFromStreamUrl(sourceUrl);
      const errMsg = humanizeFfmpegError(session.stderrTail, isPrivateLanHost(host), host);
      stopSessionByKey(key);
      return { ok: false, error: errMsg };
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  const host = extractHostFromStreamUrl(sourceUrl);
  const errMsg = humanizeFfmpegError(session.stderrTail || 'Stream timed out.', isPrivateLanHost(host), host);
  stopSessionByKey(key);
  return { ok: false, error: errMsg };
}

export function resolveSafeSegmentPath(tenantId: number, cameraId: string, filename: string): string | null {
  if (!/^seg_\d{1,12}\.ts$/.test(filename)) return null;
  const session = activeSessions.get(getSessionKey(tenantId, cameraId));
  if (!session) return null;
  session.lastAccessAt = Date.now();
  const baseDir = path.resolve(session.dir);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}
