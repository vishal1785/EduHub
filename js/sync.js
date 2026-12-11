import { storage } from './storage.js';

const LOCAL = location.hostname.endsWith('.github.io') || (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) && !new URLSearchParams(location.search).has('sync'));
let signedIn = false;
let running = false;
let timer = null;
let status = 'offline';

async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    credentials: 'same-origin', cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Sync is unavailable');
    error.status = response.status;
    throw error;
  }
  return body;
}

async function start() {
  if (LOCAL) return { local: true };
  try {
    await api('session');
    signedIn = true;
    await storage.setSetting('signedIn', true);
    const snapshot = await api('sync');
    const pending = await storage.getOutbox();
    const known = pending.length ? await storage.getSetting('syncRevisions', []) : snapshot.active;
    storage.enableSync(snapshot.epoch, known);
    await storage.applyRemote(snapshot);
    status = 'synced';
    schedule();
    return { signedIn: true };
  } catch (error) {
    if (error.status === 401) return { signedIn: false };
    if (await storage.getSetting('signedIn', false)) {
      signedIn = true;
      storage.enableSync(await storage.getSetting('syncEpoch', 0), await storage.getSetting('syncRevisions', []));
      status = 'offline';
      return { signedIn: true, offline: true };
    }
    return { signedIn: false, offline: true };
  }
}

async function login(code) {
  if (LOCAL) return;
  await api('session', { method: 'POST', body: JSON.stringify({ code }) });
  signedIn = true;
  await storage.setSetting('signedIn', true);
  const snapshot = await api('sync');
  storage.enableSync(snapshot.epoch, snapshot.active);
  await storage.applyRemote(snapshot);
  await storage.setSetting('syncEpoch', snapshot.epoch);
  await storage.setSetting('syncRevisions', snapshot.active);
  status = 'synced';
}

async function logout() {
  if (!LOCAL && navigator.onLine) await api('logout', { method: 'POST', body: '{}' });
  signedIn = false;
  storage.disableSync();
  await storage.clearLocalProfile();
  await storage.setSetting('signedIn', false);
  status = 'offline';
}

async function flush() {
  if (LOCAL || !signedIn || running || !navigator.onLine) return;
  running = true;
  try {
    const pending = await storage.getOutbox();
    const conflicted = new Set();
    for (const item of pending) {
      if (conflicted.has(item.quizType)) { await storage.removeOutbox(item.id); continue; }
      const op = { ...item };
      if (['active', 'clearActive', 'finish'].includes(op.kind)) op.baseRevision = storage.getRevision(op.quizType);
      const result = (await api('sync', { method: 'POST', body: JSON.stringify({ operations: [op] }) })).outcomes[0];
      if (result.status === 'stale') {
        await storage.clearLocalProfile();
        signedIn = false;
        location.reload();
        return;
      }
      if (result.status === 'conflict') {
        conflicted.add(op.quizType);
        const keep = window.confirm(`This ${op.quizType} quiz changed on another device. Press OK to keep this device's version, or Cancel to use the other device's version.`);
        await storage.removeOutbox(item.id);
        storage.setRevision(op.quizType, result.revision);
        if (keep) {
          const quiz = await storage.getActiveQuiz(op.quizType);
          if (quiz) await storage.queueOperation(storage.syncOperation('active', { quizType: op.quizType, baseRevision: result.revision, value: quiz }));
          else await storage.queueOperation(storage.syncOperation('clearActive', { quizType: op.quizType, baseRevision: result.revision }));
        }
        continue;
      }
      if (result.revision !== undefined) storage.setRevision(op.quizType, result.revision);
      if (result.epoch !== undefined) storage.setSyncEpoch(result.epoch);
      await storage.removeOutbox(item.id);
      if (result.revision !== undefined) await storage.setSetting('syncRevisions', [...new Set(['practice','quick10','mock','weak'])].map(quizType => ({ quizType, revision: storage.getRevision(quizType) })));
    }
    const snapshot = await api('sync');
    await storage.applyRemote(snapshot);
    await storage.setSetting('syncEpoch', snapshot.epoch);
    await storage.setSetting('syncRevisions', snapshot.active);
    status = (await storage.getOutbox()).length ? 'pending' : 'synced';
    window.dispatchEvent(new CustomEvent('learn-splash-synced', { detail: snapshot }));
  } catch (error) {
    status = 'offline';
    if (error.status === 401) { signedIn = false; storage.disableSync(); location.reload(); }
    else console.warn('Sync will retry:', error);
  } finally {
    running = false;
    if (status === 'pending' && navigator.onLine) schedule();
  }
}

function schedule() {
  if (LOCAL || !signedIn) return;
  status = 'pending';
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
}

window.addEventListener('learn-splash-change', schedule);
window.addEventListener('online', schedule);
window.addEventListener('focus', schedule);

export const sync = { start, login, logout, flush, schedule, status: () => status, isLocal: () => LOCAL, isSignedIn: () => signedIn };
