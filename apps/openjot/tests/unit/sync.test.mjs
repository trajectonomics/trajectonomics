// Sync's pure rules: the status the adapter reports, the relay address, the recovery-key check,
// the Keystore's answers, and the words for each failure code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../../src/lib/i18n.ts";
import {
  addFailureStep,
  fixedCode,
  holdTap,
  normaliseGroup,
  offStatus,
  parseSyncKeys,
  parseSyncStatus,
  pickCheckGroups,
  problemStatus,
  RECOVERY_GROUPS,
  RECOVERY_KEY_CHARACTERS,
  recoveryKeyLength,
  relayUrl,
  syncFailureWord,
  turnOnFailureStep,
} from "../../src/lib/sync.ts";

test("a status reply that names only its state takes the default for every other field", () => {
  assert.deepEqual(parseSyncStatus({ state: "idle" }), {
    state: "idle",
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
  });
});

test("a full status reply keeps every field, the held counts and applied included", () => {
  const reply = {
    state: "held",
    ledgerSpace: "space-1",
    problem: null,
    reason: null,
    held: [{ author: "local", count: 52, deleted: 40 }],
    waiting: 3,
    quarantined: 1,
    reviewFlags: 2,
    lastRunAt: 1765238400000,
    relayHost: "10.0.2.2",
    notice: "copy-failed",
    warnings: ["too-large"],
    applied: 7,
  };
  assert.deepEqual(parseSyncStatus(reply), reply);
});

test("a held entry from an adapter that does not send deleted counts none of them as deleted", () => {
  const status = parseSyncStatus({ state: "held", held: [{ author: "local", count: 5 }] });
  assert.deepEqual(status.held, [{ author: "local", count: 5, deleted: 0 }]);
});

test("a reply that is not a status reads as a problem with the code bad-status", () => {
  const malformed = [
    null,
    "idle",
    [],
    {},
    { state: "sleeping" },
    { state: "idle", waiting: -1 },
    { state: "idle", waiting: 1.5 },
    { state: "idle", lastRunAt: "today" },
    { state: "idle", held: {} },
    { state: "idle", held: [{ count: 1 }] },
    { state: "idle", warnings: [1] },
    { state: "idle", relayHost: 10 },
  ];
  for (const reply of malformed) {
    assert.deepEqual(parseSyncStatus(reply), problemStatus("bad-status"), JSON.stringify(reply));
  }
});

test("every off status is a fresh object, so no caller shares a held list", () => {
  const first = offStatus();
  first.held.push({ author: "local", count: 1, deleted: 0 });
  assert.deepEqual(offStatus().held, []);
  assert.equal(offStatus().state, "off");
});

test("the relay address is read the way the Server step describes", () => {
  const cases = [
    ["sync.example.com", "https://sync.example.com"],
    ["  https://sync.example.com/  ", "https://sync.example.com"],
    ["HTTPS://Sync.Example.com:443", "https://sync.example.com:443"],
    ["sync.example.com:8443", "https://sync.example.com:8443"],
    ["10.0.2.2:8787", "https://10.0.2.2:8787"],
    ["https://ตัวอย่าง.com", "https://ตัวอย่าง.com"],
    ["http://10.0.2.2:8787", "http://10.0.2.2:8787"],
    ["http://10.0.2.2:8787/", "http://10.0.2.2:8787"],
    ["http://192.168.1.5:8787", "http://192.168.1.5:8787"],
    ["http://192.168.1.20:8787", "http://192.168.1.20:8787"],
    ["http://172.16.0.5:8787", "http://172.16.0.5:8787"],
    ["http://172.31.255.1:8787", "http://172.31.255.1:8787"],
    ["http://10.255.255.255:8787", "http://10.255.255.255:8787"],
    ["HTTP://LOCALHOST:8787", "http://localhost:8787"],
    ["http://127.0.0.1:8787", "http://127.0.0.1:8787"],
    ["http://[::1]:8787", "http://[::1]:8787"],
  ];
  for (const [typed, url] of cases) {
    assert.deepEqual(relayUrl(typed), { ok: true, url }, typed);
  }
});

test("a relay address refused for http or for its shape gets the word for why", () => {
  const cases = [
    // Plain http needs an explicit port, and a loopback or private IPv4 host. Anything else is refused.
    ["http://sync.example.com", "syncUrlNeedsHttps"],
    ["http://sync.example.com:8787", "syncUrlNeedsHttps"],
    ["http://8.8.8.8:8787", "syncUrlNeedsHttps"],
    ["http://8.8.8.8:80", "syncUrlNeedsHttps"],
    ["http://localhost", "syncUrlNeedsHttps"],
    ["http://10.0.2.2", "syncUrlNeedsHttps"],
    ["http://nas.local:8787", "syncUrlNeedsHttps"],
    ["http://nas.home.arpa:8787", "syncUrlNeedsHttps"],
    ["http://10.evil.example", "syncUrlNeedsHttps"],
    ["http://172.32.0.1", "syncUrlNeedsHttps"],
    ["http://172.32.0.1:80", "syncUrlNeedsHttps"],
    ["http://172.15.255.255:80", "syncUrlNeedsHttps"],
    ["http://192.169.0.1:80", "syncUrlNeedsHttps"],
    ["http://11.0.0.1:80", "syncUrlNeedsHttps"],
    ["http://100.64.0.9:8787", "syncUrlNeedsHttps"],
    ["http://100.128.0.1", "syncUrlNeedsHttps"],
    ["http://127.0.0.2:8787", "syncUrlNeedsHttps"],
    ["http://0x7f.0.0.1:8787", "syncUrlNeedsHttps"],
    ["http://010.0.0.1:8787", "syncUrlNeedsHttps"],
    ["http://999.0.0.1:8787", "syncUrlNeedsHttps"],
    ["http://[fd00::1]:8787", "syncUrlNeedsHttps"],
    // Text that is not an address at all.
    ["ftp://sync.example.com", "syncUrlInvalid"],
    ["https://user:pass@sync.example.com", "syncUrlInvalid"],
    ["https://sync.example.com/?token=1", "syncUrlInvalid"],
    ["https://sync.example.com/#top", "syncUrlInvalid"],
    ["https://sync.example.com/relay/", "syncUrlInvalid"],
    ["https://sync.example.com//", "syncUrlInvalid"],
    ["", "syncUrlInvalid"],
    ["   ", "syncUrlInvalid"],
    ["https://sync example.com", "syncUrlInvalid"],
    ["https://sync.example.com\\admin", "syncUrlInvalid"],
    ["https://sync%41.example.com", "syncUrlInvalid"],
    ["https://sync.example.com:port", "syncUrlInvalid"],
    ["https://sync.example.com:", "syncUrlInvalid"],
    ["https://sync.example.com:99999", "syncUrlInvalid"],
    ["https://999.0.0.1", "syncUrlInvalid"],
    ["https://a:b:8787", "syncUrlInvalid"],
    ["https://:8787", "syncUrlInvalid"],
    ["https://", "syncUrlInvalid"],
    ["http://10.0.2.2:", "syncUrlInvalid"],
  ];
  for (const [typed, error] of cases) {
    assert.deepEqual(relayUrl(typed), { ok: false, error }, typed);
  }
});

test("the recovery key's check asks two different groups, sorted, out of the fourteen", () => {
  assert.equal(RECOVERY_GROUPS, 14);
  assert.deepEqual(pickCheckGroups(() => 0), [0, 1]);
  assert.deepEqual(pickCheckGroups(() => 0.999999), [12, 13]);
  assert.deepEqual(pickCheckGroups(sequence([0.5, 0.5])), [6, 7]);
  assert.deepEqual(pickCheckGroups(sequence([0.5, 0.6])), [7, 8]);
  assert.deepEqual(pickCheckGroups(sequence([0.99, 0])), [0, 13]);
  for (let round = 0; round < 1000; round += 1) {
    const [first, second] = pickCheckGroups(Math.random);
    assert.ok(first >= 0 && first < second && second < RECOVERY_GROUPS, `${first} ${second}`);
  }
});

test("a typed group is read the way the key writes it", () => {
  assert.equal(normaliseGroup("7k3m"), "7K3M");
  assert.equal(normaliseGroup(" o0il "), "0011");
  assert.equal(normaliseGroup("9QXD"), "9QXD");
});

test("a recovery key is counted without its spaces and dashes", () => {
  const key = Array.from({ length: 14 }, () => "ABCD").join("-");
  assert.equal(recoveryKeyLength(key), RECOVERY_KEY_CHARACTERS);
  assert.equal(RECOVERY_KEY_CHARACTERS, 56);
  assert.equal(recoveryKeyLength("7K3M 9QXD\t-T4HB"), 12);
});

test("a rejection is its fixed code, and anything that is not one reads as unknown", () => {
  assert.equal(fixedCode("relay-unreachable"), "relay-unreachable");
  assert.equal(fixedCode("Could not reach https://me@example.com"), "unknown");
  assert.equal(fixedCode(new Error("relay-unreachable")), "unknown");
  assert.equal(fixedCode(undefined), "unknown");
});

test("the Keystore's answer is read, and anything that is not one of its answers is an error", () => {
  assert.deepEqual(parseSyncKeys('{"state":"none"}'), { state: "none" });
  assert.deepEqual(parseSyncKeys('{"state":"unreadable"}'), { state: "unreadable" });
  assert.deepEqual(parseSyncKeys('{"state":"ok","blob":"b1","recoveryKey":"7K3M-9QXD"}'), {
    state: "ok",
    blob: "b1",
    recoveryKey: "7K3M-9QXD",
  });
  assert.deepEqual(parseSyncKeys('{"state":"ok","blob":"b1"}'), { state: "ok", blob: "b1" });
  assert.deepEqual(parseSyncKeys('{"state":"ok","blob":"b1","recoveryKey":""}'), {
    state: "ok",
    blob: "b1",
  });
  const unusable = [
    null,
    undefined,
    "",
    "{",
    "[]",
    "null",
    '{"state":"error"}',
    '{"state":"ok"}',
    '{"state":"ok","blob":""}',
    '{"state":"ok","blob":"b1","recoveryKey":5}',
    '{"state":"sealed"}',
  ];
  for (const json of unusable) {
    assert.deepEqual(parseSyncKeys(json), { state: "error" }, String(json));
  }
});

test("each failure code shows the words its screen gives it", () => {
  const expected = [
    ["relay-unreachable", "turn-on", "syncErrNoServer", false],
    ["relay-unreachable", "add", "syncErrNoServer", false],
    ["relay-unreachable", "problem", "syncErrUnreachable", false],
    ["relay-unauthorized", "turn-on", "syncErrToken", false],
    ["relay-unauthorized", "add", "syncErrToken", false],
    ["relay-unauthorized", "problem", "syncErrTokenRun", true],
    ["relay-bad-reply", "turn-on", "syncErrBadReply", false],
    ["relay-bad-reply", "add", "syncErrBadReply", false],
    ["relay-bad-reply", "problem", "syncErrBadReply", true],
    ["bad-cursor", "turn-on", "syncErrBadCursor", false],
    ["bad-cursor", "add", "syncErrBadCursor", false],
    ["bad-cursor", "problem", "syncErrBadCursor", true],
    ["bad-relay-url", "turn-on", "syncErrBadUrl", false],
    ["bad-relay-url", "add", "syncErrBadUrl", false],
    ["bad-relay-url", "problem", "syncErrOther", true],
    ["account-has-sync", "turn-on", "syncErrHasSync", false],
    ["no-sync-account", "add", "syncErrNoSync", false],
    ["password-weak", "turn-on", "syncErrWeak", false],
    ["password-wrong", "turn-on", "syncErrPassword", false],
    ["password-wrong", "add", "syncErrPassword", false],
    ["recovery-wrong", "add", "syncErrRecovery", false],
    ["keys-held", "turn-on", "syncErrKeysHeld", false],
    ["keys-held", "add", "syncErrKeysHeld", false],
    ["space-missing", "add", "syncErrSpaceGone", false],
    ["space-missing", "problem", "syncErrSpaceGone", true],
    ["space-deleted", "add", "syncErrSpaceGone", false],
    ["space-deleted", "problem", "syncErrSpaceGone", true],
    ["bad-generation", "turn-on", "syncErrBadGeneration", false],
    ["bad-generation", "add", "syncErrBadGeneration", false],
    ["bad-generation", "problem", "syncErrBadGeneration", true],
    ["keys-corrupt", "add", "syncErrUntrusted", true],
    ["bad-log", "add", "syncErrUntrusted", true],
    ["space-not-yours", "add", "syncErrUntrusted", true],
    ["unknown-epoch", "add", "syncErrUntrusted", true],
    ["envelope-not-for-account", "add", "syncErrUntrusted", true],
    ["bad-state", "add", "syncErrUntrusted", true],
    ["store-failed", "turn-on", "syncErrStore", false],
    ["store-failed", "add", "syncErrStore", false],
    ["store-failed", "problem", "syncErrStore", true],
    ["keys-not-saved", "turn-on", "syncErrKeys", false],
    ["keys-not-saved", "add", "syncErrKeys", false],
    ["keys-not-forgotten", "confirm", "syncErrForget", false],
    ["demo", "turn-on", "syncErrDemo", false],
    ["demo", "add", "syncErrDemo", false],
    ["pull-too-large", "problem", "syncErrTooLarge", true],
    ["devices-disagree", "problem", "syncErrDisagree", true],
    ["some-new-code", "turn-on", "syncErrOther", true],
    ["some-new-code", "add", "syncErrOther", true],
    ["some-new-code", "problem", "syncErrOther", true],
    ["demo", "problem", "syncErrOther", true],
    ["bad-status", "problem", "syncErrOther", true],
  ];
  for (const [code, screen, key, showCode] of expected) {
    assert.deepEqual(syncFailureWord(code, screen), { key, showCode }, `${code} on ${screen}`);
  }
});

test("a bad generation lands on the server step, as relay-bad-reply does, for turn-on and for add", () => {
  for (const code of ["relay-bad-reply", "bad-generation"]) {
    assert.equal(turnOnFailureStep(code), "server", code);
    assert.equal(addFailureStep(code), "server", code);
  }
});

test("every word a failure can show exists in English and in Thai", () => {
  const codes = new Set(expectedKeys());
  for (const key of codes) {
    assert.equal(typeof t("en", key), "string", `${key} in English`);
    assert.ok(t("en", key).length > 0, `${key} in English is not empty`);
    assert.equal(typeof t("th", key), "string", `${key} in Thai`);
    assert.ok(t("th", key).length > 0, `${key} in Thai is not empty`);
  }
});

/** Each word the failure table can name, from every screen, plus the words for the other states. */
function expectedKeys() {
  const codes = [
    "relay-unreachable",
    "relay-unauthorized",
    "relay-bad-reply",
    "bad-cursor",
    "account-has-sync",
    "no-sync-account",
    "password-weak",
    "password-wrong",
    "recovery-wrong",
    "keys-held",
    "space-missing",
    "space-deleted",
    "keys-corrupt",
    "store-failed",
    "keys-not-saved",
    "keys-not-forgotten",
    "bad-relay-url",
    "demo",
    "pull-too-large",
    "devices-disagree",
    "unknown",
  ];
  const screens = ["turn-on", "add", "confirm", "problem"];
  return codes.flatMap((code) => screens.map((screen) => syncFailureWord(code, screen).key));
}

test("the first tap on a held-change button arms it, and a second tap on the same button decides", () => {
  const totals = { deleted: 40, changed: 12 };
  const first = holdTap(null, "apply", totals);
  assert.deepEqual(first, { action: "arm", arm: { choice: "apply", deleted: 40, changed: 12 } });
  assert.deepEqual(holdTap(first.arm, "apply", totals), { action: "decide" });
});

test("a tap on the other held-change button re-arms that one, and never decides", () => {
  const totals = { deleted: 40, changed: 12 };
  const keep = holdTap(null, "keep", totals);
  const apply = holdTap(keep.arm, "apply", totals);
  assert.deepEqual(apply, { action: "arm", arm: { choice: "apply", deleted: 40, changed: 12 } });
  assert.deepEqual(holdTap(apply.arm, "apply", totals), { action: "decide" });
});

test("counts that moved since the arm re-arm, so an arm made for other counts never decides", () => {
  const armed = holdTap(null, "keep", { deleted: 40, changed: 12 }).arm;
  assert.deepEqual(holdTap(armed, "keep", { deleted: 41, changed: 12 }), {
    action: "arm",
    arm: { choice: "keep", deleted: 41, changed: 12 },
  });
  assert.deepEqual(holdTap(armed, "keep", { deleted: 40, changed: 13 }).action, "arm");
});

test("a cleared arm arms again: once the screen clears it, the same button's next tap is a first tap", () => {
  const totals = { deleted: 40, changed: 12 };
  const armed = holdTap(null, "keep", totals).arm;
  assert.deepEqual(holdTap(armed, "keep", totals), { action: "decide" });
  // SyncView clears the arm when the hold leaves the screen or its counts move: `null` is that cleared arm.
  assert.deepEqual(holdTap(null, "keep", totals), {
    action: "arm",
    arm: { choice: "keep", deleted: 40, changed: 12 },
  });
});

/** A random source that returns the numbers it is given, in order. */
function sequence(values) {
  const remaining = [...values];
  return () => remaining.shift();
}
