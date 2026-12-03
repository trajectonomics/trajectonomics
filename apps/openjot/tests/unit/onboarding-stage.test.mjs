// The onboarding band: the clamps that size it, the robot's spot on it, and the step-change
// walk as `stepWalkFrame`. Every check is a number the screen can be measured against, so the
// head-matched swap and the band's easing are pinned without a browser or a clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ROBOT_FEET_GAP,
  SHORT_ROBOT_BOX,
  STAGE_WALK_MS,
  TALL_ROBOT_BOX,
  WAVE_TRAVEL_PX,
  bandHeight,
  bandRect,
  robotBox,
  robotSpot,
  restPicture,
  stageStart,
  stepWalkFrame,
  walkWidth,
} from "../../src/lib/onboardingStage.ts";

const stage = (h = 780, topBarH = 48) => ({ viewport: { w: 360, h }, topBarH });
const walk = (t, from, to, direction = "forward", options = {}) =>
  stepWalkFrame(t, from, to, direction, options.stage ?? stage());

/** The head's height in either standing art, from the files' own proportions. */
function headHeight(frame) {
  if (frame.picture === "walk") return frame.width * (200 / 240);
  return frame.width * (188 / 340);
}

test("the tall band is 46% of the viewport, clamped to 300–420", () => {
  assert.equal(bandHeight("welcome", 780), 780 * 0.46);
  assert.equal(bandHeight("done", 780), 780 * 0.46);
  assert.equal(bandHeight("welcome", 480), 300);
  assert.equal(bandHeight("welcome", 1200), 420);
});

test("the short band is 30%, clamped to 200–270", () => {
  for (const step of ["private", "scan", "setup", "permission"]) {
    assert.equal(bandHeight(step, 780), 234, step);
    assert.equal(bandHeight(step, 480), 200, step);
    assert.equal(bandHeight(step, 1200), 270, step);
  }
});

test("the tall steps use the 160px stand box; short steps shrink to fit under the top bar", () => {
  assert.equal(robotBox("welcome", 358.8, 48), TALL_ROBOT_BOX);
  assert.equal(robotBox("done", 300, 60), TALL_ROBOT_BOX);
  // 234 - 48 - 34 = 152, capped at 144.
  assert.equal(robotBox("private", 234, 48), SHORT_ROBOT_BOX);
  // A phone that short leaves 200 for the band: 200 - 60 - 34 = 106.
  assert.equal(robotBox("private", 200, 60), 106);
  // Never negative, even when the top bar eats the whole band.
  assert.equal(robotBox("private", 200, 400), 0);
});

test("the robot stands centred, its feet 22px above the band's bottom edge", () => {
  const spot = robotSpot("welcome", { w: 360, h: 780 });
  assert.equal(spot.x, 180);
  assert.equal(spot.feet, bandHeight("welcome", 780) - ROBOT_FEET_GAP);
  const short = robotSpot("private", { w: 360, h: 780 });
  assert.equal(short.x, 180);
  assert.equal(short.feet, bandHeight("private", 780) - ROBOT_FEET_GAP);
});

test("a band rect is the full width from the top, and a stage start rides on it", () => {
  const viewport = { w: 360, h: 780 };
  assert.deepEqual(bandRect("welcome", viewport), {
    top: 0,
    left: 0,
    width: 360,
    height: bandHeight("welcome", 780),
  });
  const start = stageStart("done", viewport, 48);
  assert.deepEqual(start.hero, bandRect("done", viewport));
  assert.equal(start.x, 180);
  assert.equal(start.feet, bandHeight("done", 780) - ROBOT_FEET_GAP);
  assert.equal(start.standBox, TALL_ROBOT_BOX);
});

test("the walk art's head matches the stand's at both box sizes", () => {
  for (const box of [TALL_ROBOT_BOX, SHORT_ROBOT_BOX]) {
    const standHead = box * (188 / 340);
    const walkHead = walkWidth(box) * (200 / 240);
    assert.ok(Math.abs(standHead - walkHead) < 0.2, `${box}: ${standHead} vs ${walkHead}`);
  }
});

test("at 0 the frame is the source step's band and spot, at 730 the target's", () => {
  for (const [from, to] of [
    ["welcome", "private"],
    ["private", "scan"],
    ["setup", "permission"],
    ["permission", "done"],
    ["done", "permission"],
  ]) {
    const first = walk(0, from, to);
    assert.equal(first.bandHeight, bandHeight(from, 780), `${from}→${to} at 0`);
    assert.equal(first.feet, bandHeight(from, 780) - ROBOT_FEET_GAP, `${from}→${to} at 0`);

    const last = walk(STAGE_WALK_MS, from, to);
    assert.equal(last.bandHeight, bandHeight(to, 780), `${from}→${to} at 730`);
    assert.equal(last.feet, bandHeight(to, 780) - ROBOT_FEET_GAP, `${from}→${to} at 730`);
    assert.equal(last.width, robotBox(to, bandHeight(to, 780), 48), `${from}→${to} at 730`);
    assert.equal(last.sx, 1);
    assert.equal(last.lift, 0);
    assert.equal(last.done, true);
  }
});

test("done is false before 730ms and never comes early", () => {
  for (let t = 0; t < STAGE_WALK_MS; t += 10) assert.equal(walk(t, "welcome", "private").done, false);
  assert.equal(walk(STAGE_WALK_MS - 0.001, "welcome", "private").done, false);
});

test("the swapped-in walk art is head-matched at both swaps, within a pixel", () => {
  // Both ends rest on the standing pose, so the stand's own box sets the head on each side
  // of the swap: the walk art only has to be drawn at the head-matched width.
  for (const [from, to] of [
    ["welcome", "private"],
    ["private", "setup"],
    ["permission", "welcome"],
  ]) {
    const standing = walk(89.999, from, to);
    const walking = walk(90, from, to);
    assert.equal(standing.picture, "stand", `${from}→${to} at 90`);
    assert.equal(walking.picture, "walk", `${from}→${to} at 90`);
    assert.ok(Math.abs(headHeight(standing) - headHeight(walking)) < 1, `${from}→${to} at 90`);

    const stillWalking = walk(619.999, from, to);
    const landed = walk(620, from, to);
    assert.equal(stillWalking.picture, "walk", `${from}→${to} at 620`);
    assert.equal(landed.picture, "stand", `${from}→${to} at 620`);
    assert.ok(Math.abs(headHeight(stillWalking) - headHeight(landed)) < 1, `${from}→${to} at 620`);
  }
});

test("forward walks face right, back walks mirror the art", () => {
  assert.equal(walk(300, "welcome", "private", "forward").mirror, false);
  assert.equal(walk(300, "private", "welcome", "back").mirror, true);
  assert.equal(walk(300, "welcome", "private", "back").mirror, true);
  // The standing and happy poses are never mirrored.
  assert.equal(walk(0, "private", "welcome", "back").mirror, false);
  assert.equal(walk(STAGE_WALK_MS, "private", "welcome", "back").mirror, false);
});

test("the swap squashes in, the hop lifts at 90 and 540, and both settle by the end", () => {
  const at = (t) => walk(t, "welcome", "private");
  assert.equal(at(0).lift, 0);
  assert.equal(at(90).lift, 8);
  assert.equal(at(200).lift, 0);
  assert.equal(at(540).lift, 0);
  assert.equal(at(620).lift, 8);
  assert.equal(at(STAGE_WALK_MS).lift, 0);

  assert.equal(at(0).sx, 1);
  assert.equal(at(90).sx, 0.6);
  assert.equal(at(200).sx, 1);
  assert.equal(at(619.999).sx, 1);
  assert.equal(at(620).sx, 0.6);
  assert.equal(at(STAGE_WALK_MS).sx, 1);
  // The pose is drawn from its bottom centre, so a squash never moves its feet.
  assert.equal(at(90).feet, at(89.999).feet);
});

test("the eyes glance the way the step goes, and the walk rests on the target's pose", () => {
  assert.equal(walk(0, "welcome", "private").expression, "lookRight");
  assert.equal(walk(0, "private", "welcome", "back").expression, "lookLeft");
  assert.equal(walk(STAGE_WALK_MS, "welcome", "private").expression, "neutral");
  assert.equal(walk(STAGE_WALK_MS, "welcome", "private").picture, "stand");

  // The scan step rests on the scanning picture, the done step on the happy one.
  assert.equal(walk(STAGE_WALK_MS, "setup", "scan").picture, "scan");
  assert.equal(walk(STAGE_WALK_MS, "permission", "done").picture, "happy");
  assert.equal(walk(0, "scan", "setup").picture, "scan");
});

test("the waves slide against the walk, then settle back to their resting place", () => {
  assert.equal(walk(0, "welcome", "private").waveOffset, 0);
  assert.equal(walk(540, "welcome", "private").waveOffset, -WAVE_TRAVEL_PX);
  assert.equal(walk(540, "private", "welcome", "back").waveOffset, WAVE_TRAVEL_PX);
  assert.equal(walk(STAGE_WALK_MS, "welcome", "private").waveOffset, 0);
  assert.equal(walk(STAGE_WALK_MS, "private", "welcome", "back").waveOffset, 0);
  // It never overshoots.
  for (let t = 0; t <= STAGE_WALK_MS; t += 10) {
    assert.ok(Math.abs(walk(t, "welcome", "private").waveOffset) <= WAVE_TRAVEL_PX);
  }
});

test("the step walk is reversible: back from the same steps retraces the band", () => {
  for (let t = 120; t <= 540; t += 20) {
    const forward = walk(t, "welcome", "private");
    const back = walk(t, "private", "welcome", "back");
    assert.ok(Math.abs(forward.bandHeight + back.bandHeight - bandHeight("welcome", 780) - bandHeight("private", 780)) < 1e-9);
    assert.equal(forward.feet, forward.bandHeight - ROBOT_FEET_GAP);
    assert.equal(back.feet, back.bandHeight - ROBOT_FEET_GAP);
  }
});

test("a restart continues the interrupted walk's band, width and feet", () => {
  // Two Next taps 250ms apart: the second walk opens on the frame the first one was drawn
  // at, then eases to its own target, so the band never snaps back to the step's rest.
  const interrupted = walk(250, "welcome", "private");
  const restarted = stepWalkFrame(0, "private", "scan", "forward", stage(), interrupted);
  assert.ok(Math.abs(restarted.bandHeight - interrupted.bandHeight) <= 0.5);
  assert.ok(Math.abs(restarted.width - interrupted.width) <= 0.5);
  assert.ok(Math.abs(restarted.feet - interrupted.feet) <= 0.5);
  // It keeps walking (the interrupted frame was mid-walk) and lands on the new step.
  assert.equal(restarted.picture, "walk");
  assert.equal(restarted.sx, 1);
  const landed = stepWalkFrame(STAGE_WALK_MS, "private", "scan", "forward", stage(), interrupted);
  assert.equal(landed.bandHeight, bandHeight("scan", 780));
  assert.equal(landed.feet, bandHeight("scan", 780) - ROBOT_FEET_GAP);
  assert.equal(landed.picture, restPicture("scan"));
});

test("a restart from a resting frame keeps that pose until the walk swaps it", () => {
  // Interrupted before the 90ms swap: the frame still draws the standing pose, and the
  // restart opens on the same picture and box, so the head never jumps.
  const interrupted = walk(40, "welcome", "private");
  assert.equal(interrupted.picture, "stand");
  const restarted = stepWalkFrame(0, "welcome", "private", "back", stage(), interrupted);
  assert.equal(restarted.picture, "stand");
  assert.ok(Math.abs(restarted.width - interrupted.width) <= 0.5);
  assert.ok(Math.abs(restarted.bandHeight - interrupted.bandHeight) <= 0.5);
});
