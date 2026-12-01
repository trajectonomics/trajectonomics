// The peek robot's geometry. The pictures are 330px wide and drawn at `PEEK_WIDTH`, so
// their height and how far they drop below the edge they peek over follow from the file.
// SettingsView reads `peekVisibleHeight("info")` to leave the last Info row clear of it.

export type PeekVariant = "info" | "work";

/** The drawn width (w-24). */
export const PEEK_WIDTH = 96;

/** The picture sizes, as copied from apps/site/public/mascot/ into static/mascot/robot/. */
const PICTURE: Record<PeekVariant, { width: number; height: number }> = {
  info: { width: 330, height: 288 },
  work: { width: 330, height: 314 },
};

/**
 * The share of the picture that stays above the edge. Tuned on the drawn robot: the edge
 * lands just under the chin, so the head shows and the arms and torso stay behind it.
 */
const VISIBLE_SHARE: Record<PeekVariant, number> = { info: 0.78, work: 0.67 };

/** The picture's height when drawn at PEEK_WIDTH. */
export function peekHeight(variant: PeekVariant): number {
  return (PEEK_WIDTH * PICTURE[variant].height) / PICTURE[variant].width;
}

/** How far the picture sits below the edge it peeks over, so the body crosses the edge. */
export function peekDrop(variant: PeekVariant): number {
  return peekHeight(variant) * (1 - VISIBLE_SHARE[variant]);
}

/** How much of the robot shows above the edge. */
export function peekVisibleHeight(variant: PeekVariant): number {
  return peekHeight(variant) * VISIBLE_SHARE[variant];
}
