const assert = require("node:assert/strict");
const { accountKey } = require("../src/core");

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
  // Positive IDs record reads, negative IDs record changes to unread.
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

module.exports = { accounts, group, own, folder, source, fixture };
