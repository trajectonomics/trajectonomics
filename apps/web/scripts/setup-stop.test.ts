// Step Stop against the real openretire (design PR 12): the default is the CLI's own FI age, Next writes the stop-work
// Milestone and its anchor, the figures Your life draws are the CLI's, and FI does not move with the stop age.
import { afterAll, describe, expect, test } from "bun:test"
import type { Fi } from "../src/lib/contract"
import { coupleBody } from "../src/lib/edit/setup-couple-fixtures.test-support"
import { type SetupEdit, setupEditSchema } from "../src/lib/edit/setup-edit"
import { formatMonth } from "../src/lib/format/date"
import { setupAnswersOf } from "../src/lib/view/start/answers"
import { lifeModel } from "../src/lib/view/start/life"
import { stepDone } from "../src/lib/view/start/setup"
import { fiStopAge } from "../src/lib/view/start/stop"
import { stopModel } from "../src/lib/view/start/stop-model"
import { SLOW_MS } from "./edit-fixture.test-support"
import {
	type Answer,
	AS_OF,
	disposeLedgers,
	hashesOf,
	openLedger,
	planOf,
	save,
	show,
	traj,
} from "./setup-ledger.test-support"
import { stopDate } from "./setup-retry.test-support"

/** The horizon the Stop reads use: one `fi` accepts, past every life end the couple states. */
const HORIZON = "2093-06-30"

/** A horizon shorter than the last adult's life end, so the page may say only "at least". */
const SHORT_HORIZON = "2056-12-31"

/** Step You's save: the fixture's couple, and no Account owner or stop age yet. */
const STEP_YOU = setupEditSchema.parse(coupleBody({ accountOwners: [], stopAge: null }))

/** The saved body with the stop age a save states. */
function withStop(body: SetupEdit, stopAge: number): SetupEdit {
	return setupEditSchema.parse({ ...body, stopAge })
}

/** The answer's own Snapshot, or a throw naming the refusal. */
function snapshotOf(answer: Answer) {
	if (!answer.ok) throw new Error(answer.error.message)
	return answer.snapshot
}

/** The CLI's `fi` answer, parsed. */
async function cliFi(): Promise<Fi["fi"]> {
	const text = await traj([
		"fi",
		"--scenario=My plan",
		"--as-of",
		AS_OF,
		"--horizon",
		HORIZON,
		"--json",
	])
	return (JSON.parse(text) as Fi).fi
}

/** The CLI's `projection run`, parsed. */
async function cliRun(horizon: string = HORIZON): Promise<{
	runsOut: { date: string; unmet: string } | null
	horizon: string
}> {
	const text = await traj([
		"projection",
		"run",
		"--scenario=My plan",
		"--as-of",
		AS_OF,
		"--horizon",
		horizon,
		"--json",
	])
	return JSON.parse(text) as { runsOut: { date: string; unmet: string } | null; horizon: string }
}

afterAll(disposeLedgers)

describe("a Stop save on a real ledger", () => {
	test(
		"defaults to the CLI's own FI age, and Next writes the stop-work Milestone",
		async () => {
			const editor = await openLedger(HORIZON)
			const you = await save(editor, STEP_YOU)
			const saved = setupAnswersOf(snapshotOf(you))
			const fi = await cliFi()
			const model = stopModel(saved, snapshotOf(you), null)
			expect(model.selected).toBe(fiStopAge(fi, "2003-06"))
			expect(model.selected).toBe(33)

			const answer = await save(editor, withStop(saved, model.selected ?? 60))
			const shown = await show()
			expect(shown.household?.anchors).toContainEqual({
				path: "milestones.stop-work.criteria.age.on",
				person: "me",
				age: 33,
			})
			expect(stopDate(shown)).toBe("2036-06-30")
			expect(stepDone("stop", snapshotOf(answer), planOf(answer))).toBe(true)
		},
		SLOW_MS,
	)

	test(
		"draws the CLI's stop mark and run-out, and FI does not move with the stop age",
		async () => {
			const editor = await openLedger(HORIZON)
			const you = await save(editor, STEP_YOU)
			const saved = setupAnswersOf(snapshotOf(you))
			const before = await cliFi()
			const answer = await save(editor, withStop(saved, 33))
			const on = stopDate(await show())
			if (on === undefined) throw new Error("the Milestone's date was not written")
			const run = await cliRun()
			const snapshot = snapshotOf(answer)
			const model = lifeModel(snapshot, setupAnswersOf(snapshot))
			expect(model.timeline.stopMark?.label).toBe(`Stop at 33 · ${formatMonth(on)}`)
			expect(model.timeline.sentence).toBe(
				run.runsOut === null
					? "Your money lasts to 2093."
					: `Runs out in ${formatMonth(run.runsOut.date)}. A later stop age is the next thing to try.`,
			)
			const after = await cliFi()
			expect(after).toEqual(before)
		},
		SLOW_MS,
	)

	test(
		"says the money lasts at least to a horizon shorter than the last life end",
		async () => {
			const editor = await openLedger(SHORT_HORIZON)
			const you = await save(editor, STEP_YOU)
			const saved = setupAnswersOf(snapshotOf(you))
			const answer = await save(editor, withStop(saved, 33))
			const run = await cliRun(SHORT_HORIZON)
			const snapshot = snapshotOf(answer)
			const model = lifeModel(snapshot, setupAnswersOf(snapshot))
			console.log(
				`projection: horizon ${run.horizon}, runsOut ${
					run.runsOut === null ? "null" : run.runsOut.date
				}; the page says "${model.timeline.sentence}"`,
			)
			expect(run.runsOut).toBeNull()
			expect(run.horizon).toBe(SHORT_HORIZON)
			expect(model.timeline.sentence).toBe("Your money lasts at least to 2056.")
			const holder = model.timeline.lanes[0]!
			expect(holder.segments.map((segment) => segment.kind)).toEqual([
				"work",
				"free-solid",
				"free-open",
			])
			const solid = holder.segments[1]!
			const open = holder.segments[2]!
			expect(Math.abs(solid.left + solid.width - open.left)).toBeLessThanOrEqual(0.2)
			expect(open.left).toBeLessThan(holder.end)
		},
		SLOW_MS,
	)

	test(
		"an unchanged re-save keeps both hashes",
		async () => {
			const editor = await openLedger(HORIZON)
			const you = await save(editor, STEP_YOU)
			const saved = setupAnswersOf(snapshotOf(you))
			const first = await save(editor, withStop(saved, 33))
			const again = setupAnswersOf(snapshotOf(first))
			const second = await save(editor, setupEditSchema.parse({ ...again, stopAge: 33 }))
			expect(hashesOf(planOf(second))).toEqual(hashesOf(planOf(first)))
		},
		SLOW_MS,
	)
})
