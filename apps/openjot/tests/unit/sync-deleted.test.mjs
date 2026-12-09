// The deleted space's one-time notice: Sync stops telling the person once the notice is seen, the Info dot
// follows that seen mark, and a later deletion is told again once the state has left `deleted`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSyncStatus, syncNeedsAttention } from "../../src/lib/sync.ts";
import { syncRunEnabled } from "../../src/lib/syncController.ts";
import {
  SYNC_DELETED_SEEN_KEY,
  clearSyncDeletedSeen,
  markSyncDeletedSeen,
  syncDeletedNoticePending,
  syncDeletedSpaceId,
} from "../../src/lib/syncDeleted.ts";

/** A storage in memory, as localStorage answers. */
function fakeStorage() {
  const kept = new Map();
  return {
    kept,
    getItem: (key) => (kept.has(key) ? kept.get(key) : null),
    setItem: (key, value) => void kept.set(key, String(value)),
    removeItem: (key) => void kept.delete(key),
  };
}

/** A deleted status for the given space, as the adapter reports it. */
function deletedStatus(ledgerSpace = "space-1") {
  return parseSyncStatus({ state: "deleted", ledgerSpace });
}

test("a deleted status parses with its ledger space, and the space id falls back to 1 without one", () => {
  const status = deletedStatus();
  assert.equal(status.state, "deleted");
  assert.equal(status.ledgerSpace, "space-1");
  assert.equal(syncDeletedSpaceId(status), "space-1");
  assert.equal(syncDeletedSpaceId(parseSyncStatus({ state: "deleted" })), "1");
  assert.equal(syncDeletedSpaceId(deletedStatus(null)), "1");
});

test("no run may start for a deleted space, however it was triggered", () => {
  const booted = { booted: true, status: deletedStatus(), recoveryKey: null, busy: false };
  assert.equal(syncRunEnabled(booted), false);
  assert.equal(syncRunEnabled({ ...booted, status: parseSyncStatus({ state: "idle" }) }), true);
});

test("the notice shows the first time, and not after it is marked seen", () => {
  const storage = fakeStorage();
  const status = deletedStatus();
  assert.equal(syncDeletedNoticePending(status, storage), true, "the first time");
  markSyncDeletedSeen(status, storage);
  assert.equal(storage.kept.get(SYNC_DELETED_SEEN_KEY), "space-1");
  assert.equal(syncDeletedNoticePending(status, storage), false, "after it is seen");
  // Another space's deletion is a new notice.
  assert.equal(syncDeletedNoticePending(deletedStatus("space-2"), storage), true);
});

test("without a ledger space the seen mark is kept under 1", () => {
  const storage = fakeStorage();
  const status = deletedStatus(null);
  assert.equal(syncDeletedNoticePending(status, storage), true);
  markSyncDeletedSeen(status, storage);
  assert.equal(storage.kept.get(SYNC_DELETED_SEEN_KEY), "1");
  assert.equal(syncDeletedNoticePending(status, storage), false);
});

test("leaving the deleted state clears the mark on real non-deleted states, not on a transient problem", () => {
  const storage = fakeStorage();
  const status = deletedStatus();
  markSyncDeletedSeen(status, storage);
  assert.equal(syncDeletedNoticePending(status, storage), false);
  // A transient problem (e.g. a failed status read) must not bring the notice or dot back.
  for (const keep of ["problem", "locked", "syncing"]) {
    assert.equal(syncDeletedNoticePending(parseSyncStatus({ state: keep }), storage), false);
    assert.equal(storage.kept.get(SYNC_DELETED_SEEN_KEY), "space-1", `${keep} keeps the mark`);
  }
  assert.equal(syncDeletedNoticePending(status, storage), false, "still seen after transient states");
  for (const clear of ["off", "idle", "held", "needs-setup"]) {
    markSyncDeletedSeen(status, storage);
    assert.equal(syncDeletedNoticePending(parseSyncStatus({ state: clear, ledgerSpace: "space-1" }), storage), false);
    assert.equal(storage.kept.has(SYNC_DELETED_SEEN_KEY), false, `${clear} clears the mark`);
  }
  assert.equal(syncDeletedNoticePending(status, storage), true, "a new deletion tells again");
  clearSyncDeletedSeen(storage);
  assert.equal(storage.kept.has(SYNC_DELETED_SEEN_KEY), false);
});

test("marking a status that is not deleted seen keeps nothing", () => {
  const storage = fakeStorage();
  markSyncDeletedSeen(parseSyncStatus({ state: "idle" }), storage);
  assert.equal(storage.kept.size, 0);
});

test("the Info dot follows the seen mark: shown until seen, then gone", () => {
  const storage = fakeStorage();
  const status = deletedStatus();
  assert.equal(syncNeedsAttention(status, false, syncDeletedNoticePending(status, storage)), true);
  assert.equal(syncNeedsAttention(status, false, true), true, "an unseen notice needs attention");
  assert.equal(syncNeedsAttention(status, false, false), false, "a seen notice does not");
  markSyncDeletedSeen(status, storage);
  assert.equal(syncNeedsAttention(status, false, syncDeletedNoticePending(status, storage)), false);
  // With nowhere to keep the mark (plain Node), a deleted space still needs attention.
  assert.equal(syncNeedsAttention(status, false), true);
});
