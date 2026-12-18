# Developing State Sync

Use English for project text and synthetic accounts and messages in tests.
Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
subjects. Run `koji` at the repository root for the optional commit menu.

## Local checks

| Command | What it does |
| --- | --- |
| `just check` | Run all checks, including a release rehearsal against a temporary local Git remote. |
| `./check.sh` | Check JavaScript syntax, run extension and packaging tests, then build the XPI. |
| `python3 build.py` | Build only the unsigned XPI and its SHA-256 update manifest in `dist/`. |

Use Bash, Node.js 24 and Python 3. If either runtime is missing, `check.sh`
loads both through Nix. The full suite also uses just, Git, jq and Cocogitto 7.
GitHub Actions runs `./check.sh` on pushes to main and pull requests.

For manual testing, install the XPI in a separate Thunderbird profile.
Enable sync for a test account, place matching messages in two folders and
try the [sync scenarios](README.md#how-sync-works). Confirm that accounts
set to **Off** stay unchanged.

## Code map

| Area | Files |
| --- | --- |
| Extension metadata and permissions | [manifest.json](src/manifest.json) |
| Account scopes, message matching and read flags | [core.js](src/core.js) |
| Display events, background checks and cancellation | [background.js](src/background.js) |
| Toolbar popup and preferences | [HTML](src/settings.html), [JS](src/settings.js), [CSS](src/settings.css) |
| Tests and Thunderbird API fixtures | [tests/](tests/) |
| Checks, packaging and publication | [check.sh](check.sh), [build.py](build.py), [release.sh](release.sh) |

## Release process

Add migration notes or highlights under **Unreleased** in the
[changelog](CHANGELOG.md). The release script updates the version.
See the [release guide](docs/releases.md) for version selection, publication
and recovery.
