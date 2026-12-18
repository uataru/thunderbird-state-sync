# Developing State Sync

Use Node.js 24, Python 3 and Bash. The check script can also load Node.js
and Python from Nix when either is missing. Release checks use Git, jq,
Cocogitto 7 and just.
Keep documentation, code comments, UI strings and release notes in English.
Use synthetic messages and accounts in tests.

## Local checks

```sh
just check
```

This runs `./check.sh` for the sync, event and packaging tests and builds an
unsigned XPI and its update manifest in `dist/`. It also tests version selection,
cancellation and recovery against a temporary local Git remote.
GitHub Actions runs `./check.sh` on pushes to main and pull requests.
You can also run individual steps.

```sh
node --test --test-isolation=none tests/*.test.cjs
python3 tests/test_build.py
python3 build.py
```

For manual testing, install the XPI in a separate Thunderbird profile.
Enable sync for a test account, place matching messages in two folders and
try the [sync scenarios](README.md#how-sync-works). Confirm that accounts
set to **Off** stay unchanged.

## Repository layout

| Path | Responsibility |
| --- | --- |
| [src/manifest.json](src/manifest.json) | Extension ID, permissions, version and update URL |
| [src/core.js](src/core.js) | Account scopes, message matching, flag updates and unread counts |
| [src/background.js](src/background.js) | Display events, background checks and cancellation |
| [src/settings.html](src/settings.html), [JS](src/settings.js), [CSS](src/settings.css) | Toolbar popup and preferences |
| [tests/](tests/) | Thunderbird API fixtures, sync rules, event sequences and packaging checks |
| [build.py](build.py) | Reproducible XPI and SHA-256 update manifest |
| [release.sh](release.sh) | GitHub release publication |

## Release process

Use English [Conventional Commits](https://www.conventionalcommits.org/).
Run `koji` at the repository root for the commit menu. The largest change
since the last release determines the next [semantic version](https://semver.org/).
Merge commits are ignored.

| Change | Example | From v1.2.3 |
| --- | --- | --- |
| Breaking change | `refactor(storage)!: replace account keys` | v2.0.0 |
| Feature or dependency update | `feat: add account scopes`, `update: refresh dependencies` | v1.3.0 |
| Fix, performance improvement or revert | `fix: preserve unread status` | v1.2.4 |
| Maintenance only | `docs: explain account scopes` | Wait |

Mark breaking changes with `!` or a `BREAKING CHANGE:` footer. Add migration
instructions or highlights under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md)
and commit them. The script updates the manifest version at release time.

### Moving to 1.0

State Sync started at v0.1.0. The same bump rules apply during development.
From v0.3.0, a fix proposes v0.3.1, a feature proposes v0.4.0 and a breaking
change proposes v1.0.0. Check multi-device sync and settings migration before
committing to a stable interface.

To declare the first stable version without a breaking change, preview it with
`just release --stable --dry-run` and publish with `just release --stable`.
Only v0 releases can use this option. Both paths require confirmation to
publish. In 1.x, preserve existing preferences and sync behavior in compatible
releases and document migrations for breaking changes.

### Preview and publish

Use a clean checkout of `main` with full history and tags. Review all commits
that will be pushed. The preview reads local history only.

```sh
git log --oneline origin/main..HEAD
just release --dry-run
just release
```

Press Enter to cancel. Confirm with `y` to check the remote, fetch tags and
test a temporary copy of the proposed release. The script then commits the
manifest and dated changelog, creates an annotated tag and pushes main and
the tag atomically. An authenticated GitHub CLI publishes the XPI and
`updates.json` with its SHA-256 digest. Ordinary pushes never publish releases.
The equivalent shell command is `./release.sh`.

### Retry an interrupted release

Check `git status`, `git log -1`, `git tag --points-at HEAD` and GitHub Releases.
If the annotated tag points to HEAD but publication failed, resolve the error
and run `just release --retry`. Check for a partial draft on GitHub first.
The retry rebuilds the artifacts and reuses the original commit and tag.

Forks should change the extension ID, repository URLs and release destination
before publishing.
