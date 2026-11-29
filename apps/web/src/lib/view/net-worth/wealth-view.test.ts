import { describe, expect, test } from "bun:test"
import type { Snapshot } from "../../contract"
import { netWorthAt } from "../viewing-date/rows"
import { DEMO } from "../what-if/fixtures.test-support"
import { planBalancesAt } from "./plan-balances"
import { wealthView } from "./wealth-view"

describe("wealthView", () => {
	const view = (snapshot: Snapshot, plan: string, month: string) => {
		const at = netWorthAt(snapshot, plan, month)
		return wealthView(
			snapshot,
			plan,
			at,
			at.kind === "future" ? planBalancesAt(snapshot, plan, month) : null,
		)
	}

	test("joins history to plan and marks the As-of at today", () => {
		const wealth = view(DEMO, "base", "2026-10")
		expect(wealth).not.toBeNull()
		expect(wealth?.columns[0]?.kind).toBe("history")
		expect(wealth?.columns.at(-1)?.kind).toBe("plan")
		expect(wealth?.marked).toBe("2026-10-31")
		expect(wealth?.caption).toBe("Months up to today, then the plan's year-ends")
		expect(wealth?.groups.length).toBeGreaterThan(0)
	})

	test("marks a past month at its own month-end", () => {
		expect(view(DEMO, "base", "2025-06")?.marked).toBe("2025-06-30")
	})

	test("marks a future month at the plan-year end the balances pick", () => {
		expect(view(DEMO, "base", "2030-07")?.marked).toBe("2030-10-31")
	})

	test("leaves no mark after the plan ran out", () => {
		expect(view(DEMO, "retire-early", "2053-03")?.marked).toBeNull()
	})

	test("is history only when the plan states no balances", () => {
		const read = DEMO.reads.projections["base"]
		if (read?.ok !== true) throw new Error("the Demo reads the base projection")
		const snapshot: Snapshot = {
			...DEMO,
			reads: {
				...DEMO.reads,
				projections: {
					...DEMO.reads.projections,
					base: {
						...read,
						data: {
							...read.data,
							tables: read.data.tables.filter((table) => table.name !== "balances"),
						},
					},
				},
			},
		}
		const wealth = view(snapshot, "base", "2026-10")
		expect(wealth?.columns.every((column) => column.kind === "history")).toBe(true)
	})

	test("is plan only when no history Read states a column", () => {
		const snapshot: Snapshot = {
			...DEMO,
			params: { ...DEMO.params, historyDates: [] },
			reads: { ...DEMO.reads, netWorthHistory: [] },
		}
		const wealth = view(snapshot, "base", "2026-10")
		expect(wealth?.columns.length).toBeGreaterThan(0)
		expect(wealth?.columns.every((column) => column.kind === "plan")).toBe(true)
	})

	test("is null when no Read states a column", () => {
		const snapshot: Snapshot = {
			...DEMO,
			params: { ...DEMO.params, historyDates: [] },
			reads: { ...DEMO.reads, netWorthHistory: [], projections: {} },
		}
		expect(view(snapshot, "base", "2026-10")).toBeNull()
	})
})
