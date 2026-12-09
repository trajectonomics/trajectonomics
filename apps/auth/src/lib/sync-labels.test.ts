import { describe, expect, it } from "bun:test"
import { dictionaryFor, LANGUAGES } from "./language"
import { roleWordOf, shortSyncId } from "./sync-labels"

describe("shortSyncId", () => {
	it("shows the first eight characters of a long id, then an ellipsis", () => {
		expect(shortSyncId("abcdefghijklmnop")).toBe("abcdefgh…")
	})

	it("shows a short id whole", () => {
		expect(shortSyncId("abcdefgh")).toBe("abcdefgh")
		expect(shortSyncId("abc")).toBe("abc")
	})
})

describe("roleWordOf", () => {
	it("names every role in the page's language", () => {
		const roles = ["owner", "admin", "writer", "reader", "emergency"] as const
		for (const language of LANGUAGES) {
			const words = dictionaryFor(language)
			const names = roles.map((role) => roleWordOf(words, role))
			expect(new Set(names).size).toBe(roles.length)
			for (const name of names) expect(name.trim().length).toBeGreaterThan(0)
		}
	})

	it("names the emergency role as an emergency contact, in English", () => {
		expect(roleWordOf(dictionaryFor("en"), "emergency")).toBe("Emergency contact")
	})
})
