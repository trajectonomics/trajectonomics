import { describe, expect, it } from "bun:test"
import { FIXTURE_ACCOUNTS, fixtureHome } from "./ledger-fixture"
import { capture } from "./test-support"
import { account, cli, ledgerHome } from "./tx-test-support"

const AS_OF = "2026-12-01"

type DocAccount = { id: string; kind: string; rate: number }
type Doc = {
	accounts: DocAccount[]
	cashflow: { surplus: { account: string }[]; contribute: string[]; withdraw: string[] }
}

/** The template text `--template --as-of` prints for one data directory, parsed. */
async function template(home: string): Promise<Doc> {
	const res = await capture(["scenario", "apply", "--template", "--as-of", AS_OF], {
		TRAJ_HOME: home,
	})
	expect(res.code).toBe(0)
	return JSON.parse(res.out) as Doc
}

/** Runs `account add --file -` and returns every row it wrote, with its minted id. */
async function addAccounts(
	home: string,
	document: unknown,
): Promise<{ id: string; name: string }[]> {
	const res = await cli(home, JSON.stringify(document))(["account", "add", "--file", "-", "--json"])
	expect(res.code).toBe(0)
	return JSON.parse(res.out).accounts as { id: string; name: string }[]
}

describe("scenario apply --template --as-of on a Ledger with no Transaction", () => {
	it("declares accounts added at zero, and reads each one at zero", async () => {
		const home = ledgerHome()
		const added = await addAccounts(home, {
			date: AS_OF,
			against: "Opening balances",
			accounts: [
				{ name: "Opening balances", type: "equity", currency: "THB" },
				{ name: "KBank savings", type: "asset", currency: "THB", value: "0.00" },
				{ name: "Credit card", type: "liability", currency: "THB", value: "0.00" },
			],
		})
		const bank = added.find((row) => row.name === "KBank savings")!
		const card = added.find((row) => row.name === "Credit card")!
		const document = await template(home)
		const declared = new Map(document.accounts.map((entry) => [entry.id, entry]))
		expect(declared.get(bank.id)).toEqual({ id: bank.id, kind: "asset", rate: 0 })
		expect(declared.get(card.id)).toEqual({ id: card.id, kind: "liability", rate: 0 })
		expect(declared.has("cash")).toBe(false)

		const read = JSON.parse(
			(await capture(["balance", "--as-of", AS_OF, "--json"], { TRAJ_HOME: home })).out,
		) as { rows: { account: { id: string }; amount: string }[] }
		for (const row of read.rows) expect(row.amount).toBe("0.00")
		expect(read.rows.map((row) => row.account.id)).toEqual(
			expect.arrayContaining([bank.id, card.id]),
		)
	})

	it("adds the minimal template's cash to a Ledger with no Account", async () => {
		const document = await template(ledgerHome())
		expect(document.accounts).toEqual([{ id: "cash", kind: "asset", rate: 0 }])
		expect(document.cashflow).toEqual({
			surplus: [{ account: "cash" }],
			contribute: ["cash"],
			withdraw: ["cash"],
		})
	})

	it("routes a populated Ledger's surplus to its first open asset, and every asset in id order", async () => {
		const home = ledgerHome()
		const traj = cli(home)
		await account(traj, "Opening", "equity")
		const old = await account(traj, "Old wallet", "asset")
		const savings = await account(traj, "Savings", "asset")
		const wallet = await account(traj, "Wallet", "asset")
		expect((await traj(["account", "close", "Old wallet", "--json"])).code).toBe(0)
		const written = await traj([
			"tx",
			"add",
			"--from",
			"Opening",
			"--to",
			"Savings",
			"--amount",
			"100.00",
			"--date",
			"2026-01-01",
			"--json",
		])
		expect(written.code).toBe(0)
		const assets = [old.id, savings.id, wallet.id].sort()
		const firstOpen = assets.find((id) => id !== old.id) ?? "no open asset"
		const document = await template(home)
		expect(document.accounts.map(({ id }) => id)).not.toContain("cash")
		expect(document.cashflow).toEqual({
			surplus: [{ account: firstOpen }],
			contribute: assets,
			withdraw: assets,
		})
	})

	it("adds cash to a Ledger whose only Accounts are liabilities, one with a Transaction", async () => {
		const home = ledgerHome()
		const traj = cli(home)
		await account(traj, "Opening", "equity")
		const loan = await account(traj, "Credit card", "liability")
		const written = await traj([
			"tx",
			"add",
			"--from",
			"Credit card",
			"--to",
			"Opening",
			"--amount",
			"10.00",
			"--date",
			"2026-01-01",
			"--json",
		])
		expect(written.code).toBe(0)
		const document = await template(home)
		expect(document.accounts).toContainEqual({ id: "cash", kind: "asset", rate: 0 })
		expect(document.accounts).toContainEqual({ id: loan.id, kind: "liability", rate: 0 })
		expect(document.cashflow.surplus).toEqual([{ account: "cash" }])
		expect(document.cashflow.withdraw).toContain("cash")
	})

	it("adds cash when every asset is archived", async () => {
		const home = ledgerHome()
		const wallet = await account(cli(home), "Old wallet", "asset")
		expect((await cli(home)(["account", "close", "Old wallet", "--json"])).code).toBe(0)
		const document = await template(home)
		expect(document.accounts).toContainEqual({ id: wallet.id, kind: "asset", rate: 0 })
		expect(document.cashflow.surplus).toEqual([{ account: "cash" }])
	})

	it("writes a plan that show reads back with those Accounts", async () => {
		const home = ledgerHome()
		await account(cli(home), "KBank savings", "asset")
		const applied = await capture(
			["scenario", "apply", "My plan", "--template", "--as-of", AS_OF, "--json"],
			{ TRAJ_HOME: home },
		)
		expect(applied.code).toBe(0)
		const shown = await capture(["scenario", "show", "My plan", "--json"], { TRAJ_HOME: home })
		expect(shown.code).toBe(0)
		expect(
			(JSON.parse(shown.out) as { scenario: { document: Doc } }).scenario.document.accounts,
		).toEqual((await template(home)).accounts)
	})

	it("prints no cash for a Ledger with Transactions and an open asset", async () => {
		const document = await template(fixtureHome())
		expect(document.accounts.map(({ id }) => id)).not.toContain("cash")
		expect(document.accounts.map(({ id }) => id)).toContain(FIXTURE_ACCOUNTS.cash)
	})
})
