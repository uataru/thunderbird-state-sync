#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tools=(node python3)
if [[ ${1:-} == --all ]]; then
  tools+=(git jq cog)
fi
for tool in "${tools[@]}"; do
  if ! command -v "$tool" >/dev/null; then
    exec nix develop --no-update-lock-file -c bash ./check.sh "$@"
  fi
done

for script in src/*.js; do
  node --check "$script"
done
node --test --test-isolation=none tests/*.test.cjs
python3 tests/test_build.py
if [[ ${1:-} == --all ]]; then
  python3 build.py
  bash tests/release.sh
else
  python3 build.py "$@"
fi
