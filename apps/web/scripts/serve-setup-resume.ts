// What a save-setup's own real writes left, and whether a re-read shows exactly that, so a refusal may keep the
// answers it sent without overwriting another writer (web ADR 0053).
import { z } from "zod"
import type { Snapshot } from "../src/lib/contract"
import { SETUP_PLAN_NAME } from "../src/lib/view/start/setup"

/**
 * What this save's own real writes left: the plan's content hash and version, and the household its last household
 * write stored. `version` starts at the version the save's ledger read seeded, and every real write that states one
 * must continue it by one (`status: "unchanged"` stays); a write whose answer breaks that chain sets `broken`, and a
 * chain is never re-seeded, because another writer moving the plan between this save's writes is exactly what it
 * hides (web ADR 0053).
 */
export interface SaveLeft {
	readonly contentHash: string | null
	readonly household: unknown
	/** The plan's version after this save's own writes, or its seed before the first one; null on a create. */
	readonly version: number | null
	/** Whether a real write's answer did not continue the version chain, so no retry may trust this state. */
	readonly broken: boolean
}

const answerScenario = z.looseObject({ scenario: z.unknown(), status: z.string().optional() })

const writtenScenario = z.looseObject({
	contentHash: z.string().optional(),
	household: z.record(z.string(), z.unknown()).nullable().optional(),
	version: z.number().int().optional(),
})

/** The version a real write's answer must state: the previous one on `unchanged`, else the previous plus one. */
function chained(previous: number | null, status: string, version: number): number | null {
	if (status === "created") return previous === null ? version : null
	if (previous === null) return null
	if (status === "unchanged") return version === previous ? previous : null
	return version === previous + 1 ? version : null
}

/**
 * The state a write's answer leaves: its content hash, its household when the answer states one, and its version when
 * it continues the chain from `seed`. A write whose answer states no version (`scenario main` states a ref, and moves
 * the version when it marks) leaves the chain only when it states `unchanged`.
 */
export function leftOf(left: SaveLeft | null, data: unknown, seed: number | null): SaveLeft | null {
	const answer = answerScenario.safeParse(data)
	if (!answer.success) return left
	const scenario = writtenScenario.safeParse(answer.data.scenario)
	if (!scenario.success) return left
	const held = left ?? { contentHash: null, household: null, version: seed, broken: false }
	const moved = scenario.data.version
	const status = answer.data.status ?? ""
	const version =
		held.broken || moved === undefined ? held.version : chained(held.version, status, moved)
	return {
		contentHash: scenario.data.contentHash ?? held.contentHash,
		household: scenario.data.household === undefined ? held.household : scenario.data.household,
		version,
		broken: held.broken || (moved === undefined ? status !== "unchanged" : version === null),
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

/**
 * Whether a re-read Snapshot is exactly the state this save's own writes left; false when nothing was written, when
 * the version chain broke, or when the re-read's version, content hash or household is not the last one written. The
 * version is what catches another writer between this save's writes: both hashes can match again after it.
 */
export function resumableAfter(snapshot: Snapshot, left: SaveLeft | null): boolean {
	if (left === null || left.broken || left.version === null) return false
	const read = snapshot.reads.documents[SETUP_PLAN_NAME]
	const plan = read?.ok === true ? read.data.scenario : null
	return (
		plan !== null &&
		plan.version === left.version &&
		plan.contentHash === left.contentHash &&
		sameJson(withoutEnds(left.household), withoutEnds(plan.household))
	)
}
