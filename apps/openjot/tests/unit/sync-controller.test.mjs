// The Sync controller with a fake adapter, Keystore and runner: the boot rules, the order of the
// saves and the turn-off, what a failure leaves in the store, and the bridge's safe wrappers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { get } from "svelte/store";
import { offStatus, problemStatus } from "../../src/lib/sync.ts";
import {
  createSyncController,
  keystoreOf,
  syncRunEnabled,
  windowKeystore,
} from "../../src/lib/syncController.ts";

/** A status in the given state, with the given fields set. */
function statusOf(state, fields = {}) {
  return { ...offStatus(), state, ...fields };
}

/** The names of the calls in a trace, in order. */
const names = (trace) => trace.map((entry) => entry.name);

/** The arguments of the first call with this name. */
const argsOf = (trace, name) => trace.find((entry) => entry.name === name).args;

/** Lets the pending promises settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * The adapter the controller calls. `replies` answers each command (a function gets the call's
 * arguments); `fails` names the fixed code each command rejects with. Every call goes into `trace`.
 */
function fakeApi(trace, { replies = {}, fails = {} } = {}) {
  const call = (name) => async (...args) => {
    trace.push({ name, args });
    if (name in fails) throw fails[name];
    const reply = replies[name];
    return typeof reply === "function" ? reply(...args) : reply;
  };
  return {
    syncStatus: call("syncStatus"),
    syncTurnOn: call("syncTurnOn"),
    syncAddPhone: call("syncAddPhone"),
    syncUnlock: call("syncUnlock"),
    syncNow: call("syncNow"),
    syncDecideHold: call("syncDecideHold"),
    syncTurnOff: call("syncTurnOff"),
  };
}

/** The Keystore the controller calls. Its loads answer `loads`; each other call answers its flag. */
function fakeKeystore(
  trace,
  { loads = { state: "none" }, save = true, forget = true, clear = true } = {},
) {
  return {
    save: (blob, recoveryKey) => {
      trace.push({ name: "keystore.save", args: [blob, recoveryKey] });
      return save;
    },
    load: () => {
      trace.push({ name: "keystore.load", args: [] });
      return loads;
    },
    forgetRecovery: () => {
      trace.push({ name: "keystore.forget", args: [] });
      return forget;
    },
    clear: () => {
      trace.push({ name: "keystore.clear", args: [] });
      return clear;
    },
  };
}

/** The runner the controller starts runs through. */
function fakeRunner(trace) {
  return {
    now: (manual) => {
      trace.push({ name: "runner.now", args: [manual] });
    },
  };
}

/** A controller over the fakes above, with one shared trace of every call in the order it happened. */
function build({ replies, fails, loads, save, forget, clear, onApplied } = {}) {
  const trace = [];
  const controller = createSyncController({
    api: fakeApi(trace, { replies, fails }),
    keystore: fakeKeystore(trace, { loads, save, forget, clear }),
    runner: fakeRunner(trace),
    onApplied,
  });
  return { controller, trace };
}

const TURN_ON = {
  relayUrl: "http://10.0.2.2:8787",
  token: "server-token",
  password: "correct horse battery",
};

test("boot with Sync off clears the keys the Keystore still holds, and unlocks nothing", async () => {
  const { controller, trace } = build({
    replies: { syncStatus: statusOf("off") },
    loads: { state: "ok", blob: "b1", recoveryKey: "7K3M-9QXD" },
  });
  await controller.boot();
  assert.deepEqual(names(trace), ["keystore.load", "syncStatus", "keystore.clear"]);
  const state = get(controller);
  assert.equal(state.booted, true);
  assert.equal(state.recoveryKey, null);
  assert.equal(state.status.state, "off");
  assert.equal(state.busy, false);
});

test("boot with Sync off clears an unreadable Keystore, and leaves an empty one or an error alone", async () => {
  const unreadable = build({
    replies: { syncStatus: statusOf("off") },
    loads: { state: "unreadable" },
  });
  await unreadable.controller.boot();
  assert.deepEqual(names(unreadable.trace), ["keystore.load", "syncStatus", "keystore.clear"]);

  for (const loads of [{ state: "none" }, { state: "error" }]) {
    const quiet = build({ replies: { syncStatus: statusOf("off") }, loads });
    await quiet.controller.boot();
    assert.deepEqual(names(quiet.trace), ["keystore.load", "syncStatus"], loads.state);
  }
});

test("boot with a locked adapter unlocks it with the saved blob, and shows the recovery key still to confirm", async () => {
  const { controller, trace } = build({
    replies: { syncStatus: statusOf("locked"), syncUnlock: statusOf("idle") },
    loads: { state: "ok", blob: "b1", recoveryKey: "7K3M-9QXD" },
  });
  await controller.boot();
  assert.deepEqual(argsOf(trace, "syncUnlock"), ["b1"]);
  const state = get(controller);
  assert.equal(state.status.state, "idle");
  assert.equal(state.recoveryKey, "7K3M-9QXD");
  assert.equal(state.booted, true);
});

test("boot unlocks a locked adapter with the empty string when the Keystore holds no blob or cannot read it", async () => {
  for (const loads of [{ state: "none" }, { state: "unreadable" }]) {
    const { controller, trace } = build({
      replies: { syncStatus: statusOf("locked"), syncUnlock: statusOf("idle") },
      loads,
    });
    await controller.boot();
    assert.deepEqual(argsOf(trace, "syncUnlock"), [""], loads.state);
    assert.equal(get(controller).recoveryKey, null);
  }
});

test("boot with a Keystore that fails to answer leaves the adapter locked, and calls no unlock", async () => {
  const { controller, trace } = build({
    replies: { syncStatus: statusOf("locked") },
    loads: { state: "error" },
  });
  await controller.boot();
  assert.deepEqual(names(trace), ["keystore.load", "syncStatus"]);
  assert.equal(get(controller).status.state, "locked");
  assert.equal(get(controller).booted, true);
});

test("boot whose status read is rejected leaves a problem with that code, and boot is done", async () => {
  const { controller, trace } = build({ fails: { syncStatus: "relay-unreachable" } });
  await controller.boot();
  assert.deepEqual(get(controller).status, problemStatus("relay-unreachable"));
  assert.equal(get(controller).booted, true);
  assert.deepEqual(names(trace), ["keystore.load", "syncStatus"]);
});

test("boot whose unlock is rejected leaves a problem with that code", async () => {
  const { controller } = build({
    replies: { syncStatus: statusOf("locked") },
    fails: { syncUnlock: "keys-corrupt" },
  });
  await controller.boot();
  assert.deepEqual(get(controller).status, problemStatus("keys-corrupt"));
});

test("boot reads a status that is not a status as a problem with bad-status", async () => {
  const { controller } = build({ replies: { syncStatus: { state: "mystery" } } });
  await controller.boot();
  assert.deepEqual(get(controller).status, problemStatus("bad-status"));
});

test("turn on keeps the blob before the recovery key appears on the check step", async () => {
  const trace = [];
  const seenAtSave = [];
  let controller;
  const keystore = {
    save: (blob, recoveryKey) => {
      seenAtSave.push(get(controller).recoveryKey);
      trace.push({ name: "keystore.save", args: [blob, recoveryKey] });
      return true;
    },
    load: () => ({ state: "none" }),
    forgetRecovery: () => true,
    clear: () => true,
  };
  controller = createSyncController({
    api: fakeApi(trace, {
      replies: {
        syncTurnOn: { recoveryKey: "7K3M-9QXD", keystoreBlob: "b1" },
        syncStatus: statusOf("idle"),
      },
    }),
    keystore,
    runner: fakeRunner(trace),
  });
  assert.deepEqual(await controller.turnOn(TURN_ON), { ok: true });
  assert.deepEqual(seenAtSave, [null], "the recovery key was not on the check step when the blob was saved");
  assert.deepEqual(argsOf(trace, "keystore.save"), ["b1", "7K3M-9QXD"]);
  assert.equal(get(controller).recoveryKey, "7K3M-9QXD");
  assert.equal(get(controller).status.state, "idle");
  assert.deepEqual(argsOf(trace, "syncTurnOn")[0], TURN_ON);
  assert.equal(
    names(trace).includes("runner.now"),
    false,
    "no run starts before the recovery key is confirmed",
  );
});

test("turn on that cannot keep its keys turns Sync off and fails with keys-not-saved", async () => {
  const { controller, trace } = build({
    replies: {
      syncTurnOn: { recoveryKey: "7K3M-9QXD", keystoreBlob: "b1" },
      syncTurnOff: statusOf("off"),
    },
    save: false,
  });
  assert.deepEqual(await controller.turnOn(TURN_ON), { ok: false, code: "keys-not-saved" });
  assert.deepEqual(names(trace), ["syncTurnOn", "keystore.save", "syncTurnOff"]);
  assert.equal(get(controller).recoveryKey, null);
  assert.equal(get(controller).status.state, "off");
});

test("a failed seal whose turn-off also fails locks Sync with keys-not-saved, so no run may start", async () => {
  const turnOn = build({
    replies: { syncTurnOn: { recoveryKey: "7K3M-9QXD", keystoreBlob: "b1" } },
    fails: { syncTurnOff: "relay-unreachable" },
    save: false,
  });
  assert.deepEqual(await turnOn.controller.turnOn(TURN_ON), { ok: false, code: "keys-not-saved" });
  assert.deepEqual(names(turnOn.trace), ["syncTurnOn", "keystore.save", "syncTurnOff"]);
  const afterTurnOn = get(turnOn.controller);
  assert.equal(afterTurnOn.status.state, "locked");
  assert.equal(afterTurnOn.status.problem, "keys-not-saved");
  assert.equal(afterTurnOn.recoveryKey, null);
  assert.equal(syncRunEnabled(afterTurnOn), false);
  // Turn off failing again keeps it locked: a problem state could run.
  assert.deepEqual(await turnOn.controller.turnOff(), { ok: false, code: "relay-unreachable" });
  assert.equal(get(turnOn.controller).status.state, "locked");
  assert.equal(syncRunEnabled(get(turnOn.controller)), false);

  const add = build({
    replies: { syncAddPhone: { keystoreBlob: "b2" } },
    fails: { syncTurnOff: "relay-unreachable" },
    save: false,
  });
  const result = await add.controller.add({
    relayUrl: TURN_ON.relayUrl,
    token: TURN_ON.token,
    secret: { password: TURN_ON.password },
  });
  assert.deepEqual(result, { ok: false, code: "keys-not-saved" });
  assert.equal(get(add.controller).status.state, "locked");
  assert.equal(names(add.trace).includes("runner.now"), false);
});

test("a failed seal whose turn-off answers anything but off still locks Sync", async () => {
  const turnOn = build({
    replies: {
      syncTurnOn: { recoveryKey: "7K3M-9QXD", keystoreBlob: "b1" },
      syncTurnOff: statusOf("idle"),
    },
    save: false,
  });
  assert.deepEqual(await turnOn.controller.turnOn(TURN_ON), { ok: false, code: "keys-not-saved" });
  const after = get(turnOn.controller);
  assert.equal(after.status.state, "locked");
  assert.equal(after.status.problem, "keys-not-saved");
  assert.equal(syncRunEnabled(after), false);
});

test("a sync run may start only once the store has booted, with no recovery key to confirm and a state that syncs", () => {
  const runnable = ["idle", "syncing", "held", "problem"];
  const states = ["off", "locked", "deleted", "needs-setup", ...runnable];
  for (const state of states) {
    const booted = { booted: true, status: statusOf(state), recoveryKey: null, busy: false };
    assert.equal(syncRunEnabled(booted), runnable.includes(state), `${state} once booted`);
    assert.equal(syncRunEnabled({ ...booted, booted: false }), false, `${state} before boot`);
    assert.equal(
      syncRunEnabled({ ...booted, recoveryKey: "7K3M-9QXD" }),
      false,
      `${state} with a recovery key to confirm`,
    );
  }
});

test("turn on that the relay refuses fails with the adapter's code and keeps no keys", async () => {
  const { controller, trace } = build({ fails: { syncTurnOn: "relay-unauthorized" } });
  assert.deepEqual(await controller.turnOn(TURN_ON), { ok: false, code: "relay-unauthorized" });
  assert.deepEqual(names(trace), ["syncTurnOn"]);
  assert.equal(get(controller).recoveryKey, null);
});

test("add with the sync password sends the password, saves the blob with no recovery key, then runs", async () => {
  const { controller, trace } = build({
    replies: { syncAddPhone: { keystoreBlob: "b2" }, syncStatus: statusOf("idle") },
  });
  const result = await controller.add({
    relayUrl: TURN_ON.relayUrl,
    token: TURN_ON.token,
    secret: { password: TURN_ON.password },
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(argsOf(trace, "syncAddPhone")[0], {
    relayUrl: TURN_ON.relayUrl,
    token: TURN_ON.token,
    password: TURN_ON.password,
    recoveryKey: null,
  });
  assert.deepEqual(argsOf(trace, "keystore.save"), ["b2", ""]);
  assert.deepEqual(names(trace), ["syncAddPhone", "keystore.save", "syncStatus", "runner.now"]);
  assert.deepEqual(argsOf(trace, "runner.now"), [true]);
});

test("add with the recovery key sends the key and no password", async () => {
  const key = "7K3M-9QXD-T4HB-2NWV-H8RC-M5PA-0ZGE-Y6SF-B1KT-C3VN-R7JQ-4DXM-W9EH-G2AP";
  const { controller, trace } = build({
    replies: { syncAddPhone: { keystoreBlob: "b2" }, syncStatus: statusOf("idle") },
  });
  await controller.add({ relayUrl: TURN_ON.relayUrl, token: null, secret: { recoveryKey: key } });
  assert.deepEqual(argsOf(trace, "syncAddPhone")[0], {
    relayUrl: TURN_ON.relayUrl,
    token: null,
    password: null,
    recoveryKey: key,
  });
});

test("add that cannot keep its keys turns Sync off and does not run", async () => {
  const { controller, trace } = build({
    replies: { syncAddPhone: { keystoreBlob: "b2" }, syncTurnOff: statusOf("off") },
    save: false,
  });
  const result = await controller.add({
    relayUrl: TURN_ON.relayUrl,
    token: TURN_ON.token,
    secret: { password: TURN_ON.password },
  });
  assert.deepEqual(result, { ok: false, code: "keys-not-saved" });
  assert.deepEqual(names(trace), ["syncAddPhone", "keystore.save", "syncTurnOff"]);
});

test("add that the adapter refuses fails with its code and touches no keys", async () => {
  const { controller, trace } = build({ fails: { syncAddPhone: "no-sync-account" } });
  const result = await controller.add({
    relayUrl: TURN_ON.relayUrl,
    token: TURN_ON.token,
    secret: { password: TURN_ON.password },
  });
  assert.deepEqual(result, { ok: false, code: "no-sync-account" });
  assert.deepEqual(names(trace), ["syncAddPhone"]);
});

test("confirming the recovery key forgets it on the phone, and then a run may start", async () => {
  const { controller, trace } = build({
    replies: { syncStatus: statusOf("idle") },
    loads: { state: "ok", blob: "b1", recoveryKey: "7K3M-9QXD" },
  });
  await controller.boot();
  assert.equal(get(controller).recoveryKey, "7K3M-9QXD");
  assert.deepEqual(await controller.confirmRecoveryKey(), { ok: true });
  assert.equal(get(controller).recoveryKey, null);
  assert.ok(names(trace).includes("keystore.forget"));
  assert.deepEqual(trace.at(-1), { name: "runner.now", args: [true] });
});

test("a Keystore that cannot forget the recovery key keeps it on the check step, and no run starts", async () => {
  const { controller, trace } = build({
    replies: { syncStatus: statusOf("idle") },
    loads: { state: "ok", blob: "b1", recoveryKey: "7K3M-9QXD" },
    forget: false,
  });
  await controller.boot();
  assert.deepEqual(await controller.confirmRecoveryKey(), { ok: false, code: "keys-not-forgotten" });
  assert.equal(get(controller).recoveryKey, "7K3M-9QXD");
  assert.equal(names(trace).includes("runner.now"), false);
});

test("deciding a held change passes the choice on, records what it applied, and tells the app", async () => {
  let told = 0;
  const { controller, trace } = build({
    replies: { syncDecideHold: statusOf("idle", { applied: 2 }) },
    onApplied: () => {
      told += 1;
    },
  });
  assert.deepEqual(await controller.decideHold(true), { ok: true });
  assert.deepEqual(argsOf(trace, "syncDecideHold"), [true]);
  assert.equal(get(controller).status.applied, 2);
  assert.equal(told, 1);
});

test("a rejected decision records a problem with its code", async () => {
  const { controller } = build({ fails: { syncDecideHold: "store-failed" } });
  assert.deepEqual(await controller.decideHold(false), { ok: false, code: "store-failed" });
  assert.deepEqual(get(controller).status, problemStatus("store-failed"));
});

test("turning Sync off tells the adapter first, then clears the Keystore", async () => {
  const { controller, trace } = build({ replies: { syncTurnOff: statusOf("off") } });
  assert.deepEqual(await controller.turnOff(), { ok: true });
  assert.deepEqual(names(trace), ["syncTurnOff", "keystore.clear"]);
  assert.equal(get(controller).status.state, "off");
  assert.equal(get(controller).recoveryKey, null);
});

test("when the adapter cannot turn off, the keys stay in the Keystore and a problem is shown", async () => {
  const { controller, trace } = build({ fails: { syncTurnOff: "store-failed" } });
  assert.deepEqual(await controller.turnOff(), { ok: false, code: "store-failed" });
  assert.deepEqual(names(trace), ["syncTurnOff"]);
  assert.deepEqual(get(controller).status, problemStatus("store-failed"));
});

test("a sync run is busy while it is in flight, and its status is the run's answer", async () => {
  const trace = [];
  const busyDuringRun = [];
  let controller;
  controller = createSyncController({
    api: fakeApi(trace, {
      replies: {
        syncNow: () => {
          busyDuringRun.push(get(controller).busy);
          return statusOf("idle");
        },
      },
    }),
    keystore: fakeKeystore(trace),
    runner: fakeRunner(trace),
  });
  const status = await controller.sync();
  assert.equal(status.state, "idle");
  assert.deepEqual(busyDuringRun, [true]);
  assert.equal(get(controller).busy, false);
});

test("busy stays set until a run that an action started has finished", async () => {
  const trace = [];
  let controller;
  let finishRun;
  const running = new Promise((resolve) => {
    finishRun = resolve;
  });
  controller = createSyncController({
    api: fakeApi(trace, {
      replies: { syncAddPhone: { keystoreBlob: "b2" }, syncStatus: statusOf("idle"), syncNow: () => running.then(() => statusOf("idle")) },
    }),
    keystore: fakeKeystore(trace),
    // The runner starts the run inside the action, as the app's runner does.
    runner: { now: () => controller.sync() },
  });
  await controller.add({ relayUrl: TURN_ON.relayUrl, token: null, secret: { password: TURN_ON.password } });
  assert.equal(get(controller).busy, true);
  finishRun();
  await settle();
  assert.equal(get(controller).busy, false);
});

test("a status that wrote records tells the app once, and one that wrote nothing does not", () => {
  let told = 0;
  const { controller } = build({
    onApplied: () => {
      told += 1;
    },
  });
  controller.record(statusOf("idle", { applied: 0 }));
  assert.equal(told, 0);
  controller.record(statusOf("idle", { applied: 3 }));
  assert.equal(told, 1);
  assert.equal(get(controller).status.applied, 3);
});

test("a missing bridge method, a throw, or a reply that is not JSON reads as the safe answer", () => {
  const empty = keystoreOf(() => ({}));
  assert.equal(empty.save("b1", ""), false);
  assert.equal(empty.forgetRecovery(), false);
  assert.equal(empty.clear(), false);
  assert.deepEqual(empty.load(), { state: "error" });

  const failing = () => {
    throw new Error("keystore gone");
  };
  const throwing = keystoreOf(() => ({
    syncSaveKeys: failing,
    syncLoadKeys: failing,
    syncForgetRecoveryKey: failing,
    syncClearKeys: failing,
  }));
  assert.equal(throwing.save("b1", ""), false);
  assert.deepEqual(throwing.load(), { state: "error" });
  assert.equal(throwing.forgetRecovery(), false);
  assert.equal(throwing.clear(), false);

  const garbled = keystoreOf(() => ({ syncLoadKeys: () => "{not json" }));
  assert.deepEqual(garbled.load(), { state: "error" });
  assert.deepEqual(keystoreOf(() => undefined).load(), { state: "error" });
});

test("the bridge's booleans pass through, and only a true answer counts as kept", () => {
  const sent = [];
  const keystore = keystoreOf(() => ({
    syncSaveKeys: (blob, recoveryKey) => {
      sent.push([blob, recoveryKey]);
      return sent.length === 1;
    },
    syncForgetRecoveryKey: () => 1,
    syncClearKeys: () => true,
  }));
  assert.equal(keystore.save("b1", "k1"), true);
  assert.equal(keystore.save("b2", ""), false);
  assert.deepEqual(sent, [
    ["b1", "k1"],
    ["b2", ""],
  ]);
  assert.equal(keystore.forgetRecovery(), false);
  assert.equal(keystore.clear(), true);
});

test("a load returns what the Keystore's JSON says", () => {
  const keystore = keystoreOf(() => ({ syncLoadKeys: () => '{"state":"ok","blob":"b1"}' }));
  assert.deepEqual(keystore.load(), { state: "ok", blob: "b1" });
});

test("the page's Keystore reads window at each call, and a browser without a bridge gets the safe answers", () => {
  const saved = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(windowKeystore().clear(), false);
    assert.deepEqual(windowKeystore().load(), { state: "error" });
    globalThis.window = { MooJotAndroid: { syncClearKeys: () => true } };
    assert.equal(windowKeystore().clear(), true);
  } finally {
    if (saved === undefined) delete globalThis.window;
    else globalThis.window = saved;
  }
});
