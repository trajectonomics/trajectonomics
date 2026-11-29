import { describe, expect, test } from "bun:test"
import { projectionRun } from "../compare/projection.test-support"
import { plainYear, walkedYear } from "./brackets.test-support"
import { taxFocusView } from "./focus"

const NEXT = { from: "2027-01-01", to: "2027-12-31", settlementDate: "2028-03-31" }

/** A plan with Thailand's Levy walked first, and a second Levy after it: `traj` flattens them Levy by Levy. */
const TWO_LEVIES = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ levy: "th-2026-pit", owed: "89000.00" }),
		walkedYear({ levy: "th-2026-pit", ...NEXT, owed: "91080.00" }),
		plainYear({ levy: "local-2026", owed: "5.00" }),
		plainYear({ levy: "local-2026", ...NEXT, owed: "6.00" }),
	],
})

describe("a plan with two Levies", () => {
	test("reads the first Levy's year and its walk at the As-of month, not the later Levy's", () => {
		const view = taxFocusView(TWO_LEVIES, null, false, "2026-10")
		expect(view?.owed).toBe("89000.00")
		expect(view?.label).toContain("How much tax for 2026?")
		expect(view?.pyramid?.bands.length).toBe(8)
		expect(view?.pyramid?.topRate).toBe("10%")
	})

	test("reads the first Levy's year and its walk at a later month too", () => {
		const view = taxFocusView(TWO_LEVIES, null, false, "2027-06")
		expect(view?.owed).toBe("91080.00")
		expect(view?.label).toContain("How much tax for 2027?")
		expect(view?.pyramid?.bands.length).toBe(8)
		expect(view?.pyramid?.topRate).toBe("10%")
	})
})

/** Two Filers: the partner states a later year than `me` does, so the last match is the partner's. */
const SEPARATE = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ filer: "me", levy: "th-2026-pit@me", owed: "90000.00" }),
		walkedYear({ filer: "partner", levy: "th-2026-pit@partner", owed: "4600.00" }),
		walkedYear({
			filer: "partner",
			levy: "th-2026-pit@partner",
			from: "2030-01-01",
			to: "2030-12-31",
			settlementDate: "2031-03-31",
			owed: "5600.00",
		}),
	],
})

describe("the Return's own years", () => {
	test("reads only the Return it is given, before the month picks a year", () => {
		const me = taxFocusView(SEPARATE, null, false, "2030-06", "me")
		expect(me?.owed).toBe("90000.00")
		expect(me?.label).toContain("How much tax for 2026?")
	})
})

/** A hand-written Levy whose years are 2026 and 2030: the month alone picks the later one. */
const PLAIN_YEARS = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		plainYear({ owed: "17500.00" }),
		plainYear({
			from: "2030-01-01",
			to: "2030-12-31",
			settlementDate: "2031-03-31",
			owed: "120000.00",
		}),
	],
})

describe("a hand-written Levy's focus year", () => {
	test("is the year the month picks, not the first year", () => {
		const view = taxFocusView(PLAIN_YEARS, null, false, "2030-06")
		expect(view?.owed).toBe("120000.00")
		expect(view?.label).toContain("How much tax for 2030?")
	})
})

/** Two hand-written Levies: the first states 2026, and the later one 2030. */
const PLAIN_BESIDE = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		plainYear({ levy: "th-2026-pit", owed: "17500.00" }),
		plainYear({
			levy: "local-2026",
			from: "2030-01-01",
			to: "2030-12-31",
			settlementDate: "2031-03-31",
			owed: "120000.00",
		}),
	],
})

describe("a hand-written Levy beside a later one", () => {
	test("focuses the first Levy's year, not a later Levy's", () => {
		const view = taxFocusView(PLAIN_BESIDE, null, false, "2030-06")
		expect(view?.owed).toBe("17500.00")
		expect(view?.label).toContain("How much tax for 2026?")
	})
})

/** Two walked Levies: the first states 2026 and 2027, and the later one 2030. */
const WALKED_BESIDE = projectionRun({
	asOf: "2026-10-31",
	taxYears: [
		walkedYear({ levy: "th-2026-pit", owed: "89000.00" }),
		walkedYear({ levy: "th-2026-pit", ...NEXT, owed: "91080.00" }),
		walkedYear({
			levy: "local-2026",
			from: "2030-01-01",
			to: "2030-12-31",
			settlementDate: "2031-03-31",
			owed: "5.00",
		}),
	],
})

describe("a month inside a later Levy's year", () => {
	test("is read against the first Levy, which says the plan is past its last year", () => {
		const view = taxFocusView(WALKED_BESIDE, null, false, "2030-06")
		expect(view?.owed).toBe("91080.00")
		expect(view?.label).toContain("How much tax for 2027?")
		expect(view?.sentence).not.toBeNull()
	})
})

/** A plan that runs out on 1 Feb 2053, whose last tax year ends in 2052. */
const RUNS_OUT = projectionRun({
	asOf: "2026-10-31",
	horizon: "2053-12-31",
	runsOut: { date: "2053-02-01", unmet: "0.00" },
	taxYears: [
		walkedYear({ owed: "99000.00" }),
		walkedYear({
			from: "2052-01-01",
			to: "2052-12-31",
			settlementDate: "2053-03-31",
			owed: "0.00",
		}),
	],
})

describe("a month after the plan ran out", () => {
	test("says it ran out, rather than that the plan ended at the horizon", () => {
		expect(taxFocusView(RUNS_OUT, null, false, "2053-03")?.sentence).toBe(
			"The plan runs out on 1 Feb 2053, so this is its last year.",
		)
	})
})
