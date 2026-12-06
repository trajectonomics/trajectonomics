import { test } from "node:test";
import assert from "node:assert/strict";
import { slideIndexAt } from "../../src/lib/announcementCarousel.ts";

// A phone-width track with the carousel's 8px gap.
const WIDTH = 380;
const GAP = 8;

test("the track rests on the first slide at the start and after a short nudge", () => {
  assert.equal(slideIndexAt(0, WIDTH, GAP, 4), 0);
  assert.equal(slideIndexAt(20, WIDTH, GAP, 4), 0);
});

test("each full-width slide sits one width and one gap apart", () => {
  for (let index = 0; index < 4; index += 1) {
    assert.equal(slideIndexAt(index * (WIDTH + GAP), WIDTH, GAP, 4), index);
  }
});

test("a fling lands on the nearer slide", () => {
  assert.equal(slideIndexAt(0.49 * (WIDTH + GAP), WIDTH, GAP, 4), 0);
  assert.equal(slideIndexAt(0.51 * (WIDTH + GAP), WIDTH, GAP, 4), 1);
});

test("the index never leaves the slides that exist", () => {
  assert.equal(slideIndexAt(-WIDTH, WIDTH, GAP, 3), 0);
  assert.equal(slideIndexAt(9 * (WIDTH + GAP), WIDTH, GAP, 3), 2);
  assert.equal(slideIndexAt(WIDTH, WIDTH, GAP, 0), 0);
});

test("an unmeasured track stays on the first slide", () => {
  assert.equal(slideIndexAt(120, 0, 0, 4), 0);
});
