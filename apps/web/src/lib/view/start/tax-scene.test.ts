import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { taxModel } from "./tax"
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
	test("draws the married ring, the Separate tag, each claim chip and one wedge per return", () => {
		const scene = sceneOf(coupleBody({ tax: COUPLE_TAX }))
		expect(scene.echo.ring).toBe(true)
		expect(scene.echo.tag).toBe("Separate")
		expect(scene.echo.chips).toEqual([
			{ person: "me", name: "Ploy", chips: ["SS ฿10,500", "1 child"] },
			{ person: "partner", name: "Ton", chips: ["SS ฿10,500", "1 child"] },
		])
		expect(scene.echo.wedges.map((wedge) => [wedge.name, wedge.text])).toEqual([
			["Ploy", "Tax after Next"],
			["Ton", "Tax after Next"],
		])
		expect(scene.figure).toBeNull()
	})

	test("words an unmarried pair's two returns as Separate returns, with no ring", () => {
		const scene = sceneOf(coupleBody({ married: undefined, tax: null }))
		expect(scene.echo.ring).toBe(false)
		expect(scene.echo.tag).toBe("Separate returns")
	})

	test("draws one Together wedge, with the joint return's chips under both adults", () => {
		const joint = { ...COUPLE_TAX, filing: "joint" as const, returns: [COUPLE_TAX.returns[0]!] }
		const scene = sceneOf(coupleBody({ tax: joint }))
		expect(scene.echo.tag).toBe("Together")
		expect(scene.echo.wedges).toHaveLength(1)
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

	test("shows no figure without a full year, so the wedges stay", () => {
		const snapshot = taxSnapshot(coupleBody({ tax: COUPLE_TAX }), {
			tax: COUPLE_TAX_PROFILE,
			taxYears: [taxYear({ partial: true })],
		})
		const model = taxModel(coupleBody({ tax: COUPLE_TAX }))
		expect(taxFigure(snapshot, model)).toBeNull()
		expect(sceneOf(coupleBody({ tax: COUPLE_TAX }), null).echo.wedges).toHaveLength(2)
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
