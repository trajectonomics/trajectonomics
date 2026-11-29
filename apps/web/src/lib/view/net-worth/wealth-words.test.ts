import { describe, expect, test } from "bun:test"
import type { WealthColumn } from "./wealth-points"
import { WEALTH_CAPTION, wealthWords } from "./wealth-words"

const COLUMNS: readonly WealthColumn[] = [
	{
		date: "2026-10-31",
		kind: "history",
		net: "1214900.00",
		parts: [{ key: "bank", label: "Bank", amount: "1600000.00", value: 1600000, debt: false }],
	},
	{
		date: "2027-10-31",
		kind: "plan",
		net: "1726541.08",
		parts: [{ key: "loan", label: "Loan", amount: "89780.59", value: -89780.59, debt: true }],
	},
	{
		date: "2027-11-30",
		kind: "plan",
		net: null,
		parts: [],
	},
]

describe("wealthWords", () => {
	test("names the two parts in one caption and says the line's styles in the summary", () => {
		const words = wealthWords(COLUMNS, false)
		expect(words.caption).toBe(WEALTH_CAPTION)
		expect(words.caption).toBe("Months up to today, then the plan's year-ends")
		expect(words.summary).toContain("solid")
		expect(words.summary).toContain("dashed")
	})

	test("lists each column's date, net and every account's CLI string", () => {
		const words = wealthWords(COLUMNS, false)
		expect(words.rows[0]).toMatchObject({
			date: "31 Oct 2026",
			net: "1214900.00",
			parts: [{ label: "Bank", amount: "1600000.00" }],
		})
		expect(words.rows[1]?.parts).toMatchObject([{ label: "Loan", amount: "89780.59" }])
		expect(new Set(words.rows.map((row) => row.key)).size).toBe(words.rows.length)
		expect(words.rows[2]?.net).toBe("Not stated")
	})

	test("hides every figure, including the ones a screen reader would read", () => {
		const text = JSON.stringify(wealthWords(COLUMNS, true))
		expect(text).toContain("•••••")
		expect(text).not.toContain("1214900.00")
		expect(text).not.toContain("1600000.00")
		expect(text).not.toContain("89780.59")
	})
})
