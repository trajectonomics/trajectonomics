import { afterEach, describe, expect, test } from "bun:test"
import { resolveColour } from "./chart-share"

const originalDocument = globalThis.document
const originalComputedStyle = globalThis.getComputedStyle

/** Stub just enough of the browser for a Theme role lookup. */
function useRoles(roles: Record<string, string>): void {
	globalThis.document = { documentElement: {} } as unknown as Document
	globalThis.getComputedStyle = (() => ({
		getPropertyValue: (name: string) => roles[name] ?? "",
	})) as unknown as typeof getComputedStyle
}

afterEach(() => {
	globalThis.document = originalDocument
	globalThis.getComputedStyle = originalComputedStyle
})

describe("resolveColour", () => {
	test("a plain CSS value is trimmed and returned", () => {
		useRoles({})
		expect(resolveColour("  inherit  ")).toBe("inherit")
	})

	test("a Theme role resolves to the browser's paint", () => {
		useRoles({ "--ds-color-foreground": "#123456" })
		expect(resolveColour("var(--ds-color-foreground)")).toBe("#123456")
	})

	test("a role that names another role resolves all the way through", () => {
		useRoles({ "--alias": "var(--ds-color-ink)", "--ds-color-ink": "#abcdef" })
		expect(resolveColour("var(--alias)")).toBe("#abcdef")
	})

	test("a fallback that names a role resolves too", () => {
		useRoles({ "--ds-color-ink": "#111111" })
		expect(resolveColour("var(--missing, var(--ds-color-ink))")).toBe("#111111")
	})

	test("a circular role stops instead of looping", () => {
		useRoles({ "--loop": "var(--loop)" })
		expect(resolveColour("var(--loop)")).toBe("var(--loop)")
	})
})
