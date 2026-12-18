import { randomBytes, randomUUID, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { getSqlite, getUserById, type User } from '../db.js';
const configuredJwtSecret = process.env.JWT_SECRET?.trim();
if (process.env.NODE_ENV === 'production' && (!configuredJwtSecret || configuredJwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters in production.');
}
if (process.env.NODE_ENV === 'production' && !process.env.APP_ORIGIN?.split(',').some(origin => origin.trim())) {
  throw new Error('APP_ORIGIN must include the production frontend origin.');
}
export const JWT_SECRET = configuredJwtSecret || 'thai-nguyen-phongtro-secret-key-2025';
const cookieName = 'phongtro_refresh';
const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/api/auth' };
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export function refreshCookie(req: Request): string {
  return req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
}
export function clearRefresh(res: Response) { res.clearCookie(cookieName, cookieOptions); }
export function allowedOrigin(origin: string, req: Request): boolean {
  const configured = (process.env.APP_ORIGIN || '').split(',').map(v => v.trim()).filter(Boolean);
  if (configured.includes(origin)) return true;
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    const host = new URL('http://' + req.headers.host);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.port === host.port;
  } catch { return false; }
}
export function authOrigin(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  if (!req.headers.origin || !allowedOrigin(req.headers.origin, req)) return res.status(403).json({ error: 'Origin không hợp lệ' });
  next();
}
export function accessResponse(user: User, sid: string) {
  const { password_hash, ...safe } = user;
  return { token: jwt.sign({ id: user.id, sid, token_use: 'access' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: 900, issuer: 'phongtro-api', audience: 'phongtro-web' }), user: safe, expires_in: 900 };
}
export function createAuthSession(user: User, res: Response) {
  const sqlite = getSqlite(), sid = randomUUID(), token = randomBytes(32).toString('base64url'), expires = Date.now() + 30 * 86400000;
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    sqlite.prepare('INSERT INTO auth_sessions(id,user_id,expires_at) VALUES(?,?,?)').run(sid, user.id, expires);
    sqlite.prepare('INSERT INTO refresh_tokens(hash,session_id) VALUES(?,?)').run(hash(token), sid);
    sqlite.exec('COMMIT');
  } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: expires - Date.now() });
  return accessResponse(user, sid);
}
export async function rotateRefresh(req: Request, res: Response) {
  const sqlite = getSqlite(), tokenHash = hash(refreshCookie(req));
  // Resolve current user before the synchronous transaction; session is checked again inside it.
  const row = sqlite.prepare('SELECT s.user_id FROM refresh_tokens t JOIN auth_sessions s ON s.id=t.session_id WHERE t.hash=?').get(tokenHash) as any;
  const user = row ? await getUserById(row.user_id) : null;
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const entry = sqlite.prepare('SELECT t.*, s.expires_at, s.revoked_at FROM refresh_tokens t JOIN auth_sessions s ON s.id=t.session_id WHERE t.hash=?').get(tokenHash) as any;
    const now = Date.now();
    if (!entry || entry.revoked_at || entry.expires_at <= now || !user || user.status !== 'active') {
      sqlite.exec('COMMIT'); clearRefresh(res);
      return res.status(401).json({ error: 'Phiên đăng nhập đã kết thúc', code: 'AUTH_SESSION_ENDED' });
    }
    if (entry.used_at) {
      if (now - entry.used_at <= 5000) {
        console.warn('[Auth] REFRESH_CONFLICT');
        sqlite.exec('COMMIT');
        return res.status(409).json({ error: 'Hãy thử lại', code: 'REFRESH_CONFLICT' });
      }
      console.warn('[Auth] AUTH_REFRESH_REUSE');
      sqlite.prepare('UPDATE auth_sessions SET revoked_at=? WHERE id=?').run(now, entry.session_id);
      sqlite.exec('COMMIT'); clearRefresh(res);
      return res.status(401).json({ error: 'Phiên đăng nhập đã bị thu hồi', code: 'AUTH_SESSION_ENDED' });
    }
    const token = randomBytes(32).toString('base64url'), nextHash = hash(token);
    sqlite.prepare('INSERT INTO refresh_tokens(hash,session_id) VALUES(?,?)').run(nextHash, entry.session_id);
    sqlite.prepare('UPDATE refresh_tokens SET used_at=?, replacement_hash=? WHERE hash=?').run(now, nextHash, tokenHash);
    sqlite.exec('COMMIT');
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: entry.expires_at - now });
    return res.json(accessResponse(user, entry.session_id));
  } catch { sqlite.exec('ROLLBACK'); return res.status(503).json({ error: 'Chưa thể làm mới phiên' }); }
}
export function logoutSession(req: Request, res: Response) {
  getSqlite().prepare('UPDATE auth_sessions SET revoked_at=? WHERE id IN (SELECT session_id FROM refresh_tokens WHERE hash=?)').run(Date.now(), hash(refreshCookie(req)));
  clearRefresh(res); return res.json({ success: true });
}
export async function authenticateToken(req: Request & { user?: any }, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header) return next();
  try {
    if (!/^Bearer \S+$/.test(header)) throw new Error();
    const claims = jwt.verify(header.slice(7), JWT_SECRET, { algorithms: ['HS256'], issuer: 'phongtro-api', audience: 'phongtro-web' }) as jwt.JwtPayload;
    if (claims.token_use !== 'access' || typeof claims.sid !== 'string' || typeof claims.id !== 'string') throw new Error();
    const session = getSqlite().prepare('SELECT * FROM auth_sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND expires_at>?').get(claims.sid, claims.id, Date.now());
    const user = session ? await getUserById(claims.id) : null;
    if (!user || user.status !== 'active') throw new Error();
    req.user = { id: user.id, email: user.email, role: user.role };
    return next();
  } catch (error) {
    const code = error instanceof jwt.TokenExpiredError ? 'AUTH_ACCESS_EXPIRED' : 'AUTH_SESSION_ENDED';
    console.warn('[Auth]', code);
    return res.status(401).json({ error: 'Vui lòng đăng nhập lại', code });
  }
}
