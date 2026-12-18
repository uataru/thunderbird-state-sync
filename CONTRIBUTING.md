# Developing State Sync

Use English for project text and synthetic accounts and messages in tests.
Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
subjects. Run `koji` at the repository root for the optional commit menu.

## Development environment

On x86_64 or ARM64 Linux with Nix flakes enabled, run `nix develop` at the
repository root. The shell includes the formatters, test dependencies and
release tools. If you use direnv, review [.envrc](.envrc) and run
`direnv allow` once to load the shell automatically.

You can also use your own tools. The extension tests need Bash, Node.js 24
and Python 3. The full suite adds just, Git, jq and Cocogitto 7. If a
required tool is missing, `check.sh` loads the pinned development shell.
Publishing also requires an authenticated GitHub CLI.

## Local checks

| Command            | What it does                                                                         |
| ------------------ | ------------------------------------------------------------------------------------ |
| `just fmt`         | Format the repository. Pass paths to limit the scope, e.g. `just fmt src build.py`.  |
| `just check`       | Run the extension and packaging tests, build the XPI and rehearse a release locally. |
| `nix flake check`  | Verify formatting and run `just check` in isolated copies of the source tree.        |
| `./check.sh`       | Check JavaScript syntax, run extension and packaging tests, then build the XPI.      |
| `python3 build.py` | Build only the unsigned XPI and its SHA-256 update manifest in `dist/`.              |

Formatting uses [treefmt](treefmt.toml) with Alejandra, just, Prettier,
Ruff, shfmt and Taplo. If treefmt is unavailable, `just fmt` runs `nix fmt`.
With only Nix installed, use `nix fmt` and `nix develop -c just check`.
GitHub Actions runs `./check.sh` on pushes to main and pull requests.

For manual testing, install the XPI in a separate Thunderbird profile.
Enable sync for a test account, place matching messages in two folders and
try the [sync scenarios](README.md#how-sync-works). Confirm that accounts
set to **Off** stay unchanged.

## Code map

| Area                                               | Files                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| Extension metadata and permissions                 | [manifest.json](src/manifest.json)                                        |
| Account scopes, message matching and read flags    | [core.js](src/core.js)                                                    |
| Display events, background checks and cancellation | [background.js](src/background.js)                                        |
| Toolbar popup and preferences                      | [HTML](src/settings.html), [JS](src/settings.js), [CSS](src/settings.css) |
| Tests and Thunderbird API fixtures                 | [tests/](tests/)                                                          |
| Checks, packaging and publication                  | [check.sh](check.sh), [build.py](build.py), [release.sh](release.sh)      |

## Release process

Add migration notes or highlights under **Unreleased** in the
[changelog](CHANGELOG.md). The release script updates the version.
See the [release guide](docs/releases.md) for version selection, publication
and recovery.
