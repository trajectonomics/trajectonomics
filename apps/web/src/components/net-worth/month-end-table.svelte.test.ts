import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { monthEndRows } from "../../lib/view/net-worth/history"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import MonthEndTable from "./MonthEndTable.svelte"

const ROWS = monthEndRows(DEMO.reads.netWorthHistory)
const MARKED = ROWS.findIndex((row) => row.asOf === "30 Jun 2025")

describe("MonthEndTable: the viewing month's row", () => {
	test("marks it with aria-current, a weight, a border and the word Viewing", () => {
		const body = render(MonthEndTable, { props: { rows: ROWS, marked: MARKED } }).body
		expect(body.match(/aria-current="date"/g)).toHaveLength(1)
		const row = body.match(/<tr[^>]*aria-current="date"[^>]*>[\s\S]*?<\/tr>/)?.[0] ?? ""
		expect(row).toContain("30 Jun 2025")
		expect(row).toContain("font-semibold")
		expect(row).toContain("border-ring")
		expect(row).toContain("Viewing")
	})

	test("opens the table on that month and leaves it closed without one", () => {
		const marked = render(MonthEndTable, { props: { rows: ROWS, marked: MARKED } }).body
		expect(marked).toMatch(/<details[^>]*\bopen\b/)
		const whole = render(MonthEndTable, { props: { rows: ROWS, marked: null } }).body
		expect(whole).not.toMatch(/<details[^>]*\bopen\b/)
	})
})
