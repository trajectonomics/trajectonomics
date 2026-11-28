import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { monthStrip } from "../../lib/view/cashflow/month-strip"
import { type CashflowSpan, monthSpans } from "../../lib/view/cashflow/span"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import MonthFocus from "./MonthFocus.svelte"
import MonthStrip from "./MonthStrip.svelte"

const READ = DEMO.reads.projections["base"]
if (READ === undefined || !READ.ok) throw new Error("the Demo has a projection for base")
const MONTHS = monthSpans(READ.data)
const NOV = MONTHS.find((one) => one.key === "2026-11")
if (NOV === undefined) throw new Error("the Demo states Nov 2026")

function focus(span: CashflowSpan, months: readonly CashflowSpan[] = MONTHS): string {
	const slots = monthStrip(months, 2026, 1, span.key, "THB", false)
	return render(MonthFocus, {
		props: { span, name: "Nov 2026", slots, currency: "THB", hidden: false, months },
	}).body
}

/** The screen-reader table's body rows, each as its cells' text in order. */
function rows(body: string): string[][] {
	const table = body.slice(body.indexOf("<tbody"), body.indexOf("</tbody>"))
	return [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
		[...(row[1] ?? "").matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) =>
			(cell[1] ?? "")
				.replace(/<[^>]+>/g, " ")
				.replace(/\s+/g, " ")
				.trim(),
		),
	)
}

describe("Month view's focus point, figure for figure", () => {
	test("the screen-reader table states each month's money in, left over and unmet, in that order", () => {
		const body = focus(NOV)
		expect(body).toContain("<caption>Each month of the year</caption>")
		expect(rows(body)[1]).toEqual(["Nov 2026", "90,000.00 THB", "24,593.90 THB", "0.00 THB"])
	})

	test("a month outside the strip's year is not a row", () => {
		const other = { ...NOV, key: "2027-01", month: "2027-01", year: 2027 }
		expect(rows(focus(NOV, [...MONTHS, other]))).toHaveLength(MONTHS.length)
	})

	test("a short month answers its unmet amount, says short, and takes the warning tone", () => {
		const totals = NOV.totals.map((row) =>
			row.total === "unmet" ? { ...row, amount: "40000.00" } : row,
		)
		const body = focus({ ...NOV, totals })
		expect(body).toContain('data-focus-tone="warn"')
		expect(body).toContain(">short</span>")
		const answer = body.slice(
			body.indexOf("data-focus-answer"),
			body.indexOf("</span></span>", body.indexOf("data-focus-answer")),
		)
		expect(answer).toContain(">40k<")
	})

	test("the answer is compact, and the strip holds nothing a keyboard can reach", () => {
		const body = focus(NOV)
		const answer = body.slice(
			body.indexOf("data-focus-answer"),
			body.indexOf("</span></span>", body.indexOf("data-focus-answer")),
		)
		expect(answer).toContain(">24.5k<")
		const strip = render(MonthStrip, {
			props: { slots: monthStrip(MONTHS, 2026, 1, "2026-11", "THB", false) },
		}).body
		expect(strip).not.toMatch(/<button|<a |tabindex/)
	})
})
