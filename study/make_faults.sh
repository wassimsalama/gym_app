#!/usr/bin/env bash
# Create one branch per re-injected bug on top of a base commit (CIS*4150 study).
#
#   study/make_faults.sh rq1-frozen
#
# Each fault/<name> branch is the base plus exactly one bug, so a failing check
# on it can only be caused by that bug. Two bugs are re-injected by reverting
# their fix; the other two fixes no longer revert cleanly on today's code, so
# their behaviour is restored by hand from study/faults/*.patch (see
# study/README.md for what each patch does and does not restore).
#
# The branches are local only. Push them and open PRs yourself (README, RQ2).
# NEVER merge a fault PR: the deploy job runs on main.
set -euo pipefail

base="${1:?usage: study/make_faults.sh <base-ref, e.g. rq1-frozen>}"
root="$(git rev-parse --show-toplevel)"
cd "$root"

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Working tree has uncommitted changes. Commit or stash them first." >&2
  exit 1
fi

git rev-parse --verify --quiet "$base^{commit}" >/dev/null || {
  echo "Unknown base: $base" >&2
  exit 1
}

start="$(git rev-parse --abbrev-ref HEAD)"
trap 'git switch --quiet "$start" 2>/dev/null || true' EXIT

# name | how | argument | description
faults=(
  "reset-password|revert|7a9eb42|sign-in left users stuck on the reset-password screen"
  "icon-font|revert|9fcc220|the icon font was missing in Safari"
  "delete-on-web|patch|study/faults/delete-on-web.patch|delete buttons did nothing on the web"
  "unconfirmed-sign-in|patch|study/faults/unconfirmed-sign-in.patch|unconfirmed accounts could never sign in"
)

for entry in "${faults[@]}"; do
  IFS='|' read -r name how arg description <<<"$entry"
  branch="fault/$name"

  if git rev-parse --verify --quiet "refs/heads/$branch" >/dev/null; then
    echo "skip   $branch (already exists; delete it to rebuild)"
    continue
  fi

  git switch --quiet -c "$branch" "$base"
  if [[ "$how" == revert ]]; then
    git revert --no-commit "$arg"
  else
    # Read the patch from the base, so the script works whichever branch it
    # was started from.
    git show "$base:$arg" | git apply --index
  fi
  git commit --quiet -m "study: re-inject fault — $description" \
    -m "Fault version for the CIS*4150 study ($how of $arg on $base). Never merge."
  echo "made   $branch ($how $arg)"
  git switch --quiet "$start"
done

echo
echo "Next (RQ2): push each branch and open a PR into main, e.g."
echo "  git push -u origin fault/reset-password"
