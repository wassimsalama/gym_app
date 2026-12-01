# RQ1 bug replay

Recorded 2026-12-01 with `study/replay_faults.sh` (5 min 45 s), against the
fault branches built by `study/make_faults.sh rq1-frozen`.

- **Original suite:** the tests at `rq1-base` (`e98d7a7`): 2 Jest harness
  tests and 4 Playwright harness tests per browser.
- **Frozen suite:** the tests at `rq1-frozen` (`86144ff`): 131 Jest tests and
  35 Playwright tests per browser, run in Mobile Safari and Desktop Chrome.
- The four faults are all in the app, so the API suite (which cannot see them)
  was not run.

**Control run.** Both suites first ran on `rq1-frozen` itself, the unchanged
code. Every test passed: 131/131 Jest and 70/70 Playwright, with C8 and C22
failing as expected. No test was flaky in any run (no retries locally). A
failure on a fault branch is therefore caused by that fault alone.

## Results

| Bug (Table 2) | Original suite | Frozen suite | Caught by (frozen suite, both browsers) | Level |
|---|---|---|---|---|
| Delete did nothing on the web | missed | **detected** | L5 (confirm → delete sent), L6 (Keep → nothing deleted) | end-to-end |
| Sign-in stuck on the reset-password screen | missed | **detected** | C7 (sign in → dashboard), C18 (expired link → new link / sign in), C19 (ordinary session → dashboard) | end-to-end |
| Unconfirmed accounts could not sign in | missed | **detected** | C11 (unconfirmed → explanation, resend, no lockout) | end-to-end |
| Icon font missing in Safari | missed | missed | — | — |

**Original suite: 0 of 4. Frozen suite: 3 of 4.** Every detection came from
the end-to-end graph tests; no unit test (ISP or CACC) failed on any fault.

| Run | Jest | Playwright (both browsers) |
|---|---|---|
| `rq1-frozen`, original suite | 2 passed | 8 passed |
| `rq1-frozen`, frozen suite | 131 passed | 70 passed |
| delete-on-web, frozen | 131 passed | 66 passed, **4 failed** |
| reset-password, frozen | 131 passed | 64 passed, **6 failed** |
| unconfirmed-sign-in, frozen | 131 passed | 68 passed, **2 failed** |
| icon-font, frozen | 131 passed | 70 passed |
| any fault, original | 2 passed | 8 passed |

## Notes for interpreting this

- **Why the unit tests caught none.** All four bugs live in screens and in how
  the app talks to Supabase, not in the pure functions the ISP and CACC tests
  target. The unit tests raised the mutation score of `lib/` (0% → 30.8%);
  the bugs that reached users needed the end-to-end level.
- **Why the font bug escaped.** None of the three criteria produces a test
  about whether an asset reaches the browser. The flows still work with blank
  icons, so every oracle (screen text, route, requests) still holds. The
  harness can now reproduce the bug, since `serve.js` drops `node_modules`
  paths the way the deploy does, but finding it needs a different kind of
  oracle, such as a visual check or a check that the font loaded.
- **Threat to validity.** The tests were designed by Claude after it had built
  these fault versions, so it knew the bugs. Each detecting test comes from a
  criterion in `../rq1-test-requirements.md` (L5/L6 from the photo graph, C7
  from the sign-in edge, C18/C19 from the reset-password edges, C11 from the
  sign-in decision's unconfirmed branch), but independence from the bugs
  cannot be claimed.
- **Fault fidelity.** delete-on-web restores only the photo flow, and
  unconfirmed-sign-in only the client side of the bug (`../README.md`).

Raw results: `results/replay/*.json` (not committed; regenerate with the
script).
