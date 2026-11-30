// The robot's tricks pair a body move (a keyframe in src/app.css) with a face
// (src/lib/robotFace.ts). The choices are pure so the tests can pin them; Home
// and MooMascot only play what they return. The keyframe durations in app.css
// mirror `durationMs` here: change both together.

import type { Expression } from "./robotFace.ts";

export type TapTrickName = "hop" | "wiggle" | "flip" | "wave" | "stroll" | "nod";
export type IdleTrickName = "nod" | "hopSmall" | "flip" | "sleepy" | "lookLeft" | "lookRight";
export type TrickName = TapTrickName | IdleTrickName;

export interface Trick {
  face: Expression;
  /** How long the move (or, for a face-only trick, the face) stays up. */
  durationMs: number;
}

/** A tap's trick: a move with the face that goes with it. */
export const TRICKS: Record<TapTrickName, Trick> = {
  hop: { face: "happy", durationMs: 600 },
  wiggle: { face: "surprised", durationMs: 600 },
  flip: { face: "wink", durationMs: 700 },
  wave: { face: "love", durationMs: 1200 },
  // The stroll's body mirrors left/right, so its face stays symmetric.
  stroll: { face: "happy", durationMs: 2400 },
  nod: { face: "happy", durationMs: 700 },
};

export const TAP_TRICKS: readonly TapTrickName[] = ["hop", "wiggle", "flip", "wave", "stroll", "nod"];

/** The quieter tricks Home plays on its own while the robot waits. */
export const IDLE_TRICKS: Record<IdleTrickName, Trick> = {
  nod: { face: "happy", durationMs: 700 },
  hopSmall: { face: "happy", durationMs: 500 },
  flip: { face: "wink", durationMs: 700 },
  sleepy: { face: "sleepy", durationMs: 1400 },
  lookLeft: { face: "lookLeft", durationMs: 1400 },
  lookRight: { face: "lookRight", durationMs: 1400 },
};

export const IDLE_TRICK_NAMES: readonly IdleTrickName[] = [
  "nod",
  "hopSmall",
  "flip",
  "sleepy",
  "lookLeft",
  "lookRight",
];

const ANIMATION_CLASSES: Record<TrickName, string | null> = {
  hop: "moo-trick-hop",
  hopSmall: "moo-trick-hop-small",
  wiggle: "moo-trick-wiggle",
  flip: "moo-trick-flip",
  wave: "moo-trick-wave",
  stroll: "moo-trick-stroll",
  nod: "moo-trick-nod",
  // These only change the face.
  sleepy: null,
  lookLeft: null,
  lookRight: null,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function pick<T>(items: readonly T[], rand: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(clamp01(rand()) * items.length))];
}

/** A tap trick that is never the one just played. */
export function pickTrick(last: TapTrickName | null, rand: () => number): TapTrickName {
  const options = TAP_TRICKS.filter((trick) => trick !== last);
  return pick(options, rand);
}

/** A gentle trick for an idle robot: a small move or just a face. */
export function pickIdleTrick(rand: () => number): IdleTrickName {
  return pick(IDLE_TRICK_NAMES, rand);
}

/** How long Home waits before the robot does something on its own, 8000–15000 ms. */
export function nextIdleDelayMs(rand: () => number): number {
  return 8000 + Math.round(clamp01(rand()) * (15000 - 8000));
}

export function trickInfo(trick: TrickName): Trick {
  return trick in TRICKS ? TRICKS[trick as TapTrickName] : IDLE_TRICKS[trick as IdleTrickName];
}

export function trickFace(trick: TrickName): Expression {
  return trickInfo(trick).face;
}

export function trickAnimationClass(trick: TrickName | null): string | null {
  return trick ? ANIMATION_CLASSES[trick] : null;
}

/** True when the person asked the system to reduce motion. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
