#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null || ! command -v python3 >/dev/null; then
  exec nix shell nixpkgs#nodejs-slim_24 nixpkgs#python3 -c bash ./check.sh "$@"
fi

for script in src/*.js; do
  node --check "$script"
done
node --test --test-isolation=none tests/*.test.cjs
python3 tests/test_build.py
python3 build.py "$@"
