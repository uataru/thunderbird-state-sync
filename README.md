# State Sync

Keep read and unread status in sync across Thunderbird folders and accounts. Requires Thunderbird 162 or later.

[Download the latest XPI](https://github.com/uataru/thunderbird-state-sync/releases/latest) | [Changelog](CHANGELOG.md)

## How it works

Open a message in Thunderbird. Once Thunderbird marks it as read, State Sync marks all matching copies as read. This also works when you reopen an already read message. Thunderbird controls automatic marking and the delay before a message becomes read.

**Unread takes priority in the background.** At startup and after settings changes, State Sync checks existing mail in the selected accounts. If any matching copy is unread, all copies become unread. Incoming mail and read status changes trigger a check of the affected messages.

For example, if you read just one copy on your phone while another stays unread, the first can become unread again when Thunderbird receives the change. Open either copy in Thunderbird to mark both as read.

Copies must have the same Message-ID, sender display string and subject. Replies with different IDs stay separate. Messages that share all three fields can match even when their bodies differ.

## Setup

1. Download the XPI. In Thunderbird, open **Add-ons and Themes**, select the gear icon and choose **Install Add-on From File**. Skip this step if an administrator has installed State Sync.
2. Select the blue checkmark on the toolbar or open the extension preferences.
3. Use **Sync read and unread status** to control sync and choose a scope for each account.

Sync is on by default across all IMAP accounts, including new ones. Upgrades preserve saved settings and account scopes.

| Scope | Behavior |
| --- | --- |
| Off | Exclude the account from sync in both directions. This is the default for non-IMAP accounts. |
| This account only | Sync copies between folders within this account. |
| Group | Sync within this account and with all other accounts set to Group. |

There is one shared group. To link just two accounts, select **Group** for both and choose **This account only** or **Off** for every other account.

## Limits and privacy

- State Sync checks local message headers in inboxes, archives and ordinary folders. It skips virtual folders, junk, sent mail, drafts and trash. In a unified inbox it uses the original message folder.
- The initial check may take time in large mailboxes. Messages that Thunderbird has yet to download or changes from offline devices may be missing. Changes on different devices can arrive out of order.
- The toolbar popup compares the current folder's reported unread count with a local count. It cannot force an IMAP refresh, repair an index or change a badge directly.
- The extension reads account details and message headers, changes only the read flag and stores preferences locally. Thunderbird syncs IMAP flags with the server. State Sync does not retrieve message bodies or send mail data to external services.

## Development

Use Node.js 24 and Python 3. No additional packages are required.

```sh
node tests/sync.test.cjs
python3 build.py v0.3.0
```

The version in `src/manifest.json` follows [Semantic Versioning](https://semver.org/). During initial development, increment PATCH for compatible fixes and MINOR for features or breaking changes. Reset PATCH to zero when incrementing MINOR. Record any settings migration in the changelog.

## Releases

Update the manifest and changelog, then build with the intended tag. The build checks that all three versions match and writes an unsigned XPI and an update manifest with a SHA-256 digest to `dist/`.

Push the release commit to main and run `./release.sh vX.Y.Z` from a clean checkout using an authenticated GitHub CLI with write access. Thunderbird checks the latest release's `updates.json` for updates. Forks should change the extension ID, repository URLs and release destination before publishing.
