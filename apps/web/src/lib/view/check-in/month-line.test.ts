import { describe, expect, test } from "bun:test"
import { demoSnapshotJson } from "../../../../scripts/demo-snapshot"
import { type Snapshot, snapshot as snapshotSchema } from "../../contract"
import { checkInLabel, checkInLine } from "./month-line"

const DEMO: Snapshot = snapshotSchema.parse(await demoSnapshotJson())
const PLAN = DEMO.params.scenarios[0] ?? null

describe("the Check in net worth line", () => {
	test("takes the twelve latest month-ends before the As-of, oldest first", () => {
		const line = checkInLine(DEMO, PLAN)
		expect(line).not.toBeNull()
		expect(line?.past).toHaveLength(12)
		expect(line?.past[0]?.date).toBe("2025-10-31")
		expect(line?.past.at(-1)?.date).toBe("2026-09-30")
		expect(line?.past.every((point) => point.date < DEMO.params.asOf)).toBe(true)
		expect(line?.past.at(-1)?.amount).toBe("1160400.00")
	})

	test("takes the first twelve plan rows after the As-of and names the last month", () => {
		const line = checkInLine(DEMO, PLAN)
		expect(line?.plan).toHaveLength(12)
		expect(line?.plan[0]?.date).toBe("2026-11-30")
		expect(line?.plan.at(-1)?.date).toBe("2027-10-31")
		expect(line?.plan.every((point) => point.date > DEMO.params.asOf)).toBe(true)
		expect(line?.planName).toBe("Oct 2027")
	})

	test("stamps today with the CLI's own figure and currency", () => {
		expect(checkInLine(DEMO, PLAN)?.today).toEqual({ date: "2026-10-31", amount: "1214900.00" })
	})

	test("leaves a gap where a history month's Read failed or its currency differs", () => {
		const pastDates = DEMO.params.historyDates.filter((date) => date < DEMO.params.asOf).slice(-12)
		const firstIndex = DEMO.params.historyDates.indexOf(pastDates[0] ?? "")
		const secondIndex = DEMO.params.historyDates.indexOf(pastDates[1] ?? "")
		const failed = structuredClone(DEMO)
		if (!failed.reads.netWorthHistory[firstIndex]?.ok) throw new Error("the Demo reads its history")
		failed.reads.netWorthHistory[firstIndex] = {
			argv: ["report", "networth"],
			ok: false,
			error: { code: "read_failed", exitCode: 1, message: "No ledger" },
		}
		const other = structuredClone(DEMO)
		if (!other.reads.netWorthHistory[secondIndex]?.ok) throw new Error("the Demo reads its history")
		other.reads.netWorthHistory[secondIndex].data.totals = [{ currency: "USD", amount: "1.00" }]
		expect(checkInLine(failed, PLAN)?.past[0]).toEqual({
			date: pastDates[0] ?? "",
			amount: "",
			y: null,
		})
		expect(checkInLine(other, PLAN)?.past[1]?.y).toBeNull()
		expect(checkInLine(other, PLAN)?.past[2]?.y).not.toBeNull()
	})

	test("drops the plan when its Read failed, its currency differs or there is no plan", () => {
		const failed = structuredClone(DEMO)
		if (PLAN === null || !failed.reads.monthly[PLAN]?.ok) throw new Error("the Demo reads its plan")
		failed.reads.monthly[PLAN] = {
			argv: ["projection", "run"],
			ok: false,
			error: { code: "read_failed", exitCode: 1, message: "No plan" },
		}
		expect(checkInLine(failed, PLAN)?.plan).toEqual([])
		expect(checkInLine(failed, PLAN)?.planName).toBeNull()
		const other = structuredClone(DEMO)
		if (PLAN === null || !other.reads.monthly[PLAN]?.ok) throw new Error("the Demo reads its plan")
		other.reads.monthly[PLAN].data.currency = "USD"
		expect(checkInLine(other, PLAN)?.planName).toBeNull()
		expect(checkInLine(DEMO, null)?.planName).toBeNull()
	})

	test("states no line when today's Read failed or stated no total", () => {
		const failed = structuredClone(DEMO)
		failed.reads.netWorth = {
			argv: ["report", "networth"],
			ok: false,
			error: { code: "read_failed", exitCode: 1, message: "No ledger" },
		}
		expect(checkInLine(failed, PLAN)).toBeNull()
		const empty = structuredClone(DEMO)
		if (!empty.reads.netWorth.ok) throw new Error("the Demo reads net worth")
		empty.reads.netWorth.data.totals = []
		expect(checkInLine(empty, PLAN)).toBeNull()
	})

	test("writes the whole answer, and masks every figure when amounts are hidden", () => {
		const line = checkInLine(DEMO, PLAN)
		if (line === null) throw new Error("the Demo states a line")
		expect(checkInLabel(line, false)).toBe(
			"Net worth 1,214,900.00 THB as of 31 Oct 2026. On 30 Sep 2026 it was 1,160,400.00 THB. Your plan expects 1,726,541.08 THB on 31 Oct 2027.",
		)
		expect(checkInLabel(line, true)).toBe(
			"Net worth ••••• THB as of 31 Oct 2026. On 30 Sep 2026 it was ••••• THB. Your plan expects ••••• THB on 31 Oct 2027.",
		)
	})
})
