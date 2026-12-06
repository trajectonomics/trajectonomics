import { test } from "node:test";
import assert from "node:assert/strict";
import { homeGestureStart } from "../../src/lib/homeGesture.ts";

// Node has no DOM, so a fake element answers `closest` the way a browser would:
// `kinds` lists the element itself and its ancestors, and a selector part
// matches either a tag (`button`) or an attribute (`[data-swipe-row]`).
function fakeEl(...kinds) {
  return {
    closest(selector) {
      const parts = selector.split(",").map((part) => part.trim());
      const hit = kinds.find((kind) => parts.some((part) => matchesPart(kind, part)));
      return hit === undefined ? null : { kind: hit };
    },
  };
}

function matchesPart(kind, part) {
  const attribute = /^\[(.*)\]$/.exec(part);
  return kind === (attribute ? attribute[1] : part);
}

test("a plain area at the top allows both the pull and the month swipe", () => {
  assert.deepEqual(homeGestureStart(fakeEl("div", "main"), true), {
    pull: true,
    monthSwipe: true,
  });
});

test("a touch on a record row still pulls, so the month with records can scan", () => {
  assert.deepEqual(homeGestureStart(fakeEl("button", "data-swipe-row", "div", "main"), true), {
    pull: true,
    monthSwipe: false,
  });
});

test("a button or a link still pulls, but keeps its own tap and month swipe", () => {
  for (const kind of ["button", "a"]) {
    assert.deepEqual(homeGestureStart(fakeEl(kind, "div", "main"), true), {
      pull: true,
      monthSwipe: false,
    });
  }
});

test("the row's delete button only pulls too", () => {
  assert.deepEqual(homeGestureStart(fakeEl("button", "data-swipe-row", "div"), true), {
    pull: true,
    monthSwipe: false,
  });
});

test("text entry starts neither, so typing keeps its own drag", () => {
  for (const kind of ["input", "textarea", "select", "contenteditable"]) {
    assert.deepEqual(homeGestureStart(fakeEl(kind, "div", "main"), true), {
      pull: false,
      monthSwipe: false,
    });
  }
});

test("a text field inside a record row is still text entry", () => {
  assert.deepEqual(homeGestureStart(fakeEl("input", "data-swipe-row", "div"), true), {
    pull: false,
    monthSwipe: false,
  });
});

test("no target starts nothing", () => {
  assert.deepEqual(homeGestureStart(null, true), { pull: false, monthSwipe: false });
});

test("a touch on the announcements track keeps the month still, and the pull still follows the top", () => {
  assert.deepEqual(homeGestureStart(fakeEl("div", "data-home-announcements", "main"), true), {
    pull: true,
    monthSwipe: false,
  });
  assert.deepEqual(homeGestureStart(fakeEl("div", "data-home-announcements", "main"), false), {
    pull: false,
    monthSwipe: false,
  });
});

test("a drag starting below the top keeps the month swipe but cannot pull", () => {
  assert.deepEqual(homeGestureStart(fakeEl("div", "main"), false), {
    pull: false,
    monthSwipe: true,
  });
  assert.deepEqual(homeGestureStart(fakeEl("button", "data-swipe-row", "div"), false), {
    pull: false,
    monthSwipe: false,
  });
});
