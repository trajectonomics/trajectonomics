// Icons from Lucide (https://lucide.dev), licensed under the ISC licence, Copyright (c) Lucide Contributors.
// Each icon is its SVG elements, copied from the Lucide icon set, and the Dashboard draws them as SVG
// elements, never as HTML.

import type { IconElement } from "../shell/nav-icons"

/** The icons a state draws, by their Lucide names. Each is defined below, copied from the Lucide icon set. */
export type StateIconName =
	| "circle-check"
	| "party-popper"
	| "triangle-alert"
	| "clock"
	| "info"
	| "circle-alert"

/** The elements of each state icon, copied from the Lucide icon set. */
export const STATE_ICON_NODES: Readonly<Record<StateIconName, readonly IconElement[]>> = {
	// Lucide "circle-check" (ISC), copied from @lucide/svelte 1.77.0.
	"circle-check": [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "m16 9-5.5 5.5L8 12" }],
	],
	// Lucide "party-popper" (ISC), copied from @lucide/svelte 1.77.0.
	"party-popper": [
		["path", { d: "M5.8 11.3 2 22l10.7-3.79" }],
		["path", { d: "M4 3h.01" }],
		["path", { d: "M22 8h.01" }],
		["path", { d: "M15 2h.01" }],
		["path", { d: "M22 20h.01" }],
		[
			"path",
			{
				d: "m22 2-2.24.75a2.9 2.9 0 0 0-1.96 3.12c.1.86-.57 1.63-1.45 1.63h-.38c-.86 0-1.6.6-1.76 1.44L14 10",
			},
		],
		[
			"path",
			{
				d: "m22 13-.82-.33c-.86-.34-1.82.2-1.98 1.11c-.11.7-.72 1.22-1.43 1.22H17",
			},
		],
		["path", { d: "m11 2 .33.82c.34.86-.2 1.82-1.11 1.98C9.52 4.9 9 5.52 9 6.23V7" }],
		[
			"path",
			{
				d: "M11 13c1.93 1.93 2.83 4.17 2 5-.83.83-3.07-.07-5-2-1.93-1.93-2.83-4.17-2-5 .83-.83 3.07.07 5 2Z",
			},
		],
	],
	// Lucide "triangle-alert" (ISC), copied from @lucide/svelte 1.77.0.
	"triangle-alert": [
		[
			"path",
			{
				d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
			},
		],
		["path", { d: "M12 9v4" }],
		["path", { d: "M12 17h.01" }],
	],
	// Lucide "clock" (ISC), copied from @lucide/svelte 1.77.0.
	clock: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M12 6v6l4 2" }],
	],
	// Lucide "info" (ISC), copied from @lucide/svelte 1.77.0.
	info: [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["path", { d: "M12 16v-4" }],
		["path", { d: "M12 8h.01" }],
	],
	// Lucide "circle-alert" (ISC), copied from @lucide/svelte 1.77.0.
	"circle-alert": [
		["circle", { cx: "12", cy: "12", r: "10" }],
		["line", { x1: "12", x2: "12", y1: "8", y2: "12" }],
		["line", { x1: "12", x2: "12.01", y1: "16", y2: "16" }],
	],
}
