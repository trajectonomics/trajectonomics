import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { setupBody } from "../../lib/edit/setup-fixtures.test-support"
import { COUPLE_TAX } from "../../lib/edit/setup-tax-fixtures.test-support"
import { taxModel } from "../../lib/view/start/tax"
import { type TaxFigure, taxFigure } from "../../lib/view/start/tax-figure"
import {
	COUPLE_TAX_PROFILE,
	taxSnapshot,
	taxYear,
} from "../../lib/view/start/tax-fixtures.test-support"
import { TAX_WORDS } from "../../lib/view/start/tax-words"
import TaxFigureView from "./TaxFigure.svelte"

/** One tax walk, so a figure's bar draws from the CLI's own figures. */
const WALK = {
	assessable: "360000.00",
	expenses: "180000.00",
	allowances: "100500.00",
	taxableIncome: "79500.00",
}

/** A taxed couple's figure: Ploy owes 475 and Ton owes nothing. */
function figureOf(due: string): TaxFigure {
	const body = coupleBody({ tax: COUPLE_TAX })
	const snapshot = taxSnapshot(body, {
		tax: COUPLE_TAX_PROFILE,
		taxYears: [
			taxYear({ from: "2026-01-01", partial: true }),
			taxYear({ filer: "me", due, walk: WALK }),
			taxYear({ filer: "partner", due: "0.00", walk: WALK }),
		],
	})
	const figure = taxFigure(snapshot, taxModel(body))
	if (figure === null) throw new Error("the fixture states no figure")
	return figure
}

/** The picture's markup, as a server render draws it. */
const markupOf = (figure: TaxFigure): string => render(TaxFigureView, { props: { figure } }).body

/** The legend's own markup, without the line or the bars. */
function legendOf(body: string): string {
	return /data-tax-legend[^>]*>([\s\S]*?)<\/div>/.exec(body)?.[1] ?? ""
}

describe("the Tax figure's rendered markup", () => {
	test("states each due exactly once", () => {
		const figure = figureOf("475.00")
		const body = markupOf(figure)
		for (const row of figure.rows) {
			const shown = row.noTax ? TAX_WORDS.taxNoTax : "฿475"
			expect(body.split(shown)).toHaveLength(2)
		}
	})

	test("lists tax in the legend only when some Return owes", () => {
		const owing = legendOf(markupOf(figureOf("475.00")))
		expect(owing).toMatch(/>tax<\/span>/)
		const none = legendOf(markupOf(figureOf("0.00")))
		expect(none).not.toMatch(/>tax<\/span>/)
		expect(none).toContain("costs")
	})

	// A separator drawn between items ends a line when the legend wraps on a phone.
	test("draws the legend's words with no separator between them", () => {
		const legend = legendOf(markupOf(figureOf("475.00")))
		expect(legend).not.toContain("·")
		expect(legend.match(/inline-flex/g)).toHaveLength(4)
	})

	test("marks a due above zero with one fixed-size pointer, and none when nothing is owed", () => {
		expect(markupOf(figureOf("475.00")).match(/data-tax-pointer/g)).toHaveLength(1)
		expect(markupOf(figureOf("0.00")).match(/data-tax-pointer/g)).toBeNull()
	})

	test("reads Tax {year}: ฿475 on the strip when one Return files", () => {
		const body = setupBody()
		const snapshot = taxSnapshot(body, {
			tax: { tax: "th-2026", filingStatus: "single", children: 1, childrenAtHigherRate: 1 },
			taxYears: [taxYear({ filer: "me", due: "475.00", walk: WALK })],
		})
		const figure = taxFigure(snapshot, taxModel(body))
		expect(figure?.short).toBe("Tax 2027: ฿475")
		expect(figure?.line).toBe("Tax in 2027 · Ploy ฿475")
	})
})
