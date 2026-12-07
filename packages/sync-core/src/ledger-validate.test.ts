import { describe, expect, test } from "bun:test"
import type { JsonObject } from "./index"
import { type AccountIndex, validateTransaction } from "./index"
import type { Validation } from "./ledger-problem"

const ACCOUNTS: AccountIndex = {
	kbank: { type: "asset", kind: "bank", currency: "THB" },
	food: { type: "expense", kind: "food", currency: "THB" },
	jpy: { type: "asset", kind: "cash", currency: "JPY" },
	usd: { type: "expense", kind: "food", currency: "USD" },
}

const thb = (account: string, amount: string) => ({ account, amount, currency: "THB" })
const debit = thb("kbank", "-120.00")
const credit = thb("food", "120.00")
const coffee = [debit, credit]
const valid = (overrides: JsonObject): JsonObject => ({
	date: "2026-01-15",
	legs: coffee,
	...overrides,
})

const codesOf = (result: Validation): string[] =>
	result.ok ? [] : result.problems.map((problem) => problem.code)

describe("a valid transaction", () => {
	test("is accepted with its legs balanced in its currency", () => {
		expect(validateTransaction(valid({ memo: "coffee", tags: ["food"] }), ACCOUNTS)).toEqual({
			ok: true,
		})
	})

	test("is accepted with a time, an entity, a deleted flag and app fields it does not own", () => {
		const record = valid({
			time: "09:30",
			entity: "household",
			deleted: false,
			"openjot.source": "slip",
			"future.field": [1, 2],
		})
		expect(validateTransaction(record)).toEqual({ ok: true })
	})

	test("balances JPY, which has no minor digits, and THB in one record", () => {
		const yen = { account: "jpy", amount: "1200", currency: "JPY" }
		const mixed = [thb("kbank", "-120.00"), thb("food", "120.00"), yen, { ...yen, amount: "-1200" }]
		expect(validateTransaction(valid({ legs: mixed }))).toEqual({ ok: true })
		expect(validateTransaction(valid({ legs: [yen, { ...yen, amount: "-1200" }] }))).toEqual({
			ok: true,
		})
	})

	test("does not read an account's index when none is given", () => {
		expect(validateTransaction(valid({}))).toEqual({ ok: true })
	})
})

describe("validateTransaction reports each rule by a stable code", () => {
	test("bad-date: a date must be a real calendar date in YYYY-MM-DD", () => {
		expect(codesOf(validateTransaction(valid({ date: "2026-02-30" })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction(valid({ date: "2025-02-29" })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction(valid({ date: "26-01-15" })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction(valid({ date: 20260115 })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction(valid({ date: "2026-13-01" })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction(valid({ date: "2026-04-31" })))).toEqual(["bad-date"])
	})

	test("bad-date: a leap day is a real date only in a leap year", () => {
		expect(validateTransaction(valid({ date: "2024-02-29" }))).toEqual({ ok: true })
		expect(validateTransaction(valid({ date: "2000-02-29" }))).toEqual({ ok: true })
		expect(codesOf(validateTransaction(valid({ date: "1900-02-29" })))).toEqual(["bad-date"])
	})

	test("bad-time: an optional time is HH:MM on a 24-hour clock", () => {
		expect(validateTransaction(valid({ time: "23:59" }))).toEqual({ ok: true })
		expect(codesOf(validateTransaction(valid({ time: "24:00" })))).toEqual(["bad-time"])
		expect(codesOf(validateTransaction(valid({ time: "9:30" })))).toEqual(["bad-time"])
		expect(codesOf(validateTransaction(valid({ time: 930 })))).toEqual(["bad-time"])
	})

	test("null clears an optional field, so a null time, memo or payee is valid", () => {
		expect(validateTransaction(valid({ time: null, memo: null, payee: null }))).toEqual({
			ok: true,
		})
		expect(codesOf(validateTransaction(valid({ date: null })))).toEqual(["bad-date"])
		expect(codesOf(validateTransaction({ date: "2026-01-15", legs: null }))).toEqual(["bad-legs"])
	})

	test("a boolean such as deleted is always true or false, never null", () => {
		expect(codesOf(validateTransaction(valid({ deleted: null })))).toEqual(["bad-field"])
		expect(validateTransaction(valid({ deleted: false }))).toEqual({ ok: true })
	})

	test("a __proto__ key from JSON is an unknown field, so it does not stand in for a date or legs", () => {
		const parsed = JSON.parse('{"__proto__":{"memo":"x"}}') as JsonObject
		expect(codesOf(validateTransaction(parsed))).toEqual(["bad-date", "bad-legs"])
		const withKey = JSON.parse(
			`{"date":"2026-01-15","__proto__":{"source":"slip"},"legs":${JSON.stringify(coffee)}}`,
		) as JsonObject
		expect(validateTransaction(withKey)).toEqual({ ok: true })
	})

	test("bad-field: a text field is a string, tags are a list of strings, deleted is a boolean", () => {
		expect(codesOf(validateTransaction(valid({ memo: 3 })))).toEqual(["bad-field"])
		expect(codesOf(validateTransaction(valid({ payee: { name: "x" } })))).toEqual(["bad-field"])
		expect(codesOf(validateTransaction(valid({ tags: ["a", 1] })))).toEqual(["bad-field"])
		expect(codesOf(validateTransaction(valid({ tags: "food" })))).toEqual(["bad-field"])
		expect(codesOf(validateTransaction(valid({ deleted: "yes" })))).toEqual(["bad-field"])
	})

	test("bad-legs: a transaction has a list of at least two legs", () => {
		expect(codesOf(validateTransaction({ date: "2026-01-15" }))).toEqual(["bad-legs"])
		expect(codesOf(validateTransaction(valid({ legs: [debit] })))).toEqual(["bad-legs"])
		expect(codesOf(validateTransaction(valid({ legs: "two" })))).toEqual(["bad-legs"])
	})

	test("bad-leg: a leg has a string account, amount and currency", () => {
		const noAmount = { account: "food", currency: "THB" }
		expect(codesOf(validateTransaction(valid({ legs: [debit, noAmount] })))).toEqual(["bad-leg"])
		expect(codesOf(validateTransaction(valid({ legs: [debit, "food"] })))).toEqual(["bad-leg"])
		expect(codesOf(validateTransaction(valid({ legs: [debit, null] })))).toEqual(["bad-leg"])
	})

	test("unknown-currency: a currency with no minor-unit count is refused", () => {
		const legs = [debit, { account: "food", amount: "120.00", currency: "XYZ" }]
		expect(codesOf(validateTransaction(valid({ legs })))).toEqual(["unknown-currency"])
		const inherited = [debit, { account: "food", amount: "120.00", currency: "constructor" }]
		expect(codesOf(validateTransaction(valid({ legs: inherited })))).toEqual(["unknown-currency"])
	})

	test("bad-amount: an amount has the currency's digits, no leading zero, and no negative zero", () => {
		const with_ = (amount: string) => [thb("kbank", amount), thb("food", "0.00")]
		expect(codesOf(validateTransaction(valid({ legs: with_("12.5") })))).toContain("bad-amount")
		expect(codesOf(validateTransaction(valid({ legs: with_("012.50") })))).toContain("bad-amount")
		expect(codesOf(validateTransaction(valid({ legs: with_("-0.00") })))).toContain("bad-amount")
		expect(codesOf(validateTransaction(valid({ legs: with_("1,25") })))).toContain("bad-amount")
		const yen = [{ account: "jpy", amount: "1200.50", currency: "JPY" }, thb("food", "1.00")]
		expect(codesOf(validateTransaction(valid({ legs: yen })))).toContain("bad-amount")
	})

	test("zero-leg: no leg may be zero", () => {
		const legs = [thb("kbank", "0.00"), thb("food", "0.00")]
		expect(codesOf(validateTransaction(valid({ legs })))).toEqual(["zero-leg", "zero-leg"])
	})

	test("unbalanced: the legs must sum to zero in each currency", () => {
		const off = [thb("kbank", "-120.00"), thb("food", "119.99")]
		expect(codesOf(validateTransaction(valid({ legs: off })))).toEqual(["unbalanced"])
		const twoCurrencies = [thb("kbank", "-120.00"), thb("food", "120.00"), thb("food", "5.00")]
		expect(codesOf(validateTransaction(valid({ legs: twoCurrencies })))).toEqual(["unbalanced"])
	})

	test("currency-mismatch: with an account index, a leg's currency must be its account's", () => {
		const legs = [thb("kbank", "-100.00"), { account: "usd", amount: "100.00", currency: "THB" }]
		expect(codesOf(validateTransaction(valid({ legs }), ACCOUNTS))).toEqual(["currency-mismatch"])
		expect(validateTransaction(valid({ legs: coffee }), ACCOUNTS)).toEqual({ ok: true })
	})

	test("balances per currency: a THB debit and a USD credit of the same digits do not cancel", () => {
		const mixed = [thb("kbank", "-100.00"), { account: "usd", amount: "100.00", currency: "USD" }]
		expect(codesOf(validateTransaction(valid({ legs: mixed })))).toEqual(["unbalanced"])
	})

	test("unknown-account: with an account index, every leg's account must be in it", () => {
		const legs = [thb("kbank", "-120.00"), thb("deleted-account", "120.00")]
		expect(codesOf(validateTransaction(valid({ legs }), ACCOUNTS))).toEqual(["unknown-account"])
	})

	test("a flagged record still reports its balance, so a missing account does not hide a bad sum", () => {
		const legs = [thb("kbank", "-120.00"), thb("deleted-account", "119.00")]
		expect(codesOf(validateTransaction(valid({ legs }), ACCOUNTS))).toEqual([
			"unknown-account",
			"unbalanced",
		])
	})
})
