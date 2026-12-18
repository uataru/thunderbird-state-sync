const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const {
  syncCopies,
  reconcileUnread,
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
    { ...source },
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
      query: async ({ folderId, unread, headerMessageId }) => {
        const found = headers.filter(
          (m) =>
            (!headerMessageId || m.headerMessageId === headerMessageId) &&
            !m.read === unread &&
            [folderId].flat().includes(m.folder.id),
        );
        return {
          messages: found.slice(0, 1),
          id: found.length > 1 ? found.slice(1) : null,
        };
      },
      abortList: async () => {},
      continueList: async (rest) => ({ messages: rest, id: null }),
      update: async (id, patch) => {
        assert.equal(typeof patch.read, "boolean");
        writes.push(patch.read ? id : -id);
        headers.find((m) => m.id === id).read = patch.read;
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

function background() {
  const { api, headers, writes } = fixture();
  const handlers = {};
  const register = (key) => ({
    addListener(fn) {
      handlers[key] = fn;
    },
  });
  let prefs = { modes: group };
  const timers = new Map();
  const browser = Object.assign(api, {
    storage: {
      local: { get: async (defaults) => ({ ...defaults, ...prefs }) },
      onChanged: register("settings"),
    },
    runtime: { onMessage: register("request") },
    tabs: { onActivated: register("activate") },
    messageDisplay: {
      getDisplayedMessages: async () => [headers[3], headers[0]],
      onMessageDisplayed: register("open"),
    },
  });
  const update = api.messages.update;
  api.messages.onUpdated = register("change");
  api.messages.onNewMailReceived = register("mail");
  api.messages.update = async (id, patch) => {
    await update(id, patch);
    handlers.change(headers[id - 1], patch);
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../src/background.js"), "utf8"),
    {
      browser,
      ...require("../src/core"),
      setTimeout(fn, delay) {
        timers.set(fn, delay);
        return fn;
      },
      clearTimeout(fn) {
        timers.delete(fn);
      },
      console: { warn: (message) => assert.fail(message) },
    },
  );
  async function flush() {
    for (let i = 0; timers.size; i++) {
      assert.ok(i < 10, "background checks did not settle");
      const [fn] = [...timers].sort((a, b) => a[1] - b[1])[0];
      timers.delete(fn);
      await fn();
    }
  }
  function change(index, read) {
    headers[index].read = read;
    handlers.change(headers[index], { read });
  }
  function enable(enabled) {
    prefs.enabled = enabled;
    handlers.settings({}, "local");
  }
  return { headers, writes, flush, mark: change, enable, ...handlers };
}

test("open beats startup and own echoes, later remote unread wins, reopen reads all", async () => {
  const b = background();
  b.open({ active: true }, b.headers[0]);
  await b.flush();
  assert.deepEqual(b.writes, [2, 3, 4]);
  assert.equal(await b.request("displayedFolder"), source.folder);
  b.mark(3, false);
  await b.flush();
  assert.deepEqual(b.writes, [2, 3, 4, -1, -2, -3]);
  b.mark(0, true);
  b.open({ active: true }, b.headers[0]);
  await b.flush();
  assert.deepEqual(b.writes.slice(6), [2, 3, 4]);
});

test("delayed automatic read, manual unread and late new mail", async () => {
  const b = background();
  b.headers[0].read = false;
  b.open({ active: true }, b.headers[0]);
  await b.flush();
  b.mark(0, true);
  await b.flush();
  assert.deepEqual(b.writes, [2, 3, 4]);
  b.mark(0, false);
  await b.flush();
  assert.deepEqual(b.writes.slice(3), [-2, -3, -4]);
  for (const msg of b.headers) msg.read = true;
  b.headers[3].read = false;
  await b.mail(b.headers[3].folder, { messages: [], id: [b.headers[3]] });
  await b.flush();
  assert.deepEqual(b.writes.slice(6), [-1, -2, -3]);
});

test("opt-out, inactive tabs, unrelated updates, tab switch and live settings", async () => {
  const b = background();
  b.enable(false);
  b.open({ active: true }, b.headers[0]);
  await b.flush();
  assert.deepEqual(b.writes, []);
  b.enable(true);
  await b.flush();
  assert.deepEqual(b.writes, [-1]);
  b.headers[0].read = true;
  b.open({ active: false }, b.headers[0]);
  b.change({ id: 42 }, { flagged: true });
  b.open({ active: true }, b.headers[0]);
  b.activate();
  await b.flush();
  assert.deepEqual(b.writes, [-1]);
});

test("remote read while another copy stays unread is not an open", async () => {
  const b = background();
  await b.flush();
  b.mark(3, true);
  await b.flush();
  assert.deepEqual(b.writes, [-1, -4]);
});

test("marking unread during the open delay cancels read priority", async () => {
  const b = background();
  b.headers[1].read = true;
  b.open({ active: true }, b.headers[0]);
  b.mark(0, false);
  await b.flush();
  assert.deepEqual(b.writes, [-2]);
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
