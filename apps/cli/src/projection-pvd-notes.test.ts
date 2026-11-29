import { describe, expect, it } from "bun:test"
import type { Scenario } from "@trajectonomics/core/sim"
import { SIM_SCENARIO } from "./baseline/fixture"
import { FIXTURE_ACCOUNTS } from "./ledger-fixture"
import { PVD_CASH_OUT_NOTE, pvdCashOutNotes } from "./projection/pvd-notes"
import { projection, seededHome } from "./projection/testing"
import { runBody } from "./projection-run-support"
import { applyScenario, scenario } from "./scenario-test-support"

/** Whole tax years, so no Carry-in is needed for a period that began before the As-of. */
const YEARS = ["--as-of", "2026-01-01", "--horizon", "2027-12-31"]

/** A plan with a withdrawal of the fixture's investment Account, where PVD money is paid in. */
function planWith(source: string): Scenario {
	return {
		...SIM_SCENARIO,
		flows: [
			...SIM_SCENARIO.flows,
			{
				id: "cashout",
				kind: "withdrawal",
				source,
				amount: 1_000_000,
				frequency: "once",
				start: "2026-06-30",
				growth: { bps: 0 },
			},
		],
	}
}

/** Stores the plan, labels its PVD contribution under a Thai Levy, and runs it. */
async function taxedRun(home: string, name: string, document: Scenario) {
	expect((await applyScenario(home, name, document)).code).toBe(0)
	const written = await scenario(home, [
		"tax",
		name,
		"--tax",
		"th-2026",
		"--label",
		"salary=income.section40_1",
		"--label",
		"invest=allowance.retirement.pvd",
	])
	expect(written.code).toBe(0)
	const res = await projection(home, ["run", "--scenario", name, ...YEARS])
	expect(res.code).toBe(0)
	return runBody(res)
}

describe("provident fund cash-out notes", () => {
	it("warns when a taxed plan draws on the Account its PVD contributions pay into", async () => {
		const body = await taxedRun(seededHome(), "cashed-out", planWith(FIXTURE_ACCOUNTS.investment))
		expect(body.tax).toBe("applied")
		expect(body.notes).toContain(PVD_CASH_OUT_NOTE)
	})

	it("says nothing when the withdrawal leaves another Account", async () => {
		const body = await taxedRun(seededHome(), "other-account", planWith(FIXTURE_ACCOUNTS.cash))
		expect(body.notes).not.toContain(PVD_CASH_OUT_NOTE)
	})

	it("says nothing when no tax figure is shown", () => {
		const document = planWith(FIXTURE_ACCOUNTS.investment)
		expect(pvdCashOutNotes(document, false)).toEqual([])
	})
})
