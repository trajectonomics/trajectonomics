import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { jumpMatches, jumpOptions, parseTyped } from "./jump"
import { viewingRange } from "./range"

const DEMO: Snapshot = snapshotSchema.parse(await demoSnapshotJson())
const RANGE = viewingRange(DEMO.params)

describe("typing a month", () => {
	test("reads every form the menu accepts, trimmed and case-insensitively", () => {
		const forms: readonly [string, string][] = [
			["2035-05", "2035-05"],
			["2035/5", "2035-05"],
			["5/2035", "2035-05"],
			["05/2035", "2035-05"],
			["May 2035", "2035-05"],
			["may 2035", "2035-05"],
			["September 2035", "2035-09"],
			["Sep 2035", "2035-09"],
			["2035 May", "2035-05"],
			["2035 sep", "2035-09"],
			["Sept 2035", "2035-09"],
			["june 2035", "2035-06"],
			["  2035  ", "2035-01"],
			["2035", "2035-01"],
		]
		for (const [text, month] of forms) expect(parseTyped(text, RANGE), text).toBe(month)
	})

	test("clamps a typed month into the range, including a bare year before its first", () => {
		expect(parseTyped("2099-01", RANGE)).toBe("2053-12")
		expect(parseTyped("2020-06", RANGE)).toBe("2024-11")
		expect(parseTyped("2024", RANGE)).toBe("2024-11")
		expect(parseTyped("2053-12", RANGE)).toBe("2053-12")
	})

	test("names no month for text that is not one", () => {
		for (const text of ["", "life", "2026-13", "13/2035", "Foo 2035", "2035 Foo", "2035-00"])
			expect(parseTyped(text, RANGE), text).toBeNull()
	})
})

describe("the named jumps", () => {
	test("lists the Demo's base plan in reading order, with its Milestone's stated name", () => {
		expect(jumpOptions(DEMO, "base", RANGE)).toEqual([
			{ id: "today", label: "Today", detail: "Oct 2026", month: "2026-10", kind: "today" },
			{
				id: "new-year",
				label: "New year",
				detail: "Jan 2027",
				month: "2027-01",
				kind: "new-year",
			},
			{
				id: "stop",
				label: "Stop work",
				detail: "Oct 2040",
				month: "2040-10",
				kind: "stop",
			},
			{
				id: "milestone:car-paid-off",
				label: "Car paid off",
				detail: "Jan 2031",
				month: "2031-01",
				kind: "milestone",
			},
			{
				id: "milestone:net-worth-ten-million",
				label: "10M net worth",
				detail: "Mar 2039",
				month: "2039-03",
				kind: "milestone",
			},
		])
	})

	test("a plan that runs out offers the run-out instead of a stop-work date", () => {
		const options = jumpOptions(DEMO, "retire-early", RANGE)
		expect(options.map((one) => one.id)).toEqual([
			"today",
			"new-year",
			"milestone:car-paid-off",
			"milestone:net-worth-ten-million",
			"runs-out",
		])
		expect(options.at(-1)).toEqual({
			id: "runs-out",
			label: "Plan runs out",
			detail: "Feb 2053",
			month: "2053-02",
			kind: "runs-out",
		})
	})

	test("drops named months the range does not hold, without clamping them", () => {
		const short = viewingRange({ ...DEMO.params, horizon: "2032-12-31" })
		const options = jumpOptions(DEMO, "base", short)
		expect(options.map((one) => one.id)).toEqual(["today", "new-year", "milestone:car-paid-off"])
		const late = viewingRange({ ...DEMO.params, asOf: "2053-10-31" })
		expect(jumpOptions(DEMO, "base", late).map((one) => one.id)).not.toContain("new-year")
	})
})

describe("matching what is typed", () => {
	const options = jumpOptions(DEMO, "base", RANGE)

	test("an empty text offers every named jump", () => {
		expect(jumpMatches("", options, RANGE)).toEqual(options)
	})

	test("a typed month comes first, even when a named option matches too", () => {
		const matched = jumpMatches("2035", options, RANGE)
		expect(matched[0]).toEqual({
			id: "typed",
			label: "Go to Jan 2035",
			detail: "",
			month: "2035-01",
			kind: "typed",
		})
		expect(matched).toHaveLength(1)
	})

	test("finds a name or a short month without regard to case, in the named order", () => {
		expect(jumpMatches("CAR", options, RANGE).map((one) => one.id)).toEqual([
			"milestone:car-paid-off",
		])
		expect(jumpMatches("oct", options, RANGE).map((one) => one.id)).toEqual(["today", "stop"])
		expect(jumpMatches("new YEAR", options, RANGE).map((one) => one.id)).toEqual(["new-year"])
	})
})
