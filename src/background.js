"use strict";

let revision = 0;
let timer;
let displayedId;
let waitingForRead = false;
let settings;
let opening;
const pending = new Map();
let backgroundTimer;
let scanning = false;
let fullScan;

function reloadSettings() {
  revision++;
  clearTimeout(timer);
  opening = undefined;
  clearTimeout(backgroundTimer);
  pending.clear();
  settings = loadSettings(browser);
  fullScan = true;
  scheduleBackground(3000);
}
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local") reloadSettings();
});
reloadSettings();

// Thunderbird can report every child of a collapsed thread as selected.
// Only the message actually rendered by the reader can initiate a read.
async function currentMessage() {
  const messages = await browser.messageDisplay.getDisplayedMessages();
  return messages.find((msg) => msg.id === displayedId);
}

browser.runtime.onMessage.addListener((request) => {
  if (request === "displayedFolder") {
    return currentMessage().then((msg) => msg?.folder ?? null);
  }
  return undefined;
});

function scheduleOpen(msg) {
  clearTimeout(timer);
  const started = ++revision;
  const cancelled = () => revision !== started;
  opening = mailKey(msg);
  timer = setTimeout(async () => {
    try {
      const { enabled, modes } = await settings;
      if (enabled !== true || cancelled()) return;
      const current = await currentMessage();
      if (current?.id !== msg.id || cancelled()) return;
      await syncCopies(browser, current, modes, cancelled);
    } catch {
      console.warn("State Sync: could not check the displayed message.");
    } finally {
      if (!cancelled()) opening = undefined;
    }
  }, 180);
}

// Wait for bursts of IMAP flag changes to settle. Run at most one background
// search at a time and keep new events for the next batch.
function scheduleBackground(delay = 1500) {
  clearTimeout(backgroundTimer);
  backgroundTimer = setTimeout(async () => {
    if (scanning) return;
    if (opening !== undefined) {
      scheduleBackground();
      return;
    }
    scanning = true;
    const snapshot = settings;
    const cancelled = () => snapshot !== settings;
    try {
      const { enabled, modes } = await snapshot;
      if (cancelled()) return;
      const batch = fullScan ? null : [...pending.values()];
      fullScan = false;
      pending.clear();
      if (enabled !== true) return;
      await reconcileUnread(browser, modes, batch, cancelled, (msg) => {
        if (opening !== mailKey(msg)) return false;
        // An open during the scan gets priority. Recheck after it settles.
        pending.set(msg.id, msg);
        return true;
      });
    } catch {
      console.warn("State Sync: could not check for unread copies.");
    } finally {
      scanning = false;
      if (pending.size || fullScan) scheduleBackground();
    }
  }, delay);
}

function queue(msg) {
  if (!validMessage(msg)) return;
  pending.set(msg.id, msg);
  scheduleBackground();
}

browser.messageDisplay.onMessageDisplayed.addListener((tab, msg) => {
  if (!tab.active) return;
  displayedId = msg.id;
  waitingForRead = msg.read === false;
  scheduleOpen(msg);
});
browser.messages.onUpdated.addListener((msg, changes) => {
  if (typeof changes.read !== "boolean" || ownUpdate(msg.id, changes.read))
    return;
  if (msg.id === displayedId && changes.read && waitingForRead) {
    waitingForRead = false;
    scheduleOpen(msg);
    return;
  }
  if (msg.id === displayedId && !changes.read) {
    waitingForRead = false;
    // A user can mark the open message unread during the debounce or search.
    clearTimeout(timer);
    revision++;
    opening = undefined;
  }
  queue(msg);
});
browser.messages.onNewMailReceived.addListener(async (folder, page) => {
  try {
    for await (const msg of messagePages(browser, page)) queue(msg);
  } catch {
    console.warn("State Sync: could not check incoming messages.");
  }
}, true);
browser.tabs.onActivated.addListener(() => {
  displayedId = undefined;
  opening = undefined;
  clearTimeout(timer);
  revision++;
});
