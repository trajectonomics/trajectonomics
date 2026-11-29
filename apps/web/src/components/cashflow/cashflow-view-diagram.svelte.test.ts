import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import { ACCOUNTS, richBody } from "./cashflow-view.test-support"

beforeEach(() => replaceSnapshot({ ...DEMO, reads: { ...DEMO.reads, accounts: ACCOUNTS } }))
afterAll(() => snapshotLoader.replace(LOADING))

/** The phone diagram and its screen-reader table, after the focus point's own sr list. */
function stacked(body: string): string {
	const start = body.indexOf("md:hidden")
	return body.slice(start, body.indexOf('<div class="sr-only">', start))
}

describe("the Cash flow diagram", () => {
	test("the hidden table sits inside an sr-only div, which is what the page clips", () => {
		expect(richBody()).toMatch(/<div class="sr-only">\s*<table>/)
	})

	test("the diagram is named by the Reporting year it draws", () => {
		expect(richBody()).toContain("<caption>Cash flow, 2026, each band and its amount</caption>")
	})

	test("the diagram's labels are hidden from a screen reader, which reads the bands and the table", () => {
		const body = richBody()
		expect(body).toContain("<text")
		expect(body.match(/<text /g)?.length).toBe(body.match(/<text [^>]*aria-hidden="true"/g)?.length)
	})

	test("the wide diagram is for a medium screen and up, and the stacked one for a phone", () => {
		const body = richBody()
		// The focus waterfall, two diagrams and the one zero-size probe all measure through.
		expect(body.match(/<svg/g)?.length).toBe(4)
		expect(body).toMatch(/class="max-w-full overflow-x-auto[^"]*hidden md:block"/)
		expect(body).toMatch(/class="[^"]*md:hidden"/)
		// The stacked one has no minimum width and no scroll box of its own.
		const stacked = body.slice(body.indexOf("md:hidden"), body.indexOf('<div class="sr-only">'))
		expect(stacked).not.toContain("min-w-")
		expect(stacked).not.toContain("overflow-x")
	})

	test("the stacked diagram names every band and shows each CLI figure, grouped, once", () => {
		const body = richBody()
		const wide = body.slice(0, body.indexOf("md:hidden"))
		const drawn = stacked(body)
		expect(drawn).toContain("Where it comes from")
		expect(drawn).toContain("Where it goes")
		// The figures are the lines' own amounts, grouped. The refund shows with its sign taken off.
		for (const amount of ["120,000.00", "1,800.00", "3,000.00", "1,500.00"]) {
			expect(drawn).toContain(`>${amount}<`)
		}
		for (const amount of [
			"6,000.00",
			"30,000.00",
			"18,000.00",
			"36,000.00",
			"28,800.00",
			"4,800.00",
		]) {
			expect(drawn).toContain(`>${amount}<`)
		}
		expect(drawn).toContain('aria-label="Salary, 120,000.00"')
		expect(drawn.match(/role="button"/g)?.length).toBe(wide.match(/role="button"/g)?.length ?? -1)
	})

	test("the stacked diagram of a Shortfall year draws its unmet money, and keeps one table", () => {
		const body = richBody("2027-10")
		const drawn = stacked(body)
		expect(drawn).toContain(">500.00<")
		expect(body.match(/<div class="sr-only">/g)?.length).toBe(2)
	})

	test("a focused band shows its ring: a stacked bar follows its group, a wide band draws its stroke", () => {
		const body = richBody()
		const drawn = stacked(body)
		expect(drawn).toContain('class="group cursor-pointer outline-none hover:opacity-85"')
		expect(drawn).toContain("group-focus-visible:stroke-ring group-focus-visible:stroke-2")
		expect(body).toContain("hover:opacity-85 focus-visible:stroke-ring focus-visible:stroke-2")
	})
})
