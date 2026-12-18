# Changelog

## Unreleased

## v1.0.0 - 2026-12-18

### Highlights

State Sync keeps read and unread status in sync across Thunderbird folders and accounts. It matches copies by Message-ID, sender and subject without downloading message bodies.

- **Read once.** When you open a message and Thunderbird marks it as read, State Sync marks the other copies as read too.
- **Keep unread mail visible.** If any copy is unread during a background check, all matching copies become unread. This can happen even after you read one copy on another device.
- **Choose which accounts sync.** IMAP accounts sync together by default. You can limit syncing to folders within one account or exclude that account entirely.
- **Check unread counts.** Open the toolbar popup to compare Thunderbird's unread count for the current folder with a local count.

Requires Thunderbird 162 or later. Upgrading from v0.3.0 preserves your settings and sync behavior.

### First stable release

State Sync now follows the 1.x compatibility policy.

#### Documentation

- summarize State Sync features for the first stable release - ([81d44e7](https://github.com/uataru/thunderbird-state-sync/commit/81d44e700d8bb1e316faa771a7ddd4f58de3f816)) - uataru

#### Build system

- (**release**) automate version selection, changelogs and Thunderbird updates - ([ae6d10f](https://github.com/uataru/thunderbird-state-sync/commit/ae6d10fb8217790646751af8b0caa0ea6f1b63f1)) - uataru

#### Refactoring

- (**release**) separate planning, packaging and publication - ([cf70676](https://github.com/uataru/thunderbird-state-sync/commit/cf70676d836843f890a020517fe279cbafc796a4)) - uataru

#### Miscellaneous Chores

- (**release**) use the version tag as the GitHub release title - ([86cf1bd](https://github.com/uataru/thunderbird-state-sync/commit/86cf1bd0db35c1d39d6ae42213446b251f483996)) - uataru
- organize contributor docs, split sync tests and verify release artifacts in CI - ([5cce7b9](https://github.com/uataru/thunderbird-state-sync/commit/5cce7b9e5c6cf87fde80ba77426041b530c64ecd)) - uataru

[Full diff](https://github.com/uataru/thunderbird-state-sync/compare/v0.3.0...v1.0.0)

## v0.3.0 - 2026-12-18

### Upgrade notes

Startup and settings changes now check older messages. If any matching copy is unread, all copies become unread. Incoming mail and read status changes trigger a check of the affected messages. Opening a message still marks matching copies as read once the displayed message is read. Saved settings are preserved.

#### Features

- prefer unread for mixed copies and prioritize opening a message - ([3ad92a2](https://github.com/uataru/thunderbird-state-sync/commit/3ad92a2bfc4a69109d49bafce42411cfbed35782)) - uataru

[Full diff](https://github.com/uataru/thunderbird-state-sync/compare/v0.2.0...v0.3.0)

## v0.2.0 - 2026-12-18

### Upgrade notes

All IMAP accounts, including new ones, join the shared group unless configured otherwise. Saved preferences, including an explicit opt-out, are preserved.

#### Features

- enable read sync across IMAP accounts by default - ([9c6a659](https://github.com/uataru/thunderbird-state-sync/commit/9c6a659b04f39c02aa9bda0cca23350ab6b1d37b)) - uataru

[Full diff](https://github.com/uataru/thunderbird-state-sync/compare/v0.1.0...v0.2.0)

## v0.1.0 - 2026-12-18

- Add opt-in read propagation for matching copies of a displayed message.
- Choose an account scope and inspect local unread counts in the settings panel.
