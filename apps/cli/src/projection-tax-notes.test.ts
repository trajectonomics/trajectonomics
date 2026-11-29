import { describe, expect, it } from "bun:test"
import type { Scenario } from "@trajectonomics/core/sim"
import { SIM_SCENARIO } from "./baseline/fixture"
import { DIGITAL_ASSET_NOTE } from "./projection/tax-notes"
import { projection, seededHome } from "./projection/testing"
import { runBody } from "./projection-run-support"
import { applyScenario, scenario } from "./scenario-test-support"

/** Whole tax years, so no Carry-in is needed for a period that began before the As-of. */
const YEARS = ["--as-of", "2026-01-01", "--horizon", "2027-12-31"]

/** Writes a Thai Levy over a salary under one income label, then runs the plan. */
async function labelledRun(home: string, name: string, label: string) {
	const document: Scenario = SIM_SCENARIO
	expect((await applyScenario(home, name, document)).code).toBe(0)
	const written = await scenario(home, [
		"tax",
		name,
		"--tax",
		"th-2026",
		"--label",
		`salary=${label}`,
	])
	expect(written.code).toBe(0)
	const res = await projection(home, ["run", "--scenario", name, ...YEARS])
	expect(res.code).toBe(0)
	return runBody(res)
}

describe("digital-asset income in a tax input", () => {
	it("warns on each tax year even though the unconfirmed rate is not in assumptions", async () => {
		const body = await labelledRun(seededHome(), "digital", "income.section40_4.digitalAssets")
		expect(body.taxYears.length).toBeGreaterThan(0)
		for (const year of body.taxYears) {
			expect(year.notes).toContain(DIGITAL_ASSET_NOTE)
			expect(year.assumptions).toEqual([])
		}
	})

	it("says nothing for ordinary earned income", async () => {
		const body = await labelledRun(seededHome(), "salary", "income.section40_1")
		for (const year of body.taxYears) expect(year.notes).not.toContain(DIGITAL_ASSET_NOTE)
	})
})
