// Icons from Lucide (https://lucide.dev), licensed under the ISC licence, Copyright (c) Lucide Contributors.
// Each icon is its SVG elements, copied from the Lucide icon set, and the Dashboard draws them as SVG
// elements, never as HTML.

import type { FlowIconName } from "../../lib/view/plan-items/flow-icon"
import type { IconElement } from "../shell/nav-icons"

/** The elements of each Flow category icon, copied from the Lucide icon set. */
export const FLOW_ICON_NODES: Readonly<Record<FlowIconName, readonly IconElement[]>> = {
	// Lucide "briefcase" (ISC), copied from @lucide/svelte 1.77.0.
	briefcase: [
		["path", { d: "M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" }],
		["rect", { width: "20", height: "14", x: "2", y: "6", rx: "2" }],
	],
	// Lucide "car" (ISC), copied from @lucide/svelte 1.77.0.
	car: [
		[
			"path",
			{
				d: "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2",
			},
		],
		["circle", { cx: "7", cy: "17", r: "2" }],
		["path", { d: "M9 17h6" }],
		["circle", { cx: "17", cy: "17", r: "2" }],
	],
	// Lucide "circle" (ISC), copied from @lucide/svelte 1.77.0.
	circle: [["circle", { cx: "12", cy: "12", r: "10" }]],
	// Lucide "graduation-cap" (ISC), copied from @lucide/svelte 1.77.0.
	"graduation-cap": [
		[
			"path",
			{
				d: "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",
			},
		],
		["path", { d: "M22 10v6" }],
		["path", { d: "M6 12.5V16a6 3 0 0 0 12 0v-3.5" }],
	],
	// Lucide "house" (ISC), copied from @lucide/svelte 1.77.0.
	house: [
		["path", { d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" }],
		[
			"path",
			{
				d: "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
			},
		],
	],
	// Lucide "key" (ISC), copied from @lucide/svelte 1.77.0.
	key: [
		["path", { d: "m2 21 9.6-9.6" }],
		["path", { d: "m7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19" }],
		["circle", { cx: "15.5", cy: "7.5", r: "5.5" }],
	],
	// Lucide "utensils" (ISC), copied from @lucide/svelte 1.77.0.
	utensils: [
		["path", { d: "M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" }],
		["path", { d: "M7 2v20" }],
		["path", { d: "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" }],
	],
}
