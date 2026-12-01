import { describe, expect, test } from "bun:test"
import type { HaveListedRow, HaveRow } from "./have"
import { reconcileHaveDrafts } from "./have-drafts"
import type { SetupOwner } from "./you"

const LISTED: readonly HaveListedRow[] = [
	{ id: "a-bank", name: "Bangkok Bank", side: "have", amount: "120000.00", owner: "me" },
]

function row(overrides: Partial<HaveRow> = {}): HaveRow {
	return {
		key: "have-1",
		tile: "bank",
		name: "Bangkok Bank",
		value: "120000",
		owner: "me",
		...overrides,
	}
}

function drafts(
	rows: readonly HaveRow[],
	seen: readonly string[],
	owners = new Map<string, SetupOwner>(),
): {
	readonly rows: readonly HaveRow[]
	readonly owners: ReadonlyMap<string, SetupOwner>
	readonly seen: readonly string[]
} {
	return { rows, owners, seen }
}

describe("the drafts reconciled with the listed Accounts", () => {
	test("drops a row a newly listed Account holds, and carries its owner to that Account", () => {
		const reconciled = reconcileHaveDrafts(drafts([row({ owner: "partner" })], []), LISTED)
		expect(reconciled.rows).toEqual([])
		expect(reconciled.owners.get("a-bank")).toBe("partner")
		expect(reconciled.seen).toEqual(["a-bank"])
	})

	test("keeps a Cash box draft beside a listed Cash it already saw, and changes no owner", () => {
		const cash: HaveListedRow = {
			id: "cash-id",
			name: "Cash",
			side: "have",
			amount: "5000.00",
			owner: "partner",
		}
		const before = drafts([row({ name: "Cash box", value: "9000" })], ["cash-id"])
		const after = reconcileHaveDrafts(before, [cash])
		expect(after.rows).toEqual(before.rows)
		expect(after.owners).toEqual(before.owners)
		expect(after).toBe(before)
	})

	test("does not drop a row named after an Account the drafts already saw, and takes no owner", () => {
		const before = drafts([row()], ["a-bank"])
		expect(reconcileHaveDrafts(before, LISTED)).toBe(before)
	})

	test("neither drops the unsent prompt nor takes its owner for an Account of its name", () => {
		const prompt = row({ value: "", owner: "shared", placeholder: true })
		const sent = row({ key: "have-2", owner: "partner" })
		const reconciled = reconcileHaveDrafts(drafts([prompt, sent], []), LISTED)
		expect(reconciled.rows).toEqual([prompt])
		expect(reconciled.owners.get("a-bank")).toBe("partner")
	})

	test("keeps an owner the person already set on the newly listed Account", () => {
		const reconciled = reconcileHaveDrafts(
			drafts([row({ owner: "partner" })], [], new Map([["a-bank", "shared"]])),
			LISTED,
		)
		expect(reconciled.owners.get("a-bank")).toBe("shared")
	})

	test("keeps a row no listed Account holds, and trims its name to compare", () => {
		const reconciled = reconcileHaveDrafts(
			drafts([row({ name: " Bangkok Bank " }), row({ key: "have-2", name: "KBank" })], []),
			LISTED,
		)
		expect(reconciled.rows.map((one) => one.key)).toEqual(["have-2"])
		expect(reconciled.owners.get("a-bank")).toBe("me")
	})

	test("does not absorb a refused asset into a newly listed liability of the same name", () => {
		const elsewhere: readonly HaveListedRow[] = [
			{ id: "a-owe", name: "Elsewhere", side: "owe", amount: "-100.00", owner: "me" },
		]
		const reconciled = reconcileHaveDrafts(drafts([row({ name: "Elsewhere" })], []), elsewhere)
		expect(reconciled.rows.map((one) => one.name)).toEqual(["Elsewhere"])
		expect(reconciled.owners.has("a-owe")).toBe(false)
	})

	test("carries an owner to the newly listed Account's id only", () => {
		const listed: readonly HaveListedRow[] = [
			...LISTED,
			{ id: "a-new", name: "Bangkok Bank", side: "have", amount: "5.00", owner: "me" },
		]
		const reconciled = reconcileHaveDrafts(drafts([row({ owner: "shared" })], ["a-bank"]), listed)
		expect(reconciled.owners.get("a-new")).toBe("shared")
		expect(reconciled.owners.has("a-bank")).toBe(false)
	})

	test("returns the same drafts when the Snapshot lists no new Account", () => {
		expect(reconcileHaveDrafts(drafts([row({ name: "KBank" })], ["a-bank"]), LISTED).rows).toEqual([
			row({ name: "KBank" }),
		])
	})
})
