set positional-arguments

[private]
default:
    @just --list

# Format the repository or selected paths
fmt *paths:
    @if command -v treefmt >/dev/null; then treefmt "$@"; else nix fmt --no-update-lock-file -- "$@"; fi

# Test, build the XPI and rehearse a release locally
check:
    @bash ./check.sh --all

# Preview with --dry-run, promote with --stable or recover with --retry
release *args:
    @./release.sh "$@"
