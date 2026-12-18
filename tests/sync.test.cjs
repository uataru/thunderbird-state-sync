const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const {
  syncCopies,
  loadSettings,
  modeFor,
  accountKey,
  allowedAccounts,
  unreadCounts,
} = require("../src/core");

const accounts = ["school", "outlook", "personal"].map((id) => ({
  id,
  type: "imap",
  name: id,
  identities: [{ email: id + "@example.invalid" }],
}));
const group = { [accountKey(accounts[2])]: "own" };
const own = { [accountKey(accounts[0])]: "own" };
const folder = (accountId, name) => ({
  accountId,
  id: accountId + "/" + name,
  specialUse: name === "important" ? [] : [name],
});
const source = {
  id: 1,
  headerMessageId: "123@example.invalid",
  author: "Office <test@example.invalid>",
  subject: "Example",
  read: true,
  folder: folder("school", "inbox"),
};
function fixture() {
  const headers = [
    source,
    ...[
      "archives",
      "important",
      "inbox",
      "inbox",
      "junk",
      "sent",
      "trash",
      "drafts",
    ].map((name, i) => ({
      ...source,
      id: i + 2,
      read: false,
      folder: folder(
        i === 2 ? "outlook" : i === 3 ? "personal" : "school",
        name,
      ),
    })),
  ];
  const writes = [];
  const api = {
    accounts: { list: async () => accounts },
    folders: {
      query: async ({ accountId }) =>
        headers.map((m) => m.folder).filter((f) => f.accountId === accountId),
      getFolderInfo: async () => ({ unreadMessageCount: 1 }),
    },
    messages: {
      get: async (id) => headers.find((m) => m.id === id),
      query: async ({ folderId, unread }) => {
        assert.equal(unread, true);
        const found = headers.filter(
          (m) => !m.read && [folderId].flat().includes(m.folder.id),
        );
        return {
          messages: found.slice(0, 1),
          id: found.length > 1 ? found.slice(1) : null,
        };
      },
      continueList: async (rest) => ({ messages: rest, id: null }),
      update: async (id, patch) => {
        assert.deepEqual(patch, { read: true });
        writes.push(id);
        headers.find((m) => m.id === id).read = true;
      },
    },
  };
  return { headers, api, writes };
}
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

test("on by default, responds to live settings, ignores unrelated updates and background tabs", async () => {
  let prefs = {},
    timer,
    searches = 0;
  const handlers = {};
  const register = (key) => ({
    addListener: (fn) => {
      handlers[key] = fn;
    },
  });
  const browser = {
    storage: {
      local: { get: async (defaults) => ({ ...defaults, ...prefs }) },
      onChanged: register("settings"),
    },
    runtime: { onMessage: register("request") },
    tabs: { onActivated: register("activate") },
    messageDisplay: {
      getDisplayedMessages: async () => [
        { ...source, id: 42, folder: folder("outlook", "inbox") },
        source,
      ],
      onMessageDisplayed: register("open"),
    },
    messages: { onUpdated: register("change") },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../src/background.js"), "utf8"),
    {
      browser,
      loadSettings,
      setTimeout: (fn) => (timer = fn),
      clearTimeout: () => {
        timer = null;
      },
      syncCopies: async (_, msg) => {
        assert.equal(msg.id, source.id);
        searches++;
      },
    },
  );
  handlers.open({ active: true }, source);
  await timer();
  assert.equal(searches, 1);
  prefs.enabled = false;
  handlers.settings({}, "local");
  handlers.open({ active: true }, source);
  await timer();
  assert.equal(searches, 1);
  prefs.enabled = true;
  handlers.settings({}, "local");
  handlers.open({ active: false }, source);
  handlers.change({ id: 42 }, { read: true });
  assert.equal(timer, null);
  handlers.open({ active: true }, source);
  await timer();
  assert.equal(searches, 2);
  assert.equal(await handlers.request("displayedFolder"), source.folder);
  handlers.change(source, { read: true });
  handlers.activate();
  assert.equal(timer, null);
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
