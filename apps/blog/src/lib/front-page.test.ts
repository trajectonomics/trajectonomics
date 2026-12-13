import { describe, expect, test } from "bun:test"
import { featuredAndRest } from "./front-page"
import type { Language } from "./languages"

/** One minimal front-page entry: an id to tell entries apart, and the Post's Languages. */
function entry(id: string, languages: readonly Language[]) {
	return { id, post: { languages } }
}

describe("the front page's featured Post", () => {
	const thOnlyNewest = entry("th-only-newest", ["th"])
	const bothNewer = entry("both-newer", ["en", "th"])
	const enOlder = entry("en-older", ["en"])
	const entries = [thOnlyNewest, bothNewer, enOlder]

	test("is the newest Post written in the tree's Language, skipping a newer Post written only in another", () => {
		const { featured, rest } = featuredAndRest(entries, "en")
		expect(featured).toBe(bothNewer)
		expect(rest).toEqual([thOnlyNewest, enOlder])
	})

	test("is the newest Post when it is written in the tree's Language", () => {
		const { featured, rest } = featuredAndRest(entries, "th")
		expect(featured).toBe(thOnlyNewest)
		expect(rest).toEqual([bothNewer, enOlder])
	})

	test("falls back to the newest Post overall when no Post is written in the tree's Language", () => {
		const thOnlyOlder = entry("th-only-older", ["th"])
		const { featured, rest } = featuredAndRest([thOnlyNewest, thOnlyOlder], "en")
		expect(featured).toBe(thOnlyNewest)
		expect(rest).toEqual([thOnlyOlder])
	})

	test("is nothing, with an empty rest, when there are no Posts", () => {
		expect(featuredAndRest([], "en")).toEqual({ featured: undefined, rest: [] })
	})
})
