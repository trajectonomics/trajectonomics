// The Home announcements carousel's position rule. It lives here, away from Svelte and the
// DOM, so the unit tests can run it: every slide is one track width and the slides sit one
// gap apart, so slide N starts at N * (width + gap) of scroll.

/**
 * The slide a track rests on, clamped to the slides that exist.
 * A fling past the half-way point lands on the next slide, which is where `snap-always`
 * stops it.
 */
export function slideIndexAt(
  scrollLeft: number,
  slideWidth: number,
  gap: number,
  count: number,
): number {
  if (count <= 0) return 0;
  const step = slideWidth + gap;
  if (!(step > 0)) return 0;
  const index = Math.round(scrollLeft / step);
  return Math.min(Math.max(index, 0), count - 1);
}
