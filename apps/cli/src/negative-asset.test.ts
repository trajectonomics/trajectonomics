import { describe, expect, it } from "bun:test"
import { NO_SPENDING_NOTE } from "./projection/fi-notes"
import { runBody, tableOf } from "./projection-run-support"
import { cli, ledgerHome } from "./tx-test-support"

const AS_OF = "2026-11-30"
const HORIZON = "2027-11-30"

/** The issue's document: one equity contra and one asset at `value`. */
function document(value: string): string {
	return JSON.stringify({
		date: AS_OF,
		against: "Opening balances",
		accounts: [
			{ name: "Opening balances", type: "equity", currency: "THB" },
			{ name: "Neg asset", type: "asset", currency: "THB", value },
		],
	})
}

type Traj = ReturnType<typeof cli>

async function opened(value: string): Promise<Traj> {
	const traj = cli(ledgerHome(), document(value))
	const added = await traj(["account", "add", "--file", "-", "--json"])
	expect(added.code).toBe(0)
	const applied = await traj([
		"scenario",
		"apply",
		"base",
		"--template",
		"--as-of",
		AS_OF,
		"--json",
	])
	expect(applied.code).toBe(0)
	expect(JSON.parse(applied.out).status).toBe("created")
	return traj
}

async function netWorth(traj: Traj): Promise<string> {
	const res = await traj([
		"projection",
		"run",
		"--scenario",
		"base",
		"--as-of",
		AS_OF,
		"--horizon",
		HORIZON,
		"--monthly",
		"--json",
	])
	expect(res.code).toBe(0)
	const body = runBody(res)
	const annual = tableOf(body, "annual").rows[0]
	if (annual === undefined) throw new Error("the projection has no annual row")
	expect(annual.openingNetWorth).toBe(annual.closingNetWorth)
	for (const row of tableOf(body, "monthly").rows) {
		expect(row.netWorth).toBe(annual.openingNetWorth)
	}
	return annual.openingNetWorth
}

describe("a negative opening asset", () => {
	it("projects the overdraft and still applies the template", async () => {
		const traj = await opened("-5")
		const shown = await traj(["baseline", "show", "--as-of", AS_OF, "--json"])
		expect(shown.code).toBe(0)
		expect(JSON.parse(shown.out).rows).toEqual([
			expect.objectContaining({ kind: "asset", amount: "-5.00" }),
		])
		expect(await netWorth(traj)).toBe("-5.00")
		const fi = await traj([
			"fi",
			"--scenario",
			"base",
			"--as-of",
			AS_OF,
			"--horizon",
			HORIZON,
			"--json",
		])
		expect(fi.code).toBe(0)
		expect(JSON.parse(fi.out).notes).toContain(NO_SPENDING_NOTE)
	})

	it("projects a zero value and a positive value as those amounts", async () => {
		expect(await netWorth(await opened("0.00"))).toBe("0.00")
		expect(await netWorth(await opened("100.00"))).toBe("100.00")
	})
})
