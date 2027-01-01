import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Film,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Wifi,
  X,
} from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect } from '../ui/CustomSelect';
import { apiFetch } from '../../lib/api';
import {
  CCTV_BRANDS,
  buildRtspUrl,
  extractHostFromStreamUrl,
  getBrandDefinition,
  isPrivateLanHost,
  isValidHostOrIp,
  isValidStreamUrl,
  maskRtspCredentials,
} from '../../lib/cctv';
import { DEMO_CCTV_SCENES, getDemoSceneById } from '../../lib/cctvDemo';
import type {
  CctvBrandId,
  CctvCamera,
  CctvCameraFormPayload,
  CctvConnectionMode,
  CctvConnectionTestResult,
  CctvZoneOption,
} from '../../types/cctv';

interface ConnectCctvModalProps {
  open: boolean;
  onClose: () => void;
  editingCamera: CctvCamera | null;
  zoneOptions: CctvZoneOption[];
  saving: boolean;
  onSave: (payload: CctvCameraFormPayload) => Promise<void>;
}

const inputBaseClass =
  'w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-600/20 transition-colors';

const labelBaseClass = 'block text-xs font-semibold text-stone-700 dark:text-stone-200 mb-1.5';

export function ConnectCctvModal({
  open,
  onClose,
  editingCamera,
  zoneOptions,
  saving,
  onSave,
}: ConnectCctvModalProps) {
  const isEditing = Boolean(editingCamera);

  const [name, setName] = useState('');
  const [brand, setBrand] = useState<CctvBrandId>('hikvision');
  const [connectionMode, setConnectionMode] = useState<CctvConnectionMode>('standard');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('554');
  const [channel, setChannel] = useState('1');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [directRtspUrl, setDirectRtspUrl] = useState('');
  const [assignedZones, setAssignedZones] = useState<string[]>([]);
  const [supportsAudio, setSupportsAudio] = useState(true);
  const [demoSceneId, setDemoSceneId] = useState<string>(DEMO_CCTV_SCENES[0].id);

  const [zoneMenuOpen, setZoneMenuOpen] = useState(false);
  const [zoneSearch, setZoneSearch] = useState('');
  const zoneDropdownRef = useRef<HTMLDivElement | null>(null);

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<CctvConnectionTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setTestResult(null);
    setTesting(false);
    setShowPassword(false);
    setCopiedUrl(false);
    setZoneMenuOpen(false);
    setZoneSearch('');

    if (editingCamera) {
      setName(editingCamera.name);
      setBrand(editingCamera.brand);
      setConnectionMode(editingCamera.connectionMode);
      setHost(editingCamera.host || '');
      setPort(String(editingCamera.port || 554));
      setChannel(String(editingCamera.channel || 1));
      setUsername(editingCamera.username || 'admin');
      setPassword('');
      setDirectRtspUrl(
        editingCamera.connectionMode === 'advanced'
          ? editingCamera.streamKind === 'hls'
            ? editingCamera.hlsUrl
            : editingCamera.rtspUrl
          : ''
      );
      setAssignedZones([...editingCamera.assignedZones]);
      setSupportsAudio(editingCamera.supportsAudio);
      setDemoSceneId(editingCamera.demoSceneId || DEMO_CCTV_SCENES[0].id);
    } else {
      setName('');
      setBrand('hikvision');
      setConnectionMode('demo');
      setHost('192.168.1.107');
      setPort('554');
      setChannel('7');
      setUsername('admin');
      setPassword('');
      setDirectRtspUrl('');
      setAssignedZones([]);
      setSupportsAudio(true);
      setDemoSceneId(DEMO_CCTV_SCENES[0].id);
    }
  }, [open, editingCamera]);

  useEffect(() => {
    if (!zoneMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (zoneDropdownRef.current && !zoneDropdownRef.current.contains(event.target as Node)) {
        setZoneMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [zoneMenuOpen]);

  const brandDef = useMemo(() => getBrandDefinition(brand), [brand]);

  const generatedRtspUrl = useMemo(() => {
    if (!host.trim()) return '';
    return buildRtspUrl({
      brand,
      host,
      port: Number(port) || brandDef.defaultPort,
      channel: Number(channel) || 1,
      username,
      password: password || (editingCamera?.hasPassword ? '••••••' : ''),
    });
  }, [brand, brandDef.defaultPort, channel, editingCamera?.hasPassword, host, password, port]);

  const previewMaskedRtsp = useMemo(() => {
    const raw = connectionMode === 'standard' ? generatedRtspUrl : directRtspUrl.trim();
    return maskRtspCredentials(raw);
  }, [connectionMode, directRtspUrl, generatedRtspUrl]);

  const targetHostForLanCheck = useMemo(() => {
    return connectionMode === 'standard'
      ? host.trim()
      : extractHostFromStreamUrl(directRtspUrl);
  }, [connectionMode, directRtspUrl, host]);

  const showPrivateLanWarning = useMemo(
    () =>
      connectionMode !== 'demo' &&
      Boolean(targetHostForLanCheck && isPrivateLanHost(targetHostForLanCheck)),
    [connectionMode, targetHostForLanCheck]
  );

  const filteredZones = useMemo(() => {
    const q = zoneSearch.trim().toLowerCase();
    if (!q) return zoneOptions;
    return zoneOptions.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.category.toLowerCase().includes(q)
    );
  }, [zoneOptions, zoneSearch]);

  const groupedZones = useMemo(() => {
    const zones = filteredZones.filter((z) => z.category === 'zone');
    const tables = filteredZones.filter((z) => z.category === 'table');
    return { zones, tables };
  }, [filteredZones]);

  const toggleZone = (label: string) => {
    setAssignedZones((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handleBrandChange = (nextBrand: string) => {
    const typed = nextBrand as CctvBrandId;
    const def = getBrandDefinition(typed);
    setBrand(typed);
    setSupportsAudio(def.supportsAudio);
    if (!isEditing) {
      setPort(String(def.defaultPort));
      if (!username.trim()) setUsername(def.defaultUsername);
    }
    setTestResult(null);
  };

  const validateFields = (requireName: boolean): string | null => {
    if (requireName && !name.trim()) {
      return 'Enter a camera name (for example, "Main Dining Hall" or "Kitchen").';
    }

    if (connectionMode === 'demo') {
      return null;
    }

    if (connectionMode === 'standard') {
      if (!host.trim()) {
        return 'Enter the camera public IP address, DDNS hostname, or IP.';
      }
      if (!isValidHostOrIp(host)) {
        return 'Enter a valid IPv4 address or hostname.';
      }
      const numericPort = Number(port);
      if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
        return 'Port must be a number between 1 and 65535 (default 554).';
      }
      const numericChannel = Number(channel);
      if (!Number.isInteger(numericChannel) || numericChannel < 1 || numericChannel > 128) {
        return 'Channel number must be between 1 and 128.';
      }
    } else {
      if (!directRtspUrl.trim()) {
        return 'Paste a direct RTSP URL or public HLS (.m3u8) stream link.';
      }
      if (!isValidStreamUrl(directRtspUrl)) {
        return 'Enter a valid rtsp:// / rtsps:// URL or an http(s):// .m3u8 HLS stream URL.';
      }
    }

    return null;
  };

  const buildPayload = (): CctvCameraFormPayload => ({
    id: editingCamera?.id,
    name: name.trim(),
    brand,
    connectionMode,
    host: host.trim() || (connectionMode === 'demo' ? '192.168.1.107' : ''),
    port: Number(port) || brandDef.defaultPort,
    channel: Number(channel) || 1,
    username: username.trim(),
    password: password || undefined,
    keepExistingPassword: Boolean(isEditing && editingCamera?.hasPassword && !password),
    directRtspUrl: directRtspUrl.trim(),
    assignedZones,
    supportsAudio,
    isDemo: connectionMode === 'demo',
    demoSceneId: connectionMode === 'demo' ? demoSceneId : undefined,
  });

  const handleTestConnection = async () => {
    const err = validateFields(false);
    if (err) {
      setFormError(err);
      setTestResult({
        ok: false,
        status: 'offline',
        message: err,
        resolvedRtspUrl: previewMaskedRtsp,
      });
      return;
    }

    setFormError(null);
    setTesting(true);
    setTestResult(null);

    if (connectionMode === 'demo') {
      const scene = getDemoSceneById(demoSceneId);
      window.setTimeout(() => {
        setTestResult({
          ok: true,
          status: 'online',
          message: `Demo feed "${scene.label}" is ready for live preview with animated OSD clock, snapshot capture, and PTZ zoom.`,
          snapshotDataUrl: scene.imageUrl,
          resolvedRtspUrl: previewMaskedRtsp,
          streamKind: 'demo',
          resolutionLabel: scene.resolutionLabel,
          fps: scene.fps,
          supportsAudio,
          latencyMs: 18,
        });
        setTesting(false);
      }, 650);
      return;
    }

    try {
      const result = await apiFetch<CctvConnectionTestResult>('/api/cctv/test-connection', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setTestResult(result);
    } catch (testErr) {
      setTestResult({
        ok: false,
        status: 'offline',
        message:
          testErr instanceof Error
            ? testErr.message
            : 'Unable to reach the camera stream from the server.',
        resolvedRtspUrl: previewMaskedRtsp,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopyPreviewUrl = async () => {
    if (!previewMaskedRtsp) return;
    try {
      await navigator.clipboard.writeText(previewMaskedRtsp);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const err = validateFields(true);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    try {
      await onSave(buildPayload());
    } catch (saveErr) {
      setFormError(saveErr instanceof Error ? saveErr.message : 'Unable to save camera.');
    }
  };

  const brandOptions = useMemo(
    () =>
      CCTV_BRANDS.map((b) => ({
        value: b.id,
        label: b.label,
        description: b.subStreamHint,
      })),
    []
  );

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit CCTV Camera' : 'Connect CCTV Camera'}
      subtitle={
        isEditing
          ? 'Update camera footage, name, connection details, or linked floor zones.'
          : 'Add realistic demo footage to preview all controls, or connect a real RTSP / HLS camera.'
      }
      maxWidth="max-w-2xl"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || saving}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 text-xs sm:text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin text-amber-700 dark:text-amber-400" />
            ) : (
              <Wifi className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            )}
            <span>{testing ? 'Probing Live Stream...' : 'Test Connection'}</span>
          </button>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 rounded-lg text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={saving || testing}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shadow-[0_1px_2px_rgba(120,53,15,0.28)]"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Camera'}</span>
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {formError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {/* Name & Brand */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cctv-name" className={labelBaseClass}>
              Camera Name <span className="text-red-600">*</span>
            </label>
            <input
              id="cctv-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g. Main Dining Hall, Kitchen, Cash Counter"
              className={inputBaseClass}
              autoFocus={!isEditing}
            />
          </div>

          <div>
            <label htmlFor="cctv-brand" className={labelBaseClass}>
              Camera / DVR Brand
            </label>
            <CustomSelect
              id="cctv-brand"
              value={brand}
              onChange={handleBrandChange}
              options={brandOptions}
              ariaLabel="Camera or DVR Brand"
            />
          </div>
        </div>

        {/* Connection Type Toggle */}
        <div>
          <span className={labelBaseClass}>Feed Source</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900/80 border border-stone-200/80 dark:border-stone-800">
            <button
              type="button"
              onClick={() => {
                setConnectionMode('demo');
                setFormError(null);
                setTestResult(null);
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                connectionMode === 'demo'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>Demo Footage</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConnectionMode('standard');
                setFormError(null);
                setTestResult(null);
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                connectionMode === 'standard'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Standard RTSP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConnectionMode('advanced');
                setFormError(null);
                setTestResult(null);
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                connectionMode === 'advanced'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Direct RTSP / HLS</span>
            </button>
          </div>
        </div>

        {/* Mode-specific Fields */}
        {connectionMode === 'demo' ? (
          <div className="space-y-4">
            <div>
              <span className={labelBaseClass}>Choose Camera Angle / Footage Scene</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {DEMO_CCTV_SCENES.map((scene) => {
                  const selected = demoSceneId === scene.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => {
                        setDemoSceneId(scene.id);
                        setTestResult(null);
                        if (!isEditing && !name.trim()) {
                          setName(scene.label);
                        }
                        if (!isEditing && assignedZones.length === 0) {
                          setAssignedZones([...scene.defaultZones]);
                        }
                      }}
                      className={`group relative rounded-xl overflow-hidden border text-left transition-all ${
                        selected
                          ? 'border-amber-600 ring-2 ring-amber-600/30'
                          : 'border-stone-200 dark:border-stone-700 hover:border-stone-300 dark:hover:border-stone-600'
                      }`}
                    >
                      <div className="relative aspect-video bg-stone-950">
                        <img
                          src={scene.imageUrl}
                          alt={scene.label}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent" />
                        <span className="absolute left-2 bottom-1.5 text-[11px] font-semibold text-white truncate right-2">
                          {scene.shortLabel}
                        </span>
                        {selected && (
                          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center shadow">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-6">
                <label htmlFor="cctv-demo-host" className={labelBaseClass}>
                  Display IP Address
                </label>
                <input
                  id="cctv-demo-host"
                  type="text"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="192.168.1.107"
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="cctv-demo-port" className={labelBaseClass}>
                  Port
                </label>
                <input
                  id="cctv-demo-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="cctv-demo-channel" className={labelBaseClass}>
                  Channel
                </label>
                <input
                  id="cctv-demo-channel"
                  type="number"
                  min={1}
                  max={128}
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>
            </div>
          </div>
        ) : connectionMode === 'standard' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-6">
                <label htmlFor="cctv-host" className={labelBaseClass}>
                  Public IP / DDNS / Host <span className="text-red-600">*</span>
                </label>
                <input
                  id="cctv-host"
                  type="text"
                  value={host}
                  onChange={(e) => {
                    setHost(e.target.value);
                    setTestResult(null);
                    if (formError) setFormError(null);
                  }}
                  placeholder="cam.yourrestaurant.com or public IP"
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="cctv-port" className={labelBaseClass}>
                  Port
                </label>
                <input
                  id="cctv-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    setPort(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="554"
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="cctv-channel" className={labelBaseClass}>
                  Channel
                </label>
                <input
                  id="cctv-channel"
                  type="number"
                  min={1}
                  max={128}
                  value={channel}
                  onChange={(e) => {
                    setChannel(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="1"
                  className={`${inputBaseClass} font-mono-num`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="cctv-username" className={labelBaseClass}>
                  Username
                </label>
                <input
                  id="cctv-username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="admin"
                  autoComplete="off"
                  className={inputBaseClass}
                />
              </div>

              <div>
                <label htmlFor="cctv-password" className={labelBaseClass}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="cctv-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder={
                      isEditing && editingCamera?.hasPassword
                        ? 'Leave blank to keep saved password'
                        : 'Camera / DVR password'
                    }
                    autoComplete="new-password"
                    className={`${inputBaseClass} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Auto-generated RTSP Sub-Stream URL Preview */}
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  Auto-generated Sub-Stream URL · {brandDef.label}
                </span>
                {previewMaskedRtsp && (
                  <button
                    type="button"
                    onClick={() => void handleCopyPreviewUrl()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
                  >
                    {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
              <p className="font-mono text-xs text-stone-700 dark:text-stone-300 break-all leading-relaxed">
                {previewMaskedRtsp || 'Enter host / public IP above to generate the sub-stream RTSP URL.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <label htmlFor="cctv-direct-rtsp" className={labelBaseClass}>
              Direct RTSP or HLS (.m3u8) URL <span className="text-red-600">*</span>
            </label>
            <input
              id="cctv-direct-rtsp"
              type="text"
              value={directRtspUrl}
              onChange={(e) => {
                setDirectRtspUrl(e.target.value);
                setTestResult(null);
                if (formError) setFormError(null);
              }}
              placeholder="rtsp://user:pass@public-ip:554/stream2  or  https://.../stream.m3u8"
              className={`${inputBaseClass} font-mono text-xs sm:text-sm`}
            />
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Accepts real <span className="font-mono">rtsp://</span> / <span className="font-mono">rtsps://</span> streams (converted to live HLS on the server) or direct public <span className="font-mono">https://...m3u8</span> HLS streams. Credentials are encrypted server-side.
            </p>
          </div>
        )}

        {/* Honest Cloud-vs-LAN reachability note */}
        {showPrivateLanWarning && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
            <p className="leading-relaxed">
              <strong>{targetHostForLanCheck}</strong> is a private local Wi-Fi/LAN address.
              A cloud-hosted RestoCraft server cannot reach inside your router directly — forward
              your RTSP port to a public IP/DDNS domain (or provide an HTTPS <span className="font-mono">.m3u8</span> relay URL) so live footage loads.
            </p>
          </div>
        )}

        {/* Assign to Tables / Zones Multi-Select */}
        <div ref={zoneDropdownRef} className="relative">
          <label className={labelBaseClass}>Assign to Tables / Zones</label>

          {assignedZones.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {assignedZones.map((zone) => (
                <span
                  key={zone}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/70"
                >
                  <span>{zone}</span>
                  <button
                    type="button"
                    onClick={() => toggleZone(zone)}
                    aria-label={`Remove ${zone}`}
                    className="p-0.5 rounded hover:bg-amber-200/70 dark:hover:bg-amber-900/60 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setZoneMenuOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm text-left hover:border-stone-300 dark:hover:border-stone-600 transition-colors"
          >
            <span className={assignedZones.length > 0 ? 'text-stone-800 dark:text-stone-100' : 'text-stone-400 dark:text-stone-500'}>
              {assignedZones.length > 0
                ? `${assignedZones.length} area${assignedZones.length === 1 ? '' : 's'} linked — click to edit`
                : 'Select tables or zones to link (optional)'}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${zoneMenuOpen ? 'rotate-180 text-amber-700 dark:text-amber-400' : ''}`}
            />
          </button>

          {zoneMenuOpen && (
            <div className="mt-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] shadow-lg overflow-hidden z-20">
              <div className="p-2 border-b border-stone-100 dark:border-stone-800">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={zoneSearch}
                    onChange={(e) => setZoneSearch(e.target.value)}
                    placeholder="Search zones or tables..."
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 pl-8 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto p-1.5 space-y-2">
                {groupedZones.zones.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold text-stone-400 dark:text-stone-500">
                      Restaurant Zones
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                      {groupedZones.zones.map((opt) => {
                        const checked = assignedZones.includes(opt.label);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleZone(opt.label)}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                              checked
                                ? 'bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200 font-semibold'
                                : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                            }`}
                          >
                            <span className="truncate">{opt.label}</span>
                            {checked && <Check className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {groupedZones.tables.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold text-stone-400 dark:text-stone-500">
                      Dining Tables
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-0.5">
                      {groupedZones.tables.map((opt) => {
                        const checked = assignedZones.includes(opt.label);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleZone(opt.label)}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors ${
                              checked
                                ? 'bg-amber-50 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200 font-semibold'
                                : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                            }`}
                          >
                            <span className="truncate">{opt.label}</span>
                            {checked && <Check className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filteredZones.length === 0 && (
                  <div className="py-4 text-center text-xs text-stone-400">
                    No matching zones or tables
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Audio Support Toggle */}
        <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
              Enable camera audio stream
            </div>
            <div className="text-xs text-stone-500 dark:text-stone-400">
              Allows Mute / Unmute control when the connected camera includes a microphone.
            </div>
          </div>
          <input
            type="checkbox"
            checked={supportsAudio}
            onChange={(e) => setSupportsAudio(e.target.checked)}
            className="w-4 h-4 rounded border-stone-300 text-amber-700 focus:ring-amber-600/40 shrink-0"
          />
        </label>

        {/* Real Connection Probe Feedback */}
        {testing && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 p-4 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-amber-700 dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                {connectionMode === 'demo'
                  ? 'Loading demo camera preview...'
                  : 'Running live ffprobe check on your camera...'}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400 truncate font-mono">
                {previewMaskedRtsp}
              </div>
            </div>
          </div>
        )}

        {!testing && testResult && (
          <div
            className={`rounded-xl border overflow-hidden ${
              testResult.ok
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                : 'border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/25'
            }`}
          >
            {testResult.ok ? (
              <div className={testResult.snapshotDataUrl ? 'grid grid-cols-1 sm:grid-cols-12 gap-0' : 'p-3.5'}>
                {testResult.snapshotDataUrl && (
                  <div className="sm:col-span-5 relative aspect-video bg-stone-950">
                    <img
                      src={testResult.snapshotDataUrl}
                      alt={`Live snapshot from ${name || 'camera'}`}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent" />
                    <span className="absolute left-2.5 bottom-2 text-[11px] font-mono-num text-white/95">
                      {testResult.resolutionLabel || 'Live'}
                      {testResult.fps ? ` · ${testResult.fps}fps` : ''}
                    </span>
                  </div>
                )}
                <div className={`${testResult.snapshotDataUrl ? 'sm:col-span-7 p-3.5' : ''} flex flex-col justify-center gap-1.5`}>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Connected Successfully</span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                    {testResult.message}
                  </p>
                  {typeof testResult.latencyMs === 'number' && (
                    <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                      Probe {testResult.latencyMs}ms
                      {testResult.supportsAudio ? ' · Audio detected' : ' · Video only'}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-3.5 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-red-700 dark:text-red-300">
                    Connection Failed
                  </div>
                  <p className="text-xs text-red-700/90 dark:text-red-300/90 leading-relaxed">
                    {testResult.message}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 dark:text-red-200 hover:underline pt-0.5"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry Test</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </ModalDialog>
  );
}
