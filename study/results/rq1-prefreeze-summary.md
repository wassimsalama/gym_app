# RQ1 results before freezing

Recorded 2026-11-30. App code is unchanged from `main` at `e98d7a7`; only tests
were added. These are pre-freeze numbers: the suite is not yet tagged
`rq1-frozen`, and the bug replay has not been run.

## Suite size

| Level | Original suite | Added | Now |
|---|---|---|---|
| Backend (pytest) | 397 | 36 (CACC, Q1–Q11) | 433 |
| Frontend unit (Jest) | 2 (harness) | 82 (ISP/BCC, A1–A11) + 47 (CACC, P1–P11) | 131 |
| End-to-end (Playwright, per browser) | 4 (harness) | 31 (edge coverage, C1–C23, L1–L8) | 35 |

## Coverage

| Scope | Original suite | With the designed tests |
|---|---|---|
| Backend, whole (`app/`) | 98.2% statements (1553/1581), 95.5% branches (214/224) | **unchanged** |
| Backend, `app/services` | 99.5% (399/401), 98.0% (96/98) | **unchanged** |
| Frontend, every file (Jest) | 0.13% (2/1520), 0.0% (0/959) | 9.7% (148/1520), 12.3% (118/959) |
| Frontend, `lib/` (Jest) | 0.3% (2/601), 0.0% (0/269) | 24.6% (148/601), 43.9% (118/269) |

Jest coverage counts unit tests only. The Playwright tests drive the screens
(`app/`, `components/`) but are not instrumented for coverage.

## Mutation score (no equivalence review yet)

| Scope | Mutants | Original suite | With the designed tests |
|---|---|---|---|
| Backend `app/services` (mutmut 3.9.0) | 757 | 594 killed, **78.5%** | 608 killed, **80.3%** |
| — `suggestions.py` | 200 | 64.5% | 69.0% |
| — `plateaus.py` | 108 | 67.6% | 72.2% |
| Frontend `lib/` (StrykerJS 9.6.1) | 1,017 | 0 killed, **0.0%** | 310 killed, **30.8%** |
| — `units.ts` | 90 | 0.0% | 94.4% |
| — `loginThrottle.ts` | 55 | 0.0% | 87.3% |
| — `macros.ts` | 71 | 0.0% | 77.5% |

Per-file tables: `rq1-mutation-prefreeze.md` (now) and `baseline-mutation.md`
(original suite).

## Defects found by the new suite on unchanged code

1. A new account skips onboarding when it signs in (test C8).
2. Signing out shows an "expired link" screen (test C22).

Details and reproduction steps are in `../rq1-test-requirements.md`, section C.
Both tests are expected failures (`test.fail()`), and neither defect is fixed,
because the code must stay frozen for the study.

## Still to do

- Review surviving mutants for equivalence (`results/equivalent.txt`).
- Tag `rq1-frozen`, build the fault versions, and replay the four bugs with
  the original and frozen suites.
