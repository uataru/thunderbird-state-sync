"use strict";

const el = (id) => document.getElementById(id);
el("version").textContent = "v" + browser.runtime.getManifest().version;
const enabled = el("enabled");
const selects = new Map();

async function render() {
  const { enabled: on, modes } = await browser.storage.local.get({
    enabled: false,
    modes: {},
  });
  enabled.checked = on === true;
  for (const [account, select] of selects)
    select.value = modeFor(account, modes);
}

async function save() {
  const modes = Object.fromEntries(
    [...selects].map(([account, select]) => [
      accountKey(account),
      select.value,
    ]),
  );
  try {
    await browser.storage.local.set({ enabled: enabled.checked, modes });
    el("status").textContent = "Settings saved.";
  } catch {
    el("status").textContent = "Could not save settings.";
    await render();
  }
}

async function setup() {
  const accounts = await browser.accounts.list(false);
  for (const account of accounts) {
    if (!["imap", "none", "pop3", "ews"].includes(account.type)) continue;
    const label = document.createElement("label");
    label.className = "row";
    const name = document.createElement("span");
    name.textContent = account.name;
    const select = document.createElement("select");
    select.add(new Option("Off", "off"));
    select.add(new Option("This account only", "own"));
    select.add(new Option("Group", "group"));
    select.addEventListener("change", save);
    selects.set(account, select);
    label.append(name, select);
    el("accounts").append(label);
  }
  await render();
  enabled.disabled = false;
  enabled.addEventListener("change", save);
  browser.storage.onChanged.addListener((_, area) => {
    if (area === "local") render();
  });
}

async function inspect() {
  const folder = await browser.runtime.sendMessage("displayedFolder");
  if (!folder?.id || folder.isVirtual) {
    el("counts").textContent =
      "Open a message, then select State Sync on the toolbar to check its folder.";
    return;
  }
  const account = await browser.accounts.get(folder.accountId, false);
  el("folder").textContent = account.name + " / " + folder.path;
  const { reported, counted, stable } = await unreadCounts(browser, folder);
  const mismatch = stable && counted !== reported;
  el("counts").classList.toggle("warn", mismatch);
  el("counts").textContent = !stable
    ? "The unread count changed during the check."
    : mismatch
      ? `Folder reports ${reported} unread. Local count is ${counted}.`
      : `${counted} unread. The local count matches.`;
}

setup().catch(() => {
  el("status").textContent = "Could not load settings.";
});
inspect().catch(() => {
  el("counts").textContent = "Could not check the unread count.";
});
