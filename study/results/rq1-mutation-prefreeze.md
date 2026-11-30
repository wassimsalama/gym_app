# RQ1 mutation scores — original suite plus the designed tests (before freezing)

Recorded 2026-11-30 on study/rq1 (app code unchanged from `e98d7a7`), with the tests in app/__tests__/rq1-*.test.ts and api/tests/test_rq1_cacc.py added. Same tool versions and mutant sets as results/baseline-mutation.md. No mutants reviewed for equivalence yet. StrykerJS runs the Jest suite only; the Playwright tests are not counted here.

### Backend: mutmut 3.9.0, app/services

| File | Mutants | killed | timeout | survived | no tests | equivalent | other | Score |
|---|---|---|---|---|---|---|---|---|
| app/services/metrics.py | 72 | 59 | 0 | 13 | 0 | 0 | 0 | 81.9% |
| app/services/plateaus.py | 108 | 78 | 0 | 30 | 0 | 0 | 0 | 72.2% |
| app/services/projection.py | 97 | 83 | 0 | 14 | 0 | 0 | 0 | 85.6% |
| app/services/prs.py | 50 | 43 | 0 | 7 | 0 | 0 | 0 | 86.0% |
| app/services/recap.py | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| app/services/smoothing.py | 37 | 33 | 0 | 4 | 0 | 0 | 0 | 89.2% |
| app/services/stats.py | 31 | 23 | 0 | 8 | 0 | 0 | 0 | 74.2% |
| app/services/steps.py | 24 | 23 | 0 | 1 | 0 | 0 | 0 | 95.8% |
| app/services/streaks.py | 35 | 35 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| app/services/suggestions.py | 200 | 138 | 0 | 62 | 0 | 0 | 0 | 69.0% |
| app/services/tdee.py | 59 | 49 | 0 | 10 | 0 | 0 | 0 | 83.1% |
| **All** | **757** | **608** | **0** | **149** | **0** | **0** | **0** | **80.3%** |

### Frontend: StrykerJS 9.6.1, lib/

| File | Mutants | killed | timeout | survived | no tests | equivalent | other | Score |
|---|---|---|---|---|---|---|---|---|
| lib/api.ts | 62 | 0 | 0 | 0 | 62 | 0 | 0 | 0.0% |
| lib/auth.ts | 126 | 26 | 0 | 28 | 69 | 0 | 3 | 21.1% |
| lib/cache.web.ts | 19 | 0 | 0 | 0 | 19 | 0 | 0 | 0.0% |
| lib/dates.ts | 85 | 11 | 0 | 26 | 48 | 0 | 0 | 12.9% |
| lib/errors.ts | 33 | 0 | 0 | 0 | 33 | 0 | 0 | 0.0% |
| lib/goalState.ts | 25 | 14 | 0 | 7 | 4 | 0 | 0 | 56.0% |
| lib/http.ts | 117 | 16 | 0 | 11 | 88 | 0 | 2 | 13.9% |
| lib/loginThrottle.ts | 55 | 48 | 0 | 6 | 1 | 0 | 0 | 87.3% |
| lib/macros.ts | 71 | 55 | 0 | 3 | 13 | 0 | 0 | 77.5% |
| lib/photos.ts | 15 | 0 | 0 | 0 | 15 | 0 | 0 | 0.0% |
| lib/profile.ts | 21 | 0 | 0 | 0 | 21 | 0 | 0 | 0.0% |
| lib/queueStore.web.ts | 72 | 0 | 0 | 0 | 72 | 0 | 0 | 0.0% |
| lib/ranges.ts | 87 | 55 | 0 | 17 | 15 | 0 | 0 | 63.2% |
| lib/sessionStorage.ts | 49 | 0 | 0 | 6 | 39 | 0 | 4 | 0.0% |
| lib/sync.ts | 85 | 0 | 0 | 0 | 85 | 0 | 0 | 0.0% |
| lib/units.ts | 90 | 85 | 0 | 5 | 0 | 0 | 0 | 94.4% |
| lib/useSync.ts | 5 | 0 | 0 | 0 | 5 | 0 | 0 | 0.0% |
| **All** | **1017** | **310** | **0** | **109** | **589** | **0** | **9** | **30.8%** |

