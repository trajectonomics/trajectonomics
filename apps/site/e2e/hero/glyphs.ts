import type { Page } from "@playwright/test"
import { TEXT_BOX_MARKER, type TextBox } from "./boxes"

/** The longest a hide may take to reach the screen: a deliberate theme transition, never a hung page. */
const GLYPHS_TIMEOUT_MS = 10_000

/**
 * The style that hides every glyph over the ground and its rules, while each measured element keeps
 * its box and the surface behind it.
 */
export const HIDE_GLYPHS =
	"header *, [data-hero] * { color: transparent !important; text-decoration-color: transparent !important; text-shadow: none !important; }"

/**
 * Resolve once `HIDE_GLYPHS` has reached the screen: every measured element computes a transparent
 * colour, no time-based animation still runs on it or an ancestor, and two frames were produced. A
 * screenshot taken earlier can still paint the glyphs the measurement must exclude.
 */
export async function glyphsHidden(page: Page, boxes: readonly TextBox[]): Promise<void> {
	await page.waitForFunction(
		({ marker, count }) => {
			const alphaOf = (value: string): number => {
				if (value === "transparent") return 0
				const channels = (/rgba?\(([^)]+)\)/.exec(value)?.[1] ?? "0, 0, 0, 1")
					.split(/[\s,/]+/)
					.filter(Boolean)
				return channels.length >= 4 ? Number(channels[3]) : 1
			}
			const elements = [...document.querySelectorAll(`[${marker}]`)]
			return (
				elements.length === count &&
				elements.every((element) => {
					const style = getComputedStyle(element)
					return alphaOf(style.color) === 0 && alphaOf(style.textDecorationColor) === 0
				})
			)
		},
		{ marker: TEXT_BOX_MARKER, count: boxes.length },
		{ timeout: GLYPHS_TIMEOUT_MS },
	)
	await page.waitForFunction(
		(marker) => {
			const targets = new Set<Element>()
			for (const element of document.querySelectorAll(`[${marker}]`)) {
				for (let node: Element | null = element; node !== null; node = node.parentElement) {
					targets.add(node)
				}
			}
			// A scroll-driven animation follows the scroll position, not the clock, so only an
			// animation on a document timeline can be waited out between two screenshots.
			const animatesTarget = (animation: Animation): boolean => {
				if (!(animation.timeline instanceof DocumentTimeline)) return false
				if (animation.playState !== "running") return false
				const effect = animation.effect
				if (!(effect instanceof KeyframeEffect)) return false
				const target = effect.target
				return target !== null && targets.has(target)
			}
			return document.getAnimations().every((animation) => !animatesTarget(animation))
		},
		TEXT_BOX_MARKER,
		{ timeout: GLYPHS_TIMEOUT_MS },
	)
	await page.evaluate(
		() =>
			new Promise<void>((resolve) => {
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
			}),
	)
}
