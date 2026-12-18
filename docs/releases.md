# State Sync releases

Run commands from the State Sync repository. Ordinary pushes run checks.
Only a confirmed release publishes an XPI and its update manifest.

## Commands

| Command                           | Effect                                               |
| --------------------------------- | ---------------------------------------------------- |
| `just release --dry-run`          | Preview the version and notes locally.               |
| `just release`                    | Review the proposed release and confirm publication. |
| `just release --stable --dry-run` | Preview the first stable release from v0.x.          |
| `just release --stable`           | Review and confirm the move to v1.0.0.               |
| `just release --retry`            | Retry publication using the annotated tag at HEAD.   |

The same flags work with [release.sh](../release.sh). Press Enter to cancel
a publication prompt. Both preview commands leave files, tags and remotes
unchanged.

## Version selection

[Cocogitto](../cog.toml) checks Conventional Commits since the latest
version tag. Merge commits are ignored. The largest change determines the
next [semantic version](https://semver.org/).

| Commit type                                             | From v0.3.0 | From v1.2.3 |
| ------------------------------------------------------- | ----------- | ----------- |
| Breaking change with `!` or a `BREAKING CHANGE:` footer | v1.0.0      | v2.0.0      |
| `feat`, `update`                                        | v0.4.0      | v1.3.0      |
| `fix`, `perf`, `revert`                                 | v0.3.1      | v1.2.4      |
| Maintenance only, such as `docs`, `build` or `chore`    | Wait        | Wait        |

The `--stable` option lets maintainers declare v1.0.0 without a breaking
change. Check multi-device sync and settings migration before committing
to a stable interface. In 1.x, preserve existing preferences and sync
behavior in compatible releases.

## Publish from main

1. Start with a clean checkout, full Git history and all tags. Use the
   [development tools](../CONTRIBUTING.md#local-checks) and an authenticated
   GitHub CLI with write access.
2. Commit any highlights or migration instructions under `## Unreleased`
   in [CHANGELOG.md](../CHANGELOG.md). Use third-level headings for sections.
   The script combines these notes with grouped commit subjects.
3. Review `git log --oneline origin/main..HEAD`, run `just check` and
   preview with `just release --dry-run`.
4. Run `just release`. Confirm with `y` to check the remote, fetch tags and
   test a temporary copy of the proposed release.

After the build succeeds, the script commits the manifest and dated
changelog together, creates an annotated tag and pushes main and the tag
atomically. GitHub CLI publishes the tested XPI and `updates.json` as the
latest release. Thunderbird uses that manifest to discover updates.

## Recover after an interruption

Check `git status`, `git log -1`, `git tag --points-at HEAD` and
[GitHub Releases](https://github.com/uataru/thunderbird-state-sync/releases).
Resolve the reported error and check for a partial draft on GitHub.

If the annotated release tag points to HEAD but publication failed, run
`just release --retry`. This rebuilds both artifacts and reuses the original
commit and tag. If the build failed before the tag was created, fix the
problem and preview the release again.

Forks should change the extension ID, repository URLs and release destination
before publishing.
