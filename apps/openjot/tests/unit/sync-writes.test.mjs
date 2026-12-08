// Which commands are local writes, and that api.ts raises the local-write event after a write
// succeeds and not otherwise.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isLocalWrite, LOCAL_WRITE_EVENT } from "../../src/lib/syncWrites.ts";

// api.ts reads `window` when a command finishes, so the fake is in place before it loads.
const dispatched = [];
globalThis.window = {
  dispatchEvent: (event) => dispatched.push(event.type),
  __TAURI_INTERNALS__: {
    invoke: async (command, args) => {
      if (args?.id === "boom") throw "store-failed";
      return { command };
    },
  },
};

const { api } = await import("../../src/lib/api.ts");

test("the local-write event has the name the Sync runner listens for", () => {
  assert.equal(LOCAL_WRITE_EVENT, "openjot:local-write");
});

test("saving or deleting records, and changing settings, are local writes", () => {
  for (const command of [
    "save_record",
    "delete_record",
    "update_settings",
    "create_pocket",
    "reconcile_balance",
    "import_slip_candidates",
    "slip_reread_apply",
  ]) {
    assert.equal(isLocalWrite(command), true, command);
  }
});

test("reads and Sync's own commands are not local writes, so get_home_data and sync_now do not run Sync", () => {
  for (const command of [
    "get_home_data",
    "get_settings",
    "list_people",
    "export_backup_json",
    "suggest_categories",
    "sync_now",
    "sync_status",
  ]) {
    assert.equal(isLocalWrite(command), false, command);
  }
});

test("the commands that are named like writes but change nothing synced are not local writes", () => {
  for (const command of [
    "donation_candidates",
    "donation_image",
    "intake_receipts",
    "intake_receipts_status",
    "delete_intake_receipt",
    "send_donation",
    "send_feedback",
    "price_feed_instruments",
    "reconcile_guess",
    "search_records",
    "photo_paths_in_use",
    "slip_feedback_prompt",
    "slip_reread_preview",
    "remember_scanned_media",
    "remember_scanned_months",
  ]) {
    assert.equal(isLocalWrite(command), false, command);
  }
});

test("a command that is not listed yet counts as a write", () => {
  assert.equal(isLocalWrite("some_new_command"), true);
});

test("a successful write raises the local-write event, and a read or a failed write does not", async () => {
  dispatched.length = 0;
  await api.saveRecord({ kind: "spending" });
  assert.deepEqual(dispatched, [LOCAL_WRITE_EVENT]);

  dispatched.length = 0;
  await api.getHomeData(0);
  await api.syncNow();
  assert.deepEqual(dispatched, []);

  dispatched.length = 0;
  await assert.rejects(api.deleteRecord("boom"), (error) => error === "store-failed");
  assert.deepEqual(dispatched, []);
});
