import { describe, expect, it } from "bun:test"
import { isShippedTheme, SITE_THEME } from "./shipped-themes"

describe("the Theme every build ships", () => {
	it("is light for this cream demo (production ships dark, ADR 0043)", () => {
		expect(SITE_THEME).toBe("light")
	})

	it("recognises the Theme a page may name", () => {
		expect(isShippedTheme("light")).toBe(true)
	})

	it("rejects the dark Theme this demo does not ship", () => {
		expect(isShippedTheme("dark")).toBe(false)
	})
})
