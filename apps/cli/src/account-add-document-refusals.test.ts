import { describe, expect, it } from "bun:test"
import { cli, ledgerHome } from "./tx-test-support"

type Entry = { name: string; type: string; currency: string; parent?: string; value?: string }
const doc = (accounts: Entry[], date = "2026-11-30", against = "Opening balances") =>
	JSON.stringify({ date, against, accounts })
const equity: Entry = { name: "Opening balances", type: "equity", currency: "THB" }
const fail = (res: { err: string }) => JSON.parse(res.err.trim().split("\n").at(-1)!).error
const apply = (home: string, text: string) =>
	cli(home, text)(["account", "add", "--file", "-", "--json"])
const listed = async (home: string) =>
	JSON.parse((await cli(home)(["account", "list", "--json"])).out).accounts

describe("account add --file refusals", () => {
	it("keeps the ids of accounts the document did not mint under --dry-run", async () => {
		const home = ledgerHome()
		const existing = JSON.parse(
			(
				await cli(home)([
					"account",
					"add",
					"Opening balances",
					"--type",
					"equity",
					"--currency",
					"THB",
					"--json",
				])
			).out,
		).account.id as string
		const text = doc([{ name: "Cash", type: "asset", currency: "THB", value: "10.00" }])
		const res = await cli(home, text)(["account", "add", "--file", "-", "--dry-run", "--json"])
		const out = JSON.parse(res.out)
		expect(out.against.id).toBe(existing)
		expect(out.accounts[0]?.id).toBeNull()
		expect(out.accounts[0]?.value.transaction.postings[1].accountId).toBe(existing)
	})

	for (const [label, first] of [
		["both rows valued", "100.00"],
		["only the later row valued", undefined],
	] as const) {
		it(`refuses a repeated name before the store opens (${label})`, async () => {
			const home = ledgerHome()
			const text = doc([
				equity,
				{
					name: "Savings",
					type: "asset",
					currency: "THB",
					...(first === undefined ? {} : { value: first }),
				},
				{ name: "Savings", type: "asset", currency: "THB", value: "900.00" },
			])
			const res = await apply(home, text)
			expect(res.code).toBe(2)
			expect(fail(res)).toMatchObject({ code: "invalid_input", path: "document.accounts.2.name" })
			await expect(listed(home)).resolves.toEqual([])
		})
	}

	it("names a valued row's own .value, not the store's .account", async () => {
		const home = ledgerHome()
		const text = doc([equity, { name: "Food", type: "expense", currency: "THB", value: "10.00" }])
		const err = fail(await apply(home, text))
		expect(err.code).toBe("valuation_account_invalid")
		expect(err.path).toBe("document.accounts.1.value")
		await expect(listed(home)).resolves.toEqual([])
	})

	it("names a hierarchy refusal's own .parent, not .parentId", async () => {
		const home = ledgerHome()
		await cli(home)(["account", "add", "Salary", "--type", "income", "--currency", "THB", "--json"])
		const text = doc([{ name: "Cash", type: "asset", currency: "THB", parent: "Salary" }])
		const err = fail(await apply(home, text))
		expect(err.code).toBe("INVALID_ACCOUNT_HIERARCHY")
		expect(err.path).toBe("document.accounts.0.parent")
	})

	for (const [against, code] of [
		["Opening balances", "valuation_against_invalid"],
		["No such account", "UNKNOWN_ACCOUNT"],
	] as const) {
		it(`refuses an against that cannot take a valuation (${against})`, async () => {
			const rows: Entry[] = [
				equity,
				{ name: "Cash", type: "asset", currency: "THB", value: "10.00" },
			]
			if (against === "Opening balances") rows[0] = { ...equity, type: "asset" }
			const err = fail(await apply(ledgerHome(), doc(rows, "2026-11-30", against)))
			expect(err.code).toBe(code)
			expect(err.path).toBe("document.against")
		})
	}

	it("refuses a parent named only by a later row and writes nothing", async () => {
		const home = ledgerHome()
		const text = doc([
			{ name: "Food", type: "expense", currency: "THB", parent: "Expenses" },
			{ name: "Expenses", type: "expense", currency: "THB" },
		])
		const err = fail(await apply(home, text))
		expect(err.code).toBe("not_found")
		expect(err.path).toBe("document.accounts.0.parent")
		await expect(listed(home)).resolves.toEqual([])
	})

	it("leaves a value of zero unchanged and writes no transaction", async () => {
		const text = doc([equity, { name: "Cash", type: "asset", currency: "THB", value: "0.00" }])
		const out = JSON.parse((await apply(ledgerHome(), text)).out)
		expect(out.accounts[1]?.value).toMatchObject({
			status: "unchanged",
			amount: "0.00",
			transaction: null,
		})
	})

	for (const value of ["abc", "1.001", "", "99999999999999999999.00"]) {
		it(`names the row's own value, never document.values, for ${JSON.stringify(value)}`, async () => {
			const home = ledgerHome()
			const res = await apply(
				home,
				doc([equity, { name: "Cash", type: "asset", currency: "THB", value }]),
			)
			const error = fail(res)
			expect(error.path).toBe("document.accounts.1.value")
			expect(error.hint).toStartWith("Fix document.accounts.1.value first")
			expect(error.hint).not.toContain("document.values")
			expect(await listed(home)).toEqual([])
		})
	}
})
