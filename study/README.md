# CIS*4150 study: tooling and procedure

Everything needed to produce the RQ1 and RQ2 results for the report. RQ1 asks
whether tests designed from coverage criteria catch more faults; RQ2 asks how
early the gated pipeline reports a fault, with the test suite held fixed.

| File | What it is |
|---|---|
| `rq1-test-requirements.md` | The RQ1 design document: facts from the code, plus the tables the designed tests come from |
| `mutation_summary.py` | Turns a mutmut and a StrykerJS run into one Markdown table |
| `make_faults.sh` | Creates `fault/<name>` branches: the frozen code plus exactly one bug |
| `faults/*.patch` | The two bugs that have to be re-injected by hand (see below) |
| `replay_faults.sh` | RQ1 bug replay: runs the original and the frozen suite on every fault branch |
| `rq2_run.py` | RQ2 driver: pushes the repetitions to each fault branch, one at a time |
| `rq2_timings.py` | Pulls per-push timings for the fault branches from GitHub Actions |
| `rq2_steps.py` | Pulls per-step timings of the E2E job in each repetition |
| `results/` | Recorded results: mutation scores, `rq1-replay.md`, `rq2.md` and their data |

## Order of work

1. **Baseline**: done, see `results/baseline-mutation.md`. The original suite
   scores 78.5% on `app/services` (mutmut) and 0.0% on `lib/` (StrykerJS).
2. **Tag the starting point.** Once this branch is merged, tag `main` as
   `rq1-base` before any designed test is added. The original suite is the
   tests at that tag.
3. **Design, then write, the tests** from the coverage criteria, without
   looking at the fault patches. Tag the last test commit `rq1-frozen`. From
   then on, change no tests, or the frozen suite is no longer the one measured.
4. **RQ1 measurements** at `rq1-frozen` (below).
5. **Build the faults**: `study/make_faults.sh rq1-frozen`.
6. **RQ1 bug replay** and **RQ2 runs** on the fault branches (below).

## Mutation testing

```bash
docker compose up -d                                    # Postgres for the API tests
cd api && rm -rf mutants && .venv/bin/mutmut run --max-children 1   # about 4 minutes
cd ../app && npm run test:mutation                      # seconds today; longer once tests exist
cd .. && python3 study/mutation_summary.py > study/results/frozen-mutation.md
```

`--max-children 1` is required: every pytest session drops and recreates the
tables in one shared test database, so parallel workers would interfere.

**Equivalent mutants.** A survivor counts against the suite until someone
checks it by hand and decides that no test could ever tell it apart from the
original. List those in `results/equivalent.txt`, one ID per line, with a
`# reason` comment. The ID is mutmut's name (`mutmut results` lists them; `mutmut
show <name>` prints the diff), or `<file>#<id>` for Stryker (from
`app/reports/mutation/mutation.html`). Then:

```bash
python3 study/mutation_summary.py --equivalent study/results/equivalent.txt
```

Apply the same equivalence list to the baseline and the frozen run, so both
scores use the same denominator.

## The four fault versions

| Branch | How | What it restores |
|---|---|---|
| `fault/reset-password` | `git revert` of `7a9eb42` | Signing in from the reset-password screen leaves the user on it |
| `fault/icon-font` | `git revert` of `9fcc220` | The font is required from inside `node_modules` again, so the deploy drops it; also removes the font guard the fix added to `verify-build.js` |
| `fault/delete-on-web` | `faults/delete-on-web.patch` | Deleting a photo goes through `Alert.alert`, which react-native-web stubs out, so nothing happens on the web; also removes the ESLint rule the fix added. The fix also covered discarding a workout and the account-deleted message; those stay fixed |
| `fault/unconfirmed-sign-in` | `faults/unconfirmed-sign-in.patch` | Sign-up sends no confirmation redirect, and sign-in treats an unconfirmed address as a wrong password: raw error, counted toward the lockout, no resend button. The other half of the original bug was Supabase's Site URL setting, which is outside the code |

The last two fixes no longer revert cleanly on today's code, so their
behaviour was restored by hand. Every faulty version passes `tsc`, ESLint and
Prettier, so CI can only catch it with a test.

The icon-font bug only shows up because Wrangler skips `node_modules` paths on
upload. `app/e2e/serve.js` now does the same, so a test that checks the icon
font in WebKit can catch it. On the fault build, the font request is answered
with `text/html`, as it was in production.

## RQ1: bug replay

For each fault branch, run the original suite (tests from `rq1-base`) and the
frozen suite, and note which test, if any, fails:

```bash
study/replay_faults.sh                  # about 6 minutes; every fault/* branch
```

It runs both suites on `rq1-frozen` first, as a control, then on each fault,
each in a throwaway worktree, and prints the results table. Raw Jest and
Playwright JSON goes to `results/replay/` (not committed). Recorded results:
`results/rq1-replay.md`.

## RQ2: pipeline timings

1. Turn on branch protection for `main` and require the CI and E2E checks.
   Without it, "blocked before merge" is not true.
2. Push each fault branch and open a PR into `main`. **Never merge one.**
3. Run the repetitions (about 1 h 45 min for 4 faults × 5):

   ```bash
   api/.venv/bin/python study/rq2_run.py
   ```

   For each fault, one at a time, it pushes an empty commit ("study: RQ2
   repetition N of 5") and waits until all three runs on it (CI on the push,
   CI on the PR, E2E) have finished before pushing the next. A newer push
   cancels the older run on a branch, and cancelled runs are not counted. It
   resumes where it stopped. Only commits whose message starts with "study:
   RQ2 repetition" are counted, so push repetitions by hand only with that
   message.

4. Collect the results:

   ```bash
   api/.venv/bin/python study/rq2_timings.py --baseline --csv study/results/rq2_runs.csv
   api/.venv/bin/python study/rq2_steps.py
   ```

   The API's venv is used for its CA certificates; python.org's macOS Python
   has none. Without a token GitHub allows 60 API requests an hour, so run
   these some time after the driver stops polling. The ungated baseline comes
   from CI runs on `main` before 11 Nov 2026: median 46 s, IQR 41–50 s,
   n = 18. Recorded results: `results/rq2.md`.

5. After the report is submitted, close the PRs without merging, then delete
   the fault branches. The workflow runs stay on GitHub.
