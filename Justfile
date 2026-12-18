set positional-arguments

[private]
default:
    @just --list

# Test, build the XPI and rehearse a release locally
check:
    @./check.sh
    @bash tests/release.sh

# Preview with --dry-run, promote with --stable or recover with --retry
release *args:
    @./release.sh "$@"
