// The launch plan: the walk/pop choice, its two storage helpers, and the whole animation
// as `launchFrame`. Every check here is a number the screen can be measured against, so
// the "invisible" stand → walk swap and the hero's shrink are not left to timing in a
// browser.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  POP_DONE_MS,
  STAND_BOX,
  WALK_DONE_MS,
  WALK_END_WIDTH,
  WALK_START_WIDTH,
  chooseLaunchVariant,
  launchFrame,
  loadLastWalkDay,
  pictureHeight,
  saveLastWalkDay,
  walkTargetX,
} from "../../src/lib/launchPlan.ts";

const store = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  },
};

beforeEach(() => store.clear());

const hero = { top: 0, left: 0, width: 360, height: 244 };
const geo = {
  viewport: { w: 360, h: 780 },
  hero,
  peekSide: "left",
  peekCentreX: 16 + 112 / 2,
};
const geoRight = { ...geo, peekSide: "right", peekCentreX: 360 - (16 + 112 / 2) };

test("the first cold start of a day walks, the rest of that day pops", () => {
  assert.equal(chooseLaunchVariant("2026-12-03", null), "walk");
  assert.equal(chooseLaunchVariant("2026-12-03", "2026-12-02"), "walk");
  assert.equal(chooseLaunchVariant("2026-12-03", "2026-12-03"), "pop");
  assert.equal(chooseLaunchVariant("2026-12-03", "2026-11-30"), "walk");
});

test("the walk day round-trips through localStorage under openjot_launch_walk_day", () => {
  assert.equal(loadLastWalkDay(), null);
  saveLastWalkDay("2026-12-03");
  assert.equal(store.get("openjot_launch_walk_day"), "2026-12-03");
  assert.equal(loadLastWalkDay(), "2026-12-03");
});

test("an unusable stored walk day loads as none, and a broken storage does not throw", () => {
  for (const raw of ["not a day", "2026-1-1", "", "2026-12-03T00:00:00Z"]) {
    store.set("openjot_launch_walk_day", raw);
    assert.equal(loadLastWalkDay(), null, raw);
  }
  const original = globalThis.window.localStorage;
  globalThis.window.localStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(loadLastWalkDay(), null);
  assert.doesNotThrow(() => saveLastWalkDay("2026-12-03"));
  globalThis.window.localStorage = original;
});

test("the hero is the whole viewport at t=0 and the real hero's rect at the end", () => {
  const start = launchFrame("walk", 0, geo);
  assert.deepEqual(start.hero, { top: 0, left: 0, width: 360, height: 780 });
  assert.deepEqual(launchFrame("walk", WALK_DONE_MS, geo).hero, hero);
  assert.deepEqual(launchFrame("walk", 5000, geo).hero, hero);

  const popStart = launchFrame("pop", 0, geo);
  assert.deepEqual(popStart.hero, { top: 0, left: 0, width: 360, height: 780 });
  assert.deepEqual(launchFrame("pop", POP_DONE_MS, geo).hero, hero);
});

test("the stand → walk swap keeps the head the same height, within a pixel", () => {
  const before = launchFrame("walk", 1229.999, geo);
  const after = launchFrame("walk", 1230, geo);
  assert.equal(before.picture, "stand");
  assert.equal(after.picture, "walk");
  assert.equal(before.width, STAND_BOX);
  assert.equal(after.width, WALK_START_WIDTH);

  // wave-blank.webp: 188/340 of its drawn 160px height. walk.webp: 200/365 of its
  // height at 106px wide (365/240 of the width).
  const standHead = 160 * (188 / 340);
  const walkHead = WALK_START_WIDTH * (365 / 240) * (200 / 365);
  assert.ok(Math.abs(standHead - walkHead) < 1, `${standHead} vs ${walkHead}`);
  assert.ok(Math.abs(pictureHeight("stand", STAND_BOX) - 160) < 0.001);
});

test("the walk ends at the Home peek's centre, 4px toward the screen centre, on both sides", () => {
  const left = launchFrame("walk", 2530, geo);
  assert.equal(left.x, walkTargetX(geo));
  assert.equal(left.x, 72 + 4);
  assert.equal(left.width, WALK_END_WIDTH);
  assert.equal(left.feet, hero.height - 4);

  const right = launchFrame("walk", 2530, geoRight);
  assert.equal(right.x, walkTargetX(geoRight));
  assert.equal(right.x, 288 - 4);
  assert.equal(right.feet, hero.height - 4);
});

test("the walk turns to face the side it walks to", () => {
  assert.equal(launchFrame("walk", 2000, geo).mirror, true);
  assert.equal(launchFrame("walk", 2000, geoRight).mirror, false);
  // The stand and the peek are not mirrored.
  assert.equal(launchFrame("walk", 800, geo).mirror, false);
  assert.equal(launchFrame("pop", 300, geo).mirror, false);
});

test("the robot steps down behind the hero's bottom edge, and the overlay fades", () => {
  const sink = launchFrame("walk", 2650, geo);
  assert.equal(sink.clipped, true);
  assert.ok(sink.feet > hero.height);
  assert.ok(sink.overlayOpacity < 1);
  assert.equal(launchFrame("walk", 2529, geo).clipped, false);
});

test("the whole robot is behind the edge before the PeekRobot takes over", () => {
  const last = launchFrame("walk", WALK_DONE_MS - 0.001, geo);
  const top = last.feet - last.lift - pictureHeight(last.picture, last.width);
  assert.ok(top >= hero.top + hero.height - 0.5, `top ${top} vs hero bottom ${hero.top + hero.height}`);
});

test("no hello rock: between the happy eyes and the crouch the robot holds still", () => {
  for (let t = 770; t < 1000; t += 10) {
    const frame = launchFrame("walk", t, geo);
    assert.deepEqual({ sx: frame.sx, sy: frame.sy, lift: frame.lift }, { sx: 1, sy: 1, lift: 0 }, `t=${t}`);
  }
  // Happy eyes at 770, the glance at 840: no hello pause in between.
  assert.equal(launchFrame("walk", 800, geo).expression, "happy");
  assert.equal(launchFrame("walk", 840, geo).expression, "lookLeft");
});

test("done is false before the end and true at and after it", () => {
  assert.equal(launchFrame("walk", WALK_DONE_MS - 1, geo).done, false);
  assert.equal(launchFrame("walk", WALK_DONE_MS, geo).done, true);
  assert.equal(launchFrame("walk", 6000, geo).done, true);

  assert.equal(launchFrame("pop", POP_DONE_MS - 1, geo).done, false);
  assert.equal(launchFrame("pop", POP_DONE_MS, geo).done, true);
  assert.equal(launchFrame("pop", 6000, geo).done, true);
});

test("the pop's bust is fully below the viewport's bottom edge at 900ms", () => {
  const ducked = launchFrame("pop", 900, geo);
  const top = ducked.feet - pictureHeight(ducked.picture, ducked.width);
  assert.ok(top >= geo.viewport.h, `top ${top} vs viewport ${geo.viewport.h}`);
  // At rest its body meets that edge, and at 0 it is out of sight entirely.
  assert.equal(launchFrame("pop", 500, geo).feet, geo.viewport.h);
  const start = launchFrame("pop", 0, geo);
  assert.ok(start.feet - pictureHeight(start.picture, start.width) >= geo.viewport.h);
});

test("Home's content rises and fades in, and is fully in place when it finishes", () => {
  for (const [variant, done, offsetDone] of [
    ["walk", WALK_DONE_MS, WALK_DONE_MS],
    ["pop", POP_DONE_MS, 1350],
  ]) {
    assert.deepEqual(
      {
        offset: launchFrame(variant, 0, geo).contentOffset,
        opacity: launchFrame(variant, 0, geo).contentOpacity,
      },
      { offset: 60, opacity: 0 },
    );
    // The pop finishes its rise 50ms after it is done; Home takes the final 0/1 at once.
    assert.equal(launchFrame(variant, done, geo).contentOpacity, 1);
    assert.ok(launchFrame(variant, done, geo).contentOffset < 0.5);
    assert.deepEqual(
      {
        offset: launchFrame(variant, offsetDone, geo).contentOffset,
        opacity: launchFrame(variant, offsetDone, geo).contentOpacity,
      },
      { offset: 0, opacity: 1 },
    );
  }
});
