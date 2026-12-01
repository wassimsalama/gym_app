# Playwright CI flaky-test results

Playwright reported **0 flaky in 1,750 test results over 25 runs (0%)**. Across those runs, 1,682 results passed and 68 failed.

Each included run reported 70 test results. The 25 qualifying runs were the 20 RQ2 repetitions (#27–#46), the runs on PRs #6 and #11, and three completed PR-opening runs (#23, #24, and #26). Run #25 was cancelled, and none of the scheduled runs reached 70 results.

The CI failures matched the local replay. L5 and L6 failed on `fault/delete-on-web`, C7, C18, and C19 failed on `fault/reset-password`, and C11 failed on `fault/unconfirmed-sign-in`. These failures occurred in both browsers. All tests on `fault/icon-font` counted as passed.

See [the per-run CSV](rq2_ci_tests.csv) for the run links and browser-specific results.