import { describe, expect, test } from "bun:test"
import type { NetWorth, Snapshot } from "../../contract"
import { failedRead } from "../overview/fixtures.test-support"
import { netWorthRead } from "../viewing-date/rows.test-support"
import { DEMO } from "../what-if/fixtures.test-support"
import { historyColumns, planColumns } from "./wealth-points"

describe("historyColumns", () => {
	test("keeps the CLI's strings and places a liability below zero", () => {
		const reads = DEMO.reads.netWorthHistory.slice(0, 2)
		const dates = DEMO.params.historyDates.slice(0, 2)
		const columns = historyColumns(reads, dates, null)
		expect(columns).toHaveLength(2)
		expect(columns[0]).toMatchObject({ date: "2024-11-30", kind: "history", net: "104300.00" })
		const loan = columns[0]?.parts.find((part) => part.label === "Car Loan")
		expect(loan?.amount).toBe("-391000.00")
		expect(loan?.value).toBe(-391000)
	})

	test("a failed Read keeps an empty column, so the chart breaks there, and an unstated total leaves a gap", () => {
		const reads = [
			failedRead<NetWorth>(["report", "networth", "--as-of", "2025-06-30"]),
			netWorthRead("2025-07-31", null),
		]
		const columns = historyColumns(reads, ["2025-06-30", "2025-07-31"], null)
		expect(columns).toHaveLength(2)
		expect(columns[0]).toEqual({ date: "2025-06-30", kind: "history", net: null, parts: [] })
		expect(columns[1]).toMatchObject({ date: "2025-07-31", net: null, parts: [] })
	})

	test("charts the main currency only", () => {
		const read = netWorthRead("2026-10-31", [
			{ currency: "THB", amount: "100.00" },
			{ currency: "USD", amount: "20.00" },
		])
		if (!read.ok) throw new Error("the Read succeeds")
		const rows = [
			{
				account: { id: "a", name: "Bank" },
				type: "asset" as const,
				amount: "100.00",
				currency: "THB",
			},
			{
				account: { id: "b", name: "Dollar" },
				type: "asset" as const,
				amount: "20.00",
				currency: "USD",
			},
		]
		const columns = historyColumns(
			[{ ...read, data: { ...read.data, rows } }],
			["2026-10-31"],
			null,
		)
		expect(columns[0]?.net).toBe("100.00")
		expect(columns[0]?.parts.map((part) => part.key)).toEqual(["a"])
	})
})

describe("planColumns", () => {
	test("takes plan-year ends in date order and the net from the monthly row", () => {
		const columns = planColumns(DEMO, "base")
		expect(columns.length).toBeGreaterThan(2)
		expect(columns[0]?.kind).toBe("plan")
		expect(columns[0]?.date).toBe("2027-10-31")
		const year = columns.find((column) => column.date === "2030-10-31")
		expect(year?.net).toBe("3644955.16")
		const debt = year?.parts.find((part) => part.key === "condo-loan")
		expect(debt?.amount).toBe("863179.20")
		expect(debt?.value).toBe(-863179.2)
	})

	test("drops every column on or after the run-out", () => {
		const read = DEMO.reads.projections["retire-early"]
		if (read?.ok !== true || read.data.runsOut === null) throw new Error("the plan runs out")
		const runsOut = read.data.runsOut.date
		const columns = planColumns(DEMO, "retire-early")
		expect(columns.length).toBeGreaterThan(0)
		expect(columns.every((column) => column.date < runsOut)).toBe(true)
	})

	test("is history only when the projection states no balances table", () => {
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
		expect(planColumns(snapshot, "base")).toEqual([])
	})
})
