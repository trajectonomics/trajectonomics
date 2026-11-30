import { describe, expect, it } from "bun:test"
import { cli, ledgerHome, UUID_V7 } from "./tx-test-support"

type Entry = {
	name: string
	type: string
	currency: string
	parent?: string
	value?: string
}

const doc = (accounts: Entry[], date = "2026-11-30", against = "Opening balances") =>
	JSON.stringify({ date, against, accounts })

/** The brief's four rows plus the Expenses header its last row names as its parent. */
const DOC: Entry[] = [
	{ name: "Opening balances", type: "equity", currency: "THB" },
	{ name: "KBank savings", type: "asset", currency: "THB", value: "250000.00" },
	{ name: "Credit card", type: "liability", currency: "THB", value: "12000.00" },
	{ name: "Expenses", type: "expense", currency: "THB" },
	{ name: "Food", type: "expense", currency: "THB", parent: "Expenses" },
]

const fail = (res: { err: string }) => JSON.parse(res.err.trim().split("\n").at(-1)!).error
const names = (list: { accounts: { name: string }[] }) => list.accounts.map((a) => a.name)
const netWorth = async (traj: ReturnType<typeof cli>) => {
	const res = await traj(["report", "networth", "--as-of", "2026-11-30", "--json"])
	expect(res.code).toBe(0)
	return JSON.parse(res.out).totals[0].amount as string
}

describe("account add --file", () => {
	it("writes every account and first value in one document", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		const res = await traj(["account", "add", "--file", "-", "--json"])
		expect(res.code).toBe(0)
		const out = JSON.parse(res.out)
		expect(out.counts).toEqual({ created: 5, exists: 0 })
		expect(out.accounts.map((row: { status: string }) => row.status)).toEqual([
			"created",
			"created",
			"created",
			"created",
			"created",
		])
		expect(out.accounts[1]).toMatchObject({
			name: "KBank savings",
			status: "created",
			value: { status: "added", amount: "250000.00" },
		})
		expect(out.accounts[0]?.value).toBeNull()
		expect(out.accounts[1]?.id).toMatch(UUID_V7)
		expect(out.accounts[1]?.value.transaction.id).toMatch(UUID_V7)
		expect(await netWorth(traj)).toBe("238000.00")
	})

	it("is idempotent: existing rows and their values are skipped", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		expect((await traj(["account", "add", "--file", "-", "--json"])).code).toBe(0)
		const again = await traj(["account", "add", "--file", "-", "--json"])
		expect(again.code).toBe(0)
		const out = JSON.parse(again.out)
		expect(out.counts).toEqual({ created: 0, exists: 5 })
		expect(out.accounts.every((row: { status: string }) => row.status === "exists")).toBe(true)
		expect(out.accounts[1]).toMatchObject({
			value: { status: "skipped", amount: "0.00", transaction: null },
		})
		expect(await netWorth(traj)).toBe("238000.00")
	})

	it("refuses a negative liability and writes nothing", async () => {
		const traj = cli(
			ledgerHome(),
			doc([DOC[0]!, { name: "Credit card", type: "liability", currency: "THB", value: "-5.00" }]),
		)
		const res = await traj(["account", "add", "--file", "-", "--json"])
		expect(res.code).toBe(3)
		const error = fail(res)
		expect(error.code).toBe("valuation_value_negative")
		expect(error.path).toBe("document.accounts[1].value")
		expect(error.hint).toContain("still owes as a positive amount")
		expect(names(JSON.parse((await traj(["account", "list", "--json"])).out))).toEqual([])
	})

	it("refuses a conflicting type at row 2 and rolls row 1 back", async () => {
		const home = ledgerHome()
		await cli(home)(["account", "add", "Second", "--type", "asset", "--currency", "THB", "--json"])
		const text = doc([
			{ name: "First", type: "equity", currency: "THB" },
			{ name: "Second", type: "liability", currency: "THB", value: "5.00" },
		])
		const res = await cli(home, text)(["account", "add", "--file", "-", "--json"])
		expect(res.code).toBe(5)
		expect(fail(res)).toMatchObject({
			code: "account_name_taken",
			path: "document.accounts[1].name",
		})
		const listed = JSON.parse((await cli(home)(["account", "list", "--json"])).out)
		expect(names(listed)).toEqual(["Second"])
	})

	it("rolls a dry run back and states minted ids as null", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		const res = await traj(["account", "add", "--file", "-", "--dry-run", "--json"])
		expect(res.code).toBe(0)
		const out = JSON.parse(res.out)
		expect(out.dryRun).toBe(true)
		expect(out.counts).toEqual({ created: 5, exists: 0 })
		expect(out.accounts[1]?.id).toBeNull()
		expect(out.accounts[1]?.value.transaction.id).toBeNull()
		expect(names(JSON.parse((await traj(["account", "list", "--json"])).out))).toEqual([])
	})

	it("resolves a parent created by an earlier row", async () => {
		const traj = cli(
			ledgerHome(),
			doc([
				{ name: "Expenses", type: "expense", currency: "THB" },
				{ name: "Food", type: "expense", currency: "THB", parent: "Expenses" },
			]),
		)
		const res = await traj(["account", "add", "--file", "-", "--json"])
		expect(res.code).toBe(0)
		const listed = JSON.parse((await traj(["account", "list", "--json"])).out)
		const expenses = listed.accounts.find((a: { name: string }) => a.name === "Expenses")
		const food = listed.accounts.find((a: { name: string }) => a.name === "Food")
		expect(food.parentId).toBe(expenses.id)
	})

	it("refuses a document beside a flag-form field", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		const res = await traj(["account", "add", "Cash", "--file", "-", "--json"])
		expect(res.code).toBe(2)
		expect(fail(res).message).toContain("--name")
	})

	it("requires date and against only when a row has a value", async () => {
		const home = ledgerHome()
		const noDate = await cli(
			home,
			JSON.stringify({ against: "Opening balances", accounts: [DOC[1]!] }),
		)(["account", "add", "--file", "-", "--json"])
		expect(noDate.code).toBe(2)
		expect(fail(noDate).path).toBe("document.date")
		const plain = await cli(
			home,
			JSON.stringify({ accounts: [DOC[0]!] }),
		)(["account", "add", "--file", "-", "--json"])
		expect(plain.code).toBe(0)
	})

	it("prints a template the schema accepts", async () => {
		const res = await cli(ledgerHome())(["account", "add", "--template", "--json"])
		expect(res.code).toBe(0)
		const text = JSON.parse(res.out) as string
		const applied = await cli(
			ledgerHome(),
			text,
		)(["account", "add", "--file", "-", "--dry-run", "--json"])
		expect(applied.code).toBe(0)
		expect(JSON.parse(applied.out).counts).toEqual({ created: 3, exists: 0 })
	})

	it("publishes the document flag and row shape in traj schema", async () => {
		const res = await cli(ledgerHome())(["schema", "account", "add", "--json"])
		expect(res.code).toBe(0)
		const data = JSON.parse(res.out)
		expect(data.document.flag).toBe("file")
		expect(data.input.properties.file.flag).toBe("--file")
		expect(Object.keys(data.document.schema.properties.accounts.items.properties)).toEqual([
			"name",
			"type",
			"currency",
			"parent",
			"value",
		])
	})
})
