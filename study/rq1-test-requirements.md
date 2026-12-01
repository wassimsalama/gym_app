# RQ1 test requirements

The design document for the RQ1 test suite. **The facts** (what the code does,
with file and line) were pulled from the code on `main` at `e98d7a7`. **The
design** (blocks, base choices, clause pairs, test paths, expected results) and
the tests were drafted by Claude (AI) at the group's request on 2026-11-30, for
the group to review. Declare this as project-specific AI use. Claude had
already built the four fault versions before designing these tests, so it knew
the bugs; the report must say so under threats to validity.

Ground rules from the methodology:

- Design from the criteria below, **not from the four bugs**. Don't open
  `study/faults/` until the suite is tagged `rq1-frozen`.
- Every test gets a written oracle, the expected value worked out by hand,
  before it is run.
- A test written afterwards because of a specific bug goes in a separate
  "regression" list and is reported separately.

Where the tests go and how to run them:

| Level | Folder | Run |
|---|---|---|
| Frontend unit (Jest) | `app/__tests__/` (never under `app/app/`, which Expo Router treats as routes) | `cd app && npm test` |
| End-to-end (Playwright) | `app/e2e/`, importing `test`/`expect` from `./fixtures` and fakes from `./fakes` | `cd app && npm run e2e:build && npm run e2e` |
| Backend unit (pytest) | `api/tests/` | `docker compose up -d`, then `cd api && .venv/bin/pytest` |

---

## A. Input space partitioning, Base Choice Coverage

**Facts: the input functions and their limits**

| Function | Inputs | What the code accepts | Where it is used |
|---|---|---|---|
| `parseWeightInput(raw, unit)` | `raw: string`, `unit: 'kg' \| 'lb'` | Replaces the first `,` with `.`, trims; `''` → null; `Number(...)` not finite or `<= 0` → null; otherwise converts to kg, rounded to 3 decimals (`lib/units.ts:69-75`) | Onboarding, Weight tab, Workout sets, Goal editor |
| `toKg(value, unit)` / `fromKg(kg, unit)` | number, unit | `kg` passes through; `lb` divides/multiplies by 2.2046226218487757 (`units.ts:11,25-32`) | Every weight shown or typed |
| `formatWeight(kg, unit, {decimals, withUnit})` | number \| null \| undefined | null / undefined / NaN → `'—'`; rounds (default 1 decimal); whole numbers drop the decimal; appends unit unless `withUnit: false` (`units.ts:43-53`) | Display |
| `formatDelta(deltaKg, unit)` | number \| null \| undefined | null / undefined / NaN → `'—'`; rounds to 1 decimal; `0` → `"0 kg"`; otherwise signed with `+` or U+2212 `−` (`units.ts:56-63`) | Display |
| `stepKg(kg, direction, unit)` | number, `1 \| -1`, unit | Steps 1.25 kg or 2.5 lb in the user's unit; never below 0; result in kg, 3 decimals (`units.ts:14,78-82`) | Workout steppers |
| `parseReps(raw)` / `stepReps(reps, direction)` | string / number | Not finite, `< 1` or `> 100` → null; rounds. Stepper clamps to 1–100 (`units.ts:85-94`) | Workout sets |
| `parseWholeNumber(raw, max)` | string, max | Trims; `''` → null; not finite, `< 0` or `> max` → null; rounds (`lib/macros.ts:53-59`). Called with max 20,000 for calories and 10,000 for each macro (`app/(tabs)/nutrition.tsx:96-99`) | Nutrition tab |
| `checkMacros(calories, protein, carbs, fat)` | number \| null ×4 | Null if calories null or `<= 0`; null if all three macros null; computed = 4P + 4C + 9F, null if `<= 0`; `mismatched` when \|entered − computed\| / computed `> 0.1` (`macros.ts:9-12,30-50`) | Nutrition tab note |

**Design: characteristics, blocks and base choices**

Base block marked with *. Base Choice Coverage gives 1 + Σ(blocks − 1) tests per
function. Each row of tests is one test in `app/__tests__/rq1-isp.test.ts`,
named `<ID>-<block>`, with its input and hand-worked expected value in the
test.

| ID | Function | Characteristics → blocks | Tests |
|---|---|---|---|
| A1 | `parseWeightInput` | number format → plain decimal*, comma decimal, padded with spaces, integer · sign → positive*, zero, negative · parseability → numeric*, empty, blank, text, non-finite · unit → kg*, lb | 11 |
| A2 | `toKg` / `fromKg` | direction → into kg*, out of kg · unit → lb*, kg | 3 |
| A3 | `formatWeight` | value → non-integer after rounding*, integer, null, undefined, NaN · unit → kg*, lb · decimals → default*, 2 · withUnit → default*, false | 8 |
| A4 | `formatDelta` | sign after rounding → positive*, negative, zero, rounds to zero · presence → number*, null, undefined, NaN · unit → kg*, lb | 8 |
| A5 | `stepKg` | direction → up*, down · unit → kg*, lb · where the step lands → above zero*, below zero | 4 |
| A6 | `parseReps` | range → inside 1–100*, 0, 1, 100, 101 · format → integer*, decimal, padded · parseability → numeric*, text, empty | 9 |
| A7 | `stepReps` | direction → up*, down · where the step lands → inside*, below 1, above 100 | 4 |
| A8 | `parseWholeNumber` | value → inside*, negative, zero, at max, above max · parseability → numeric*, empty, blank, text · format → integer*, decimal, padded · field limit → calories 20,000*, macro 10,000 | 11 |
| A9 | `checkMacros` | calories → positive*, zero, negative, null · macros filled → all three*, some, none, all zero · agreement → within 10%*, over by >10%, under by >10% | 9 |
| A10 | login throttle | failures so far → within the free 4*, 4th, 5th, 6th, 7th, 8th, 9th · address → normalised*, mixed case and spaces · plus success resets and the lock counts down | 10 |
| A11 | `describeWait` | size → 2–59 s*, 1 s, exactly 60 s, over a minute, the 900 s cap | 5 |
| | | **Total** | **82** |

Boundaries were chosen as their own blocks wherever the code has a limit
(0 and 100 reps, 0 and the field maximum, the 4th and 5th failure, 60 s), and
the base values are ordinary entries a user would type (80.5, 8 reps, 2,500
kcal, macros of 150/200/67 g = 2,003 kcal).

---

## B. Logic coverage: Correlated Active Clause Coverage

**Facts: predicates with two or more clauses**

Frontend (Jest):

| ID | Predicate | Clauses | Where |
|---|---|---|---|
| P1 | `status === undefined \|\| status === 0 \|\| status === 429 \|\| status >= 500` (after `!error` and the `name === 'AuthRetryableFetchError'` checks) | a, b, c, d | `isServerFault`, `lib/auth.ts:145-151` |
| P2 | `!Number.isFinite(value) \|\| value <= 0` | a, b | `parseWeightInput`, `units.ts:73` |
| P3 | `!Number.isFinite(value) \|\| value < 1 \|\| value > 100` | a, b, c | `parseReps`, `units.ts:92` |
| P4 | `kg === null \|\| kg === undefined \|\| Number.isNaN(kg)` | a, b, c | `formatWeight`, `units.ts:48` (same shape in `formatDelta`, `units.ts:57`) |
| P5 | `calories === null \|\| calories <= 0` | a, b | `checkMacros`, `macros.ts:36` |
| P6 | `protein === null && carbs === null && fat === null` | a, b, c | `checkMacros`, `macros.ts:37` |
| P7 | `!Number.isFinite(value) \|\| value < 0 \|\| value > max` | a, b, c | `parseWholeNumber`, `macros.ts:57` |
| P8 | `losing ? drift > 0 : drift < 0`, where `losing = goal < start` | 2 | `driftFromBaselineKg`, `lib/goalState.ts:25-29` |
| P9 | `days === null \|\| series.length === 0` | a, b | `sliceSeries`, `lib/ranges.ts:39` |
| P10 | `r.days !== null && span < r.days / 2` | a, b | `unavailableRanges`, `ranges.ts:70` |
| P11 | `this.status === 0 \|\| === 408 \|\| === 429 \|\| >= 500` | a, b, c, d | `ApiError` retryable check, `lib/http.ts:67` |
| P12 | `over <= 0 ? 0 : BACKOFF[min(over − 1, 3)]`, where `over = failures − 4`, backoff 30/60/300/900 s | single clause, but the boundary is 4 failures | `recordFailure`, `lib/loginThrottle.ts:59-71` |

The sign-in screen's own decision is a chain: `email_not_confirmed` → message
and resend button, no attempt counted; else `isServerFault` → "could not reach
the server", no attempt counted; else count a failure and show the lockout or
Supabase's message (`app/(auth)/sign-in.tsx:57-81`). It lives in a screen, so it
is reachable from Playwright with `fakeSupabase(page, { signIn: … })`.

Backend calculation layer (pytest; the lowest baseline mutation scores are
`suggestions.py` at 64.5% and `plateaus.py` at 67.6%):

| ID | Predicate | Clauses | Where |
|---|---|---|---|
| Q1 | `not estimate.reliable or estimate.estimate_kcal is None or mean_calories is None` | a, b, c | `api/app/services/suggestions.py:80`, `from_tdee()` |
| Q2 | `projected_date is None or target_date is None or on_track is None` | a, b, c | `suggestions.py:163`, `from_goal()` |
| Q3 | `not estimate.reliable or estimate.estimate_kcal is None` | a, b | `suggestions.py:228`, `from_low_intake()` |
| Q4 | `calorie is not None and calorie.deficit > MEANINGFUL_DEFICIT_KCAL` | a, b | `plateaus.py:113`, `detect()` |
| Q5 | `recovery is not None and recovery.shortfall >= REST_DAY_SHORTFALL` | a, b | `plateaus.py:116`, `detect()` |
| Q6 | `slope_kg_per_day is None or abs(slope_kg_per_day) < MIN_MEANINGFUL_SLOPE_KG_PER_DAY` | a, b | `projection.py:84`, `project_goal_date()` |
| Q7 | `target_date is None or projected is None` | a, b | `projection.py:112`, `evaluate()` |
| Q8 | `weight_kg <= 0 or reps <= 0` | a, b | `prs.py:48`, `epley_e1rm()` |
| Q9 | `self.previous_best is not None and self.e1rm > self.previous_best` | a, b | `recap.py:22`, `was_a_record()` |
| Q10 | `smoothed_start is not None and smoothed_end is not None` | a, b | `recap.py:72`, `build()` |
| Q11 | `n != len(ys) or n < 2` | a, b | `stats.py:15`, `least_squares_slope()` |
| Q12 | `not self.complete or self.signed_up == 0` / `as_of is None or as_of >= window_ends` | a, b | `metrics.py:35`, `:65` |

**Design: CACC test requirements**

For an OR, the minor clauses are all false, so the major clause decides P; for
an AND, they are all true. The shared half of each pair (all false, or all
true) is one test, so an n-clause predicate needs n + 1 tests. Frontend tests
are in `app/__tests__/rq1-cacc.test.ts`, backend tests in
`api/tests/test_rq1_cacc.py`, named after the predicate and clause.

| Predicate | Shared test (P's other value) | One test per clause, that clause alone flipped | Extra | Tests |
|---|---|---|---|---|
| P1 `isServerFault` | status 400 → false | a: no status · b: 0 · c: 429 · d: 500 → true | 499 → false (boundary of d); null → false; retryable class with 400 → true | 8 |
| P2 `parseWeightInput` | "5" → accepted | a: "abc" · b: "-1" → null | | 3 |
| P3 `parseReps` | "50" → 50 | a: "abc" · b: "0" · c: "101" → null | | 4 |
| P4 `formatWeight` | 80 → "80 kg" | a: null · b: undefined · c: NaN → "—" | | 4 |
| P5 `checkMacros` calories | 2000 → checked | a: null · b: 0 → skipped | | 3 |
| P6 `checkMacros` macros (AND) | all null → skipped | a: protein 100 → 400 kcal · b: carbs 100 → 400 · c: fat 100 → 900 | | 4 |
| P7 `parseWholeNumber` | "50" (max 100) → 50 | a: "abc" · b: "-1" · c: "101" → null | | 4 |
| P8 `driftFromBaselineKg` | as (L∧U)∨(¬L∧D): losing +2 → 2, −2 → null; gaining −2 → 2, +2 → null | L active: the same +2 drift is wrong only when losing | null / undefined current → null | 6 |
| P9 `sliceSeries` | 2W of 20 days → last 14 | a: All → whole series · b: empty → empty | | 3 |
| P10 `unavailableRanges` (AND) | one series spanning 10 days covers every pair: 1M (a, b true) out; 2W (b false) and All (a false) stay | | < 2 points → all but All | 2 |
| P11 `ApiError.isRetryable` | 400 → false | a: 0 · b: 408 · c: 429 · d: 503 → true | 499 → false | 6 |
| Q1 `from_tdee` | reliable, 2,500 kcal, mean 2,000 → one suggestion (−0.45 kg/week) | a: unreliable · b: no estimate · c: no mean → none | | 4 |
| Q2 `from_goal` | all present, on track → "ahead"; behind → "later" | a: no projection · b: no target · c: on_track unknown → none | | 5 |
| Q3 `from_low_intake` | reliable 2,500, 14 days at 1,400 → fires (56%) | a: unreliable · b: no estimate → none | | 3 |
| Q4 plateau calorie (AND) | 400 kcal deficit → attached | a: no context · b: exactly 300 → not attached | | 3 |
| Q5 plateau recovery (AND) | shortfall 2 → attached | a: no context · b: shortfall 1.9 → not attached | | 3 |
| Q6 `project_goal_date` | −0.1 kg/day, 10 kg to go → 100 days | a: no slope · b: −0.004 → none | | 3 |
| Q7 `evaluate` | target in 200 days, projection in 100 → on track | a: no target · b: flat trend → on_track None | | 3 |
| Q8 `epley_e1rm` | 100 kg × 5 → 116.67 | a: 0 kg · b: 0 reps → 0 | | 3 |
| Q9 `was_a_record` (AND) | 120 vs 110 → record | a: no previous · b: equal → not a record | | 3 |
| Q10 recap delta (AND) | 80 → 79 → −1.0 | a: no start · b: no end → None | | 3 |
| Q11 `least_squares_slope` | 3 points on y = 2x → 2.0 | a: lengths differ · b: one point → None | | 3 |
| | | | **Frontend 47, backend 36** | **83** |

Q12 (admin metrics) was left out: it is not part of the dashboard. The
sign-in screen's three-way decision is covered from Playwright (C9–C13).

---

## C. Graph coverage: edge coverage of the user flows (Playwright)

**Facts: screens (nodes)**

| Node | Route | Reachable when |
|---|---|---|
| Sign in | `/sign-in` | Signed out (`app/_layout.tsx`, `Stack.Protected guard={!session}`) |
| Sign up | `/sign-up` | Signed out |
| Forgot password | `/forgot-password` | Always (outside both guards) |
| Reset password | `/reset-password` | Always; shows the form only with a session from a recovery link (`app/reset-password.tsx:53-58`) |
| Entry | `/` (`app/index.tsx`) | Decides where to go on a cold load |
| Onboarding | `/onboarding` | Signed in |
| Dashboard and tabs | `/`, `/weight`, `/nutrition`, `/workout`, `/photos` | Signed in |
| Settings | `/settings` (modal) | Signed in |

**Facts: transitions (edges) found in the code**

| Edge | From → to | Trigger | Network calls (to fake) | Where |
|---|---|---|---|---|
| E1 | Entry → Sign in | Cold load, no session | none | `app/index.tsx:39` |
| E2 | Entry → Onboarding | Cold load, signed in, `GET /goals/active` → 404 | `GET /goals/active` | `index.tsx:20-31` |
| E3 | Entry → Dashboard | Cold load, signed in, goal exists, **or** the goal request fails | `GET /goals/active` | `index.tsx:22-31` |
| E4 | Sign in → Sign up | "Create one" link | none | `sign-in.tsx:167` |
| E5 | Sign up → Sign in | link | none | `sign-up.tsx:72` |
| E6 | Sign in → Forgot password | "Forgotten your password?" link | none | `sign-in.tsx:129` |
| E7 | Forgot password → Sign in | link | none | `forgot-password.tsx:74` |
| E8 | Sign in → Dashboard | Submit, Supabase accepts | `POST /auth/v1/token?grant_type=password` | guard swap in `_layout.tsx` |
| E9 | Sign in → Sign in (error shown) | Submit, Supabase rejects; 4 free attempts, then 30/60/300/900 s lockouts | as E8 | `sign-in.tsx:57-81`, `loginThrottle.ts` |
| E10 | Sign up → Sign up ("check your email" notice) | Submit; button disabled until email given and password has 6+ characters | `POST /auth/v1/signup` | `sign-up.tsx:23-28,69` |
| E11 | Forgot password → "sent" state → back to form | Submit / "Send it again" | `POST /auth/v1/recover` | `forgot-password.tsx:18-24,51` |
| E12 | Reset password → Dashboard | Matching passwords, 6+ characters, Supabase accepts | `PUT /auth/v1/user` | `reset-password.tsx:30-48,100` |
| E13 | Reset password → Forgot password / Sign in | "Request a new link" / sign-in button (link used or expired) | none | `reset-password.tsx:105-109` |
| E14 | Onboarding → Dashboard | Valid current and goal weight | `PUT /daily-logs/<today>`, then `POST /goals` | `onboarding.tsx:30-52` |
| E15 | Dashboard → Settings → back | Settings button / back | none | `(tabs)/index.tsx:289`, `settings.tsx:109` |
| E16 | Settings → Sign in | Sign out | `POST /auth/v1/logout` | `settings.tsx:118` |
| E17 | Settings → Sign in (with "account deleted" notice) | Delete account | `POST /account/delete`, `POST /auth/v1/logout` | `settings.tsx:84-97` |
| E18 | Reset password → Dashboard | Arriving with an ordinary session, not from a recovery link | none | `reset-password.tsx:53-58` |

**Facts: logging flows (edges)**

| Edge | From → to | Trigger | Network calls | Where |
|---|---|---|---|---|
| L1 | Weight → saved | Type a weight, Save | `PUT /daily-logs/<today>` with `weight_kg` | `(tabs)/weight.tsx:159-178` |
| L2 | Weight → error | Save with an unreadable weight | none | `weight.tsx:160-163` |
| L3 | Nutrition → saved | Type calories and macros, Save | `PUT /daily-logs/<today>` with only the fields typed | `(tabs)/nutrition.tsx:129-150` |
| L4 | Nutrition → mismatch note → saved | Macros more than 10% off the calories | as L3; the note never blocks | `nutrition.tsx:206-211` |
| L5 | Photos → viewer → confirm → deleted | Open a photo, Delete, confirm | `DELETE /photos/<id>`, then `GET /photos` again | `(tabs)/photos.tsx:177-200,386,459-470` |
| L6 | Photos → viewer → confirm → kept | Delete, then Keep | none | `photos.tsx:469` |
| L7 | Photos → viewer → grid | Close | none | `photos.tsx:378` |
| L8 | Photos → previous month | "Previous month" | `GET /photos?year=&month=` for the month before | `photos.tsx:229` |

The workout tab (exercise search, sets, cardio) is outside this suite's scope
for time.

**An observation from checking the fakes, not a design decision:** signing in
from the sign-in screen (E8) lands on the dashboard without calling
`GET /goals/active`, so a new account with no goal skips onboarding. A cold
load while signed in (E2) does send it to onboarding. Decide whether your graph
treats this as intended.

**Design: test paths**

Every edge is covered by at least one path. Tests are in
`app/e2e/rq1-auth-flow.spec.ts` (C) and `app/e2e/rq1-logging-flow.spec.ts`
(L), and run in both Mobile Safari and Desktop Chrome. Each oracle checks the
screen, the route and the requests sent.

| Test | Edges | Fakes (outcome) | Oracle |
|---|---|---|---|
| C1 | E1 | none | `/sign-in`, email field shown |
| C2 | E2 | signed in; goal 404 | `/onboarding`, "Two numbers", `GET /goals/active` sent |
| C3 | E3 | signed in; goal exists | Dashboard |
| C4 | E3 | signed in; goal request fails | Dashboard, not onboarding |
| C5 | E4, E5 | none | `/sign-up` with "Six characters minimum.", back to `/sign-in` |
| C6 | E6, E7 | none | `/forgot-password` with "Reset your password", back to `/sign-in` |
| C7 | E8 | sign-in ok; goal exists | Dashboard; token request with `grant_type=password` and the typed email and password |
| C8 | E8 | sign-in ok; no goal | `/onboarding` (spec §2.6). **Fails: defect 1** |
| C9 | E9 | invalid credentials | "Invalid login credentials", still `/sign-in` |
| C10 | E9 | invalid credentials ×5 | "Too many attempts. Try again in 30 seconds.", button shows the wait |
| C11 | E9 | email not confirmed ×5 | confirmation panel, no lockout; Resend sends `POST /auth/v1/resend` (type signup) and shows "Sent" |
| C12 | E9 | network error ×5 | "Could not reach the server. Nothing is wrong…", no lockout |
| C13 | E9 | 503 ×5 | same as C12 |
| C14 | E10 | sign-up ok | 5-character password sends nothing; 6 sends `POST /auth/v1/signup`; "Check your email…" |
| C15 | E10 | user already exists | "User already registered" |
| C16 | E11 | recover ok | "sent" state, `POST /auth/v1/recover` with the email; "Send it again" shows the form |
| C17 | E12 | recovery link in the URL; update ok | form shown; mismatch note, then cleared; `PUT /auth/v1/user` with the new password; Dashboard |
| C18 | E13 | no session | "Request a new link" → `/forgot-password`; "Back to sign in" → `/sign-in` |
| C19 | E18 | ordinary session | `/reset-password` sends you to the Dashboard |
| C20 | E14 | signed in; no goal; writes ok | "abc" → "Enter your current weight"; 90/80 lb → `PUT /daily-logs/<today>` {40.823 kg} before `POST /goals` {36.287 kg}; Dashboard |
| C21 | E15 | signed in | `/settings`, Done → Dashboard |
| C22 | E16 | signed in | `/sign-in` and `POST /auth/v1/logout`. **Fails: defect 2** |
| C23 | E17 | signed in; delete ok | "delete" does nothing; "DELETE" → `/sign-in` with the removed-account notice; logout sent |
| L1 | L1 | writes ok | `PUT /daily-logs/<today>` {81.873 kg} for 180.5 lb |
| L2 | L2 | none | "Enter a weight first", nothing sent |
| L3 | L3 | reads and writes ok | no note (2,003 vs 2,000); "Saved for today."; body has exactly the four fields |
| L4 | L4 | reads and writes ok | note "…2003 kcal, but you entered 2500"; still saves |
| L5 | L5 | one photo; delete ok | "Delete this photo?"; `DELETE /photos/7`; tile gone |
| L6 | L6 | one photo | "Keep" closes the question; no DELETE sent |
| L7 | L7 | one photo | Close returns to the grid |
| L8 | L8 | no photos | second `GET /photos` asks for the month before |

**Defects found while building and running this suite** (on `main`, before any fault was injected):

1. **A new account skips onboarding when it signs in** (C8). After a
   successful sign-in on the sign-in screen, the app opens the dashboard
   without checking for a goal. A cold load does check (C2). Reproduce: sign
   in with an account that has no active goal; the dashboard opens, not
   onboarding.
2. **Signing out shows an "expired link" screen** (C22). Settings → Sign out
   lands on `/reset-password`, which reads "This link has expired or has
   already been used". With no session, the router falls back to the first
   screen outside the guards, and `reset-password` is listed first in
   `app/_layout.tsx`.

Both are marked `test.fail()`, expected failures, so the suite stays green and
flips to failing if either is fixed. Neither is fixed, because the code must
stay frozen for the study.

**Using the fakes** (`app/e2e/fakes.ts`):

```ts
import { fakeApi, fakeSupabase, startSignedIn, FAKE_USER } from './fakes';
import { expect, test } from './fixtures';

test('…', async ({ page }) => {
  const auth = await fakeSupabase(page, { signIn: 'invalid_credentials' });
  const api = await fakeApi(page, { 'GET /goals/active': { status: 404, json: { detail: 'none' } } });
  // await startSignedIn(page);   // to begin already signed in
  await page.goto('/sign-in');
  // … drive the page, then assert on the screen, page.url(), auth.calls, api.calls
  expect(api.unhandled).toEqual([]);   // optional: every API call was expected
});
```

- **Auth outcomes:** `ok`, `invalid_credentials`, `email_not_confirmed`,
  `user_already_exists`, `weak_password`, `same_password`,
  `over_request_rate_limit` (429), `server_error` (500), `unavailable` (503),
  and `network-error` (the request never reaches a server).
- **API fakes:** keyed `'METHOD /path'`, where `*` matches one path segment. A
  value is a response, a function of the call, or `'network-error'`.
- **Unfaked requests:** any API request without a fake gets a 501 and is
  listed in `unhandled`.
- **Expected console warning:** the browser logs "Failed to decode downloaded
  font" for the icon package's own copy of Ionicons. Production does the same:
  the deploy drops that copy, and the app loads its vendored one instead.

---

## Freezing the suite

1. Commit all designed tests; each of you commits your own.
2. Run all three suites green, plus `npm run typecheck` and `npm run lint`.
3. Tag the last test commit and push the tag:
   `git tag rq1-frozen && git push origin rq1-frozen`.
4. From here on, change no tests. The procedure continues in `study/README.md`.
