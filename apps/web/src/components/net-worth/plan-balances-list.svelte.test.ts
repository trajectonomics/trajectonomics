import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { type PlanBalances, planBalancesAt } from "../../lib/view/net-worth/plan-balances"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import PlanBalancesList from "./PlanBalancesList.svelte"

/** The Demo's balances at the plan-year end that holds Jul 2030. */
function balancesAt(): PlanBalances {
	const found = planBalancesAt(DEMO, "base", "2030-07")
	if (found === null) throw new Error("the Demo states balances at 2030-10-31")
	return found
}

const balances = balancesAt()

/** The list at the plan-year end that holds Jul 2030. */
function list(): string {
	return render(PlanBalancesList, { props: { balances, month: "2030-07", plan: "base" } }).body
}

describe("PlanBalancesList", () => {
	test("names the month, divides the Accounts into Assets and Debts, and shows the CLI's strings", () => {
		const body = list()
		expect(body).toContain(
			"Your accounts at 31 Oct 2030, the end of the plan year that holds Jul 2030, in the plan base.",
		)
		expect(body).toContain('aria-label="Assets by account, THB"')
		expect(body).toContain("Assets")
		expect(body).toContain("Debts")
		for (const name of ["Bank", "Fund", "condo", "condo-loan"]) expect(body).toContain(name)
		for (const amount of ["1,479,339.05", "1,727,050.27", "1,301,745.04", "863,179.20"]) {
			expect(body).toContain(amount)
		}
		expect(body).not.toContain("Car Loan")
		expect(body).not.toContain("Accounts are shown up to today.")
	})

	test("masks every amount when Hide amounts is on", () => {
		preferences.hidden = true
		let body = ""
		try {
			body = list()
		} finally {
			preferences.hidden = false
		}
		expect(body).toContain("•••••")
		for (const amount of ["1,479,339.05", "1,727,050.27", "1,301,745.04", "863,179.20"]) {
			expect(body).not.toContain(amount)
		}
		expect(body).not.toContain("1479339.05")
		expect(body).not.toContain("863179.20")
		expect(body).toContain("Bank")
		expect(body).toContain("condo-loan")
	})
})
