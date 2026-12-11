import { createHash } from 'node:crypto';
import { db } from '../server/db.js';
import { createSession, requireSession, sameOrigin, setNoStore } from '../server/auth.js';
import { safeCodeEqual } from '../server/protocol.js';

export default async function handler(req, res) {
  setNoStore(res);
  try {
    if (req.method === 'GET') {
      if (!await requireSession(req, res)) return;
      return res.json({ ok: true });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Origin rejected' });
    if (!process.env.LEARN_SPLASH_ACCESS_CODE || process.env.LEARN_SPLASH_ACCESS_CODE.length < 16) return res.status(503).json({ error: 'Access code is not configured' });
    const code = req.body?.code;
    if (typeof code !== 'string' || code.length > 256) return res.status(400).json({ error: 'Invalid code' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const ipHash = createHash('sha256').update(ip).digest('hex');
    const attempt = await db().query("SELECT count FROM login_failures WHERE ip_hash=$1 AND window_start>now()-interval '15 minutes'", [ipHash]);
    if (attempt.rows[0]?.count >= 10) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    if (!safeCodeEqual(code, process.env.LEARN_SPLASH_ACCESS_CODE)) {
      await db().query("INSERT INTO login_failures(ip_hash,count,window_start) VALUES($1,1,now()) ON CONFLICT(ip_hash) DO UPDATE SET count=CASE WHEN login_failures.window_start < now()-interval '15 minutes' THEN 1 ELSE login_failures.count+1 END, window_start=CASE WHEN login_failures.window_start < now()-interval '15 minutes' THEN now() ELSE login_failures.window_start END", [ipHash]);
      return res.status(401).json({ error: 'That code did not match' });
    }
    await db().query('DELETE FROM login_failures WHERE ip_hash=$1', [ipHash]);
    await createSession(res);
    return res.json({ ok: true });
  } catch (err) { console.error(err); return res.status(500).json({ error: 'Server unavailable' }); }
}
