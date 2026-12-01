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
| `rq2_timings.py` | Pulls per-push timings for the fault branches from GitHub Actions |
| `results/` | Recorded results, starting with the baseline mutation scores |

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
git switch fault/delete-on-web
cd app && npm test && npm run e2e:build && npm run e2e     # frozen suite
```

For the original suite, check out the old tests on top of the fault branch in a
scratch worktree (`git checkout rq1-base -- app/__tests__ app/e2e api/tests`).

## RQ2: pipeline timings

1. Turn on branch protection for `main` and require the CI and E2E checks.
   Without it, "blocked before merge" is not true.
2. Push each fault branch and open a PR into `main`. **Never merge one.**
3. For each repetition (at least five), push an empty commit and wait until
   every run on it has finished before pushing the next. A newer push cancels
   the older run on a branch, and cancelled runs are not counted:

   ```bash
   git commit --allow-empty -m "study: repetition 2" && git push
   ```

4. Collect the results:

   ```bash
   api/.venv/bin/python study/rq2_timings.py --baseline --csv study/results/rq2_runs.csv
   ```

   The API's venv is used for its CA certificates; python.org's macOS Python
   has none. The ungated baseline comes from CI runs on `main` before 11 Nov
   2026: median 46 s, IQR 41–50 s, n = 18.

5. Close the PRs without merging, then delete the fault branches.
