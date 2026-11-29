import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { monthStrip } from "../../lib/view/cashflow/month-strip"
import type { CashflowSpan } from "../../lib/view/cashflow/span"
import { monthSpans } from "../../lib/view/cashflow/span"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import MonthFocus from "./MonthFocus.svelte"
import MonthStrip from "./MonthStrip.svelte"

const READ = DEMO.reads.projections["base"]
if (READ === undefined || !READ.ok) throw new Error("the Demo has a projection for base")
const RUN = READ.data
const MONTHS = monthSpans(RUN)
const NOV = MONTHS.find((one) => one.key === "2026-11")
const OCT = MONTHS.find((one) => one.key === "2026-10")
if (NOV === undefined || OCT === undefined) throw new Error("the Demo states Oct and Nov 2026")

const slots = (hidden: boolean, months: readonly CashflowSpan[] = MONTHS, shown = "2026-11") =>
	monthStrip(months, 2026, 1, shown, RUN.currency, hidden)

function strip(hidden = false): string {
	return render(MonthStrip, { props: { slots: slots(hidden) } }).body
}

function focus(
	span: CashflowSpan,
	name: string,
	hidden = false,
	months: readonly CashflowSpan[] = MONTHS,
): string {
	return render(MonthFocus, {
		props: {
			span,
			name,
			slots: slots(hidden, months, span.key),
			currency: RUN.currency,
			hidden,
			months,
		},
	}).body
}

describe("MonthStrip", () => {
	test("draws twelve columns, named Jan to Dec, with the stated months' segments on one scale", () => {
		const body = strip()
		expect(body).toContain("data-month-strip")
		expect(body).toContain("grid-cols-12 gap-0.5")
		for (const name of [
			"Jan",
			"Feb",
			"Mar",
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		]) {
			expect(body).toContain(`>${name}</span>`)
		}
		expect(body.match(/height:/g)?.length).toBe(6)
		expect(body).toContain("bg-accent/20")
		expect(body).toContain("bg-accent print:bg-foreground/30")
	})

	test("the unstated months keep a dotted baseline and a muted name; only the shown month is marked", () => {
		const body = strip()
		expect(body).toContain("border-dotted border-muted-foreground")
		expect(body).toContain("text-muted-foreground")
		expect(body.match(/border-b-2/g)?.length).toBe(1)
		expect(body).toContain("font-bold border-b-2 border-accent print:border-foreground")
	})

	test("a stated column carries its hover title; hidden amounts carry none", () => {
		expect(strip()).toContain('title="Nov 2026: 90,000.00 THB in, 24,593.90 THB left over"')
		const hidden = strip(true)
		expect(hidden).not.toContain("title=")
		expect(hidden).not.toContain("90,000.00")
	})

	test("a short month draws money in with the unmet part outlined, as CashflowBar does", () => {
		const short: CashflowSpan = {
			...NOV!,
			totals: [
				{ total: "money in", amount: "90000.00" },
				{ total: "unmet", amount: "1000.00" },
			],
		}
		const body = render(MonthStrip, { props: { slots: slots(false, [short]) } }).body
		expect(body).toContain("bg-success print:bg-foreground/30")
		expect(body).toContain("border-2 border-accent print:border-foreground")
	})

	test("an empty month draws no segment and keeps its mark", () => {
		const body = render(MonthStrip, {
			props: { slots: slots(false, [OCT!], "2026-10") },
		}).body
		expect(body).not.toContain("height:")
		expect(body).toContain("border-b-2")
		expect(body).not.toContain("bg-accent/20")
	})
})

describe("MonthFocus", () => {
	test("labels the shown month, writes its answer on the strip and lists the stated months to a reader", () => {
		const body = focus(NOV!, "Nov 2026")
		expect(body).toContain(
			"Where does your money go in Nov 2026? 24.5k THB left over. From 90k THB coming in.",
		)
		expect(body).toContain("data-focus-answer")
		expect(body).toContain("24.5k")
		expect(body).toContain("left over")
		expect(body).toContain(">Nov 2026</span>")
		expect(body).toContain("data-month-strip")
		expect(body).toContain("<table>")
		for (const column of ["Month", "Money in", "Left over", "Unmet"]) {
			expect(body).toContain(`scope="col">${column}</th>`)
		}
		expect(body.match(/scope="row"/g)?.length).toBe(3)
		for (const month of ["Oct", "Nov", "Dec"]) {
			expect(body).toContain(`scope="row">${month} 2026</th>`)
		}
		expect(body).toContain("90,000.00")
	})

	test("an empty month still answers zero, keeps its mark and draws no segment", () => {
		const body = focus(OCT!, "Oct 2026", false, [OCT!])
		expect(body).toContain(
			"Where does your money go in Oct 2026? 0.00 THB left over. From 0.00 THB coming in.",
		)
		expect(body).toContain("data-focus-answer")
		expect(body).not.toContain("height:")
		expect(body).toContain("border-b-2")
	})

	test("hidden amounts mask the label, the answer and the reader's table", () => {
		const body = focus(NOV!, "Nov 2026", true)
		expect(body).toContain(
			"Where does your money go in Nov 2026? The amount is hidden, and it is left over. From an amount that is hidden coming in.",
		)
		expect(body).not.toContain("24.5k")
		expect(body).not.toContain("90k")
		expect(body).toContain("•••••")
		expect(body).not.toContain("title=")
	})
})
