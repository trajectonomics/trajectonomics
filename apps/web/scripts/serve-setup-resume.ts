// What a save-setup's own real writes left, and whether a re-read shows exactly that, so a refusal may keep the
// answers it sent without overwriting another writer (web ADR 0053).
import { z } from "zod"
import type { Snapshot } from "../src/lib/contract"
import { SETUP_PLAN_NAME } from "../src/lib/view/start/setup"

/** What this save's own real writes left: the plan's content hash, and the household its last household write stored. */
export interface SaveLeft {
	readonly contentHash: string | null
	readonly household: unknown
}

const answerScenario = z.looseObject({ scenario: z.unknown() })

const writtenScenario = z.looseObject({
	contentHash: z.string().optional(),
	household: z.record(z.string(), z.unknown()).nullable().optional(),
})

/** The state a write's answer leaves: its content hash, and its household when the answer states one. */
export function leftOf(left: SaveLeft | null, data: unknown): SaveLeft | null {
	const answer = answerScenario.safeParse(data)
	if (!answer.success) return left
	const scenario = writtenScenario.safeParse(answer.data.scenario)
	if (!scenario.success) return left
	const held = left ?? { contentHash: null, household: null }
	return {
		contentHash: scenario.data.contentHash ?? held.contentHash,
		household: scenario.data.household === undefined ? held.household : scenario.data.household,
	}
}

/** A household without the `lifeEnds` a read states and a write does not store, so a write's own answer compares. */
function withoutEnds(household: unknown): unknown {
	if (typeof household !== "object" || household === null) return household
	const { lifeEnds: _lifeEnds, ...rest } = household as Record<string, unknown>
	return rest
}

/** Whether two JSON values are equal by value, whatever their key order. */
function sameJson(left: unknown, right: unknown): boolean {
	if (left === right) return true
	if (typeof left !== "object" || typeof right !== "object" || left === null || right === null)
		return false
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((item, index) => sameJson(item, right[index]))
		)
	const one = left as Record<string, unknown>
	const two = right as Record<string, unknown>
	const keys = Object.keys(one)
	return (
		keys.length === Object.keys(two).length &&
		keys.every((key) => Object.hasOwn(two, key) && sameJson(one[key], two[key]))
	)
}

/** Whether a re-read Snapshot is exactly the state this save's own writes left; false when nothing was written. */
export function resumableAfter(snapshot: Snapshot, left: SaveLeft | null): boolean {
	if (left === null) return false
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	const plan = read?.ok === true ? read.data.scenario : null
	return (
		plan !== null &&
		plan.contentHash === left.contentHash &&
		sameJson(withoutEnds(left.household), withoutEnds(plan.household))
	)
}
