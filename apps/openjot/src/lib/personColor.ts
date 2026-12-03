// One Person's colour and initial, as pure functions, so the Debts screen's bar, its
// cards and the record sheet's chips all draw the same person the same way.

/**
 * Six fixed colours, one per Person. Each keeps at least 3:1 against the white
 * initial (tests/unit/person-color.test.mjs checks it), and the set stays apart in
 * both themes. A Person's colour comes from a hash of their id, so renaming the
 * person never changes it.
 */
export const PERSON_COLORS = [
  "#b91c1c",
  "#c2410c",
  "#a16207",
  "#15803d",
  "#1d4ed8",
  "#7e22ce",
] as const;

/** A stable 32-bit FNV-1a hash of the id. */
export function hashPersonId(id: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The index of the Person's colour in `PERSON_COLORS`. */
export function personColorIndex(id: string): number {
  return hashPersonId(id) % PERSON_COLORS.length;
}

/** The Person's fixed colour, `#rrggbb`. */
export function personColor(id: string): string {
  return PERSON_COLORS[personColorIndex(id)];
}

/**
 * The first grapheme of a name, so a Thai first letter is a whole character and
 * a name starting with an emoji keeps the emoji together. Falls back
 * to the first code point where `Intl.Segmenter` is missing.
 */
export function firstGrapheme(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "") return "?";
  const Segmenter = typeof Intl === "undefined" ? undefined : Intl.Segmenter;
  if (typeof Segmenter === "function") {
    const segments = new Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed);
    const first = segments[Symbol.iterator]().next();
    if (!first.done && typeof first.value.segment === "string" && first.value.segment !== "") {
      return first.value.segment;
    }
  }
  return Array.from(trimmed)[0] ?? "?";
}

/** The letter drawn in the Person's avatar. */
export function personInitial(name: string): string {
  return firstGrapheme(name).toUpperCase();
}
