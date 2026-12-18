set positional-arguments

[private]
default:
    @just --list

# Test the extension, build it and exercise releases against a local Git remote
check:
    @./check.sh
    @bash tests/release.sh

# Preview, publish or retry a release
release *args:
    @./release.sh "$@"
