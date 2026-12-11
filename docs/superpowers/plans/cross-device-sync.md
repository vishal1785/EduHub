# Cross-Device Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a fresh Learn Splash profile follow one student across devices without email or phone sign-in.

**Architecture:** Vercel Functions authenticate a server-side access code and persist attempts, quiz slots, and profile state in Postgres. IndexedDB remains the offline cache and outbox; an authenticated sync protocol reconciles devices without importing the old database.

**Tech Stack:** Vanilla HTML/CSS/JS PWA, Vercel Node Functions, Neon Postgres, IndexedDB, Python/Chrome browser tests.

**Spec:** `docs/superpowers/specs/cross-device-sync.md`

## Global Constraints

- No email or phone number.
- No old IndexedDB data migration or deletion.
- No frontend build step; syllabus and static questions stay data-driven.
- Preserve separate active quizzes per type, including Mid-Term Mock.
- Show the complete diff and obtain user approval before committing or pushing.

## Review Focus

- Existing `class7PracticeDB` data must not appear in the fresh profile: covered in Task 2.
- Duplicate network delivery must not duplicate scores: covered in Task 1.
- Two devices editing the same mock must not silently lose work: covered in Task 3.
- Offline edits must survive browser restart and sync later: covered in Task 3.
- PWA cache must not intercept authenticated API traffic: covered in Task 4.

---

### Task 1: Server profile, authentication, and persistence

**Files:** Create `api/session.js`, `api/sync.js`, `server/db.js`, `server/auth.js`, `db/schema.sql`, `package.json`; test with API integration tests under `tests/`.

**Interfaces:** `POST /api/session` accepts the access code and returns profile metadata with a session cookie. `GET /api/session` validates the cookie. `POST /api/session/logout` clears it. `GET /api/sync?cursor=...` returns changes; `POST /api/sync` accepts idempotent operations and returns accepted IDs, conflicts, and new cursor.

- [ ] Write failing API tests for valid/invalid code, session expiry, oversized input, and duplicate operation IDs.
- [ ] Run tests and confirm the intended failures.
- [ ] Implement schema, sessions, code verification, rate limiting, and an operation transaction with idempotency.
- [ ] Re-run API tests until green.

### Task 2: Fresh local profile and sign-in

**Files:** Modify `js/storage.js`, `js/app.js`, `css/style.css`; create `js/sync.js`; update `tests/storage.html`, `tests/smoke.html`.

**Interfaces:** `storage` retains its current quiz/attempt methods against a new database name and adds outbox methods. `sync.signIn(code)`, `sync.loadSession()`, and `sync.signOut()` connect the UI to `/api/session`.

- [ ] Write a failing browser test proving old database attempts do not enter the new profile and code sign-in opens the welcome/name flow.
- [ ] Run it and confirm the expected failure.
- [ ] Implement the new database name, access screen, persisted signed-in state, and student name sync.
- [ ] Re-run browser tests until green.

### Task 3: Offline sync, conflict handling, and last seen

**Files:** Modify `js/storage.js`, `js/sync.js`, `js/app.js`, `js/progress.js` only if necessary; add sync browser/API tests.

**Interfaces:** All local mutations enqueue operations; `sync.flush()` sends pending operations and applies server changes. A conflict response names the quiz type and remote revision; the UI resolves it explicitly. `sync.status()` drives the offline/synced label.

- [ ] Write failing tests for cross-device result totals, independent quiz slots, stale quiz revision conflicts, retry deduplication, offline restart, reset propagation, and last-route restoration.
- [ ] Run tests and confirm their specific failures.
- [ ] Implement outbox upload/download and conflict UI, retaining full question objects in attempts and active quizzes.
- [ ] Re-run tests until green.

### Task 4: Deployment, PWA, and release checks

**Files:** Modify `service-worker.js`, `vercel.json`, `README.md`, `tests/run.py`; add `.env.example` (names only, no secrets).

- [ ] Write a failing test that `/api/*` is network-only and unauthenticated/offline responses are not cached.
- [ ] Run it and confirm the expected failure.
- [ ] Add API bypass and no-store headers; document Vercel/Neon setup, access-code rotation, local development, and future chapter/question updates.
- [ ] Run the full test suite, `node --check` for all JS, and a local browser smoke check.
- [ ] Present the diff and test results to the user. Wait for approval before any commit, push, or production deployment.
