import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountRowSubtitle,
  greetingName,
  parsePlatformState,
  readPlatformState,
} from "../../src/lib/platformAccount.ts";

// platformAccount.ts reads the browser globals only inside readPlatformState, so no fake
// window is needed for the pure rules (as in displayName.test.mjs).

test("the typed name wins over the account's name", () => {
  assert.equal(greetingName("Prame", "Nok"), "Prame");
  // The typed name is normalized like the one the app saves.
  assert.equal(greetingName("  Prame   T. ", "Nok"), "Prame T.");
});

test("an empty typed name falls back to the account's name", () => {
  assert.equal(greetingName("", "Nok"), "Nok");
  assert.equal(greetingName("   ", "  Nok  "), "Nok");
  // The fallback goes through the same normalization as a typed name.
  assert.equal(greetingName("", " Nok\tW. "), "Nok W.");
});

test("both names empty means no greeting", () => {
  assert.equal(greetingName("", null), "");
  assert.equal(greetingName("  ", ""), "");
});

test("the account-name fallback caps at 30 without splitting an emoji", () => {
  assert.equal(greetingName("", "a".repeat(40)), "a".repeat(30));
  const name = `${"a".repeat(29)}🐷`;
  const greeting = greetingName("", name);
  assert.equal(greeting, "a".repeat(29));
  assert.ok(!/[\uD800-\uDBFF]$/.test(greeting), "no lone high surrogate");
});

test("parsePlatformState keeps a well-formed state", () => {
  assert.deepEqual(parsePlatformState(`{"status":"signed-out"}`), { status: "signed-out" });
  assert.deepEqual(parsePlatformState(`{"status":"signing-in"}`), { status: "signing-in" });
  assert.deepEqual(parsePlatformState(`{"status":"expired"}`), { status: "expired" });
  assert.deepEqual(
    parsePlatformState(
      `{"status":"signed-in","name":"Nok","picture":"https://example.com/n.png","error":"network"}`,
    ),
    {
      status: "signed-in",
      name: "Nok",
      picture: "https://example.com/n.png",
      error: "network",
    },
  );
});

test("parsePlatformState reads a bad answer as signed out", () => {
  for (const bad of [
    null,
    "",
    "not json",
    "[]",
    "{}",
    `{"status":"signed-in-now"}`,
    `{"status":5}`,
  ]) {
    assert.deepEqual(parsePlatformState(bad), { status: "signed-out" }, String(bad));
  }
  // Known status, unknown or ill-typed fields: those fields are dropped, not trusted.
  assert.deepEqual(parsePlatformState(`{"status":"signed-in","name":5,"error":"oops"}`), {
    status: "signed-in",
  });
});

test("the Account row's subtitle adds the signed-in suffix only when signed in", () => {
  const words = { nameNotSet: "Not set", signedIn: "Signed in" };
  assert.equal(accountRowSubtitle("", { status: "signed-out" }, words), "Not set");
  assert.equal(accountRowSubtitle("", { status: "signing-in" }, words), "Not set");
  assert.equal(
    accountRowSubtitle("", { status: "signed-in", name: "Nok" }, words),
    "Nok · Signed in",
  );
  assert.equal(
    accountRowSubtitle("Prame", { status: "signed-in", name: "Nok" }, words),
    "Prame · Signed in",
  );
  assert.equal(accountRowSubtitle("Prame", { status: "signed-out" }, words), "Prame");
});

test("readPlatformState asks the bridge, and is signed out without one", () => {
  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.deepEqual(readPlatformState(), { status: "signed-out" });

    globalThis.window = {
      MooJotAndroid: { platformState: () => `{"status":"signed-in","name":"Nok"}` },
    };
    assert.deepEqual(readPlatformState(), { status: "signed-in", name: "Nok" });

    // A bridge that throws must not break the page: the row simply says signed out.
    globalThis.window = {
      MooJotAndroid: {
        platformState: () => {
          throw new Error("bridge gone");
        },
      },
    };
    assert.deepEqual(readPlatformState(), { status: "signed-out" });
  } finally {
    globalThis.window = saved;
  }
});
