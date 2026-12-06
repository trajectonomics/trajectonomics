import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COMPARE_SIDE_WIDTH,
  STICKY_PEEK_CLEARANCE,
  STICKY_PEEK_WIDTH,
  sidePeekHeight,
  stickyPeekLeft,
} from "../../src/lib/peek.ts";

// The widths below are the compact header as Chrome laid it out for tests/screenshots/fixture.mjs
// at 360 and 412px wide: a 16px padding on each side, and the month/total block and Summary
// button measured from their boxes. They are what makes the "hide rather than overlap" rule
// observable at a real phone width.
const EN_412 = { width: 380, textWidth: 154.796875, buttonWidth: 105.59375 };
const EN_360 = { width: 328, textWidth: 154.796875, buttonWidth: 105.59375 };
const TH_360 = { width: 328, textWidth: 125.25, buttonWidth: 69.0625 };

/** The room left between the robot (at `left`) and the text and the button. */
function gaps({ width, textWidth, buttonWidth }, left) {
  return {
    text: left - textWidth,
    button: width - buttonWidth - (left + STICKY_PEEK_WIDTH),
  };
}

test("compare: the strip reserves the side art's full height, so nothing is cropped", () => {
  // side-wave.webp and side-curious.webp are 157x279; at the 104px Summary draws them, the
  // picture is 184.8px tall, and the old fixed h-36 (144px) cut off the lower body.
  assert.equal(sidePeekHeight(), sidePeekHeight(COMPARE_SIDE_WIDTH));
  assert.equal(sidePeekHeight(104), 185);
  assert.equal(sidePeekHeight(52), 93);
  assert.equal(sidePeekHeight(157), 279);
});

test("sticky: on a 412px header the peek sits centred between the text and the button", () => {
  const left = stickyPeekLeft(EN_412);
  assert.notEqual(left, null);
  const room = gaps(EN_412, left);
  assert.ok(room.text > STICKY_PEEK_CLEARANCE * 2);
  assert.ok(room.button > STICKY_PEEK_CLEARANCE * 2);
  // Centred: the two gaps match to a sub-pixel.
  assert.ok(Math.abs(room.text - room.button) < 0.001);
  // Inside the empty stretch, clear of both neighbours.
  assert.ok(left >= EN_412.textWidth);
  assert.ok(left + STICKY_PEEK_WIDTH <= EN_412.width - EN_412.buttonWidth);
});

test("sticky: a 360px header in Thai has room for the peek", () => {
  const left = stickyPeekLeft(TH_360);
  assert.notEqual(left, null);
  const room = gaps(TH_360, left);
  assert.ok(room.text >= STICKY_PEEK_CLEARANCE);
  assert.ok(room.button >= STICKY_PEEK_CLEARANCE);
});

test("sticky: a 360px header in English is too narrow, so the peek hides", () => {
  // "Total Spending 22,256.75 ฿" and the Summary pill leave 67.6px between them: less than
  // the robot and its clearance. Hiding, not overlapping, is the rule.
  assert.equal(EN_360.width - EN_360.textWidth - EN_360.buttonWidth, 67.609375);
  assert.equal(stickyPeekLeft(EN_360), null);
});

test("sticky: the peek is accepted exactly when the clearance fits, and not a pixel less", () => {
  const width = 328;
  const textWidth = 122;
  const buttonWidth = 122;
  const free = width - textWidth - buttonWidth;
  assert.equal(free, STICKY_PEEK_WIDTH + STICKY_PEEK_CLEARANCE * 2);
  const left = stickyPeekLeft({ width, textWidth, buttonWidth });
  assert.equal(left, textWidth + STICKY_PEEK_CLEARANCE);
  // One pixel narrower and there is no room for it.
  assert.equal(stickyPeekLeft({ width: width - 1, textWidth, buttonWidth }), null);
});

const {
  HOME_PEEK_WIDTH,
  PEEK_BOB_LIFT,
  PEEK_WIDTH,
  homeMovingDrop,
  peekDrop,
  peekDropAt,
  peekHeight,
  peekHeightAt,
  peekVisibleHeight,
} = await import("../../src/lib/peek.ts");

function close(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 0.001, `${label}: ${actual} vs ${expected}`);
}

test("each picture's height follows its own file and the width it is drawn at", () => {
  close(peekHeight("info"), (PEEK_WIDTH * 288) / 330, "info at 96");
  close(peekHeight("work"), (PEEK_WIDTH * 314) / 330, "work at 96");
  close(peekHeightAt("info", 330), 288, "info at its own width");
  close(peekHeightAt("work", 165), 157, "work at half width");
  assert.equal(peekHeight("info"), peekHeightAt("info"));
  assert.equal(peekDrop("info"), peekDropAt("info"));
});

test("the picture drops by its transparent margin plus the bob, so no gap opens", () => {
  // The info bust is cropped at the body's bottom edge: only the bob's 3px is hidden.
  assert.equal(peekDrop("info"), PEEK_BOB_LIFT);
  // The work picture has 17 empty rows of 314, scaled to the drawn height, plus the bob.
  close(peekDrop("work"), (peekHeight("work") * 17) / 314 + PEEK_BOB_LIFT, "work drop");
  assert.ok(peekDrop("work") > peekDrop("info"));
  close(peekDropAt("work", 330), 17 + PEEK_BOB_LIFT, "work at its own width");
});

test("the visible body is the picture's height less its drop", () => {
  close(peekVisibleHeight("info"), peekHeight("info") - peekDrop("info"), "info visible");
  close(peekVisibleHeight("work"), peekHeight("work") - peekDrop("work"), "work visible");
  assert.ok(peekVisibleHeight("work") > peekVisibleHeight("info"));
});

test("the Home pull and scan pictures hide the lower 30% behind the hero's edge", () => {
  close(homeMovingDrop(), ((HOME_PEEK_WIDTH * 293) / 240) * 0.3, "home default");
  close(homeMovingDrop(240), 293 * 0.3, "home at the picture's own width");
  assert.ok(homeMovingDrop(240) > homeMovingDrop(120));
});
