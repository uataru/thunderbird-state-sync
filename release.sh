#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
repo=uataru/thunderbird-state-sync

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

check_tree() {
  [[ $(git branch --show-current) == main ]] || fail "Switch to main first."
  [[ -z $(git status --porcelain) ]] || fail "Commit or stash changes first."
  [[ $(git rev-parse --is-shallow-repository) == false ]] || fail "Fetch full history and tags first."
  [[ $(git rev-parse HEAD) == "$head" ]] || fail "HEAD changed. Preview the release again."
}

next_tag() {
  local range="$previous..HEAD"
  if [[ $(git rev-parse "$previous^{}") != "$head" ]]; then
    cog -q check --from-latest-tag >&2 || return 1
  elif ! "$stable"; then
    return 0
  fi
  if "$stable"; then
    echo v1.0.0
    return
  fi
  # Apply the same major bump rule to breaking changes before and after 1.0.
  if [[ "$previous" == v0.* ]] && {
    git log --no-merges --format=%s "$range" | grep -E '^[a-zA-Z0-9_-]+(\([^)]+\))?!: ' >/dev/null ||
      [[ -n $(git log --no-merges -1 --format=%H -E --grep='^BREAKING[ -]CHANGE: ' "$range") ]]
  }; then
    cog -q bump --major --dry-run
  else
    cog -q bump --auto --dry-run
  fi
}

release_notes() {
  awk '/^## Unreleased$/ {draft=1; next} /^## / {exit} draft {print}' CHANGELOG.md
  if "$stable"; then
    printf '\n### First stable release\n\nState Sync now follows the 1.x compatibility policy.\n'
  fi
  if [[ $(git rev-parse "$previous^{}") != "$head" ]]; then
    cog -q changelog "$previous..HEAD" |
      awk 'NR == 1 && /^## Unreleased/ {next} /^#### / {print ""} NF' || return 1
  fi
  printf '\n[Full diff](https://github.com/%s/compare/%s...%s)\n' "$repo" "$previous" "$tag"
}

prepare_release() {
  # Build the exact release tree before modifying any tracked file.
  git archive "$head" | tar -x -C "$work"
  if [[ "$mode" != --retry ]]; then
    jq --arg version "${tag#v}" '.version = $version' src/manifest.json >"$work/src/manifest.json"
    {
      printf '# Changelog\n\n## Unreleased\n\n## %s - %s\n\n%s\n\n' "$tag" "$(date -u +%F)" "$notes"
      sed -n '/^## v[0-9]/,$p' CHANGELOG.md
    } >"$work/CHANGELOG.md"
  fi
  bash "$work/check.sh" "$tag"
  check_tree
  mkdir -p dist
  cp "$work/dist/$xpi" "$work/dist/updates.json" dist/
  if [[ "$mode" != --retry ]]; then
    cp "$work/src/manifest.json" src/manifest.json
    cp "$work/CHANGELOG.md" CHANGELOG.md
    git commit --only -m "chore(release): $tag" -- src/manifest.json CHANGELOG.md
    git tag -a "$tag" --cleanup=whitespace -m "$notes"
  fi
}

publish() (
  local answer work xpi="thunderbird-state-sync-${tag#v}.xpi"
  printf '\nPublish %s to %s? This pushes main and the tag. [y/N] ' "$tag" "$repo"
  read -r answer || return 1
  case "${answer,,}" in
  y | yes) ;;
  *)
    echo "Cancelled."; return 0
    ;;
  esac

  case "$(git remote get-url --push origin)" in
  "git@github.com:$repo.git" | "https://github.com/$repo.git" | "ssh://git@github.com/$repo.git") ;;
  *) fail "Check the push URL of origin." ;;
  esac
  [[ $(gh repo view --json nameWithOwner --jq .nameWithOwner) == "$repo" ]] || fail "Unexpected GitHub repository."
  git fetch --tags origin main
  git merge-base --is-ancestor FETCH_HEAD HEAD || fail "Integrate origin/main first."
  [[ $(cog -q get-version --tag) == "$previous" ]] || fail "Tags changed. Preview again."
  if [[ "$mode" != --retry ]] && git show-ref --verify --quiet "refs/tags/$tag"; then
    fail "$tag already exists."
  fi
  check_tree
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
  prepare_release
  git push --atomic origin HEAD:refs/heads/main "refs/tags/$tag"
  gh release create "$tag" --repo "$repo" --verify-tag --title "State Sync $tag" \
    --notes "$notes" --latest "$work/dist/$xpi" "$work/dist/updates.json"
)

usage="Usage: $0 [--stable] [--dry-run] | --retry"
mode=""
stable=false
for arg in "$@"; do
  case "$arg" in
  -h | --help)
    echo "$usage"
    echo "Preview locally with --dry-run. Use --stable to promote v0 to v1.0.0."
    echo "Use --retry to publish the annotated release tag at HEAD."
    exit 0
    ;;
  --stable) stable=true ;;
  --dry-run | --retry)
    [[ -z "$mode" ]] || fail "$usage"
    mode="$arg"
    ;;
  *) fail "$usage" ;;
  esac
done
if "$stable" && [[ "$mode" == --retry ]]; then fail "$usage"; fi

head=$(git rev-parse HEAD)
check_tree
previous=$(cog -q get-version --tag)
[[ "$previous" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Fetch the latest version tag first."
if "$stable" && [[ "$previous" != v0.* ]]; then fail "Already on a stable release."; fi
[[ "$previous" == "v$(jq -er .version src/manifest.json)" ]] || fail "Fetch tags and check the manifest version."
[[ $(grep -m1 '^## ' CHANGELOG.md) == "## Unreleased" ]] || fail "Start the changelog with an Unreleased section."
if [[ "$mode" == --retry ]]; then
  tag="$previous"
  [[ $(git cat-file -t "refs/tags/$tag") == tag ]] || fail "No annotated release tag."
  [[ $(git rev-parse "refs/tags/$tag^{}") == "$head" ]] || fail "The release tag must point to HEAD."
  notes=$(git tag --list "$tag" --format='%(contents)')
else
  tag=$(next_tag)
  if [[ -z "$tag" || "$tag" == "No conventional commits"* ]]; then
    echo "No release needed."
    exit 0
  fi
  notes=$(release_notes | awk 'NF {if (blank && printed) print ""; print; printed=1; blank=0; next} {blank=1}')
fi
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Unexpected version: $tag"
[[ -n "$notes" ]] || fail "Missing release notes."
printf '## %s\n\n%s\n' "$tag" "$notes"
if [[ "$mode" != --dry-run ]]; then
  publish
fi
