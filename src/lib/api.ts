import { useAppStore } from '../store/useAppStore';
import {
  getCachedClientDeviceHeader,
  getClientDeviceHeaderForMutation,
  getOrCreatePersistentDeviceId,
} from './device-info';

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const { activeTenantId, firebaseUser } = useAppStore.getState();

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (Number.isInteger(activeTenantId) && activeTenantId > 0) {
    headers.set('x-tenant-id', String(activeTenantId));
  }
  if (firebaseUser?.idToken) {
    headers.set('Authorization', `Bearer ${firebaseUser.idToken}`);
  }
  if (!headers.has('x-device-id')) {
    const devId = getOrCreatePersistentDeviceId();
    if (devId) headers.set('x-device-id', devId);
  }
  if (!headers.has('x-client-device')) {
    const method = (options.method || 'GET').toUpperCase();
    const isMutation = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
    const deviceHeader = isMutation
      ? await getClientDeviceHeaderForMutation()
      : getCachedClientDeviceHeader();
    if (deviceHeader) {
      headers.set('x-client-device', deviceHeader);
    }
  }

  const method = (options.method || 'GET').toUpperCase();
  const isSafeRetryable = method === 'GET' || method === 'HEAD';

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers,
    });
  } catch (err) {
    if (isSafeRetryable) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      try {
        res = await fetch(url, {
          credentials: 'include',
          ...options,
          headers,
        });
      } catch {
        throw new Error(
          'Unable to reach the server. It may be restarting — please check your connection and try again.'
        );
      }
    } else if (err instanceof TypeError) {
      throw new Error(
        'Unable to reach the server. It may be restarting — please wait a second and try again.'
      );
    } else {
      throw err;
    }
  }

  if (res.status === 503 && isSafeRetryable) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    try {
      res = await fetch(url, {
        credentials: 'include',
        ...options,
        headers,
      });
    } catch {
      // Fall through to normal error handling using previous 503 response
    }
  }

  if (!res.ok) {
    if (typeof window !== 'undefined' && url.startsWith('/api/')) {
      if (res.status === 403) {
        window.dispatchEvent(new CustomEvent('rasoios:auth-refresh'));
      } else if (res.status === 401 && url.startsWith('/api/bootstrap')) {
        window.dispatchEvent(new CustomEvent('rasoios:auth-unauthorized'));
      }
    }
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  if (url.startsWith('/api/') && contentType.includes('text/html')) {
    throw new Error('Server is reconnecting. Please retry in a moment.');
  }
  return (await res.text()) as unknown as T;
}
