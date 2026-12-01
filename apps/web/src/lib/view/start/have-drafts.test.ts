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

describe("the drafts reconciled with the listed Accounts", () => {
	test("drops a row the ledger now lists and carries its owner to the Account", () => {
		const drafts = reconcileHaveDrafts(
			{ rows: [row({ owner: "partner" })], owners: new Map<string, SetupOwner>() },
			LISTED,
		)
		expect(drafts.rows).toEqual([])
		expect(drafts.owners.get("a-bank")).toBe("partner")
	})

	test("keeps an owner the person already set on that Account", () => {
		const drafts = reconcileHaveDrafts(
			{
				rows: [row({ owner: "partner" })],
				owners: new Map<string, SetupOwner>([["a-bank", "shared"]]),
			},
			LISTED,
		)
		expect(drafts.owners.get("a-bank")).toBe("shared")
	})

	test("keeps a row the ledger does not list, and trims its name to compare", () => {
		const drafts = reconcileHaveDrafts(
			{
				rows: [row({ name: " Bangkok Bank " }), row({ key: "have-2", name: "KBank" })],
				owners: new Map(),
			},
			LISTED,
		)
		expect(drafts.rows.map((one) => one.key)).toEqual(["have-2"])
		expect(drafts.owners.get("a-bank")).toBe("me")
	})

	test("returns the same drafts when it drops nothing", () => {
		const drafts = { rows: [row({ name: "KBank" })], owners: new Map<string, SetupOwner>() }
		expect(reconcileHaveDrafts(drafts, LISTED)).toBe(drafts)
	})
})
