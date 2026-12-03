// The refusals of one month's P&L read, in order, before any `traj` runs: a fake Snapshot and a binary that
// cannot start. The guards it shares with POST /edit are checked too (web ADR 0033).
import { afterAll, afterEach, describe, expect, test } from "bun:test"
import type { Snapshot } from "../src/lib/contract"
import { EDIT_TOKEN_HEADER } from "../src/lib/edit/guard"
import type { PlanParams } from "../src/lib/snapshot"
import { pnlMonthAnswer, pnlMonthRead } from "../src/lib/snapshot/pnl-month"
import { disposeEditor, SLOW_MS, setupEditor } from "./edit-fixture.test-support"
import { editRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import { settle } from "./editor-running.test-support"
import { createEditor } from "./serve-edit"
import { answerPnlMonth } from "./serve-pnl-month"

const REQUEST = { month: "2025-06" }
const TRAJ = { binary: "/nonexistent/traj" }
const PARAMS_HERE: PlanParams = { ...PARAMS, scenarios: [], carryIn: false }

/** The parts of a Snapshot a P&L month answer reads. */
function held(params: PlanParams & { historyDates?: string[] } = PARAMS_HERE): Snapshot {
	const historyDates = params.historyDates ?? ["2025-06-30", "2026-10-31"]
	return { params: { ...params, historyDates } } as unknown as Snapshot
}

/** One answer, at its status, parsed as the page parses it. */
async function answer(request = REQUEST, params = PARAMS_HERE, snapshot: Snapshot | null = held()) {
	const response = await answerPnlMonth(request, params, snapshot, TRAJ, [])
	return { status: response.status, answer: pnlMonthAnswer.parse(await response.json()) }
}

/** The status and code of a refusal. */
async function refused(response: Response): Promise<{ status: number; code: string }> {
	const body = (await response.json()) as { ok: false; error: { code: string } }
	expect(body.ok).toBe(false)
	return { status: response.status, code: body.error.code }
}

describe("the refusals of a P&L month read, before any run", () => {
	test("a Dashboard with no Snapshot yet", async () => {
		const { status, answer: body } = await answer(REQUEST, PARAMS_HERE, null)
		expect(status).toBe(409)
		expect(body).toEqual({
			ok: false,
			error: {
				code: "not_ready",
				exitCode: 1,
				message: "The Dashboard has no Snapshot yet.",
			},
		})
	})

	test("an As-of that moved on", async () => {
		const { status, answer: body } = await answer(REQUEST, { ...PARAMS_HERE, asOf: "2026-11-30" })
		expect(status).toBe(409)
		expect(body).toEqual({
			ok: false,
			error: {
				code: "pnl_month_params_changed",
				exitCode: 1,
				message:
					"The Dashboard now reads with another As-of than these figures. Reload the Dashboard.",
			},
		})
	})

	test("a month before the first history month or after the As-of", async () => {
		for (const month of ["2025-05", "2026-11"]) {
			const { status, answer: body } = await answer({ month })
			expect(status).toBe(400)
			expect(body).toEqual({
				ok: false,
				error: {
					code: "invalid_pnl_month",
					exitCode: 1,
					message: "P&L months run from 2025-06 to 2026-10.",
				},
			})
		}
	})

	test("with no history, only the As-of month is in range", async () => {
		const noHistory = held({ ...PARAMS_HERE, historyDates: [] })
		expect((await answer(REQUEST, PARAMS_HERE, noHistory)).status).toBe(400)
		const asOf = await answer({ month: "2026-10" }, PARAMS_HERE, noHistory)
		expect(asOf.status).toBe(200)
	})

	test("the edge months reach openretire with the derived argv", async () => {
		for (const [month, asOf] of [
			["2025-06", "2025-06-30"],
			["2026-10", "2026-10-31"],
		] as const) {
			const { status, answer: body } = await answer({ month })
			expect(status).toBe(200)
			expect(body).toMatchObject({
				ok: true,
				pnl: { ok: false, error: { code: "traj_unavailable" } },
			})
			if (!body.ok) continue
			expect(body.pnl.argv).toEqual(pnlMonthRead(PARAMS.asOf, month))
			expect(body.pnl.argv).toContain(asOf)
		}
	})

	test("a moved As-of is refused before the month", async () => {
		const r = await answer({ month: "2025-05" }, { ...PARAMS_HERE, asOf: "2026-11-30" })
		expect(r.answer).toMatchObject({ error: { code: "pnl_month_params_changed" } })
	})
})

describe("the guards of a P&L month reread", () => {
	test("refuses a bad token before the Snapshot is ready", async () => {
		const editor = createEditor({
			traj: TRAJ,
			cliVersion: "0.0.0",
			params: PARAMS_HERE,
			records: [],
			token: TOKEN,
		})
		const response = await editor.reread(
			editRequest({ [EDIT_TOKEN_HEADER]: "wrong" }, JSON.stringify({ pnlMonth: REQUEST })),
			PORT,
		)
		expect(await refused(response)).toEqual({ status: 403, code: "bad_token" })
	})

	test(
		"refuses a second read with 409 while another runs",
		async () => {
			const editor = await setupEditor()
			const body = JSON.stringify({ pnlMonth: { month: "2026-10" } })
			const first = editor.reread(editRequest({}, body), PORT)
			const second = await editor.reread(editRequest({}, body), PORT)
			expect(await refused(second)).toEqual({ status: 409, code: "edit_running" })
			expect((await first).status).toBe(200)
		},
		SLOW_MS,
	)
})

afterEach(settle, SLOW_MS)
afterAll(disposeEditor)
