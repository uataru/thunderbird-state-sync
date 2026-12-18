const assert = require("node:assert/strict");
const test = require("node:test");
const {
  syncCopies,
  reconcileUnread,
  loadSettings,
  modeFor,
  accountKey,
  allowedAccounts,
  unreadCounts,
} = require("../src/core");

const {
  accounts,
  group,
  own,
  folder,
  source,
  fixture,
} = require("./fixtures.cjs");
const never = () => false;

test("all IMAP accounts share read state by default, other account types stay out", async () => {
  const { api, writes } = fixture();
  assert.equal(await syncCopies(api, source, {}, never), 4);
  assert.deepEqual(writes, [2, 3, 4, 5]);
  for (const type of ["none", "pop3", "ews", "rss", "nntp"]) {
    assert.equal(modeFor({ ...accounts[0], type }, {}), "off");
  }
});

test("saved internal-only scope and exclusions take precedence, follows pages", async () => {
  const { api, writes } = fixture();
  assert.equal(await syncCopies(api, source, own, never), 2);
  assert.deepEqual(writes, [2, 3]);
  assert.equal(await syncCopies(api, source, group, never), 1);
  assert.deepEqual(writes, [2, 3, 4]);
  assert.equal(await syncCopies(api, source, group, never), 0);
  assert.deepEqual(allowedAccounts(accounts, group, "outlook"), [
    "school",
    "outlook",
  ]);
  assert.deepEqual(allowedAccounts(accounts, group, "personal"), ["personal"]);
  assert.deepEqual(
    allowedAccounts(accounts, { [accountKey(accounts[0])]: "off" }, "school"),
    [],
  );
});

test("exclude mismatched headers, external mail, junk, and virtual folders", async () => {
  for (const patch of [
    { subject: "Other" },
    { author: "Other" },
    { headerMessageId: "different@example.invalid" },
    { external: true },
    { junk: true },
    { folder: { ...source.folder, isVirtual: true } },
  ]) {
    const { api, headers, writes } = fixture();
    Object.assign(headers[1], patch);
    await syncCopies(api, source, own, never);
    assert.deepEqual(writes, [3]);
  }
});

test("no unread propagation or matches from invalid sources", async () => {
  const { api, writes } = fixture();
  for (const patch of [
    { read: false },
    { headerMessageId: "" },
    { headerMessageId: "no-id" },
    { junk: true },
    { folder: folder("school", "trash") },
    { folder: undefined },
  ]) {
    await syncCopies(api, { ...source, ...patch }, group, never);
  }
  assert.deepEqual(writes, []);
});

test("turning off during an asynchronous query cancels outstanding writes", async () => {
  const { api, writes } = fixture();
  let stopped = false;
  const get = api.messages.get;
  api.messages.get = (id) => {
    stopped = true;
    return get(id);
  };
  await syncCopies(api, source, group, () => stopped);
  assert.deepEqual(writes, []);
});

test("count checks report differences without modifying mail", async () => {
  const { api, writes } = fixture();
  assert.deepEqual(await unreadCounts(api, source.folder), {
    reported: 1,
    counted: 0,
    stable: true,
  });
  assert.deepEqual(writes, []);
});

test("existing opt-outs and account scopes override defaults", async () => {
  const saved = { enabled: false, modes: group };
  const api = {
    storage: {
      local: { get: async (defaults) => ({ ...defaults, ...saved }) },
    },
  };
  assert.deepEqual(await loadSettings(api), saved);
  delete saved.enabled;
  assert.deepEqual(await loadSettings(api), { enabled: true, modes: group });
});

test("linked copies sync in either direction and opt-out blocks both directions", async () => {
  const { api, headers, writes } = fixture();
  const out = { ...headers[3], read: true };
  headers[0] = { ...headers[0], read: false };
  headers[3] = out;
  const excludeSchool = { ...group, [accountKey(accounts[0])]: "off" };
  assert.equal(await syncCopies(api, out, excludeSchool, never), 0);
  assert.equal(await syncCopies(api, source, excludeSchool, never), 0);
  assert.equal(await syncCopies(api, out, group, never), 3);
  assert.deepEqual(writes, [1, 2, 3]);
});

test("do not update a copy if the source became unread during the search", async () => {
  const { api, headers, writes } = fixture();
  headers[0] = { ...source, read: false };
  await syncCopies(api, source, group, never);
  assert.deepEqual(writes, []);
});

test("one unread copy wins on startup, including across IMAP accounts", async () => {
  const { api, headers, writes } = fixture();
  for (const msg of headers) msg.read = msg.id !== 4;
  await reconcileUnread(api, group, null, never, never);
  assert.deepEqual(writes, [-1, -2, -3]);
  await reconcileUnread(api, group, null, never, never);
  assert.deepEqual(writes, [-1, -2, -3]);
});

test("unread in another scope, special folder or unrelated mail cannot win", async () => {
  for (const patch of [
    { author: "Another" },
    { subject: "Another" },
    { headerMessageId: "other@example.invalid" },
    { junk: true },
    { external: true },
    { folder: folder("school", "trash") },
    { folder: { ...source.folder, isVirtual: true } },
  ]) {
    const { api, headers, writes } = fixture();
    headers[2].read = true;
    Object.assign(headers[1], patch);
    await reconcileUnread(
      api,
      { ...own, [accountKey(accounts[1])]: "off" },
      null,
      never,
      never,
    );
    assert.deepEqual(writes, []);
  }
});

test("only affected mail is checked for background changes", async () => {
  const { api, headers, writes } = fixture();
  headers[2].subject = headers[3].subject = "Unrelated";
  headers[2].read = true;
  await reconcileUnread(api, group, [headers[3]], never, never);
  assert.deepEqual(writes, [-3]);
  await reconcileUnread(api, group, [headers[0]], never, never);
  assert.deepEqual(writes, [-3, -1]);
});

test("recheck the unread witness, cancellation and open priority before writing", async () => {
  for (const action of ["read", "cancel", "open", "move"]) {
    const { api, headers, writes } = fixture();
    const get = api.messages.get;
    let checked = false;
    api.messages.get = async (id) => {
      checked = true;
      if (action === "read") headers[2].read = true;
      if (action === "move") headers[2].folder = folder("personal", "inbox");
      return get(id);
    };
    await reconcileUnread(
      api,
      own,
      null,
      () => checked && action === "cancel",
      () => checked && action === "open",
    );
    assert.deepEqual(writes, []);
  }
});

test("a startup scan handles different message IDs independently", async () => {
  const { api, headers, writes } = fixture();
  for (const msg of headers.slice(2, 4))
    msg.headerMessageId = "second@example.invalid";
  headers[2].read = true;
  headers[4].read = true;
  await reconcileUnread(api, group, null, never, never);
  assert.deepEqual(writes, [-1, -3]);
});
