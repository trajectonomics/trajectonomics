import { describe, expect, test } from "bun:test"
import { demoSnapshotText } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { formatMonth } from "../../format"
import { planBalancesAt } from "../net-worth/plan-balances"
import { monthlyRowsOf } from "../projection/annual"
import { monthOf } from "../viewing-date/month"
import { historyMonthIndex, monthlyRowFor } from "../viewing-date/rows"
import { type OverviewView, overviewView } from "./view"

const DEMO_TEXT = await demoSnapshotText()
const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(DEMO_TEXT))

describe("overviewView", () => {
	test("reads the primary Scenario: the first side of the comparison", () => {
		const view = overviewView(DEMO)
		const primary = DEMO.params.compare?.a
		expect(view.projection).toMatchObject({ status: "ready", name: primary })
		expect(view.tax).toMatchObject({ status: "ready", name: primary })
	})

	test("reads the net worth total and the CLI's as-of date", () => {
		const view = overviewView(DEMO)
		expect(view.netWorth.ok).toBe(true)
		if (!view.netWorth.ok) return
		if (!DEMO.reads.netWorth.ok) throw new Error("the Demo reads its net worth")
		expect(view.netWorth.data.totals).toEqual(DEMO.reads.netWorth.data.totals ?? [])
		expect(view.netWorth.data.asOf).toContain("2026")
	})

	test("names a departed Return on the allowances card through the plan's stored claimsHolder", () => {
		const changed = structuredClone(DEMO)
		const read = changed.reads.documents["separate"]
		if (read?.ok !== true) throw new Error("the Demo has no separate document")
		read.data.scenario.household = {
			schemaVersion: 2,
			people: [
				{ id: "ann", role: "holder", born: "1990-06", lifeExpectancy: 90 },
				{ id: "bob", role: "partner", born: "1992-02", lifeExpectancy: 88 },
			],
			anchors: [],
			owners: [],
		}
		read.data.scenario.tax = {
			tax: "th-2026",
			filingStatus: "married_separate",
			children: 0,
			childrenAtHigherRate: 0,
			claimsHolder: "me",
		}
		const view = overviewView(changed, "separate")
		expect(view.allowances.status).toBe("ready")
		if (view.allowances.status !== "ready" || !view.allowances.read.ok) return
		const names = view.allowances.read.data?.savings.map((one) =>
			typeof one.name === "string" ? one.name : one.name?.text,
		)
		expect(names).toEqual(["The earlier holder", "Another person"])
	})

	test("names no Scenario when the Snapshot has none", () => {
		const bare: Snapshot = { ...DEMO, params: { ...DEMO.params, scenarios: [], compare: null } }
		expect(overviewView(bare).projection).toEqual({ status: "none" })
	})
})

/** The projection's rows, from the same Read the pages draw. */
function runOf(snapshot: Snapshot, plan: string) {
	const read = snapshot.reads.projections[plan]
	if (read === undefined || !read.ok) throw new Error("the Demo has a projection")
	return read.data
}

/** The CLI's spending-rule rows, from the same Read the Withdrawals page draws. */
function spendingRows(snapshot: Snapshot, plan: string) {
	const table = runOf(snapshot, plan).tables.find((one) => one.name === "spendingRules")
	if (table?.name !== "spendingRules") throw new Error("the Demo has a spending rule")
	return table.rows
}

/** The monthly row the Net worth page shows at a future month. */
function monthlyAt(snapshot: Snapshot, plan: string, month: string) {
	const read = snapshot.reads.monthly[plan]
	if (read === undefined || !read.ok) throw new Error("the Demo has monthly rows")
	const row = monthlyRowFor(monthlyRowsOf(read.data) ?? [], month)
	if (row === null) throw new Error(`the Demo has no ${month} row`)
	return { currency: read.data.currency, row }
}

/** The card's figures, once its Scenario is ready. */
function withdrawalsOf(view: OverviewView) {
	if (view.withdrawals.status !== "ready" || !view.withdrawals.read.ok)
		throw new Error("the Demo has a withdrawals card")
	return view.withdrawals.read.data
}

function taxOf(view: OverviewView) {
	if (view.tax.status !== "ready" || !view.tax.read.ok) throw new Error("the Demo has a tax card")
	return view.tax.read.data.first
}

function netWorthOf(view: OverviewView) {
	if (!view.netWorth.ok) throw new Error("the Demo has a net worth card")
	return view.netWorth.data
}

describe("overviewView at a viewing month", () => {
	const asOf = monthOf(DEMO.params.asOf)

	test("the As-of month leaves every card exactly as it is today", () => {
		expect(overviewView(DEMO, "base", asOf)).toEqual(overviewView(DEMO, "base"))
		const view = overviewView(DEMO, "base")
		expect(view.dated.at).toBe("")
		expect(view.dated.netWorthNote).toBeNull()
		expect(view.dated.accountsNote).toBeNull()
	})

	test("a past month reads that month-end's history Read and its composition", () => {
		const view = overviewView(DEMO, "base", "2025-06")
		const read = DEMO.reads.netWorthHistory[historyMonthIndex(DEMO, "2025-06")]
		if (read === undefined || !read.ok) throw new Error("the Demo has a June 2025 Read")
		expect(netWorthOf(view).totals).toEqual(read.data.totals ?? [])
		expect(netWorthOf(view).rows).toEqual(read.data.rows)
		expect(netWorthOf(view).asOf).toContain("30 Jun 2025")
		expect(view.dated.at).toBe("2025-06")
		expect(view.dated.balances).toBeNull()
	})

	test("a past month whose Read failed shows that failure, never today's figure under the month's tag", () => {
		const broken: Snapshot = structuredClone(DEMO)
		const index = historyMonthIndex(broken, "2025-06")
		const argv = broken.reads.netWorthHistory[index]?.argv ?? []
		broken.reads.netWorthHistory[index] = {
			argv,
			ok: false,
			error: { code: "read_failed", exitCode: 1, message: "the ledger could not be read" },
		}
		const view = overviewView(broken, "base", "2025-06")
		expect(view.netWorth.ok).toBe(false)
		expect(view.dated.at).toBe("2025-06")
		expect(view.dated.accountsNote).not.toBeNull()
	})

	test("a future month reads the monthly row, the plan-year accounts, its tax year and its rule", () => {
		const view = overviewView(DEMO, "base", "2030-06")
		const { currency, row } = monthlyAt(DEMO, "base", "2030-06")
		expect(netWorthOf(view).totals).toEqual([{ currency, amount: row.netWorth }])
		expect(view.dated.at).toBe("2030-06")
		expect(view.dated.balances?.assets[0]?.amount).toBe(
			planBalancesAt(DEMO, "base", "2030-06")?.assets[0]?.amount,
		)
		const year = runOf(DEMO, "base").taxYears.find((one) => one.from === "2030-01-01")
		expect(taxOf(view)?.owed).toBe(year?.owed)
		expect(taxOf(view)?.period).toBe("2030")
		// Before the rule starts the card keeps the first year's answer.
		expect(withdrawalsOf(view)?.amount).toBe(spendingRows(DEMO, "base")[0]?.amount)
	})

	test("a month inside a Rule year reads that year's amount", () => {
		const view = overviewView(DEMO, "base", "2051-06")
		const row = spendingRows(DEMO, "base").find((one) => one.date === "2051-06-01")
		expect(withdrawalsOf(view)?.amount).toBe(row?.amount)
		expect(withdrawalsOf(view)?.month).toBe(formatMonth("2051-06"))
	})

	test("a month after the run-out shows the cards' words and keeps the first rule year", () => {
		const view = overviewView(DEMO, "retire-early", "2053-06")
		expect(view.dated.netWorthNote).toContain("The plan retire-early runs out on 1 Feb 2053.")
		expect(view.dated.accountsNote).toBe("Plan has run out by then.")
		expect(view.dated.balances).toBeNull()
		expect(taxOf(view)?.period).toBe("2053")

		const changed = structuredClone(DEMO)
		const read = changed.reads.projections["base"]
		if (read === undefined || !read.ok) throw new Error("the Demo has a projection")
		read.data.runsOut = { date: "2051-01-01", unmet: "1.00" }
		const first = spendingRows(DEMO, "base")[0]
		const after = withdrawalsOf(overviewView(changed, "base", "2051-06"))
		expect(after?.amount).toBe(first?.amount)
		expect(after?.month).toBe(formatMonth(first?.date ?? ""))
	})
})
