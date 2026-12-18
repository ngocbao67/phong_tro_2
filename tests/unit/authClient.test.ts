import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptAuth, authFetch, endAuth, getAccessToken, logoutAuth, refreshAuth, subscribeAuth } from '../../src/services/auth.js';
const user = { id: 'test', full_name: 'Test' } as any;
const originalFetch = globalThis.fetch;
const response = (body: unknown, status = 200) => Response.json(body, { status });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
test('client refresh single-flight, one replay, stable chat ID and stream body never replayed', async () => {
  endAuth(); acceptAuth({ user, token: 'old' });
  const pending = deferred<Response>(); let refreshCalls = 0, calls = 0;
  globalThis.fetch = async (input, init) => {
    if (input === '/api/auth/refresh') { refreshCalls++; return pending.promise; }
    calls++;
    assert.equal(JSON.parse(init!.body as string).client_request_id, 'stable-id');
    const header = new Headers(init!.headers).get('Authorization');
    return header === 'Bearer old' ? response({ code: 'AUTH_ACCESS_EXPIRED' }, 401) : response({ ok: true });
  };
  try {
    const first = authFetch('/api/ai/chat', { method: 'POST', body: JSON.stringify({ client_request_id: 'stable-id' }) });
    const second = authFetch('/api/ai/chat', { method: 'POST', body: JSON.stringify({ client_request_id: 'stable-id' }) });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(refreshCalls, 1);
    pending.resolve(response({ user, token: 'new' }));
    assert.equal((await first).status, 200); assert.equal((await second).status, 200); assert.equal(calls, 4);
    let streamCalls = 0;
    globalThis.fetch = async () => { streamCalls++; return new Response('event: delta\ndata: {"text":"dở dang"}\n\n', { headers: { 'Content-Type': 'text/event-stream' } }); };
    const stream = await authFetch('/api/ai/chat'); await stream.text(); assert.equal(streamCalls, 1);
  } finally { globalThis.fetch = originalFetch; }
});
test('network and 5xx preserve identity; 401 ends it; conflict retries use updated browser cookie', async () => {
  acceptAuth({ user, token: 'old' });
  let ended = false; const unsubscribe = subscribeAuth(value => { if (!value) ended = true; });
  try {
    globalThis.fetch = async () => { throw new TypeError('network'); };
    await assert.rejects(refreshAuth()); assert.equal(getAccessToken(), 'old'); assert.equal(ended, false);
    globalThis.fetch = async () => response({}, 503);
    await assert.rejects(refreshAuth()); assert.equal(getAccessToken(), 'old'); assert.equal(ended, false);
    let calls = 0;
    globalThis.fetch = async () => ++calls < 3 ? response({ code: 'REFRESH_CONFLICT' }, 409) : response({ user, token: 'fresh' });
    assert.equal((await refreshAuth()).token, 'fresh'); assert.equal(calls, 3);
    globalThis.fetch = async () => response({}, 401);
    await assert.rejects(refreshAuth(), /AUTH_SESSION_ENDED/); assert.equal(getAccessToken(), null); assert.equal(ended, true);
  } finally { unsubscribe(); globalThis.fetch = originalFetch; }
});
test('late refresh cannot restore logout or overwrite a newer login, and failed logout preserves identity', async () => {
  acceptAuth({ user, token: 'old' });
  let pending = deferred<Response>();
  globalThis.fetch = async input => input === '/api/auth/refresh' ? pending.promise : response({ success: true });
  try {
    const refresh = refreshAuth(); await logoutAuth(); pending.resolve(response({ user, token: 'late' }));
    await assert.rejects(refresh, /AUTH_REQUEST_SUPERSEDED/); assert.equal(getAccessToken(), null);
    pending = deferred<Response>();
    const bootstrap = refreshAuth(); acceptAuth({ user, token: 'new-login' }); pending.resolve(response({}, 401));
    await assert.rejects(bootstrap, /AUTH_REQUEST_SUPERSEDED/); assert.equal(getAccessToken(), 'new-login');
    globalThis.fetch = async () => response({}, 503);
    await assert.rejects(logoutAuth()); assert.equal(getAccessToken(), 'new-login');
  } finally { globalThis.fetch = originalFetch; }
});
test('Web Locks serializes refresh and a second access failure is returned without another replay', async () => {
  acceptAuth({ user, token: 'old' });
  const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
  let locks = 0, refreshes = 0, requests = 0;
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (name: string, callback: () => unknown) => { assert.equal(name, 'phongtro-auth-refresh'); locks++; return callback(); } } });
  globalThis.fetch = async input => {
    if (input === '/api/auth/refresh') { refreshes++; return response({ user, token: 'new' }); }
    requests++; return response({ code: 'AUTH_ACCESS_EXPIRED' }, 401);
  };
  try {
    assert.equal((await authFetch('/api/favorites')).status, 401);
    assert.equal(locks, 1); assert.equal(refreshes, 1); assert.equal(requests, 2);
  } finally { globalThis.fetch = originalFetch; if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks); else delete (navigator as any).locks; }
});
test('login waits for bootstrap cookie updates before issuing a replacement session', async () => {
  endAuth();
  const bootstrap = deferred<Response>(); let logins = 0;
  globalThis.fetch = async input => {
    if (input === '/api/auth/refresh') return bootstrap.promise;
    logins++; return response({ user, token: 'logged-in' });
  };
  try {
    const refresh = refreshAuth().catch(() => undefined);
    const login = authFetch('/api/auth/login', { method: 'POST' });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(logins, 0);
    bootstrap.resolve(response({}, 401)); await refresh;
    assert.equal((await login).status, 200); assert.equal(logins, 1);
  } finally { globalThis.fetch = originalFetch; }
});
