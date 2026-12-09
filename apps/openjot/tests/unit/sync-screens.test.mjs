// The pure rules the Sync screens add (docs/sync-screens.md): which state a screen shows, the
// Info row's line and the Info dot, the banner's variant, the status line's time, the recovery
// key's groups, the held totals, the step a failure lands on, and the words the screens read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../../src/lib/i18n.ts";
import {
  addFailureStep,
  heldTotals,
  lastRunLabel,
  recoveryGroups,
  shownState,
  syncIsOnHere,
  syncNeedsAttention,
  syncRowKey,
  turnOnFailureStep,
} from "../../src/lib/sync.ts";

/** A status with the given fields over the defaults of an off status. */
function status(fields) {
  return {
    state: "off",
    ledgerSpace: null,
    problem: null,
    reason: null,
    held: [],
    waiting: 0,
    quarantined: 0,
    reviewFlags: 0,
    lastRunAt: null,
    relayHost: null,
    notice: null,
    warnings: [],
    applied: 0,
    ...fields,
  };
}

const KEY = "7K3M-9QXD-T4HB-2NWV-H8RC-M5PA-0ZGE-Y6SF-B1KT-C3VN-R7JQ-4DXM-W9EH-G2AP";

test("a call in flight shows the syncing screen, whatever the state was before it", () => {
  assert.equal(shownState(status({ state: "idle" }), true), "syncing");
  assert.equal(shownState(status({ state: "held" }), true), "syncing");
  assert.equal(shownState(status({ state: "held" }), false), "held");
});

test("the Info row says what the person needs first, then the state", () => {
  assert.equal(syncRowKey(status({ state: "idle" }), false, true), "syncRowFinish");
  assert.equal(syncRowKey(status({ state: "off" }), false, false), "syncRowOff");
  assert.equal(syncRowKey(status({ state: "held" }), false, false), "syncRowAttention");
  assert.equal(syncRowKey(status({ state: "needs-setup" }), false, false), "syncRowAttention");
  assert.equal(syncRowKey(status({ state: "problem", problem: "relay-unreachable" }), false, false), "syncRowProblem");
  assert.equal(syncRowKey(status({ state: "deleted" }), false, false), "syncRowProblem");
  assert.equal(syncRowKey(status({ state: "locked" }), false, false), "syncRowProblem");
  assert.equal(syncRowKey(status({ state: "idle" }), true, false), "syncRowSyncing");
  assert.equal(syncRowKey(status({ state: "idle" }), false, false), "syncRowOn");
});

test("the Info button wears its dot for a hold, a restored phone, a real problem or an unconfirmed key", () => {
  assert.equal(syncNeedsAttention(status({ state: "off" }), false), false);
  assert.equal(syncNeedsAttention(status({ state: "idle" }), true), true);
  assert.equal(syncNeedsAttention(status({ state: "held" }), false), true);
  assert.equal(syncNeedsAttention(status({ state: "needs-setup" }), false), true);
  assert.equal(syncNeedsAttention(status({ state: "problem", problem: "relay-unreachable" }), false), false);
  assert.equal(syncNeedsAttention(status({ state: "problem", problem: "store-failed" }), false), true);
  assert.equal(syncNeedsAttention(status({ state: "deleted" }), false, true), true, "a deleted notice not yet seen");
  assert.equal(syncNeedsAttention(status({ state: "deleted" }), false, false), false, "a deleted notice already seen");
});

test("the other-phones banner says Sync is on here for the states a phone that runs Sync is in", () => {
  for (const state of ["locked", "idle", "syncing", "held", "problem", "deleted"]) {
    assert.equal(syncIsOnHere(status({ state })), true, state);
  }
  assert.equal(syncIsOnHere(status({ state: "off" })), false);
  assert.equal(syncIsOnHere(status({ state: "needs-setup" })), false);
});

test("the status line gives the time today, the day and time before, and the host after a dot", () => {
  const now = new Date(2026, 2, 18, 12, 0).getTime();
  const today = new Date(2026, 2, 18, 11, 58).getTime();
  const earlier = new Date(2026, 2, 17, 9, 5).getTime();
  assert.equal(lastRunLabel(today, now, "en", null), "Last synced 11:58");
  assert.equal(lastRunLabel(today, now, "en", "sync.example.com"), "Last synced 11:58 · sync.example.com");
  assert.equal(lastRunLabel(earlier, now, "en", null), "Last synced Mar 17 09:05");
  assert.equal(lastRunLabel(null, now, "en", null), "Not synced yet");
  assert.equal(lastRunLabel(null, now, "en", "sync.example.com"), "Not synced yet · sync.example.com");
  assert.ok(lastRunLabel(today, now, "th", null).includes("11:58"));
});

test("the recovery key is cut into its fourteen groups, dashes or not", () => {
  const groups = recoveryGroups(KEY);
  assert.equal(groups.length, 14);
  assert.equal(groups[0], "7K3M");
  assert.equal(groups[13], "G2AP");
  assert.deepEqual(recoveryGroups(KEY.replaceAll("-", "")), groups);
  assert.deepEqual(recoveryGroups(`  7K3M  9QXD\n${KEY.slice(10).replaceAll("-", " ")}`), groups);
});

test("the held totals add every author, and a change is what is not a delete", () => {
  assert.deepEqual(heldTotals([]), { deleted: 0, changed: 0 });
  assert.deepEqual(heldTotals([{ author: "local", count: 52, deleted: 40 }]), { deleted: 40, changed: 12 });
  assert.deepEqual(
    heldTotals([
      { author: "a", count: 3, deleted: 1 },
      { author: "b", count: 2, deleted: 2 },
    ]),
    { deleted: 3, changed: 2 },
  );
  // A malformed entry with more deletes than changes never counts a negative number of changes.
  assert.deepEqual(heldTotals([{ author: "a", count: 1, deleted: 4 }]), { deleted: 4, changed: 0 });
});

test("a failed turn-on lands on the server step, the password step, or the Off screen when the keys did not save", () => {
  for (const code of ["relay-unreachable", "relay-unauthorized", "relay-bad-reply", "bad-relay-url"]) {
    assert.equal(turnOnFailureStep(code), "server", code);
    assert.equal(addFailureStep(code), "server", code);
  }
  assert.equal(turnOnFailureStep("keys-not-saved"), "off");
  assert.equal(turnOnFailureStep("password-weak"), "password");
  assert.equal(turnOnFailureStep("account-has-sync"), "password");
  assert.equal(turnOnFailureStep("unknown"), "password");
  assert.equal(addFailureStep("password-wrong"), "unlock");
  assert.equal(addFailureStep("keys-not-saved"), "unlock");
});

test("the words the new screens read exist in both languages, and say what the fix is", () => {
  const en = t("en", "syncUrlNeedsHttps");
  const th = t("th", "syncUrlNeedsHttps");
  assert.ok(en.includes("http://192.168.1.5:8787"), en);
  assert.ok(en.includes("https://"), en);
  assert.ok(th.includes("http://192.168.1.5:8787"), th);
  assert.ok(th.includes("https://"), th);
  assert.equal(t("en", "syncRecoveryReplaces"), "If you set up Sync before, this key replaces the old one.");
  assert.notEqual(t("th", "syncRecoveryReplaces"), "");
  assert.equal(t("en", "accountOtherPhonesSync").includes("Sync is on here"), true);
  assert.equal(t("en", "accountSetUpSync"), "Set up Sync");
  assert.equal(t("en", "accountOpenSync"), "Open Sync");
  assert.notEqual(t("th", "accountOtherPhonesSyncOne"), "");
});
