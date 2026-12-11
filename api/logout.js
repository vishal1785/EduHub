import { db } from '../server/db.js';
import { COOKIE, cookieHeader, hashToken, sameOrigin, setNoStore } from '../server/auth.js';
import { parseCookie } from '../server/protocol.js';

export default async function handler(req, res) {
  setNoStore(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Origin rejected' });
  try {
    const token = parseCookie(req.headers.cookie, COOKIE);
    if (token) await db().query('DELETE FROM sessions WHERE token_hash=$1', [hashToken(token)]);
    res.setHeader('Set-Cookie', cookieHeader('', 0));
    return res.json({ ok: true });
  } catch (err) { console.error(err); return res.status(500).json({ error: 'Server unavailable' }); }
}
