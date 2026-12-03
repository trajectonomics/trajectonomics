import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PERSON_COLORS,
  firstGrapheme,
  hashPersonId,
  personColor,
  personColorIndex,
  personInitial,
} from "../../src/lib/personColor.ts";

function luminance(color) {
  const [r, g, b] = color
    .replace("#", "")
    .match(/.{2}/g)
    .map((pair) => {
      const value = Number.parseInt(pair, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test("there are six fixed colours", () => {
  assert.equal(PERSON_COLORS.length, 6);
  assert.equal(new Set(PERSON_COLORS).size, 6);
  for (const color of PERSON_COLORS) assert.match(color, /^#[0-9a-f]{6}$/);
});

test("white initials clear 3:1 on every Person colour", () => {
  for (const color of PERSON_COLORS) {
    const ratio = contrast("#ffffff", color);
    assert.ok(ratio >= 3, `white on ${color} is ${ratio.toFixed(2)}:1`);
  }
});

test("a Person's colour is stable and comes from the id, not the name", () => {
  for (const id of ["p-ann", "p-ben", "p-office", "person-4f9c", ""]) {
    assert.equal(personColor(id), PERSON_COLORS[personColorIndex(id)]);
    assert.equal(personColor(id), personColor(id));
  }
  assert.equal(hashPersonId("p-ann"), hashPersonId("p-ann"));
  assert.notEqual(hashPersonId("p-ann"), hashPersonId("p-ben"));
});

test("the hash spreads named people across the palette", () => {
  const ids = ["p-ann", "p-ben", "p-office", "p-mali", "p-nok", "p-somchai", "p-lee", "p-fern"];
  const used = new Set(ids.map((id) => personColorIndex(id)));
  assert.ok(used.size >= 3, `ids used ${used.size} colours`);
  for (const id of ids) {
    assert.ok(personColorIndex(id) >= 0 && personColorIndex(id) < PERSON_COLORS.length);
  }
});

test("a Thai first letter is one whole grapheme, not half of one", () => {
  assert.equal(firstGrapheme("แอน"), "แ");
  assert.equal(firstGrapheme("  Ben"), "B");
  assert.equal(personInitial("ann"), "A");
  assert.equal(personInitial("แอน"), "แ");
  assert.equal(firstGrapheme(""), "?");
  assert.equal(firstGrapheme("   "), "?");
});

test("a joining emoji stays one grapheme where Intl.Segmenter exists", () => {
  const family = "👨‍👩‍👧";
  const first = firstGrapheme(`${family} house`);
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    assert.equal(first, family);
  } else {
    assert.ok(first.length > 0);
  }
});
