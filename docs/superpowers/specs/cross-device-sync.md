# Learn Splash cross-device sync

## Goal

The same Learn Splash URL shows one student's results, unfinished quizzes, and last place on any signed-in device. The app remains usable offline after the first sign-in. No email or phone number is required.

## Profile and first run

- One private, reusable access code is set as `LEARN_SPLASH_ACCESS_CODE` in Vercel's server-side environment. It is never bundled into browser JavaScript, a URL, or a committed file.
- A first-time visitor enters the code and the student's name. The server verifies the code and issues a long-lived, HttpOnly, Secure, SameSite=Lax session cookie. Later visits on that device resume without re-entering the code until the session expires or is cleared. Another device enters the same code and sees the same profile.
- A new IndexedDB name starts an empty local profile. The old `class7PracticeDB` is not read, migrated, or deleted. The first signed-in device creates the new remote profile; subsequent devices download it. No historical attempts are reclaimed.
- The name belongs to the synced profile. Sign-out clears only the session and local cache; it does not delete the remote profile.

## Data and sync

- Store completed attempts by immutable attempt ID. Keep the full question objects, answers, scores, and timestamps so past reviews remain valid as the question bank changes. Progress numbers remain derived from attempts.
- Store an independent active-quiz slot for each quiz type, including question order, answers, current position, and modification revision. Completing a quiz saves its attempt and removes its active slot atomically on the server.
- Store the student's name and a safe last route (`home`, `practice`, `tests`, `progress`, or a currently valid chapter/quiz/result/review route). Never auto-resume a quiz whose active slot no longer exists.
- IndexedDB is the offline cache and holds a durable outbox of local changes. Each queued operation has a client-generated unique ID; the server deduplicates retries. Sync uploads pending operations, then downloads changes, on launch, when connectivity returns, on page focus, and after local writes. Show `Saved on this device` until remote acknowledgment and `Synced` afterward.
- Completed attempts are additive. For concurrent changes to one active quiz slot, the server uses a revision check: reject a stale update, download the newer state, and offer the student a choice to keep the remote quiz or restart that quiz type. No silent overwrite of a Mid-Term Mock. A reset propagates as an explicit server operation so it cannot be undone by another device's stale outbox.
- Future chapters and questions remain defined in `data/syllabus.json` and `data/questions.json` or registered generator families. Sync stores outcomes, not the question bank; adding content does not require a schema migration.

## Server and deployment

- Add small `/api` Vercel Functions and a managed Postgres database (Neon via Vercel Marketplace). Keep the web UI as plain HTML/CSS/JS with no frontend build step. Server dependencies are confined to the API.
- Required server settings: `LEARN_SPLASH_ACCESS_CODE`, `DATABASE_URL`, and a separate session-signing secret or a session table with random hashed tokens. The database connection string stays server-side.
- Rate-limit failed code entries, compare secrets in constant time, validate request size/schema, and require same-origin requests for state changes. `/api` responses use `Cache-Control: no-store`; the service worker always bypasses `/api` rather than caching account data or login responses.
- GitHub Pages can still host a read-only/offline build, but it cannot provide same-origin `/api` endpoints. The synced app's canonical URL must be the Vercel deployment. Document this clearly before release.

## Acceptance

1. Fresh browser with old local data signs in and starts with zero attempts.
2. Complete a quiz on device A; device B shows the same result and derived totals.
3. Pause a Mid-Term Mock on A; B resumes the same questions and answers. Quick 10 remains independent.
4. Work offline on A; reopening A retains progress; reconnecting uploads it exactly once and B receives it.
5. Simultaneous edits to the same active quiz never silently replace answers.
6. Wrong code, expired session, malformed payload, duplicate upload, and server outage have clear behavior.
7. Existing question-bank and generator tests still pass; no API request is served by the service-worker cache.
