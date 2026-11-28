// The refusals of one Reporting-year read, in order, before any traj runs: a fake Snapshot and a binary that cannot
// start. The guards it shares with POST /edit are checked too (web ADR 0036, §3).
import { afterAll, afterEach, describe, expect, test } from "bun:test"
import type { Snapshot } from "../src/lib/contract"
import { EDIT_TOKEN_HEADER } from "../src/lib/edit/guard"
import type { PlanParams } from "../src/lib/snapshot"
import { breakdownAnswer } from "../src/lib/snapshot/breakdown"
import { disposeEditor, SLOW_MS, setupEditor } from "./edit-fixture.test-support"
import { editRequest, PARAMS, PORT, TOKEN } from "./edit-request.test-support"
import { settle } from "./editor-running.test-support"
import { answerBreakdown } from "./serve-breakdown"
import { createEditor } from "./serve-edit"

const PLAN = "base"
const REQUEST = { plan: PLAN, yearStart: 1, year: 2030 }
const TRAJ = { binary: "/nonexistent/traj" }
const PARAMS_HERE: PlanParams = { ...PARAMS, scenarios: [PLAN], carryIn: true }

/** A held projection read: the Carry-in in its argv and the run a fresh read is compared with. */
function projection(carry = true, ok = true) {
	return {
		argv: [
			"projection",
			"run",
			`--scenario=${PLAN}`,
			...(carry ? ["--carry-in", "-"] : []),
			"--json",
		],
		ok,
		...(ok
			? {
					data: {
						scenario: { effectiveContentHash: "jcs1:sha256:held" },
						asOf: PARAMS.asOf,
						horizon: PARAMS.horizon,
					},
				}
			: { error: { code: "internal", exitCode: 1, message: "no" } }),
	}
}

/** The parts of a Snapshot a breakdown answer reads. */
function held(read: unknown = projection(), params = PARAMS_HERE): Snapshot {
	return {
		params,
		reads: { projections: read === null ? {} : { [PLAN]: read } },
	} as unknown as Snapshot
}

/** One answer, at its status, parsed as the page parses it. */
async function answer(request = REQUEST, params = PARAMS_HERE, snapshot: Snapshot | null = held()) {
	const response = await answerBreakdown(request, params, snapshot, TRAJ, [])
	return { status: response.status, answer: breakdownAnswer.parse(await response.json()) }
}

/** The status and code of a refusal. */
async function refused(response: Response): Promise<{ status: number; code: string }> {
	const body = (await response.json()) as { ok: false; error: { code: string } }
	expect(body.ok).toBe(false)
	return { status: response.status, code: body.error.code }
}

describe("the refusals of a breakdown read, before any run", () => {
	test("a Dashboard with no Snapshot yet", async () => {
		expect(await answer(REQUEST, PARAMS_HERE, null)).toEqual({
			status: 409,
			answer: {
				ok: false,
				error: {
					code: "not_ready",
					exitCode: 1,
					message: "The Dashboard has no Snapshot yet.",
				},
			},
		})
	})

	test("a plan the Snapshot does not hold", async () => {
		const { status, answer: body } = await answer({ ...REQUEST, plan: "nope" })
		expect(status).toBe(400)
		expect(body).toEqual({
			ok: false,
			error: {
				code: "unknown_plan",
				exitCode: 1,
				message: "The Snapshot holds no plan named nope.",
			},
		})
	})

	test("a missing or failed projection read", async () => {
		for (const read of [null, projection(true, false)]) {
			const { status, answer: body } = await answer(REQUEST, PARAMS_HERE, held(read))
			expect(status).toBe(409)
			expect(body).toEqual({
				ok: false,
				error: {
					code: "no_projection_read",
					exitCode: 1,
					message: "The Snapshot holds no projection for base. Reload the Dashboard.",
				},
			})
		}
	})

	test("dates or Carry-in that moved on, in either direction", async () => {
		const message =
			"The Dashboard now reads with other dates or Carry-in than these figures. Reload the Dashboard."
		const changes = [{ asOf: "2026-11-30" }, { horizon: "2061-12-31" }, { carryIn: false }]
		for (const change of changes) {
			const { status, answer: body } = await answer(REQUEST, { ...PARAMS_HERE, ...change })
			expect(status).toBe(409)
			expect(body).toEqual({
				ok: false,
				error: { code: "breakdown_params_changed", exitCode: 1, message },
			})
		}
		const reverse = await answer(REQUEST, PARAMS_HERE, held(projection(false)))
		expect(reverse.status).toBe(409)
		expect(reverse.answer).toEqual({
			ok: false,
			error: { code: "breakdown_params_changed", exitCode: 1, message },
		})
	})

	test("a year outside the Snapshot's Reporting years", async () => {
		const { status, answer: body } = await answer({ ...REQUEST, year: 2020 })
		expect(status).toBe(400)
		expect(body).toEqual({
			ok: false,
			error: {
				code: "invalid_breakdown_year",
				exitCode: 1,
				message: "Reporting years run from 2026 to 2060.",
			},
		})
	})
})

describe("the guards of a breakdown reread", () => {
	test("refuses a bad token before the Snapshot is ready", async () => {
		const editor = createEditor({
			traj: TRAJ,
			cliVersion: "0.0.0",
			params: PARAMS_HERE,
			records: [],
			token: TOKEN,
		})
		const body = JSON.stringify({ breakdown: REQUEST })
		const response = await editor.reread(editRequest({ [EDIT_TOKEN_HEADER]: "wrong" }, body), PORT)
		expect(await refused(response)).toEqual({ status: 403, code: "bad_token" })
	})

	test(
		"refuses a second read with 409 while another runs",
		async () => {
			const editor = await setupEditor()
			const body = JSON.stringify({ breakdown: REQUEST })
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
