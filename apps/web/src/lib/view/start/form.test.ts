import { describe, expect, test } from "bun:test"
import { checkAccount, type TakenName } from "./form"

const NONE: readonly TakenName[] = []

/** The problems of one draft, or its row when it is fine. */
function checked(name: string, value: string, tile: "bank" | "card" = "bank", names = NONE) {
	return checkAccount({ tile, name, value }, names)
}

describe("an account's name", () => {
	test("is required", () => {
		expect(checked("", "0")).toEqual({ ok: false, problems: { name: "Enter a name." } })
		expect(checked("   ", "0")).toEqual({ ok: false, problems: { name: "Enter a name." } })
	})

	test("is trimmed and counted in characters", () => {
		const sixty = "a".repeat(60)
		expect(checked(`  ${sixty}  `, "1")).toMatchObject({ ok: true, row: { name: sixty } })
		expect(checked("a".repeat(61), "1")).toEqual({
			ok: false,
			problems: { name: "Use 60 characters or fewer." },
		})
	})

	test("cannot be Opening balances", () => {
		expect(checked("Opening balances", "1")).toEqual({
			ok: false,
			problems: { name: "This name holds your starting values. Pick another name." },
		})
	})

	test("cannot repeat an open account's name", () => {
		expect(checked("Cash", "1", "bank", [{ name: "Cash", archived: false }])).toEqual({
			ok: false,
			problems: { name: "You already have Cash. Pick another name." },
		})
	})

	test("cannot repeat a closed account's name", () => {
		expect(checked("Cash", "1", "bank", [{ name: "Cash", archived: true }])).toEqual({
			ok: false,
			problems: { name: "A closed account is called Cash. Pick another name." },
		})
	})

	test("is case-sensitive and may be Thai", () => {
		expect(checked("savings", "1").ok).toBe(true)
		expect(checked("เงินออม", "1").ok).toBe(true)
	})
})

describe("an account's value", () => {
	test("is required, and 0 is fine", () => {
		expect(checked("Bank", "")).toEqual({
			ok: false,
			problems: { value: "Enter what it is worth. 0 is fine." },
		})
		expect(checked("Card", "", "card")).toEqual({
			ok: false,
			problems: { value: "Enter what you still owe. 0 is fine." },
		})
		expect(checked("Bank", "0").ok).toBe(true)
	})

	test("has no minus sign", () => {
		expect(checked("Bank", "-0")).toEqual({ ok: false, problems: { value: "Enter 0 or more." } })
		expect(checked("Bank", "−5")).toEqual({ ok: false, problems: { value: "Enter 0 or more." } })
		expect(checked("Card", "-5", "card")).toEqual({
			ok: false,
			problems: { value: "Enter what you still owe, with no minus sign." },
		})
	})

	test("is a decimal number", () => {
		for (const value of ["9000,50", "012", "1.", "฿5"]) {
			expect(checked("Bank", value), value).toEqual({
				ok: false,
				problems: { value: "Enter an amount such as 12500 or 12500.50." },
			})
		}
	})

	test("has at most two decimal places and thirteen whole digits", () => {
		expect(checked("Bank", "1.234")).toEqual({
			ok: false,
			problems: { value: "Use at most 2 decimal places." },
		})
		expect(checked("Card", "1.234", "card")).toMatchObject({
			ok: false,
			problems: { value: "Use at most 2 decimal places." },
		})
		expect(checked("Bank", "1".repeat(13)).ok).toBe(true)
		expect(checked("Bank", "1".repeat(14))).toEqual({
			ok: false,
			problems: { value: "That number is too large." },
		})
	})

	test("drops thousands commas and is sent as a string", () => {
		expect(checked("Bank", "12,000")).toMatchObject({ ok: true, row: { value: "12000" } })
		expect(checked("Bank", " 12,000.50 ")).toMatchObject({ ok: true, row: { value: "12000.50" } })
	})

	test("sends the tile's side as the row's type", () => {
		expect(checked("Bank", "1")).toMatchObject({
			ok: true,
			row: { name: "Bank", type: "asset", currency: "THB" },
		})
		expect(checked("Card", "1", "card")).toMatchObject({
			ok: true,
			row: { name: "Card", type: "liability", currency: "THB" },
		})
	})
})

test("reports both fields at once", () => {
	expect(checked("", "-1")).toEqual({
		ok: false,
		problems: { name: "Enter a name.", value: "Enter 0 or more." },
	})
})
