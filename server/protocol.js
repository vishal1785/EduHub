import { timingSafeEqual } from 'node:crypto';

export function safeCodeEqual(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseCookie(header = '', name) {
  const part = header.split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : null;
}

export function validateOperation(op) {
  if (!op || typeof op !== 'object' || !/^[a-zA-Z0-9_-]{8,100}$/.test(op.id || '')) throw new Error('Invalid operation ID');
  if (!Number.isSafeInteger(op.epoch) || op.epoch < 0) throw new Error('Invalid profile generation');
  if (op.kind === 'attempt' || op.kind === 'finish') {
    const a = op.value;
    if (!a || typeof a.id !== 'string' || a.id.length > 100 || !Number.isInteger(a.total) || a.total < 1 || !Number.isInteger(a.score) || a.score < 0 || a.score > a.total || !a.completedAt || !Array.isArray(a.questions) || !Array.isArray(a.answers)) throw new Error('Invalid attempt');
    if (op.kind === 'finish' && (!['practice', 'quick10', 'mock', 'weak'].includes(op.quizType) || !Number.isSafeInteger(op.baseRevision) || op.baseRevision < 0)) throw new Error('Invalid finished quiz');
  } else if (op.kind === 'active' || op.kind === 'clearActive') {
    if (!['practice', 'quick10', 'mock', 'weak'].includes(op.quizType)) throw new Error('Invalid quiz type');
    if (!Number.isSafeInteger(op.baseRevision) || op.baseRevision < 0) throw new Error('Invalid quiz revision');
    if (op.kind === 'active' && (!op.value || op.value.quizType !== op.quizType || !Array.isArray(op.value.questions) || !Array.isArray(op.value.answers))) throw new Error('Invalid active quiz');
  } else if (op.kind === 'name') {
    if (typeof op.value !== 'string' || op.value.length > 24) throw new Error('Invalid name');
  } else if (op.kind === 'route') {
    if (typeof op.value !== 'string' || !/^#\/(home|practice|tests|progress|more|subject\/[\w-]+|chapter\/[\w-]+|quiz\/(practice|quick10|mock|weak)|(?:result|review)\/[\w-]+)$/.test(op.value)) throw new Error('Invalid route');
  } else if (op.kind !== 'reset') {
    throw new Error('Invalid operation kind');
  }
  if (JSON.stringify(op).length > 200000) throw new Error('Operation too large');
  return op;
}
