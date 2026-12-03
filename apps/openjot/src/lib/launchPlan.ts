// The launch animation as data: which variant a cold start plays, and the whole walk/pop
// as a pure function of time. `LaunchIntro.svelte` only paints the frame; the timeline
// lives here so the unit tests can pin the hero's shrink, the stand → walk swap and the
// exact spot the robot stops at without a browser or a clock.

import type { Expression } from "./robotFace.ts";

export type LaunchVariant = "walk" | "pop";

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
 */
export interface LaunchGeometry {
  viewport: { w: number; h: number };
  hero: LaunchRect;
  peekSide: "left" | "right";
  /** The Home peek's centre x, in viewport coordinates. */
  peekCentreX: number;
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
  /** The hello rock, degrees. */
  rock: number;
  /** Cut off at the overlay hero's bottom edge (the robot steps behind it). */
  clipped: boolean;
  /** The Home content's rise, px: 60 when hidden, 0 when in place. */
  contentOffset: number;
  contentOpacity: number;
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

/** When the walk and pop variants finish, ms from the intro's mount. */
export const WALK_DONE_MS = 3080;
export const POP_DONE_MS = 1300;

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

/** The hello rock after the visor comes on: one pulse either way over 400ms. */
function rockAngle(t: number): number {
  if (t < 770 || t >= 1170) return 0;
  const p = (t - 770) / 400;
  if (p < 0.25) return -6 * (p / 0.25);
  if (p < 0.75) return -6 + 12 * ((p - 0.25) / 0.5);
  return 6 * (1 - (p - 0.75) / 0.25);
}

/** The drawn height a launch picture asks for at `width`, from its file's aspect ratio. */
export function pictureHeight(picture: LaunchPicture, width: number): number {
  if (picture === "stand") return STAND_BOX;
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
  const hero = rectLerp(viewportRect(geo), geo.hero, easeInOutCubic(progress(t, 1360, 2860)));
  const standFeet = geo.viewport.h / 2 + STAND_BOX / 2;
  const targetX = walkTargetX(geo);

  let picture: LaunchPicture;
  let x: number;
  let feet: number;
  let width: number;
  if (t < 1560) {
    // Dropping in, switching the visor on, the hello rock, the glance, crouch and hop.
    picture = "stand";
    x = geo.viewport.w / 2;
    feet = standFeet;
    width = STAND_BOX;
  } else if (t < 2860) {
    // Walking to the peek spot while the hero shrinks and Home rises under it.
    picture = "walk";
    const p = easeInOutCubic(progress(t, 1560, 2860));
    x = lerp(geo.viewport.w / 2, targetX, p);
    feet = lerp(standFeet, heroBottom - 4, p);
    width = lerp(WALK_START_WIDTH, WALK_END_WIDTH, p);
  } else {
    // Stepping down behind the hero's bottom edge.
    picture = "walk";
    x = targetX;
    feet = lerp(heroBottom - 4, heroBottom + 70, easeInCubic(progress(t, 2860, 3080)));
    width = WALK_END_WIDTH;
  }

  let expression: Expression;
  if (t < 350) expression = "off";
  else if (t < 500) expression = "boot";
  else if (t < 650) expression = "neutral";
  else if (t < 770) expression = "blink";
  else if (t < 1170) expression = "happy";
  else if (t < 1560) expression = geo.peekSide === "left" ? "lookLeft" : "lookRight";
  else expression = "off";

  // The hop's lift, and the swap's reset. The drop-in overshoots below its place a little.
  let lift: number;
  if (t < 1450) {
    lift = 40 * (1 - easeOutBack(progress(t, 0, 350)));
  } else if (t < 1560) {
    lift = 12 * easeOutCubic(progress(t, 1450, 1560));
  } else if (t < 1700) {
    lift = 12 * (1 - easeInCubic(progress(t, 1560, 1700)));
  } else {
    lift = 0;
  }

  // Crouch, hop, then the squared swap hidden by sx 0.55 → 1.
  let sx = 1;
  let sy = 1;
  if (t >= 1330 && t < 1450) {
    const p = easeOutCubic(progress(t, 1330, 1450));
    sx = lerp(1, 1.05, p);
    sy = lerp(1, 0.93, p);
  } else if (t >= 1450 && t < 1560) {
    const p = easeOutCubic(progress(t, 1450, 1560));
    sx = lerp(1.05, 0.97, p);
    sy = lerp(0.93, 1.03, p);
  } else if (t >= 1560 && t < 1700) {
    const p = easeInCubic(progress(t, 1560, 1700));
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
    rock: picture === "stand" ? rockAngle(t) : 0,
    clipped: t >= 2860,
    contentOffset: 60 * (1 - easeOutCubic(progress(t, 2035, 3010))),
    contentOpacity: easeOutCubic(progress(t, 2035, 2860)),
    overlayOpacity: 1 - easeInOutCubic(progress(t, 2860, 3110)),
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
    rock: 0,
    clipped: false,
    contentOffset: 60 * (1 - easeOutCubic(progress(t, 1000, 1350))),
    contentOpacity: easeOutCubic(progress(t, 1000, 1300)),
    overlayOpacity: 1,
    done: t >= POP_DONE_MS,
  };
}

/** The whole launch animation at `t` ms from the intro's mount. */
export function launchFrame(variant: LaunchVariant, t: number, geo: LaunchGeometry): LaunchFrame {
  return variant === "walk" ? walkFrame(t, geo) : popFrame(t, geo);
}
