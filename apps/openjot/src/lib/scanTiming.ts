// How long a scan keeps its loading state on screen. A pull-to-refresh scan that finds
// nothing finishes in a few hundred milliseconds, which reads as if nothing ran at all,
// so the Home page holds the spinner and the robot's scan for this long. The arithmetic
// is pure so the tests can pin it.

/** The shortest time a pull-to-refresh scan stays visibly in progress. */
export const PULL_SCAN_MINIMUM_MS = 2500;

/**
 * How much longer a scan must stay in its loading state before it may show its result.
 * `startedAt` and `now` are `performance.now()` readings. A clock that did not advance,
 * went backwards or is missing asks for the whole minimum; a scan that already took the
 * minimum asks for none. The answer is never negative and never above `minimumMs`.
 */
export function remainingMinimumMs(
  startedAt: number,
  now: number,
  minimumMs = 2500
): number {
  const minimum = Math.max(0, minimumMs);
  const elapsed = now - startedAt;
  // NaN, a negative interval (the clock went backwards) and an unstarted scan all fall
  // here, so they wait the minimum rather than returning an unbounded or negative wait.
  if (!(elapsed > 0)) return minimum;
  return Math.max(0, minimum - elapsed);
}
