import { db } from '../server/db.js';
import { requireSession, sameOrigin, setNoStore } from '../server/auth.js';
import { validateOperation } from '../server/protocol.js';

async function snapshot(client) {
  const [p, a, q] = await Promise.all([
    client.query('SELECT student_name,last_route,epoch FROM profile WHERE id=1'),
    client.query('SELECT payload FROM attempts'),
    client.query('SELECT quiz_type,revision,payload FROM active_quizzes'),
  ]);
  return { name: p.rows[0].student_name, route: p.rows[0].last_route, epoch: Number(p.rows[0].epoch), attempts: a.rows.map(r => r.payload), active: q.rows.map(r => ({ quizType: r.quiz_type, revision: Number(r.revision), quiz: r.payload })) };
}

export async function apply(client, op) {
  const old = await client.query('SELECT outcome FROM operations WHERE id=$1', [op.id]);
  if (old.rowCount) return old.rows[0].outcome;
  const profile = await client.query('SELECT epoch FROM profile WHERE id=1 FOR UPDATE');
  const epoch = Number(profile.rows[0].epoch);
  if (op.epoch !== epoch) return { id: op.id, status: 'stale', epoch };
  let outcome = { id: op.id, status: 'accepted' };
  if (op.kind === 'attempt' || op.kind === 'finish') {
    await client.query('INSERT INTO attempts(id,payload) VALUES($1,$2) ON CONFLICT(id) DO NOTHING', [op.value.id, op.value]);
    if (op.kind === 'finish') {
      const row = await client.query('SELECT revision,payload FROM active_quizzes WHERE quiz_type=$1 FOR UPDATE', [op.quizType]);
      const revision = Number(row.rows[0]?.revision || 0);
      if (revision === op.baseRevision) {
        await client.query('INSERT INTO active_quizzes(quiz_type,revision,payload) VALUES($1,$2,null) ON CONFLICT(quiz_type) DO UPDATE SET revision=$2,payload=null', [op.quizType, revision + 1]);
        outcome.revision = revision + 1;
      } else {
        // Keep the other device's newer quiz; the completed attempt is still valid.
        outcome.revision = revision;
      }
    }
  } else if (op.kind === 'active' || op.kind === 'clearActive') {
    const row = await client.query('SELECT revision,payload FROM active_quizzes WHERE quiz_type=$1 FOR UPDATE', [op.quizType]);
    const revision = Number(row.rows[0]?.revision || 0);
    if (revision !== op.baseRevision) return { id: op.id, status: 'conflict', quizType: op.quizType, revision, quiz: row.rows[0]?.payload || null };
    await client.query('INSERT INTO active_quizzes(quiz_type,revision,payload) VALUES($1,$2,$3) ON CONFLICT(quiz_type) DO UPDATE SET revision=$2,payload=$3', [op.quizType, revision + 1, op.kind === 'active' ? op.value : null]);
    outcome.revision = revision + 1;
  } else if (op.kind === 'name') {
    await client.query('UPDATE profile SET student_name=$1 WHERE id=1', [op.value.trim()]);
  } else if (op.kind === 'route') {
    await client.query('UPDATE profile SET last_route=$1 WHERE id=1', [op.value]);
  } else if (op.kind === 'reset') {
    await client.query('DELETE FROM attempts');
    await client.query('DELETE FROM active_quizzes');
    await client.query('UPDATE profile SET epoch=epoch+1,last_route=$1 WHERE id=1', ['#/home']);
    outcome.epoch = epoch + 1;
  }
  await client.query('INSERT INTO operations(id,outcome) VALUES($1,$2)', [op.id, outcome]);
  return outcome;
}

export default async function handler(req, res) {
  setNoStore(res);
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  if (req.method === 'POST' && !sameOrigin(req)) return res.status(403).json({ error: 'Origin rejected' });
  try {
    if (!await requireSession(req, res)) return;
    if (req.method === 'GET') return res.json(await snapshot(db()));
    const ops = req.body?.operations;
    if (!Array.isArray(ops) || ops.length > 25 || JSON.stringify(req.body).length > 500000) return res.status(400).json({ error: 'Invalid sync batch' });
    try { ops.forEach(validateOperation); } catch (e) { return res.status(400).json({ error: e.message }); }
    const client = await db().connect();
    try {
      const outcomes = [];
      for (const op of ops) {
        await client.query('BEGIN');
        try { outcomes.push(await apply(client, op)); await client.query('COMMIT'); }
        catch (e) { await client.query('ROLLBACK'); throw e; }
      }
      return res.json({ outcomes });
    } finally { client.release(); }
  } catch (err) { console.error(err); return res.status(500).json({ error: 'Server unavailable' }); }
}
