const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { fixture, group, source } = require("./fixtures.cjs");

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
