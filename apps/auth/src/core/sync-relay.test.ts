import { describe, expect, it } from "bun:test"
import { lastNumber, parseLogPage, parseMeSpaces, stringField } from "./sync-relay"

const SPACE = "b".repeat(32)

describe("parseMeSpaces", () => {
	it("reads each row's space id and role", () => {
		expect(
			parseMeSpaces({ account_id: "x", spaces: [{ space_id: SPACE, role: "writer" }] }),
		).toEqual([{ space_id: SPACE, role: "writer" }])
		expect(parseMeSpaces({ spaces: [] })).toEqual([])
	})

	it("refuses any answer that is not the listing's shape", () => {
		const refused: unknown[] = [
			null,
			{},
			{ spaces: "none" },
			{ spaces: [null] },
			{ spaces: [{ space_id: "B".repeat(32), role: "owner" }] },
			{ spaces: [{ space_id: "c".repeat(31), role: "owner" }] },
			{ spaces: [{ space_id: SPACE, role: "boss" }] },
			{ spaces: [{ space_id: SPACE }] },
			{
				spaces: [
					{ space_id: SPACE, role: "owner" },
					{ space_id: 7, role: "owner" },
				],
			},
		]
		for (const body of refused) expect(parseMeSpaces(body)).toBeUndefined()
	})
})

describe("parseLogPage", () => {
	it("reads the entries, whether more follow, and whether a notice marks the space deleted", () => {
		expect(parseLogPage({ entries: [1], envelopes: [], more: true })).toEqual({
			entries: [1],
			more: true,
			deleted: false,
		})
		expect(parseLogPage({ entries: [], more: false, notice: { at: 9 } })).toEqual({
			entries: [],
			more: false,
			deleted: true,
		})
	})

	it("treats a missing or non-boolean `more` as the last page", () => {
		expect(parseLogPage({ entries: [], more: "yes" })?.more).toBe(false)
		expect(parseLogPage({ entries: [] })?.more).toBe(false)
	})

	it("refuses an answer without an entries list", () => {
		for (const body of [null, "log", {}, { entries: {} }]) {
			expect(parseLogPage(body)).toBeUndefined()
		}
	})
})

describe("lastNumber", () => {
	it("gives the n of the last entry, which is the `after` of the next page", () => {
		expect(lastNumber([{ n: 4 }, { n: 5 }])).toBe(5)
	})

	it("gives nothing for an empty page or a last entry with no whole n", () => {
		expect(lastNumber([])).toBeUndefined()
		expect(lastNumber([{ n: "5" }])).toBeUndefined()
		expect(lastNumber([{ n: 1.5 }])).toBeUndefined()
		expect(lastNumber([null])).toBeUndefined()
	})
})

describe("stringField", () => {
	it("reads a named string, such as a 410's reason, and gives nothing otherwise", () => {
		expect(stringField({ error: "gone", reason: "deleted" }, "reason")).toBe("deleted")
		expect(stringField({ reason: 7 }, "reason")).toBeUndefined()
		expect(stringField({ error: "gone" }, "reason")).toBeUndefined()
		expect(stringField(null, "reason")).toBeUndefined()
	})
})
