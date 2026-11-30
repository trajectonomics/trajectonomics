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
