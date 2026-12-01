import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import type { SetupEdit } from "../../edit/setup-edit"
import { ACCOUNT, setupBody } from "../../edit/setup-fixtures.test-support"
import { setupAnswersOf } from "./answers"
import {
	type HaveRow,
	haveAnswersOf,
	haveNextPath,
	nameProblem,
	rowProblems,
	takenNamesOf,
	valueProblem,
} from "./have"
import { haveSnapshot } from "./have-fixtures.test-support"

const SAVINGS = { id: ACCOUNT, name: "Savings", type: "asset" as const, amount: "250000.00" }
const CARD = { id: "a-card", name: "Card", type: "liability" as const, amount: "12000.00" }

/** The body a Have test starts from: a couple with an owned Account and an income. */
function body(overrides: Record<string, unknown> = {}): SetupEdit {
	return coupleBody({ accountOwners: [{ account: ACCOUNT, person: "partner" }], ...overrides })
}

/** One new row at the fields the test names. */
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

/** The read-back over the stored answers, as `startAnswersOf` gives them when no refused save is kept. */
const readBack = (snapshot: ReturnType<typeof haveSnapshot>) =>
	haveAnswersOf(snapshot, setupAnswersOf(snapshot))

describe("the rows step Have & owe reads back", () => {
	test("lists the open Accounts with the CLI's value and the stored owner", () => {
		const answers = readBack(haveSnapshot(body(), [SAVINGS, CARD], "238000.00"))
		expect(answers.listed).toEqual([
			{ id: ACCOUNT, name: "Savings", side: "have", amount: "250000.00", owner: "partner" },
			{ id: "a-card", name: "Card", side: "owe", amount: "-12000.00", owner: "me" },
		])
		expect(answers.rows).toEqual([])
	})

	test("opens on a Bank account prompt when the ledger holds no asset Account", () => {
		const answers = readBack(haveSnapshot(body(), [CARD], "-12000.00"))
		expect(answers.rows).toEqual([
			{
				key: "have-1",
				tile: "bank",
				name: "Bank account",
				value: "",
				owner: "me",
				placeholder: true,
			},
		])
	})
})

describe("step Have & owe's next step", () => {
	test("is Tax with an income and Stop without one", () => {
		expect(haveNextPath(true)).toBe("/start/tax/")
		expect(haveNextPath(false)).toBe("/start/stop/")
	})
})

describe("step Have & owe's naming rule", () => {
	const taken = ["Savings", "Cash"]

	test("names a clash with the ledger or another row", () => {
		expect(nameProblem("Savings", taken)).toBe(
			"There is already an account called Savings. Pick another name.",
		)
		expect(
			takenNamesOf(
				taken.map((name) => ({ name, archived: false })),
				[row({ key: "have-2", name: "Loan" })],
				"have-1",
			),
		).toEqual(["Savings", "Cash", "Loan"])
	})

	test("refuses a blank name, one over 80 characters, and the reserved one", () => {
		expect(nameProblem("", [])).toBe("Name this account, or remove this row.")
		expect(nameProblem("M".repeat(81), [])).toBe("Choose a name of 80 characters or fewer.")
		expect(nameProblem("Opening balances", [])).toBe(
			"This name holds your starting values. Pick another name.",
		)
		expect(nameProblem("M".repeat(80), [])).toBeNull()
	})

	test("marks the name field a clash broke, and not the amount", () => {
		expect(rowProblems(row({ name: "Savings", value: "" }), taken)).toEqual({
			name: "There is already an account called Savings. Pick another name.",
		})
		expect(rowProblems(row(), taken)).toEqual({})
	})
})

describe("step Have & owe's amount rule", () => {
	test("takes an empty or zero asset, and asks a debt for an amount above zero", () => {
		expect(valueProblem("", "have")).toBeNull()
		expect(valueProblem("0.00", "have")).toBeNull()
		expect(valueProblem("", "owe")).toBe("Enter what you still owe, above zero.")
		expect(valueProblem("0", "owe")).toBe("Enter what you still owe, above zero.")
	})

	test("reads commas only as thousands separators, so a decimal comma is refused", () => {
		expect(valueProblem("120,000", "have")).toBeNull()
		expect(valueProblem("9000,50", "have")).toBe("Enter an amount such as 12500 or 12500.50.")
		expect(valueProblem("1,200 000", "have")).toBe("Enter an amount such as 12500 or 12500.50.")
	})

	test("refuses a minus, a bad shape and more than two places", () => {
		expect(valueProblem("-5", "owe")).toBe("Enter an amount above zero, with no minus sign.")
		expect(valueProblem("12.345", "have")).toBe("Use at most 2 decimal places.")
		expect(valueProblem("abc", "have")).toBe("Enter an amount such as 12500 or 12500.50.")
	})

	test("marks the amount field a debt's empty answer broke, and not the name", () => {
		expect(rowProblems(row({ value: "" }), [])).toEqual({})
		expect(rowProblems(row({ tile: "loan", value: "" }), [])).toEqual({
			value: "Enter what you still owe, above zero.",
		})
	})
})

test("a single person's new row starts owned by the holder", () => {
	const single = setupBody({ accountOwners: [], incomes: [], costs: [] })
	const answers = haveAnswersOf(
		haveSnapshot(single, [], "0.00"),
		setupAnswersOf(haveSnapshot(single, [], "0.00")),
	)
	expect(answers.rows[0]?.owner).toBe("me")
})
