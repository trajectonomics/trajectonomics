import { describe, expect, it } from "bun:test"
import { parseDesignTokens } from "../design/tokens"
import { shareColours } from "./share-colours"

/** A published Theme CSS carrying the four roles a share image paints with, in one Theme. */
const LIGHT_ONLY = `[data-theme="light"] {
	--ds-color-background: #ffffff;
	--ds-color-foreground: #000000;
	--ds-color-muted-foreground: #999999;
	--ds-color-accent: #00ff00;
}`

/** The dark Theme, which a share image must never be painted from in this demo. */
const WITH_DARK = `${LIGHT_ONLY}
[data-theme="dark"] {
	--ds-color-background: #000000;
	--ds-color-foreground: #ffffff;
	--ds-color-muted-foreground: #808080;
	--ds-color-accent: #ff0000;
}`

/** The tokens one published Theme CSS describes. */
function tokensOf(themes: readonly string[]) {
	return parseDesignTokens({ themes, tailwind: "" })
}

/** The code one rejected colour lookup carries. */
function codeOf(tokens: ReturnType<typeof tokensOf>): string | undefined {
	try {
		shareColours(tokens)
	} catch (error) {
		return (error as { readonly code?: string }).code
	}
	return undefined
}

describe("the colours a share image paints with", () => {
	it("reads its four roles from the Theme a production build ships", () => {
		expect(shareColours(tokensOf([LIGHT_ONLY]))).toEqual({
			background: "#ffffff",
			foreground: "#000000",
			mutedForeground: "#999999",
			accent: "#00ff00",
		})
	})

	it("never paints from another published Theme", () => {
		expect(shareColours(tokensOf([WITH_DARK])).background).toBe("#ffffff")
	})

	it("rejects a pinned CSS that publishes no light Theme", () => {
		const dark = '[data-theme="dark"] { --ds-color-background: #000000; }'
		expect(codeOf(tokensOf([dark]))).toBe("SHARE_THEME_MISSING")
	})

	it("rejects a Theme that publishes no colour for a role the image paints", () => {
		const withoutAccent = '[data-theme="light"] { --ds-color-background: #ffffff; }'
		expect(codeOf(tokensOf([withoutAccent]))).toBe("SHARE_ROLE_MISSING")
	})
})
