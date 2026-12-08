import type { Database } from "bun:sqlite"
import {
	canonicalize,
	compareUtf8,
	type JsonObject,
	type JsonValue,
} from "@trajectonomics/sync-core"
import type { EngineState } from "../engine"
import type { StoredRecord, SyncMeta } from "../store/tables"
import { readState, writeState } from "../store/tables"
import {
	appendLog as appendLogRow,
	writeEnvelope,
	writePending,
	writeSeqs,
} from "../store/tables-queue"
import type { WireEnvelope } from "../wire-schemas"
import { pendingRows, writeRecordRows } from "./persist-rows"

/** What a write adds to the engine's state: the values it settled, the review codes it set, the envelopes it accepted and the entries' envelopes. */
export type Extra = {
	/** `applied` values to set, by record key; the others keep theirs. */
	readonly applied?: ReadonlyMap<string, JsonObject>
	/** Review codes to set (null clears them), by record key; the others keep theirs. */
	readonly review?: ReadonlyMap<string, string[] | null>
	/** Envelopes this write accepted for this account, sealed as base64url text (sync_envelope). */
	readonly accepted?: readonly { readonly epoch: number; readonly sealed: string }[]
	/** The wire envelopes of each entry this device wrote, by the entry's number (sync_log). */
	readonly logEnvelopes?: ReadonlyMap<number, readonly WireEnvelope[]>
	/** The last device comparison; undefined keeps the stored one. */
	readonly comparison?: JsonObject | null
}

/** What the tables held when they were loaded: the stored records, how many log rows there were, and the sync state's rev. */
export type Previous = {
	readonly stored: ReadonlyMap<string, StoredRecord>
	readonly logCount: number
	readonly rev: number
}

/**
 * Writes the engine's state into the sync tables (ADR-0095 §3). It runs inside the caller's transaction and
 * never mid-push: a push in flight holds a batch the relay has not answered, so writing then would lose it.
 */
export function persistEngine(
	db: Database,
	state: EngineState,
	previous: Previous,
	extra: Extra,
): void {
	if (state.batch !== undefined) throw new Error("persistEngine: a push is in flight")
	writeRecordRows(db, state, previous.stored, extra)
	db.run("DELETE FROM sync_seq")
	writeSeqs(db, state.relaySeqs)
	writePending(db, pendingRows(state))
	for (const entry of state.entries.slice(previous.logCount)) {
		appendLogRow(db, {
			n: entry.n,
			entry: canonicalize(entry as unknown as JsonObject),
			envelopes: envelopesText(extra.logEnvelopes?.get(entry.n)),
		})
	}
	for (const envelope of extra.accepted ?? []) {
		writeEnvelope(db, envelope.epoch, envelope.sealed)
	}
	writeState(db, { spaceId: state.spaceId, meta: metaOf(db, state, extra, previous.rev + 1) })
}

function envelopesText(list: readonly WireEnvelope[] | undefined): string | null {
	return list === undefined ? null : canonicalize(list as unknown as JsonValue)
}

function metaOf(db: Database, state: EngineState, extra: Extra, rev: number): SyncMeta {
	const previous = readState(db)?.meta
	return {
		rev,
		generation: state.generation,
		highestSeq: state.highestSeq,
		log: { n: state.remembered.n, head: state.remembered.head },
		firstPull: state.firstPull,
		clock: state.clock,
		bundleVersion: state.bundle?.lastSeenVersion ?? null,
		lastAppliedSeq: state.lastAppliedSeq,
		cleanSincePush: state.cleanSincePush,
		comparison: extra.comparison === undefined ? (previous?.comparison ?? null) : extra.comparison,
		gone: previous?.gone ?? null,
		me: state.me,
		deviceId: state.deviceId ?? null,
		knownHeads: [...state.knownHeads],
		logState: state.logState as unknown as JsonObject,
		sync: state.sync as unknown as JsonObject[],
		restore: state.restore === undefined ? null : [...state.restore].sort(compareUtf8),
	}
}
