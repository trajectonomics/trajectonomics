import { describe, expect, test } from "bun:test"
import { account, CHART, sheetSnapshot } from "../record-values/fixtures.test-support"
import { actualsOf, actualsSheet } from "./actuals"

const sheet = () => {
	const built = actualsSheet(sheetSnapshot(CHART))
	if (built === null) throw new Error("no sheet")
	return built
}

describe("the month's sheet", () => {
	test("takes the Snapshot's As-of and month, and the open leaf asset accounts to post against", () => {
		const built = sheet()
		expect(built.asOf).toBe("2026-10-31")
		expect(built.month).toBe("Oct 2026")
		expect(built.currency).toBe("THB")
		expect(built.against.map((choice) => choice.name)).toEqual([
			"Bank",
			"Index tracker",
			"คอนโด",
			"Fund",
			"Home",
			"Mystery box",
		])
	})

	test("groups open leaf income and expenses in the account's currency", () => {
		expect(sheet().groups.map((group) => [group.title, group.rows.map((row) => row.name)])).toEqual(
			[
				["Income", ["Gains"]],
				["Spending", ["Rent"]],
			],
		)
		expect(sheet().income[0]).toMatchObject({ id: "gains", side: "income" })
		expect(sheet().spending[0]).toMatchObject({ id: "rent", side: "expense" })
	})

	test("offers only accounts in the sheet's currency to post against", () => {
		const usd = account("usd-bank", "USD Bank", { currency: "USD" })
		const built = actualsSheet(sheetSnapshot([...CHART, usd]))
		expect(built?.currency).toBe("THB")
		expect(built?.against.map((choice) => choice.id)).not.toContain("usd-bank")
	})

	test("is null when the chart of accounts was not read", () => {
		const snapshot = sheetSnapshot()
		snapshot.reads.accounts = {
			argv: [],
			ok: false,
			error: { code: "no_accounts", exitCode: 2, message: "none" },
		}
		expect(actualsSheet(snapshot)).toBeNull()
	})

	test("has no categories when no account matches the asset's currency", () => {
		const chart = CHART.map((account) =>
			account.type === "income" || account.type === "expense"
				? { ...account, currency: "USD" }
				: account,
		)
		expect(actualsSheet(sheetSnapshot(chart))?.groups.flatMap((group) => group.rows)).toEqual([])
	})
})

describe("the Edit a draft makes", () => {
	test("skips blank rows and sends the typed amounts with the As-of date", () => {
		const built = actualsOf(
			{ against: "bank", amounts: { gains: "120.50", rent: " 40 " } },
			sheet(),
		)
		expect(built.ok).toBe(true)
		if (!built.ok) throw new Error(built.problems.general ?? "no edit")
		expect(built.edit).toEqual({
			kind: "record-actuals",
			against: "bank",
			date: "2026-10-31",
			entries: [
				{ account: "gains", side: "income", amount: "120.50" },
				{ account: "rent", side: "expense", amount: "40" },
			],
		})
		expect(built.sent.map((entry) => entry.name)).toEqual(["Gains", "Rent"])
	})

	test("names a bad amount on its row and sends nothing", () => {
		const built = actualsOf({ against: "bank", amounts: { gains: "12.345", rent: "" } }, sheet())
		expect(built).toEqual({
			ok: false,
			problems: { rows: { gains: "Enter an amount such as 120.50." } },
		})
	})

	test("says when nothing was typed or there is no account to post against", () => {
		expect(actualsOf({ against: "bank", amounts: {} }, sheet())).toEqual({
			ok: false,
			problems: { rows: {}, general: "Type an amount for at least one category." },
		})
		expect(actualsOf({ against: "", amounts: { gains: "1" } }, sheet())).toEqual({
			ok: false,
			problems: { rows: {}, general: "Add an account to post against first." },
		})
	})
})
