import { describe, expect, test } from "bun:test"
import { codeOf } from "../scripts/test-support"
import { validateAccount } from "./index"
import { MINOR_DIGITS, minorDigits, parseAmount } from "./ledger"

describe("the currencies and their minor units (ISO 4217, ADR 0006, decision 3)", () => {
	test("the table is the active ISO 4217 codes with a minor-unit count, and is frozen", () => {
		expect(Object.keys(MINOR_DIGITS)).toHaveLength(165)
		expect(Object.isFrozen(MINOR_DIGITS)).toBe(true)
		expect(Object.values(MINOR_DIGITS).every((digits) => digits >= 0 && digits <= 4)).toBe(true)
	})

	test("checked by hand against ISO 4217: THB 2, JPY 0, KWD 3, CNY 2, BHD 3, CLF 4, KRW 0", () => {
		expect(MINOR_DIGITS).toMatchObject({
			THB: 2,
			JPY: 0,
			KWD: 3,
			CNY: 2,
			USD: 2,
			BHD: 3,
			CLF: 4,
			KRW: 0,
		})
	})

	test("codes with no minor-unit count (gold, the SDR, XXX) are not currencies", () => {
		for (const code of ["XAU", "XDR", "XXX", "XTS", "XBA"]) {
			expect(codeOf(() => minorDigits(code))).toBe("unknown-currency")
		}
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

	test("never rounds: an amount at the ceiling stays exact", () => {
		expect(parseAmount("90071992547409.91", "THB")).toBe(9007199254740991n)
		expect(parseAmount("-90071992547409.91", "THB")).toBe(-9007199254740991n)
	})

	test("refuses a magnitude above 2^53 - 1 minor units, on either side of zero", () => {
		expect(parseAmount("90071992547409.92", "THB")).toBeNull()
		expect(parseAmount("-90071992547409.92", "THB")).toBeNull()
		expect(parseAmount("9007199254740993.01", "THB")).toBeNull()
		expect(parseAmount("9007199254740991", "JPY")).toBe(9007199254740991n)
		expect(parseAmount("9007199254740992", "JPY")).toBeNull()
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

	test("a names map holds text values only", () => {
		expect(
			validateAccount({ name: "x", type: "asset", currency: "THB", names: { en: 3 } }),
		).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "names" }],
		})
		expect(validateAccount({ name: "x", type: "asset", currency: "THB", names: null })).toEqual({
			ok: true,
		})
	})

	test("a required field cannot be null, but an optional one can clear to null", () => {
		expect(validateAccount({ name: null, type: "asset", currency: "THB" })).toEqual({
			ok: false,
			problems: [{ code: "bad-field", field: "name" }],
		})
		expect(validateAccount({ name: "x", type: "asset", currency: "THB", kind: null })).toEqual({
			ok: true,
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
