// What a save-setup's own real writes left, and whether a re-read shows exactly that, so a refusal may keep the
// answers it sent without overwriting another writer (web ADR 0053).
import { z } from "zod"
import type { Snapshot } from "../src/lib/contract"
import { SETUP_PLAN_NAME } from "../src/lib/view/start/setup"
import { sameJson, withoutEnds } from "./serve-setup-same"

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
	/** The plan's id: the seed's on an update, the created one on a create. A delete and re-create moves it. */
	readonly id: string | null
	/** Whether a real write's answer did not continue the version chain, so no retry may trust this state. */
	readonly broken: boolean
}

/** Where the chain starts: the stored plan's version and id from the save's ledger read, or nulls on a create. */
export interface ChainSeed {
	readonly version: number | null
	readonly id: string | null
}

const answerScenario = z.looseObject({ scenario: z.unknown(), status: z.string().optional() })

const writtenScenario = z.looseObject({
	contentHash: z.string().optional(),
	household: z.record(z.string(), z.unknown()).nullable().optional(),
	version: z.number().int().optional(),
	id: z.string().optional(),
})

/** The version a real write's answer must state: the previous one on `unchanged`, else the previous plus one. */
function chained(previous: number | null, status: string, version: number): number | null {
	if (status === "created") return previous === null ? version : null
	if (previous === null) return null
	if (status === "unchanged") return version === previous ? previous : null
	return version === previous + 1 ? version : null
}

/** Whether an answer names a plan other than the one this save's writes started on. */
function otherPlan(held: string | null, named: string | undefined): boolean {
	return named !== undefined && held !== null && named !== held
}

/** Whether an answer breaks the chain: no version and not `unchanged`, or a version that does not continue it. */
function unchained(moved: number | undefined, status: string, version: number | null): boolean {
	return moved === undefined ? status !== "unchanged" : version === null
}

/** The chain's seed from the save's ledger read of the stored plan, or nulls when there is none (a create). */
export function seedOf(shown: { readonly version: number; readonly id: string } | null): ChainSeed {
	return { version: shown?.version ?? null, id: shown?.id ?? null }
}

/**
 * The state a write's answer leaves: its content hash, its household when the answer states one, and its version when
 * it continues the chain from `seed`. A write whose answer states no version (`scenario main` states a ref, and moves
 * the version when it marks) keeps the chain only when it states `unchanged`. An answer naming another plan id (the
 * plan was deleted and made again, whose version restarts at 1) breaks it.
 */
export function leftOf(left: SaveLeft | null, data: unknown, seed: ChainSeed): SaveLeft | null {
	const answer = answerScenario.safeParse(data)
	if (!answer.success) return left
	const scenario = writtenScenario.safeParse(answer.data.scenario)
	if (!scenario.success) return left
	const held = left ?? { contentHash: null, household: null, ...seed, broken: false }
	const moved = scenario.data.version
	const status = answer.data.status ?? ""
	const named = scenario.data.id
	const version =
		held.broken || moved === undefined ? held.version : chained(held.version, status, moved)
	return {
		contentHash: scenario.data.contentHash ?? held.contentHash,
		household: scenario.data.household === undefined ? held.household : scenario.data.household,
		version,
		id: held.id ?? named ?? null,
		broken: held.broken || otherPlan(held.id, named) || unchained(moved, status, version),
	}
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
		(left.id === null || plan.id === left.id) &&
		plan.contentHash === left.contentHash &&
		sameJson(withoutEnds(left.household), withoutEnds(plan.household))
	)
}
