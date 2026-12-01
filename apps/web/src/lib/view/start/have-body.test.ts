import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { ACCOUNT, setupBody } from "../../edit/setup-fixtures.test-support"
import type { HaveAnswers, HaveRow } from "./have"
import { addAccountsOf, bodyWithAccountOwners, ownersOf } from "./have-body"

const CARD = "01a22d16-ac9e-70fa-9605-93382313e303"

const ROWS: readonly HaveRow[] = [
	{ key: "have-1", tile: "bank", name: "Bangkok Bank", value: "120,000", owner: "partner" },
	{ key: "have-2", tile: "loan", name: "Car loan", value: "300000", owner: "shared" },
]

const ANSWERS: HaveAnswers = {
	listed: [
		{ id: ACCOUNT, name: "Savings", side: "have", amount: "5000.00", owner: "partner" },
		{ id: CARD, name: "Card", side: "owe", amount: "-500.00", owner: "me" },
	],
	rows: ROWS,
}

describe("the add-accounts body", () => {
	test("maps each tile to its type, strips the typed commas, and dates the values", () => {
		expect(addAccountsOf(ROWS, "2026-12-01")).toEqual({
			kind: "add-accounts",
			date: "2026-12-01",
			accounts: [
				{ name: "Bangkok Bank", type: "asset", currency: "THB", value: "120000" },
				{ name: "Car loan", type: "liability", currency: "THB", value: "300000" },
			],
		})
	})

	test("states no first value for an asset left empty, which the ledger holds at ฿0", () => {
		const empty: HaveRow = { key: "have-1", tile: "bank", name: "KBank", value: "", owner: "me" }
		expect(addAccountsOf([empty], "2026-12-01").accounts).toEqual([
			{ name: "KBank", type: "asset", currency: "THB" },
		])
	})
})

describe("the Account owners a save states", () => {
	test("maps a new row to the ledger id its name got after add-accounts", () => {
		const owners = ownersOf(
			ANSWERS,
			new Map([
				["Bangkok Bank", "a-bank"],
				["Car loan", "a-loan"],
			]),
		)
		expect(owners).toEqual([
			{ account: ACCOUNT, person: "partner" },
			{ account: CARD, person: "me" },
			{ account: "a-bank", person: "partner" },
			{ account: "a-loan", person: "shared" },
		])
	})

	test("keeps an unchanged save the stored body exactly", () => {
		const stored = coupleBody({ accountOwners: [{ account: ACCOUNT, person: "partner" }] })
		const owners = [{ account: ACCOUNT, person: "partner" as const }]
		expect(JSON.stringify(bodyWithAccountOwners(stored, owners))).toBe(JSON.stringify(stored))
	})

	test("writes no Account owners without a partner", () => {
		const single = setupBody({ accountOwners: [] })
		const owners = [
			{ account: ACCOUNT, person: "partner" as const },
			{ account: CARD, person: "shared" as const },
		]
		expect(bodyWithAccountOwners(single, owners).accountOwners).toEqual([])
	})

	test("drops the holder's own Accounts, which the household states by omission", () => {
		const stored = coupleBody({ accountOwners: [] })
		const owners = [
			{ account: ACCOUNT, person: "me" as const },
			{ account: CARD, person: "shared" as const },
		]
		expect(bodyWithAccountOwners(stored, owners).accountOwners).toEqual([
			{ account: CARD, person: "shared" },
		])
	})
})
