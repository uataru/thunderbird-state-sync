# State Sync

Keep matching copies of a message in sync across Thunderbird folders and accounts.

**[Download the latest XPI](https://github.com/uataru/thunderbird-state-sync/releases/latest)** | [Changelog](CHANGELOG.md) | [Development](CONTRIBUTING.md) | [Release guide](docs/releases.md)

Requires Thunderbird 162 or later.

## How sync works

**Opening a message takes priority. Otherwise, unread wins.** State Sync
matches copies by Message-ID, sender display string and subject. Replies
with different IDs stay separate. Copies with identical headers but different
bodies can still match.

| What happens                           | Result                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| You open an unread copy in Thunderbird | Once Thunderbird marks it as read, all matching copies become read.                                |
| You reopen a read copy                 | All matching copies become read.                                                                   |
| You mark one copy as unread            | All matching copies become unread.                                                                 |
| You read just one copy on your phone   | If another copy is unread when Thunderbird receives the change, the first can become unread again. |

Startup and settings changes check **existing mail**, including older
messages. Incoming mail and read status changes trigger checks of the
affected messages. Thunderbird controls automatic marking and its delay.

## Install and configure

1. Download the XPI from [Releases](https://github.com/uataru/thunderbird-state-sync/releases/latest).
   In **Add-ons and Themes**, open the gear menu and choose **Install Add-on From File**.
   Skip this step if an administrator has installed State Sync.
2. Select the blue checkmark on the toolbar or open the extension preferences.
3. Use **Sync read and unread status** to turn syncing on or off. Choose
   a scope for each account.

| Scope                 | Which copies sync                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Group**             | All accounts in the shared group. This is the default for new and existing IMAP accounts without a saved preference. |
| **This account only** | Only copies in folders belonging to this account.                                                                    |
| **Off**               | Excludes the account in both directions. This is the default for other account types.                                |

Sync starts enabled. To link just two accounts, put both in **Group** and
select **This account only** or **Off** for the others. Thunderbird checks
GitHub Releases for updates. Updates preserve your saved settings.

## Limits and privacy

- State Sync checks local headers in inboxes, archives and ordinary folders.
  It skips virtual folders, junk, sent mail, drafts and trash. A unified
  inbox uses each message's original folder.
- Large mailboxes can take time to check. Offline changes can arrive out of
  order, and copies that Thunderbird has yet to download may be missing.
- The toolbar popup compares the current folder's reported unread count with
  a local count. It cannot force an IMAP refresh, repair an index or change
  a badge directly.
- State Sync reads account details and message headers, changes only the
  read flag and stores preferences locally. Thunderbird syncs IMAP flags
  with the server. State Sync does not retrieve message bodies or send mail
  data to external services.
