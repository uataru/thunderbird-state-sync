# Changelog

## Unreleased

## v0.2.0 - 2026-12-18

### Upgrade notes

All IMAP accounts, including new ones, join the shared group unless configured otherwise. Saved preferences, including an explicit opt-out, are preserved.

#### Features
- enable read sync across IMAP accounts by default - ([9c6a659](https://github.com/uataru/thunderbird-state-sync/commit/9c6a659b04f39c02aa9bda0cca23350ab6b1d37b)) - uataru

[Full diff](https://github.com/uataru/thunderbird-state-sync/compare/v0.1.0...v0.2.0)

## v0.1.0 - 2026-12-18

- Add opt-in read propagation for matching copies of a displayed message.
- Choose an account scope and inspect local unread counts in the settings panel.
