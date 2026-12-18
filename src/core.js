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

function validMessage(msg) {
  return (
    typeof msg?.read === "boolean" &&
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
  yield* messagePages(api, await api.messages.query(filters));
}

async function* messagePages(api, page) {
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

// Ignore only matching notifications during our own API call. A late echo
// is safe too, since the background pass only writes to a mixed group.
const writing = new Map();
function ownUpdate(id, read) {
  return writing.get(id) === read;
}

async function writeRead(api, id, read) {
  writing.set(id, read);
  try {
    await api.messages.update(id, { read });
    return true;
  } catch {
    // One read-only folder must not block other accounts.
    console.warn("State Sync: could not update a copy.");
    return false;
  } finally {
    writing.delete(id);
  }
}

function mailKey(msg) {
  return JSON.stringify([msg.headerMessageId, msg.author, msg.subject]);
}

// Read changes on other devices have no reliable time or origin in the API.
// Only an actual display gets read priority. For a background conflict, find
// a still-unread witness in the same scope before changing any read copy.
async function reconcileUnread(api, modes, batch, cancelled, busy) {
  const accounts = await api.accounts.list(false);
  const scopes = new Map();
  for (const account of accounts) {
    const mode = modeFor(account, modes);
    if (mode === "group" || mode === "own")
      scopes.set(account.id, mode === "group" ? "group" : "own:" + account.id);
  }
  const keyFor = (msg) => scopes.get(msg.folder.accountId) + ":" + mailKey(msg);
  // A null batch checks pre-existing conflicts once at startup. Coalesce
  // bursts of updates so we never scan the mailbox once per incoming header.
  const events = batch?.filter(
    (msg) => validMessage(msg) && scopes.has(msg.folder.accountId),
  );
  if (events?.length === 0 || cancelled()) return;
  const wanted = events && new Set(events.map(keyFor));
  const affected =
    events && new Set(events.map((msg) => scopes.get(msg.folder.accountId)));
  const ids = [...scopes.keys()].filter(
    (id) => !affected || affected.has(scopes.get(id)),
  );
  const folders = await eligibleFolders(api, ids);
  if (!folders.size || cancelled()) return;
  const filters = { folderId: [...folders] };
  if (
    events &&
    events.every((msg) => msg.headerMessageId === events[0].headerMessageId)
  )
    filters.headerMessageId = events[0].headerMessageId;

  const eligible = (msg) =>
    validMessage(msg) &&
    folders.has(msg.folder.id) &&
    scopes.has(msg.folder.accountId);
  const unread = new Map();
  let singleId;
  for await (const msg of queryMessages(api, { ...filters, unread: true })) {
    if (cancelled()) return;
    if (!eligible(msg) || msg.read !== false) continue;
    const key = keyFor(msg);
    if (!wanted || wanted.has(key)) {
      unread.set(key, msg.id);
      if (singleId === undefined) singleId = msg.headerMessageId;
      else if (singleId !== msg.headerMessageId) singleId = null;
    }
  }
  if (!unread.size || cancelled()) return;
  if (singleId) filters.headerMessageId = singleId;

  for await (const msg of queryMessages(api, { ...filters, unread: false })) {
    if (cancelled()) return;
    if (!msg.read || !eligible(msg)) continue;
    const key = keyFor(msg);
    if (!unread.has(key) || busy(msg)) continue;
    // Moves, manual changes and a newly opened message can all invalidate
    // a pair while the paginated results are being consumed.
    const [witness, copy] = await Promise.all([
      api.messages.get(unread.get(key)).catch(() => null),
      api.messages.get(msg.id).catch(() => null),
    ]);
    if (cancelled()) return;
    if (
      eligible(witness) &&
      witness.read === false &&
      keyFor(witness) === key &&
      eligible(copy) &&
      copy.read === true &&
      keyFor(copy) === key &&
      !busy(copy)
    ) {
      await writeRead(api, copy.id, false);
    }
  }
}

async function eligibleFolders(api, ids) {
  const folders = await Promise.all(
    ids.map((accountId) =>
      api.folders.query({ accountId, isRoot: false, isVirtual: false }),
    ),
  );
  return new Set(
    folders
      .flat()
      .filter((f) => ids.includes(f.accountId) && usableFolder(f))
      .map((f) => f.id),
  );
}

async function syncCopies(api, source, modes, cancelled) {
  if (!validMessage(source) || !source.read || cancelled()) return 0;
  const ids = allowedAccounts(
    await api.accounts.list(false),
    modes,
    source.folder.accountId,
  );
  if (!ids.length || cancelled()) return 0;

  const folderId = [...(await eligibleFolders(api, ids))];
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
      api.messages.get(source.id).catch(() => null),
      api.messages.get(id).catch(() => null),
    ]);
    if (
      !validMessage(current) ||
      !current.read ||
      !sameMail(current, source) ||
      current.folder.id !== source.folder.id ||
      cancelled()
    )
      break;
    if (
      !validMessage(copy) ||
      copy.read !== false ||
      !ids.includes(copy.folder.accountId) ||
      !folderId.includes(copy.folder.id) ||
      !sameMail(source, copy)
    )
      continue;
    if (await writeRead(api, id, true)) changed++;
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
    messagePages,
    ownUpdate,
    validMessage,
    mailKey,
    reconcileUnread,
    syncCopies,
    unreadCounts,
  };
}
