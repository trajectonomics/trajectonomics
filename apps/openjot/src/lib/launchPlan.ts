// The launch animation as data: which variant a cold start plays, and the whole walk/pop
// as a pure function of time. `LaunchIntro.svelte` only paints the frame; the timeline
// lives here so the unit tests can pin the hero's shrink, the stand → walk swap and the
// exact spot the robot stops at without a browser or a clock.

import { stageStart, walkWidth } from "./onboardingStage.ts";
import type { StageStart, StageViewport } from "./onboardingStage.ts";
import type { Expression } from "./robotFace.ts";

export type LaunchVariant = "walk" | "pop" | "tour";

/** Which picture the launch draws: the standing robot, its walk cycle, or the peek bust. */
export type LaunchPicture = "stand" | "walk" | "bust";

export interface LaunchRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * What the launch needs from the real Home underneath: the viewport, the hero's rect as
 * laid out, and the Home peek's side and centre x (the same numbers `PeekRobot` and
 * `peek.ts` use: `HOME_PEEK_WIDTH` at 16px in from the side away from the month controls).
 *
 * A first run starts the walk from the welcome tour's band instead of the full-screen
 * splash: `start` is the band as the tour lays it out, and the walk plays from `WALK_GLANCE_MS`
 * of its own timeline (the glance) with that spot as its origin.
 */
export interface LaunchGeometry {
  viewport: { w: number; h: number };
  hero: LaunchRect;
  peekSide: "left" | "right";
  /** The Home peek's centre x, in viewport coordinates. */
  peekCentreX: number;
  /** Where the walk starts when it is not the splash's centred stand, from `onboardingStage.ts`. */
  start?: StageStart;
}

export interface LaunchFrame {
  /** The overlay hero's rect, in viewport coordinates. */
  hero: LaunchRect;
  /** The robot's centre x, px. */
  x: number;
  /** The robot's lowest point (its feet), px from the viewport's top. */
  feet: number;
  /** The drawn box width: the stand's 160px box, the walk art's width, or the 150px bust. */
  width: number;
  picture: LaunchPicture;
  expression: Expression;
  /** Mirrored with scaleX(-1), so the walk faces the side it is walking to. */
  mirror: boolean;
  /** Squash and stretch, applied around the bottom centre. */
  sx: number;
  sy: number;
  /** Upward offset of the picture, px: the drop-in and the little hop before walking. */
  lift: number;
  /** Cut off at the overlay hero's bottom edge (the robot steps behind it). */
  clipped: boolean;
  /** The Home content's rise, px: 60 when hidden, 0 when in place. */
  contentOffset: number;
  contentOpacity: number;
  /** The overlay hero shape's opacity; the robot itself never fades. */
  overlayOpacity: number;
  done: boolean;
}

/**
 * The walk art's drawn width when it replaces the standing robot, and when it reaches the
 * Home peek's spot. Head heights are matched from the files themselves, antenna included:
 *
 * - standing: wave-blank.webp is 239×340, drawn 112.5×160 inside MooMascot's 160px box,
 *   so its head is 160 × 188/340 = 88.47px;
 * - walk: walk.webp is 240×365, so at a drawn width w its head is
 *   w × 365/240 × 200/365 = w × 200/240; 106px gives 88.33px (0.14px under the stand),
 *   and 79px gives 65.83px;
 * - peek: peek-info.webp is 330×288, so at a drawn width w its head is w × 195/330;
 *   the 112px Home peek's head is 66.18px, 0.35px over the walk at 79px.
 *
 * That is why the swap is invisible: the walk starts head-matched to the stand and ends
 * head-matched to the Home peek.
 */
export const STAND_BOX = 160;
export const STAND_IMAGE_WIDTH = 112.5;
export const WALK_START_WIDTH = 106;
export const WALK_END_WIDTH = 79;
export const POP_BUST_WIDTH = 150;

/**
 * When the walk and pop variants finish, ms from the intro's mount. The walk has no hello
 * rock (owner, 2026-12-03: it read as a shake before the walk): once the eyes turn happy
 * at 770ms the robot glances at its spot at 840ms and goes. A walk that starts from the
 * welcome tour's band runs from `WALK_GLANCE_MS`, so its overlay opens on the glance.
 */
export const WALK_GLANCE_MS = 840;
export const WALK_DONE_MS = 2800;
export const POP_DONE_MS = 1400;

/**
 * When the welcome tour's launch finishes, ms from mount: the splash, then the hero shrinks
 * into the tour's welcome band while the robot rides down onto it, with no walk.
 */
export const TOUR_DONE_MS = 1540;

const STORAGE_KEY = "openjot_launch_walk_day";

/** Walk on the first cold start of a local day; pop on every later cold start that day. */
export function chooseLaunchVariant(today: string, lastWalkDay: string | null): LaunchVariant {
  return lastWalkDay === today ? "pop" : "walk";
}

/** The day the walk last played, YYYY-MM-DD, or null when none was stored or it is unusable. */
export function loadLastWalkDay(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw !== null && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  } catch {
    // ignore storage restrictions
    return null;
  }
}

export function saveLastWalkDay(day: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, day);
  } catch {
    // ignore storage restrictions
  }
}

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

/** Overshoots past the target, then settles on it (the drop-in, the pop's rise). */
function easeOutBack(p: number): number {
  const c = 1.7;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
}

function rectLerp(from: LaunchRect, to: LaunchRect, p: number): LaunchRect {
  return {
    top: lerp(from.top, to.top, p),
    left: lerp(from.left, to.left, p),
    width: lerp(from.width, to.width, p),
    height: lerp(from.height, to.height, p),
  };
}

/** The drawn height a launch picture asks for at `width`, from its file's aspect ratio. */
export function pictureHeight(picture: LaunchPicture, width: number): number {
  if (picture === "stand") return width;
  if (picture === "walk") return (width * 365) / 240;
  return (width * 288) / 330;
}

/** Where the walk's centre x stops: the Home peek's centre, 4px toward the screen centre. */
export function walkTargetX(geo: LaunchGeometry): number {
  return geo.peekCentreX + (geo.peekSide === "left" ? 4 : -4);
}

function viewportRect(geo: LaunchGeometry): LaunchRect {
  return { top: 0, left: 0, width: geo.viewport.w, height: geo.viewport.h };
}

function walkFrame(t: number, geo: LaunchGeometry): LaunchFrame {
  const heroBottom = geo.hero.top + geo.hero.height;
  // The splash's full-screen hero, or the welcome tour's band when the walk starts from it.
  const origin = geo.start?.hero ?? viewportRect(geo);
  const hero = rectLerp(origin, geo.hero, easeInOutCubic(progress(t, 1030, 2530)));
  const standX = geo.start?.x ?? geo.viewport.w / 2;
  const standFeet = geo.start?.feet ?? geo.viewport.h / 2 + STAND_BOX / 2;
  const standBox = geo.start?.standBox ?? STAND_BOX;
  // A band start is never the 160px splash, so its walk art is drawn head-matched to its box.
  const walkFromWidth = geo.start ? walkWidth(standBox) : WALK_START_WIDTH;
  const targetX = walkTargetX(geo);

  let picture: LaunchPicture;
  let x: number;
  let feet: number;
  let width: number;
  if (t < 1230) {
    // Dropping in, switching the visor on, the glance, crouch and hop (already there when
    // the walk starts from the tour's band, which opens on the glance).
    picture = "stand";
    x = standX;
    feet = standFeet;
    width = standBox;
  } else if (t < 2530) {
    // Walking to the peek spot while the hero shrinks and Home rises under it.
    picture = "walk";
    const p = easeInOutCubic(progress(t, 1230, 2530));
    x = lerp(standX, targetX, p);
    feet = lerp(standFeet, heroBottom - 4, p);
    width = lerp(walkFromWidth, WALK_END_WIDTH, p);
  } else {
    // Stepping down behind the hero's bottom edge.
    picture = "walk";
    x = targetX;
    // All the way down: the head and antenna are behind the edge before `done` hands over
    // to the PeekRobot, so the robot never vanishes with part of it still showing.
    const below = heroBottom + pictureHeight("walk", WALK_END_WIDTH) + 2;
    feet = lerp(heroBottom - 4, below, easeInCubic(progress(t, 2530, WALK_DONE_MS)));
    width = WALK_END_WIDTH;
  }

  let expression: Expression;
  if (t < 350) expression = "off";
  else if (t < 500) expression = "boot";
  else if (t < 650) expression = "neutral";
  else if (t < 770) expression = "blink";
  else if (t < WALK_GLANCE_MS) expression = "happy";
  else if (t < 1230) expression = geo.peekSide === "left" ? "lookLeft" : "lookRight";
  else expression = "off";

  // The hop's lift, and the swap's reset. The drop-in overshoots below its place a little.
  let lift: number;
  if (t < 1120) {
    lift = 40 * (1 - easeOutBack(progress(t, 0, 350)));
  } else if (t < 1230) {
    lift = 12 * easeOutCubic(progress(t, 1120, 1230));
  } else if (t < 1370) {
    lift = 12 * (1 - easeInCubic(progress(t, 1230, 1370)));
  } else {
    lift = 0;
  }

  // Crouch, hop, then the squared swap hidden by sx 0.55 → 1.
  let sx = 1;
  let sy = 1;
  if (t >= 1000 && t < 1120) {
    const p = easeOutCubic(progress(t, 1000, 1120));
    sx = lerp(1, 1.05, p);
    sy = lerp(1, 0.93, p);
  } else if (t >= 1120 && t < 1230) {
    const p = easeOutCubic(progress(t, 1120, 1230));
    sx = lerp(1.05, 0.97, p);
    sy = lerp(0.93, 1.03, p);
  } else if (t >= 1230 && t < 1370) {
    const p = easeInCubic(progress(t, 1230, 1370));
    sx = lerp(0.55, 1, p);
    sy = lerp(1.03, 1, p);
  }

  return {
    hero,
    x,
    feet,
    width,
    picture,
    expression,
    // walk.webp faces right, so the left-hand peek (walking left) is the mirrored one.
    mirror: picture === "walk" && geo.peekSide === "left",
    sx,
    sy,
    lift,
    clipped: t >= 2530,
    contentOffset: 60 * (1 - easeOutCubic(progress(t, 1705, 2680))),
    contentOpacity: easeOutCubic(progress(t, 1705, 2530)),
    overlayOpacity: 1 - easeInOutCubic(progress(t, 2530, 2780)),
    done: t >= WALK_DONE_MS,
  };
}

function popFrame(t: number, geo: LaunchGeometry): LaunchFrame {
  const bustHeight = pictureHeight("bust", POP_BUST_WIDTH);
  const restFeet = geo.viewport.h;
  let feet: number;
  if (t < 380) {
    feet = lerp(restFeet + bustHeight, restFeet, easeOutBack(progress(t, 0, 380)));
  } else if (t < 700) {
    feet = restFeet;
  } else {
    feet = lerp(restFeet, restFeet + bustHeight + 2, easeInCubic(progress(t, 700, 900)));
  }

  return {
    hero: rectLerp(viewportRect(geo), geo.hero, easeOutCubic(progress(t, 820, 1300))),
    x: geo.viewport.w / 2,
    feet,
    width: POP_BUST_WIDTH,
    picture: "bust",
    expression: "off",
    mirror: false,
    sx: 1,
    sy: 1,
    lift: 0,
    clipped: false,
    contentOffset: 60 * (1 - easeOutCubic(progress(t, 1000, 1350))),
    contentOpacity: easeOutCubic(progress(t, 1000, 1300)),
    // The overlay's hero has no copy: fading it lets the real hero's copy come in softly.
    overlayOpacity: 1 - easeInOutCubic(progress(t, 1200, 1400)),
    done: t >= POP_DONE_MS,
  };
}

/**
 * The welcome tour's launch: the splash plays exactly as the walk's first 770ms, then from
 * 840ms the hero's rect shrinks from the viewport into the tour's welcome band while the
 * robot rides down onto it, with no walk at all. The band rect and the robot's spot come from
 * `onboardingStage.ts`, the same functions the tour lays its real band out with, so the
 * hand-over at the end is exact to the pixel.
 */
function tourFrame(t: number, geo: LaunchGeometry): LaunchFrame {
  const viewport: StageViewport = { w: geo.viewport.w, h: geo.viewport.h };
  const band = stageStart("welcome", viewport, 0);
  const p = easeInOutCubic(progress(t, WALK_GLANCE_MS, TOUR_DONE_MS));
  const standFeet = geo.viewport.h / 2 + STAND_BOX / 2;

  let expression: Expression;
  if (t < 350) expression = "off";
  else if (t < 500) expression = "boot";
  else if (t < 650) expression = "neutral";
  else if (t < 770) expression = "blink";
  else expression = "happy";

  return {
    hero: rectLerp(viewportRect(geo), band.hero, p),
    x: band.x,
    feet: lerp(standFeet, band.feet, p),
    width: band.standBox,
    picture: "stand",
    expression,
    mirror: false,
    sx: 1,
    sy: 1,
    // The splash's drop-in, exactly as the walk's.
    lift: 40 * (1 - easeOutBack(progress(t, 0, 350))),
    clipped: false,
    // Home is not the destination: the tour covers it, so its content never rises.
    contentOffset: 0,
    contentOpacity: 1,
    overlayOpacity: 1,
    done: t >= TOUR_DONE_MS,
  };
}

/**
 * The whole launch animation at `t` ms from the intro's mount. `startAt` runs the same
 * timeline from a later point of it: the first-run finish walk opens on the walk's
 * `WALK_GLANCE_MS` glance, with `geo.start` as its origin.
 */
export function launchFrame(
  variant: LaunchVariant,
  t: number,
  geo: LaunchGeometry,
  startAt = 0
): LaunchFrame {
  const time = t + startAt;
  if (variant === "walk") return walkFrame(time, geo);
  if (variant === "pop") return popFrame(time, geo);
  return tourFrame(time, geo);
}
