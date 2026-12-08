import { describe, expect, test } from "bun:test"
import { SHIPPED_THEME, themeBackground } from "./theme-paint"

/** The shape the brand's prebuilt light Theme CSS takes: one block, its roles one per line. */
const LIGHT_CSS = `[data-theme="light"] {
  color-scheme: light;
  --ds-color-background: #faf7f0;
  --ds-color-foreground: #1c1917;
}
[data-theme="dark"] {
  --ds-color-background: #0a0a0a;
}`

describe("the shipped Theme's paint", () => {
	test("the Docs Portal ships the light Theme", () => {
		expect(SHIPPED_THEME).toBe("light")
	})

	test("the browser bar takes the light Theme's background, as the CSS writes it", () => {
		expect(themeBackground(LIGHT_CSS)).toBe("#faf7f0")
	})

	test("a dark block never supplies the shipped Theme's paint", () => {
		expect(
			themeBackground('[data-theme="dark"] { --ds-color-background: #0a0a0a; }'),
		).toBeUndefined()
	})

	test("a CSS that defines no background role gives no paint", () => {
		expect(
			themeBackground('[data-theme="light"] { --ds-color-foreground: #1c1917; }'),
		).toBeUndefined()
	})

	test("the unquoted attribute form the brand's minified CSS uses is read too", () => {
		expect(themeBackground("[data-theme=light]{--ds-color-background:#fff;}")).toBe("#fff")
	})
})
