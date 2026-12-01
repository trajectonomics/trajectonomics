// The peek robot's geometry. Each picture's height and how far it drops below the edge
// follow from its own file and the width it is drawn at. SettingsView reads
// `peekVisibleHeight("info")` to leave the last Info row clear of it. The Home hero draws
// its peek wider, and its full-body pull and scan poses drop by their legs.

export type PeekVariant = "info" | "work";

/** The drawn width (w-24). */
export const PEEK_WIDTH = 96;

/** The Home hero's drawn width (w-28): a little wider than Wallet's and Info's peek. */
export const HOME_PEEK_WIDTH = 112;

/** The Home hero's animated pull and scan poses: full-body pictures, 240x293. */
const HOME_MOVING = { width: 240, height: 293 };

/** The picture sizes, as copied from apps/site/public/mascot/ into static/mascot/robot/. */
const PICTURE: Record<PeekVariant, { width: number; height: number }> = {
  info: { width: 330, height: 288 },
  work: { width: 330, height: 314 },
};

/**
 * The share of each picture's height that is transparent below the robot's lowest opaque
 * pixel, measured once from the WebP files in static/mascot/robot/: the last row with a
 * non-zero alpha pixel is row 287 of 288 for peek-info.webp and peek-wave.webp (the bust
 * is cropped at the body's bottom edge, so there is no margin at all), and row 296 of 314
 * for peek-work.webp (17 empty rows below the desk). So the body's edge, not the file's,
 * meets the edge it peeks over.
 */
const BOTTOM_TRANSPARENT: Record<PeekVariant, number> = { info: 0, work: 17 / 314 };

/**
 * How far the body lifts at most, in px: the bob (info) is 3px, and the typing motion
 * (work) is 2px, so 3 covers both. The picture drops below the edge by its own transparent
 * margin plus this lift: at rest the lowest opaque pixels sit this far behind the edge
 * (the hero's overflow or the navigation covers them), and at the top of the motion the
 * lowest opaque pixel is exactly on it. A gap never opens.
 */
export const PEEK_BOB_LIFT = 3;

/** The picture's height when drawn at `width` (defaults to PEEK_WIDTH). */
export function peekHeightAt(variant: PeekVariant, width = PEEK_WIDTH): number {
  return (width * PICTURE[variant].height) / PICTURE[variant].width;
}

/** The picture's height when drawn at PEEK_WIDTH. */
export function peekHeight(variant: PeekVariant): number {
  return peekHeightAt(variant);
}

/**
 * How far the picture sits below the edge it peeks over, so the body meets the edge.
 * `visible` is the share of the normally visible body left above the edge: 1 is the
 * full peek, and 0.4 buries the lower 60% behind the edge (the Compare head).
 */
export function peekDropAt(variant: PeekVariant, width = PEEK_WIDTH, visible = 1): number {
  const height = peekHeightAt(variant, width);
  const fullDrop = height * BOTTOM_TRANSPARENT[variant] + PEEK_BOB_LIFT;
  return height - visible * (height - fullDrop);
}

/** How far the picture sits below the edge it peeks over, at PEEK_WIDTH. */
export function peekDrop(variant: PeekVariant): number {
  return peekDropAt(variant);
}

/** How much of the robot's body shows above the edge, at rest. */
export function peekVisibleHeight(variant: PeekVariant): number {
  return peekHeight(variant) - peekDrop(variant);
}

/**
 * How far the Home hero's full-body pull and scan pictures sit below its edge: the lower
 * 30% (the legs) stays behind the hero's `overflow-hidden` bottom edge, so the head, chest
 * and hands with the magnifier show at about the same height as the still bust. Scaled to
 * `width`, which defaults to the Home hero's HOME_PEEK_WIDTH.
 */
export function homeMovingDrop(width = HOME_PEEK_WIDTH): number {
  return ((width * HOME_MOVING.height) / HOME_MOVING.width) * 0.3;
}
