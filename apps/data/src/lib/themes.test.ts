import { describe, expect, test } from "bun:test"
import {
	buildMode,
	fallbackTheme,
	PREVIEW_THEMES,
	PRODUCTION_THEME,
	shippedThemes,
	type Theme,
	themeScript,
} from "./themes"

/** Runs the inline script against a stand-in device whose scheme the test sets. */
function runOnDevice(script: string, dark: boolean): string | undefined {
	let theme: string | undefined
	const query = { matches: dark }
	const window = { matchMedia: () => query }
	const document = {
		documentElement: { setAttribute: (_name: string, value: string) => (theme = value) },
	}
	new Function("window", "document", script)(window, document)
	return theme
}

describe("the Themes a build ships", () => {
	test("a production build forces the dark Theme and carries no Theme script", () => {
		expect(shippedThemes("production")).toEqual([PRODUCTION_THEME])
		expect(fallbackTheme("production")).toBe("dark")
		expect(themeScript(shippedThemes("production"))).toBeUndefined()
	})

	test("a preview build ships both Themes, light first, and follows the device", () => {
		expect(shippedThemes("preview")).toEqual([...PREVIEW_THEMES])
		expect(fallbackTheme("preview")).toBe("light")
		const script = themeScript(shippedThemes("preview"))
		if (script === undefined) throw new Error("a preview build carries a Theme script")
		expect(runOnDevice(script, true)).toBe("dark")
		expect(runOnDevice(script, false)).toBe("light")
	})

	test("a development build follows the device as a preview does", () => {
		expect(shippedThemes("development")).toEqual([...PREVIEW_THEMES])
		expect(themeScript(shippedThemes("development"))).not.toBeUndefined()
	})

	test("an absent or unknown mode is judged as production", () => {
		expect(buildMode(undefined)).toBe("production")
		expect(buildMode("staging")).toBe("production")
		expect(buildMode("preview")).toBe("preview")
	})

	test("a one-Theme build needs no runtime decision", () => {
		const one: readonly Theme[] = ["dark"]
		expect(themeScript(one)).toBeUndefined()
	})

	test("the script stores no choice, so there is no toggle to remember", () => {
		expect(themeScript(shippedThemes("preview"))).not.toContain("localStorage")
	})
})
