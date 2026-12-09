import { type LocalEdits, localEdits } from "../store/local-edits"
import { readRecords } from "../store/tables-records"
import { type Feed, feed, newFeed } from "./feed"
import type { Loaded } from "./load"
import type { Accepted } from "./log-step"
import { type DepartedSpace, depsOf, type Session } from "./session"

/** One space's working parts for an attempt: its feed, and the results its steps fill in. */
export type Part = {
	readonly loaded: Loaded
	readonly feed: Feed
	readonly before: LocalEdits
	accepted: Accepted[]
	pulled: number
	departed: DepartedSpace["reason"] | undefined
}

/** The local edits of a space that is not the ledger's: none, because only the ledger's rows are compared (ADR-0095 §5). */
const NO_EDITS: LocalEdits = { edits: [], applied: new Map() }

/** A space's part for an attempt: its feed, and the local edits its comparison found (the ledger's space only). */
export function partOf(session: Session, loaded: Loaded): Part {
	return {
		loaded,
		feed: newFeed(loaded.state, depsOf(session)),
		before: loaded.ledger
			? localEdits(session.db, readRecords(session.db, loaded.state.spaceId))
			: NO_EDITS,
		accepted: [],
		pulled: 0,
		departed: undefined,
	}
}

/** Feeds each local edit to a space's engine (ADR-0095 §5). */
export async function feedEdits(f: Feed, edits: LocalEdits): Promise<void> {
	for (const edit of edits.edits) {
		await feed(f, {
			client: "edit",
			type: edit.type,
			id: edit.id,
			field: edit.field,
			value: edit.value,
			atMs: edit.atMs,
		})
	}
}
