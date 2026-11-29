import { describe, expect, test } from "bun:test"
import type { PersonNames } from "../item-names"
import { ANNUAL_ROWS } from "../projection/fixtures.test-support"
import type { ViewingRange } from "../viewing-date/range"
import { monthly, netWorthRead } from "../viewing-date/rows.test-support"
import type { FocusFace } from "./focus-types"
import { viewingFaces, viewingFigureWords } from "./viewing-label"

const RANGE: ViewingRange = { first: "2024-11", asOf: "2026-10", last: "2053-12" }
const PEOPLE: PersonNames = new Map([
	["p1", { label: "You", subject: "you" }],
	["p2", { label: "Your partner", subject: "your partner" }],
])
const FACES: readonly FocusFace[] = [
	{ name: "You", initial: "Y", age: 36, role: "holder" },
	{ name: "Your partner", initial: "Y", age: 34, role: "partner" },
]
const ROWS = ANNUAL_ROWS.map((row, index) => ({
	...row,
	ages: [
		{ person: "p1", age: 50 + index },
		{ person: "p2", age: 48 + index },
	],
}))

describe("viewingFaces", () => {
	test("ages the faces by the annual row that holds the viewing month", () => {
		expect(viewingFaces(FACES, ROWS, "2026-10", PEOPLE).map((face) => face.age)).toEqual([50, 48])
		expect(viewingFaces(FACES, ROWS, "2027-06", PEOPLE).map((face) => face.age)).toEqual([50, 48])
		expect(viewingFaces(FACES, ROWS, "2028-06", PEOPLE).map((face) => face.age)).toEqual([51, 49])
	})

	test("keeps the faces without ages outside the annual rows", () => {
		for (const month of ["2025-03", "2053-03"]) {
			const faces = viewingFaces(FACES, ROWS, month, PEOPLE)
			expect(faces.map((face) => face.age)).toEqual([null, null])
			expect(faces.map((face) => face.initial)).toEqual(["Y", "Y"])
		}
	})

	test("leaves a face without a matching person unaged", () => {
		const faces = viewingFaces(
			[...FACES, { name: "A child", initial: "A", age: 9, role: "holder" }],
			ROWS,
			"2026-10",
			PEOPLE,
		)
		expect(faces.at(-1)?.age).toBeNull()
	})
})

describe("viewingFigureWords", () => {
	const THB = [{ currency: "THB", amount: "1214900.00" }]
	const today = { kind: "today", read: netWorthRead("2026-10-31", THB) } as const
	const future = { kind: "future", row: monthly("2035-10-01", "6920000.00") } as const

	test("puts the compact figure before its offset", () => {
		expect(viewingFigureWords(today, "2026-10", RANGE, "THB", false)).toBe("1.21M · today")
		expect(viewingFigureWords(future, "2035-10", RANGE, "THB", false)).toBe("6.92M · in 9 years")
	})

	test("says why a month has no figure, and masks an amount Hide amounts hides", () => {
		expect(
			viewingFigureWords({ kind: "ranOut", date: "2053-02-01" }, "2053-03", RANGE, "THB", false),
		).toBe("ran out")
		expect(viewingFigureWords({ kind: "missing" }, "2031-03", RANGE, "THB", false)).toBe(
			"no figure",
		)
		expect(viewingFigureWords(future, "2035-10", RANGE, "THB", true)).toBe("••••• · in 9 years")
	})
})
