#!/usr/bin/env python3
"""Collect RQ2 timings from GitHub Actions (CIS*4150 study).

  python3 study/rq2_timings.py                  # every fault/* branch
  python3 study/rq2_timings.py --baseline       # also the ungated pipeline
  python3 study/rq2_timings.py --csv study/results/rq2_runs.csv

Each push to a fault branch is one repetition. A push starts up to three
workflow runs for the same commit (CI on push, CI on the pull request, E2E on the
pull request), so runs are grouped by commit:

  t0               earliest run created for that commit (GitHub received the push)
  first failure    earliest completed_at of any failed job, minus t0
  pipeline time    latest completed_at of any job, minus t0
  blocked          True if any job failed (the deploy job cannot run off main,
                   and with required checks on main a failing PR cannot merge)

Cancelled runs are left out: CI cancels an older run on a branch when a newer
push arrives, so wait for a repetition to finish before pushing the next one.

--baseline summarises the old, ungated pipeline from CI runs on main before the
gate was added (11 Nov 2026), for the pipeline-time comparison.

The repository is public, so no token is needed; set GITHUB_TOKEN to raise the
API rate limit from 60 to 5,000 requests an hour.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import ssl
import statistics
import subprocess
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime

REPO = "wassimsalama/gym_app"
API = f"https://api.github.com/repos/{REPO}"
GATE_ADDED = "2026-11-11"


def tls() -> ssl.SSLContext:
    # python.org's macOS installer ships without CA certificates, so prefer
    # certifi's bundle when it is installed (it is in the API's venv).
    try:
        import certifi
    except ImportError:
        return ssl.create_default_context()
    return ssl.create_default_context(cafile=certifi.where())


TLS = tls()


def get(url: str) -> dict:
    request = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json"})
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=30, context=TLS) as response:
        return json.load(response)


def runs(**params: str) -> list[dict]:
    found, page = [], 1
    while True:
        query = urllib.parse.urlencode({**params, "per_page": 100, "page": page})
        batch = get(f"{API}/actions/runs?{query}")["workflow_runs"]
        found += batch
        if len(batch) < 100:
            return found
        page += 1


def jobs(run: dict) -> list[dict]:
    return get(f"{run['url']}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]


def when(stamp: str) -> datetime:
    return datetime.fromisoformat(stamp.replace("Z", "+00:00"))


def fault_branches() -> list[str]:
    out = subprocess.run(
        [
            "git",
            "for-each-ref",
            "--format=%(refname:short)",
            "refs/heads/fault/",
            "refs/remotes/origin/fault/",
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    return sorted({ref.removeprefix("origin/") for ref in out})


def repetitions(branch: str) -> list[dict]:
    by_commit: dict[str, list[dict]] = defaultdict(list)
    for run in runs(branch=branch):
        if run["status"] == "completed" and run["conclusion"] != "cancelled":
            by_commit[run["head_sha"]].append(run)

    rows = []
    for sha, commit_runs in by_commit.items():
        t0 = min(when(r["created_at"]) for r in commit_runs)
        all_jobs = [(r["name"], j) for r in commit_runs for j in jobs(r) if j["completed_at"]]
        failed = [(name, j) for name, j in all_jobs if j["conclusion"] == "failure"]
        first = min(failed, key=lambda item: item[1]["completed_at"], default=None)
        rows.append(
            {
                "branch": branch,
                "commit": sha[:7],
                "pushed_at": t0.isoformat(),
                "first_failure_s": (
                    round((when(first[1]["completed_at"]) - t0).total_seconds()) if first else ""
                ),
                "first_failing_job": f"{first[0]} / {first[1]['name']}" if first else "",
                "pipeline_s": round(
                    (max(when(j["completed_at"]) for _, j in all_jobs) - t0).total_seconds()
                )
                if all_jobs
                else "",
                "blocked": bool(failed),
                "failed_jobs": "; ".join(sorted({f"{n} / {j['name']}" for n, j in failed})),
            }
        )
    return sorted(rows, key=lambda row: row["pushed_at"])


def median_iqr(values: list[float]) -> str:
    if not values:
        return "n/a"
    if len(values) < 4:
        return f"{statistics.median(values):.0f} s (n={len(values)}, too few for IQR)"
    q1, med, q3 = statistics.quantiles(values, n=4, method="inclusive")
    return f"{med:.0f} s [IQR {q1:.0f}–{q3:.0f}] (n={len(values)})"


def baseline() -> str:
    old = [
        r
        for r in runs(branch="main", event="push", created=f"<{GATE_ADDED}")
        if r["name"] == "CI" and r["status"] == "completed" and r["conclusion"] != "cancelled"
    ]
    durations = [(when(r["updated_at"]) - when(r["run_started_at"])).total_seconds() for r in old]
    return (
        f"Ungated pipeline (CI on main before {GATE_ADDED}): {median_iqr(durations)}; "
        "could block nothing, since releases did not wait for it."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("branches", nargs="*", help="default: every fault/* branch")
    parser.add_argument("--csv", help="also write one row per repetition here")
    parser.add_argument("--baseline", action="store_true", help="summarise the ungated pipeline")
    args = parser.parse_args()

    branches = args.branches or fault_branches()
    if not branches and not args.baseline:
        sys.exit("No fault/* branches found. Run study/make_faults.sh first.")

    all_rows = []
    print(
        "| Fault | Repetitions | Blocked | Time to first failure | Pipeline time | First failing job |"
    )
    print("|---|---|---|---|---|---|")
    for branch in branches:
        rows = repetitions(branch)
        all_rows += rows
        firsts = [r["first_failure_s"] for r in rows if r["first_failure_s"] != ""]
        totals = [r["pipeline_s"] for r in rows if r["pipeline_s"] != ""]
        jobs_seen = sorted({r["first_failing_job"] for r in rows if r["first_failing_job"]})
        print(
            f"| {branch.removeprefix('fault/')} | {len(rows)} | "
            f"{sum(r['blocked'] for r in rows)}/{len(rows)} | {median_iqr(firsts)} | "
            f"{median_iqr(totals)} | {', '.join(jobs_seen) or '—'} |"
        )

    if args.baseline:
        print()
        print(baseline())

    if args.csv and all_rows:
        with open(args.csv, "w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=list(all_rows[0]))
            writer.writeheader()
            writer.writerows(all_rows)
        print(f"\nWrote {len(all_rows)} rows to {args.csv}")


if __name__ == "__main__":
    main()
