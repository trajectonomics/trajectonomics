/**
 * Touch targets that keep the horizontal month swipe to themselves: a record
 * row has its own swipe-to-delete, the announcements carousel scrolls sideways,
 * and a button or link must not be dragged sideways. A pull-to-refresh still
 * starts from all of them, because it only acts once the drag is vertical.
 */
const MONTH_SWIPE_BLOCKERS =
  "[data-swipe-row], [data-home-announcements], button, a, input, textarea, select";

/** Text entry, where a drag places the cursor or selects text instead. */
const TEXT_ENTRY = "input, textarea, select, [contenteditable]";

/**
 * Decides what a touch starting on `target` inside the Home tab may do, without
 * looking at the direction yet: `pull` for the pull-to-refresh, `monthSwipe`
 * for dragging the month left or right. The caller resolves the axis first and
 * drops a horizontal gesture when `monthSwipe` is false.
 *
 * `atTop` is the scroll position when the finger went down. A drag that scrolls
 * back to the top must not become a pull: the month swipe ignores it, but the
 * pull is only allowed when the page was already at the top.
 */
export function homeGestureStart(
  target: Element | null,
  atTop: boolean
): { pull: boolean; monthSwipe: boolean } {
  if (!target) return { pull: false, monthSwipe: false };
  if (target.closest(TEXT_ENTRY)) return { pull: false, monthSwipe: false };
  return {
    pull: atTop,
    monthSwipe: target.closest(MONTH_SWIPE_BLOCKERS) === null,
  };
}
