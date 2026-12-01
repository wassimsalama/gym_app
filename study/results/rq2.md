# RQ2 — when the gated pipeline reports a fault

Recorded 2026-11-30, 21:31–23:14 Eastern (02:31–04:14 UTC on 1 Dec), with
`study/rq2_run.py`; timings collected with
`study/rq2_timings.py --baseline --csv study/results/rq2_runs.csv`.

- **Code:** the four fault branches built by `study/make_faults.sh rq1-frozen`,
  so every run uses the frozen suite (`rq1-frozen`, `86144ff`).
- **Pull requests:** each fault has its own PR into `main`, never merged:
  #9 delete-on-web, #8 reset-password, #10 unconfirmed-sign-in, #7 icon-font.
- **Repetitions:** 5 per fault, 20 in all. A repetition is an empty commit
  ("study: RQ2 repetition N of 5") pushed to the fault branch. It starts three
  workflow runs: CI on the push, CI on the PR, and E2E on the PR. The driver
  waits for all three to finish before the next push, since a newer push
  cancels runs still in progress. Faults run one at a time, so they never
  queue behind each other for GitHub's runners. No run was cancelled or timed
  out; every repetition has all three runs.
- **Gate:** branch protection on `main` requires `api — ruff + pytest`,
  `app — tsc + eslint` and `e2e — playwright` (from GitHub Actions), enforced
  for everyone, admins included. The deploy job (`deploy — web`) runs only on
  `main`, so it was skipped on every fault branch.

Measures (per repetition, then median and IQR over the five):

- **Time to first failing check:** from the push reaching GitHub (the first run
  created for the commit) to the first run that finishes with a failure.
- **Blocked:** a required check failed, so the PR cannot be merged, and so the
  fault cannot reach `main` or be deployed.
- **Pipeline time:** from the push to the last of the three runs finishing.

## Results

| Bug (Table 2) | Blocked | Time to first failing check | Failing check | Time live in production (before) |
|---|---|---|---|---|
| Delete did nothing on the web | 5/5 | 176 s [IQR 160–185] | e2e — playwright | 25 hours |
| Sign-in stuck on the reset-password screen | 5/5 | 208 s [IQR 192–210] | e2e — playwright | 30 days |
| Unconfirmed accounts could not sign in | 5/5 | 156 s [IQR 154–161] | e2e — playwright | 20 hours |
| Icon font missing in Safari | 0/5 | — (every check passed) | — | 1.5 hours |

**3 of 4 faults blocked before merge and deploy, in all 15 of their
repetitions.** Over those 15 runs the first failing check came 164 s after
the push (median; IQR 160–195 s; range 136–214 s), about 2¾ minutes. The same
three bugs were live for 20 hours to 30 days before. The icon-font fault
passed all three checks in all five repetitions, and PR #7 is mergeable: under
the gate it would have shipped, exactly as before.

| Pipeline | Pipeline time | What it could stop |
|---|---|---|
| Ungated (CI on `main` before 11 Nov 2026) | 46 s [IQR 41–50] (n=18) | nothing: Railway rebuilt on every push and the web build was uploaded by hand |
| Gated, all checks pass (icon-font) | 128 s [IQR 124–148] (n=5) | any fault the suite detects |
| Gated, a check fails (the other three) | 164 s [IQR 160–195] (n=15) | — |

Where the time goes, from the E2E job's step timings (median seconds [IQR],
n=5 each; `study/rq2_steps.py`, saved in `rq2_e2e_steps.json`):

| Fault | Waiting for a runner | Setup (checkout, Node, `npm ci`) | Install browsers | Build web app | Run tests | Check red/green after push |
|---|---|---|---|---|---|---|
| delete-on-web | 6 | 23 | 41 [37–52] | 21 | 68 [67–71] | 176 |
| reset-password | 6 | 25 | 44 [43–64] | 18 | 87 [86–92] | 208 |
| unconfirmed-sign-in | 7 | 25 | 34 [34–35] | 23 | 63 [56–64] | 156 |
| icon-font (passes) | 6 | 22 | 33 [33–35] | 21 | 43 [41–51] | 128 |

Across all 20 runs, everything before the tests start takes 85 s [IQR 79–91]:
about half the pipeline. Uploading the report adds 1–2 s.

Per-repetition rows: `rq2_runs.csv`.

## Notes for interpreting this

- **CI and the frozen suite together.** In every failing repetition, both CI
  runs (backend and frontend unit tests, lint, type checks) passed and E2E
  failed. That matches RQ1, where only the end-to-end tests caught these
  faults (`rq1-replay.md`). RQ2 adds *when*: the failure is reported on the
  PR, before anything is merged.
- **Ungated vs. gated detect the same faults.** Both run the same frozen
  suite, so the detection result does not change; what changes is whether a
  red check stops the release. Under the ungated pipeline the three detected
  bugs would still have been reported within minutes, then deployed anyway,
  and stayed live until someone fixed them. The "time live" column is that
  historical outcome.
- **Why time to first failure equals pipeline time for the detected faults.**
  The CI runs finish first and pass; the E2E run is the only one that fails,
  and it is also the last to finish. GitHub marks the check red only when the
  job ends, and Playwright runs the whole suite before ending, so the first
  failing check arrives when the E2E job is done.
- **Why failing runs take longer than passing ones.** The detected faults take
  156–208 s against 128 s for a passing run. The difference is in the test
  step, which takes 43 s when everything passes and grows with the number of
  failing tests: unconfirmed-sign-in (2 failing tests in the local replay)
  63 s, delete-on-web (4) 68 s, reset-password (6) 87 s. In CI, Playwright
  retries each failing test once, and a failing assertion waits out its
  timeout before failing, so each failing test adds time. The other steps
  differ only by runner noise (the browser install varies most, 28–72 s).
  Stopping at the first failure (Playwright's `maxFailures`) or running the
  tests most likely to fail first would report sooner; that is the
  prioritization work left to future work.
- **The cost of the gate.** A clean PR now waits about 2 minutes for its
  checks instead of 46 s. The E2E job sets the pace: 85 s to get ready
  (mostly installing browsers and building the web app), then 43 s to run 70
  tests. Caching the Playwright browsers would cut much of the 33–44 s
  install. The ungated baseline also ran a smaller test set (no frontend
  tests, no E2E), so the difference is the cost of the new tests and the gate
  together.
- **Stability.** The verdict never changed between repetitions: the three
  detected faults failed E2E in 5/5 runs each, and icon-font passed 5/5,
  matching the local replay every time. Which tests failed
  in CI, and whether any passed on retry, is in each run's Playwright report
  artifact, which needs a signed-in download; the local replay found no flaky
  tests.
- **How "blocked" was checked.** From the branch protection settings (the
  three required checks, enforced for everyone) and the conclusion of
  `e2e — playwright` on each repetition's commit. A screenshot of the merge
  box on PR #9 ("Merging is blocked") would show it directly.
- **Limits.** Five repetitions per fault, run on one evening on GitHub's hosted
  runners, so timings depend on their load. "Time live" was measured from
  release to fix, and includes the time it took someone to notice; the gated
  time is the time to a red check, not to a fix. The faults were re-injected
  on the current code, not at the commit where each bug first appeared.
