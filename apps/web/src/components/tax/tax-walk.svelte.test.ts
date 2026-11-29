import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { AMOUNT_MASK } from "../../lib/format"
import { ok, projectionRun } from "../../lib/view/compare/projection.test-support"
import { plainYear, walkedYear } from "../../lib/view/tax/brackets.test-support"
import { incomeBar } from "../../lib/view/tax/income-bar"
import TaxWalk from "./TaxWalk.svelte"
import { panel } from "./tax-panel.test-support"

const NEXT = { from: "2027-01-01", to: "2027-12-31", settlementDate: "2028-03-31" }

function page(taxYears = [walkedYear(), walkedYear(NEXT)]): string {
	return panel({ base: ok(projectionRun({ taxYears })) })
}

describe("the Tax page when the CLI walked the tax", () => {
	test("shows the walk with its figures, and no brackets section", () => {
		const body = page()
		expect(body).toContain("From income to tax")
		expect(body).toContain("100,000.00")
		expect(body).not.toContain("Your brackets")
		expect(body).not.toContain("Your top rate")
		expect(body).not.toContain("more taxable income before the next rate")
	})

	test("names the two rates beside the pyramid, before the walk", () => {
		const body = page()
		expect(body).toContain("data-tax-pyramid-facts")
		expect(body).toContain("Top rate")
		expect(body).toContain("3.12% of income paid in tax")
		expect(body).not.toContain("What this rate means")
		expect(body.indexOf("data-tax-pyramid-facts")).toBeLessThan(body.indexOf("From income to tax"))
	})

	test("shows the CLI's note above the walk", () => {
		const note = "The minimum tax applied: 6,000.00 (Section 48(2))."
		const body = page([walkedYear({ notes: [note] })])
		expect(body).toContain(note)
		expect(body.indexOf(note)).toBeLessThan(body.indexOf("From income to tax"))
	})

	test("lists the note alone when the CLI left the brackets and the top rate out", () => {
		const note = "The brackets do not set this year's tax."
		const { brackets: _b, marginalRateBps: _m, toNextBracket: _t, walk: _w, ...rest } = walkedYear()
		const body = page([{ ...rest, notes: [note] }])
		expect(body).toContain(note)
		expect(body).not.toContain("From income to tax")
		expect(body).not.toContain("Taxable income by bracket")
	})

	test("leaves every-year charts and tables to the Plan's Tax tab", () => {
		const body = page()
		expect(body).not.toContain('id="tax-bracket-chart-title"')
		expect(body).not.toContain('id="tax-chart-title"')
		expect(body).not.toContain("Income, tax and rates by tax year")
		expect(body).not.toContain("How to read this chart")
		expect(body).toContain("Tax across every year →")
	})

	test("lays its facts out to wrap on a phone", () => {
		const body = page()
		expect(body).toContain("sm:flex-row")
		expect(body).not.toMatch(/min-w-\[\d/)
	})
})

describe("the Tax walk income bar", () => {
	test("draws one bar with three parts and keeps every exact figure in view under it", () => {
		const body = page()
		const bar = body.slice(body.indexOf("data-tax-income-bar"), body.indexOf("<dl"))
		expect(body).toContain("data-tax-income-bar")
		expect(bar).toContain('data-part="expenses"')
		expect(bar).toContain('data-part="allowances"')
		expect(bar).toContain('data-part="taxable"')
		expect(bar).toContain("Taxable income")
		expect(bar).toContain("Tax")
		expect(body).toContain("Less expenses")
		expect(body).toContain("Tax due")
		expect(body).not.toContain('<dl class="sr-only"')
	})

	test("Hide amounts masks both labels on the bar", () => {
		const fixture = walkedYear()
		const walk = fixture.walk
		if (walk === undefined) throw new Error("the fixture has a walk")
		const bar = incomeBar(walk, fixture.due)
		if (bar === null) throw new Error("the fixture has assessable income")
		preferences.hidden = true
		let body = ""
		try {
			body = render(TaxWalk, { props: { lines: [], bar, currency: "THB" } }).body
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain(AMOUNT_MASK)
		expect(body).toContain("Taxable income")
		expect(body).toContain("Tax")
		for (const figure of ["560000.00", "560k", "17500.00", "17.5k"]) {
			expect(body, `the figure ${figure}`).not.toContain(figure)
		}
	})
})

describe("the Tax page for hand-written tax rules", () => {
	test("shows the page as it was, with no new section and no error", () => {
		const body = page([plainYear(), plainYear(NEXT)])
		for (const text of [
			"This tax year",
			"Your brackets",
			"Lower it with allowances",
			"Taxable income by bracket",
			"Income, tax and rates by tax year",
			"Not stated",
		]) {
			expect(body).not.toContain(text)
		}
		expect(body).not.toContain("Tax years, figures in THB")
		expect(body).toContain("Tax across every year →")
		expect(body).not.toContain('role="alert"')
	})
})
