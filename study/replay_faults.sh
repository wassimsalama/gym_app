#!/usr/bin/env bash
# RQ1 bug replay: run the original and the frozen suite against each fault.
#
#   study/replay_faults.sh            # every fault/* branch
#   study/replay_faults.sh fault/icon-font
#
# Needs: the fault branches (study/make_faults.sh rq1-frozen), the tags
# rq1-base and rq1-frozen, app/node_modules installed, and the Playwright
# browsers. The faults are all in the app, so only the Jest and Playwright
# suites are run; the API suite cannot see them.
#
# A suite DETECTS a fault when at least one of its tests fails on the fault
# version. Both suites are run on rq1-frozen itself first, so "fails" means
# "fails here and not on the unchanged code". An expected failure (test.fail)
# that starts passing is reported by Playwright as a failure, and counts.
#
# Each run happens in a throwaway worktree; the checkout you run it from is
# not touched. Results: study/results/replay/<fault>.<suite>.{jest,e2e}.json,
# and a summary table on stdout.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
out="$root/study/results/replay"
work="$(mktemp -d "${TMPDIR:-/tmp}/replay.XXXXXX")"
mkdir -p "$out"
trap 'git -C "$root" worktree prune; rm -rf "$work"' EXIT

for tag in rq1-base rq1-frozen; do
  git -C "$root" rev-parse --verify --quiet "$tag^{commit}" >/dev/null ||
    { echo "Missing tag $tag" >&2; exit 1; }
done

if [[ $# -gt 0 ]]; then
  targets=("$@")
else
  # macOS ships bash 3.2, which has no mapfile.
  targets=()
  while IFS= read -r ref; do targets+=("$ref"); done \
    < <(git -C "$root" for-each-ref --format='%(refname:short)' refs/heads/fault/)
  [[ ${#targets[@]} -gt 0 ]] || { echo "No fault/* branches. Run study/make_faults.sh rq1-frozen." >&2; exit 1; }
fi

# run_suites <label> <commit-ish> <original|frozen>
run_suites() {
  local label="$1" ref="$2" suite="$3"
  local tree="$work/$label-$suite"
  git -C "$root" worktree add -q --detach "$tree" "$ref"
  if [[ "$suite" == original ]]; then
    # The original suite is the tests as they were at rq1-base.
    git -C "$tree" rm -r -q app/__tests__ app/e2e
    git -C "$tree" checkout rq1-base -- app/__tests__ app/e2e
  fi
  ln -s "$root/app/node_modules" "$tree/app/node_modules"
  (
    cd "$tree/app"
    npx jest --ci --json --outputFile="$out/$label.$suite.jest.json" >/dev/null 2>&1 || true
    npm run -s e2e:build >/dev/null 2>&1
    PLAYWRIGHT_JSON_OUTPUT_NAME="$out/$label.$suite.e2e.json" \
      PLAYWRIGHT_JSON_OUTPUT_FILE="$out/$label.$suite.e2e.json" \
      npx playwright test --reporter=json >/dev/null 2>&1 || true
  )
  git -C "$root" worktree remove --force "$tree"
}

echo "Running both suites on rq1-frozen (the unchanged code)…" >&2
run_suites base rq1-frozen original
run_suites base rq1-frozen frozen

for branch in "${targets[@]}"; do
  name="${branch#fault/}"
  echo "Replaying $name…" >&2
  run_suites "$name" "$branch" original
  run_suites "$name" "$branch" frozen
done

python3 -I - "$out" "${targets[@]}" <<'PY'
import json, sys
from pathlib import Path

out = Path(sys.argv[1])
faults = [b.removeprefix("fault/") for b in sys.argv[2:]]

def failing(label, suite):
    names = set()
    jest = out / f"{label}.{suite}.jest.json"
    if jest.exists():
        for file in json.loads(jest.read_text())["testResults"]:
            for a in file["assertionResults"]:
                if a["status"] == "failed":
                    names.add("jest: " + a["fullName"][:90])
    e2e = out / f"{label}.{suite}.e2e.json"
    if e2e.exists():
        def walk(s):
            for spec in s.get("specs", []):
                for t in spec["tests"]:
                    if t["status"] == "unexpected":
                        names.add(f"e2e [{t['projectName']}]: {spec['title'][:80]}")
            for child in s.get("suites", []):
                walk(child)
        for s in json.loads(e2e.read_text())["suites"]:
            walk(s)
    return names

base = {s: failing("base", s) for s in ("original", "frozen")}
for s, names in base.items():
    if names:
        print(f"WARNING: {len(names)} {s}-suite test(s) already fail on rq1-frozen:", *sorted(names), sep="\n  ")

print("| Fault | Original suite | Frozen suite | Tests that caught it (frozen suite) |")
print("|---|---|---|---|")
for f in faults:
    caught = {s: failing(f, s) - base[s] for s in ("original", "frozen")}
    verdict = lambda s: f"detected ({len(caught[s])} failing)" if caught[s] else "missed"
    print(f"| {f} | {verdict('original')} | {verdict('frozen')} | " + "<br>".join(sorted(caught["frozen"])) + " |")
PY
