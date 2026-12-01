import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import type { SetupBody } from "../../edit/setup-edit"
import { ACCOUNT, setupBody } from "../../edit/setup-fixtures.test-support"
import type { HaveAnswers, HaveRow } from "./have"
import {
	addAccountsOf,
	bodyWithAccountOwners,
	ownersOf,
	prependsOpening,
	rowsToSend,
} from "./have-body"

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

const PROMPT: HaveRow = {
	key: "have-1",
	tile: "bank",
	name: "Bank account",
	value: "",
	owner: "me",
	placeholder: true,
}

describe("the add-accounts body", () => {
	test("maps each tile to its type, reads the typed commas as thousands, and dates the values", () => {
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
		expect(addAccountsOf([empty], "2026-12-01")?.accounts).toEqual([
			{ name: "KBank", type: "asset", currency: "THB" },
		])
	})

	test("sends the Bank account prompt only once its value is typed, and 0 counts as typed", () => {
		expect(addAccountsOf([PROMPT], "2026-12-01")).toBeNull()
		expect(rowsToSend([PROMPT])).toEqual([])
		expect(addAccountsOf([{ ...PROMPT, value: "0" }], "2026-12-01")?.accounts).toEqual([
			{ name: "Bank account", type: "asset", currency: "THB", value: "0" },
		])
	})

	// Dropping a typed amount nobody can read writes no Account and says nothing.
	test("sends the prompt for any typed text, and leaves it for blanks only", () => {
		expect(rowsToSend([{ ...PROMPT, value: "12000,50" }])).toHaveLength(1)
		expect(rowsToSend([{ ...PROMPT, value: "  " }])).toEqual([])
	})

	test("prepends Opening balances exactly when a sent row states a value", () => {
		expect(prependsOpening(ROWS)).toBe(true)
		expect(prependsOpening([PROMPT])).toBe(false)
		expect(prependsOpening([{ ...PROMPT, value: "0" }])).toBe(true)
		expect(prependsOpening([{ ...PROMPT, name: "KBank", placeholder: false }])).toBe(false)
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

	test("takes no owner from a row it does not send, even one named like a new Account", () => {
		const cash: HaveRow = {
			key: "have-2",
			tile: "cash",
			name: "Bank account",
			value: "5000",
			owner: "me",
		}
		const answers = { listed: [], rows: [{ ...PROMPT, owner: "partner" as const }, cash] }
		expect(ownersOf(answers, new Map([["Bank account", "a-bank"]]))).toEqual([
			{ account: "a-bank", person: "me" },
		])
	})

	test("keeps an unchanged save the stored body exactly", () => {
		const stored = coupleBody({ accountOwners: [{ account: ACCOUNT, person: "partner" }] })
		const owners = [{ account: ACCOUNT, person: "partner" as const }]
		expect(JSON.stringify(bodyWithAccountOwners(stored, owners))).toBe(JSON.stringify(stored))
	})

	test("keeps an unchanged set's stored order, and orders a changed one by account id", () => {
		const stored = {
			...coupleBody(),
			accountOwners: [
				{ account: "303", person: "partner" as const },
				{ account: "302", person: "shared" as const },
			],
		} as SetupBody
		expect(bodyWithAccountOwners(stored, stored.accountOwners).accountOwners).toEqual([
			{ account: "303", person: "partner" },
			{ account: "302", person: "shared" },
		])
		const changed = [
			{ account: "303", person: "shared" as const },
			{ account: "302", person: "shared" as const },
		]
		expect(bodyWithAccountOwners(stored, changed).accountOwners).toEqual([
			{ account: "302", person: "shared" },
			{ account: "303", person: "shared" },
		])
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
