"use strict";

// React only to the active, displayed message. IMAP flag churn, bulk changes
// and our own writes to other messages must never fan out into new searches.
let revision = 0;
let timer;
let displayedId;
let settings;

function reloadSettings() {
  revision++;
  clearTimeout(timer);
  settings = browser.storage.local.get({ enabled: false, modes: {} });
}
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local") reloadSettings();
});
reloadSettings();

// Thunderbird can report every child of a collapsed thread as selected.
// Only the message actually rendered by the reader can initiate a write.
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

function schedule(id) {
  clearTimeout(timer);
  const started = ++revision;
  const cancelled = () => revision !== started;
  timer = setTimeout(async () => {
    try {
      const { enabled, modes } = await settings;
      if (enabled !== true || cancelled()) return;
      const msg = await currentMessage();
      if (msg?.id !== id || cancelled()) return;
      await syncCopies(browser, msg, modes, cancelled);
    } catch {
      console.warn("State Sync: could not check the displayed message.");
    }
  }, 180);
}

browser.messageDisplay.onMessageDisplayed.addListener((tab, msg) => {
  if (!tab.active) return;
  displayedId = msg.id;
  schedule(msg.id);
});
browser.messages.onUpdated.addListener((msg, changes) => {
  if (msg.id === displayedId && typeof changes.read === "boolean")
    schedule(msg.id);
});
browser.tabs.onActivated.addListener(() => {
  displayedId = undefined;
  clearTimeout(timer);
  revision++;
});
