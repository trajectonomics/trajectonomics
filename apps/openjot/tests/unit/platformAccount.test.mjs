import { test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../../src/lib/i18n.ts";
import {
  accountRowSubtitle,
  greetingName,
  otherPhones,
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

test("parsePlatformState keeps the expired error of a sign-in the browser never returned from", () => {
  assert.deepEqual(parsePlatformState(`{"status":"signed-out","error":"expired"}`), {
    status: "signed-out",
    error: "expired",
  });
});

test("parsePlatformState reads the signing-in phase, and only while signing in", () => {
  assert.deepEqual(parsePlatformState(`{"status":"signing-in","phase":"browser"}`), {
    status: "signing-in",
    phase: "browser",
  });
  assert.deepEqual(parsePlatformState(`{"status":"signing-in","phase":"exchanging"}`), {
    status: "signing-in",
    phase: "exchanging",
  });
  // Unknown or ill-typed phases are dropped, not trusted.
  for (const bad of [`"waiting"`, `"Exchanging"`, `"exchanging "`, "5", "null", "true"]) {
    assert.deepEqual(
      parsePlatformState(`{"status":"signing-in","phase":${bad}}`),
      { status: "signing-in" },
      bad,
    );
  }
  // A phase only means something while signing in: any other status keeps none.
  assert.deepEqual(parsePlatformState(`{"status":"signed-in","phase":"exchanging"}`), {
    status: "signed-in",
  });
  assert.deepEqual(parsePlatformState(`{"status":"signed-out","phase":"browser"}`), {
    status: "signed-out",
  });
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

test("parsePlatformState keeps a whole count of other phones and drops anything else", () => {
  assert.deepEqual(parsePlatformState(`{"status":"signed-in","signIns":2}`), {
    status: "signed-in",
    signIns: 2,
  });
  for (const bad of [`"2"`, "0", "-1", "1.5", "null", "true"]) {
    assert.deepEqual(
      parsePlatformState(`{"status":"signed-in","signIns":${bad}}`),
      { status: "signed-in" },
      bad,
    );
  }
  // NaN is not valid JSON, so the whole answer is unreadable and means signed out.
  assert.deepEqual(parsePlatformState(`{"status":"signed-in","signIns":NaN}`), {
    status: "signed-out",
  });
});

test("otherPhones banners only for a signed-in account with a second phone", () => {
  assert.equal(otherPhones({ status: "signed-in", signIns: 2 }), 2);
  assert.equal(otherPhones({ status: "signed-in", signIns: 3 }), 3);
  assert.equal(otherPhones({ status: "signed-in", signIns: 1 }), null);
  assert.equal(otherPhones({ status: "signed-in" }), null);
  assert.equal(otherPhones({ status: "signed-in", signIns: Number.NaN }), null);
  assert.equal(otherPhones({ status: "signed-out", signIns: 3 }), null);
  assert.equal(otherPhones(parsePlatformState("not json")), null);

  const saved = globalThis.window;
  try {
    globalThis.window = undefined;
    assert.equal(otherPhones(readPlatformState()), null);
  } finally {
    globalThis.window = saved;
  }
});

test("the other-phones banner is written in both languages, with and without Sync", () => {
  for (const lang of ["en", "th"]) {
    for (const key of ["accountOtherPhones", "accountOtherPhonesSync"]) {
      assert.match(t(lang, key), /\{n\}/);
    }
    for (const key of ["accountSetUpSync", "accountOpenSync"]) {
      assert.ok(t(lang, key).length > 0, key);
    }
  }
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
