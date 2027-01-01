import crypto from 'crypto';
import fs from 'fs';
import fsp from 'fs/promises';
import { Router, Response } from 'express';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { AuthedRequest, requireRoles } from '../../middleware/auth.ts';
import { buildRtspUrl, getBrandDefinition, maskRtspCredentials } from '../../lib/cctv.ts';
import {
  captureRealSnapshotBuffer,
  decryptSecret,
  encryptSecret,
  ensureCctvTable,
  ensureHlsStreamSession,
  probeRealStream,
  resolveSafeSegmentPath,
  serializeCameraRow,
  stopCameraStream,
  validateSafeStreamTarget,
  type CctvDbRow,
} from '../cctvService.ts';

export const cctvRouter = Router();

const brandEnum = z.enum(['hikvision', 'cp_plus', 'dahua', 'tapo', 'ezviz', 'custom']);
const modeEnum = z.enum(['standard', 'advanced']);

const testConnectionSchema = z.object({
  id: z.string().max(100).optional(),
  brand: brandEnum.default('hikvision'),
  connectionMode: modeEnum.default('standard'),
  host: z.string().max(255).default(''),
  port: z.number().int().min(1).max(65535).default(554),
  channel: z.number().int().min(1).max(128).default(1),
  username: z.string().max(120).default(''),
  password: z.string().max(200).optional(),
  keepExistingPassword: z.boolean().optional(),
  directRtspUrl: z.string().max(1024).default(''),
});

const saveCameraSchema = testConnectionSchema.extend({
  name: z.string().trim().min(1, 'Camera name is required').max(120),
  assignedZones: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  supportsAudio: z.boolean().default(true),
});

async function getTenantCameraRow(tenantId: number, cameraId: string): Promise<CctvDbRow | null> {
  await ensureCctvTable();
  const result = await db.execute(sql`
    SELECT *
    FROM cctv_cameras
    WHERE tenant_id = ${tenantId} AND id = ${cameraId}
    LIMIT 1
  `);
  const rows = (result.rows || []) as unknown as CctvDbRow[];
  return rows[0] || null;
}

function buildResolvedStreamUrl(
  input: z.infer<typeof testConnectionSchema>,
  existingRow?: CctvDbRow | null
): { rawUrl: string; username: string; password: string } {
  if (input.connectionMode === 'advanced') {
    const raw = (input.directRtspUrl || '').trim();
    // If editing an existing camera and user left the masked placeholder intact, reuse decrypted URL
    if (existingRow && raw && raw === existingRow.rtsp_url_masked && existingRow.encrypted_rtsp_url) {
      const decrypted = decryptSecret(existingRow.encrypted_rtsp_url);
      if (decrypted) {
        return { rawUrl: decrypted, username: existingRow.username || '', password: '' };
      }
    }
    return { rawUrl: raw, username: '', password: '' };
  }

  const brandDef = getBrandDefinition(input.brand);
  const effectivePassword =
    input.password && input.password.length > 0
      ? input.password
      : input.keepExistingPassword && existingRow?.encrypted_password
        ? decryptSecret(existingRow.encrypted_password)
        : '';

  const effectiveUsername = input.username.trim() || brandDef.defaultUsername;
  const rawUrl = buildRtspUrl({
    brand: input.brand,
    host: input.host.trim(),
    port: input.port,
    channel: input.channel,
    username: effectiveUsername,
    password: effectivePassword || undefined,
  });

  return { rawUrl, username: effectiveUsername, password: effectivePassword };
}

// Strict Owner & Manager access guard on all CCTV endpoints
cctvRouter.use('/cctv', requireRoles(['owner', 'manager']));

// GET /api/cctv/cameras
cctvRouter.get('/cctv/cameras', async (req: AuthedRequest, res: Response) => {
  try {
    await ensureCctvTable();
    const tenantId = req.auth!.tenantId;
    const result = await db.execute(sql`
      SELECT *
      FROM cctv_cameras
      WHERE tenant_id = ${tenantId}
      ORDER BY created_at DESC
    `);
    const rows = (result.rows || []) as unknown as CctvDbRow[];
    return res.json(rows.map(serializeCameraRow));
  } catch (err) {
    console.error('Failed to list CCTV cameras:', err);
    return res.status(500).json({ error: 'Unable to load CCTV cameras.' });
  }
});

// POST /api/cctv/test-connection — REAL ffprobe + real JPEG frame grab
cctvRouter.post('/cctv/test-connection', async (req: AuthedRequest, res: Response) => {
  const parsed = testConnectionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      status: 'offline',
      message: parsed.error.issues[0]?.message || 'Invalid camera connection details.',
      resolvedRtspUrl: '',
    });
  }

  try {
    const tenantId = req.auth!.tenantId;
    const existingRow = parsed.data.id
      ? await getTenantCameraRow(tenantId, parsed.data.id)
      : null;

    const { rawUrl } = buildResolvedStreamUrl(parsed.data, existingRow);
    const safety = await validateSafeStreamTarget(rawUrl);
    if (!safety.ok) {
      return res.json({
        ok: false,
        status: 'offline',
        message: safety.error || 'Invalid stream URL.',
        resolvedRtspUrl: maskRtspCredentials(rawUrl),
        streamKind: safety.streamKind,
        isPrivateLan: safety.isPrivateLan,
      });
    }

    const probe = await probeRealStream(rawUrl, {
      capturePreview: true,
      isPrivateLan: safety.isPrivateLan,
      timeoutMs: 8000,
    });

    return res.json({
      ok: probe.ok,
      status: probe.status,
      message: probe.message,
      snapshotDataUrl: probe.snapshotDataUrl,
      resolvedRtspUrl: maskRtspCredentials(rawUrl),
      streamKind: safety.streamKind,
      resolutionLabel: probe.resolutionLabel,
      fps: probe.fps,
      supportsAudio: probe.supportsAudio,
      isPrivateLan: safety.isPrivateLan,
      latencyMs: probe.latencyMs,
    });
  } catch (err) {
    console.error('CCTV test-connection failed:', err);
    return res.status(500).json({
      ok: false,
      status: 'offline',
      message: 'Server failed while probing the camera stream.',
      resolvedRtspUrl: '',
    });
  }
});

// POST /api/cctv/cameras
cctvRouter.post('/cctv/cameras', async (req: AuthedRequest, res: Response) => {
  const parsed = saveCameraSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid camera details.',
    });
  }

  try {
    await ensureCctvTable();
    const tenantId = req.auth!.tenantId;
    const { rawUrl, username, password } = buildResolvedStreamUrl(parsed.data, null);
    const safety = await validateSafeStreamTarget(rawUrl);
    if (!safety.ok) {
      return res.status(400).json({ error: safety.error || 'Invalid camera URL.' });
    }

    const probe = await probeRealStream(rawUrl, {
      capturePreview: false,
      isPrivateLan: safety.isPrivateLan,
      timeoutMs: 6500,
    });

    const id = `cam-${crypto.randomUUID().slice(0, 12)}`;
    const maskedUrl = maskRtspCredentials(rawUrl);
    const encryptedUrl = encryptSecret(rawUrl);
    const encryptedPassword = encryptSecret(password);
    const hasPassword =
      Boolean(password) || /^(?:rtsps?|https?):\/\/[^:@/\s]+:[^@/\s]+@/i.test(rawUrl);
    const directHlsUrl = safety.streamKind === 'hls' ? rawUrl : '';
    const effectiveAudio = probe.ok && typeof probe.supportsAudio === 'boolean'
      ? parsed.data.supportsAudio && probe.supportsAudio
      : parsed.data.supportsAudio;

    const result = await db.execute(sql`
      INSERT INTO cctv_cameras (
        id, tenant_id, name, brand, connection_mode, stream_kind,
        host, port, channel, username, encrypted_password, has_password,
        encrypted_rtsp_url, rtsp_url_masked, direct_hls_url, assigned_zones,
        supports_audio, status, resolution_label, fps, last_error,
        is_private_lan, last_checked_at, created_at, updated_at
      ) VALUES (
        ${id},
        ${tenantId},
        ${parsed.data.name},
        ${parsed.data.brand},
        ${parsed.data.connectionMode},
        ${safety.streamKind},
        ${safety.host},
        ${parsed.data.port},
        ${parsed.data.channel},
        ${username},
        ${encryptedPassword},
        ${hasPassword},
        ${encryptedUrl},
        ${maskedUrl},
        ${directHlsUrl},
        ${JSON.stringify(parsed.data.assignedZones)}::jsonb,
        ${effectiveAudio},
        ${probe.status},
        ${probe.resolutionLabel || ''},
        ${probe.fps || 0},
        ${probe.ok ? '' : probe.message},
        ${safety.isPrivateLan},
        NOW(),
        NOW(),
        NOW()
      )
      RETURNING *
    `);
    const rows = (result.rows || []) as unknown as CctvDbRow[];
    return res.status(201).json(serializeCameraRow(rows[0]));
  } catch (err) {
    console.error('Failed to save CCTV camera:', err);
    return res.status(500).json({ error: 'Unable to save CCTV camera.' });
  }
});

// PATCH /api/cctv/cameras/:id
cctvRouter.patch('/cctv/cameras/:id', async (req: AuthedRequest, res: Response) => {
  const parsed = saveCameraSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid camera details.',
    });
  }

  try {
    const tenantId = req.auth!.tenantId;
    const cameraId = req.params.id;
    const existingRow = await getTenantCameraRow(tenantId, cameraId);
    if (!existingRow) {
      return res.status(404).json({ error: 'Camera not found.' });
    }

    const { rawUrl, username, password } = buildResolvedStreamUrl(parsed.data, existingRow);
    const safety = await validateSafeStreamTarget(rawUrl);
    if (!safety.ok) {
      return res.status(400).json({ error: safety.error || 'Invalid camera URL.' });
    }

    stopCameraStream(tenantId, cameraId);

    const probe = await probeRealStream(rawUrl, {
      capturePreview: false,
      isPrivateLan: safety.isPrivateLan,
      timeoutMs: 6500,
    });

    const maskedUrl = maskRtspCredentials(rawUrl);
    const encryptedUrl = encryptSecret(rawUrl);
    const encryptedPassword =
      parsed.data.connectionMode === 'standard'
        ? parsed.data.password && parsed.data.password.length > 0
          ? encryptSecret(password)
          : parsed.data.keepExistingPassword
            ? existingRow.encrypted_password
            : ''
        : '';
    const hasPassword =
      Boolean(encryptedPassword) || /^(?:rtsps?|https?):\/\/[^:@/\s]+:[^@/\s]+@/i.test(rawUrl);
    const directHlsUrl = safety.streamKind === 'hls' ? rawUrl : '';

    const result = await db.execute(sql`
      UPDATE cctv_cameras
      SET
        name = ${parsed.data.name},
        brand = ${parsed.data.brand},
        connection_mode = ${parsed.data.connectionMode},
        stream_kind = ${safety.streamKind},
        host = ${safety.host},
        port = ${parsed.data.port},
        channel = ${parsed.data.channel},
        username = ${username},
        encrypted_password = ${encryptedPassword},
        has_password = ${hasPassword},
        encrypted_rtsp_url = ${encryptedUrl},
        rtsp_url_masked = ${maskedUrl},
        direct_hls_url = ${directHlsUrl},
        assigned_zones = ${JSON.stringify(parsed.data.assignedZones)}::jsonb,
        supports_audio = ${parsed.data.supportsAudio},
        status = ${probe.status},
        resolution_label = ${probe.resolutionLabel || ''},
        fps = ${probe.fps || 0},
        last_error = ${probe.ok ? '' : probe.message},
        is_private_lan = ${safety.isPrivateLan},
        last_checked_at = NOW(),
        updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND id = ${cameraId}
      RETURNING *
    `);
    const rows = (result.rows || []) as unknown as CctvDbRow[];
    return res.json(serializeCameraRow(rows[0]));
  } catch (err) {
    console.error('Failed to update CCTV camera:', err);
    return res.status(500).json({ error: 'Unable to update CCTV camera.' });
  }
});

// DELETE /api/cctv/cameras/:id
cctvRouter.delete('/cctv/cameras/:id', async (req: AuthedRequest, res: Response) => {
  try {
    const tenantId = req.auth!.tenantId;
    const cameraId = req.params.id;
    stopCameraStream(tenantId, cameraId);
    await ensureCctvTable();
    const result = await db.execute(sql`
      DELETE FROM cctv_cameras
      WHERE tenant_id = ${tenantId} AND id = ${cameraId}
      RETURNING id
    `);
    if (!result.rows || result.rows.length === 0) {
      return res.status(404).json({ error: 'Camera not found.' });
    }
    return res.json({ ok: true, id: cameraId });
  } catch (err) {
    console.error('Failed to delete CCTV camera:', err);
    return res.status(500).json({ error: 'Unable to delete CCTV camera.' });
  }
});

// POST /api/cctv/cameras/:id/probe — REAL reachability check
cctvRouter.post('/cctv/cameras/:id/probe', async (req: AuthedRequest, res: Response) => {
  try {
    const tenantId = req.auth!.tenantId;
    const cameraId = req.params.id;
    const row = await getTenantCameraRow(tenantId, cameraId);
    if (!row) {
      return res.status(404).json({ error: 'Camera not found.' });
    }
    const sourceUrl = decryptSecret(row.encrypted_rtsp_url);
    if (!sourceUrl) {
      return res.status(400).json({ error: 'Camera stream URL could not be decrypted. Please re-save credentials.' });
    }

    const safety = await validateSafeStreamTarget(sourceUrl);
    if (!safety.ok) {
      await db.execute(sql`
        UPDATE cctv_cameras
        SET status = 'offline', last_error = ${safety.error || 'Invalid stream URL.'}, last_checked_at = NOW(), updated_at = NOW()
        WHERE tenant_id = ${tenantId} AND id = ${cameraId}
      `);
      const updated = await getTenantCameraRow(tenantId, cameraId);
      return res.json(serializeCameraRow(updated!));
    }

    const probe = await probeRealStream(sourceUrl, {
      capturePreview: false,
      isPrivateLan: safety.isPrivateLan,
      timeoutMs: 8000,
    });

    await db.execute(sql`
      UPDATE cctv_cameras
      SET
        status = ${probe.status},
        resolution_label = ${probe.resolutionLabel || row.resolution_label || ''},
        fps = ${probe.fps || row.fps || 0},
        last_error = ${probe.ok ? '' : probe.message},
        last_checked_at = NOW(),
        updated_at = NOW()
      WHERE tenant_id = ${tenantId} AND id = ${cameraId}
    `);

    const updated = await getTenantCameraRow(tenantId, cameraId);
    return res.json(serializeCameraRow(updated!));
  } catch (err) {
    console.error('Failed to probe CCTV camera:', err);
    return res.status(500).json({ error: 'Unable to test camera connection.' });
  }
});

// GET /api/cctv/cameras/:id/snapshot — REAL live JPEG frame from camera
cctvRouter.get('/cctv/cameras/:id/snapshot', async (req: AuthedRequest, res: Response) => {
  try {
    const tenantId = req.auth!.tenantId;
    const row = await getTenantCameraRow(tenantId, req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Camera not found.' });
    }
    const sourceUrl = decryptSecret(row.encrypted_rtsp_url);
    if (!sourceUrl) {
      return res.status(400).json({ error: 'Camera stream credentials unavailable.' });
    }
    const safety = await validateSafeStreamTarget(sourceUrl);
    if (!safety.ok) {
      return res.status(400).json({ error: safety.error || 'Invalid stream URL.' });
    }

    const snap = await captureRealSnapshotBuffer(sourceUrl, 10_000);
    if (!snap.ok || !snap.buffer) {
      await db.execute(sql`
        UPDATE cctv_cameras
        SET status = 'offline', last_error = ${snap.error || 'Snapshot failed'}, last_checked_at = NOW()
        WHERE tenant_id = ${tenantId} AND id = ${row.id}
      `);
      return res.status(502).json({ error: snap.error || 'Camera did not return a frame.' });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(snap.buffer);
  } catch (err) {
    console.error('CCTV snapshot error:', err);
    return res.status(500).json({ error: 'Failed to capture camera frame.' });
  }
});

// GET /api/cctv/cameras/:id/stream.m3u8 — REAL HLS live playlist via ffmpeg
cctvRouter.get('/cctv/cameras/:id/stream.m3u8', async (req: AuthedRequest, res: Response) => {
  try {
    const tenantId = req.auth!.tenantId;
    const row = await getTenantCameraRow(tenantId, req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Camera not found.' });
    }
    const sourceUrl = decryptSecret(row.encrypted_rtsp_url);
    if (!sourceUrl) {
      return res.status(400).json({ error: 'Camera credentials unavailable. Please re-edit camera.' });
    }
    const safety = await validateSafeStreamTarget(sourceUrl);
    if (!safety.ok) {
      return res.status(400).json({ error: safety.error || 'Invalid stream target.' });
    }

    const hls = await ensureHlsStreamSession({
      tenantId,
      cameraId: row.id,
      sourceUrl,
      supportsAudio: Boolean(row.supports_audio),
    });

    if (!hls.ok || !hls.playlistPath) {
      await db.execute(sql`
        UPDATE cctv_cameras
        SET status = 'offline', last_error = ${hls.error || 'Unable to start live stream.'}, last_checked_at = NOW()
        WHERE tenant_id = ${tenantId} AND id = ${row.id}
      `);
      return res.status(502).json({ error: hls.error || 'Unable to start live stream.' });
    }

    await db.execute(sql`
      UPDATE cctv_cameras
      SET status = 'online', last_error = '', last_checked_at = NOW()
      WHERE tenant_id = ${tenantId} AND id = ${row.id}
    `);

    const playlist = await fsp.readFile(hls.playlistPath, 'utf8');
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(playlist);
  } catch (err) {
    console.error('CCTV HLS playlist error:', err);
    return res.status(502).json({ error: 'Failed to serve live camera stream.' });
  }
});

// GET /api/cctv/cameras/:id/segments/:filename — REAL HLS MPEG-TS chunk
cctvRouter.get('/cctv/cameras/:id/segments/:filename', async (req: AuthedRequest, res: Response) => {
  try {
    const tenantId = req.auth!.tenantId;
    const filePath = resolveSafeSegmentPath(tenantId, req.params.id, req.params.filename);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', 'video/MP2T');
    res.setHeader('Cache-Control', 'no-store');
    return res.sendFile(filePath);
  } catch {
    return res.status(404).end();
  }
});
