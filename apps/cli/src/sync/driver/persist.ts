import type { Database } from "bun:sqlite"
import { canonicalize, type JsonObject, type JsonValue } from "@trajectonomics/sync-core"
import type { EngineState } from "../engine"
import { readSpace, type SpaceKind, writeDevice, writeSpace } from "../store/tables"
import {
	appendLog as appendLogRow,
	clearSeqs,
	writeEnvelope,
	writePending,
	writeSeqs,
} from "../store/tables-queue"
import type { StoredRecord } from "../store/tables-records"
import type { WireEnvelope } from "../wire-schemas"
import { deviceMetaOf, spaceMetaOf } from "./persist-meta"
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
	/** The kind of a space this write starts; undefined keeps the stored kind (ADR-0010, decision 6). */
	readonly kind?: SpaceKind
}

/** What the tables held when they were loaded: the stored records, how many log rows there were, and the space's rev. */
export type Previous = {
	readonly stored: ReadonlyMap<string, StoredRecord>
	readonly logCount: number
	readonly rev: number
}

/** The kind a space's row gets when it has none yet: the spaces a device creates or joins are personal ones (ADR-0010). */
const PERSONAL: SpaceKind = "personal"

/**
 * Writes one space's engine state into the sync tables (ADR-0095 §3): the space's records, relay seqs, held changes, log and
 * envelopes, its sync state row, and the device's fields. It runs inside the caller's transaction and never mid-push: a push
 * in flight holds a batch the relay has not answered, so writing then would lose it.
 */
export function persistEngine(
	db: Database,
	state: EngineState,
	previous: Previous,
	extra: Extra,
): void {
	if (state.batch !== undefined) throw new Error("persistEngine: a push is in flight")
	const spaceId = state.spaceId
	const stored = readSpace(db, spaceId)
	writeRecordRows(db, state, previous.stored, extra)
	clearSeqs(db, spaceId)
	writeSeqs(db, spaceId, state.relaySeqs)
	writePending(db, spaceId, pendingRows(state))
	for (const entry of state.entries.slice(previous.logCount)) {
		appendLogRow(db, spaceId, {
			n: entry.n,
			entry: canonicalize(entry as unknown as JsonObject),
			envelopes: envelopesText(extra.logEnvelopes?.get(entry.n)),
		})
	}
	for (const envelope of extra.accepted ?? []) {
		writeEnvelope(db, spaceId, envelope.epoch, envelope.sealed)
	}
	writeSpace(db, {
		spaceId,
		kind: extra.kind ?? stored?.kind ?? PERSONAL,
		meta: spaceMetaOf(state, stored?.meta ?? null, extra.comparison, previous.rev + 1),
	})
	writeDevice(db, deviceMetaOf(db, state))
}

export function envelopesText(list: readonly WireEnvelope[] | undefined): string | null {
	return list === undefined ? null : canonicalize(list as unknown as JsonValue)
}
