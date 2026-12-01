#!/usr/bin/env python3
"""Drive the RQ2 repetitions (CIS*4150 study).

  api/.venv/bin/python study/rq2_run.py            # every local fault/* branch
  api/.venv/bin/python study/rq2_run.py --reps 5 fault/icon-font

For each fault branch, one at a time, so the faults never compete for GitHub's
runners and skew each other's timings:

1. Wait until the branch has an open pull request into main (the E2E workflow,
   which is what catches these faults, only runs on pull requests).
2. Push an empty commit, "study: RQ2 repetition N", and wait until every
   workflow run on it has finished: CI on push, CI on the pull request, and
   E2E. Then push the next. A newer push would cancel a run still in progress.

It resumes where it stopped: repetitions already on the remote branch count.
Commits are made without checking anything out, so the working tree is left
alone. Then collect the timings with study/rq2_timings.py.

Without a token GitHub allows 60 API requests an hour; polling is spaced to
stay under that, and a rate-limit response is waited out.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from rq2_timings import API, REPETITION, TLS

OWNER = API.split("/repos/")[1].split("/")[0]
EXPECTED_RUNS = 3  # CI (push), CI (pull_request), E2E (pull_request)


def log(message: str) -> None:
    print(f"{time.strftime('%H:%M:%S')} {message}", flush=True)


def get(url: str) -> object:
    while True:
        request = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json"})
        token = os.environ.get("GITHUB_TOKEN")
        if token:
            request.add_header("Authorization", f"Bearer {token}")
        try:
            with urllib.request.urlopen(request, timeout=30, context=TLS) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429) and error.headers.get("X-RateLimit-Remaining") == "0":
                reset = int(error.headers.get("X-RateLimit-Reset", time.time() + 60))
                wait = max(5, reset - int(time.time()) + 5)
                log(f"API rate limit reached; waiting {wait} s")
                time.sleep(wait)
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as error:
            log(f"network error ({error}); retrying in 30 s")
            time.sleep(30)


def git(*args: str) -> str:
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout.strip()


def local_fault_branches() -> list[str]:
    return sorted(git("for-each-ref", "--format=%(refname:short)", "refs/heads/fault/").split())


def wait_for_pull_request(branch: str, poll: int) -> int:
    query = urllib.parse.urlencode({"head": f"{OWNER}:{branch}", "base": "main", "state": "open"})
    announced = False
    while True:
        pulls = get(f"{API}/pulls?{query}")
        if pulls:
            return pulls[0]["number"]
        if not announced:
            log(f"{branch}: waiting for a pull request into main")
            announced = True
        time.sleep(poll)


def done_repetitions(branch: str) -> int:
    git("fetch", "-q", "origin", branch)
    messages = git("log", "--format=%s", f"origin/{branch}").splitlines()
    return sum(1 for m in messages if m.startswith(REPETITION))


def push_repetition(branch: str, n: int, total: int) -> str:
    # Build the commit on top of the remote tip without touching the checkout.
    parent = git("rev-parse", f"origin/{branch}")
    tree = git("rev-parse", f"{parent}^{{tree}}")
    message = (
        f"{REPETITION} {n} of {total}\n\nEmpty commit for the CIS*4150 RQ2 timings. Never merge."
    )
    sha = git("commit-tree", tree, "-p", parent, "-m", message)
    git("update-ref", f"refs/heads/{branch}", sha)
    git("push", "-q", "origin", f"{sha}:refs/heads/{branch}")
    return sha


def wait_for_runs(branch: str, sha: str, first_wait: int, poll: int, timeout: int) -> list[dict]:
    time.sleep(first_wait)
    deadline = time.time() + timeout
    query = urllib.parse.urlencode({"branch": branch, "per_page": 20})
    while True:
        runs = [
            r for r in get(f"{API}/actions/runs?{query}")["workflow_runs"] if r["head_sha"] == sha
        ]
        if len(runs) >= EXPECTED_RUNS and all(r["status"] == "completed" for r in runs):
            return runs
        if time.time() > deadline:
            log(f"{branch}: runs on {sha[:7]} not finished after {timeout} s; moving on")
            return runs
        time.sleep(poll)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("branches", nargs="*", help="default: every local fault/* branch")
    parser.add_argument("--reps", type=int, default=5)
    parser.add_argument("--first-wait", type=int, default=150, help="seconds before the first poll")
    parser.add_argument("--poll", type=int, default=90, help="seconds between polls")
    parser.add_argument("--timeout", type=int, default=1500, help="give up on a push after this")
    args = parser.parse_args()

    branches = args.branches or local_fault_branches()
    if not branches:
        sys.exit("No fault/* branches. Run study/make_faults.sh rq1-frozen first.")

    for branch in branches:
        number = wait_for_pull_request(branch, poll=120)
        start = done_repetitions(branch) + 1
        log(f"{branch}: PR #{number}; repetitions {start}..{args.reps}")
        for n in range(start, args.reps + 1):
            sha = push_repetition(branch, n, args.reps)
            log(f"{branch}: pushed repetition {n} ({sha[:7]})")
            runs = wait_for_runs(branch, sha, args.first_wait, args.poll, args.timeout)
            outcome = ", ".join(f"{r['name']} ({r['event']}): {r['conclusion']}" for r in runs)
            log(f"{branch}: repetition {n} finished — {outcome}")
    log("all repetitions finished; run study/rq2_timings.py")


if __name__ == "__main__":
    main()
