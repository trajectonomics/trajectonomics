// The robot's face is drawn live over an eyeless copy of its idle pose
// (static/mascot/robot/wave-blank.webp): the visor never changes, only the two
// glowing eyes do. The expressions and their timing are pure so the tests can
// pin them; RobotFace.svelte only paints them.

export type Expression =
  | "neutral"
  | "blink"
  | "happy"
  | "surprised"
  | "wink"
  | "love"
  | "sleepy"
  | "lookLeft"
  | "lookRight"
  | "off"
  | "boot";

/** Every expression RobotFace knows, in the order they were specified. */
export const EXPRESSIONS: readonly Expression[] = [
  "neutral",
  "blink",
  "happy",
  "surprised",
  "wink",
  "love",
  "sleepy",
  "lookLeft",
  "lookRight",
  "off",
  "boot",
];

/** Eye centres in the 239×340 view box, measured from wave.webp. */
export const EYE_CENTRES = [
  { x: 102, y: 119 },
  { x: 172.5, y: 119 },
] as const;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** A delay between two blinks, 2800–6000 ms, deterministic for a fixed `rand`. */
export function nextBlinkDelayMs(rand: () => number): number {
  return 2800 + Math.round(clamp01(rand()) * (6000 - 2800));
}

/** A delay between two idle glances, 9000–18000 ms, deterministic for a fixed `rand`. */
export function nextGlanceDelayMs(rand: () => number): number {
  return 9000 + Math.round(clamp01(rand()) * (18000 - 9000));
}

/** Which way an idle glance looks, deterministic for a fixed `rand`. */
export function nextGlance(rand: () => number): "lookLeft" | "lookRight" {
  return clamp01(rand()) < 0.5 ? "lookLeft" : "lookRight";
}
