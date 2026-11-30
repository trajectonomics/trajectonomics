/** The words and paint values the Limits chart uses both on screen and in its exported SVG. */

/** A checker says a bar was scaled from the tier we measured, by the vendor's stated multiplier. */
export const ESTIMATE_NOTE =
	"Checkered: scaled from the tier we measured, by the vendor's stated multiplier"

/** A faded bar has too few meter points, or under a day of use, to give a tight range. */
export const ROUGH_NOTE =
	"Faded: barely used. Few meter points or under a day of use, so the error is wide."

/** A hatched bar is the most we used once the window filled: a lower bound, not the limit. */
export const HATCH_NOTE = "Hatched: the most we used, a lower bound, not the limit."

/** The soft squares of a scaled bar's checker, matching `estimate-checker-soft` in estimate.css. */
export const CHECKER_OPACITY = 0.55

/** The dashed outline of a barely-used bar, matching `.bars-fill-rough` in estimate.css. */
export const ROUGH_DASH = "3 3"

/** The font an exported label starts at, shrunk only when a whole line cannot fit its slot. */
export const EXPORT_LABEL_FONT = 11

/** The smallest font an exported label may take before its words become unreadable. */
export const EXPORT_LABEL_MIN_FONT = 8
