# Developing State Sync

Use Node.js 24, Python 3 and Bash. No additional packages are required.
Keep documentation, code comments, UI strings and release notes in English.
Use synthetic messages and accounts in tests.

## Local checks

```sh
./check.sh
```

This runs the sync, event and packaging tests and builds an unsigned XPI
and its update manifest in `dist/`. The same checks run on GitHub and before
publication. You can also run individual steps.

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

1. Set the version in `src/manifest.json` and add a matching `## vX.Y.Z`
   section to [CHANGELOG.md](CHANGELOG.md). Document any settings migration.
2. Run `./check.sh vX.Y.Z` with that tag. Review the XPI and `dist/updates.json`.
3. Commit and push to `main`. From a clean checkout, run
   `./release.sh vX.Y.Z` with an authenticated GitHub CLI and write access.
   The script checks the remote commit and publishes both files with the
   changelog entry as release notes.

Follow [Semantic Versioning](https://semver.org/). During initial development,
increment PATCH for compatible fixes and MINOR for features or breaking
changes. Reset PATCH to zero when incrementing MINOR.

Forks should change the extension ID, repository URLs and release destination
before publishing.
