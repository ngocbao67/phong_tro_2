import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { generateKeyPairSync, createSign, randomUUID, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
const directory = mkdtempSync(path.join(tmpdir(), 'phongtro-auth-'));
process.env.SQLITE_DB_PATH = path.join(directory, 'test.sqlite');
process.env.JWT_SECRET = 'auth-test-secret';
process.env.GOOGLE_CLIENT_ID = 'test.apps.googleusercontent.com';
process.env.NODE_ENV = 'test';
const { default: app } = await import('../../server/app.js');
const { getSqlite, ensureDatabaseConnection, getUserByEmail, updateUserStatus } = await import('../../server/db.js');
const { normalizeEmail, validPassword } = await import('../../server/auth/validation.js');
await ensureDatabaseConnection();
const sqlite = getSqlite();
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const origin = `http://127.0.0.1:${(server.address() as any).port}`;
process.env.APP_ORIGIN = origin;
after(() => { server.close(); sqlite.close(); });
async function request(endpoint: string, body?: unknown, options: { token?: string; cookie?: string; origin?: string; method?: string } = {}) {
  const response = await fetch(origin + '/api' + endpoint, { method: options.method || 'POST', headers: {
    'Content-Type': 'application/json', Origin: options.origin ?? origin,
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}), ...(options.cookie ? { Cookie: options.cookie } : {}),
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '', headers: response.headers };
}
let sequence = 0;
async function account() {
  const result = await request('/auth/register', { full_name: 'Test', email: `test${++sequence}@example.com`, password: 'Strong1' });
  assert.equal(result.status, 201); return result;
}
test('shared validation rejects malformed email and bcrypt truncation', () => {
  for (const email of [null, {}, 123, 'Display <a@example.com>', 'tiếng@example.com', 'a@', 'x'.repeat(255) + '@example.com']) assert.equal(normalizeEmail(email), null);
  assert.equal(normalizeEmail('  A.B+tag@Example.COM '), 'a.b+tag@example.com');
  for (const password of ['', 'abcdef', 'ABCDEF', {}, 'A1' + 'é'.repeat(36)]) assert.equal(validPassword(password), false);
  assert.equal(validPassword('A1' + 'é'.repeat(35)), true);
});
test('registration normalizes email, enforces payload, concurrent uniqueness and no partial profile writes', async () => {
  for (const email of [123, {}, 'broken']) assert.equal((await request('/auth/register', { full_name: 'Test', email, password: 'Strong1' })).status, 400);
  assert.equal((await request('/auth/login', { email: {}, password: 'Strong1' })).status, 400);
  const results = await Promise.all([request('/auth/register', { full_name: 'Test', email: ' Race@EXAMPLE.com ', password: 'Strong1' }), request('/auth/register', { full_name: 'Test', email: 'race@example.com', password: 'Strong1' })]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 400]);
  const user = results.find(r => r.status === 201)!;
  assert.equal(user.data.user.email, 'race@example.com');
  for (const new_password of ['', 42, 'weak', 'A1' + 'é'.repeat(36)]) {
    assert.equal((await request('/auth/me', { full_name: 'Changed', new_password }, { token: user.data.token, method: 'PUT' })).status, 400);
    assert.equal((await getUserByEmail('race@example.com'))?.full_name, 'Test');
  }
  assert.equal((await request('/auth/me', { full_name: 'Changed' }, { token: user.data.token, method: 'PUT' })).status, 200);
  assert.equal((await request('/auth/me', undefined, { token: user.data.token, method: 'GET' })).status, 200);
});
test('cookie flags, origin rejection, access claims and expired authorization on public AI routes', async () => {
  const a = await account();
  assert.equal(a.data.expires_in, 900); assert.equal(a.data.user.password_hash, undefined);
  const claims = jwt.verify(a.data.token, process.env.JWT_SECRET!) as any;
  assert.equal(claims.exp - claims.iat, 900); assert.equal(claims.iss, 'phongtro-api'); assert.equal(claims.aud, 'phongtro-web'); assert.equal(claims.token_use, 'access'); assert.ok(claims.sid);
  const cookie = a.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i); assert.match(cookie, /Path=\/api\/auth/); assert.doesNotMatch(cookie, /Domain=/i);
  assert.equal(a.headers.get('cache-control'), 'no-store');
  assert.equal((await request('/auth/refresh', undefined, { cookie: a.cookie, origin: '' })).status, 403);
  assert.equal((await request('/auth/logout', undefined, { cookie: a.cookie, origin: 'https://attacker.example' })).status, 403);
  const old = jwt.sign({ id: a.data.user.id }, process.env.JWT_SECRET!);
  assert.equal((await request('/ai/chat', { message: 'Xin chào' }, { token: old })).status, 401);
  const expired = jwt.sign({ id: claims.id, sid: claims.sid, token_use: 'access' }, process.env.JWT_SECRET!, { expiresIn: -1, issuer: 'phongtro-api', audience: 'phongtro-web' });
  const result = await request('/ai/chat', { message: 'Xin chào' }, { token: expired });
  assert.equal(result.status, 401); assert.equal(result.data.code, 'AUTH_ACCESS_EXPIRED');
  assert.equal(sqlite.prepare('SELECT hash FROM refresh_tokens WHERE hash=?').get(a.cookie.split('=')[1]), undefined);
});
test('rotation detects competing tabs, preserves absolute expiration, and revokes on reuse', async () => {
  const a = await account();
  const before = sqlite.prepare('SELECT * FROM auth_sessions WHERE user_id=?').get(a.data.user.id) as any;
  const concurrent = await Promise.all([request('/auth/refresh', undefined, { cookie: a.cookie }), request('/auth/refresh', undefined, { cookie: a.cookie })]);
  assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409]);
  assert.equal(concurrent.find(r => r.status === 409)!.data.code, 'REFRESH_CONFLICT');
  const next = concurrent.find(r => r.status === 200)!; assert.notEqual(next.cookie, a.cookie);
  assert.equal((sqlite.prepare('SELECT expires_at FROM auth_sessions WHERE id=?').get(before.id) as any).expires_at, before.expires_at);
  const raw = a.cookie.split('=')[1];
  sqlite.prepare('UPDATE refresh_tokens SET used_at=? WHERE hash=?').run(Date.now() - 6000, createHash('sha256').update(raw).digest('hex'));
  assert.equal((await request('/auth/refresh', undefined, { cookie: a.cookie })).status, 401);
  assert.equal((await request('/auth/refresh', undefined, { cookie: next.cookie })).status, 401);
  assert.equal((await request('/auth/me', undefined, { method: 'GET', token: next.data.token })).status, 401);
});
test('logout, password changes, locking and absolute expiration revoke sessions', async () => {
  const a = await account();
  assert.equal((await request('/auth/logout', undefined, { cookie: a.cookie })).status, 200);
  assert.equal((await request('/auth/refresh', undefined, { cookie: a.cookie })).status, 401);
  const b = await account();
  assert.equal((await request('/auth/me', { new_password: 'Newpass1' }, { method: 'PUT', token: b.data.token })).status, 200);
  assert.equal((await request('/auth/refresh', undefined, { cookie: b.cookie })).status, 401);
  assert.equal((await request('/auth/me', undefined, { method: 'GET', token: b.data.token })).status, 401);
  const c = await account(); await updateUserStatus(c.data.user.id, 'locked');
  assert.equal((await request('/auth/refresh', undefined, { cookie: c.cookie })).status, 401);
  assert.equal((await request('/auth/me', undefined, { method: 'GET', token: c.data.token })).status, 401);
  const d = await account(); sqlite.prepare('UPDATE auth_sessions SET expires_at=? WHERE user_id=?').run(Date.now() - 1, d.data.user.id);
  assert.equal((await request('/auth/refresh', undefined, { cookie: d.cookie })).status, 401);
});
test('Google verifies real RSA signatures, audience, issuer, expiry, sub and verified email, and handles certificate outages', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const original = OAuth2Client.prototype.getFederatedSignonCertsAsync;
  OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => ({ certs: { test: publicKey.export({ type: 'spki', format: 'pem' }).toString() }, format: 'PEM' as any });
  const token = (patch: Record<string, unknown> = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: process.env.GOOGLE_CLIENT_ID, sub: 'google-user', email: ' Google@Example.com ', email_verified: true, iat: now - 60, exp: now + 3600, ...patch })).toString('base64url');
    const data = header + '.' + payload;
    return data + '.' + createSign('RSA-SHA256').update(data).sign(privateKey).toString('base64url');
  };
  try {
    for (const patch of [{ aud: 'wrong' }, { iss: 'wrong' }, { exp: 1 }, { email_verified: false }, { sub: '' }, { email: 'invalid' }]) assert.equal((await request('/auth/google', { credential: token(patch) })).status, 401);
    const valid = token();
    const parts = valid.split('.'); parts[2] = (parts[2][0] === 'a' ? 'b' : 'a') + parts[2].slice(1);
    assert.equal((await request('/auth/google', { credential: parts.join('.') })).status, 401);
    const good = await request('/auth/google', { credential: valid }); assert.equal(good.status, 200); assert.equal(good.data.user.email, 'google@example.com');
    await updateUserStatus(good.data.user.id, 'locked'); assert.equal((await request('/auth/google', { credential: valid })).status, 403);
    OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => { throw new Error('Failed to retrieve verification certificates'); };
    assert.equal((await request('/auth/google', { credential: valid })).status, 503);
    process.env.GOOGLE_CLIENT_ID = ''; process.env.VITE_GOOGLE_CLIENT_ID = '';
    assert.equal((await request('/auth/google', { credential: valid })).status, 503);
  } finally { OAuth2Client.prototype.getFederatedSignonCertsAsync = original; process.env.GOOGLE_CLIENT_ID = 'test.apps.googleusercontent.com'; }
});
test('sessions survive a new Node process and migration writes a backup', async () => {
  const a = await account(); const claims = jwt.decode(a.data.token) as any;
  const script = `await import('./server/db.ts').then(async db => {await db.ensureDatabaseConnection(); const s=db.getSqlite().prepare('SELECT id FROM auth_sessions WHERE id=? AND revoked_at IS NULL').get(${JSON.stringify(claims.sid)}); if(!s) process.exitCode=1; });`;
  const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env: process.env, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.ok(readdirSync(directory).some(file => file.includes('.before-auth-')));
});
// These checks run in separate Node processes so migration/configuration is fresh.
test('migration refuses normalized duplicates without merging accounts', () => {
  const conflictPath = path.join(directory, 'conflict.sqlite');
  const script = `
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(${JSON.stringify(conflictPath)});
    db.exec("CREATE TABLE users(id TEXT PRIMARY KEY, full_name TEXT, email TEXT UNIQUE, phone TEXT, password_hash TEXT, avatar TEXT, role TEXT, status TEXT, created_at TEXT, updated_at TEXT); INSERT INTO users(id,email) VALUES('a',' Mixed@example.com '),('b','mixed@example.com');");
    db.close(); process.env.SQLITE_DB_PATH=${JSON.stringify(conflictPath)};
    const module = await import('./server/db.ts');
    try { await module.ensureDatabaseConnection(); process.exitCode=1; }
    catch(error) { if(!/normalization conflicts/.test(error.message)) throw error; }
    const rows=module.getSqlite().prepare('SELECT email FROM users').all();
    if(rows.length!==2 || !rows.some(row=>row.email===' Mixed@example.com ')) process.exitCode=1;
  `;
  const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env: process.env, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
});
test('production cookies are Secure, host-only, and bounded by the absolute session expiry', () => {
  const script = `
    process.env.NODE_ENV='production';
    process.env.JWT_SECRET='production-auth-test-secret-with-at-least-32-characters';
    process.env.APP_ORIGIN='https://frontend.example.test';
    const db=await import('./server/db.ts'); await db.ensureDatabaseConnection();
    const auth=await import('./server/auth/sessions.ts');
    let flags;
    auth.createAuthSession((await db.getAllUsers())[0], {cookie(name,value,options){flags=options;}});
    if(!flags.secure || !flags.httpOnly || flags.domain || flags.path!=='/api/auth' || flags.sameSite!=='lax' || flags.maxAge>30*86400000) process.exitCode=1;
  `;
  const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env: process.env, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
});
