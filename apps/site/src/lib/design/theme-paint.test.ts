import { describe, expect, it } from "bun:test"
import { themePaint } from "./theme-paint"
import { parseDesignTokens } from "./tokens"

/** A published Theme CSS sheet with one role, so a test names the Theme it changes. */
function themes(...blocks: readonly string[]) {
	return parseDesignTokens({ themes: blocks, tailwind: "" })
}

/** The two Themes the design system publishes at the version the Site pins. */
const PUBLISHED = themes(
	'[data-theme="light"] { --ds-color-background: #ffffff; }',
	'[data-theme="dark"] { --ds-color-background: #0a0a0a; }',
)

describe("the browser bar the Site's shipped Theme paints", () => {
	it("paints one bar at the shipped Theme's background", () => {
		expect(themePaint(PUBLISHED)).toEqual({ theme: "light", colour: "#ffffff" })
	})

	it("follows the published value, so a Theme change moves the bar with it", () => {
		const restyled = themes('[data-theme="light"] { --ds-color-background: #faf7f0; }')
		expect(themePaint(restyled)?.colour).toBe("#faf7f0")
	})

	it("paints nothing when the shipped Theme publishes no background colour", () => {
		const noBackground = themes('[data-theme="dark"] { --ds-color-foreground: #fafafa; }')
		expect(themePaint(noBackground)).toBeUndefined()
	})

	it("hands the paint out frozen, so a caller cannot edit what the page carries", () => {
		const paint = themePaint(PUBLISHED)
		expect(Object.isFrozen(paint)).toBe(true)
	})
})
