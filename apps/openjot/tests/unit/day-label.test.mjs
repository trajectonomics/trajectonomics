import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLabel } from "../../src/lib/dayLabel.ts";

test("Today is translated in both languages", () => {
  assert.equal(dayLabel("Today", "en"), "Today");
  assert.equal(dayLabel("Today", "th"), "วันนี้");
});

test("Thai weekdays use the short Thai form", () => {
  assert.equal(dayLabel("Tue", "th"), "อ.");
  assert.equal(dayLabel("Mon", "th"), "จ.");
  assert.equal(dayLabel("Sun", "th"), "อา.");
});

test("English weekdays pass through unchanged", () => {
  assert.equal(dayLabel("Tue", "en"), "Tue");
  assert.equal(dayLabel("Sat", "en"), "Sat");
});

test("an unknown day passes through unchanged in both languages", () => {
  assert.equal(dayLabel("Xyz", "th"), "Xyz");
  assert.equal(dayLabel("Xyz", "en"), "Xyz");
});
