import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import type { SetupEdit } from "../../edit/setup-edit"
import { ACCOUNT, setupBody } from "../../edit/setup-fixtures.test-support"
import {
	type HaveRow,
	haveAnswersOf,
	haveNextPath,
	nameProblem,
	rowProblem,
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

describe("the rows step Have & owe reads back", () => {
	test("lists the open Accounts with the CLI's value and the stored owner", () => {
		const answers = haveAnswersOf(haveSnapshot(body(), [SAVINGS, CARD], "238000.00"))
		expect(answers.listed).toEqual([
			{ id: ACCOUNT, name: "Savings", side: "have", amount: "250000.00", owner: "partner" },
			{ id: "a-card", name: "Card", side: "owe", amount: "-12000.00", owner: "me" },
		])
		expect(answers.rows).toEqual([])
	})

	test("opens on a Bank account row when the ledger holds no asset Account", () => {
		const answers = haveAnswersOf(haveSnapshot(body(), [CARD], "-12000.00"))
		expect(answers.rows).toEqual([
			{ key: "have-1", tile: "bank", name: "Bank account", value: "", owner: "me" },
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

	test("makes a clash the row's problem, before its amount", () => {
		expect(rowProblem(row({ name: "Savings", value: "" }), taken)).toBe(
			"There is already an account called Savings. Pick another name.",
		)
		expect(rowProblem(row(), taken)).toBeNull()
	})
})

describe("step Have & owe's amount rule", () => {
	test("takes an empty or zero asset, and asks a debt for an amount above zero", () => {
		expect(valueProblem("", "have")).toBeNull()
		expect(valueProblem("0.00", "have")).toBeNull()
		expect(valueProblem("", "owe")).toBe("Enter what you still owe, above zero.")
		expect(valueProblem("0", "owe")).toBe("Enter what you still owe, above zero.")
	})

	test("takes commas and spaces, and still refuses a minus or a bad shape", () => {
		expect(valueProblem("1,200 000", "have")).toBeNull()
		expect(valueProblem("-5", "owe")).toBe("Enter an amount above zero, with no minus sign.")
		expect(valueProblem("12.345", "have")).toBe("Use at most 2 decimal places.")
		expect(valueProblem("abc", "have")).toBe("Enter an amount such as 12500 or 12500.50.")
	})
})

test("a single person's new row starts owned by the holder", () => {
	const single = setupBody({ accountOwners: [], incomes: [], costs: [] })
	const answers = haveAnswersOf(haveSnapshot(single, [], "0.00"))
	expect(answers.rows[0]?.owner).toBe("me")
})
