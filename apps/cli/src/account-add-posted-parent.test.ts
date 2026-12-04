import { describe, expect, it } from "bun:test"
import { cli, ledgerHome } from "./tx-test-support"

const HINT = "Move the postings onto a leaf account, or choose another parent."
const REASON = "already has postings"

const errorOf = (res: { err: string }) => JSON.parse(res.err.trim().split("\n").at(-1)!).error

async function names(home: string): Promise<string[]> {
	const listed = JSON.parse((await cli(home)(["account", "list", "--json"])).out).accounts as {
		name: string
	}[]
	return listed.map((row) => row.name)
}

async function add(home: string, name: string, type = "asset", extra: string[] = []) {
	return cli(home)([
		"account",
		"add",
		name,
		"--type",
		type,
		"--currency",
		"THB",
		...extra,
		"--json",
	])
}

/** Values `account` at 100.00 against a new equity account, so that account holds Postings. */
async function valueAt(home: string, account: string) {
	expect((await add(home, "Opening", "equity")).code).toBe(0)
	const valued = await cli(home)([
		"account",
		"value",
		account,
		"--value",
		"100.00",
		"--date",
		"2026-01-15",
		"--against",
		"Opening",
		"--json",
	])
	expect(valued.code).toBe(0)
}

async function book(home: string) {
	return cli(home)(["balance", "--as-of", "2026-01-15", "--trial-balance", "--json"])
}

describe("a child under a parent that has no postings", () => {
	it("nests in the flag form, even when another account holds postings", async () => {
		const home = ledgerHome()
		const bank = JSON.parse((await add(home, "Bank")).out).account as { id: string }
		expect((await add(home, "Cash")).code).toBe(0)
		await valueAt(home, "Cash")
		const res = await add(home, "Savings", "asset", ["--parent", "Bank"])
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out).account).toMatchObject({ name: "Savings", parentId: bank.id })
		expect((await cli(home)(["report", "networth", "--as-of", "2026-01-15", "--json"])).code).toBe(
			0,
		)
	})

	it("nests in the document form", async () => {
		const home = ledgerHome()
		expect((await add(home, "Bank")).code).toBe(0)
		const text = JSON.stringify({
			accounts: [{ name: "Savings", type: "asset", currency: "THB", parent: "Bank" }],
		})
		const res = await cli(home, text)(["account", "add", "--file", "-", "--json"])
		expect(res.code).toBe(0)
		expect(await names(home)).toEqual(["Bank", "Savings"])
	})
})

describe("a child under an account that already has postings", () => {
	it("refuses in the flag form, with NON_LEAF_ACCOUNT, and writes nothing", async () => {
		const home = ledgerHome()
		const bank = JSON.parse((await add(home, "Bank")).out).account as { id: string }
		await valueAt(home, "Bank")
		const before = await book(home)
		expect(before.code).toBe(0)
		const res = await add(home, "Sub", "asset", ["--parent", "Bank"])
		expect(res.code).toBe(3)
		expect(errorOf(res)).toEqual({
			code: "NON_LEAF_ACCOUNT",
			exitCode: 3,
			message: `parent: "Bank" already has postings and cannot become a header account`,
			path: "parent",
			hint: HINT,
			details: { field: "parent", value: bank.id, reason: REASON },
		})
		expect((await book(home)).out).toBe(before.out)
		expect(await names(home)).toEqual(["Bank", "Opening"])
		expect((await cli(home)(["report", "networth", "--as-of", "2026-01-15", "--json"])).code).toBe(
			0,
		)
	})

	it("refuses in the document form at the row's parent and writes nothing", async () => {
		const home = ledgerHome()
		const bank = JSON.parse((await add(home, "Bank")).out).account as { id: string }
		await valueAt(home, "Bank")
		const before = await book(home)
		const text = JSON.stringify({
			accounts: [
				{ name: "Petty", type: "asset", currency: "THB" },
				{ name: "Sub", type: "asset", currency: "THB", parent: "Bank" },
			],
		})
		const err = errorOf(await cli(home, text)(["account", "add", "--file", "-", "--json"]))
		const path = "document.accounts.1.parent"
		expect(err).toEqual({
			code: "NON_LEAF_ACCOUNT",
			exitCode: 3,
			message: `${path}: "Bank" already has postings and cannot become a header account`,
			path,
			hint: HINT,
			details: { field: "parent", value: bank.id, reason: REASON },
		})
		expect((await book(home)).out).toBe(before.out)
		expect(await names(home)).toEqual(["Bank", "Opening"])
		expect((await cli(home)(["report", "networth", "--as-of", "2026-01-15", "--json"])).code).toBe(
			0,
		)
	})
})
