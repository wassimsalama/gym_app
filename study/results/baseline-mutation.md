# Baseline mutation scores — original suite

Recorded 2026-11-30 on the code at `ffdeff9` (main + the end-to-end shell fixes), before any test designed for RQ1 existed: 397 backend tests, 0 frontend unit tests beyond the harness. No mutants have been reviewed for equivalence yet, so every survivor counts against the suite.

Reproduce: `docker compose up -d`, then `cd api && .venv/bin/mutmut run --max-children 1` (4 min 17 s here) and `cd app && npm run test:mutation` (4 s), then `python3 study/mutation_summary.py`.

### Backend: mutmut 3.9.0, app/services

| File | Mutants | killed | timeout | survived | no tests | equivalent | other | Score |
|---|---|---|---|---|---|---|---|---|
| app/services/metrics.py | 72 | 59 | 0 | 13 | 0 | 0 | 0 | 81.9% |
| app/services/plateaus.py | 108 | 73 | 0 | 35 | 0 | 0 | 0 | 67.6% |
| app/services/projection.py | 97 | 83 | 0 | 14 | 0 | 0 | 0 | 85.6% |
| app/services/prs.py | 50 | 43 | 0 | 7 | 0 | 0 | 0 | 86.0% |
| app/services/recap.py | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| app/services/smoothing.py | 37 | 33 | 0 | 4 | 0 | 0 | 0 | 89.2% |
| app/services/stats.py | 31 | 23 | 0 | 8 | 0 | 0 | 0 | 74.2% |
| app/services/steps.py | 24 | 23 | 0 | 1 | 0 | 0 | 0 | 95.8% |
| app/services/streaks.py | 35 | 35 | 0 | 0 | 0 | 0 | 0 | 100.0% |
| app/services/suggestions.py | 200 | 129 | 0 | 71 | 0 | 0 | 0 | 64.5% |
| app/services/tdee.py | 59 | 49 | 0 | 10 | 0 | 0 | 0 | 83.1% |
| **All** | **757** | **594** | **0** | **163** | **0** | **0** | **0** | **78.5%** |

### Frontend: StrykerJS 9.6.1, lib/

| File | Mutants | killed | timeout | survived | no tests | equivalent | other | Score |
|---|---|---|---|---|---|---|---|---|
| lib/api.ts | 62 | 0 | 0 | 0 | 62 | 0 | 0 | 0.0% |
| lib/auth.ts | 126 | 0 | 0 | 0 | 126 | 0 | 0 | 0.0% |
| lib/cache.web.ts | 19 | 0 | 0 | 0 | 19 | 0 | 0 | 0.0% |
| lib/dates.ts | 85 | 0 | 0 | 0 | 85 | 0 | 0 | 0.0% |
| lib/errors.ts | 33 | 0 | 0 | 0 | 33 | 0 | 0 | 0.0% |
| lib/goalState.ts | 25 | 0 | 0 | 0 | 25 | 0 | 0 | 0.0% |
| lib/http.ts | 117 | 0 | 0 | 0 | 117 | 0 | 0 | 0.0% |
| lib/loginThrottle.ts | 55 | 0 | 0 | 0 | 55 | 0 | 0 | 0.0% |
| lib/macros.ts | 71 | 0 | 0 | 0 | 71 | 0 | 0 | 0.0% |
| lib/photos.ts | 15 | 0 | 0 | 0 | 15 | 0 | 0 | 0.0% |
| lib/profile.ts | 21 | 0 | 0 | 0 | 21 | 0 | 0 | 0.0% |
| lib/queueStore.web.ts | 72 | 0 | 0 | 0 | 72 | 0 | 0 | 0.0% |
| lib/ranges.ts | 87 | 0 | 0 | 0 | 87 | 0 | 0 | 0.0% |
| lib/sessionStorage.ts | 49 | 0 | 0 | 0 | 49 | 0 | 0 | 0.0% |
| lib/sync.ts | 85 | 0 | 0 | 0 | 85 | 0 | 0 | 0.0% |
| lib/units.ts | 90 | 0 | 0 | 1 | 89 | 0 | 0 | 0.0% |
| lib/useSync.ts | 5 | 0 | 0 | 0 | 5 | 0 | 0 | 0.0% |
| **All** | **1017** | **0** | **0** | **1** | **1016** | **0** | **0** | **0.0%** |

