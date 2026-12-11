import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOperation, safeCodeEqual, parseCookie } from '../server/protocol.js';
import { apply } from '../api/sync.js';

function fakeDatabase() {
  const state = { epoch: 0, operations: new Map(), active: new Map(), attempts: new Map() };
  return { state, async query(sql, args = []) {
    if (sql.startsWith('SELECT outcome FROM operations')) {
      const outcome = state.operations.get(args[0]);
      return { rowCount: outcome ? 1 : 0, rows: outcome ? [{ outcome }] : [] };
    }
    if (sql.startsWith('SELECT epoch FROM profile')) return { rows: [{ epoch: state.epoch }] };
    if (sql.startsWith('SELECT revision,payload FROM active_quizzes')) {
      const row = state.active.get(args[0]);
      return { rows: row ? [row] : [] };
    }
    if (sql.startsWith('INSERT INTO active_quizzes')) { state.active.set(args[0], { revision: args[1], payload: args[2] }); return {}; }
    if (sql.startsWith('INSERT INTO attempts')) { if (!state.attempts.has(args[0])) state.attempts.set(args[0], args[1]); return {}; }
    if (sql.startsWith('INSERT INTO operations')) { state.operations.set(args[0], args[1]); return {}; }
    if (sql.startsWith('DELETE FROM attempts')) { state.attempts.clear(); return {}; }
    if (sql.startsWith('DELETE FROM active_quizzes')) { state.active.clear(); return {}; }
    if (sql.startsWith('UPDATE profile SET epoch')) { state.epoch++; return {}; }
    if (sql.startsWith('UPDATE profile SET')) return {};
    throw new Error(`Unrecognised query: ${sql}`);
  } };
}

test('accepts a completed attempt without changing its id', () => {
  const attempt = { id: 'attempt-1', quizType: 'mock', total: 2, score: 1, completedAt: '2026-01-01T00:00:00Z', questions: [{ id: 'q1' }, { id: 'q2' }], answers: [] };
  assert.equal(validateOperation({ id: 'op-12345', epoch: 0, kind: 'attempt', value: attempt }).kind, 'attempt');
});

test('rejects malformed or oversized operations', () => {
  assert.throws(() => validateOperation({ id: 'op', kind: 'attempt', value: { id: 'x' } }));
  assert.throws(() => validateOperation({ id: 'op', kind: 'name', value: 'x'.repeat(30) }));
  assert.throws(() => validateOperation({ id: 'op', kind: 'unknown', value: null }));
});

test('code comparison and cookie parsing are exact', () => {
  assert.equal(safeCodeEqual('abc', 'abc'), true);
  assert.equal(safeCodeEqual('abc', 'abcd'), false);
  assert.equal(safeCodeEqual('abc', 'abC'), false);
  assert.equal(parseCookie('foo=a; learn_splash_session=xyz; bar=b', 'learn_splash_session'), 'xyz');
});

test('a retried active-quiz operation changes revision only once', async () => {
  const db = fakeDatabase();
  const op = { id: 'op-mock-1', epoch: 0, kind: 'active', quizType: 'mock', baseRevision: 0, value: { quizType: 'mock', questions: [], answers: [] } };
  assert.equal((await apply(db, op)).revision, 1);
  assert.equal((await apply(db, op)).revision, 1);
  assert.equal(db.state.active.get('mock').revision, 1);
});

test('stale device cannot overwrite a newer active quiz', async () => {
  const db = fakeDatabase();
  await apply(db, { id: 'op-mock-1', epoch: 0, kind: 'active', quizType: 'mock', baseRevision: 0, value: { quizType: 'mock', answers: [1] } });
  const result = await apply(db, { id: 'op-mock-2', epoch: 0, kind: 'active', quizType: 'mock', baseRevision: 0, value: { quizType: 'mock', answers: [2] } });
  assert.equal(result.status, 'conflict');
  assert.deepEqual(db.state.active.get('mock').payload.answers, [1]);
});

test('reset clears results and rejects old-generation uploads', async () => {
  const db = fakeDatabase();
  const attempt = { id: 'attempt-1', total: 1, score: 1, completedAt: 'now', questions: [], answers: [] };
  await apply(db, { id: 'op-attempt-1', epoch: 0, kind: 'attempt', value: attempt });
  assert.equal(db.state.attempts.size, 1);
  assert.equal((await apply(db, { id: 'op-reset-1', epoch: 0, kind: 'reset' })).epoch, 1);
  assert.equal(db.state.attempts.size, 0);
  assert.equal((await apply(db, { id: 'op-attempt-2', epoch: 0, kind: 'attempt', value: attempt })).status, 'stale');
});
