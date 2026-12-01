import { describe, expect, it } from "bun:test"
import { carryInFile, MID_PERIOD } from "./projection/carry-in-support"
import { projection } from "./projection/testing"
import { runBody } from "./projection-run-support"
import {
	COUPLE_OWNERS,
	COUPLE_PLAN,
	couple,
	coupleHousehold,
	taxCouple,
} from "./scenario-tax-filers-support"
import { scenario } from "./scenario-test-support"

/* The readers of a separate Return's Levy set (cli ADR-0075): carry-in and allowances per Levy. */

/** A taxed separate plan of the couple, and its home. */
async function separateHome(): Promise<string> {
	const home = await couple(COUPLE_PLAN, coupleHousehold(COUPLE_OWNERS))
	expect((await taxCouple(home, "married_separate")).code).toBe(0)
	return home
}

/** One `--carry-in` record per Levy, every class at zero through `rest`. */
function records(): unknown[] {
	return ["th-2026-pit@me", "th-2026-pit@partner"].map((levy) => ({
		scenario: "base",
		levy,
		periodStart: "2026-01-01",
		tallies: [],
		prepaid: "0.00",
		rest: "0.00",
	}))
}

describe("a Carry-in for a separate Return", () => {
	it("takes one record per Levy and echoes both", async () => {
		const home = await separateHome()
		const res = await projection(home, [
			"run",
			"--scenario",
			"base",
			...MID_PERIOD,
			"--carry-in",
			carryInFile(home, records()),
		])
		expect(res.code, res.err).toBe(0)
		const echoed = runBody(res).carryIn ?? []
		expect(echoed.map((it) => it.levy)).toEqual(["th-2026-pit@me", "th-2026-pit@partner"])
	})
})

describe("a separate Return that assumes no income before the As-of", () => {
	it("counts the caller's own record and names only the assumed Return in the note", async () => {
		const home = await separateHome()
		const merged = await scenario(home, ["tax", "base", "--merge", "--earlier-income", "none"])
		expect(merged.code, merged.err).toBe(0)
		const res = await projection(home, [
			"run",
			"--scenario",
			"base",
			...MID_PERIOD,
			"--carry-in",
			carryInFile(home, records().slice(0, 1)),
		])
		expect(res.code, res.err).toBe(0)
		const body = runBody(res)
		expect(body.carryIn?.map((it) => [it.levy, it.source])).toEqual([
			["th-2026-pit@me", "flag"],
			["th-2026-pit@partner", "assumed"],
		])
		expect(body.notes).toContain(
			"No income before 2026-06-01 is counted in the 2026 tax year of th-2026-pit@partner.",
		)
	})
})

describe("projection allowances of a separate Return", () => {
	it("answers per Return, naming the Levy and the Filer label it read", async () => {
		const home = await separateHome()
		const res = await projection(home, [
			"allowances",
			"--scenario",
			"base",
			"--as-of",
			"2026-01-01",
			"--horizon",
			"2027-12-31",
			"--labels",
			"allowance.retirement.rmf@me,allowance.retirement.rmf@partner",
			"--step",
			"1000",
		])
		expect(res.code, res.err).toBe(0)
		const body = runBody(res) as unknown as {
			taxYears: { levy: string; filer?: string }[]
			allowances: { levy: string; label: string; filer?: string }[]
		}
		expect([...new Set(body.taxYears.map((it) => it.levy))]).toEqual([
			"th-2026-pit@me",
			"th-2026-pit@partner",
		])
		expect([...new Set(body.allowances.map((it) => `${it.levy} ${it.label}`))]).toEqual([
			"th-2026-pit@me allowance.retirement.rmf@me",
			"th-2026-pit@partner allowance.retirement.rmf@partner",
		])
		// Each year and row names the Filer whose Return it belongs to, so the page groups them without the Levy id.
		expect([...new Set(body.taxYears.map((it) => `${it.levy} ${it.filer}`))]).toEqual([
			"th-2026-pit@me me",
			"th-2026-pit@partner partner",
		])
		expect([...new Set(body.allowances.map((it) => `${it.levy} ${it.filer}`))]).toEqual([
			"th-2026-pit@me me",
			"th-2026-pit@partner partner",
		])
	})
})
