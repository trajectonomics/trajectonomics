import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX } from "../../edit/setup-tax-fixtures.test-support"
import { setupAnswersOf } from "./answers"
import { account } from "./ledger-fixtures.test-support"
import { lifeModel } from "./life"
import { type StopFixtureOptions, stopSnapshot } from "./stop-fixtures.test-support"
import { COUPLE_TAX_PROFILE, taxYear } from "./tax-fixtures.test-support"

/** One tax walk, so a figure's bar draws from the CLI's own figures. */
const WALK = {
	assessable: "360000.00",
	expenses: "180000.00",
	allowances: "100500.00",
	taxableIncome: "79500.00",
}

/** A saved couple's Snapshot with both Returns' 2027 dues in the projection. */
function saved() {
	return stopSnapshot(coupleBody({ stopAge: 33, tax: COUPLE_TAX }), {
		stopDate: "2036-06-30",
		tax: COUPLE_TAX_PROFILE,
		taxYears: [
			taxYear({ from: "2026-01-01", partial: true }),
			taxYear({ filer: "me", due: "475.00", walk: WALK }),
			taxYear({ filer: "partner", due: "0.00", walk: { ...WALK, assessable: "336000.00" } }),
		],
	})
}

/** The panels one body's Snapshot draws. */
function modelOf(body: ReturnType<typeof coupleBody>, options: StopFixtureOptions = {}) {
	const snapshot = stopSnapshot(body, options)
	return lifeModel(snapshot, setupAnswersOf(snapshot))
}

describe("Your life's panels", () => {
	test("draws Work and Spending, and Have & owe only with an open Account", () => {
		const none = modelOf(coupleBody({ tax: null }))
		expect(none.work).not.toBeNull()
		expect(none.spend).not.toBeNull()
		expect(none.have).toBeNull()
		const opened = modelOf(coupleBody({ tax: null }), {
			accounts: [account("a-bank", "Bank", "asset")],
		})
		expect(opened.have?.scene).not.toBeNull()
	})

	test("draws no Spending when no cost is named, and no Tax when nobody has an income", () => {
		const childless = coupleBody({
			tax: null,
			costs: [],
			people: coupleBody().people.filter((person) => person.role !== "dependent"),
		})
		expect(modelOf(childless).spend).toBeNull()
		const noIncome = modelOf(coupleBody({ tax: null, incomes: [] }))
		expect(noIncome.tax).toBeNull()
		expect(noIncome.taxMissing).toBe(false)
	})

	test("marks tax missing when an income is stored and the plan holds no tax", () => {
		const untaxed = modelOf(coupleBody({ tax: null }))
		expect(untaxed.tax).toBeNull()
		expect(untaxed.taxMissing).toBe(true)
	})

	test("states the Tax panel's line from the projection's first full year", () => {
		expect(
			modelOf(coupleBody({ tax: COUPLE_TAX }), {
				tax: COUPLE_TAX_PROFILE,
				taxYears: savedTaxYears(),
			}).tax?.line,
		).toBe("Tax in 2027 · Ploy ฿475 · Ton no tax")
	})
})

/** The saved tax years, so the line test and the saved Snapshot state the same dues. */
function savedTaxYears() {
	return [
		taxYear({ from: "2026-01-01", partial: true }),
		taxYear({ filer: "me", due: "475.00", walk: WALK }),
		taxYear({ filer: "partner", due: "0.00", walk: { ...WALK, assessable: "336000.00" } }),
	]
}

describe("Your life's timeline", () => {
	test("draws the stored stop from the CLI, and no stop before a save", () => {
		const savedModel = lifeModel(saved(), setupAnswersOf(saved()))
		expect(savedModel.stopped).toBe(true)
		expect(savedModel.timeline.stopMark?.label).toBe("Stop at 33 · Jun 2036")
		const body = coupleBody({ tax: null })
		const early = modelOf(body)
		expect(early.stopped).toBe(false)
		expect(early.timeline.stopMark).toBeNull()
	})
})
