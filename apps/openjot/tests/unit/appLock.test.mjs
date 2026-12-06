import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOCK_AFTER_MS,
  classifyUnlockError,
  lockOnReturn,
  lockSwitchOutcome,
} from "../../src/lib/appLock.ts";

const T0 = Date.parse("2026-11-23T20:00:00+07:00");

test("the lock is opt-in: switched off, coming back never asks", () => {
  assert.equal(lockOnReturn(false, T0, T0 + 10 * LOCK_AFTER_MS), false);
});

test("back within a minute: no prompt", () => {
  assert.equal(LOCK_AFTER_MS, 60_000);
  assert.equal(lockOnReturn(true, T0, T0), false);
  assert.equal(lockOnReturn(true, T0, T0 + 30_000), false);
  assert.equal(lockOnReturn(true, T0, T0 + LOCK_AFTER_MS), false);
});

test("more than a minute away: ask again", () => {
  assert.equal(lockOnReturn(true, T0, T0 + LOCK_AFTER_MS + 1), true);
  assert.equal(lockOnReturn(true, T0, T0 + 8 * 60 * 60 * 1000), true);
});

test("a clock that went backwards locks rather than unlocks", () => {
  assert.equal(lockOnReturn(true, T0, T0 - 1), true);
});

test("never hidden: nothing to ask about", () => {
  assert.equal(lockOnReturn(true, null, T0), false);
});

test("only a missing screen lock lets the app open without a check", () => {
  assert.equal(classifyUnlockError("passcodeNotSet"), "no-screen-lock");
  // A busy or missing sensor is not "no screen lock": the PIN still works, so stay locked.
  for (const code of ["biometryNotAvailable", "biometryNotEnrolled", "invalidContext", "", undefined, null, 42]) {
    assert.equal(classifyUnlockError(code), "error", String(code));
  }
});

test("cancel and lockout keep the lock card up", () => {
  for (const code of ["userCancel", "systemCancel", "appCancel", "userFallback", "authenticationFailed"]) {
    assert.equal(classifyUnlockError(code), "cancelled", code);
  }
  assert.equal(classifyUnlockError("biometryLockout"), "lockout");
});

test("the lock switch saves only after Android says unlocked, both ways", () => {
  assert.deepEqual(lockSwitchOutcome(true, "unlocked"), { save: true, message: null });
  assert.deepEqual(lockSwitchOutcome(false, "unlocked"), { save: true, message: null });
});

test("turning the lock on needs a screen lock to check against", () => {
  assert.deepEqual(lockSwitchOutcome(true, "no-screen-lock"), {
    save: false,
    message: "appLockNoScreenLock",
  });
});

test("turning the lock off with no screen lock still saves: nothing to check against", () => {
  assert.deepEqual(lockSwitchOutcome(false, "no-screen-lock"), { save: true, message: null });
});

test("cancelling the switch prompt saves nothing and says nothing, both ways", () => {
  for (const on of [true, false]) {
    assert.deepEqual(lockSwitchOutcome(on, "cancelled"), { save: false, message: null }, String(on));
  }
});

test("a lockout keeps the switch where it was and says why, both ways", () => {
  for (const on of [true, false]) {
    assert.deepEqual(lockSwitchOutcome(on, "lockout"), { save: false, message: "appLockLockout" }, String(on));
  }
});

test("an error keeps the switch where it was and names the direction", () => {
  assert.deepEqual(lockSwitchOutcome(true, "error"), { save: false, message: "appLockFailed" });
  assert.deepEqual(lockSwitchOutcome(false, "error"), { save: false, message: "appLockOffFailed" });
});

const { requestUnlock } = await import("../../src/lib/appLock.ts");

function installBiometric(answer) {
  const calls = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {
      invoke: async (command, args) => {
        calls.push({ command, args });
        if (answer instanceof Error) throw answer;
        if (answer !== undefined) throw answer;
        return null;
      },
    },
  };
  return calls;
}

test("a successful prompt asks Android for the fingerprint or the phone PIN", async () => {
  const calls = installBiometric(undefined);
  assert.equal(await requestUnlock({ reason: "Unlock OpenJot", title: "App lock" }), "unlocked");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "plugin:biometric|authenticate");
  assert.equal(calls[0].args.reason, "Unlock OpenJot");
  assert.equal(calls[0].args.title, "App lock");
  assert.equal(calls[0].args.allowDeviceCredential, true);
  assert.equal(calls[0].args.confirmationRequired, false);
});

test("a rejected prompt keeps the lock card up with the right reason", async () => {
  const cases = [
    ["userCancel", "cancelled"],
    ["authenticationFailed", "cancelled"],
    [{ code: "passcodeNotSet" }, "no-screen-lock"],
    [{ code: "biometryLockout" }, "lockout"],
    [new Error("sensor busy"), "error"],
    [42, "error"],
    [undefined, "unlocked"],
  ];
  for (const [answer, expected] of cases) {
    installBiometric(answer);
    assert.equal(
      await requestUnlock({ reason: "Unlock", title: "App lock" }),
      expected,
      String(answer),
    );
  }
});
