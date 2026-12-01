import { describe, expect, it } from "bun:test"
import { isShippedTheme, SITE_THEME } from "./shipped-themes"

describe("the Theme every build ships", () => {
	it("is dark, whatever the device asks for ([ADR 0043])", () => {
		expect(SITE_THEME).toBe("dark")
	})

	it("recognises the Theme a page may name", () => {
		expect(isShippedTheme("dark")).toBe(true)
	})

	it("rejects a Theme the package publishes but the Site does not ship", () => {
		expect(isShippedTheme("light")).toBe(false)
	})
})
