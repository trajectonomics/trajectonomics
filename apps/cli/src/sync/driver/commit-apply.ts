import {
	canonicalize,
	type JsonObject,
	type JsonValue,
	type RecordState,
} from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { type ApplyResult, applyRecords } from "../store/apply"
import { syncContext } from "../store/context"
import type { LocalEdits } from "../store/local-edits"
import type { Attempt, SpaceAttempt } from "./attempt"
import { appliedOf, type Comparison, reviewOf } from "./commit-summary"
import { type Feed, feed } from "./feed"
import type { Extra } from "./persist"
import { type Session, storeClockOf } from "./session"

/** What one space's write applies: the ledger's space applies its changes to the ledger's rows, and no other space writes any (ADR-0095 §6). */
export async function resultOf(
	session: Session,
	space: SpaceAttempt,
): Promise<ApplyResult | AppError> {
	return space.loaded.ledger ? applyLedger(session, space) : emptyResult()
}

/**
 * Applies the ledger's changed records to the ledger's rows (ADR-0095 §6), then feeds the follow-ups the apply owes its
 * records (a scenario that lost the main plan). A failure outside a record's own checks is returned, and nothing is written.
 */
async function applyLedger(session: Session, space: SpaceAttempt): Promise<ApplyResult | AppError> {
	const result = applyRecords(
		syncContext(session.db, storeClockOf(session)),
		space.loaded.state.spaceId,
		recordsOf(space.feed),
	)
	if (isAppError(result)) return result
	for (const edit of result.followUps) {
		await feed(space.feed, {
			client: "edit",
			type: edit.type,
			id: edit.id,
			field: edit.field,
			value: edit.value,
			atMs: session.now(),
		})
	}
	return result
}

/** The result of a space that writes no ledger rows: nothing applied, and nothing kept for review. */
export function emptyResult(): ApplyResult {
	return { written: [], applied: new Map(), review: new Map(), followUps: [] }
}

/** What one space's write persists: for the ledger, the values its apply settled and the review codes it set. */
export function extraOf(
	attempt: Attempt,
	space: SpaceAttempt,
	result: ApplyResult,
	comparison: Comparison | undefined,
): Extra {
	return {
		...(space.loaded.ledger
			? { applied: appliedOf(attempt, space, result), review: reviewOf(result) }
			: {}),
		accepted: space.accepted,
		...(comparison === undefined ? {} : { comparison: comparison as unknown as JsonObject }),
	}
}

/** The records a write applies: every changed one, as the engine holds it now. */
function recordsOf(f: Feed): RecordState[] {
	return [...f.changed.keys()].flatMap((key) => {
		const record = f.state.records.get(key)
		return record === undefined ? [] : [record]
	})
}

/** Whether two sets of local edits hold the same edits, in any order (ADR-0095 §5). */
export function sameEdits(now: LocalEdits, before: LocalEdits): boolean {
	return editTexts(now) === editTexts(before)
}

function editTexts(edits: LocalEdits): string {
	return edits.edits
		.map((edit) => canonicalize(edit as unknown as JsonValue))
		.sort()
		.join("\n")
}
