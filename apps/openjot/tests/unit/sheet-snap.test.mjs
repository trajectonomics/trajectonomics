import { test } from "node:test";
import assert from "node:assert/strict";
import { SHEET_REST_SHARE, sheetHalfOffset, snapSheetOffset } from "../../src/lib/sheetSnap.ts";

const VIEWPORT = 915;

test("a sheet about the rest share or shorter has no resting stop", () => {
  assert.equal(sheetHalfOffset(400, VIEWPORT), null);
  assert.equal(sheetHalfOffset(457, VIEWPORT), null);
  assert.equal(sheetHalfOffset(0, VIEWPORT), null);
});

test("a tall sheet rests with the rest share of the viewport showing", () => {
  const half = sheetHalfOffset(1200, VIEWPORT);
  assert.equal(half, 633);
  assert.ok(Math.abs(1200 - half - VIEWPORT * SHEET_REST_SHARE) <= 0.5);
});

test("the resting stop is 62% of the viewport, not half", () => {
  assert.equal(SHEET_REST_SHARE, 0.62);
  const rest = sheetHalfOffset(900, VIEWPORT);
  assert.equal(rest, 333);
  assert.equal(900 - rest, Math.round(VIEWPORT * SHEET_REST_SHARE));
});

test("a fast upward fling opens the sheet fully", () => {
  const half = sheetHalfOffset(1200, VIEWPORT);
  assert.equal(snapSheetOffset(half, -1.2, 1200, VIEWPORT), 0);
  assert.equal(snapSheetOffset(100, -1.2, 1200, VIEWPORT), 0);
});

test("a fast downward fling from half closes the sheet", () => {
  const half = sheetHalfOffset(1200, VIEWPORT);
  assert.equal(snapSheetOffset(half, 1.2, 1200, VIEWPORT), 1200);
});

test("a slow release near half rests at half", () => {
  const half = sheetHalfOffset(1200, VIEWPORT);
  assert.equal(snapSheetOffset(half, 0, 1200, VIEWPORT), half);
  assert.equal(snapSheetOffset(half + 40, 0, 1200, VIEWPORT), half);
});

test("a slow release near fully open or closed lands there", () => {
  assert.equal(snapSheetOffset(20, 0, 1200, VIEWPORT), 0);
  assert.equal(snapSheetOffset(1180, 0, 1200, VIEWPORT), 1200);
});

test("without a half stop the old two-way threshold still holds", () => {
  assert.equal(snapSheetOffset(100, 0, 400, VIEWPORT), 0);
  assert.equal(snapSheetOffset(200, 0, 400, VIEWPORT), 400);
});
