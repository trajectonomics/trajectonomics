import { describe, expect, test } from "bun:test"
import type { AccountIndex, Leg } from "./index"
import { shapeOf } from "./index"

const ACCOUNTS: AccountIndex = {
	kbank: { type: "asset", kind: "bank", currency: "THB" },
	savings: { type: "asset", kind: "bank", currency: "THB" },
	card: { type: "liability", kind: "card", currency: "THB" },
	food: { type: "expense", kind: "food", currency: "THB" },
	salary: { type: "income", kind: "salary", currency: "THB" },
	bonus: { type: "income", kind: "bonus", currency: "THB" },
	tax: { type: "expense", kind: "tax-withheld", currency: "THB" },
	sso: { type: "expense", kind: "social-security", currency: "THB" },
	pvd: { type: "expense", kind: "provident-fund", currency: "THB" },
	pvdFund: { type: "asset", kind: "provident-fund", currency: "THB" },
	other: { type: "expense", kind: "other-deduction", currency: "THB" },
}

const leg = (account: string, amount: string, currency = "THB"): Leg => ({
	account,
	amount,
	currency,
})

describe("the shape of a transaction says how an app may show it", () => {
	test("a wallet against a category is simple", () => {
		expect(shapeOf([leg("kbank", "-120.00"), leg("food", "120.00")], ACCOUNTS)).toBe("simple")
		expect(shapeOf([leg("card", "-120.00"), leg("food", "120.00")], ACCOUNTS)).toBe("simple")
	})

	test("two wallets are a transfer, whichever sides they are on", () => {
		expect(shapeOf([leg("kbank", "-100.00"), leg("savings", "100.00")], ACCOUNTS)).toBe("transfer")
		expect(shapeOf([leg("kbank", "-100.00"), leg("card", "100.00")], ACCOUNTS)).toBe("transfer")
	})

	test("a salary with its deductions is a salary, as in the ADR's example", () => {
		const legs = [
			leg("salary", "-50000.00"),
			leg("kbank", "44500.00"),
			leg("tax", "2750.00"),
			leg("sso", "750.00"),
			leg("pvd", "2000.00"),
		]
		expect(shapeOf(legs, ACCOUNTS)).toBe("salary")
	})

	test("a salary with one deduction is a salary", () => {
		expect(
			shapeOf([leg("salary", "-100.00"), leg("kbank", "90.00"), leg("other", "10.00")], ACCOUNTS),
		).toBe("salary")
	})

	test("a salary is only a salary when its gross pay is income of kind salary", () => {
		const withBonus = [leg("bonus", "-100.00"), leg("kbank", "90.00"), leg("tax", "10.00")]
		expect(shapeOf(withBonus, ACCOUNTS)).toBe("split")
		const positiveGross = [leg("salary", "100.00"), leg("kbank", "90.00"), leg("tax", "10.00")]
		expect(shapeOf(positiveGross, ACCOUNTS)).toBe("split")
	})

	test("a salary with a second pay leg, a missing deduction, or a non-deduction leg is split", () => {
		const twoPay = [leg("salary", "-100.00"), leg("kbank", "60.00"), leg("savings", "40.00")]
		expect(shapeOf(twoPay, ACCOUNTS)).toBe("split")
		const noDeduction = [leg("salary", "-100.00"), leg("kbank", "90.00"), leg("food", "10.00")]
		expect(shapeOf(noDeduction, ACCOUNTS)).toBe("split")
		const notAPayLeg = [leg("salary", "-100.00"), leg("kbank", "-90.00"), leg("tax", "190.00")]
		expect(shapeOf(notAPayLeg, ACCOUNTS)).toBe("split")
		const twoGross = [
			leg("salary", "-100.00"),
			leg("bonus", "-10.00"),
			leg("kbank", "90.00"),
			leg("tax", "20.00"),
		]
		expect(shapeOf(twoGross, ACCOUNTS)).toBe("split")
	})

	test("a salary whose gross amount has no known currency is split, not an error", () => {
		const legs = [leg("salary", "-100.00", "XYZ"), leg("kbank", "90.00"), leg("tax", "10.00")]
		expect(shapeOf(legs, ACCOUNTS)).toBe("split")
	})

	test("a salary whose amount is malformed is split, not an error", () => {
		const legs = [leg("salary", "-100"), leg("kbank", "90.00"), leg("tax", "10.00")]
		expect(shapeOf(legs, ACCOUNTS)).toBe("split")
	})

	test("two categories, or a three-leg transaction that is not a salary, is split", () => {
		expect(shapeOf([leg("food", "10.00"), leg("salary", "-10.00")], ACCOUNTS)).toBe("split")
		expect(
			shapeOf([leg("kbank", "-10.00"), leg("food", "5.00"), leg("food", "5.00")], ACCOUNTS),
		).toBe("split")
	})

	test("a leg on an account that is not listed makes the shape split", () => {
		expect(shapeOf([leg("kbank", "-120.00"), leg("gone", "120.00")], ACCOUNTS)).toBe("split")
	})

	test("deductions are picked by kind, whatever their type: a provident fund that is an asset is a deduction", () => {
		const legs = [leg("salary", "-50000.00"), leg("kbank", "48000.00"), leg("pvdFund", "2000.00")]
		expect(shapeOf(legs, ACCOUNTS)).toBe("salary")
	})

	test("a negative deduction is not a deduction, so the transaction is split", () => {
		const legs = [leg("salary", "-50000.00"), leg("kbank", "50500.00"), leg("tax", "-500.00")]
		expect(shapeOf(legs, ACCOUNTS)).toBe("split")
	})

	test("two legs on one account are split, never a transfer or a simple record", () => {
		expect(shapeOf([leg("kbank", "-100.00"), leg("kbank", "100.00")], ACCOUNTS)).toBe("split")
		expect(shapeOf([leg("card", "-80.50"), leg("card", "80.50")], ACCOUNTS)).toBe("split")
		expect(shapeOf([leg("food", "-120.00"), leg("food", "120.00")], ACCOUNTS)).toBe("split")
	})
})
