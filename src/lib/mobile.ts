import { Capacitor } from '@capacitor/core';

export type MobilePlatform = 'android' | 'ios' | 'web';

export interface MobileInfo {
  appName: string;
  appId: string;
  appVersion: string;
  build: string;
  platform: MobilePlatform;
}

const MOBILE_SERVER_URL_KEY = 'rasoios_mobile_server_url';
const MOBILE_SESSION_TOKEN_KEY = 'rasoios_mobile_session_token';
const DEFAULT_MOBILE_SERVER_URL =
  import.meta.env.VITE_MOBILE_SERVER_URL ||
  import.meta.env.VITE_DESKTOP_SERVER_URL ||
  'https://arventaventures.online';

let mobileRuntimeInstalled = false;
let splashHidden = false;

export function isCapacitorMobile(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

export function getMobilePlatform(): MobilePlatform {
  if (typeof window === 'undefined') return 'web';
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

export function normalizeMobileServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_MOBILE_SERVER_URL;
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function getMobileServerUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_MOBILE_SERVER_URL;
  const saved = window.localStorage.getItem(MOBILE_SERVER_URL_KEY);
  return saved
    ? normalizeMobileServerUrl(saved)
    : normalizeMobileServerUrl(DEFAULT_MOBILE_SERVER_URL);
}

export function setMobileServerUrl(url: string): string {
  const normalized = normalizeMobileServerUrl(url);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(MOBILE_SERVER_URL_KEY, normalized);
    void persistPreference(MOBILE_SERVER_URL_KEY, normalized);
  }
  return normalized;
}

export function getMobileSessionToken(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(MOBILE_SESSION_TOKEN_KEY) || '';
}

export function setMobileSessionToken(token: string): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(MOBILE_SESSION_TOKEN_KEY, token);
    void persistPreference(MOBILE_SESSION_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(MOBILE_SESSION_TOKEN_KEY);
    void removePreference(MOBILE_SESSION_TOKEN_KEY);
  }
}

async function persistPreference(key: string, value: string): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key, value });
  } catch {
    // ignore preference storage errors
  }
}

async function removePreference(key: string): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.remove({ key });
  } catch {
    // ignore preference storage errors
  }
}

async function hydratePreferencesToLocalStorage(): Promise<void> {
  if (!isCapacitorMobile() || typeof window === 'undefined') return;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const [urlRes, tokenRes] = await Promise.all([
      Preferences.get({ key: MOBILE_SERVER_URL_KEY }),
      Preferences.get({ key: MOBILE_SESSION_TOKEN_KEY }),
    ]);
    if (urlRes.value && !window.localStorage.getItem(MOBILE_SERVER_URL_KEY)) {
      window.localStorage.setItem(MOBILE_SERVER_URL_KEY, urlRes.value);
    }
    if (tokenRes.value && !window.localStorage.getItem(MOBILE_SESSION_TOKEN_KEY)) {
      window.localStorage.setItem(MOBILE_SESSION_TOKEN_KEY, tokenRes.value);
    }
  } catch {
    // ignore
  }
}

export function shouldRewriteMobileApiUrl(): boolean {
  if (!isCapacitorMobile() || typeof window === 'undefined') return false;
  const { protocol, hostname } = window.location;
  return (
    protocol === 'capacitor:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1'
  );
}

export function resolveMobileUrl(input: string): string {
  if (!shouldRewriteMobileApiUrl()) return input;
  if (
    input.startsWith('/api/') ||
    input === '/api' ||
    input.startsWith('/socket.io') ||
    input.startsWith('/assets/')
  ) {
    return `${getMobileServerUrl()}${input}`;
  }
  return input;
}

export function getMobileSocketServerUrl(): string | undefined {
  return shouldRewriteMobileApiUrl() ? getMobileServerUrl() : undefined;
}

export async function getMobileInfo(): Promise<MobileInfo | null> {
  if (!isCapacitorMobile()) return null;
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    return {
      appName: info.name,
      appId: info.id,
      appVersion: info.version,
      build: info.build,
      platform: getMobilePlatform(),
    };
  } catch {
    return {
      appName: 'RestoCraft',
      appId: 'com.restocraft.mobile',
      appVersion: '1.0.0',
      build: '1',
      platform: getMobilePlatform(),
    };
  }
}

export async function hideMobileSplash(): Promise<void> {
  if (splashHidden || !isCapacitorMobile()) return;
  splashHidden = true;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // ignore if splash already hidden
  }
}

export async function syncMobileStatusBar(isDark?: boolean): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    const dark =
      typeof isDark === 'boolean'
        ? isDark
        : document.documentElement.classList.contains('dark');

    await StatusBar.setStyle({
      style: dark ? Style.Dark : Style.Light,
    });

    if (getMobilePlatform() === 'android') {
      await StatusBar.setBackgroundColor({
        color: dark ? '#0F1419' : '#FAF8F4',
      });
    }
  } catch {
    // ignore on unsupported platforms
  }
}

export async function hapticImpact(
  style: 'light' | 'medium' | 'heavy' = 'light'
): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    const map = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy,
    };
    await Haptics.impact({ style: map[style] });
  } catch {
    // ignore
  }
}

export async function hapticNotification(
  type: 'success' | 'warning' | 'error' = 'success'
): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics');
    const map = {
      success: NotificationType.Success,
      warning: NotificationType.Warning,
      error: NotificationType.Error,
    };
    await Haptics.notification({ type: map[type] });
  } catch {
    // ignore
  }
}

export async function notifyMobile(
  title: string,
  body: string,
  options?: { critical?: boolean }
): Promise<void> {
  if (!isCapacitorMobile()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      perm = await LocalNotifications.requestPermissions();
    }
    if (perm.display === 'granted') {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title,
            body,
            schedule: { at: new Date(Date.now() + 50) },
          },
        ],
      });
    }
    if (options?.critical) {
      await hapticNotification('success');
    }
  } catch {
    // ignore notification failures
  }
}

export async function openMobileExternalUrl(url: string): Promise<boolean> {
  if (!isCapacitorMobile()) return false;
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url, presentationStyle: 'popover' });
    return true;
  } catch {
    return false;
  }
}

export async function getMobileNetworkStatus(): Promise<{
  connected: boolean;
  connectionType: string;
}> {
  if (!isCapacitorMobile()) {
    return {
      connected: typeof navigator !== 'undefined' ? navigator.onLine : true,
      connectionType: 'unknown',
    };
  }
  try {
    const { Network } = await import('@capacitor/network');
    const status = await Network.getStatus();
    return {
      connected: status.connected,
      connectionType: status.connectionType,
    };
  } catch {
    return { connected: true, connectionType: 'unknown' };
  }
}

export function installMobileRuntime(): void {
  if (mobileRuntimeInstalled || typeof window === 'undefined' || !isCapacitorMobile()) {
    return;
  }
  mobileRuntimeInstalled = true;

  const platform = getMobilePlatform();
  document.documentElement.classList.add('rc-mobile', `rc-mobile-${platform}`);

  void hydratePreferencesToLocalStorage();

  // Route relative /api/* and /socket.io/* calls to the configured backend server
  // and persist session tokens across app restarts.
  if (shouldRewriteMobileApiUrl()) {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      const isApiCall = rawUrl.startsWith('/api/') || rawUrl === '/api';
      const resolvedUrl = typeof input === 'string' ? resolveMobileUrl(input) : rawUrl;

      let nextInit = init;
      if (isApiCall) {
        const headers = new Headers(
          init?.headers || (input instanceof Request ? input.headers : undefined)
        );
        const storedToken = getMobileSessionToken();
        if (storedToken && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${storedToken}`);
        }
        nextInit = { ...init, headers };
      }

      const response =
        typeof input === 'string'
          ? await nativeFetch(resolvedUrl, nextInit)
          : input instanceof Request && resolveMobileUrl(input.url) !== input.url
            ? await nativeFetch(new Request(resolveMobileUrl(input.url), input), nextInit)
            : await nativeFetch(input, nextInit);

      if (isApiCall) {
        if (rawUrl.startsWith('/api/auth/logout')) {
          setMobileSessionToken('');
        } else {
          const freshToken = response.headers.get('X-Rasoi-Session');
          if (freshToken && freshToken.startsWith('ros_')) {
            setMobileSessionToken(freshToken);
          }
        }
      }

      return response;
    };
  }

  // Sync StatusBar with dark/light mode changes
  void syncMobileStatusBar();
  const themeObserver = new MutationObserver(() => {
    void syncMobileStatusBar();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });

  // Hide native splash screen smoothly once initial frame paints
  requestAnimationFrame(() => {
    setTimeout(() => {
      void hideMobileSplash();
    }, 150);
  });

  // Handle Android hardware back button & deep links
  void import('@capacitor/app')
    .then(({ App }) => {
      void App.addListener('backButton', ({ canGoBack }) => {
        if (canGoBack || window.history.length > 1) {
          window.history.back();
        } else {
          void App.minimizeApp();
        }
      });

      void App.addListener('appUrlOpen', ({ url }) => {
        try {
          const parsed = new URL(url);
          const targetPath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
          if (targetPath && targetPath !== '/') {
            window.history.pushState({}, '', targetPath);
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        } catch {
          // ignore malformed deep links
        }
      });
    })
    .catch(() => {});

  // Track software keyboard visibility for responsive mobile layouts
  void import('@capacitor/keyboard')
    .then(({ Keyboard }) => {
      void Keyboard.addListener('keyboardWillShow', () => {
        document.documentElement.classList.add('rc-keyboard-open');
      });
      void Keyboard.addListener('keyboardWillHide', () => {
        document.documentElement.classList.remove('rc-keyboard-open');
      });
    })
    .catch(() => {});

  // Broadcast network connectivity changes
  void import('@capacitor/network')
    .then(({ Network }) => {
      void Network.addListener('networkStatusChange', (status) => {
        window.dispatchEvent(
          new CustomEvent('rasoios:network-changed', { detail: status })
        );
      });
    })
    .catch(() => {});
}
