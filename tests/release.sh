#!/usr/bin/env bash
# Real tags, commits, XPI builds and atomic pushes, all isolated from GitHub.
set -euo pipefail

src=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
cleanup() {
  local result=$?
  if ((result)) && [[ -e "$tmp/test.log" ]]; then
    tail -60 "$tmp/test.log" >&2
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=file
export test_root="$tmp"

git() {
  if [[ "$*" == "remote get-url --push origin" ]]; then
    echo git@github.com:uataru/thunderbird-state-sync.git
  else
    command git "$@"
  fi
}
gh() {
  case "$1 $2" in
  "repo view") echo uataru/thunderbird-state-sync ;;
  "release create")
    [[ -z "${FAIL_PUBLISH:-}" ]] || return 1
    [[ "$4 $5 $6" == "--repo uataru/thunderbird-state-sync --verify-tag" ]] || return 1
    [[ "$7" == --title && "$8" == "$3" && "$9" == --notes ]] || return 1
    [[ "${10}" == "$(git tag -l "$3" --format='%(contents)')" ]] || return 1
    [[ "${11}" == --latest ]] || return 1
    cmp "${12}" "dist/thunderbird-state-sync-${3#v}.xpi" || return 1
    cmp "${13}" dist/updates.json || return 1
    echo "$3" >>"$test_root/published"
    ;;
  *) return 1 ;;
  esac
}
export -f git gh

git init -q --bare -b main "$tmp/remote.git"
git init -q -b main "$tmp/work"
cd "$tmp/work"
exec 3>&1
exec >"$tmp/test.log" 2>&1
git config user.name "Release Test"
git config user.email test@example.invalid
git remote add origin "$tmp/remote.git"
cp -R "$src"/{src,tests,build.py,release.sh,check.sh,cog.toml,.gitignore} .
jq '.version = "0.3.0"' src/manifest.json >manifest.tmp
mv manifest.tmp src/manifest.json
printf '# Changelog\n\n## Unreleased\n\n## v0.3.0 - 2026-01-01\n\nPrevious release.\n' >CHANGELOG.md
git add .
git commit -qm "chore(release): v0.3.0"
git tag -a v0.3.0 -m "Previous release."
git push -q origin main --tags

preview() {
  local output
  output=$(bash release.sh --dry-run "${@:2}")
  [[ "${output%%$'\n'*}" == "$1" ]] || {
    echo "$output" >&2; exit 1
  }
  [[ -z $(git status --porcelain) ]]
}
commit() {
  git commit -q --allow-empty -m "$1"
}

# Preview and cancellation must leave the checkout and remote untouched.
preview "No release needed."
preview "## v1.0.0" --stable
if bash release.sh --dry-run --retry; then exit 1; fi
if bash release.sh --retry --stable; then exit 1; fi
bash release.sh --stable <<<n
bash release.sh --stable </dev/null
[[ $(git rev-parse HEAD) == "$(git rev-parse origin/main)" ]]
[[ $(git tag) == v0.3.0 && ! -e dist && ! -e "$tmp/published" ]]

# Check the largest applicable bump, including breaking markers before 1.0.
commit "docs: explain startup checks"
preview "No release needed."
preview "## v1.0.0" --stable
commit "fix: handle moved messages"
preview "## v0.3.1"
bash release.sh <<<""
[[ ! -e dist && ! -e "$tmp/published" ]]
commit "feat: add a display setting"
preview "## v0.4.0"
commit "refactor(storage)!: change preference keys"
preview "## v1.0.0"
# Replace the marker in this throwaway repo to test the footer independently.
git commit --amend --allow-empty -qm "fix: migrate preferences" -m "BREAKING CHANGE: choose scopes again."
preview "## v1.0.0"
sed -i '/^## Unreleased$/a\\n### Migration\n\nChoose account scopes again.' CHANGELOG.md
git add CHANGELOG.md
git commit -qm "docs: add migration notes"

# A build failure must occur before any release commit or tag.
echo 'exit 1' >check.sh
git add check.sh
git commit -qm "test: simulate a failing build"
before=$(git rev-parse HEAD)
if bash release.sh <<<y; then exit 1; fi
[[ $(git rev-parse HEAD) == "$before" && -z $(git status --porcelain) ]]
[[ $(git tag) == v0.3.0 && ! -e "$tmp/published" ]]
git revert --no-commit HEAD
git commit -qm "test: restore the build"

# A publication failure must leave the original tag available for retry.
if FAIL_PUBLISH=1 bash release.sh <<<y; then exit 1; fi
head=$(git rev-parse HEAD)
tag=$(git rev-parse v1.0.0)
[[ $(git log -1 --format=%s) == "chore(release): v1.0.0" ]]
[[ $(git cat-file -t v1.0.0) == tag && $(git rev-parse v1.0.0^{}) == "$head" ]]
[[ $(git --git-dir="$tmp/remote.git" rev-parse main) == "$head" ]]
[[ $(git --git-dir="$tmp/remote.git" rev-parse v1.0.0) == "$tag" ]]
[[ $(jq -r .version src/manifest.json) == 1.0.0 ]]
[[ $(grep -c 'Choose account scopes again' CHANGELOG.md) == 1 ]]
grep -q 'handle moved messages' CHANGELOG.md
grep -q 'v0.3.0...v1.0.0' CHANGELOG.md
[[ ! -e "$tmp/published" ]]
bash release.sh --retry <<<y
[[ $(cat "$tmp/published") == v1.0.0 ]]
[[ $(git rev-parse HEAD) == "$head" && $(git rev-parse v1.0.0) == "$tag" ]]
preview "No release needed."
if bash release.sh --stable --dry-run; then exit 1; fi
commit "perf: reduce scans"
if bash release.sh --retry <<<y; then exit 1; fi
preview "## v1.0.1"
commit "update: refresh dependencies"
preview "## v1.1.0"
bash release.sh <<<y
[[ $(grep -c 'Choose account scopes again' CHANGELOG.md) == 1 ]]
git commit --allow-empty -qm "fix: reset the account cache" -m "BREAKING CHANGE: choose scopes again."
preview "## v2.0.0"
commit "Invalid message"
if bash release.sh --dry-run; then exit 1; fi
echo "Release checks passed." >&3
