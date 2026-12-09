import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countLabel,
  slipRereadAttachedToast,
  slipRereadRemovedToast,
} from "../../src/lib/countLabel.ts";

test("one takes the one key and any other count takes the many key", () => {
  assert.equal(countLabel(1, "en", "feedbackCharactersOne", "feedbackCharacters"), "1 character");
  assert.equal(countLabel(0, "en", "feedbackCharactersOne", "feedbackCharacters"), "0 characters");
  assert.equal(countLabel(2, "en", "feedbackCharactersOne", "feedbackCharacters"), "2 characters");
});

test("the count fills {n} and {count}, and vars fill the rest", () => {
  assert.equal(
    countLabel(1, "en", "categoryRecordsSummaryOne", "categoryRecordsSummary", {
      total: "฿1,000",
    }),
    "฿1,000 total · 1 record",
  );
  assert.equal(
    countLabel(3, "en", "categoryRecordsSummaryOne", "categoryRecordsSummary", {
      total: "฿1,000",
    }),
    "฿1,000 total · 3 records",
  );
});

test("every English pair reads as one for one", () => {
  assert.equal(countLabel(1, "en", "slipRereadDoneOne", "slipRereadDone"), "Updated 1 record");
  assert.equal(
    countLabel(1, "en", "slipRereadBodyOne", "slipRereadBody"),
    "Shop names and slip notes come through in full now. Re-read 1 old slip?",
  );
  assert.equal(
    countLabel(1, "en", "slipRereadRemovedOne", "slipRereadRemoved"),
    "Removed 1 non-slip",
  );
  assert.equal(
    countLabel(1, "en", "importedSlipsOne", "importedSlips"),
    "Imported 1 new slip!",
  );
  assert.equal(
    countLabel(1, "en", "autoCategorizedRecordsOne", "autoCategorizedRecords"),
    "Auto-categorized 1 record!",
  );
  assert.equal(
    countLabel(1, "en", "accountOtherPhonesOne", "accountOtherPhones"),
    "Signed in on 1 phone. Records stay on each phone unless you set up Sync with your own server.",
  );
});

test("Thai has no plural form, so the one key reads as the many", () => {
  assert.equal(
    countLabel(1, "th", "slipRereadDoneOne", "slipRereadDone"),
    "อัปเดตแล้ว 1 รายการ",
  );
  assert.equal(
    countLabel(2, "th", "slipRereadDoneOne", "slipRereadDone"),
    "อัปเดตแล้ว 2 รายการ",
  );
  assert.equal(
    countLabel(1, "th", "feedbackCharactersOne", "feedbackCharacters"),
    "1 ตัวอักษร",
  );
});

test("the slip re-read banners count every part", () => {
  assert.equal(
    slipRereadAttachedToast(1, 1, "en"),
    "Updated 1 record · Transfers 1 · Slips attached",
  );
  assert.equal(
    slipRereadAttachedToast(2, 4, "en"),
    "Updated 2 records · Transfers 4 · Slips attached",
  );
  assert.equal(
    slipRereadRemovedToast(1, 1, 1, "en"),
    "Updated 1 record · Transfers 1 · Removed 1 non-slip",
  );
  assert.equal(
    slipRereadRemovedToast(3, 2, 4, "en"),
    "Updated 3 records · Transfers 2 · Removed 4 non-slips",
  );
  assert.equal(
    slipRereadAttachedToast(1, 2, "th"),
    "อัปเดตแล้ว 1 รายการ · โอนเงิน 2 · แนบสลิปแล้ว",
  );
  assert.equal(
    slipRereadRemovedToast(1, 2, 3, "th"),
    "อัปเดตแล้ว 1 รายการ · โอนเงิน 2 · ลบที่ไม่ใช่สลิป 3",
  );
});
