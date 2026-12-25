import type { ClientDeviceInfo } from './audit-meta';

interface NavigatorUADataBrand {
  brand: string;
  version: string;
}

interface NavigatorUADataValues {
  architecture?: string;
  bitness?: string;
  fullVersionList?: NavigatorUADataBrand[];
  mobile?: boolean;
  model?: string;
  platform?: string;
  platformVersion?: string;
  brands?: NavigatorUADataBrand[];
}

interface NavigatorUAData {
  brands?: NavigatorUADataBrand[];
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<NavigatorUADataValues>;
}

interface NetworkInformation {
  effectiveType?: string;
  type?: string;
  downlink?: number;
}

interface ExtendedNavigator extends Navigator {
  userAgentData?: NavigatorUAData;
  deviceMemory?: number;
  connection?: NetworkInformation;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function pickPrimaryBrand(list?: NavigatorUADataBrand[]): string {
  if (!Array.isArray(list) || list.length === 0) return '';
  const preferred = ['Microsoft Edge', 'Brave', 'Opera', 'Samsung Internet', 'Google Chrome', 'Chromium'];
  for (const name of preferred) {
    const found = list.find((b) => b?.brand && b.brand.toLowerCase() === name.toLowerCase());
    if (found) {
      const shortName =
        name === 'Microsoft Edge'
          ? 'Edge'
          : name === 'Google Chrome'
            ? 'Chrome'
            : name;
      const majorMinor = cleanText(found.version, 20).split('.').slice(0, 2).join('.');
      return majorMinor ? `${shortName} ${majorMinor}` : shortName;
    }
  }
  const fallback = list.find((b) => b?.brand && !/not.?a.?brand/i.test(b.brand));
  if (!fallback) return '';
  const ver = cleanText(fallback.version, 20).split('.').slice(0, 2).join('.');
  return ver ? `${cleanText(fallback.brand, 24)} ${ver}` : cleanText(fallback.brand, 24);
}

function resolvePlatformVersion(platform: string, rawVersion: string): string {
  const p = platform.trim();
  const v = rawVersion.trim();
  if (!p) return '';
  if (!v) return p;
  if (p.toLowerCase() === 'windows') {
    const major = Number.parseInt(v.split('.')[0] || '0', 10);
    if (major >= 13) return 'Windows 11';
    if (major >= 1) return 'Windows 10';
    return 'Windows';
  }
  const parts = v.split('.').filter(Boolean);
  const shortVer = parts.length >= 2 && parts[1] !== '0' ? `${parts[0]}.${parts[1]}` : parts[0];
  return shortVer ? `${p} ${shortVer}` : p;
}

function parseUaFallback(ua: string): { model: string; os: string; browser: string; type: string } {
  const lower = ua.toLowerCase();

  let browser = '';
  const edge = ua.match(/EdgA?\/([\d.]+)/i);
  const opr = ua.match(/OPR\/([\d.]+)/i);
  const samsung = ua.match(/SamsungBrowser\/([\d.]+)/i);
  const firefox = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i);
  const chrome = ua.match(/(?:Chrome|CriOS)\/([\d.]+)/i);
  const safari = ua.match(/Version\/([\d.]+).*Safari\//i);

  if (edge) browser = `Edge ${edge[1].split('.').slice(0, 2).join('.')}`;
  else if (opr) browser = `Opera ${opr[1].split('.').slice(0, 2).join('.')}`;
  else if (samsung) browser = `Samsung Internet ${samsung[1].split('.').slice(0, 2).join('.')}`;
  else if (firefox) browser = `Firefox ${firefox[1].split('.').slice(0, 2).join('.')}`;
  else if (chrome) browser = `Chrome ${chrome[1].split('.').slice(0, 2).join('.')}`;
  else if (safari) browser = `Safari ${safari[1].split('.').slice(0, 2).join('.')}`;

  let model = '';
  let os = '';
  let type = 'Desktop';

  if (lower.includes('iphone')) {
    model = 'iPhone';
    type = 'Mobile';
    const m = ua.match(/OS ([\d_]+) like Mac OS X/i);
    os = m ? `iOS ${m[1].replace(/_/g, '.').split('.').slice(0, 2).join('.')}` : 'iOS';
  } else if (lower.includes('ipad')) {
    model = 'iPad';
    type = 'Tablet';
    const m = ua.match(/OS ([\d_]+) like Mac OS X/i);
    os = m ? `iPadOS ${m[1].replace(/_/g, '.').split('.').slice(0, 2).join('.')}` : 'iPadOS';
  } else if (lower.includes('android')) {
    type = lower.includes('mobile') ? 'Mobile' : 'Tablet';
    const verMatch = ua.match(/Android ([\d.]+)/i);
    os = verMatch ? `Android ${verMatch[1]}` : 'Android';
    const modelMatch = ua.match(/Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i);
    const candidate = modelMatch ? modelMatch[1].trim() : '';
    // Ignore Chrome User-Agent Reduction frozen placeholder "K"
    if (candidate && candidate.toUpperCase() !== 'K' && candidate.length > 1) {
      model = cleanText(candidate.replace(/^wv\b/i, '').trim(), 48);
    }
  } else if (lower.includes('windows nt')) {
    const m = ua.match(/Windows NT ([\d.]+)/i);
    os = m?.[1] === '10.0' ? 'Windows 10/11' : m?.[1] ? `Windows ${m[1]}` : 'Windows';
    model = 'Windows PC';
  } else if (lower.includes('mac os x')) {
    const m = ua.match(/Mac OS X ([\d_]+)/i);
    os = m ? `macOS ${m[1].replace(/_/g, '.').split('.').slice(0, 2).join('.')}` : 'macOS';
    model = 'Mac';
  } else if (lower.includes('cros')) {
    os = 'ChromeOS';
    model = 'Chromebook';
  } else if (lower.includes('linux')) {
    os = 'Linux';
    model = 'Linux PC';
  }

  return { model, os, browser, type };
}

function collectStaticSnapshot(): Partial<ClientDeviceInfo> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return {};
  const nav = navigator as ExtendedNavigator;
  const info: Partial<ClientDeviceInfo> = {};

  if (window.screen?.width && window.screen?.height) {
    const dpr = window.devicePixelRatio && window.devicePixelRatio > 0 ? Math.round(window.devicePixelRatio * 100) / 100 : 1;
    info.screen = dpr > 1 ? `${window.screen.width}×${window.screen.height} (${dpr}x)` : `${window.screen.width}×${window.screen.height}`;
  }
  if (window.innerWidth && window.innerHeight) {
    info.viewport = `${window.innerWidth}×${window.innerHeight}`;
  }
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 256) {
    info.cores = Math.round(nav.hardwareConcurrency);
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 1024) {
    info.memoryGb = Math.round(nav.deviceMemory * 10) / 10;
  }
  const conn = nav.connection;
  if (conn) {
    const connParts: string[] = [];
    if (conn.type && conn.type !== 'unknown') connParts.push(cleanText(conn.type, 16).toUpperCase());
    if (conn.effectiveType) connParts.push(cleanText(conn.effectiveType, 12).toUpperCase());
    if (typeof conn.downlink === 'number' && conn.downlink > 0) {
      connParts.push(`${Math.round(conn.downlink * 10) / 10} Mbps`);
    }
    if (connParts.length > 0) {
      info.network = Array.from(new Set(connParts)).join(' · ').slice(0, 40);
    }
  }
  if (nav.language) {
    info.lang = cleanText(nav.language, 20);
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) info.tz = cleanText(tz, 48);
  } catch {
    // ignore
  }
  try {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((nav as unknown as { standalone?: boolean }).standalone);
    info.mode = isStandalone ? 'Installed App' : 'Browser Tab';
  } catch {
    info.mode = 'Browser Tab';
  }
  info.touch = typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints > 0 : false;
  return info;
}

function encodeBase64Url(json: string): string {
  try {
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

let cachedInfo: ClientDeviceInfo | null = null;
let resolvePromise: Promise<ClientDeviceInfo | null> | null = null;

function buildFallbackDeviceInfo(): ClientDeviceInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const fallback = parseUaFallback(ua);
  return {
    ...collectStaticSnapshot(),
    ...(fallback.model ? { model: fallback.model } : {}),
    ...(fallback.os ? { os: fallback.os } : {}),
    ...(fallback.browser ? { browser: fallback.browser } : {}),
    type: fallback.type,
  };
}

async function resolveDeviceInfoAsync(): Promise<ClientDeviceInfo | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  const nav = navigator as ExtendedNavigator;
  const base = buildFallbackDeviceInfo();

  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const hev = await nav.userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'architecture',
        'bitness',
        'fullVersionList',
        'mobile',
      ]);

      const rawModel = cleanText(hev.model, 48);
      if (rawModel && rawModel.toUpperCase() !== 'K') {
        base.model = rawModel;
      }

      const rawPlatform = cleanText(hev.platform || nav.userAgentData.platform || '', 24);
      const rawPlatformVer = cleanText(hev.platformVersion || '', 20);
      if (rawPlatform) {
        base.os = resolvePlatformVersion(rawPlatform, rawPlatformVer);
      }

      const brandStr = pickPrimaryBrand(hev.fullVersionList || hev.brands || nav.userAgentData.brands);
      if (brandStr) {
        base.browser = brandStr;
      }

      const rawArch = cleanText(hev.architecture || '', 16);
      const rawBit = cleanText(hev.bitness || '', 8);
      if (rawArch) {
        base.arch = rawBit && rawBit !== '64' ? `${rawArch} (${rawBit}-bit)` : rawArch === 'arm' && rawBit === '64' ? 'arm64' : rawArch;
      }

      if (typeof hev.mobile === 'boolean') {
        if (hev.mobile) {
          base.type = 'Mobile';
        } else if (window.screen?.width && window.screen.width <= 1024 && (nav.maxTouchPoints || 0) > 1 && /android|ipad/i.test(navigator.userAgent)) {
          base.type = 'Tablet';
        } else if (!base.type || base.type === 'Mobile') {
          base.type = 'Desktop';
        }
      }
    } catch {
      // Fall back to static UA parsing silently
    }
  }

  // Fallback friendly device label when model is still empty on desktop
  if (!base.model && base.os) {
    if (base.os.startsWith('Windows')) base.model = 'Windows PC';
    else if (base.os.startsWith('macOS')) base.model = 'Mac';
    else if (base.os.startsWith('ChromeOS')) base.model = 'Chromebook';
    else if (base.os.startsWith('Linux')) base.model = 'Linux PC';
  }

  cachedInfo = base;
  return base;
}

export function warmClientDeviceInfo(): void {
  if (typeof window === 'undefined' || cachedInfo || resolvePromise) return;
  cachedInfo = buildFallbackDeviceInfo();
  resolvePromise = resolveDeviceInfoAsync();
}

function serializeHeader(info: ClientDeviceInfo | null): string {
  if (!info) return '';
  // Refresh dynamic viewport/network subtly without recreating UA profile
  const nav = typeof navigator !== 'undefined' ? (navigator as ExtendedNavigator) : null;
  const conn = nav?.connection;
  const fresh: ClientDeviceInfo = { ...info };
  if (conn?.effectiveType) {
    const parts: string[] = [];
    if (conn.type && conn.type !== 'unknown') parts.push(cleanText(conn.type, 16).toUpperCase());
    parts.push(cleanText(conn.effectiveType, 12).toUpperCase());
    if (typeof conn.downlink === 'number' && conn.downlink > 0) {
      parts.push(`${Math.round(conn.downlink * 10) / 10} Mbps`);
    }
    fresh.network = Array.from(new Set(parts)).join(' · ').slice(0, 40);
  }
  const encoded = encodeBase64Url(JSON.stringify(fresh));
  return encoded.length <= 1150 ? encoded : '';
}

export function getCachedClientDeviceHeader(): string {
  if (typeof window === 'undefined') return '';
  warmClientDeviceInfo();
  return serializeHeader(cachedInfo);
}

export async function getClientDeviceHeaderForMutation(): Promise<string> {
  if (typeof window === 'undefined') return '';
  warmClientDeviceInfo();
  if (resolvePromise) {
    // Wait briefly so the very first mutation captures the real device model from Chrome Client Hints
    await Promise.race([
      resolvePromise,
      new Promise<void>((resolve) => {
        setTimeout(resolve, 90);
      }),
    ]);
  }
  return serializeHeader(cachedInfo);
}

// Persistent anonymous browser/device ID used for real device-level block/suspend enforcement
const DEVICE_ID_STORAGE_KEY = 'rc_device_id';
let memoryDeviceId = '';

function sanitizeDeviceId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 8 ? cleaned : '';
}

function generateDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `dev-${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // fallback below
  }
  const rand = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return `dev-${Date.now().toString(36)}${rand}`.slice(0, 40);
}

export function getOrCreatePersistentDeviceId(): string {
  if (typeof window === 'undefined') return '';
  if (memoryDeviceId) return memoryDeviceId;
  try {
    const existing = sanitizeDeviceId(window.localStorage.getItem(DEVICE_ID_STORAGE_KEY) || '');
    if (existing) {
      memoryDeviceId = existing;
      return existing;
    }
    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    memoryDeviceId = created;
    return created;
  } catch {
    memoryDeviceId = generateDeviceId();
    return memoryDeviceId;
  }
}

export async function getCustomerDeviceHeaders(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const deviceId = getOrCreatePersistentDeviceId();
  if (deviceId) out['x-device-id'] = deviceId;
  const deviceInfo = await getClientDeviceHeaderForMutation();
  if (deviceInfo) out['x-client-device'] = deviceInfo;
  return out;
}

// Kick off non-blocking resolution once on client load
if (typeof window !== 'undefined') {
  warmClientDeviceInfo();
}
