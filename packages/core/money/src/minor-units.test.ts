import { describe, expect, it } from "bun:test"
import { fromMinorUnits, MoneyValidationError, toMinorUnits } from "./index"

const errorOf = (fn: () => unknown): MoneyValidationError => {
	try {
		fn()
	} catch (error) {
		return error as MoneyValidationError
	}
	throw new Error("expected the call to throw")
}

describe("toMinorUnits", () => {
	it("converts without binary float drift", () => {
		expect(toMinorUnits(1.14, 2)).toBe(114)
		expect(toMinorUnits(0.07, 2)).toBe(7)
		expect(toMinorUnits(1.005, 2)).toBe(101)
		expect(toMinorUnits(0.1 + 0.2, 2)).toBe(30)
		expect(toMinorUnits(10.55, 2)).toBe(1055)
	})

	it("scales for currencies with 0, 2, 3 and 4 digits", () => {
		expect(toMinorUnits(1234, 0)).toBe(1234)
		expect(toMinorUnits(2.5, 0)).toBe(3)
		expect(toMinorUnits(1.234, 3)).toBe(1234)
		expect(toMinorUnits(1.2345, 4)).toBe(12345)
	})

	it("rounds on the decimal digits instead of a re-parsed double", () => {
		expect(toMinorUnits(45025932267308.234, 2)).toBe(4502593226730823)
		expect(toMinorUnits(45000434517860.414, 2)).toBe(4500043451786041)
		expect(toMinorUnits(524416029453.27747, 3)).toBe(524416029453277)
		expect(toMinorUnits(537069261074.06647, 3)).toBe(537069261074066)
		expect(toMinorUnits(1698485086726.2249, 2)).toBe(169848508672622)
		expect(toMinorUnits(-45025932267308.234, 2, "amount", { allowNegative: true })).toBe(
			-4502593226730823,
		)
	})

	it("rounds half away from zero at large magnitudes", () => {
		expect(toMinorUnits(524416029453.2775, 3)).toBe(524416029453278)
		expect(toMinorUnits(524416029453.27795, 3)).toBe(524416029453278)
	})

	it("scales scientific-notation input instead of returning NaN", () => {
		expect(toMinorUnits(1e-7, 2)).toBe(0)
		expect(Number.isNaN(toMinorUnits(1e-7, 2))).toBe(false)
	})

	it("rounds scientific-notation ties on their decimal digits", () => {
		expect(toMinorUnits(1.235e-7, 9)).toBe(124)
		expect(toMinorUnits(1.5e-8, 8)).toBe(2)
		expect(toMinorUnits(-1.235e-7, 9, "amount", { allowNegative: true })).toBe(-124)
		expect(toMinorUnits(-1.5e-8, 8, "amount", { allowNegative: true })).toBe(-2)
	})

	it("rounds scientific-notation near-ties by the first dropped digit", () => {
		expect(toMinorUnits(1.2345e-7, 9)).toBe(123)
		expect(toMinorUnits(1.2355e-7, 9)).toBe(124)
		expect(toMinorUnits(1.49e-8, 8)).toBe(1)
		expect(toMinorUnits(1.51e-8, 8)).toBe(2)
		expect(toMinorUnits(9.999e-7, 8)).toBe(100)
		expect(toMinorUnits(5e-324, 15)).toBe(0)
	})

	it("rounds scientific-notation ties at digits 8 through 15", () => {
		for (let digits = 8; digits <= 15; digits += 1) {
			expect(toMinorUnits(Number(`1.5e-${digits}`), digits)).toBe(2)
			expect(toMinorUnits(Number(`1.4999e-${digits}`), digits)).toBe(1)
			expect(toMinorUnits(Number(`1.5001e-${digits}`), digits)).toBe(2)
			expect(
				toMinorUnits(Number(`-1.5e-${digits}`), digits, "amount", {
					allowNegative: true,
				}),
			).toBe(-2)
		}
	})

	it("normalises -0 to positive 0", () => {
		expect(Object.is(toMinorUnits(-0, 2), 0)).toBe(true)
	})

	it("accepts negative amounts only when allowNegative is set", () => {
		expect(toMinorUnits(-1.14, 2, "amount", { allowNegative: true })).toBe(-114)
		expect(toMinorUnits(-1.005, 2, "amount", { allowNegative: true })).toBe(-101)
		expect(toMinorUnits(-1.14, 2, { allowNegative: true })).toBe(-114)
		expect(toMinorUnits(-1.14, 2, undefined, { allowNegative: true })).toBe(-114)
		const error = errorOf(() => toMinorUnits(-1.14, 2))
		expect(error.reason).toBe("Value cannot be negative")
	})

	it("prefers the fourth-argument options over an object third argument", () => {
		expect(toMinorUnits(-1.14, 2, {}, { allowNegative: true })).toBe(-114)
		const error = errorOf(() => toMinorUnits(-1.14, 2, { allowNegative: true }, {}))
		expect(error.field).toBe("amount")
		expect(error.reason).toBe("Value cannot be negative")
	})

	it("rejects non-finite input", () => {
		expect(errorOf(() => toMinorUnits(Number.NaN, 2)).reason).toBe("Value cannot be NaN")
		const infinite = errorOf(() => toMinorUnits(Number.POSITIVE_INFINITY, 2))
		expect(infinite.reason).toBe("Value must be a finite number")
	})

	it("rejects results outside the safe integer range", () => {
		expect(() => toMinorUnits(1e16, 2)).toThrow(MoneyValidationError)
		expect(() => toMinorUnits(1e21, 2)).toThrow(MoneyValidationError)
		expect(() => toMinorUnits(1.23e21, 2)).toThrow(MoneyValidationError)
	})

	it("rejects an out-of-range precision", () => {
		expect(errorOf(() => toMinorUnits(1, 1.5)).field).toBe("digits")
		expect(errorOf(() => toMinorUnits(1, -1)).reason).toContain("between 0 and 15")
		expect(errorOf(() => toMinorUnits(1, 16)).reason).toContain("between 0 and 15")
		expect(errorOf(() => toMinorUnits(1, Number.NaN)).reason).toContain("safe integer")
		expect(errorOf(() => toMinorUnits(1, 99, "income")).field).toBe("digits")
	})

	it("reports the caller's diagnostic field", () => {
		expect(errorOf(() => toMinorUnits(-1, 2, "netTaxPayable")).field).toBe("netTaxPayable")
		const error = errorOf(() => toMinorUnits(-1, 2, {}))
		expect(error.field).toBe("amount")
		expect(error.message).not.toContain("[object Object]")
	})
})

describe("fromMinorUnits", () => {
	it("converts integer Minor Units back to major units", () => {
		expect(fromMinorUnits(114, 2)).toBe(1.14)
		expect(fromMinorUnits(7, 2)).toBe(0.07)
		expect(fromMinorUnits(1055, 2)).toBe(10.55)
		expect(fromMinorUnits(1999, 2)).toBe(19.99)
		expect(fromMinorUnits(500, 0)).toBe(500)
		expect(fromMinorUnits(1234, 3)).toBe(1.234)
	})

	it("normalises -0 to positive 0", () => {
		expect(Object.is(fromMinorUnits(-0, 2), 0)).toBe(true)
	})

	it("accepts negative amounts only when allowNegative is set", () => {
		expect(fromMinorUnits(-114, 2, "minorUnits", { allowNegative: true })).toBe(-1.14)
		expect(fromMinorUnits(-114, 2, { allowNegative: true })).toBe(-1.14)
		expect(fromMinorUnits(-114, 2, undefined, { allowNegative: true })).toBe(-1.14)
		expect(() => fromMinorUnits(-114, 2)).toThrow(MoneyValidationError)
		expect(errorOf(() => fromMinorUnits(-114, 2, {})).field).toBe("minorUnits")
		expect(errorOf(() => fromMinorUnits(-114, 2, { allowNegative: true }, {})).field).toBe(
			"minorUnits",
		)
	})

	it("rejects a non-integer amount", () => {
		expect(errorOf(() => fromMinorUnits(1.5, 2)).reason).toBe(
			"Minor units amount must be a safe integer",
		)
	})

	it("rejects an out-of-range precision", () => {
		expect(() => fromMinorUnits(114, 99)).toThrow(MoneyValidationError)
		expect(errorOf(() => fromMinorUnits(114, 99, "income")).field).toBe("digits")
	})
})

describe("MoneyValidationError", () => {
	it("carries the field, value and reason, and reads as its own class", () => {
		const error = errorOf(() => toMinorUnits(-1, 2, "income"))
		expect(error).toBeInstanceOf(MoneyValidationError)
		expect(error).toBeInstanceOf(Error)
		expect(error.name).toBe("MoneyValidationError")
		expect(error.field).toBe("income")
		expect(error.value).toBe(-1)
		expect(error.reason).toBe("Value cannot be negative")
		expect(error.message).toBe(
			"Money validation error on field 'income': Value cannot be negative (received: -1)",
		)
	})
})
