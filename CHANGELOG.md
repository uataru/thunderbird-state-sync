# Changelog

## Unreleased

### Highlights

State Sync keeps read and unread status in sync across Thunderbird folders and accounts. It matches copies by Message-ID, sender and subject without downloading message bodies.

- **Read once.** When you open a message and Thunderbird marks it as read, State Sync marks the other copies as read too.
- **Keep unread mail visible.** If any copy is unread during a background check, all matching copies become unread. This can happen even after you read one copy on another device.
- **Choose which accounts sync.** IMAP accounts sync together by default. You can limit syncing to folders within one account or exclude that account entirely.
- **Check unread counts.** Open the toolbar popup to compare Thunderbird's unread count for the current folder with a local count.

Requires Thunderbird 162 or later. Upgrading from v0.3.0 preserves your settings and sync behavior.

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
