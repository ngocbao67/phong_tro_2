import type { User } from '../types';
let accessToken: string | null = null;
let generation = 0;
let refreshInFlight: Promise<{ user: User; token: string }> | null = null;
const listeners = new Set<(user: User | null) => void>();
export const subscribeAuth = (listener: (user: User | null) => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getAccessToken = () => accessToken;
function publishAuth(data: { user: User; token: string }) { accessToken = data.token; listeners.forEach(listener => listener(data.user)); return data; }
export function acceptAuth(data: { user: User; token: string }) { generation++; return publishAuth(data); }
export function endAuth() { generation++; accessToken = null; listeners.forEach(listener => listener(null)); }
export class AuthUnavailableError extends Error {}
export async function refreshAuth() {
  if (refreshInFlight) return refreshInFlight;
  const current = generation;
  const refresh = async () => {
    for (const delay of [0, 200, 500, 1000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' });
      if (res.status === 409) continue;
      if (current !== generation) throw new Error('AUTH_REQUEST_SUPERSEDED');
      if (res.status === 401) { endAuth(); throw new Error('AUTH_SESSION_ENDED'); }
      if (!res.ok) throw new AuthUnavailableError('Chưa thể làm mới phiên. Hãy thử lại.');
      const data = await res.json();
      if (current !== generation) throw new Error('AUTH_REQUEST_SUPERSEDED');
      return publishAuth(data);
    }
    throw new AuthUnavailableError('Phiên đang được làm mới ở tab khác. Hãy thử lại.');
  };
  const locks = navigator.locks;
  refreshInFlight = (locks ? locks.request('phongtro-auth-refresh', refresh) : refresh()).finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const publicAuth = /\/api\/auth\/(login|register|google)(?:\/config)?$/.test(String(input));
  // Let bootstrap finish applying its cookie before a new login replaces it.
  if (publicAuth && init.method === 'POST' && refreshInFlight) await refreshInFlight.catch(() => undefined);
  const current = generation;
  const execute = () => {
    const headers = new Headers(init.headers);
    headers.delete('Authorization');
    if (accessToken && !publicAuth) headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(input, { ...init, headers, credentials: 'same-origin' });
  };
  const response = await execute();
  if (publicAuth || response.status !== 401 || !accessToken) return response;
  if (current !== generation) throw new Error('AUTH_REQUEST_SUPERSEDED');
  const data = await response.clone().json().catch(() => ({}));
  if (data.code !== 'AUTH_ACCESS_EXPIRED') { endAuth(); return response; }
  await refreshAuth();
  if (current !== generation) throw new Error('AUTH_REQUEST_SUPERSEDED');
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return execute();
}
export async function logoutAuth() {
  const res = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  if (!res.ok) throw new AuthUnavailableError('Chưa thể đăng xuất. Hãy thử lại.');
  endAuth();
}
