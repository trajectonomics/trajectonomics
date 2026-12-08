import { describe, expect, it } from "bun:test"
import { join } from "node:path"
import { turnOnSync } from "./store/in-place-support"
import { amend, cli, ledgerHome, ledgerSize, lunch, type Traj } from "./tx-test-support"

/** The error envelope a failing command prints last on stderr. */
const errorOf = (res: { err: string }) => JSON.parse(res.err.trim().split("\n").at(-1)!).error

/** The Cash balance `traj balance` states at the end of 2026, as a decimal string. */
async function cashAmount(traj: Traj): Promise<string | undefined> {
	const out = (await traj(["balance", "--as-of", "2026-12-31", "--json"])).out
	const rows = JSON.parse(out).rows as { account: { name: string }; amount: string }[]
	return rows.find((row) => row.account.name === "Cash")?.amount
}

/** A CLI over a new ledger holding the lunch (Cash -120.50), with sync turned on for it. */
async function synced(): Promise<{ traj: Traj; id: string }> {
	const home = ledgerHome()
	const traj = cli(home)
	const { original } = await lunch(traj)
	turnOnSync(join(home, "traj.db"))
	return { traj, id: original.id }
}

describe("tx void in a synced ledger deletes the row in place", () => {
	it("reports deleted at the next version, and lists and totals nothing", async () => {
		const { traj, id } = await synced()
		const res = await traj(["tx", "void", id, "--json"])
		expect(res.code).toBe(0)
		const body = JSON.parse(res.out)
		expect(body).toMatchObject({
			dryRun: false,
			status: "deleted",
			transaction: { id, version: 2 },
		})
		expect(body.deletedAt).toEqual(expect.any(String))
		expect(await ledgerSize(traj)).toEqual({ transactions: 0, postings: 0 })
		expect(await cashAmount(traj)).toBe("0.00")
	})

	it("keeps the deleted row for tx show, with the same tombstone time", async () => {
		const { traj, id } = await synced()
		const body = JSON.parse((await traj(["tx", "void", id, "--json"])).out)
		const shown = JSON.parse((await traj(["tx", "show", id, "--json"])).out)
		expect(shown.transaction).toMatchObject({ id, deletedAt: body.deletedAt })
		expect(shown.transaction.postings).toHaveLength(2)
	})

	it("says so in the human form", async () => {
		const { traj, id } = await synced()
		const res = await traj(["tx", "void", id])
		expect(res.code).toBe(0)
		expect(res.out).toContain(
			"Deleted in place: this ledger is synced, so no reversal was written.",
		)
	})

	it("accepts a --date without using it, and refuses a second void as not_found", async () => {
		const { traj, id } = await synced()
		const first = await traj(["tx", "void", id, "--date", "2026-03-02", "--json"])
		expect(JSON.parse(first.out)).toMatchObject({ status: "deleted" })
		expect(errorOf(await traj(["tx", "void", id, "--json"]))).toMatchObject({ code: "not_found" })
	})

	it("refuses a transaction on an archived account and leaves it live", async () => {
		const { traj, id } = await synced()
		expect((await traj(["account", "close", "Cash", "--json"])).code).toBe(0)
		expect(errorOf(await traj(["tx", "void", id, "--json"]))).toMatchObject({
			code: "account_archived",
		})
		expect(await ledgerSize(traj)).toEqual({ transactions: 1, postings: 2 })
	})

	it("reports the deletion under --dry-run and writes nothing", async () => {
		const { traj, id } = await synced()
		const res = await traj(["tx", "void", id, "--dry-run", "--json"])
		expect(JSON.parse(res.out)).toMatchObject({
			dryRun: true,
			status: "deleted",
			transaction: { id },
		})
		expect(await ledgerSize(traj)).toEqual({ transactions: 1, postings: 2 })
		expect(await cashAmount(traj)).toBe("-120.50")
	})
})

describe("tx void without sync needs the date of its reversal", () => {
	it("refuses a void without --date with invalid_input at --date, and writes nothing", async () => {
		const traj = cli(ledgerHome())
		const { original } = await lunch(traj)
		const res = await traj(["tx", "void", original.id, "--json"])
		expect(res.code).not.toBe(0)
		// The store names `date`; the CLI boundary spells it as its flag (ADR-0013), with exit 2.
		expect(errorOf(res)).toMatchObject({ code: "invalid_input", path: "--date", exitCode: 2 })
		expect(await ledgerSize(traj)).toEqual({ transactions: 1, postings: 2 })
	})
})

describe("tx amend in a synced ledger rewrites the row in place", () => {
	it("reports amended_in_place with the same id at its next version, and adds no row", async () => {
		const { traj, id } = await synced()
		const res = await amend(traj, id)
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toMatchObject({
			dryRun: false,
			status: "amended_in_place",
			transaction: { id, date: "2026-03-02", version: 2 },
		})
		expect(await ledgerSize(traj)).toEqual({ transactions: 1, postings: 2 })
		expect(await cashAmount(traj)).toBe("-100.00")
	})

	it("says so in the human form", async () => {
		const { traj, id } = await synced()
		const res = await traj([
			"tx",
			"amend",
			id,
			"--from",
			"Cash",
			"--to",
			"Food",
			"--amount",
			"100",
			"--date",
			"2026-03-02",
		])
		expect(res.code).toBe(0)
		expect(res.out).toContain(
			"Amended in place: this ledger is synced, so no reversal or replacement was written.",
		)
	})
})
