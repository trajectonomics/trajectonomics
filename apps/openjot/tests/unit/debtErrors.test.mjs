import { test } from "node:test";
import assert from "node:assert/strict";
import { installLoadHooks } from "./helpers/load-hooks.mjs";

installLoadHooks();

const { messageFor } = await import("../../src/lib/debtErrors.ts");

test("a known backend error becomes the app's line in the app's language", () => {
  assert.equal(messageFor("person_has_open_debts", "en", "Ann"), "Settle Ann's debts first");
  assert.equal(messageFor("person_has_open_debts", "th", "Ann"), "ปิดยอดของ Ann ก่อน");
  assert.equal(
    messageFor("debts_exceed_amount", "en"),
    "The owed amounts are more than the record.",
  );
  assert.equal(
    messageFor(new Error("debt_has_paybacks"), "th"),
    "มีการคืนเงินบางส่วนแล้ว จึงลบไม่ได้",
  );
});

test("every mapped error is translated, never shown as its backend code", () => {
  const errors = [
    "person_has_open_debts",
    "debts_exceed_amount",
    "debt_has_paybacks",
    "debts_need_spending",
    "invalid_name",
    "nothing_owed",
    "unknown_person",
    "unknown_debt",
    "invalid_debt",
    "invalid_amount",
    "invalid_payback",
    "payback_needs_income",
    "debt_kind_mismatch",
    "payback_with_debts",
    "invalid_phone",
    "invalid_note",
    "invalid_photo",
  ];
  for (const code of errors) {
    for (const lang of ["en", "th"]) {
      const message = messageFor(code, lang);
      assert.equal(typeof message, "string", code);
      assert.ok(message.length > 0, code);
      assert.notEqual(message, code, code);
      assert.ok(!message.includes("_"), `${code} in ${lang}: ${message}`);
    }
  }
});

test("an unexpected error is shown as it came", () => {
  assert.equal(messageFor("backend exploded", "en"), "backend exploded");
  assert.equal(messageFor(new Error("disk full"), "th"), "disk full");
  assert.equal(messageFor(42, "en"), "42");
  assert.equal(messageFor(null, "en"), "Something went wrong");
  assert.equal(messageFor(undefined, "th"), "เกิดข้อผิดพลาด");
  assert.equal(messageFor("   ", "en"), "Something went wrong");
});

test("the name is only filled into a line that carries the placeholder", () => {
  assert.equal(messageFor("person_has_open_debts", "en", ""), "Settle {name}'s debts first");
  assert.equal(messageFor("invalid_name", "en", "Ann"), "Type a name.");
  assert.equal(messageFor("backend exploded", "en", "Ann"), "backend exploded");
});
