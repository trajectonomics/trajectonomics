import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import type { NetWorth, Read } from "../../lib/contract"
import { type NetWorthView, netWorthView } from "../../lib/view/net-worth/view"
import { failedRead, netWorth, okRead, row } from "../../lib/view/overview/fixtures.test-support"
import AccountsCard from "./AccountsCard.svelte"

const NW_ARGV = ["report", "networth", "--as-of", "2026-10-31", "--json"]
const THB = (amount: string) => [{ currency: "THB", amount }]

function readOf(
	rows = [row("Bank", "asset", "600.00"), row("Loan", "liability", "-200.00")],
): Read<NetWorthView> {
	return okRead(NW_ARGV, netWorthView(netWorth("2026-10-31", rows, THB("400.00"))))
}

describe("AccountsCard", () => {
	test("says when there are no asset or liability accounts", () => {
		const data: NetWorth = netWorth("2026-10-31", [], [])
		const { body } = render(AccountsCard, {
			props: { netWorth: okRead(NW_ARGV, netWorthView(data)) },
		})
		expect(body).toContain("No asset accounts.")
		expect(body).toContain("No liability accounts.")
	})

	test("divides the assets as a bar and reads a negative liability as what you owe", () => {
		const { body } = render(AccountsCard, { props: { netWorth: readOf() } })
		expect(body).toContain('aria-label="Assets by account, THB"')
		expect(body).toContain("Loan")
		expect(body).toContain("You owe")
		expect(body).toContain("200.00")
		expect(body).toContain('title="The ledger states −200.00 THB"')
		expect(body).not.toContain("as the ledger states them")
	})

	test("reads an overpaid liability as money owed to you, not as money you owe", () => {
		const data = netWorth(
			"2026-10-31",
			[row("Bank", "asset", "600.00"), row("Loan", "liability", "50.00")],
			THB("650.00"),
		)
		const { body } = render(AccountsCard, {
			props: { netWorth: okRead(NW_ARGV, netWorthView(data)) },
		})
		expect(body).toContain("Owed to you")
		expect(body).toContain("50.00")
		expect(body).not.toContain("You owe")
	})

	test("is a failed card on its own when its Read failed, and links nowhere", () => {
		const { body } = render(AccountsCard, {
			props: { netWorth: failedRead<NetWorthView>(NW_ARGV) },
		})
		expect(body).toContain("Net worth could not be read")
		expect(body).not.toContain('href="/assets-and-debts/"')
	})

	test("shortens every legend amount, the loans too, keeping the exact figures in their titles", () => {
		const data = netWorth(
			"2026-10-31",
			[row("Bank", "asset", "1214900.00"), row("Loan", "liability", "-1214900.00")],
			THB("0.00"),
		)
		const { body } = render(AccountsCard, {
			props: { netWorth: okRead(NW_ARGV, netWorthView(data)) },
		})
		expect(body.match(/1\.21M/g)?.length).toBe(2)
		expect(body).toContain('title="1,214,900.00"')
		expect(body).toContain('title="The ledger states −1,214,900.00 THB"')
	})
})
