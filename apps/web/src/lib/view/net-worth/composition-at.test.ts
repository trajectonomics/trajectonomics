import { describe, expect, test } from "bun:test"
import type { ProjectionRun, Read, Snapshot } from "../../contract"
import { accountNames } from "../account-names"
import { netWorth, okRead, row } from "../overview/fixtures.test-support"
import { netWorthAt } from "../viewing-date/rows"
import { DEMO } from "../what-if/fixtures.test-support"
import { compositionAt } from "./composition-at"
import { planBalancesAt } from "./plan-balances"

const NAMES = accountNames(DEMO.reads.accounts)

function atOf(snapshot: Snapshot, month: string, plan = "base") {
	return netWorthAt(snapshot, plan, month)
}

function compose(snapshot: Snapshot, month: string, plan = "base") {
	return compositionAt(
		snapshot,
		plan,
		atOf(snapshot, month, plan),
		month,
		planBalancesAt(snapshot, plan, month),
		NAMES,
	)
}

/** The projection without the monthly row at one date, so the year-end figure is unstated. */
function withoutRow(snapshot: Snapshot, date: string): Snapshot {
	const read = snapshot.reads.monthly["base"]
	if (read === undefined || !read.ok) throw new Error("the Demo reads the base monthly figures")
	const tables = read.data.tables.map((table) =>
		table.name === "monthly"
			? { ...table, rows: table.rows.filter((one) => one.date !== date) }
			: table,
	)
	const monthly: Read<ProjectionRun> = { ...read, data: { ...read.data, tables } }
	return { ...snapshot, reads: { ...snapshot.reads, monthly: { base: monthly } } }
}

describe("compositionAt", () => {
	test("splits today's report in the total's currency and drops the minus from what you owe", () => {
		const result = compose(DEMO, "2026-10")
		expect(result?.kind).toBe("today")
		expect(result?.date).toBe("2026-10-31")
		expect(result?.caption).toBe("Today, 31 Oct 2026")
		expect(result?.currency).toBe("THB")
		expect(result?.total).toBe("1214900.00")
		expect(result?.assets.map((part) => [part.label, part.amount, part.tone])).toEqual([
			["Fund", "736600.00", "one"],
			["Bank", "662300.00", "two"],
		])
		expect(result?.debts).toHaveLength(1)
		expect(result?.debts[0]?.amount).toBe("184000.00")
		expect(result?.debts[0]?.tone).toBe("debt")
	})

	test("reads a past month's own month-end report", () => {
		const result = compose(DEMO, "2025-06")
		expect(result?.kind).toBe("past")
		expect(result?.caption).toBe("Month end, 30 Jun 2025")
		expect(result?.total).toBe("462300.00")
		expect(result?.assets.map((part) => part.amount)).toEqual(["457800.00", "332500.00"])
		expect(result?.debts[0]?.amount).toBe("328000.00")
	})

	test("uses a future month's plan-year-end balances and the exact monthly row at that date", () => {
		const result = compose(DEMO, "2030-07")
		expect(result?.kind).toBe("future")
		expect(result?.date).toBe("2030-10-31")
		expect(result?.caption).toBe("Your plan at 31 Oct 2030, its year end")
		expect(result?.total).toBe("3644955.16")
		expect(result?.assets.map((part) => part.label)).toEqual(["Fund", "Bank", "condo"])
		expect(result?.debts.map((part) => part.amount)).toEqual(["863179.20"])
	})

	test("draws no donut when the monthly figure at the plan-year end is absent: the hole would state nothing", () => {
		expect(compose(withoutRow(DEMO, "2030-10-31"), "2030-07")).toBeNull()
	})

	test("draws no donut when the plan states no account split", () => {
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {},
			},
		}
		expect(compose(snapshot, "2030-07")).toBeNull()
	})

	test("leaves a second currency to the focus point", () => {
		const report = DEMO.reads.netWorth
		if (!report.ok) throw new Error("the Demo reads net worth")
		const rows = [
			...report.data.rows,
			row("Dollar", "asset", "100.00", "USD"),
			row("Dollar debt", "liability", "-40.00", "USD"),
		]
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				netWorth: { ...report, data: { ...report.data, rows } },
			},
		}
		const result = compose(snapshot, "2026-10")
		expect(result?.assets.map((part) => part.label)).toEqual(["Fund", "Bank"])
		expect(result?.debts.map((part) => part.label)).toEqual(["Car Loan"])
	})

	test("groups every account past the top three and past the third debt", () => {
		const rows = [
			row("A", "asset", "500.00"),
			row("B", "asset", "400.00"),
			row("C", "asset", "300.00"),
			row("D", "asset", "200.00"),
			row("E", "asset", "100.00"),
			row("One", "liability", "-50.00"),
			row("Two", "liability", "-40.00"),
			row("Three", "liability", "-30.00"),
			row("Four", "liability", "-20.00"),
		]
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				netWorth: okRead(
					[],
					netWorth("2026-10-31", rows, [{ currency: "THB", amount: "1300.00" }]),
				),
			},
		}
		const result = compose(snapshot, "2026-10")
		expect(result?.assets.map((part) => part.label)).toEqual(["A", "B", "C", "Other assets"])
		expect(result?.assets[3]?.tone).toBe("other")
		expect(result?.assets[3]?.value).toBe(300)
		expect(result?.assets[3]?.amount).toBe("200.00, 100.00")
		expect(result?.debts.map((part) => part.label)).toEqual(["One", "Two", "Three", "Other debts"])
		expect(result?.debts[3]?.amount).toBe("20.00")
		expect(result?.debts[3]?.tone).toBe("debt")
	})

	test("breaks equal asset values by name and gives a negative asset zero width", () => {
		const rows = [
			row("Zulu", "asset", "100.00"),
			row("Alpha", "asset", "100.00"),
			row("Overdrawn", "asset", "-50.00"),
		]
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				netWorth: okRead([], netWorth("2026-10-31", rows, [{ currency: "THB", amount: "150.00" }])),
			},
		}
		const result = compose(snapshot, "2026-10")
		expect(result?.assets.map((part) => part.label)).toEqual(["Alpha", "Zulu", "Overdrawn"])
		expect(result?.assets[2]?.value).toBe(0)
		expect(result?.assets[2]?.amount).toBe("-50.00")
	})

	test("has no composition at a month the plan ran out before", () => {
		expect(
			compositionAt(
				DEMO,
				"retire-early",
				atOf(DEMO, "2053-03", "retire-early"),
				"2053-03",
				null,
				NAMES,
			),
		).toBeNull()
	})
})
