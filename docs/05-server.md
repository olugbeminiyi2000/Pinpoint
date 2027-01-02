# Layer 5: the server

Last updated: 26 Dec 2026, M3 step 17 (whole-flow tests for an invite, a key, a review build and a deploy, D-147, D-148); step 7 (review builds and their manifests, D-115; step 6: fixes from commit messages, D-113; step 5: the widget signed in, D-109, D-110, D-111; steps 2 to 4: roles, people and invites, keys, D-102 to D-106; step 1: team mode with sign-in, and the inbox app it serves, D-093 and D-094; in M2: status and thread on the saved pages, D-089; in M1: saved-comments page, comment titles, possibly mixed pictures, local mode). Design: [design.md](../design.md) sections 9, 10, 11 and 13; decisions D-043, D-044, D-057, D-061, D-063, D-070, D-093, D-094, D-102 to D-106, D-109, D-113 and D-115.

## 1. What it does

The server keeps the comments. It gives each one a number ("SAMPLE-12"), works out which place in the code it is about, stores its pictures, and answers the widget. Later it also answers the inbox, the command line, CI and coding agents.

### Starting a review (D-227)

The inbox sends the registered origin to `POST /api/projects/:key/reviews`. A team server checks the inbox session and project access, then stores a hash of a one-minute code in the widget token table. The widget posts the code to `/api/reviews/exchange?project=shop` without sending cookies. The server verifies the browser origin, project and current access. One conditional database update exchanges the code hash for an eight-hour token hash. **End Review** revokes that token through the existing widget sign-out route. See [L-082](../learning-log.md#l-082-starting-a-review-in-another-tab).

## 2. Why it exists

A comment has to outlive the reviewer's browser tab, be numbered so people and agents can talk about it, and reach a developer's machine. Something shared has to hold it, and check everything it is sent, because it will be sent things by several programs.

## 3. Where it sits

- **In:** comments and pictures from the widget (layer 4).
- **Out:** numbered comments with their code location, and short-lived addresses to view pictures.
- **Behind it:** a database and a picture store ([layer 6](06-storage.md)).

## 4. How it works, step by step

**Step 1: check everything.** Each request body is checked against the shared schemas ([L-017](../learning-log.md#l-017-schemas-one-shape-checked-at-every-border)). A wrong one is refused with a plain message naming the field. The project's own text limit is checked too.

**Step 2: the same comment twice is one comment.** Each new comment carries a `client_id` the widget made for it. If a comment with that id already exists in the project, the server answers with it (status 200 instead of 201). This makes retries safe.

**Step 3: number it.** In the comment's transaction, one statement takes the project's next number and adds one, so two comments sent at the same moment never share a number ([L-018](../learning-log.md#l-018-transactions-and-locks-two-comments-at-the-same-moment)).

**Step 4: where in the code.** For a readable id (`src/app/page.tsx:13:6`, from `npm run dev:pinpoint`), the server reads the file, line and column from the id itself: where the element was **drawn**, every place it was **used**, and the **leading** place, the first one outside your shared folders. For a review build's short ids, it looks them up in the manifest (layer 2) that CI sent with `npx pinpoint upload-build`; a comment that arrives before its build says "none" and gets its places when the build arrives (D-115).

**Step 5: pictures, in two steps.** The widget asks for an upload address (`POST /api/uploads`), and the server answers with one that works for 10 minutes and only for that picture. The widget sends the picture to it with `PUT`. The server checks it is WebP of the announced size, and saves it. Viewing works the same way: `GET /api/files/:id` gives a 10-minute address. Each address is a signed ticket the server can check without remembering it ([L-019](../learning-log.md#l-019-signed-tickets-addresses-that-work-for-ten-minutes)).

**Step 6: who may call.** The browser lets a page talk to the server only if the server allows that page's origin ([L-006](../learning-log.md#l-006-origins-and-cors)). Each project lists its allowed origins.

**Step 7: the saved-comments page.** `/saved/sample` lists a project's comments, newest first; `/saved/sample/SAMPLE-3` shows one in full: the title if it has one (D-061), the text, what was picked, where it is in the code (each place as a file, line and column), both pictures with the picked box drawn over the whole-screen picture, the page, and the recorded requests, errors and steps. The server writes these pages itself, as plain HTML: every stored value is escaped and the browser is told to run no script on them ([L-024](../learning-log.md#l-024-escaping-showing-what-people-typed-as-text-never-as-code)). The widget's "Sent as …" notification links to the comment's page (D-057). The list shows one environment at a time, local first, with a tab and a count for each; a local comment says its lines are from the working copy when it was made, and shows the components that made the element ("Made by", D-070). From M2 it also shows where each comment stands: its status in words with a colour, who is working on it and since when (or which commit fixed it), and a Thread card with every reply, claim, fix and status change, oldest first, with who and when (D-089). The list has a Status column. The inbox replaces it in M4.

**Step 8: who is asking (two modes).** In **local mode**, the default, there is no sign-in: the server listens on this computer only, and every comment's author is one person from its settings, as in M1 and M2. Started with `PINPOINT_MODE=team`, every request must be signed in:

- **The first time,** nobody is set up. The server prints a one-time setup code in its log; whoever runs it opens `/inbox/setup`, types the code, their name, email and password, and becomes the **Owner**.
- **Signing in** checks the password against its argon2 hash, then gives the browser a session cookie that no script can read ([L-037](../learning-log.md#l-037-staying-signed-in-a-session-and-its-cookie), [L-038](../learning-log.md#l-038-keeping-passwords-safe-slow-hashes-and-slowed-tries)). After 5 wrong tries for an email, each try waits longer.
- **Forgotten password:** on the server machine, `npx pinpoint-server reset-password ada@example.com` prints a link that works once, for an hour. `npx pinpoint-server make-owner` makes someone an Owner.
- **The inbox** is a React app this server serves at `/inbox`, under a policy that lets the page run only Pinpoint's own files ([L-039](../learning-log.md#l-039-a-page-that-runs-only-its-own-files)). Today it has setup, sign-in, choosing a new password and the projects; the comments move into it in M4.

## 5. A worked example

Start the database and the server:

```
npm run db:up
npm run server
```

Send a comment from the sample app (layer 4), then read it:

```
curl -s localhost:3475/api/comments/SAMPLE-10
```

```json
{
  "number": "SAMPLE-10",
  "kind": "bug",
  "text": "The heading should say which shop this is.",
  "code_location": {
    "source": "readable",
    "drawn_at": { "file": "src/components/page-header.tsx", "line": 11, "shared": true },
    "used_at": [{ "file": "src/app/page.tsx", "line": 13, "shared": false }],
    "leading": { "file": "src/app/page.tsx", "line": 13 }
  },
  "pictures": [
    { "kind": "close_up", "width": 246, "height": 75, "bytes": 3032 },
    { "kind": "screen", "width": 1280, "height": 800, "bytes": 35216 }
  ]
}
```

(Shortened.) The heading is drawn inside the shared `PageHeader`, so the place to change is where the page uses it: `src/app/page.tsx:13`.

## 6. What exists today

| Part | State |
|---|---|
| Project settings, making, listing (paged) and reading comments | **Built and tested** (M1), 18 tests against a real Postgres database |
| An optional title on a comment, added by a migration (`0001_comment_title.sql`) | **Built and tested** (D-061): the shape refuses an empty or over-long title; the saved pages show it |
| Safe retries (`client_id`), unique numbers under parallel sends | **Built and tested**; the numbering test fails against a read-then-write version |
| Code location from readable ids | **Built and tested**, checked on the sample app |
| Pictures: signed upload and view addresses, saved on disk | **Built and tested** |
| A picture marked "possibly mixed" when the page changed while it was taken (`0002_picture_mixed.sql`) | **Built and tested** (D-063): the upload request must say it; the saved comment shows a note beside the picture |
| The saved-comments page (`/saved/:project`, `/saved/:project/:number`) | **Built and tested** (D-057, D-070, D-089): 19 tests, including local comments listed apart and the working copy wording, stored text that cannot run, status and thread, and a browser check from a real send |
| Replies, claiming and letting go, marking fixed, answering, won't do; each comment's thread; list filters by status, kind, page and file or folder (`0003_comment_claim_fix.sql`) | **Built and tested** (M2 step 1, D-080): 22 tests, including two claims forced to arrive at the same moment, of which exactly one wins |
| The brief, `GET /api/comments/:number/brief` (Markdown, made by `formatBrief` in `@pinpointjs/shared`) | **Built and tested** (M2 step 2, D-081): 18 tests for the formatter, 2 for the route |
| Two modes: `PINPOINT_MODE=local` (the default: no sign-in, this machine only) and `team` (everyone signs in) | **Built and tested** (M3 step 1, D-094): every `/api` route refuses a request that is not signed in; the saved pages send it to sign in and back |
| Signing in: passwords kept as argon2 hashes, a session cookie only the browser holds, wrong tries slowed, requests from other sites' pages refused (`0004_sign_in.sql`) | **Built and tested** (D-094): 24 tests against a real database, 4 for the slowing; each of 20 deliberate breaks caught |
| The first Owner, made at `/inbox/setup` with a code the server prints in its log; `pinpoint-server reset-password` and `make-owner` on the server machine | **Built and tested** (D-094), including eight setups at the same moment making one Owner, and a reset link used twice at once working once |
| The inbox app, served at `/inbox` under a strict content policy: setup, sign-in, a new password, the projects | **Built and tested** (D-093, D-094): 24 tests of its screens, and a browser test of a real team server with no error reported by the browser |
| Roles and permissions, people and invites, keys for agents and CI | **Built and tested** (M3 steps 2 to 4, D-102 to D-106): one guard checks each route's permission; every change to people, roles, keys and settings is checked against the four limits and recorded; the whole flow in a real browser, an invite made, opened and used once, the new Reviewer seeing only what the role allows: `e2e/tests/invite-flow.spec.ts` (D-148) |
| The widget signed in: `POST /api/widget-token` from the inbox's sign-in window, the widget sending `Authorization: Bearer ppw_...`, its own Sign out, and signing someone out from the People tab (`0008_widget_token.sql`) | **Built and tested** (M3 step 5, D-109): 16 tests against a real database (only the hash kept; works only from the project's own addresses; acts as its person, never managing, on its own project only; ends on sign-out, after 30 days, on removal, a turned-off account or a new password, or from the People tab within the four limits), and a browser test from the sample app's page through the sign-in window to a saved comment and back out; 15 of 16 deliberate breaks caught, the 16th being a second safety line no request can reach |
| Fixes from commit messages: `POST /api/projects/:key/commits`, a `commit_mentioned` thread line, the CLI's `pinpoint hook install / remove / run` | **Built and tested** (M3 step 6, D-113): 6 rule tests, 5 message-reading tests, 10 route tests against a real database (claimed and fixed in one step, someone else's claim never taken, already fixed only mentioned, other projects' numbers not touched, the same commit twice changes nothing), 1 team-mode test (a Reviewer's commit only mentions), 6 hook tests including a real `git commit` with the server away; 15 of 16 deliberate breaks caught, the miss being the row lock, whose race the tests cannot bring about (a 17th break showed a check that repeated another, now removed) |
| Review builds: `POST /api/projects/:key/builds`, `PUT /api/projects/:key/pieces/:fingerprint`, places from the manifest, the CLI's `pinpoint upload-build` (`0009_builds.sql`) | **Built and tested** (M3 step 7, D-115): 6 resolver tests (one checks that the server reads ids exactly as the build plugin writes them), 9 route tests against a real database (only missing pieces asked for, a wrong fingerprint or unlisted piece refused, a comment placed at once or when its build completes, other projects' builds never used, places never lost, a newer upload replacing the list), 1 team test (a CI key uploads, a Developer may not, the key sees no comments), 2 CLI tests; all 18 deliberate breaks caught; tried on the sample app's real review build; the whole flow in a real browser: `e2e/tests/review-and-deploy.spec.ts` (D-148) |
| Deploys: `GET /api/projects/:key/environments/:env`, `POST .../deploys`, the CLI's `pinpoint deploy` (`0010_deploys.sql`) | **Built and tested** (M3 step 8, D-118): 7 route tests against a real database (live only where the comment was made, a fix found through the new commit's history, live at once when already shipped, a deploy's `Fixes` linking whoever holds it, other projects' numbers passed by and missing ones named, local and unknown environments refused), 3 rule tests, 3 CLI deploy tests and 1 CI-key test; 7 of 8 deliberate breaks caught, the miss being an environment filter that only narrows the search (a fix can only be live where it was shipped); the whole flow in a real browser: `e2e/tests/review-and-deploy.spec.ts` (D-148) |
| Limits: comments a day per person, comment length, space per project, pictures of fixed comments kept for set days (`0011_limits.sql`) | **Built and tested** (M3 step 9, D-119): 8 route tests against a real database (the daily refusal and a retry never refused, the count told to the widget, the whole-screen picture left out at the space with the comment kept, pictures removed after the kept days, the settings saved and checked), widget and inbox tests for the count, the Limits card and the space warning; all 8 deliberate breaks caught |
| The store suite: every route test runs on a `Store` from `freshStore()`, chosen by `PINPOINT_TEST_STORE`; setups no route makes go through each store's own `arrange`; `npm run test:stores` runs it on every store kind | **Built and tested** (M3 step 10, D-124): 267 tests on Postgres, a guard test that fails if a test reaches past the store, and 13 of 13 deliberate breaks caught |
| One store for the SQL family: the store reads and writes through Kysely, which writes each query in the accent of the database it is connected to; the few things a database says its own way come from its `Accent`; the migrations are plain SQL files in `migrations/postgres/`, and a database Drizzle set up is taken over without running anything twice | **Built and tested** (M3 step 11 part 1, D-125): on Postgres, the 267 tests of the suite unchanged, three takeover tests, three more from deliberate breaks, and 20 of 20 breaks caught |
| SQLite in the SQL family store: the whole database in one file, opened inside the server by better-sqlite3, one connection with a queue so changes take turns; times, true/false and lists changed to text and numbers on the way in and back on the way out (`db/sqlite.ts`); SQLite's own `Accent`; one first migration in `migrations/sqlite/` | **Built and tested** (M3 step 11 part 2, D-126): `npm run test:stores` runs the 275 tests on Postgres and then on SQLite, plus tests for the tables' own defaults; 31 of 31 deliberate breaks caught. The server still starts on Postgres only until the database is chosen with one setting (step 13) |
| MySQL in the SQL family store: mysql2, each connection in UTC and READ COMMITTED as Postgres is, text compared exactly; MySQL's own `Accent`; one first migration in `migrations/mysql/`; the store writes the same way on every database (ids made by the store, rows read back after writing, `unlessThere` and `orUpdate` for "add unless it is there"); the tests' MySQL on port 3307 with `npm run db:mysql:up` | **Built and tested** (M3 step 11 part 3, D-128): `npm run test:stores` runs the 276 tests on Postgres, SQLite and MySQL; 30 of 30 deliberate breaks caught. The server still starts on Postgres only (step 13) |
| TiDB, the look-alike that speaks MySQL's language, on the MySQL store unchanged: MySQL's named lock asked for again when TiDB turns a caller away (`withNamedLock`), and taken around migrations so servers starting together take turns; a thread's lines each take their place, so lines written at one moment keep their order (`0012_event_order.sql`, and `0001` for SQLite and MySQL); the tests' TiDB v8.5.3 on port 4001 with `npm run db:tidb:up` | **Built and tested** (M3 step 11, TiDB round, D-129): `npm run test:stores` runs 281 tests on Postgres, SQLite, MySQL and TiDB; of 11 deliberate breaks, 10 caught (a reply taking its place before the comment's lock only where it can happen: not on SQLite, which makes one change at a time) and one missed: sorting a thread by time alone, which no database shows today, though Postgres gives such lines the same time (the migration test shows it) |
| The start check: before the migrations, the server names its database from the database's own words and refuses a tested one too old for its tables (PostgreSQL before 13, MySQL before 8.0.13, SQLite before 3.33); after them, it tries on its own tables, in transactions it cancels, what the store relies on (cancelling, foreign keys, JSON reading, row locks, the one-task lock), says one line naming the database and its group, or refuses to start naming each thing missing (`store/start-check.ts`) | **Built and tested** (M3 step 11, D-130): every tested database passes it and keeps nothing it wrote; refused, each for the right reason: SQLite with foreign keys off, MySQL tables made with MyISAM (no cancelling, no foreign keys, no row locks), first setups without their lock on Postgres and MySQL, JSON read wrongly, versions too old, and 13 version texts named (CockroachDB, YugabyteDB, MariaDB, Vitess, Aurora); of 10 deliberate breaks, 9 caught at first, and the one missed (a version too old not stopping the whole check) caught after a test was added for it. The server runs it at every start; it starts on Postgres only until step 13 |
| SQL Server in the SQL family store: tedious and tarn; Pinpoint's query writer turns `limit` into `top(n)` and locks into `with (updlock, rowlock)` hints; times sent to the millisecond, lists as JSON text, JSON and big numbers read back (`db/mssql.ts`); SQL Server's own `Accent`; one first migration in `migrations/mssql/`; "add unless it is there" tried and its refusal caught (`addUnlessThere`, `addOrUpdate`); rows in slices under 2,100 values; the tests' SQL Server 2025 on port 1434 with `npm run db:mssql:up`, MySQL and TiDB stopped | **Built and tested** (M3 step 11 part 4, D-131): the whole store suite passes on SQL Server (305 of 314, the rest other databases' own), and still on the four others; the start check refuses SQL Server reading with waits, a database at SQL Server 2014's level and first setups without their lock, and names SQL Server, Azure SQL and Babelfish; 18 of 18 deliberate breaks caught, three after tests were added (saving again at start, the largest deploy, letter case in file names) |
| The MongoDB store, the first outside the SQL family: the official driver; one collection per SQL table with the same fields and unique rules (`db/mongo.ts`, set up at every start); every change in one transaction, so MongoDB must be a replica set; a document held by writing a fresh call id into it, and a change turned away by a held one run again after a short pause that grows; what foreign keys did, done by the store (`store/mongo-store.ts`); its own start check (`store/mongo-check.ts`); the tests' MongoDB 8.0 on port 27018, a replica set of one, and a single server on port 27019, with `npm run db:mongo:up` | **Built and tested** (M3 step 12, D-133): the whole store suite passes on MongoDB (305 of 317, the rest other databases' own), and still on Postgres and SQLite; the start check refuses a single server and a database missing a unique rule, and names MongoDB, FerretDB, Amazon DocumentDB and Azure Cosmos DB; 20 of 23 deliberate breaks caught, two after checks were added for every database (renaming a role to a taken name, a removed picture's space). The server starts on it with `PINPOINT_DATABASE_URL=mongodb://...` (step 13) |
| One setting chooses the database: `PINPOINT_DATABASE_URL` names it by the start of its address (`store/open-store.ts`); the server reaches it, names it, sets up its tables or collections, records which version of Pinpoint's data they hold, and runs the start check; data a later version of Pinpoint set up is refused and left as it is; refusals name the host, never the password | **Built and tested** (M3 step 13, D-134): 25 tests, each database's part in its own round (SQL Server's too); the real server started by hand on all six databases; 15 of 15 deliberate breaks caught |
| Pictures in a folder or a bucket: `PINPOINT_PICTURE_BUCKET=s3://name/part/` keeps them in Amazon S3 or any storage that speaks its language (`pictures/s3-storage.ts`), the folder otherwise; pictures pass through the server either way; at start a test file is written, read and deleted, and a missing bucket, refused keys, a storage that cannot be reached or a folder that cannot be written is refused in plain words (`pictures/open-pictures.ts`) | **Built and tested** (M3 step 14, D-137): 30 tests of their own, and every test that saves or shows pictures also runs on a MinIO bucket (`PINPOINT_TEST_PICTURES=s3`); the real server kept a comment's picture in a bucket and showed it back; 13 of 16 deliberate breaks caught by tests, one by the real server |
| Reminders after a commit: `POST /api/projects/:key/waiting-comments` | **Built and tested** (D-123): 3 route tests (only comments still waiting, by their own places, other projects never, at most 20 with the total) and 5 hook tests (names in the message left out, an app in a subfolder, silent when it cannot ask); 8 of 8 deliberate breaks caught |
| The list on the server and search: filters, counts per place and standing, page groups, and `q` searched in Pinpoint's own word index (`comment_word`, `search/search-index.ts`) with stems and typing mistakes forgiven, ranked, on every store | **Built and tested** (M4 steps 1 and 2, D-150, D-151): 48 tests on all six stores, 56 deliberate breaks caught |
| Pins: `GET /api/projects/:key/pins?env=&page=` | **Built and tested** (M4 step 8, D-157): 8 tests on three stores |
| Accept and reopen, passing a comment on, links and images on a comment | **Built and tested** (M4 steps 4, 6 and 7, D-153, D-155, D-156) |
| The OpenAPI document (design.md 5) | **Planned** |

## 7. How it connects

- **Before it:** the widget (layer 4) sends comments and pictures.
- **After it:** comments and their history live in the database, pictures in a folder or a bucket ([layer 6](06-storage.md)). The inbox (served by this server at `/inbox`), the command line and coding agents (layer 7) read them through the same API. In team mode the inbox signs in with a session cookie; the command line and agents get keys in M3 step 4.

## 8. How to change or replace it

- **Settings** are environment variables, read once at start; a name beginning `PINPOINT_` that the server does not know stops it, naming the setting it most likely meant (D-143). Each one, what it does and its default is in [Every setting](running.md#every-setting); where each way of running takes them is in [Where the settings are written](running.md#where-the-settings-are-written). Where it keeps comments and pictures is explained with the six databases and both picture stores in [layer 6](06-storage.md).
- **Another project:** add it to `packages/server/src/seed/seed-projects.ts` with its key, its allowed origins and its shared folders.
- **Your own server:** any server that accepts and answers the same shapes (`packages/shared`) works with the widget. The OpenAPI document made from those shapes comes later.
- **Another database or picture store:** everything goes through the `Store` and `PictureStorage` interfaces; [layer 6](06-storage.md#8-how-to-change-or-replace-it) explains how to add one and how a database gets on the tested list.

## 9. Ideas behind it

- [L-006: Origins and CORS](../learning-log.md#l-006-origins-and-cors)
- [L-012: Fingerprints: unique ids, and caches that cannot go out of date](../learning-log.md#l-012-fingerprints-unique-ids-and-caches-that-cannot-go-out-of-date)
- [L-017: Schemas: one shape, checked at every border](../learning-log.md#l-017-schemas-one-shape-checked-at-every-border)
- [L-018: Transactions and locks: two comments at the same moment](../learning-log.md#l-018-transactions-and-locks-two-comments-at-the-same-moment)
- [L-030: Searching inside JSON: JSON paths](../learning-log.md#l-030-searching-inside-json-json-paths)
- [L-031: Text from outside in a brief](../learning-log.md#l-031-text-from-outside-in-a-brief-keeping-it-from-passing-for-instructions)
- [L-019: Signed tickets: addresses that work for ten minutes](../learning-log.md#l-019-signed-tickets-addresses-that-work-for-ten-minutes)
- [L-037: Staying signed in: a session and its cookie](../learning-log.md#l-037-staying-signed-in-a-session-and-its-cookie)
- [L-038: Keeping passwords safe: slow hashes and slowed tries](../learning-log.md#l-038-keeping-passwords-safe-slow-hashes-and-slowed-tries)
- [L-039: A page that runs only its own files](../learning-log.md#l-039-a-page-that-runs-only-its-own-files)
- [L-058: What makes two databases different: language, engine, storage](../learning-log.md#l-058-what-makes-two-databases-different-language-engine-storage)
- [L-060: Trying instead of trusting: a database checked at start](../learning-log.md#l-060-trying-instead-of-trusting-a-database-checked-at-start)
- [L-061: A stricter engine: what SQL Server asked of the store](../learning-log.md#l-061-a-stricter-engine-what-sql-server-asked-of-the-store)
- [L-062: No tables and no waiting: what MongoDB asked of the store](../learning-log.md#l-062-no-tables-and-no-waiting-what-mongodb-asked-of-the-store)
