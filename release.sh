#!/usr/bin/env bash
# Run from a clean checkout after the release commit is on the default branch.
set -euo pipefail
cd "$(dirname "$0")"
tag=${1:?Usage: ./release.sh vX.Y.Z}
repo=uataru/thunderbird-state-sync
if [[ -n $(git status --porcelain) ]]; then
  echo "Commit the release changes before publishing." >&2
  exit 1
fi
node tests/sync.test.cjs
python3 build.py "$tag"
commit=$(git rev-parse HEAD)
if [[ $(gh api "repos/$repo/commits/main" --jq .sha) != "$commit" ]]; then
  echo "Publish from the current main commit." >&2
  exit 1
fi
notes=$(awk '/^## / { if (copy) exit; copy = ($2 == tag); next } copy' tag="$tag" CHANGELOG.md)
[[ -n "$notes" ]]
gh release create "$tag" --repo "$repo" --target "$commit" \
  --title "State Sync $tag" --notes "$notes" --latest \
  "dist/thunderbird-state-sync-${tag#v}.xpi" dist/updates.json
