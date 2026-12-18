"use strict";

function loadSettings(api) {
  return api.storage.local.get({ enabled: true, modes: {} });
}

// Keep the account key specific to a profile and its primary identity.
// Do not reuse a previous identity's explicit scope for a replacement account.
function accountKey(account) {
  return [
    account.type,
    account.id,
    account.identities?.[0]?.email || account.name,
  ].join(":");
}

function modeFor(account, modes) {
  if (!["imap", "none", "pop3", "ews"].includes(account.type)) return "off";
  return (
    modes[accountKey(account)] ?? (account.type === "imap" ? "group" : "off")
  );
}

function allowedAccounts(accounts, modes, sourceId) {
  const source = accounts.find((account) => account.id === sourceId);
  if (!source) return [];
  const mode = modeFor(source, modes);
  if (mode === "own") return [sourceId];
  if (mode !== "group") return [];
  return accounts.filter((a) => modeFor(a, modes) === "group").map((a) => a.id);
}

function usableFolder(folder) {
  if (
    !folder?.id ||
    !folder.accountId ||
    folder.isRoot ||
    folder.isVirtual ||
    folder.isUnified ||
    folder.isTag
  )
    return false;
  const uses = folder.specialUse ?? (folder.type ? [folder.type] : []);
  return uses.every((use) => use === "inbox" || use === "archives");
}

function validSource(msg) {
  return (
    msg?.read === true &&
    !msg.junk &&
    !msg.external &&
    usableFolder(msg.folder) &&
    typeof msg.author === "string" &&
    msg.author.trim() !== "" &&
    typeof msg.headerMessageId === "string" &&
    /^[^<>@\s]+@[^<>@\s]+$/.test(msg.headerMessageId)
  );
}

function sameMail(a, b) {
  return (
    a.headerMessageId === b.headerMessageId &&
    a.author === b.author &&
    a.subject === b.subject
  );
}

async function* queryMessages(api, filters) {
  let page = await api.messages.query(filters);
  try {
    while (true) {
      yield* page.messages;
      if (!page.id) return;
      page = await api.messages.continueList(page.id);
    }
  } finally {
    if (page.id) await api.messages.abortList(page.id).catch(() => {});
  }
}

async function syncCopies(api, source, modes, cancelled) {
  if (!validSource(source) || cancelled()) return 0;
  const ids = allowedAccounts(
    await api.accounts.list(false),
    modes,
    source.folder.accountId,
  );
  if (!ids.length || cancelled()) return 0;

  // query() scans local headers, so skip folders with no unread messages.
  const folders = (
    await Promise.all(
      ids.map((accountId) =>
        api.folders.query({
          accountId,
          isRoot: false,
          isVirtual: false,
          hasUnreadMessages: true,
        }),
      ),
    )
  )
    .flat()
    .filter((f) => ids.includes(f.accountId) && usableFolder(f));
  const folderId = folders.map((f) => f.id);
  if (!folderId.length || cancelled()) return 0;

  const matches = [];
  for await (const msg of queryMessages(api, {
    folderId,
    headerMessageId: source.headerMessageId,
    unread: true,
  })) {
    if (cancelled()) return 0;
    if (msg.id !== source.id && sameMail(source, msg)) matches.push(msg.id);
  }

  let changed = 0;
  for (const id of matches) {
    if (cancelled()) break;
    const [current, copy] = await Promise.all([
      api.messages.get(source.id),
      api.messages.get(id),
    ]);
    if (
      !validSource(current) ||
      !sameMail(current, source) ||
      current.folder.id !== source.folder.id ||
      cancelled()
    )
      break;
    if (
      copy.read !== false ||
      copy.junk ||
      copy.external ||
      !usableFolder(copy.folder) ||
      !ids.includes(copy.folder.accountId) ||
      !folderId.includes(copy.folder.id) ||
      !sameMail(source, copy)
    )
      continue;
    await api.messages.update(id, { read: true });
    changed++;
  }
  return changed;
}

async function unreadCounts(api, folder) {
  const before = await api.folders.getFolderInfo(folder.id);
  let counted = 0;
  for await (const message of queryMessages(api, {
    folderId: folder.id,
    unread: true,
  })) {
    if (message.read === false) counted++;
  }
  const after = await api.folders.getFolderInfo(folder.id);
  return {
    reported: after.unreadMessageCount,
    counted,
    stable: before.unreadMessageCount === after.unreadMessageCount,
  };
}

if (typeof module !== "undefined") {
  module.exports = {
    loadSettings,
    accountKey,
    modeFor,
    allowedAccounts,
    syncCopies,
    unreadCounts,
  };
}
