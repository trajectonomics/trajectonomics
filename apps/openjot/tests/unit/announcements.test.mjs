import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANNOUNCEMENT_STORAGE_KEY,
  emptyAnnouncementStore,
  homeAnnouncements,
  markInviteDone,
  readAnnouncementStore,
  writeAnnouncementStore,
} from "../../src/lib/announcements.ts";

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    dump: () => Object.fromEntries(map),
  };
}

const throwing = {
  getItem() {
    throw new Error("blocked");
  },
  setItem() {
    throw new Error("blocked");
  },
};

function input(over = {}) {
  return {
    onboarding: false,
    update: false,
    whatsNew: false,
    feedback: false,
    store: emptyAnnouncementStore(),
    hasDebts: false,
    widgetPlaced: false,
    reminderOn: false,
    phone: true,
    ...over,
  };
}

test("the welcome tour shows no announcements", () => {
  assert.deepEqual(
    homeAnnouncements(input({ onboarding: true, whatsNew: true, feedback: true })),
    [],
  );
});

test("the order is what's new, then the invitations, then feedback", () => {
  assert.deepEqual(homeAnnouncements(input()), ["wallet", "debts", "widget", "reminder"]);
  assert.deepEqual(homeAnnouncements(input({ whatsNew: true })), [
    "whats-new",
    "wallet",
    "debts",
    "widget",
  ]);
  assert.deepEqual(homeAnnouncements(input({ feedback: true })), [
    "wallet",
    "debts",
    "widget",
    "feedback",
  ]);
});

test("a Play update is the first card and is never trimmed for room", () => {
  assert.deepEqual(homeAnnouncements(input({ update: true })), ["update", "wallet", "debts", "widget"]);
  assert.deepEqual(homeAnnouncements(input({ update: true, whatsNew: true, feedback: true })), [
    "update",
    "whats-new",
    "wallet",
    "feedback",
  ]);
});

test("a Play update is absent during the welcome tour", () => {
  assert.deepEqual(homeAnnouncements(input({ onboarding: true, update: true })), []);
});

test("a finished invitation, an existing debt, a placed widget, a reminder and a browser each drop their card", () => {
  const done = markInviteDone(emptyAnnouncementStore(), "wallet");
  assert.deepEqual(homeAnnouncements(input({ store: done })), ["debts", "widget", "reminder"]);
  assert.deepEqual(homeAnnouncements(input({ hasDebts: true })), ["wallet", "widget", "reminder"]);
  assert.deepEqual(homeAnnouncements(input({ widgetPlaced: true })), ["wallet", "debts", "reminder"]);
  assert.deepEqual(homeAnnouncements(input({ reminderOn: true })), ["wallet", "debts", "widget"]);
  assert.deepEqual(homeAnnouncements(input({ phone: false })), ["wallet", "debts"]);
});

test("the cap trims invitations from the end and keeps what's new and feedback", () => {
  assert.deepEqual(homeAnnouncements(input({ whatsNew: true, feedback: true })), [
    "whats-new",
    "wallet",
    "debts",
    "feedback",
  ]);
});

test("markInviteDone returns the same object when the invitation is already done", () => {
  const once = markInviteDone(emptyAnnouncementStore(), "debts");
  assert.notEqual(once, emptyAnnouncementStore());
  assert.equal(markInviteDone(once, "debts"), once);
  assert.deepEqual(once.done, { debts: true });
});

test("a read tolerates bad JSON, a wrong shape and a throwing storage", () => {
  assert.deepEqual(readAnnouncementStore(memory({ [ANNOUNCEMENT_STORAGE_KEY]: "not json" })), {
    done: {},
  });
  for (const raw of ["null", "[]", "42", "{}", '{"done":null}', '{"done":[]}', '{"done":"wallet"}']) {
    assert.deepEqual(
      readAnnouncementStore(memory({ [ANNOUNCEMENT_STORAGE_KEY]: raw })),
      { done: {} },
      raw,
    );
  }
  assert.deepEqual(
    readAnnouncementStore(
      memory({
        [ANNOUNCEMENT_STORAGE_KEY]: JSON.stringify({
          done: { wallet: true, nope: true, debts: "yes", widget: true },
        }),
      }),
    ),
    { done: { wallet: true, widget: true } },
  );
  assert.deepEqual(readAnnouncementStore(throwing), { done: {} });
  assert.deepEqual(readAnnouncementStore(null), { done: {} });
  assert.deepEqual(readAnnouncementStore(undefined), { done: {} });
});

test("a write then a read round-trips, and a blocked write does not throw", () => {
  const saved = memory();
  const store = markInviteDone(markInviteDone(emptyAnnouncementStore(), "wallet"), "reminder");
  writeAnnouncementStore(saved, store);
  assert.deepEqual(readAnnouncementStore(saved), { done: { wallet: true, reminder: true } });
  assert.equal(saved.dump()[ANNOUNCEMENT_STORAGE_KEY].includes("nope"), false);
  assert.doesNotThrow(() => writeAnnouncementStore(throwing, store));
  assert.doesNotThrow(() => writeAnnouncementStore(null, store));
});
