import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { validateAccount } from "./index"
import { MINOR_DIGITS, minorDigits, parseAmount } from "./ledger"

describe("the currencies and their minor units", () => {
	test("THB, USD, EUR, GBP and SGD have two minor digits, and JPY and KRW have none", () => {
		expect(MINOR_DIGITS).toEqual({ THB: 2, USD: 2, EUR: 2, GBP: 2, SGD: 2, JPY: 0, KRW: 0 })
		expect(Object.isFrozen(MINOR_DIGITS)).toBe(true)
	})

	test("a currency with no minor-unit count is a typed error", () => {
		expect(codeOf(() => minorDigits("XYZ"))).toBe("unknown-currency")
		expect(codeOf(() => minorDigits("toString"))).toBe("unknown-currency")
		expect(minorDigits("THB")).toBe(2)
	})
})

describe("an amount as BigInt minor units", () => {
	test("reads a THB amount with two digits after the point, signed, in satang", () => {
		expect(parseAmount("120.50", "THB")).toBe(12050n)
		expect(parseAmount("-120.50", "THB")).toBe(-12050n)
		expect(parseAmount("0.00", "THB")).toBe(0n)
		expect(parseAmount("0.05", "THB")).toBe(5n)
	})

	test("reads a JPY amount with no digits after the point", () => {
		expect(parseAmount("1200", "JPY")).toBe(1200n)
		expect(parseAmount("-1", "JPY")).toBe(-1n)
		expect(parseAmount("0", "JPY")).toBe(0n)
	})

	test("refuses an amount with the wrong digits, a leading zero, or a negative zero", () => {
		expect(parseAmount("12", "THB")).toBeNull()
		expect(parseAmount("12.5", "THB")).toBeNull()
		expect(parseAmount("007.00", "THB")).toBeNull()
		expect(parseAmount("-0.00", "THB")).toBeNull()
		expect(parseAmount("1200.00", "JPY")).toBeNull()
		expect(parseAmount("-0", "JPY")).toBeNull()
		expect(parseAmount("", "THB")).toBeNull()
	})

	test("never rounds: a large amount stays exact", () => {
		expect(parseAmount("9007199254740993.01", "THB")).toBe(900719925474099301n)
	})

	test("an unknown currency is a typed error, not a guess", () => {
		expect(codeOf(() => parseAmount("1.00", "XYZ"))).toBe("unknown-currency")
	})
})

describe("validateAccount", () => {
	test("accepts an account with a name, one of the five types and a currency", () => {
		expect(validateAccount({ name: "KBank", type: "asset", currency: "THB" })).toEqual({
			ok: true,
		})
		expect(
			validateAccount({
				name: "Food",
				type: "expense",
				currency: "JPY",
				kind: "food",
				names: { en: "Food", th: "อาหาร" },
				archived: false,
				display: { colour: "#264653" },
				"openjot.icon": "fork",
			}),
		).toEqual({ ok: true })
	})

	test("reports a missing name, a type outside the five, and a missing currency", () => {
		expect(validateAccount({ type: "asset", currency: "THB" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "name" }],
		})
		expect(validateAccount({ name: "x", type: "bank", currency: "THB" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "type" }],
		})
		expect(validateAccount({ name: "x", type: "asset" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "currency" }],
		})
	})

	test("reports an unknown currency with its own code", () => {
		expect(validateAccount({ name: "x", type: "asset", currency: "XYZ" })).toEqual({
			ok: false,
			problems: [{ code: "unknown-currency", field: "currency" }],
		})
	})

	test("type-checks an optional field when it is present", () => {
		expect(validateAccount({ name: "x", type: "asset", currency: "THB", archived: "no" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "archived" }],
		})
		expect(validateAccount({ name: "x", type: "asset", currency: "THB", names: "x" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "names" }],
		})
	})
})
