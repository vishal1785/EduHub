import { createHash, randomBytes } from 'node:crypto';
import { db } from './db.js';
import { parseCookie } from './protocol.js';

export const COOKIE = 'learn_splash_session';
export const hashToken = token => createHash('sha256').update(token).digest('hex');

export function setNoStore(res) { res.setHeader('Cache-Control', 'no-store'); }
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
export function cookieHeader(token, maxAge) {
  return `${COOKIE}=${token}; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
export async function requireSession(req, res) {
  const token = parseCookie(req.headers.cookie, COOKIE);
  if (!token || !/^[a-zA-Z0-9_-]{40,100}$/.test(token)) { res.status(401).json({ error: 'Sign in required' }); return false; }
  const found = await db().query('SELECT 1 FROM sessions WHERE token_hash=$1 AND access_code_hash=$2 AND expires_at>now()', [hashToken(token), hashToken(process.env.LEARN_SPLASH_ACCESS_CODE || '')]);
  if (!found.rowCount) { res.status(401).json({ error: 'Session expired' }); return false; }
  return true;
}
export async function createSession(res) {
  const token = randomBytes(32).toString('base64url');
  await db().query("INSERT INTO sessions(token_hash, access_code_hash, expires_at) VALUES($1,$2, now() + interval '90 days')", [hashToken(token), hashToken(process.env.LEARN_SPLASH_ACCESS_CODE)]);
  res.setHeader('Set-Cookie', cookieHeader(token, 90 * 86400));
}
