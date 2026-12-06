// The welcome tour's band: the hero strip that stays at the top of every onboarding page, the
// robot that lives on it, and the walk it does when the step changes. Every number here is a
// pure function of the step, the viewport and time, so `Onboarding.svelte` only paints the
// frame, and the first-run launch can place the band and the robot before the tour has even
// been laid out (`launchPlan.ts` reads `bandHeight`, `robotSpot` and `stageStart`).

import type { Expression } from "./robotFace.ts";

export type StageStep =
  | "welcome"
  | "private"
  | "stats"
  | "scan"
  | "setup"
  | "habits"
  | "permission"
  | "done";

/**
 * The pictures the band's robot draws: the standing pose with the live face on top, its walk
 * cycle, the scanning pose whose animation is baked into its file, and the happy pose (with
 * its eyes baked in too).
 */
export type StagePicture = "stand" | "walk" | "scan" | "happy";

/** The way a step change walks: `forward` to a later step, `back` to an earlier one. */
export type WalkDirection = "forward" | "back";

/** The viewport the band is laid out in, px: the width and the height the band clamps against. */
export interface StageViewport {
  w: number;
  h: number;
}

/** A rectangle in viewport coordinates, px, with the band's and Home's hero shapes. */
export interface StageRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** The robot's centre x and the y of its lowest point, in viewport coordinates. */
export interface StageSpot {
  x: number;
  feet: number;
}

/**
 * Where a walk into Home starts: the band as laid out, the robot's spot on it, and the stand
 * box it was drawn at. `launchPlan.ts` takes this as the walk's start instead of the splash.
 */
export interface StageStart {
  hero: StageRect;
  x: number;
  feet: number;
  standBox: number;
}

/** How long a step change's walk runs, ms. */
export const STAGE_WALK_MS = 730;

/** The tall steps' band share of the viewport, clamped, and the short steps'. */
const TALL_BAND = { fraction: 0.46, min: 300, max: 420 };
const SHORT_BAND = { fraction: 0.3, min: 200, max: 270 };

/** The tall steps' stand box; the short steps never draw it bigger than this. */
export const TALL_ROBOT_BOX = 160;
export const SHORT_ROBOT_BOX = 144;

/** The robot's feet stay this far above the band's bottom edge. */
export const ROBOT_FEET_GAP = 22;

/** The clear space a short band keeps between its top bar and the robot, feet gap included. */
const SHORT_BOX_CLEARANCE = 34;

/** How far the waves slide against the walk, px. */
export const WAVE_TRAVEL_PX = 40;

/**
 * wave-blank.webp is 239×340, so inside its square stand box its drawn width is this share
 * of the box. walk.webp is 240×365 and its head is 200/365 of its drawn height, so the walk
 * art drawn at `walkWidth(box)` has the same head height as the stand, within a tenth of a
 * pixel at both box sizes: the swap is invisible.
 */
const STAND_DRAWN_WIDTH = 239 / 340;
const WALK_HEAD_SCALE = 0.945;

/** The steps whose band is tall enough for the big robot. */
const TALL_STEPS: ReadonlySet<StageStep> = new Set(["welcome", "done"]);

export function isTallStep(step: StageStep): boolean {
  return TALL_STEPS.has(step);
}

/** The band's height for a step: 46% of the viewport on tall steps, 30% on the others. */
export function bandHeight(step: StageStep, viewportH: number): number {
  const band = isTallStep(step) ? TALL_BAND : SHORT_BAND;
  return Math.min(band.max, Math.max(band.min, viewportH * band.fraction));
}

/**
 * The square stand box for a step, px: 160 on a tall band; on a short one the biggest box
 * that still leaves the top bar and the feet gap clear, never more than 144.
 */
export function robotBox(step: StageStep, bandH: number, topBarH: number): number {
  if (isTallStep(step)) return TALL_ROBOT_BOX;
  return Math.min(SHORT_ROBOT_BOX, Math.max(0, bandH - topBarH - SHORT_BOX_CLEARANCE));
}

/** Where the robot stands on a step's band: centred, its feet 22px above the band's edge. */
export function robotSpot(step: StageStep, viewport: StageViewport): StageSpot {
  return { x: viewport.w / 2, feet: bandHeight(step, viewport.h) - ROBOT_FEET_GAP };
}

/** The band's rect: the full width, from the viewport's top. */
export function bandRect(step: StageStep, viewport: StageViewport): StageRect {
  return { top: 0, left: 0, width: viewport.w, height: bandHeight(step, viewport.h) };
}

/** Everything a walk into Home needs to start from a step's band. */
export function stageStart(step: StageStep, viewport: StageViewport, topBarH: number): StageStart {
  const hero = bandRect(step, viewport);
  const spot = robotSpot(step, viewport);
  return { hero, x: spot.x, feet: spot.feet, standBox: robotBox(step, hero.height, topBarH) };
}

/** The walk art's drawn width at the head-matched size for a stand box, px. */
export function walkWidth(standBox: number): number {
  return standBox * STAND_DRAWN_WIDTH * WALK_HEAD_SCALE;
}

/** The pose the robot rests in on a step, between step changes. */
export function restPicture(step: StageStep): StagePicture {
  if (step === "scan") return "scan";
  if (step === "stats" || step === "done") return "happy";
  return "stand";
}

/** One painted frame of a step change. */
export interface StageWalkFrame {
  picture: StagePicture;
  /** The element's width: the stand box, or the walk art's drawn width. */
  width: number;
  feet: number;
  lift: number;
  /** Squash and stretch, applied around the bottom centre. */
  sx: number;
  /** The walk art is mirrored when the robot goes back a step. */
  mirror: boolean;
  expression: Expression;
  bandHeight: number;
  /** How far the wave layer is shifted, px; negative is left. */
  waveOffset: number;
  done: boolean;
}

/**
 * The frame a step change interrupted: when a second change lands inside a walk, the new
 * walk opens on the band height and the robot pose drawn at that moment, so neither snaps
 * back to the step's rest between two quick taps.
 */
export type StageWalkStart = Pick<StageWalkFrame, "picture" | "bandHeight" | "width" | "feet">;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

/** How far `t` is through `start` → `end`, clamped to [0, 1]. */
function progress(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
}

function easeOutCubic(p: number): number {
  return 1 - (1 - p) ** 3;
}

function easeInCubic(p: number): number {
  return p * p * p;
}

function easeInOutCubic(p: number): number {
  return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
}

/**
 * The companion's walk when the step changes, at `t` ms from the change:
 *
 * - 0–90ms: a glance in the travel direction and a lift 0→8px;
 * - 90ms: the stand swaps to the walk art at the head-matched width, sx 0.6→1 by 200ms;
 * - 120–540ms: the band height eases to the new step's (so the feet follow its bottom), the
 *   walk art's width eases to the new step's, and the waves slide 40px against the walk;
 * - 540–620ms: a small hop, and the waves settle back;
 * - 620ms: the new step's rest pose at its own stand box, sx 0.6→1 and lift 8→0 by 730ms.
 *
 * `start` is the frame an interrupted walk was on: the band and the robot open on its
 * numbers and carry on with the same stages, so a second Next tap mid-walk continues the
 * move instead of snapping back to the step's rest.
 */
export function stepWalkFrame(
  t: number,
  from: StageStep,
  to: StageStep,
  direction: WalkDirection,
  stage: { viewport: StageViewport; topBarH: number },
  start?: StageWalkStart
): StageWalkFrame {
  const toBand = bandHeight(to, stage.viewport.h);
  const toBox = robotBox(to, toBand, stage.topBarH);
  const fromBand = start?.bandHeight ?? bandHeight(from, stage.viewport.h);
  const fromBox = start?.width ?? robotBox(from, fromBand, stage.topBarH);
  const fromFeet = start?.feet ?? fromBand - ROBOT_FEET_GAP;
  // The robot was already walking when it was interrupted: keep the walk art and its width,
  // and skip the glance and the swap's squash, which are only there to hide the swap.
  const resuming = start?.picture === "walk";
  const move = easeInOutCubic(progress(t, 120, 540));
  const band = lerp(fromBand, toBand, move);
  // At rest the feet are the band's edge minus the gap exactly; a restart carries the feet
  // it was drawn with and eases them to the same relation.
  const feet = start ? lerp(fromFeet, toBand - ROBOT_FEET_GAP, move) : band - ROBOT_FEET_GAP;
  const walkFrom = resuming ? fromBox : walkWidth(fromBox);

  let picture: StagePicture = resuming ? "walk" : restPicture(from);
  let width = start?.width ?? fromBox;
  let sx = 1;
  let lift = 0;
  let mirror = resuming ? direction === "back" : false;
  let expression: Expression = "neutral";

  if (!resuming && t < 90) {
    expression = direction === "forward" ? "lookRight" : "lookLeft";
    lift = 8 * easeOutCubic(progress(t, 0, 90));
  } else if (t < 620) {
    picture = "walk";
    mirror = direction === "back";
    width = lerp(walkFrom, walkWidth(toBox), move);
    if (!resuming) sx = lerp(0.6, 1, easeOutCubic(progress(t, 90, 200)));
    if (!resuming && t < 200) lift = 8 * (1 - easeInCubic(progress(t, 90, 200)));
    else if (t >= 540) lift = 8 * easeOutCubic(progress(t, 540, 620));
  } else {
    picture = restPicture(to);
    width = toBox;
    if (!resuming) sx = lerp(0.6, 1, easeOutCubic(progress(t, 620, 730)));
    lift = 8 * (1 - easeInCubic(progress(t, 620, 730)));
  }

  // The waves drift against the walk, then settle back once it has arrived, so the band looks
  // the same at rest on every page.
  let wave = easeInOutCubic(progress(t, 120, 540));
  if (t > 540) wave *= 1 - easeInOutCubic(progress(t, 540, STAGE_WALK_MS));
  const waveOffset = wave === 0 ? 0 : (direction === "back" ? 1 : -1) * WAVE_TRAVEL_PX * wave;

  return {
    picture,
    width,
    feet,
    lift,
    sx,
    mirror,
    expression,
    bandHeight: band,
    waveOffset,
    done: t >= STAGE_WALK_MS,
  };
}
