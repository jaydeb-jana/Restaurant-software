import {
  getMobileSocketServerUrl,
  isCapacitorMobile,
  openMobileExternalUrl,
} from './mobile';

export interface DesktopInfo {
  appName: string;
  appVersion: string;
  tauriVersion: string;
  os: string;
  arch: string;
}

export interface SystemPrinterInfo {
  name: string;
  isDefault: boolean;
  status: string;
}

const DESKTOP_SERVER_URL_KEY = 'rasoios_desktop_server_url';
const DESKTOP_SESSION_TOKEN_KEY = 'rasoios_desktop_session_token';
const DEFAULT_DESKTOP_SERVER_URL =
  import.meta.env.VITE_DESKTOP_SERVER_URL || 'http://localhost:3000';

export function getDesktopSessionToken(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(DESKTOP_SESSION_TOKEN_KEY) || '';
}

export function setDesktopSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(DESKTOP_SESSION_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(DESKTOP_SESSION_TOKEN_KEY);
  }
}

let runtimeInstalled = false;

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_DESKTOP_SERVER_URL;
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function getDesktopServerUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_DESKTOP_SERVER_URL;
  const saved = window.localStorage.getItem(DESKTOP_SERVER_URL_KEY);
  return saved ? normalizeServerUrl(saved) : normalizeServerUrl(DEFAULT_DESKTOP_SERVER_URL);
}

export function setDesktopServerUrl(url: string): string {
  const normalized = normalizeServerUrl(url);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DESKTOP_SERVER_URL_KEY, normalized);
  }
  return normalized;
}

export function shouldRewriteDesktopApiUrl(): boolean {
  if (!isTauriDesktop() || typeof window === 'undefined') return false;
  const { protocol, hostname } = window.location;
  return (
    protocol === 'tauri:' ||
    hostname === 'tauri.localhost' ||
    (protocol === 'https:' && hostname === 'tauri.localhost')
  );
}

export function resolveDesktopUrl(input: string): string {
  if (!shouldRewriteDesktopApiUrl()) return input;
  if (
    input.startsWith('/api/') ||
    input === '/api' ||
    input.startsWith('/socket.io') ||
    input.startsWith('/assets/')
  ) {
    return `${getDesktopServerUrl()}${input}`;
  }
  return input;
}

export function getSocketServerUrl(): string | undefined {
  if (shouldRewriteDesktopApiUrl()) return getDesktopServerUrl();
  return getMobileSocketServerUrl();
}

export async function toggleDesktopFullscreen(): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    const isFull = await win.isFullscreen();
    await win.setFullscreen(!isFull);
    return !isFull;
  } catch {
    return false;
  }
}

export async function requestDesktopAttention(critical = false): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('request_window_attention', { critical });
  } catch {
    // ignore in non-desktop or restricted environments
  }
}

export async function notifyDesktop(
  title: string,
  body: string,
  options?: { critical?: boolean }
): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const {
      isPermissionGranted,
      requestPermission,
      sendNotification,
    } = await import('@tauri-apps/plugin-notification');

    let granted = await isPermissionGranted();
    if (!granted) {
      const perm = await requestPermission();
      granted = perm === 'granted';
    }
    if (granted) {
      sendNotification({ title, body });
    }
    await requestDesktopAttention(Boolean(options?.critical));
  } catch {
    // ignore notification failures
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriDesktop()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
      return;
    } catch {
      // fallback to window.open
    }
  }
  if (isCapacitorMobile()) {
    const opened = await openMobileExternalUrl(url);
    if (opened) return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function getDesktopInfo(): Promise<DesktopInfo | null> {
  if (!isTauriDesktop()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<DesktopInfo>('get_desktop_info');
  } catch {
    return null;
  }
}

export async function listSystemPrinters(): Promise<SystemPrinterInfo[]> {
  if (!isTauriDesktop()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<SystemPrinterInfo[]>('list_system_printers');
  } catch {
    return [];
  }
}

let splashClosed = false;

export async function closeDesktopSplashscreen(): Promise<void> {
  if (splashClosed || !isTauriDesktop()) return;
  splashClosed = true;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('close_splashscreen');
  } catch {
    // ignore if splashscreen already closed
  }
}

export async function hideDesktopToTray(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('hide_to_tray');
  } catch {
    // ignore
  }
}

export async function exitDesktopApp(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('exit_desktop_app');
  } catch {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().destroy();
    } catch {
      // ignore
    }
  }
}

export async function getDesktopAutostart(): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('get_autostart_enabled');
  } catch {
    return false;
  }
}

export async function setDesktopAutostart(enabled: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('set_autostart_enabled', { enabled });
  } catch {
    return false;
  }
}

export async function setDesktopHighPerformance(enabled: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('set_high_performance_mode', { enabled });
  } catch {
    return false;
  }
}

export interface DesktopWindowPrefs {
  confirmOnClose: boolean;
  confirmOnMinimize: boolean;
  backgroundSyncTray: boolean;
  highPerformanceMode: boolean;
}

const DESKTOP_WINDOW_PREFS_KEY = 'rasoios_desktop_window_prefs';

export function loadDesktopWindowPrefs(): DesktopWindowPrefs {
  const defaults: DesktopWindowPrefs = {
    confirmOnClose: true,
    confirmOnMinimize: false,
    backgroundSyncTray: true,
    highPerformanceMode: true,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(DESKTOP_WINDOW_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DesktopWindowPrefs>;
    return {
      confirmOnClose: parsed.confirmOnClose ?? defaults.confirmOnClose,
      confirmOnMinimize: parsed.confirmOnMinimize ?? defaults.confirmOnMinimize,
      backgroundSyncTray: parsed.backgroundSyncTray ?? defaults.backgroundSyncTray,
      highPerformanceMode: parsed.highPerformanceMode ?? defaults.highPerformanceMode,
    };
  } catch {
    return defaults;
  }
}

export function saveDesktopWindowPrefs(prefs: DesktopWindowPrefs): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DESKTOP_WINDOW_PREFS_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent('rasoios:desktop-prefs-changed', { detail: prefs }));
}

export function installDesktopRuntime(): void {
  if (runtimeInstalled || typeof window === 'undefined' || !isTauriDesktop()) {
    return;
  }
  runtimeInstalled = true;
  document.documentElement.classList.add('rc-desktop');

  // Apply saved CPU performance priority preference on launch
  const initialPrefs = loadDesktopWindowPrefs();
  void setDesktopHighPerformance(initialPrefs.highPerformanceMode);

  // Block trackpad / Ctrl+wheel pinch-to-zoom so the UI never zooms like a browser
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Disable browser right-click context menu on UI chrome (keep inside text inputs)
  window.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }
    e.preventDefault();
  });

  // Transparently route relative /api/* and /socket.io/* calls to the configured backend
  // when running from the packaged tauri://localhost bundle, and persist desktop session tokens
  // so WebView2 cross-origin cookie restrictions never log the user out.
  if (shouldRewriteDesktopApiUrl()) {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const isApiCall = rawUrl.startsWith('/api/') || rawUrl === '/api';
      const resolvedUrl = typeof input === 'string' ? resolveDesktopUrl(input) : rawUrl;

      let nextInit = init;
      if (isApiCall) {
        const headers = new Headers(
          init?.headers || (input instanceof Request ? input.headers : undefined)
        );
        const storedToken = getDesktopSessionToken();
        if (storedToken && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${storedToken}`);
        }
        nextInit = { ...init, headers };
      }

      const response =
        typeof input === 'string'
          ? await nativeFetch(resolvedUrl, nextInit)
          : input instanceof Request && resolveDesktopUrl(input.url) !== input.url
            ? await nativeFetch(new Request(resolveDesktopUrl(input.url), input), nextInit)
            : await nativeFetch(input, nextInit);

      if (isApiCall) {
        if (rawUrl.startsWith('/api/auth/logout')) {
          setDesktopSessionToken('');
        } else {
          const freshToken = response.headers.get('X-Rasoi-Session');
          if (freshToken && freshToken.startsWith('ros_')) {
            setDesktopSessionToken(freshToken);
          }
        }
      }

      return response;
    };
  }

  // Native desktop keyboard guards + F11 fullscreen toggle
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F11') {
      e.preventDefault();
      void toggleDesktopFullscreen();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0', 'r', 'R'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'F5' || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) {
      e.preventDefault();
    }
  });

  // Listen to System Tray navigation events from Rust backend
  void import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen<string>('desktop:navigate', (event) => {
        if (event.payload) {
          window.dispatchEvent(
            new CustomEvent('rasoios:desktop-navigate', { detail: event.payload })
          );
        }
      })
    )
    .catch(() => {
      // ignore if event bridge unavailable
    });
}
