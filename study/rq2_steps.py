#!/usr/bin/env python3
"""Per-step timings of the E2E job in each RQ2 repetition (CIS*4150 study).

  api/.venv/bin/python study/rq2_steps.py

Reads 4 run lists + 20 E2E job lists (24 requests); waits out the anonymous
API limit of 60 an hour if it is hit.
"""

import json
import os
import ssl
import time
import urllib.error
import urllib.request
from datetime import datetime

import certifi

CTX = ssl.create_default_context(cafile=certifi.where())
API = "https://api.github.com/repos/wassimsalama/gym_app"
OUT = os.path.join(os.path.dirname(__file__), "results", "rq2_e2e_steps.json")
FAULTS = ["delete-on-web", "icon-font", "reset-password", "unconfirmed-sign-in"]


def get(url):
    while True:
        request = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json"})
        try:
            with urllib.request.urlopen(request, context=CTX, timeout=60) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                reset = int(error.headers.get("X-RateLimit-Reset", time.time() + 60))
                wait = max(10, reset - int(time.time()) + 10)
                print(f"rate limited; sleeping {wait} s", flush=True)
                time.sleep(wait)
                continue
            raise


def when(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00"))


rows = []
for fault in FAULTS:
    runs = get(f"{API}/actions/runs?branch=fault/{fault}&per_page=100")["workflow_runs"]
    runs = [
        r
        for r in runs
        if (r.get("head_commit") or {}).get("message", "").startswith("study: RQ2 repetition")
        and r["status"] == "completed"
        and r["conclusion"] != "cancelled"
    ]
    t0 = {}
    for r in runs:
        t0[r["head_sha"]] = min(t0.get(r["head_sha"], when(r["created_at"])), when(r["created_at"]))
    for r in runs:
        if r["name"] != "E2E":
            continue
        for job in get(f"{r['url']}/jobs")["jobs"]:
            start = t0[r["head_sha"]]
            row = {
                "fault": fault,
                "commit": r["head_sha"][:7],
                "conclusion": job["conclusion"],
                "job_start_s": round((when(job["started_at"]) - start).total_seconds()),
                "job_end_s": round((when(job["completed_at"]) - start).total_seconds()),
                "run_end_s": round((when(r["updated_at"]) - start).total_seconds()),
                "steps": {
                    s["name"]: round(
                        (when(s["completed_at"]) - when(s["started_at"])).total_seconds()
                    )
                    for s in job["steps"]
                    if s.get("started_at") and s.get("completed_at")
                },
            }
            rows.append(row)
            print(fault, row["commit"], row["conclusion"], row["steps"], flush=True)

with open(OUT, "w") as handle:
    json.dump(rows, handle, indent=1)
print(f"wrote {len(rows)} rows to {OUT}", flush=True)
