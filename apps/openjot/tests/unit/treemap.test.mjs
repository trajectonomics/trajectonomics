import { test } from "node:test";
import assert from "node:assert/strict";
import { squarify } from "../../src/lib/treemap.ts";

const items = (values) => values.map((value, i) => ({ value, item: `i${i}` }));
const area = (rect) => rect.w * rect.h;

function assertInBox(rects, width, height) {
  for (const rect of rects) {
    assert.ok(rect.x >= -1e-9, `x ${rect.x} is left of the box`);
    assert.ok(rect.y >= -1e-9, `y ${rect.y} is above the box`);
    assert.ok(rect.x + rect.w <= width + 1e-9, `right ${rect.x + rect.w} leaves the box`);
    assert.ok(rect.y + rect.h <= height + 1e-9, `bottom ${rect.y + rect.h} leaves the box`);
    assert.ok(rect.w >= 0, `width ${rect.w} is negative`);
    assert.ok(rect.h >= 0, `height ${rect.h} is negative`);
  }
}

function assertNoOverlap(rects) {
  for (let i = 0; i < rects.length; i += 1) {
    for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i];
      const b = rects[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(
        !(overlapX > 1e-6 && overlapY > 1e-6),
        `rects ${i} and ${j} overlap by ${overlapX} x ${overlapY}`
      );
    }
  }
}

test("an empty input gives no rectangles", () => {
  assert.deepEqual(squarify([], 320, 208), []);
});

test("one item fills the box, inset by half the gap on every side", () => {
  const rects = squarify([{ value: 10, item: "only" }], 100, 50);
  assert.equal(rects.length, 1);
  const [rect] = rects;
  assert.equal(rect.item, "only");
  assert.equal(rect.value, 10);
  assert.equal(rect.x, 1);
  assert.equal(rect.y, 1);
  assert.equal(rect.w, 98);
  assert.equal(rect.h, 48);
});

test("with gap 0 the areas follow the values and fill the box", () => {
  const width = 320;
  const height = 208;
  const values = [50, 30, 20, 10, 5, 1];
  const rects = squarify(items(values), width, height, 0);

  assert.equal(rects.length, values.length);
  const total = values.reduce((sum, value) => sum + value, 0);
  const unit = (width * height) / total;

  let sum = 0;
  for (const rect of rects) {
    sum += area(rect);
    assert.ok(
      Math.abs(area(rect) - rect.value * unit) <= 1e-6 * width * height,
      `area ${area(rect)} is not proportional to value ${rect.value}`
    );
  }
  assert.ok(
    Math.abs(sum - width * height) <= 1e-6 * width * height,
    `areas sum to ${sum}, not ${width * height}`
  );
});

test("no rectangle leaves the box and no two overlap", () => {
  const boxes = [
    [320, 208],
    [208, 320],
    [100, 100],
    [1, 1000],
    [1000, 1],
    [56, 36],
  ];
  const values = [42, 17, 9, 9, 4, 3, 2, 1, 0.5, 0.25];
  for (const [width, height] of boxes) {
    for (const gap of [0, 2, 8]) {
      const rects = squarify(items(values), width, height, gap);
      assert.equal(rects.length, values.length, `${width}x${height} gap ${gap}`);
      assertInBox(rects, width, height);
      assertNoOverlap(rects);
    }
  }
});

test("zero and negative values are dropped", () => {
  const rects = squarify(
    [
      { value: 10, item: "keep" },
      { value: 0, item: "zero" },
      { value: -5, item: "negative" },
      { value: Number.NaN, item: "nan" },
    ],
    100,
    100
  );
  assert.deepEqual(
    rects.map((rect) => rect.item),
    ["keep"]
  );
  assert.deepEqual(squarify(items([0, -1]), 100, 100), []);
});

test("the same input gives the same output", () => {
  const input = items([13, 8, 6, 5, 3, 2, 1]);
  const first = squarify(input, 320, 208);
  const second = squarify(input, 320, 208);
  assert.deepEqual(first, second);

  // A reversed copy has the same values, so it sorts to the same layout.
  const reversed = [...input].reverse();
  assert.deepEqual(squarify(reversed, 320, 208), first);
});
