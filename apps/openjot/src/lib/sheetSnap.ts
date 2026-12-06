/** Where a bottom sheet rests after the thumb lets go. */
export type SheetSnap = "full" | "half" | "closed";

const FLICK_PX_PER_MS = 0.55;

/** The share of the viewport a resting sheet leaves visible (owner, 2026-12-06: a little above half so the rows below the balance are easy to see). */
export const SHEET_REST_SHARE = 0.62;

/**
 * The offset from fully open that leaves SHEET_REST_SHARE of the viewport visible below
 * the sheet's top edge. Null when the sheet is already about that share or shorter, so
 * there is no resting stop to snap to.
 */
export function sheetHalfOffset(
  sheetHeight: number,
  viewportHeight: number,
): number | null {
  const offset = Math.round(sheetHeight - viewportHeight * SHEET_REST_SHARE);
  return offset < 48 ? null : offset;
}

/**
 * `offset` is how far the sheet has been pulled down from fully open.
 * `velocityY` is px per ms, positive when the thumb is moving down.
 * Returns the offset to animate to. `sheetHeight` means closed.
 */
export function snapSheetOffset(
  offset: number,
  velocityY: number,
  sheetHeight: number,
  viewportHeight: number,
): number {
  if (sheetHeight <= 0) return 0;
  const clamped = Math.max(0, Math.min(sheetHeight, offset));
  const half = sheetHalfOffset(sheetHeight, viewportHeight);

  if (velocityY > FLICK_PX_PER_MS) {
    if (half !== null && clamped < half * 0.75) return half;
    return sheetHeight;
  }
  // An upward flick opens the sheet all the way, from half or from a pulled-down rest.
  if (velocityY < -FLICK_PX_PER_MS) return 0;

  if (half === null) return clamped > sheetHeight * 0.33 ? sheetHeight : 0;
  if (clamped < half / 2) return 0;
  if (clamped < (half + sheetHeight) / 2) return half;
  return sheetHeight;
}
