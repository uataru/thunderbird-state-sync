#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

for script in src/*.js; do
  node --check "$script"
done
node --test --test-isolation=none tests/*.test.cjs
python3 tests/test_build.py
python3 build.py "$@"
