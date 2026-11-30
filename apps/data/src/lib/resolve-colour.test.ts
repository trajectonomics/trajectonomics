import { describe, expect, test } from "bun:test"
import { resolveColour } from "./resolve-colour"

/** A role lookup over a fixed table, so the test needs no browser globals. */
function roles(table: Record<string, string>): (name: string) => string {
	return (name) => table[name] ?? ""
}

describe("resolveColour", () => {
	test("a plain CSS value is trimmed and returned", () => {
		expect(resolveColour("  inherit  ", roles({}))).toBe("inherit")
	})

	test("a Theme role resolves to the browser's paint", () => {
		const lookup = roles({ "--ds-color-foreground": "#123456" })
		expect(resolveColour("var(--ds-color-foreground)", lookup)).toBe("#123456")
	})

	test("a role that names another role resolves all the way through", () => {
		const lookup = roles({ "--alias": "var(--ds-color-ink)", "--ds-color-ink": "#abcdef" })
		expect(resolveColour("var(--alias)", lookup)).toBe("#abcdef")
	})

	test("a fallback that names a role resolves too", () => {
		const lookup = roles({ "--ds-color-ink": "#111111" })
		expect(resolveColour("var(--missing, var(--ds-color-ink))", lookup)).toBe("#111111")
	})

	test("a circular role stops instead of looping", () => {
		expect(resolveColour("var(--loop)", roles({ "--loop": "var(--loop)" }))).toBe("var(--loop)")
	})
})
