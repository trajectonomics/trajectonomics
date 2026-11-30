/**
 * The avatar layer ids: the closed set of SVG files a brand's `assets/avatars/` holds.
 * The drawing contract (viewBox, anchors, colour variables) is the README in that folder.
 */

/** The adult bodies. A body is the bottom layer of an adult and is dressed on its own. */
export const AVATAR_BODIES = Object.freeze(["woman", "man", "neutral"] as const)
export type AvatarBody = (typeof AVATAR_BODIES)[number]

/** The adult outfits, one per job. An outfit stacks on any body. */
export const AVATAR_OUTFITS = Object.freeze([
	"office",
	"government",
	"teacher",
	"health",
	"tech",
	"business",
	"freelance",
	"student",
	"homemaker",
	"retired",
	"other",
] as const)
export type AvatarOutfit = (typeof AVATAR_OUTFITS)[number]

/** The whole figures, drawn in one file with no outfit. */
export const AVATAR_FIGURES = Object.freeze(["child", "elder"] as const)
export type AvatarFigure = (typeof AVATAR_FIGURES)[number]

/** One layer's id, which is also its file name without `.svg`. */
export type AvatarLayerId = `body-${AvatarBody}` | `outfit-${AvatarOutfit}` | AvatarFigure

/** Every layer id a brand resolves: bodies, outfits, then figures. */
export const AVATAR_LAYER_IDS: readonly AvatarLayerId[] = Object.freeze([
	...AVATAR_BODIES.map((body) => `body-${body}` as const),
	...AVATAR_OUTFITS.map((outfit) => `outfit-${outfit}` as const),
	...AVATAR_FIGURES,
])
