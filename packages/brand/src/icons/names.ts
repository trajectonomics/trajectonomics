/**
 * The closed set of icons every brand ships, and the shape of one parsed icon.
 * An app reads `current/icons.mjs`; it never imports an SVG from a brand folder.
 */

/** Every Slab Cut icon, sorted: the contract a brand folder must ship exactly. */
export const ICON_NAMES = [
	"activity",
	"book-open",
	"briefcase",
	"calendar",
	"car",
	"chart-line",
	"chevron-down",
	"circle",
	"circle-alert",
	"circle-check",
	"clock",
	"download",
	"eye",
	"eye-off",
	"file-text",
	"git-compare",
	"graduation-cap",
	"house",
	"info",
	"key",
	"landmark",
	"menu",
	"milestone",
	"party-popper",
	"plus",
	"receipt",
	"sliders-horizontal",
	"target",
	"trending-down",
	"trending-up",
	"triangle-alert",
	"user",
	"users",
	"utensils",
	"wallet",
	"workflow",
	"x",
] as const

/** One name in the icon set. */
export type IconName = (typeof ICON_NAMES)[number]

/** Controls have no baseline and no accent: they float, centred in the canvas. */
export const CONTROL_ICONS: readonly IconName[] = Object.freeze([
	"chevron-down",
	"menu",
	"plus",
	"x",
])

/** One filled part of an icon: an SVG tag and its attributes, exactly as written. */
export type IconElement = readonly [
	tag: "path" | "rect" | "polygon",
	attrs: Readonly<Record<string, string>>,
]
