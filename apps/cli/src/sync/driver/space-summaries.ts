import { type JsonValue, memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readSpace, syncEnabled } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { pullCycle } from "./cycle"
import { loadSpace } from "./load"
import { SUMMARY_TYPES } from "./plan-summary"
import { pushLeaf } from "./push"
import { fieldOf, isGone } from "./record-values"
import { depsOf, type Session } from "./session"
import { type Edit, editSpace, liveRecord, tombstone } from "./shared"

/** What `sync space summaries` asks for: the space, the types named, and whether `--none` was given. */
export type SpaceSummariesInput = {
	readonly spaceId: string
	readonly summaries: readonly string[]
	readonly none: boolean
}

/** What `sync space summaries` did: the summaries now on, in `SUMMARY_TYPES` order, and the tombstones written. */
export type SpaceSummariesResult = {
	readonly spaceId: string
	readonly summaries: readonly string[]
	readonly deleted: number
}

/**
 * Sets which summary types a summary space shares (ADR-0095 §12, decision D15). Only the owner may:
 * held, summary kind and owner are checked first; then a pull, one edit (the new list when it differs,
 * and a tombstone for each live record of a type switched off), and a push, whose plan-summary duty
 * writes the plan summary when it was switched on.
 */
export async function setSpaceSummaries(
	session: Session,
	input: SpaceSummariesInput,
): Promise<SpaceSummariesResult | AppError> {
	const wanted = choiceOf(input)
	if (isAppError(wanted)) return wanted
	const checked = await preflight(session, input.spaceId)
	if (isAppError(checked)) return checked
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	const edits = editsOf(session, input.spaceId, wanted)
	if (edits.length > 0) {
		const written = await editSpace(session, input.spaceId, edits)
		if (isAppError(written)) return written
	}
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	return { spaceId: input.spaceId, summaries: wanted, deleted: tombstonesOf(edits) }
}

/** The named types in `SUMMARY_TYPES` order, or the `invalid_input` for a bare, doubled or repeated choice. */
function choiceOf(input: SpaceSummariesInput): readonly string[] | AppError {
	if (input.none && input.summaries.length > 0) {
		return fail("invalid_input", {
			path: "summary",
			message: "Give --summary or --none, not both.",
		})
	}
	if (!input.none && input.summaries.length === 0) {
		return fail("invalid_input", {
			path: "summary",
			message: "Give --summary with a type, or --none to switch every summary off.",
		})
	}
	if (new Set(input.summaries).size !== input.summaries.length) {
		return fail("invalid_input", {
			path: "summary",
			message: "Each summary type may be named once.",
		})
	}
	return SUMMARY_TYPES.filter((type) => input.summaries.includes(type))
}

async function preflight(session: Session, spaceId: string): Promise<undefined | AppError> {
	if (!syncEnabled(session.db)) return fail("sync_not_set_up")
	const row = readSpace(session.db, spaceId)
	if (row === null) return fail("sync_no_such_space")
	if (row.kind !== "summary") return fail("sync_not_a_summary_space")
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (memberOf(loaded.state.logState, session.keys.accountId)?.role !== "owner") {
		return fail("sync_not_allowed")
	}
	return undefined
}

/** The one edit: the new list when it differs, and a tombstone per live record of a type now off. */
function editsOf(session: Session, spaceId: string, wanted: readonly string[]): Edit[] {
	const edits: Edit[] = []
	const held = fieldOf(liveRecord(session.db, spaceId, "sync.space", "space"), "summaries")
	const current = Array.isArray(held) ? held.filter((item) => typeof item === "string") : []
	if (!sameTypes(current, wanted)) {
		const list: JsonValue = [...wanted]
		edits.push({ type: "sync.space", id: "space", field: "summaries", value: list })
	}
	for (const record of readRecords(session.db, spaceId)) {
		if (isGone(record) || !SUMMARY_TYPES.includes(record.type) || wanted.includes(record.type)) {
			continue
		}
		edits.push(tombstone(record.type, record.id))
	}
	return edits
}

function sameTypes(left: readonly string[], right: readonly string[]): boolean {
	return left.length === right.length && left.every((type) => right.includes(type))
}

function tombstonesOf(edits: readonly Edit[]): number {
	return edits.filter((edit) => edit.field === "deleted").length
}
