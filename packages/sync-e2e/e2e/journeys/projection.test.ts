import { describe, expect, test } from "bun:test"
import { minorUnits, sortLegs, spendingLegs } from "./projection"

describe("minorUnits", () => {
	test("converts signed decimals at THB's scale exactly", () => {
		expect(minorUnits("120.00")).toBe(12000)
		expect(minorUnits("-120.00")).toBe(-12000)
		expect(minorUnits("-45.67")).toBe(-4567)
		expect(minorUnits("0.05")).toBe(5)
		expect(minorUnits("-0.05")).toBe(-5)
		expect(minorUnits("7")).toBe(700)
		expect(minorUnits("7.5")).toBe(750)
		expect(minorUnits("+3.20")).toBe(320)
		expect(minorUnits("0.00")).toBe(0)
		expect(minorUnits("-0.00")).toBe(0)
		expect(minorUnits("1234567.89")).toBe(123456789)
	})

	test("accepts trailing zeros past the scale, and refuses finer precision", () => {
		expect(minorUnits("1.230")).toBe(123)
		expect(() => minorUnits("1.234")).toThrow("finer than minor-unit precision")
		expect(() => minorUnits("1.231")).toThrow("finer than minor-unit precision")
	})

	test("refuses text that is not a decimal amount", () => {
		expect(() => minorUnits("abc")).toThrow("not a decimal amount")
		expect(() => minorUnits("")).toThrow("not a decimal amount")
		expect(() => minorUnits("12.34.56")).toThrow("not a decimal amount")
		expect(() => minorUnits("-")).toThrow("not a decimal amount")
	})
})

describe("sortLegs", () => {
	test("orders legs by account and leaves the caller's list alone", () => {
		const legs = [
			{ account: "cat_test", amountMinor: 7500 },
			{ account: "bank_test", amountMinor: -10000 },
			{ account: "cat_part", amountMinor: 2500 },
		]
		expect(sortLegs(legs).map((leg) => leg.account)).toEqual(["bank_test", "cat_part", "cat_test"])
		expect(legs.map((leg) => leg.account)).toEqual(["cat_test", "bank_test", "cat_part"])
	})
})

describe("spendingLegs", () => {
	test("puts the wallet at minus the amount and the main category at the rest", () => {
		expect(spendingLegs(10000, "bank_test", "cat_test", [])).toEqual([
			{ account: "bank_test", amountMinor: -10000 },
			{ account: "cat_test", amountMinor: 10000 },
		])
	})

	test("takes each part off the main category and states it on its own leg", () => {
		expect(
			spendingLegs(10000, "bank_test", "cat_test", [{ account: "cat_part", amountMinor: 2500 }]),
		).toEqual([
			{ account: "bank_test", amountMinor: -10000 },
			{ account: "cat_part", amountMinor: 2500 },
			{ account: "cat_test", amountMinor: 7500 },
		])
	})
})
