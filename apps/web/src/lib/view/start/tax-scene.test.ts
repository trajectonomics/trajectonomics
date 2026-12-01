import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxDraftsOf, taxModel } from "./tax"
import { taxFigure } from "./tax-figure"
import { COUPLE_TAX_PROFILE, taxSnapshot, taxYear } from "./tax-fixtures.test-support"
import { taxScene } from "./tax-scene"
import { scenePeople } from "./you-scene"

/** One tax walk, so a figure's bar draws from the CLI's own figures. */
const WALK = {
	assessable: "360000.00",
	expenses: "180000.00",
	allowances: "100500.00",
	taxableIncome: "79500.00",
}

/** The picture of a body, before a save unless a figure is passed. */
function sceneOf(body: ReturnType<typeof coupleBody>, figure = null) {
	const model = taxModel(body)
	return taxScene(model, scenePeople(body.people, body.people, body.asOf), figure)
}

describe("the Tax picture before a save", () => {
	test("draws the ring, the tag, each income echo and claim chip, and one line per return", () => {
		const scene = sceneOf(coupleBody({ tax: COUPLE_TAX }))
		expect(scene.echo.ring).toBe(true)
		expect(scene.echo.tag).toBe("Separate")
		expect(scene.echo.chips).toEqual([
			{ person: "me", name: "Ploy", chips: ["SS ฿10,500", "1 child"] },
			{ person: "partner", name: "Ton", chips: ["SS ฿10,500", "1 child"] },
		])
		expect(scene.echo.incomes).toEqual([
			{ person: "me", lines: ["Salary ฿30,000/mo"] },
			{ person: "partner", lines: ["Earnings ฿28,000/mo"] },
		])
		expect(scene.echo.lines.map((line) => [line.name, line.text])).toEqual([
			["Ploy", "Tax after Next"],
			["Ton", "Tax after Next"],
		])
		expect(scene.echo.tax).toBe("Tax")
		expect(scene.figure).toBeNull()
	})

	test("words an unmarried pair's two returns as Separate returns, with no ring", () => {
		const scene = sceneOf(coupleBody({ married: undefined, tax: null }))
		expect(scene.echo.ring).toBe(false)
		expect(scene.echo.tag).toBe("Separate returns")
	})

	test("draws no Tax box and no line when nobody has an income", () => {
		const body = coupleBody({ incomes: [], tax: null })
		const scene = sceneOf(body)
		expect(scene.echo.lines).toEqual([])
		expect(scene.echo.tax).toBeNull()
	})

	test("draws a stored social security chip for an income that no longer qualifies, because it is still counted", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		const drafts = taxDraftsOf(body)
		const hidden = { ...drafts, kinds: { ...drafts.kinds, "in-1": "income.section40_2" } }
		const model = taxModel(body, hidden)
		expect(model.returns[0]?.socialOnlyStored).toBe(true)
		const scene = taxScene(model, scenePeople(body.people, body.people, body.asOf), null)
		expect(scene.echo.chips[0]?.chips).toContain("SS ฿10,500")
	})

	test("draws a grouped amount's chip, and none for text that is no amount", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		const drafts = taxDraftsOf(body)
		const chips = (socialSecurity: string) => {
			const claims = { ...drafts.claims, me: { ...drafts.claims["me"], socialSecurity } }
			const model = taxModel(body, { ...drafts, claims })
			return taxScene(model, scenePeople(body.people, body.people, body.asOf), null).echo.chips[0]
				?.chips
		}
		expect(chips("9,000")).toContain("SS ฿9,000")
		for (const none of ["0", "0.00", "-5", "abc"]) expect(chips(none)).toEqual(["1 child"])
	})

	test("draws one joined line, with the joint return's chips under both adults", () => {
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		const scene = sceneOf(coupleBody({ tax: joint }))
		expect(scene.echo.tag).toBe("Together")
		expect(scene.echo.lines.map((line) => line.name)).toEqual(["You two"])
		expect(scene.echo.chips.map((one) => [one.name, one.chips])).toEqual([
			["Ploy", ["SS ฿10,500", "1 child"]],
			["Ton", ["SS ฿10,500", "1 child"]],
		])
	})
})

describe("the Tax picture after a save", () => {
	/** A taxed couple whose projection states a partial 2026 and a full 2027, one Return owing and one not. */
	function saved() {
		const body = coupleBody({ tax: COUPLE_TAX })
		return taxSnapshot(body, {
			tax: COUPLE_TAX_PROFILE,
			taxYears: [
				taxYear({ from: "2026-01-01", partial: true }),
				taxYear({ filer: "me", due: "475.00", walk: WALK }),
				taxYear({ filer: "partner", due: "0.00", walk: { ...WALK, assessable: "336000.00" } }),
				taxYear({ from: "2028-01-01", due: "480.00" }),
			],
		})
	}

	test("states the first full year's due per person, never a sum, and notes a return may still be filed", () => {
		const snapshot = saved()
		const model = taxModel(coupleBody({ tax: COUPLE_TAX }))
		const figure = taxFigure(snapshot, model)
		expect(figure?.year).toBe(2027)
		expect(figure?.line).toBe("Tax in 2027 · Ploy ฿475 · Ton no tax")
		expect(figure?.rows.map((row) => row.due)).toEqual(["475.00", "0.00"])
		expect(figure?.rows.map((row) => row.bar !== null)).toEqual([true, true])
		expect(figure?.mayFile).toBe(true)
		expect(figure?.summary).toContain("Tax in 2027: Ploy ฿475.00 · Ton no tax")
		expect(figure?.summary).toContain("You may still need to file a return.")
	})

	test("shows no figure without a full year, so the lines stay", () => {
		const snapshot = taxSnapshot(coupleBody({ tax: COUPLE_TAX }), {
			tax: COUPLE_TAX_PROFILE,
			taxYears: [taxYear({ partial: true })],
		})
		const model = taxModel(coupleBody({ tax: COUPLE_TAX }))
		expect(taxFigure(snapshot, model)).toBeNull()
		expect(sceneOf(coupleBody({ tax: COUPLE_TAX }), null).echo.lines).toHaveLength(2)
	})

	test("says ฿0.50 rather than no tax: only a due of 0.00 is no tax", () => {
		const body = coupleBody({ tax: COUPLE_TAX })
		const snapshot = taxSnapshot(body, {
			tax: COUPLE_TAX_PROFILE,
			taxYears: [
				taxYear({ from: "2026-01-01", partial: true }),
				taxYear({ filer: "me", due: "0.50", walk: WALK }),
				taxYear({ filer: "partner", due: "0.00", walk: WALK }),
			],
		})
		expect(taxFigure(snapshot, taxModel(body))?.line).toBe("Tax in 2027 · Ploy ฿0.50 · Ton no tax")
	})

	test("keeps each Return's own bar, and names the exact due for a screen reader", () => {
		const snapshot = saved()
		const model = taxModel(coupleBody({ tax: COUPLE_TAX }))
		const figure = taxFigure(snapshot, model)
		const scene = taxScene(
			model,
			scenePeople(coupleBody().people, coupleBody().people, "2026-12-01"),
			figure,
		)
		expect(scene.summary).toContain("Tax in 2027: Ploy ฿475.00 · Ton no tax")
		expect(scene.figure?.line).toContain("Ton no tax")
	})
})
