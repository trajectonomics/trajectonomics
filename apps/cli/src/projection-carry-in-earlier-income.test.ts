// `scenario tax --earlier-income none` fills the missing current Carry-in with an assumed empty record (cli ADR-0091).
import { describe, expect, it } from "bun:test"
import {
	assumedHome,
	carryInFile,
	MID_PERIOD,
	taxedHome,
	thRecord,
} from "./projection/carry-in-support"
import { errorOf, fi, PROJECTION_SCENARIO, projection, projectionHome } from "./projection/testing"
import { runBody } from "./projection-run-support"
import {
	COUPLE_LABELS,
	COUPLE_OWNERS,
	COUPLE_PLAN,
	couple,
	coupleHousehold,
	taxCouple,
} from "./scenario-tax-filers-support"
import { applyScenario, scenario } from "./scenario-test-support"

/** A plan whose own Levy needs the current period, beside the CLI's Levy. */
const OWN_LEVY_SCENARIO = {
	...PROJECTION_SCENARIO,
	levies: [
		{
			id: "national",
			period: { month: 1, day: 1 },
			settlement: { month: 3, day: 31 },
			measures: [
				{ id: "gross", op: "tally", label: "income.section40_1", basis: "gross" },
				{ id: "due", op: "scale", of: "gross", num: 3, den: 100, rounding: "halfUp" },
			],
			due: "due",
		},
	],
}

describe("scenario tax --earlier-income none", () => {
	it("fills the missing current record, echoes it as assumed and says what it assumed", async () => {
		const home = await assumedHome()
		const res = await projection(home, ["run", "--scenario", "base", ...MID_PERIOD])
		expect(res.code).toBe(0)
		const body = runBody(res)
		expect(body.carryIn).toEqual([
			{
				levy: "th-2026-pit",
				periodStart: "2026-01-01",
				tallies: [],
				prepaid: "0.00",
				source: "assumed",
			},
		])
		expect(body.notes).toContain("No income before 2026-06-01 is counted in the 2026 tax year.")
		const reached = await fi(home, ["--scenario", "base", ...MID_PERIOD])
		expect(reached.code).toBe(0)
	})

	it("lets the caller's own record win", async () => {
		const home = await assumedHome()
		const res = await projection(home, [
			"run",
			"--scenario",
			"base",
			...MID_PERIOD,
			"--carry-in",
			carryInFile(home, [thRecord()]),
		])
		expect(res.code).toBe(0)
		const body = runBody(res)
		expect(body.carryIn).toMatchObject([{ periodStart: "2026-01-01", source: "flag" }])
		expect(body.notes.join(" ")).not.toContain("No income before")
	})

	it("still refuses a plan that states no earlier-income assumption, in the same words", async () => {
		const home = await taxedHome()
		const res = await projection(home, ["run", "--scenario", "base", ...MID_PERIOD])
		expect(res.code).toBe(2)
		expect(errorOf(res).message).toBe(
			'The Levy "th-2026-pit" needs a Carry-in record for the period that started 2026-01-01, which this Projection starts inside of.',
		)
	})

	it("writes one assumed record for a joint filing and one per Return for a separate one", async () => {
		const joint = await couple(COUPLE_PLAN, coupleHousehold(COUPLE_OWNERS))
		const jointTax = await taxCouple(joint, "married_joint", COUPLE_LABELS, [
			"--earlier-income",
			"none",
		])
		expect(jointTax.code, jointTax.err).toBe(0)
		const jointRun = await projection(joint, ["run", "--scenario", "base", ...MID_PERIOD])
		expect(jointRun.code, jointRun.err).toBe(0)
		const jointBody = runBody(jointRun)
		expect(jointBody.carryIn?.map((it) => [it.levy, it.source])).toEqual([
			["th-2026-pit", "assumed"],
		])
		expect(jointBody.notes).toContain(
			"No income before 2026-06-01 is counted in the 2026 tax year.",
		)

		const separate = await couple(COUPLE_PLAN, coupleHousehold(COUPLE_OWNERS))
		const separateTax = await taxCouple(separate, "married_separate", COUPLE_LABELS, [
			"--earlier-income",
			"none",
		])
		expect(separateTax.code, separateTax.err).toBe(0)
		const separateRun = await projection(separate, ["run", "--scenario", "base", ...MID_PERIOD])
		expect(separateRun.code, separateRun.err).toBe(0)
		const separateBody = runBody(separateRun)
		expect(separateBody.carryIn?.map((it) => [it.levy, it.source])).toEqual([
			["th-2026-pit@me", "assumed"],
			["th-2026-pit@partner", "assumed"],
		])
		expect(separateBody.notes).toContain(
			"No income before 2026-06-01 is counted in the 2026 tax year.",
		)
	})

	it("marks last year's record scope and this year's assumed from a January-March As-of", async () => {
		const home = await assumedHome()
		const res = await projection(home, [
			"run",
			"--scenario",
			"base",
			"--as-of",
			"2027-02-01",
			"--horizon",
			"2028-12-31",
		])
		expect(res.code, res.err).toBe(0)
		const body = runBody(res)
		expect(body.carryIn?.map((it) => [it.periodStart, it.source])).toEqual([
			["2026-01-01", "scope"],
			["2027-01-01", "assumed"],
		])
		expect(body.notes).toContain("No income before 2027-02-01 is counted in the 2027 tax year.")
		expect(body.notes).toContain(
			"Tax before 2027 is not recomputed; any tax still owed belongs in the Ledger as a liability.",
		)
	})

	it("assumes nothing when the As-of is the first day of the tax year", async () => {
		const home = await assumedHome()
		const res = await projection(home, [
			"run",
			"--scenario",
			"base",
			"--as-of",
			"2027-01-01",
			"--horizon",
			"2028-12-31",
		])
		expect(res.code, res.err).toBe(0)
		const body = runBody(res)
		expect(body.carryIn?.map((it) => [it.periodStart, it.source])).toEqual([
			["2026-01-01", "scope"],
		])
		expect(body.notes.join(" ")).not.toContain("No income before")
	})

	it("still refuses a Levy this build did not write", async () => {
		const home = await projectionHome()
		const applied = await applyScenario(home, "base", OWN_LEVY_SCENARIO)
		expect(applied.code).toBe(0)
		const taxed = await scenario(home, [
			"tax",
			"base",
			"--tax",
			"th-2026",
			"--earlier-income",
			"none",
			"--label",
			"salary=income.section40_1",
		])
		expect(taxed.code).toBe(0)
		const res = await projection(home, ["run", "--scenario", "base", ...MID_PERIOD])
		expect(res.code).toBe(2)
		expect(errorOf(res)).toMatchObject({ code: "invalid_input", path: "--carry-in" })
		expect(errorOf(res).message).toContain('Levy "national"')
		expect(errorOf(res).message).toContain("2026-01-01")
	})
})
