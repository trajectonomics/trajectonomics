// One Reporting year through POST /reread against the workspace openretire (web ADR 0036, §3): a year's months come back,
// the year tables depend on the year start, the served Snapshot does not move, and an edited plan or a value recorded
// since the Snapshot is never answered as a breakdown of the figures on screen. The ledger is a scratch copy with
// DO_NOT_TRACK set.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { breakdownAnswer } from "../src/lib/snapshot/breakdown"
import {
	BINARY,
	disposeEditor,
	ledgerHome,
	ledgerShow,
	SLOW_MS,
	setupEditor,
	withAmount,
} from "./edit-fixture.test-support"
import { editRequest, PORT } from "./edit-request.test-support"
import { settle } from "./editor-running.test-support"
import type { Editor } from "./serve-edit"

const PLAN = "base"
let editor: Editor

beforeAll(async () => {
	editor = await setupEditor()
}, SLOW_MS)

/** One breakdown reread, as the page sends it, parsed as the page parses it. */
async function readBreakdown(request: unknown) {
	const response = await editor.reread(
		editRequest({}, JSON.stringify({ breakdown: request })),
		PORT,
	)
	return { status: response.status, answer: breakdownAnswer.parse(await response.json()) }
}

/** The names of the tables a successful read states. */
function tables(answer: ReturnType<typeof breakdownAnswer.parse>) {
	if (!answer.ok || !answer.breakdown.ok) throw new Error("the year was not read")
	return answer.breakdown.data.tables.map((table) => table.name)
}

/** A change to the plan's salary made from a terminal, keeping its Levy so the read still runs. */
function changePlanInTerminal(): void {
	const document = withAmount(ledgerShow(PLAN, true).scenario.document, "salary", "9000.50")
	const run = Bun.spawnSync(
		[BINARY, "scenario", "apply", PLAN, "--file", "-", "--decimal", "--json"],
		{
			env: { ...process.env, TRAJ_HOME: ledgerHome(), DO_NOT_TRACK: "1" },
			stdin: new TextEncoder().encode(JSON.stringify(document)),
		},
	)
	if (run.exitCode !== 0) throw new Error(run.stderr.toString())
}

/** An account value recorded from a terminal at the As-of, after the Snapshot was read (#1017). */
function recordValueInTerminal(): void {
	const run = Bun.spawnSync(
		[
			BINARY,
			"account",
			"value",
			"Bank",
			"--value",
			"999999.00",
			"--date",
			"2026-10-31",
			"--against",
			"Fund Return",
			"--json",
		],
		{
			env: { ...process.env, TRAJ_HOME: ledgerHome(), DO_NOT_TRACK: "1" },
		},
	)
	if (run.exitCode !== 0) throw new Error(run.stderr.toString())
}

describe("a Reporting year read through POST /reread", () => {
	test(
		"brings back one year's months and nothing from another year",
		async () => {
			const { status, answer } = await readBreakdown({ plan: PLAN, yearStart: 1, year: 2030 })
			expect(status).toBe(200)
			if (!answer.ok || !answer.breakdown.ok) throw new Error("the year was not read")
			const read = answer.breakdown
			expect(read.argv.slice(0, 2)).toEqual(["projection", "run"])
			expect(read.argv).toContain("--breakdown-months=2030")
			const months = read.data.tables.find((table) => table.name === "cashflowMonths")
			if (months?.name !== "cashflowMonths") throw new Error("no month table was stated")
			expect(months.count).toBeGreaterThan(0)
			expect([...new Set(months.rows.map((row) => row.year))]).toEqual([2030])
		},
		SLOW_MS,
	)

	test(
		"states the Reporting-year tables for a start of 4, not for January",
		async () => {
			const jan = await readBreakdown({ plan: PLAN, yearStart: 1, year: 2030 })
			const april = await readBreakdown({ plan: PLAN, yearStart: 4, year: 2030 })
			expect(tables(jan.answer)).not.toContain("cashflowYears")
			expect(tables(april.answer)).toContain("cashflowYears")
			if (!april.answer.ok || !april.answer.breakdown.ok) throw new Error("the year was not read")
			expect(april.answer.breakdown.data.yearStart).toBe(4)
			expect(april.answer.breakdown.argv).toContain("--breakdown-years")
		},
		SLOW_MS,
	)

	test(
		"leaves the served Snapshot byte for byte as it was",
		async () => {
			const before = editor.body
			const read = await readBreakdown({ plan: PLAN, yearStart: 1, year: 2030 })
			expect(read.answer.ok && read.answer.breakdown.ok).toBe(true)
			expect(editor.body).toBe(before)
		},
		SLOW_MS,
	)

	test(
		"answers breakdown_of_another_plan after a value was recorded in a terminal, the plan unchanged",
		async () => {
			const before = ledgerShow(PLAN, true).scenario.contentHash
			recordValueInTerminal()
			expect(ledgerShow(PLAN, true).scenario.contentHash).toBe(before)
			const { status, answer } = await readBreakdown({ plan: PLAN, yearStart: 1, year: 2030 })
			expect(status).toBe(200)
			expect(answer).toEqual({
				ok: false,
				error: {
					code: "breakdown_of_another_plan",
					exitCode: 1,
					message: "The plan changed since these figures were read. Reload the Dashboard.",
				},
			})
		},
		SLOW_MS,
	)

	test(
		"answers breakdown_of_another_plan after the plan's scenario changed",
		async () => {
			const before = ledgerShow(PLAN, true).scenario.contentHash
			changePlanInTerminal()
			expect(ledgerShow(PLAN, true).scenario.contentHash).not.toBe(before)
			const { status, answer } = await readBreakdown({ plan: PLAN, yearStart: 1, year: 2030 })
			expect(status).toBe(200)
			expect(answer).toEqual({
				ok: false,
				error: {
					code: "breakdown_of_another_plan",
					exitCode: 1,
					message: "The plan changed since these figures were read. Reload the Dashboard.",
				},
			})
		},
		SLOW_MS,
	)
})

afterEach(settle, SLOW_MS)
afterAll(disposeEditor)
