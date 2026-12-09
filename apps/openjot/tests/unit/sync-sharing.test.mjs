// The pure rules the Sync sharing screens read (src/lib/syncSharing.ts, docs/sync-screens.md section 14):
// who may do what in a space, how the spaces list groups, how a safety code reads and is typed, and
// which words a failed sharing command gets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../../src/lib/i18n.ts";
import {
  canChooseSummaries,
  canInvite,
  canLeave,
  canManageMembers,
  canonicalCode,
  canRemove,
  codeDigits,
  codeMatches,
  formatSafetyCode,
  groupSpaces,
  hasInvitesToCheck,
  hasSharing,
  inviteRolesFor,
  isAdministrator,
  isWaiting,
  isWholeCode,
  memberLabel,
  roleKey,
  SAFETY_CODE_DIGITS,
  settableRolesFor,
  sharingErrorWord,
  SUMMARY_TYPES,
  summariesAfter,
} from "../../src/lib/syncSharing.ts";

const ROLES = ["owner", "admin", "writer", "reader", "emergency"];

/** A space as `sync_spaces` gives it, with the fields a test does not care about defaulted. */
function space(fields) {
  return {
    spaceId: "space",
    kind: null,
    name: null,
    role: null,
    members: 1,
    ledger: false,
    waiting: null,
    ...fields,
  };
}

const FORTY_DIGITS = "01234567 12345678 23456789 34567890 45678901";

test("the owner and an admin run a space, and nobody else does", () => {
  for (const role of ROLES) {
    assert.equal(isAdministrator(role), role === "owner" || role === "admin", role);
    assert.equal(canManageMembers(role), isAdministrator(role), role);
  }
  assert.equal(isAdministrator(null), false);
  assert.equal(canManageMembers(null), false);
});

test("the owner invites an admin, a writer or a reader; an admin invites a writer or a reader", () => {
  assert.deepEqual(inviteRolesFor("owner"), ["admin", "writer", "reader"]);
  assert.deepEqual(inviteRolesFor("admin"), ["writer", "reader"]);
  for (const role of ["writer", "reader", "emergency", null]) {
    assert.deepEqual(inviteRolesFor(role), [], String(role));
    assert.equal(canInvite(role), false, String(role));
  }
  assert.equal(canInvite("owner"), true);
  assert.equal(canInvite("admin"), true);
});

test("an owner removes anyone but the owner, and an admin removes only a writer or a reader", () => {
  for (const target of ["admin", "writer", "reader", "emergency"]) {
    assert.equal(canRemove("owner", target), true, `owner removes ${target}`);
  }
  assert.equal(canRemove("owner", "owner"), false);
  assert.equal(canRemove("admin", "writer"), true);
  assert.equal(canRemove("admin", "reader"), true);
  assert.equal(canRemove("admin", "admin"), false);
  assert.equal(canRemove("admin", "owner"), false);
  assert.equal(canRemove("admin", "emergency"), false);
  for (const actor of ["writer", "reader", "emergency", null]) {
    assert.equal(canRemove(actor, "reader"), false, `${actor} removes nobody`);
  }
  assert.equal(canRemove("owner", null), false, "an unknown member is not removed");
});

test("the owner may give admin, writer or reader, and never the role the member already has", () => {
  assert.deepEqual(settableRolesFor("owner", "writer"), ["admin", "reader"]);
  assert.deepEqual(settableRolesFor("owner", "reader"), ["admin", "writer"]);
  assert.deepEqual(settableRolesFor("owner", "admin"), ["writer", "reader"]);
  assert.deepEqual(settableRolesFor("owner", "emergency"), ["admin", "writer", "reader"]);
});

test("an admin gives writer or reader to a writer or a reader, and never touches an admin", () => {
  assert.deepEqual(settableRolesFor("admin", "writer"), ["reader"]);
  assert.deepEqual(settableRolesFor("admin", "reader"), ["writer"]);
  assert.deepEqual(settableRolesFor("admin", "admin"), []);
  assert.deepEqual(settableRolesFor("admin", "emergency"), []);
});

test("nobody sets roles on the owner, on an unknown member, or without being an administrator", () => {
  assert.deepEqual(settableRolesFor("owner", "owner"), []);
  assert.deepEqual(settableRolesFor("owner", null), []);
  assert.deepEqual(settableRolesFor("writer", "reader"), []);
  assert.deepEqual(settableRolesFor(null, "reader"), []);
});

test("every member but the owner may leave", () => {
  assert.equal(canLeave("admin"), true);
  assert.equal(canLeave("writer"), true);
  assert.equal(canLeave("reader"), true);
  assert.equal(canLeave("emergency"), true);
  assert.equal(canLeave("owner"), false);
  assert.equal(canLeave(null), false);
});

test("only the owner of a summary space chooses what it shares", () => {
  assert.equal(canChooseSummaries("owner", "summary"), true);
  assert.equal(canChooseSummaries("owner", "household"), false);
  assert.equal(canChooseSummaries("admin", "summary"), false);
  assert.equal(canChooseSummaries("reader", "summary"), false);
  assert.equal(canChooseSummaries(null, null), false);
});

test("the hub lists households, the summary spaces it owns and the joins it waits for, never the personal space", () => {
  const spaces = [
    space({ spaceId: "personal" }),
    space({ spaceId: "home", kind: "household", name: "Home", role: "owner" }),
    space({ spaceId: "reader-home", kind: "household", name: "Home 2", role: "reader" }),
    space({ spaceId: "plan", kind: "summary", name: "Plan", role: "owner" }),
    space({ spaceId: "read-only", kind: "summary", name: "Read", role: "reader" }),
    space({ spaceId: "waiting", waiting: { role: "writer" } }),
    space({ spaceId: "unreadable", kind: null, role: "writer" }),
  ];
  const groups = groupSpaces(spaces);
  assert.deepEqual(
    groups.households.map((s) => s.spaceId),
    ["home", "reader-home"],
  );
  assert.deepEqual(
    groups.ownedSummaries.map((s) => s.spaceId),
    ["plan"],
  );
  assert.deepEqual(
    groups.pending.map((s) => s.spaceId),
    ["waiting"],
  );
});

test("a pending join is grouped as pending even when its record names a household", () => {
  const groups = groupSpaces([space({ spaceId: "x", kind: "household", role: "owner", waiting: "ready" })]);
  assert.equal(groups.households.length, 0);
  assert.equal(groups.pending.length, 1);
  assert.equal(isWaiting(space({ waiting: null })), false);
  assert.equal(isWaiting(space({ waiting: undefined })), false);
  assert.equal(isWaiting(space({ waiting: 0 })), true);
  assert.equal(isWaiting(space({ kind: null, role: null, ledger: false, members: 0, waiting: null })), true);
});

test("summary spaces allow only reader invites and never promote summary readers", () => {
  assert.deepEqual(inviteRolesFor("owner", "summary"), ["reader"]);
  assert.deepEqual(inviteRolesFor("admin", "summary"), ["reader"]);
  assert.deepEqual(inviteRolesFor("writer", "summary"), []);
  assert.equal(canInvite("owner", "summary"), true);
  assert.equal(canInvite("reader", "summary"), false);
  assert.deepEqual(settableRolesFor("owner", "reader", "summary"), []);
  assert.deepEqual(settableRolesFor("owner", "writer", "summary"), ["reader"]);
});

test("newly mapped sharing error codes get specific words", () => {
  for (const code of [
    "code-mismatch",
    "link-invalid",
    "relay-mismatch",
    "bad-name",
    "missing-epoch-key",
    "space-untrusted",
    "space-deleted",
    "relay-unauthorized",
  ]) {
    const word = sharingErrorWord(code);
    assert.notEqual(word.key, "shareErrOther", `${code} has a specific message`);
    assert.equal(word.showCode, false);
  }
});

test("the section shows only when it has something to show", () => {
  const empty = groupSpaces([space({ spaceId: "personal" })]);
  assert.equal(hasSharing(empty, 0), false, "a personal-only account keeps the Sync screens as they are");
  assert.equal(hasSharing(empty, 1), true, "a summary shared with this account shows the section");
  const household = groupSpaces([space({ kind: "household", role: "writer" })]);
  assert.equal(hasSharing(household, 0), true);
  const pending = groupSpaces([space({ waiting: { role: "writer" } })]);
  assert.equal(hasSharing(pending, 0), true);
});

test("join requests are checked only when this account administers a space it keeps", () => {
  assert.equal(hasInvitesToCheck([space({ kind: "household", role: "owner" })]), true);
  assert.equal(hasInvitesToCheck([space({ kind: "summary", role: "admin" })]), true);
  assert.equal(hasInvitesToCheck([space({ kind: "household", role: "writer" })]), false);
  assert.equal(hasInvitesToCheck([space({ kind: null, role: "owner" })]), false);
  assert.equal(hasInvitesToCheck([space({ waiting: "x", role: "owner" })]), false, "a pending join is not kept");
});

test("switching a summary type on or off keeps the adapter's order and drops names it does not know", () => {
  const [month, plan] = SUMMARY_TYPES;
  assert.deepEqual(summariesAfter([], month, true), [month]);
  assert.deepEqual(summariesAfter([plan], month, true), [month, plan]);
  assert.deepEqual(summariesAfter([month, plan], plan, false), [month]);
  assert.deepEqual(summariesAfter([month], month, false), []);
  assert.deepEqual(summariesAfter(["unknown.type", plan], month, true), [month, plan]);
  assert.deepEqual(summariesAfter([month], month, true), [month], "switching on twice is once");
});

test("a safety code reads in groups of four digits, and a typed code is compared by its digits", () => {
  assert.equal(SAFETY_CODE_DIGITS, 40);
  assert.equal(formatSafetyCode(FORTY_DIGITS), "0123 4567 1234 5678 2345 6789 3456 7890 4567 8901");
  assert.equal(formatSafetyCode("12 34"), "1234", "a short code is grouped too");
  assert.equal(formatSafetyCode("   "), "", "a code with no digits is only trimmed");
  assert.equal(formatSafetyCode(" ab "), "ab");
  assert.equal(codeDigits(FORTY_DIGITS), FORTY_DIGITS.replace(/ /g, ""));
  assert.equal(isWholeCode(FORTY_DIGITS), true);
  assert.equal(isWholeCode("0123"), false);
  assert.equal(codeMatches(FORTY_DIGITS.replace(/ /g, ""), FORTY_DIGITS), true, "typed without spaces");
  assert.equal(codeMatches("0123 4567", FORTY_DIGITS), false);
  assert.equal(codeMatches("", ""), false, "an empty typed code never matches");
  assert.equal(canonicalCode(FORTY_DIGITS.replace(/ /g, "")), FORTY_DIGITS, "typed as digits");
  assert.equal(canonicalCode("0123 4567 1234 5678 2345 6789 3456 7890 4567 8901"), FORTY_DIGITS, "typed in fours");
  assert.equal(canonicalCode("  12  "), "12", "a short code is only trimmed");
});

test("each failure code the screens name gets its own words in both languages", () => {
  const named = [
    "space-unknown",
    "personal-space",
    "owner-cannot-leave",
    "member-unknown",
    "same-role",
    "self-role",
    "remove-self",
    "not-allowed",
    "forbidden",
    "keys-not-vouched",
    "log-busy",
    "bad-summary",
    "not-summary-space",
    "join-missing",
    "invite-missing",
    "invite-expired",
    "bad-role",
    "already-in-household",
    "join-needs-empty-ledger",
    "not-set-up",
    "relay-unreachable",
  ];
  for (const code of named) {
    const word = sharingErrorWord(code);
    assert.equal(word.showCode, false, code);
    assert.notEqual(t("en", word.key), "", code);
    assert.notEqual(t("th", word.key), "", code);
  }
  assert.equal(sharingErrorWord("forbidden").key, sharingErrorWord("not-allowed").key);
});

test("a code the screens do not name reads as the general words, with the code under them", () => {
  const word = sharingErrorWord("something-new");
  assert.equal(word.key, "shareErrOther");
  assert.equal(word.showCode, true);
  assert.notEqual(t("th", word.key), "");
});

test("every role has a word in both languages", () => {
  for (const role of ROLES) {
    const key = roleKey(role);
    assert.notEqual(t("en", key), "", role);
    assert.notEqual(t("th", key), "", role);
  }
});

test("a member is shown by their card name, or by their account id when the card has none", () => {
  assert.equal(memberLabel("Ann", "acct_a"), "Ann");
  assert.equal(memberLabel("  Ben  ", "acct_b"), "Ben");
  assert.equal(memberLabel(null, "acct_c"), "acct_c");
  assert.equal(memberLabel("   ", "acct_d"), "acct_d");
});
