# Changelog

## Unreleased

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
