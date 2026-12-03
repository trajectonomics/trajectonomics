import { describe, expect, it } from "bun:test"
import { cli, ledgerHome, UUID_V7 } from "./tx-test-support"

type Entry = { name: string; type: string; currency: string; parent?: string; value?: string }
const doc = (accounts: Entry[], date = "2026-11-30", against = "Opening balances") =>
	JSON.stringify({ date, against, accounts })
const DOC: Entry[] = [
	{ name: "Opening balances", type: "equity", currency: "THB" },
	{ name: "KBank savings", type: "asset", currency: "THB", value: "250000.00" },
	{ name: "Credit card", type: "liability", currency: "THB", value: "12000.00" },
	{ name: "Expenses", type: "expense", currency: "THB" },
	{ name: "Food", type: "expense", currency: "THB", parent: "Expenses" },
]
type Traj = ReturnType<typeof cli>
const fail = (res: { err: string }) => JSON.parse(res.err.trim().split("\n").at(-1)!).error
const listed = async (traj: Traj) =>
	(JSON.parse((await traj(["account", "list", "--json"])).out).accounts as { name: string }[]).map(
		(row) => row.name,
	)
const apply = (traj: Traj, extra: string[] = []) =>
	traj(["account", "add", "--file", "-", "--json", ...extra])
const netWorth = async (traj: Traj) => {
	const res = await traj(["report", "networth", "--as-of", "2026-11-30", "--json"])
	expect(res.code).toBe(0)
	return JSON.parse(res.out).totals[0].amount as string
}
/** True for an id field still holding a real minted UUID. */
const minted = (key: string, value: unknown) =>
	(key === "id" || key === "accountId") && typeof value === "string" && UUID_V7.test(value)

/** Real minted UUIDs still printed anywhere in a result; a dry run prints none. */
function ids(value: unknown, found: string[] = []): string[] {
	if (Array.isArray(value)) {
		for (const item of value) ids(item, found)
		return found
	}
	if (value === null || typeof value !== "object") return found
	for (const [key, item] of Object.entries(value)) {
		if (minted(key, item)) found.push(`${key}=${String(item)}`)
		else ids(item, found)
	}
	return found
}

describe("account add --file", () => {
	it("writes every account and first value in one document", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		const res = await apply(traj)
		expect(res.code).toBe(0)
		const out = JSON.parse(res.out)
		expect(out.counts).toEqual({ created: 5, exists: 0 })
		expect(out.accounts.map((row: { status: string }) => row.status)).toEqual(
			Array(5).fill("created"),
		)
		expect(out.accounts[1]).toMatchObject({
			name: "KBank savings",
			value: { status: "added", amount: "250000.00" },
		})
		expect(out.accounts[0]?.value).toBeNull()
		expect(out.accounts[1]?.id).toMatch(UUID_V7)
		expect(out.accounts[1]?.value.transaction.id).toMatch(UUID_V7)
		expect(await netWorth(traj)).toBe("238000.00")
	})

	it("skips existing rows and echoes a stated against on a retry", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		expect((await apply(traj)).code).toBe(0)
		const out = JSON.parse((await apply(traj)).out)
		expect(out.counts).toEqual({ created: 0, exists: 5 })
		expect(out.accounts.every((row: { status: string }) => row.status === "exists")).toBe(true)
		expect(out.accounts[1]?.value).toMatchObject({ status: "skipped", transaction: null })
		expect(out.against).toMatchObject({
			id: expect.stringMatching(UUID_V7),
			name: "Opening balances",
		})
		expect(await netWorth(traj)).toBe("238000.00")
	})

	it("refuses a negative liability and writes nothing", async () => {
		const traj = cli(
			ledgerHome(),
			doc([DOC[0]!, { name: "Credit card", type: "liability", currency: "THB", value: "-5.00" }]),
		)
		const err = fail(await apply(traj))
		expect(err.code).toBe("valuation_value_negative")
		expect(err.path).toBe("document.accounts.1.value")
		expect(err.hint).toContain("still owes as a positive amount")
		expect(await listed(traj)).toEqual([])
	})

	it("rolls row 1 back when row 2 conflicts with the chart", async () => {
		const home = ledgerHome()
		await cli(home)(["account", "add", "Second", "--type", "asset", "--currency", "THB", "--json"])
		const text = doc([
			{ name: "First", type: "equity", currency: "THB" },
			{ name: "Second", type: "liability", currency: "THB", value: "5.00" },
		])
		const res = await apply(cli(home, text))
		expect(res.code).toBe(5)
		expect(fail(res)).toMatchObject({
			code: "account_name_taken",
			path: "document.accounts.1.name",
		})
		expect(await listed(cli(home))).toEqual(["Second"])
	})

	it("states minted ids as null under --dry-run and writes nothing", async () => {
		const traj = cli(ledgerHome(), doc(DOC))
		const res = await apply(traj, ["--dry-run"])
		expect(res.code).toBe(0)
		const out = JSON.parse(res.out)
		expect(out.dryRun).toBe(true)
		expect(out.counts).toEqual({ created: 5, exists: 0 })
		expect(out.accounts[1]?.id).toBeNull()
		expect(out.accounts[1]?.value.transaction.id).toBeNull()
		expect(ids(out)).toEqual([])
		expect(await listed(traj)).toEqual([])
	})

	it("resolves a parent created by an earlier row", async () => {
		const traj = cli(
			ledgerHome(),
			doc([
				{ name: "Expenses", type: "expense", currency: "THB" },
				{ name: "Food", type: "expense", currency: "THB", parent: "Expenses" },
			]),
		)
		expect((await apply(traj)).code).toBe(0)
		const rows = JSON.parse((await traj(["account", "list", "--json"])).out).accounts as {
			id: string
			name: string
			parentId: string | null
		}[]
		expect(rows.find((row) => row.name === "Food")?.parentId).toBe(
			rows.find((row) => row.name === "Expenses")?.id,
		)
	})

	it("refuses a document beside a flag-form field", async () => {
		const res = await cli(
			ledgerHome(),
			doc(DOC),
		)(["account", "add", "Cash", "--file", "-", "--json"])
		expect(res.code).toBe(2)
		expect(fail(res).message).toContain("--name")
	})

	it("requires date and against only for a value, and checks a stated date anyway", async () => {
		const home = ledgerHome()
		const noDate = await apply(
			cli(home, JSON.stringify({ against: "Equity", accounts: [DOC[1]!] })),
		)
		expect(fail(noDate).path).toBe("document.date")
		const badDate = await apply(cli(home, doc([DOC[0]!], "1800-01-01")))
		expect(fail(badDate)).toMatchObject({ code: "INVALID_DATE", path: "document.date" })
		expect((await apply(cli(home, JSON.stringify({ accounts: [DOC[0]!] })))).code).toBe(0)
	})

	it("prints a template with all minted ids null under --dry-run", async () => {
		const home = ledgerHome()
		const template = JSON.parse(
			(await cli(home)(["account", "add", "--template", "--json"])).out,
		) as string
		const applied = await apply(cli(home, template), ["--dry-run"])
		expect(applied.code).toBe(0)
		expect(ids(JSON.parse(applied.out))).toEqual([])
		expect(JSON.parse(applied.out).against.id).toBeNull()
	})

	it("publishes the document flag and row shape in openretire schema", async () => {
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
