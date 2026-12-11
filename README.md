# Learn Splash

**Version 5.0**

A mobile-first, offline-capable practice app for Grade 7 CBSE - Maths, Science, SST,
English, Hindi, German and ICT. Vanilla HTML/CSS/JS with no frontend build step.
The Vercel app uses a private family access code and Neon Postgres to sync
results, unfinished quizzes, and the last page across devices. IndexedDB keeps
an offline copy after first sign-in. No email or phone number is used.

### Books this is built against

The syllabus configuration in `data/syllabus.json` follows the mid-term
syllabus for these prescribed Grade 7 (2026-27) books:

| Subject | Book | Publisher |
| --- | --- | --- |
| English | Poorvi | NCERT |
| English (grammar) | Burlington Everyday Grammar 7 | Burlington |
| SST | Exploring Society: India and Beyond, Parts 1 & 2 | NCERT |
| Maths | Ganita Prakash, Parts I & II | NCERT |
| Maths (reference) | R.D. Sharma Mathematics 7 | R.D. Sharma |
| Science | Curiosity | NCERT |
| Science (reference) | Lakhmir Singh's Science 7 | S. Chand |
| Hindi | Malhar | NCERT |
| Hindi | Saptarshi | Saraswati |
| ICT | Terabytes | Cambridge |
| German | Hallo Deutsch 2 / Hallo Deutsch plus Neu A2 | Goyal |
| Skills | Kaushal Bodh | NCERT |

Questions are written to the **topics** of these chapters. Apart from the nine
chapters in section 6c, they are original practice questions - they are not
copied from, and do not reproduce the exercises of, any of these books.

---

## 1. Running it locally

Browsers block `fetch()` of local JSON files when you open `index.html` straight
from disk (`file://...`), so run a tiny local server instead - no installation
beyond Python (already on most machines) is needed:

```bash
cd learn-splash
python serve.py
```

Then open **http://localhost:8000**. `serve.py` also prints your machine's LAN
address, which is how to open the app on a phone on the same Wi-Fi.

> **Use `serve.py`, not `python -m http.server`.** `http.server` sends a
> `Last-Modified` header but no `Cache-Control`, so the browser applies
> "heuristic freshness" and reuses files without asking whether they changed.
> On an app of plain ES modules that bites hard: you edit `css/style.css`,
> reload, and get the stylesheet from ten minutes ago rendering your new
> markup unstyled - or a mix of old and new modules, where one missing export
> stops the whole app loading. `serve.py` sends `Cache-Control: no-store`, so
> what you see is always what is on disk.

Alternatives if you don't have Python: `npx serve` (needs Node.js), or the
"Live Server" extension in VS Code.

> **The offline service worker is deliberately switched off on localhost.**
> While you are editing plain ES modules, a service worker only gets in the
> way: it serves the copy it saved earlier, so you see a stale app - or, if it
> hands back a module that no longer matches the others, a blank "Loading…"
> screen instead of your edit. Any worker left over from an earlier version is
> torn down automatically on the next localhost load. To exercise offline
> behaviour locally, serve the app from your machine's LAN IP rather than
> `localhost`; that path registers normally on Vercel.

> Opening `index.html` directly by double-clicking it will show a "Couldn't
> load app data" message in most browsers - this is expected and is explained
> on-screen. Always use a local server for local testing. The synced app is
> served from Vercel over `https://`.

---

## 2. Project structure

```
learn-splash/
├── index.html            # App shell + bottom navigation
├── serve.py              # Local dev server with caching disabled
├── manifest.json         # PWA metadata (installable on phone)
├── service-worker.js     # Offline caching
├── css/
│   └── style.css         # Entire design system
├── js/
│   ├── app.js             # Routing + all screen rendering ("glue")
│   ├── storage.js         # IndexedDB abstraction (the only file that touches IndexedDB)
│   ├── quiz.js             # Quiz engine: building quizzes, shuffling, scoring
│   ├── generators.js      # Dynamic question generators for computable chapters
│   ├── progress.js        # Turns stored attempts into accuracy/streak/weak-area stats
│   └── ui.js               # Small render helpers (progress rings, toasts, dialogs)
├── data/
│   ├── subjects.json       # The 7 subjects (id, name, icon, color)
│   ├── syllabus.json       # Chapter list per subject - edit this to add/remove chapters
│   ├── questions.json      # The question bank - edit this to add questions
│   └── config.json         # Tunable thresholds & mock-test question counts
├── api/                  # Vercel Functions: code session + profile sync
├── server/               # Shared API helpers (not HTTP routes)
├── db/schema.sql         # Neon Postgres schema
├── vercel.json           # Cache headers for static assets and API
├── icons/
│   ├── icon.svg            # Source of truth for the app icon
│   ├── icon-192.png        # Rasterised from icon.svg - do not edit directly
│   └── icon-512.png
├── tests/
│   ├── run.py              # Runs every suite in headless Chrome - `python tests/run.py`
│   ├── verify.html         # Unit suite: bank, generators, quiz engine
│   ├── storage.html        # IndexedDB: attempt history, resumable quizzes
│   └── smoke.html          # Drives the real app in a browser
└── README.md
```

---

## 3. How storage works

The Vercel deployment stores the shared profile in **Neon Postgres**.
`js/storage.js` is still the only IndexedDB abstraction and keeps an offline
copy on each device. Version 5 uses a new `learnSplashSyncDB`; the old
`class7PracticeDB` is neither read nor deleted. This is an intentional fresh
start. There are four local object stores:

- **`attempts`** - one record per completed quiz (score, answers, timestamps).
  This is the single source of truth; nothing else duplicates this data.
- **`activeQuiz`** - **one in-progress quiz per quiz type** (chapter practice,
  Quick 10, Mid-Term Mock, Needs Practice), each under the key
  `active:<type>`. Every time your son answers a question, the answer is saved
  immediately, so closing the browser mid-quiz never loses progress. Resuming
  shows the *exact* question order and position he left off at (the quiz is
  never re-shuffled on resume).

  Keeping a slot per type is what stops a half-finished 47-question Mid-Term
  Mock being wiped out by a stray tap on Quick 10. Home lists every quiz that
  is still in progress under "Continue Learning", and the Mid-Term Mock button
  changes to "Resume Mock" while one is unfinished. Starting a *second* quiz of
  the same type asks first, and dismissing that dialog resumes rather than
  discarding.

  Each record wraps the quiz as `{ id, quizType, savedAt, quiz }`. That
  matters: an earlier version stored the quiz directly, so the store's key
  (`"current"`) overwrote the quiz's own id - and since the finished quiz is
  saved to `attempts` under that id, **every completed test overwrote the
  previous one and the whole history held exactly one record**. `tests/storage.html`
  now fails if that regresses.
- **`settings`** - small key/value flags: the student's name (`studentName`),
  whether the welcome screen has been dealt with (`onboarded`), and a progress
  cache.
- **`outbox`** - operations saved while offline and uploaded after reconnecting.

  On first run, enter the family access code; then the app opens on a **welcome screen** asking for the student's
  name, which is then used to greet them on Home ("Hi, Aarav! 👋"). Skipping is
  allowed - the name is a nicety, not a login - and skipping still marks
  onboarding done so the screen is not shown again. The name can be changed
  any time from **More → Your Name**. Note that **Reset Progress deletes
  attempts, not the name**: resetting progress is not the same as forgetting
  who is using the app.

Progress statistics (accuracy, streaks, weak chapters) are **derived on the fly**
from `attempts` by `js/progress.js` rather than stored separately, so there's
never a risk of the two going out of sync.

---

## 4. How progress tracking works

`progress.js` exposes pure functions that take the full list of attempts and compute:

- **Overall accuracy** - correct ÷ total across every completed test.
- **Subject-wise accuracy** - grouped by subject name.
- **Chapter-wise accuracy** - grouped by `chapterId`, also tracking "last practised" date.
- **Weak areas** - chapters below `weakThreshold` (default 60%, in `data/config.json`),
  requiring at least 3 attempted questions so one unlucky guess doesn't
  mislabel a chapter.
- **Streak** - consecutive days (including today) with at least one completed test.

Change `weakThreshold` / `strongThreshold` in `data/config.json` any time -
no code changes needed. `appVersion` lives there too and is what the About
panel under **More** displays, so cutting a release is a one-line data edit
rather than a hunt through `js/`.

---

## 5. How to add questions / chapters

You should only ever need to touch files in `data/`:

**To add a question**, add an object to `data/questions.json`:

```json
{
  "id": "maths-ch4-q006",
  "subject": "Maths",
  "chapterId": "maths-ch4",
  "chapter": "Operation With Integers",
  "type": "mcq",
  "difficulty": "easy",
  "question": "What is (-5) + 9?",
  "options": ["-14", "-4", "4", "14"],
  "answer": 2,
  "explanation": "9 - 5 = 4. The positive number has the larger absolute value, so the result is positive.",
  "tags": ["integers", "addition"]
}
```

- `chapterId` **must** match an `id` in `data/syllabus.json` for that subject.
- `answer` is the zero-based index into `options` (so `2` = the 3rd option).
- Only `"type": "mcq"` is implemented today. The engine (`quiz.js`) is written
  generically so true/false, fill-in-the-blank, numerical, matching, etc. can
  be added later by teaching `gradeAnswer()` in `quiz.js` how to grade each
  new type - no other file needs to change.

**To add or rename a chapter**, edit `data/syllabus.json`. Any chapter with
neither questions in `questions.json` nor a generator in `js/generators.js`
automatically shows "Content coming soon" in the app instead of breaking or
being hidden - you never need to touch UI code.

**To make a chapter generate questions dynamically**, give it a `generators`
field naming one or more of the families built into `js/generators.js`:

```json
{ "id": "maths-ch6", "number": 6, "name": "Working With Fractions",
  "description": "Operations on fractions.",
  "generators": ["fractions"] }
```

Available families: `hcf-lcm-factors`, `integer-operations`,
`arithmetic-expressions`, `fractions`, `decimals`, `lines-and-angles`,
`excel-formulas`. A chapter may list several, and the same family may be used
by more than one chapter. Remove the field and the chapter falls back to the
static bank.

> **Adding, removing, renaming or renumbering a chapter never requires a code
> change.** Chapter ids, names and subjects are read from `data/syllabus.json`
> at runtime - nothing in `js/` holds a list of chapters. If you mistype a
> family name the app logs a clear warning in the browser console and
> `tests/verify.html` fails, rather than the chapter silently going quiet.

> Note: for a chapter that generates, adding entries to `questions.json` has no
> visible effect - the generated output is used instead. Their handful of static
> entries are kept only as a fallback if generation ever fails.

**To add a subject**, add an entry to `data/subjects.json` and a matching key
in `data/syllabus.json`.

---

## 6. Where questions come from

There are two sources, chosen per chapter.

### 6a. Generated questions (fresh every time)

Nine chapters produce **brand-new randomised questions on every quiz**, rather
than replaying a fixed list. These are the chapters where the correct answer can
be *computed*, so it can be guaranteed correct without a textbook:

| Chapter | Family (in `syllabus.json`) | What is generated |
| --- | --- | --- |
| Maths 3 - Finding Common Grounds | `hcf-lcm-factors` | HCF, LCM, factors, factor counts |
| Maths 4 - Operation With Integers | `integer-operations` | +, -, x, / with negatives, number line |
| Maths 5 - Arithmetic Expression | `arithmetic-expressions` | BODMAS, brackets, multi-step expressions |
| Maths 6 - Working With Fractions | `fractions` | +, -, x, /, comparing, fraction of a quantity |
| Maths 7 - A Peak Beyond The Point | `decimals` | decimal arithmetic, place value, comparing |
| Maths 10 - Parallel and Intersecting Lines | `lines-and-angles` | complements, linear pairs, transversal angles |
| ICT 2 - Calculations in Excel 2016 | `excel-formulas` | SUM / AVERAGE / MAX / MIN / COUNT, cell references |
| Science 8 - Measurement of Time and Motion | `speed-time-motion` | speed = distance/time, average speed over two legs, pendulum time period |
| German Grammar | `german-verb-conjugation` | irregular and separable verb conjugation, drilled across all six pronouns |

`speed-time-motion` is the first generator family written for a Science
chapter, added once a real school worksheet on time and motion showed how
computable this topic actually is - the same reasoning that put Maths word
problems into generators applies here too.

`german-verb-conjugation` is the first non-Maths, non-Science generator
family, built from a school worksheet listing 8 irregular and 18 separable
verbs across all 6 pronouns. Unlike the numeric families, it draws from a
fixed table rather than an unbounded range, so it has a hard ceiling of 156
distinct questions (26 verbs x 6 pronouns) - still far more than the 14
questions the chapter's static bank held before it existed.

Each Maths chapter also opts into a **word-problem** family
(`word-problems-hcf-lcm`, `word-problems-integers`, `word-problems-bodmas`,
`word-problems-fractions`, `word-problems-decimals`, `word-problems-angles`).
These use the contexts a Grade 7 paper actually uses - bells ringing together,
stacking library books, submarine depths, litres per kilometre, a salary spent
in fractions, angles on a straight line given as (4x + 7)° - with fresh numbers
every time. Because they are separate families, the mix can be changed from
`data/syllabus.json`: drop a name to remove word problems from a chapter, or
list one twice-over on a chapter that needs more of them.

Each Maths chapter's base family was also extended with a handful of skills
taken straight from real Dhruv Global School worksheets, once those became
available - concepts the original generators did not cover at all:

| Family | New skill added | Worksheet it came from |
| --- | --- | --- |
| `arithmetic-expressions` | counting the terms in an expression | Term-1 Worksheet 1 |
| `arithmetic-expressions` | translating a word phrase into an expression | Term-1 Worksheet 1 |
| `arithmetic-expressions` | the a×b − a×c = a×(b−c) shortcut | Term-1 Worksheet 1 |
| `fractions` | the reciprocal of a fraction, and of 1 and 0 | Gr7 Fractions Worksheet |
| `decimals` | using a whole-number fact to place a decimal point | Gr7 Fractions & Decimals WS-2 |
| `lines-and-angles` | the basic triangle angle-sum property | Gr7 Lines and Angles WS |
| `lines-and-angles` | "are these two lines parallel?" reasoning | Gr7 Lines and Angles WS |
| `word-problems-hcf-lcm` | LCM with a remainder ("leaves remainder r in each case") | Actual Term-1 mid-term paper |
| `word-problems-hcf-lcm` | counting coincidences of a repeating event in a time window | Actual Term-1 mid-term paper |
| `lines-and-angles` | splitting a straight angle in a given ratio | Actual Term-1 mid-term paper |
| `lines-and-angles` | reflex angles | Actual Term-1 mid-term paper |
| `fractions` | the reciprocal of a mixed number | Actual Term-1 mid-term paper |
| `arithmetic-expressions` | the three-term distributive-law shortcut | Actual Term-1 mid-term paper |
| `arithmetic-expressions` | three-deep nested grouping symbols (`()`, `{}`, `[]` together) | Actual Term-1 mid-term paper |

That last batch of seven came from checking the app directly against a real
mid-term paper (not a worksheet used to seed content, but an actual exam
Mahaan sat) once his marks came back lower than expected. Most of the paper
was already covered; these were the specific gaps. A few things on that
paper still have no equivalent here on purpose: multi-line geometry figures
that need an actual diagram ("find x, y and z", "show that AB is parallel to
EF"), and the True/False, Assertion-Reason, Match-the-Following and
multi-part case-study *formats* themselves, since the app is built around
single 4-option MCQs throughout rather than replicating a worksheet's answer
format question by question.

Which chapters appear in this table is decided entirely by
`data/syllabus.json`, not by any list inside `js/`.

This is what fixed the "same four questions every time" problem: forty rebuilds
of a single chapter produce **300-400 distinct questions** for the numeric
families (the fixed-table `german-verb-conjugation` family tops out around
its 156-question ceiling instead), and two quizzes taken back to back
typically share none at all.

All arithmetic in `generators.js` is done on **integers** - decimals are carried
as scaled integers and only turned into text at the last moment - so
floating-point error can never make a generated answer wrong.

Every other chapter stays on the hand-written bank on purpose, for the same
reason `speed-time-motion` above was the exception rather than the rule: a
generator can compute `17 x 4` or `distance ÷ time`, but it cannot invent a
verifiable fact about a Hindi poem or a chapter on acids and bases, so
inventing one would be worse than having no question at all.

### 6b. The hand-written bank

`data/questions.json` holds **747 questions**. 674 of them back the 36 chapters
that have no generator; the remaining 73 sit in generated chapters as a fallback
that is only used if generation ever fails. Every bank-backed chapter has at
least 12 questions, so a 10-question quiz is never simply the whole bank in a
different order.

Most of these are original questions written for practice - **not** copied
from any textbook or third-party bank.

A smaller set (the literature MCQs, and the example sentences used in the
pronoun/adjective/tense grammar questions) comes from real Dhruv Global School
worksheets that carried their own answer key - literature MCQs with the correct
option in bold, grammar and tense worksheets marked "\_AK". To be plain about
what "from the worksheet" means here: the literature MCQs use that exact
question and option wording, since the worksheet had already written them as
finished multiple-choice questions with a verified answer; the grammar
questions reuse the worksheet's example sentences (also verbatim, since those
are what the school's own answer keys judged), but the four options and the
explanation for each were newly written for this app, since the source
worksheets asked those as fill-in-the-blank or identify-the-word items rather
than as MCQs.

The SST and Science questions added after that (Civics, Geography and History
revision worksheets; Acids/Bases/Salts, Electric Circuits, Physical & Chemical
Changes, Adolescence, and Time and Motion) follow a third pattern: none of
their wording is copied. The worksheets' own MCQs and assertion-reason pairs
were used only to establish which fact was correct - each assertion-reason
pair became one ordinary "why" MCQ here, keeping the same true statement and
the same false distractor the worksheet's own Reason line was built to catch.
One assertion-reason pair, whose verified answer was "both statements are
false", was left out entirely, since the app's four-option format has no
combination that means that.

The Hindi अपठित गद्यांश (`hindi-apathit`) questions follow the same
none-of-the-wording-is-copied pattern, built from two unseen-passage
worksheets: the passage text itself is reproduced verbatim (it has to be, for
the comprehension questions to be answerable), but every question, option and
explanation is freshly written from it.

The German additions use two different sourcing rules depending on what the
worksheet actually licensed. The verb-conjugation table (8 irregular + 18
separable verbs) is a fixed set of grammatical facts, so it was turned into
the `german-verb-conjugation` generator described above, plus a handful of
hand-written vocabulary and preposition-case questions built from the same
worksheet's other examples. The "Was gibt es im Fernsehen?" / "Um wie viel Uhr
stehst du auf?" worksheet, by contrast, opens with an explicit warning that
its sample answers are illustrative only ("Similar questions will be asked in
the exam. NOT SAME") - so none of its specific example sentences were quizzed
as facts, only its vocabulary and grammar patterns were reused. A separate
worksheet, "Mein Tagesablauf", gives a fixed daily-routine passage rather than
a variable example, so that one was used the same way as the Hindi passage:
reproduced verbatim, with fresh comprehension questions built from its facts.

### 6c. Every chapter now has content

All 45 chapters are practisable. The last two gaps — *Say the Right Thing* and
*My Brother's Great Invention* — were filled once photographs of those pages of
*Poorvi* were available.

That wait was worth it. The third-party question bank had hedged on both
chapters ("the family pets (dog/cat)", "burnt dish or inappropriate item",
"laboratory or workshop"), and the actual texts show why: its author had not
read them. *Say the Right Thing* is not a prose story about a dinner party at
all — it is a **play** by G.C. Thornley in which a girl called Mary greets her
mother's guests and insults every one of them by accident. *My Brother's Great
Invention* is not about a machine exploding in a garage — it is Anita Rau
Badami's story of a burglar alarm that soaks the wrong person and a time
machine that a thief may or may not have vanished into. Questions written from
the bank's guesses would have been confidently wrong.

The app still supports empty chapters: any chapter with no questions and no
generators shows "Content coming soon" automatically, so adding one to
`data/syllabus.json` before its content exists is safe.

A 45th chapter, **अपठित गद्यांश** (`hindi-apathit`, unseen passage
comprehension), was added later once real school worksheets on that skill were
available. It did not fit any of the existing Hindi chapters - it is a reading
skill, not a set text or a grammar topic - so it is a plain entry in
`data/syllabus.json` with no code change anywhere, exactly the guarantee this
project has kept since chapters became data-driven. Its questions embed a full
passage before the actual question, separated by a blank line in the source
text (`\n\n`); `.question-text` and `.qtext` in `css/style.css` use
`white-space: pre-line` so that renders as a real paragraph break instead of
collapsing into one run-on line.

---

## 7. Deploying

### Vercel (primary)

The browser app remains plain static files. Vercel also runs the `api/`
functions and installs the locked `pg` dependency for them.

1. Add **Neon Postgres** to this Vercel project from Vercel Marketplace.
2. Run `db/schema.sql` in Neon's SQL editor. The schema creates one shared profile.
3. In Vercel project settings, set `LEARN_SPLASH_ACCESS_CODE` to a unique random
   code of at least 16 characters. Keep it private. Neon supplies `DATABASE_URL`.
4. Redeploy after the environment variables are set. Open the Vercel URL and
   enter the same code on each device. There is no email or phone login.

Changing `LEARN_SPLASH_ACCESS_CODE` invalidates old sessions on their next API
request. Share the new code only with the devices that should regain access.

For local API testing, use `vercel dev`, provide the two variables in a local
ignored `.env.local`, and open `http://localhost:3000/?sync=1`. Without `?sync=1`,
localhost uses the offline-only development mode so the browser suites can run
without a database. Do not use `serve.py` to test cross-device sync: it serves
only static files.

`vercel.json` sets `/api/*` to `no-store`; the service worker bypasses those
paths. Static assets still use revalidation headers.
`vercel.json` sets the cache headers that matter: `js/`, `css/`, `data/`,
`index.html`, `manifest.json` and `service-worker.js` are all sent with
`max-age=0, must-revalidate`.

That is deliberate rather than fussy. The app is plain ES modules, so if a
browser is allowed to reuse an old `js/ui.js` next to a new `js/app.js` the
module graph fails to link and the app does not start at all. Revalidating
means the browser always gets one consistent set; the service worker still
provides offline support from its own atomic snapshot.

Pushing to the connected branch deploys automatically.

**To rename the Vercel project** (the app is now Learn Splash, so the old
`eduhub` deployment name no longer fits):

1. Vercel dashboard → the project → **Settings → General**.
2. Change **Project Name** to `learn-splash` and save.
3. The production URL becomes `https://learn-splash.vercel.app`. Vercel keeps
   serving the previous domain for a short while, but update any bookmark or
   home-screen shortcut, since a renamed project's old URL is eventually
   released and could be claimed by someone else.
4. If the phone already has the app installed, remove the shortcut and re-add
   it from the new URL - an installed PWA is tied to the origin it came from,
   so it will not follow the rename.

### GitHub Pages

GitHub Pages cannot run the `/api` functions. A Pages copy runs in local-only
mode and **does not share progress**. Use the Vercel URL as the canonical
install and bookmark URL. Add future chapters in `data/syllabus.json` and
questions in `data/questions.json`, then deploy the updated static files;
the shared results remain in Postgres.

### Updating a device that is already installed

`service-worker.js` caches the app so it works offline. **Bump `CACHE_NAME`
whenever any cached file changes** - that is what tells installed devices to
fetch the new set - **and move `index.html`'s `css/style.css?v=` to the same
number**. They are two halves of one idea, and when they drift a browser can
pair new markup with an old stylesheet and render the app unstyled. That has
happened once here, so `tests/run.py`'s pre-flight fails if the two disagree.

The cache is only ever written as a whole, by `cache.addAll()` during install,
and never per request. That matters more than it sounds: the app is plain ES
modules with no build step, so `js/app.js` and `js/storage.js` must always be
served as one matching set. An earlier version refreshed each file
individually in the background, and those refreshes race - a device could end
up holding a **new `app.js` next to an old `storage.js`**, which broke the app
with `storage.getActiveQuizzes is not a function`. Writing the cache
atomically makes that impossible: whatever is cached is always one consistent
snapshot.

If a device ever does get stuck on a stale version, **More → Update App**
clears the offline cache, drops the service worker and reloads. It does not
touch saved progress, which lives in IndexedDB.

**The boot watchdog.** There is one failure that More → Update App cannot help
with: if a stale cached module is missing an export that `js/app.js` imports,
the module graph fails to *link*, so none of the app's JavaScript runs at all -
no error screen, no working navigation, just "Loading your practice app…"
for ever. `index.html` therefore carries a small inline classic script (no
imports, so it always runs) that waits 8 seconds for `window.__APP_READY` and,
if it never arrives, replaces the placeholder with a **Clear cache & reload**
button. `tests/run.py`'s pre-flight fails if that watchdog is removed.

---

## 8. Explaining a wrong answer

Every word problem carries a `simpler` field: the same solution broken into
short, plain-language steps. The app shows it **only when the answer was
wrong**, under a "Let's break it down" heading, and repeats it in Review for
the questions that were missed. A student who answered correctly does not need
the scaffolding; one who did not needs more than being told the right letter.

The steps aim at the misconception rather than the arithmetic — that "greatest
number per stack" means HCF and not LCM, that the question asked for girls when
you worked out boys, that "complete shirts" means rounding down. They are
generated alongside the numbers, so they always match the question in front of
the student.

To add steps to a hand-written question in `data/questions.json`, give it a
`"simpler": ["step one", "step two"]` array. It is optional; questions without
one simply show the usual explanation.

## 9. The app icon

`icons/icon.svg` is the source of truth: a droplet for the *splash*, an open
book cut into it for the *learn*, and the app's own palette - deep forest-teal
ground, paper-cream mark, coral accent - so the icon and the UI read as one
thing. Everything sits inside the central 80% of the canvas so it survives
being cropped to a circle or squircle as a maskable icon.

`icon-192.png` and `icon-512.png` are rasterised from it. **Edit the SVG and
re-render; never edit the PNGs directly.** To re-render, open the SVG in a
browser and export at 192 and 512, or use any SVG-to-PNG tool.

## 10. Backup & restore

**More → Export Data** downloads a JSON backup. The synced deployment starts
with an empty profile and does not import old backups. The local-only
development mode retains the existing Import Data flow.

---

## 11. Tests

The browser app has no build step. Its suites run **in a real browser against
the real ES modules**. The API also has Node tests. Run both:

```bash
python tests/run.py
npm test
```

It runs a static pre-flight, then starts a local server and drives headless
Chrome (or Edge) through three browser suites, printing the results; the exit
code is 0 only if everything passed.

**Pre-flight (no browser needed).** Five static checks, each added after a real
failure. It verifies that the boot watchdog above is still present and wired
up, that every `storage.x()` / `quizEngine.x()` /
`progressEngine.x()` call in `js/` resolves to something that module actually
exports, that every `import { … } from "./x.js"` names a real export - both of
which catch an "is not a function" crash in the source rather than in the
browser - and that `service-worker.js` precaches every app file, since a module
missing from that list is what let two versions drift apart in the first place.
(`storage.html` and `smoke.html` need the runner's server, which holds each
page's load event open until it reports back - without that, headless Chrome
dumps the DOM while the app is still waiting on IndexedDB.)

**`tests/verify.html` - 156 checks.**

- `data/questions.json` is valid JSON with unique ids, four distinct options
  per question, an in-range answer index, a non-empty explanation, and a
  `chapterId` / `subject` / `chapter` that agree with `data/syllabus.json`.
- The correct answer is evenly spread across positions A-D, so a student
  cannot score by always picking the same letter.
- The generator wiring really is data-driven: the suite invents a chapter that
  exists nowhere in `js/`, gives it a family, and checks that it generates -
  which is the guarantee that you can add a chapter without touching code.
- **Every generated question is independently recomputed.** The suite parses
  the question back out of its own printed text and recalculates the answer
  using exact rational arithmetic, rather than trusting `generators.js`. On the
  last run, **16,000 generated questions were checked this way and 100% were
  correct** - a generator that starts producing wrong answers fails here rather
  than in front of a student.
- Freshness: back-to-back quizzes on a generated chapter share at most 3 of 10
  questions, and 40 rebuilds yield 300+ distinct questions per chapter.
- Quiz building for all 45 chapters, Quick 10 per subject, the Mid-Term Mock
  (per-subject counts honoured) and weak-area quizzes.
- Scoring at 100% / 0% / 50%, review pairing, resume across a save/load round
  trip, and backwards compatibility with attempts saved before questions were
  embedded.

**`tests/storage.html` - 37 checks.** Exercises `js/storage.js` against real
IndexedDB, and exists mainly to guard two regressions that both shipped once:
that finishing several quizzes leaves several attempts in history (not one), and
that an in-progress Mid-Term Mock survives starting a Quick 10, a chapter
practice and a weak-area quiz - keeping its answers, its id and its exact
question order. Also covers per-type clearing and an export/import round trip.

**`tests/smoke.html` - 65 checks.** Drives the actual app inside an iframe.
Three of those checks read *computed* style rather than text, because a stale
or missing stylesheet renders correct markup with no styling at all - which
looks broken to a human but passes every text-based assertion. It covers
onboarding (a first run is sent to the welcome screen even when the URL asks
for `#/home`, Get Started stays disabled until a name is typed, and Home then
greets by that name), renaming from More, and:
every screen renders, an empty chapter shows "Content coming soon" with no
Practise button, and a full 10-question quiz on a *generated* chapter is played
through to its result and review screens. That last one matters most - a
generated question exists only inside the saved attempt, so if the app ever went
back to looking questions up by id in the static bank, every review entry would
read "no longer available" and this suite would fail.

It also walks through the mock-versus-Quick-10 case in the real UI: answer three
questions of the 47-question mock, leave, start a Quick 10, and check that Home
still offers the mock and that resuming it lands back on question 4.
