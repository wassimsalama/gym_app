# Decisions

A running log of choices that shaped the build, so the reasoning survives past
the commit that made it. Format: date, decision, reason.

Anything marked **needs Wes** is an agent-level call made to keep Phase 0
moving; say the word and it gets reversed.

---

## 2026-11-30 — Mutation testing and fault versions for the CIS*4150 study — **approved by Wes**

New dev dependencies (§14): `mutmut==3.9.0` (API) and `@stryker-mutator/core` +
`@stryker-mutator/jest-runner` 9.6.1 (app). Dev-only. Procedure and results are
in `study/README.md`.

- **Versions are pinned exactly**, because a mutation score is a measurement
  and another tool version can generate a different set of mutants.
  StrykerJS 10 needs Node 22; 9.6.1 is the newest that runs on Node 20, which
  CI's test jobs use. Installing it moved a few transitive `@babel/*` packages
  up by patch versions in the lockfile.
- **mutmut mutates `app/services` only**, the calculation layer, and runs with
  `--max-children 1`. Every pytest session drops and recreates the tables in
  one shared `gym_test` database, so parallel workers would interfere with each
  other. The whole baseline takes about four minutes anyway.
- **StrykerJS mutates `lib/`**, except `cache.ts` and `queueStore.ts`. The web
  preset loads their `.web.ts` twins instead, so no test can reach them and
  they would only add unreachable mutants.
- **Both setups were checked with a positive control** before the baseline
  was trusted: a throwaway test killed `units.ts` mutants under Stryker, and a
  killed mutmut mutant was re-run by hand (10 of 16 smoothing tests fail with
  it, none without it).
- **`e2e/serve.js` now drops `node_modules` paths**, as Wrangler does on upload,
  so the icon-font bug can be detected in the end-to-end harness. A new harness
  test checks it, and it fails against the old server.
- **`e2e/` gets its own tsconfig with Node's types.** That test reads the build
  folder, and the app's tsconfig loads only Jest's types. Adding Node's there
  would make Node globals look valid in app code, so `e2e/` and
  `playwright.config.ts` are type-checked separately; `npm run typecheck` runs
  both.
- **Fault versions are built by `study/make_faults.sh`** on top of the frozen
  suite. Two fixes are reverted; the other two no longer revert cleanly, so
  their behaviour is restored from a patch. Each faulty version passes `tsc`,
  ESLint and Prettier, so CI can only catch it with a test. Checks that were
  added as part of a fix (the ESLint ban on `Alert`, the font guard in
  `verify-build.js`) are removed with the fault, so they cannot count as a
  detection.

## 2026-11-11 — Playwright end-to-end tests against the web bundle — **approved by Wes**

New dev dependency (§14): `@playwright/test`. Dev-only, no existing package moved.

- **Tests run against the production export**, served by `e2e/serve.js`, a
  small Node server with the same single-page-app fallback as Cloudflare
  Pages. That includes answering a missing asset with `index.html` and status
  200, which is how the icon font went missing, so the harness keeps that
  behaviour. `expo serve` was not used: it always serves `dist`.
- **The test build goes to `dist-e2e`, never `dist`**, so a test bundle can
  never be the folder a deploy uploads.
- **The test build gets the production HTML shell.** `e2e:build` runs
  `scripts/patch-html.js dist-e2e` after the export (the script now takes an
  optional folder and still defaults to `app/dist`), so the Mobile Safari tests
  get the same viewport-fit, theme-color and dark background users get. A
  harness test asserts all three; it failed against the unpatched build first.
- **No test can reach a real service.** `npm run e2e:build` sets
  `EXPO_NO_DOTENV=1` and fixed `.invalid` URLs, so local `.env` files cannot
  leak production values into the bundle (checked: the bundle holds only the
  `.invalid` hosts). The fixture in `e2e/fixtures.ts` also aborts every request
  that leaves the local server unless the test routes it itself. A positive
  control confirmed that both the block and a test's own route override work,
  in both browsers.
- **Two projects: Mobile Safari (WebKit, iPhone 13) and Desktop Chrome.**
  iPhone Safari is the target device, and WebKit is where the font bug showed.
- **One retry in CI**, so a test that fails and then passes is reported as
  flaky instead of hidden.
- **A separate `E2E` workflow** runs on pull requests to `main`, nightly at
  07:00 UTC and on demand. Pushes to `main` never run it, so neither the deploy
  job nor Railway's "Wait for CI" waits on browser tests.

The only spec so far is a harness check (`e2e/harness.spec.ts`): the bundle
boots and lands a signed-out visitor on sign-in, and deep links are answered.
Real tests are designed from the graph-coverage model of the flows for the
CIS*4150 project.

## 2026-11-11 — Jest for the frontend (`jest-expo`) — **approved by Wes**

The frontend had no tests at all, and four of the bugs that reached users were
frontend bugs. New dev dependencies (§14): `jest`, `jest-expo` and
`@types/jest`, at the versions `npx expo install` picked for SDK 57. They are
dev-only, so the shipped bundle does not change, and no existing package moved
in the lockfile.

- **`jest-expo/web`, not the default iOS preset.** The app ships only as a web
  build, so tests resolve `*.web.ts` first, as the production bundle does.
- **Coverage counts every source file** (`collectCoverageFrom` over `lib`,
  `components` and `app`), so untested files count against the total. The
  starting figure is honest: 0.13% of statements.
- **Tests live in `app/__tests__/`**, never under `app/app/`, where Expo
  Router would turn them into routes.
- **`"types": ["jest"]` in `tsconfig.json`.** TypeScript 6 no longer picks up
  `@types/*` packages on its own, so `tsc` could not see `test` or `expect`.
- CI runs `npm test -- --ci --coverage` in the `app` job, puts the totals on
  the run summary and uploads `app/coverage/` as an artifact.

The only test so far is a harness check (`__tests__/harness.test.ts`). It proves
TypeScript, the `@/` alias and web platform resolution work, and asserts
nothing about app behaviour. Real tests are designed from the coverage criteria
for the CIS*4150 project.

## 2026-11-11 — Deploys wait for CI; the web deploy moves into GitHub Actions — **approved by Wes**

CI has run on every push since the scaffold, but nothing waited for it.
Railway rebuilt the API on every push to `main`, and the site was built and
uploaded by hand from one laptop, so a failing check could not stop anything
from shipping. Part of the CIS*4150 term project (CI/CT for StallPoint).

- **Web.** A `deploy-web` job runs `npm run build:pages` and
  `wrangler pages deploy` on a push to `main`, and only after `api` and `app`
  pass. It writes `app/.env.production` on the runner from repository
  variables. The file still never enters git (2026-10-07); its values are
  public by design, so they are Actions *variables*, and only the Cloudflare
  token and account id are secrets.
- **API.** Railway's "Wait for CI" holds each deploy until the workflow
  passes. It is a dashboard setting; `railway.json` cannot express it.
- **Coverage.** CI now runs pytest with `--cov=app --cov-branch`, uploads
  `coverage.xml` as an artifact and puts the table on the run's summary page.
  The `app/services`-only default in `pyproject.toml` is unchanged, so local
  runs report what they always did; the CI figure is the whole backend.
- **Runs on `main` no longer cancel each other**, so builds cannot finish out
  of order and ship an older bundle over a newer one. Branch runs still cancel.

New dependency (§14): `cloudflare/wrangler-action@v3`, in CI only. No package
manifest changed, and Wrangler was already the deploy tool.

Trade-off accepted: Railway waits for the *whole* workflow, so a failed web
deploy also skips that commit's API deploy, and the site goes live a few
minutes before the API on each release.

## 2026-09-07 — Repo lives at `projects/gym_app`, flattened after a GitKraken nesting

A GitKraken operation mid-scaffold nested the tree inside itself
(`gym_app/gym_app`) and attached the `origin` remote to the inner copy. Wes
chose to flatten: inner contents lifted one level, inner `.git` kept (it holds
`origin`), outer empty `.git` removed. Neither repo had commits, so no history
was at risk. The removed `.git` was backed up to the session scratchpad first.

## 2026-09-08 — A low-intake observation, and its exact wording

The user asked for a message when someone eats far too little for their body —
their example was 300lb on 1500 kcal from day one. This is the only thing the
suggestions engine says that is about harm rather than progress, so the wording
was agreed before it shipped rather than after.

**Rule.** A 14-day mean intake, requiring at least 10 logged days, below 60% of
the maintenance the app has *measured from the user's own weight and intake*.
It does not fire while that estimate is unreliable. The alternative would be
comparing intake against a formula-derived maintenance, which this app
deliberately never does — telling somebody their eating is dangerous on the
strength of a population equation is worse than saying nothing.

**Wording, approved by the user:**

> You've averaged 1,500 kcal a day over the last 14 days — about 50% of the
> 3,000 kcal maintenance measured from your own weight and intake. That's a
> large gap to hold for long. If it's deliberate, a doctor or dietitian is the
> right person to check it with.

It states an observation with its numbers visible, does not instruct anyone to
eat differently, and does not imply the app has cleared anything medically. It
names a professional because that is the only safe referral available. A test
asserts the absence of instructing phrases, so a later edit that turns it into
advice fails the suite rather than shipping quietly.

Unlogged days are skipped rather than read as zero, the same rule as steps in
migration 0004: ten logged days at 2400 average 2400 and stay quiet, where
counting four blanks as zero would drag the mean to 1714 and fire a health
warning at somebody eating normally. That case has its own test.

It outranks every other suggestion. Everything else in the engine is about
going faster; this one is not.

## 2026-09-08 — The goal's starting weight is editable (deviation from §7.1)

§7.1 fixes `start_weight_kg` at goal creation, and `GoalUpdate` refused it, so
that adjusting a target could not silently reset progress to zero. That
reasoning is sound for targets and was kept.

It does not survive a typo. If the baseline was wrong — entered in the wrong
unit, or simply mistyped — the only remedy was `POST /goals`, which throws away
the goal and its history to correct a number that was never right. The user
asked for this directly; options were put to them (allow editing, keep it
immutable and surface the restart path better, or allow it only within the
first N days) and they chose to allow it.

`start_date` stays immutable. Moving it changes which observations count toward
the trend, which is genuinely re-baselining, and re-baselining remains an
explicit new goal.

Progress and the projection are derived at read time from the baseline and the
target, so correcting one recalculates both with no migration and no stored
value to go stale — which is also why this was safe to change.

One existing test asserted the old rule and was updated rather than deleted:
what it was really protecting is that unknown fields cannot be smuggled onto a
goal, so it now checks `start_date` and `user_id` are still refused.

## 2026-10-07 — `app/.env.production` is no longer committed (reverses 2026-09-08)

The September decision below committed the file so Cloudflare's hosted build
could see the variables. That build was the Worker, which has since been
deleted; the site is now deployed from a local build with `wrangler pages
deploy`, which reads the file from disk. The reason for committing it is gone.

The user's rule is that env files do not go in a public repository, and that
now costs nothing to honour, so the file is gitignored again and kept locally.

A full scan of all 62 commits found nothing secret was ever in it: the only JWT
ever committed is the anon key (`role=anon`), and there is no service-role key,
`sb_secret_` key, database password, JWT secret or deploy token anywhere in
history. The anon key is public by design and inert under RLS, so it was not
rotated — rotating it means rotating the JWT secret and signing every user out,
for no gain. The file remains in git history; removing it from history would
need a force push and was not done.

One lesson from the scan itself: the first two passes reported "none" for
everything, including a string known to be present, because zsh does not
word-split an unquoted variable and the errors were sent to /dev/null. Only a
positive control caught it. A secrets scan that cannot report a hit it should
find is worse than none.

## 2026-09-08 — `app/.env.production` is committed, on purpose

Cloudflare's hosted build kept failing because it was not passing build-time
variables to the build step, and the difference between its "build variables"
and "runtime variables" is not visible from a failure. Two attempts at
configuring it correctly did not stick.

Rather than keep guessing at a vendor UI, the dependency was removed: the file
is now in git.

This is safe because none of it is secret. `EXPO_PUBLIC_*` values are inlined
into the JavaScript every visitor downloads — verified by pulling the anon key
straight out of the live site's bundle, where it already sits. Keeping them out
of version control protects nothing and breaks any host that does not thread
build variables through.

Row level security is what makes publishing the anon key safe. Before migration
`0003` it granted read and write access to every table; now it grants nothing.

The boundary that matters is unchanged and stated in the file's header: the
`service_role` key, the database password and the JWT secret are server-side
only, live in Railway's variables, and never enter this repository.

## 2026-09-08 — Row level security: the API could be bypassed entirely — **found by Wes**

Wes asked whether RLS was needed. It was, urgently, and nothing else built so
far would have helped.

The database lives inside a Supabase project, and Supabase publishes every
`public` table over PostgREST at `/rest/v1/<table>`, authorised by the anon key.
That key is public by design — it ships inside the web bundle. With RLS off,
anyone who opened the site's JavaScript could read and write every table
directly, never touching this application.

Verified before fixing, using only the anon key:

    GET  /rest/v1/daily_logs   -> 200
    GET  /rest/v1/profiles     -> 200
    POST /rest/v1/exercises    -> 201 Created

The 19 cross-user authorisation tests written an hour earlier proved the API's
own endpoints were watertight, and were completely beside the point on this
path. Authorisation you can walk around is not authorisation. Worth remembering
that a proof only covers the route it tested.

Migration 0003 enables RLS on every table with **no policies**. That denies
everything to the `anon` and `authenticated` roles while leaving the API
untouched, because it connects as the table owner and owners bypass RLS.

Deliberately no per-user policies. They would restate this application's
authorisation rules in a second language, free to drift out of step with the
first, to guard a path that should not be reachable at all. Shutting the door
is simpler than furnishing the room behind it.

`check_config.py` now probes the REST API with the app's own anon key and fails
if any table returns rows — the check that would have caught this on day one.

## 2026-09-08 — Production web builds are verified, not trusted

The first production build came out pointing at `http://192.168.1.25:8000` —
the laptop's LAN address. It would have loaded perfectly on Cloudflare Pages
and failed every request for every user, with a "could not reach the server"
message aimed at their connection.

Two causes, both invisible:

1. Setting `EXPO_PUBLIC_*` on the command line does not override `.env`. Expo
   loads the file and exports those variables over the top.
2. Metro caches the Babel transform that inlines them, so even after fixing
   the environment the bundle kept the old value until `--clear`.

Production values now live in `app/.env.production`, and `npm run build:web`
builds with the cache cleared and then reads the bundle back, rejecting it if
it finds a private LAN address, or if the production API URL, Supabase URL or
privacy page are missing.

The check distinguishes LAN addresses from `localhost` deliberately. A private
IP is never a dependency's default, so its presence always means our
configuration leaked in. `localhost` does appear in dependencies — gotrue-js
carries an unused `http://localhost:9999` fallback — so flagging it outright
produced a false positive on a perfectly good build. A check that cries wolf
gets switched off.

Verified both directions: it passes the real build and rejects the same build
with a LAN address spliced in.

## 2026-09-07 — Sign-in throttling, and being honest about what it is

Wes asked for protection against someone repeatedly guessing a user's password.

Built: per-email, per-device progressive lockout in the sign-in form — four
free attempts, then 30s, 60s, 5m, 15m, counting down visibly so the person
locked out knows what is happening rather than watching a dead form.

**It is a deterrent, not a security control, and the code says so.** An
attacker guessing passwords does not use the form; they call Supabase's auth
endpoint directly, where none of this runs. Claiming otherwise would be worse
than not building it, because it invites the belief that the problem is
handled.

What it genuinely buys: someone poking at a friend's account on a shared laptop
gives up, a stuck client cannot loop against the auth endpoint, and a locked-out
user gets told why.

The real defences are all Supabase dashboard settings and all free — per-IP
auth rate limits, leaked-password protection via HaveIBeenPwned, a raised
minimum password length, and a CAPTCHA. Turnstile is the one that actually
defeats automated guessing rather than slowing it, and it is free on the
Cloudflare account already in use. Documented in DEPLOY.md; enabling CAPTCHA
needs a small client change to pass the token.

Storage failures degrade to no throttling rather than blocking sign-in. A
device with storage disabled should still be able to log in.

## 2026-09-07 — Password reset and a reveal toggle — **Wes's request**

§10 specified email/password sign-in and said nothing about recovery, so the
app shipped with no way back in for anyone who forgot their password. Fine
while Wes was the only user; not fine for family and friends.

Added: a forgot-password screen, an emailed reset link, a screen to set the new
password, and change-password for someone already signed in. Every password
field can now be unmasked — typing a password blind on a phone keyboard is how
people lock themselves out, and masking by default with an opt-in reveal costs
nothing.

One structural detail worth recording. `reset-password` sits at the top level,
outside both auth guards, because clicking the emailed link *creates a
session* — a screen gated on not having one would have bounced the user away
before they could type anything. That would have been an intermittent,
baffling bug.

The reset request resolves identically whether or not the address has an
account. Distinguishing them would let a stranger enumerate which emails are
registered.

Requires Supabase → Authentication → URL Configuration to list the redirect
URL, or the link is refused and it looks like a mail delivery problem.

## 2026-09-07 — Dashboard cut from 23 database round trips to 8

Measuring the region problem turned up the underlying issue: the endpoint asked
the database separately for every service it fed, including an N+1 in recent
PRs — one query per exercise found.

Latency multiplies by the number of trips, not the amount of data, so this is
invisible on a local socket and ruinous across a continent. It is now two
windowed reads (daily logs; sessions joined to sets and exercises) plus two
small aggregates, with every service deriving its answer from those in memory.
The row counts are tiny — a year of daily logs is 365 rows — so moving the work
out of SQL costs nothing.

    23 trips at 250 ms:  5.75 s
     8 trips at 250 ms:  2.00 s
     8 trips at   2 ms:  0.02 s

The remaining eight are: the auth profile lookup, the activity upsert, the
goal, two windowed reads, session dates (quick-logs have no sets, so they need
their own scan), and two PR baselines at different cutoffs.

All 335 tests passed unchanged across the rewrite, which is the evidence the
behaviour is identical — the point of having them.

Co-location remains the real fix; this is the optimisation that makes the
co-located case comfortable rather than merely adequate.

## 2026-09-07 — Region matters more than it looks: 23 round trips per dashboard

Wes's first Supabase project was in Seoul, chosen without thinking about it.
Measuring rather than assuming showed why that would have been painful: one
dashboard load makes **23 database round trips**, so latency between the API
and the database is multiplied by 23 on every page.

    at   2 ms per round trip:   0.05 s
    at 250 ms per round trip:   5.75 s

§12 allows one second. Co-located it is comfortable; split across continents it
is six times over before any work happens.

User latency behaves differently — one round trip per page — so the rule is:
put the API and database in the same region, and put that region near the
users. Users are mainly in Canada with some in the Middle East, and Railway has
no Canadian region, so `us-east-1` + `us-east4` (both Virginia) wins.
`ca-central-1` would keep data in Canada at the cost of ~350 ms per load.

Worth noting the endpoint could also be made less chatty — 23 queries is more
than it needs — and that would be better engineering regardless. But even five
queries at 250 ms is 1.25 s, so co-location is the fix and query batching is an
optimisation.

## 2026-09-07 — Privacy policy jurisdiction corrected

The policy was written citing UK GDPR and the ICO. I inferred that and never
checked; the users are actually in Canada and the Middle East. Now references
PIPEDA and the Office of the Privacy Commissioner of Canada, notes that local
law elsewhere is honoured too, and states plainly that the data is stored in the
United States because that is where the processors run. All three processors
are named rather than described vaguely.

A privacy policy asserting the wrong regulator is worse than a vague one — it
looks authoritative while being wrong.

## 2026-09-07 — Hosting: Cloudflare Pages, Railway, Supabase — **Wes's call**

- **Web on Cloudflare Pages.** Free, and `expo export --platform web` produces
  exactly the static folder it wants. The domain is on the same account.
- **API on Railway**, ~$5/month. Render's free tier was rejected outright: it
  sleeps after 15 minutes and a first visitor waits 30–60 seconds, which is how
  a "try my app" link dies. Cloud Run would have been near-free with a 1–3
  second cold start; Wes chose always-on simplicity over saving £4.
- **Database on the existing Supabase Postgres** rather than a fourth service.
  §3 allows it, it costs nothing, and it is already provisioned.

Two production details that are easy to get wrong and fail confusingly:

`TRUST_PROXY_HEADERS` must be **true** on Railway. It is a proxy, so without it
every request appears to come from the same address and the per-address rate
limit throttles all users collectively.

`ALLOWED_ORIGINS` must be set to the real site origin. Left unset, the API
falls back to allowing localhost only — so the deployed site is blocked by CORS
and every request reports "could not reach the server", pointing at the network
rather than at configuration. Verified by running the built image with a
production origin: the real origin is allowed and localhost is refused, which
is the fallback correctly switching itself off.

## 2026-09-07 — The web becomes the target; App Store dropped — **Wes's call**

Wes decided not to pay for the Apple Developer Program and will host the app as
a website instead. This reverses several things the spec fixed, recorded here
so nothing rots silently:

- §1's non-goal "no analytics SDKs" — analytics are now wanted (first-party
  only; see below).
- §3's "iOS first, Android later, web never" — the web is now the only target.
- §13's App Store checklist is moot. The account-deletion work stays: it is
  good practice and the GDPR expectation for a hosted app regardless.

Three things had to change for the web to work at all:

1. **Session storage.** `expo-secure-store` has no browser implementation, so
   the session throws on load. Split into `lib/sessionStorage.ts`: keychain on
   native, guarded `localStorage` on web. Guarded because private browsing makes
   every call throw, and a session that cannot persist should mean signing in
   again rather than a blank page.
2. **The offline queue.** `expo-sqlite@57.0.2` has a broken web build — its
   worker imports `wa-sqlite.wasm`, which the package does not ship. The queue
   now sits behind `lib/queueStore.ts` with an IndexedDB sibling for web.
   IndexedDB rather than localStorage specifically because a queue is written
   from every open tab, and localStorage's read-modify-write would let two tabs
   clobber each other's pending writes. The read cache does use localStorage —
   losing a cached read costs a spinner, losing a queued write costs a workout.
3. **Layout.** Every screen was laid out at phone width. Stretched across a
   monitor, the inputs became metre-wide. `components/AppFrame.tsx` holds the
   app to a 560 px centred column on web and is a no-op on native — cheaper and
   more honest than maintaining two layouts.

Verified in a real browser rather than by building alone: the page loads with no
console errors, styles apply, the frame centres with 360 px gutters at 1280 px
with no horizontal scroll, and IndexedDB behaves as the queue expects.

## 2026-09-07 — Photos use Supabase Storage, not S3 — **approved by Wes**

§3 and §9 specify S3 with presigned URLs. Supabase Storage was chosen instead:
the project already exists, the model is identical (private bucket, signed URLs
both directions, bytes never touching the API), and it avoids standing up an
AWS account, a credit card and IAM for one bucket.

A §14.1 item 6 stack deviation. The cost of reversing it is one file:
`app/core/storage.py` is the entire difference, and all 17 photo and account
tests passed unchanged across the swap — which is the evidence the boundary is
in the right place. §9's other rules are unaffected: keys stay
`{user_id}/{uuid}.jpg`, uploads are content-type restricted, view URLs live an
hour, and account deletion still sweeps by prefix.

`boto3` came out again; `httpx` moved from a dev dependency to a runtime one.

The service-role key is server-only and bypasses row-level security, so it
lives in `api/.env` and must never reach `app/.env`. Storage failures are
mapped to a bare 502 rather than passed through, because the provider's
response body can echo the key.

## 2026-09-07 — Settings resolve `.env` from the package, not the CWD

Found by running `scripts/check_storage.py` from the repo root: it printed
`replace-me.supabase.co` because pydantic-settings resolved `.env` relative to
the working directory and silently fell back to defaults. Any script run from
anywhere but `api/` was reading the wrong configuration — quietly, which is the
dangerous part.

## 2026-09-07 — `GET /dashboard?date=` — **approved by Wes**

§6 forbids the server deriving "today" from UTC, and specifies `GET /dashboard`
with no parameters. Those two are compatible until Phase 3: streaks are a
rolling 14-day count, volume rings are Monday-anchored, and the recap covers
the last completed Mon–Sun week — all need a real calendar day that only the
device knows.

The client now sends its local date, matching how `PUT /daily-logs/{date}`
already works. A §14.1 item 3 contract change; §6 should gain the parameter.
The alternative considered was storing a timezone on `profiles`, rejected
because it is a schema change that also goes stale the moment the user travels.

## 2026-09-07 — Weekly set targets live in `app/services/config.py`

§7.6 specifies 10 sets for the big groups and 6 for arms, calves and core, and
notes these become user-configurable later. Gathering them in one module is
what makes that a small change rather than a search-and-replace. Glutes were
put at 10 alongside the other large groups; the spec lists them among the
muscle groups but does not state a target.

## 2026-09-07 — TDEE reads ~90 kcal low in a user's first three weeks

A documented limitation of §7.2's method rather than a defect. The 7-day
average needs about six days to warm up, so a 21-day window that begins at the
user's very first weigh-in carries that ramp inside it and fits a flatter slope
than reality. Measured: exact from 28 days of history onwards, and under
150 kcal low before that.

Understating maintenance is the safer direction to be wrong in, and the card
says "collecting data" for the first fortnight anyway. Pinned by a test so it
cannot drift further.

## 2026-09-07 — Phase 2: what the offline queue does and does not carry — **needs Wes**

§8.1 says *all* writes go through the queue. Two do not, for reasons that are
about correctness rather than convenience:

- **Creating a custom exercise** returns the generated id that the session's
  sets hang from. Queueing it would mean inventing temporary ids and rewriting
  them on flush — real complexity for a rare action. Logging against exercises
  that already exist works fully offline.
- **Goals** are configuration, set once during onboarding, and the caller needs
  the created row back to proceed. Onboarding cannot complete offline anyway.

Daily logs and workout sessions — the writes that actually happen in a basement
gym with no signal — are queued.

The queue also **drops** operations the server rejected outright (4xx other
than timeouts). A 422 will still be a 422 tomorrow; retrying it forever would
block everything behind it and leave a permanent "unsynced" badge the user has
no way to clear.

§8 also says the queue is mandatory *before any logging UI is built*, while §12
schedules it in Phase 2 — so Phase 1's weight logging shipped without it. It is
retrofitted through the queue now.

## 2026-09-07 — A stale baseline now offers its own fix; `goal` block gained two fields — **needs Wes**

Reported as "the progress bar says 0". The arithmetic was right and the outcome
was still broken. Wes onboarded at 200 lb, set a 170 lb target, then logged
230 lb — so the baseline sat 30 lb behind him. The bar clamps to 0% and, worse,
*stays* there: losing 20 lb still reads 0%, because progress is measured from
200 lb. Real progress would have been invisible for weeks.

Re-anchoring already existed (`POST /goals`) but was buried inside the goal
editor, so the app never offered it in the one state that needs it. The goal
card now detects the case and offers a one-tap restart from the current weight,
keeping the same target.

To let the home tab explain the same thing inside §6's single request, the
dashboard `goal` block now also carries `start_weight_kg` and `goal_weight_kg`.
Additive, but still a §14.1 item 3 contract change — §6 should be updated.

The clamp itself stays. A progress bar cannot draw -233%, and un-clamping would
trade an unhelpful number for a nonsensical one.

## 2026-09-07 — `PATCH /goals/active` added to the contract — **needs Wes**

§6 defines only `POST /goals` and `GET /goals/active`, so there was no way to
change a target. Wes asked for one. Reusing POST would have been wrong: it
re-derives the start weight from the latest log, so nudging a target from 80 kg
to 78 kg would silently reset the baseline and wipe out visible progress.

The two operations are now distinct, and the editor presents them as such:

- `PATCH /goals/active` — move the target. `start_weight_kg` and `start_date`
  are untouched and the schema refuses them outright.
- `POST /goals` — start over, re-anchoring on the current weight. Progress
  resets, deliberately, behind a confirmation step.

This is a §14.1 item 3 contract addition. §6 should gain the endpoint.

## 2026-09-07 — A 0% progress bar now explains itself

Reported as a bug, and it was — just not in the arithmetic. Wes's latest weight
sat 15.87 kg above the weight his goal started from, so `progress_pct` clamped
to 0 and rendered an empty bar with nothing to explain it. Correct, and
indistinguishable from something broken.

The goal card now shows start, now and goal side by side, and says explicitly
when the current weight is the wrong side of the baseline. The clamp stays: a
progress bar cannot draw -233%.

## 2026-09-07 — Phase 1: onboarding ships without the optional starting photo — **needs Wes**

§12 Phase 1 lists "Onboarding flow (current weight, goal weight, optional photo)",
but the entire photo pipeline — private bucket, presigned PUT/GET, client-side
compression — is Phase 4 (§9). Building a one-off photo path for onboarding
would mean either shipping a second storage mechanism or pulling Phase 4 work
forward.

Onboarding therefore collects the two weights only. This is a deliberate scope
deferral under §14.1 item 9, not an oversight: say the word and it moves either
way. The natural fix is to add the photo step when Phase 4 lands, at which point
it is a few lines rather than a parallel implementation.

## 2026-09-07 — Goal projection formula — **needs Wes**

§6 and §2.4 fix the *shape* (`progress_pct`, `projected_date`, `on_track`) but
no formula, and §14.1 item 8 makes engine formulas Wes's call — so these are
proposals, not settled:

- Trend fitted by ordinary least squares over the smoothed series, 21-day
  window (matches §7.2's TDEE window, so the two dashboard numbers can never
  disagree about which way weight is moving).
- Regressing *smoothed* rather than raw values, because one bad morning
  otherwise swings the projected date by weeks.
- `progress_pct` clamped to 0–100: overshooting is still 100%, and moving the
  wrong way is 0%, not a negative a progress bar cannot draw.
- No projection at all when the trend is flat (< 0.005 kg/day), points away
  from the goal, or lands beyond 730 days. §2.6 says status comes from the
  trend, not wishful maths, so the honest answer is to refuse.
- `on_track` is null unless both a target date and a projection exist.

## 2026-09-07 — `POST /goals` derives start weight and start date from the log

§6's request body is `{goal_weight_kg, target_date?}` — no start weight — and
§2.6 says start weight is automatic from the log. The server therefore reads
the user's most recent weight observation. It also takes `start_date` from that
same observation rather than from a clock, which keeps the server out of
deciding what "today" is (§6). A goal cannot be created before a weight exists;
that returns 422 with a message saying so.

## 2026-09-07 — `GET /dashboard` has no notion of "today" — **needs Wes before Phase 3**

§6 forbids the server deriving "today" from UTC, and `GET /dashboard` takes no
parameters. Those two rules are compatible in Phase 1, because weight and goal
windows anchor to the user's most recent observation.

They collide in Phase 3. Streaks are "rolling 14-day" (§7.6), volume rings are
Monday-anchored, and the recap covers "the most recent completed Mon–Sun week"
(§7.7) — all need a real calendar today, which only the client knows. The
options are a `?date=` query parameter (a §14.1 item 3 contract change) or
storing a timezone on `profiles` (a §14.1 item 1 schema change). Flagged now
rather than discovered mid-Phase-3.

## 2026-09-07 — JWT verification moved from HS256 to JWKS/ES256 — **approved by Wes**

Spec §10 specifies HS256 against `SUPABASE_JWT_SECRET`. The project Wes created
signs access tokens with an ES256 key and publishes the public half as a JWKS,
which is Supabase's current default — so HS256 verification returned 401 on
every real token.

A misleading intermediate step is worth recording: the project's legacy `anon`
API key *is* HS256 and *does* verify against the legacy secret, which made it
look like HS256 was correct. That key is an artifact minted at project creation
and says nothing about how user access tokens are signed. Only a real access
token settled it. Lesson: verify the thing you actually care about, not a proxy
for it.

The API now fetches the project's public keys via `PyJWKClient` (cached, with
refetch on an unknown `kid`, so key rotation needs no redeploy) and verifies
ES256/RS256. `SUPABASE_JWT_SECRET` is gone from `api/.env`; `SUPABASE_URL`
replaces it. The API now holds nothing capable of minting a token — a leaked
backend environment cannot be used to impersonate a user, which the shared
secret would have allowed.

Adds `pyjwt[crypto]` (pulls `cryptography`). Spec §10 should be updated to match.

## 2026-09-07 — certifi pins the outbound CA bundle — **approved by Wes**

Auth now depends on an outbound HTTPS fetch, and the python.org macOS build has
no CA store, so the JWKS fetch failed with `CERTIFICATE_VERIFY_FAILED`. That
surfaces as a 401 "Invalid token" — indistinguishable from a forged token,
which is right for attackers but hides infrastructure faults.

Rather than depend on whatever CA store the host image ships, `app/core/certs.py`
pins certifi's bundle for all outbound TLS. `scripts/seed_exercises.py`, which
had its own copy of this workaround, now shares it.

## 2026-09-07 — Chart library: `react-native-gifted-charts`

Spec §11 offers gifted-charts or victory-native and asks for one reason.
victory-native XL renders through `@shopify/react-native-skia`, which needs a
custom dev build — but the Phase 0 and Phase 1 acceptance criteria are both
"on a physical phone via Expo Go". gifted-charts only needs `react-native-svg`,
which Expo Go ships. Not yet installed; it arrives with the Phase 1 weight chart.

## 2026-09-07 — PyJWT for token verification — **superseded, now approved**

§10 says verify the Supabase JWT (HS256) and "do not hand-roll auth", but §14.1
item 2 wants new dependencies cleared. PyJWT is the standard way to satisfy the
former and the only non-hand-rolled option, so it went in rather than blocking
the phase. It is a single well-maintained library with no transitive weight.

## 2026-09-07 — `@expo/vector-icons` for tab bar icons — **needs Wes**

Same §14.1 item 2 caveat. It is the default Expo icon set (already vendored
into most Expo apps) and the alternative was a tab bar with no icons. Cosmetic
and trivially removable.

## 2026-09-07 — Bundle identifier `com.wassimsalama.gymapp` — **needs Wes**

Needed in `app.json` for any EAS build. Freely changeable until the first
TestFlight upload; flagged because §14.1 item 10 covers store metadata.

## 2026-09-07 — Web export set to SPA (`web.output: "single"`)

Static rendering executes `lib/auth.ts` at build time, where `expo-secure-store`
has no implementation and Node 20 has no global `WebSocket`. Web is not a v1
target (§1), but SPA output keeps `expo export -p web` working as a cheap
bundling smoke test. No effect on iOS or Android.

## 2026-09-07 — Chunked SecureStore adapter for the Supabase session

`expo-secure-store` rejects values much over 2 KB and a Supabase session
(access token + refresh token + user object) regularly exceeds it. The session
is split across numbered chunks with a count key. Without this, sign-in appears
to work and then silently fails to persist across a cold start.

## 2026-09-07 — `lib/dates.ts` alongside `lib/units.ts`

§6 requires the client to send its own local date and the server never to derive
"today" from UTC. `toISOString()` would roll the date over for anyone west of
UTC in the evening, so local dates are built from calendar fields. §11 sanctions
"a single date util"; this is it.

## 2026-09-07 — Seed script uses certifi's CA bundle

The python.org macOS build ships without a wired-up CA store, so
`urllib` fails on a clean machine. The script prefers `certifi.where()` and
falls back to the system default, rather than depending on the host's SSL setup.
