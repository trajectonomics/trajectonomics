import {
	ed25519PublicKey,
	fromHex,
	type Identity,
	type JsonValue,
	toHex,
	x25519PublicKey,
} from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import type { KeysFile } from "../keys/keys-file"
import { readRecords, type StoredRecord } from "../store/tables-records"
import { feed, newFeed } from "./feed"
import { loadSpace } from "./load"
import { isGone } from "./record-values"
import { saveEngine } from "./save"
import { depsOf, type Session } from "./session"

/** The identity this device signs and seals with, rebuilt from the keys file (ADR-0095 §2). */
export function identityOf(keys: KeysFile): Identity {
	const x25519Private = fromHex(keys.x25519Private)
	const ed25519Seed = fromHex(keys.ed25519Seed)
	return {
		x25519Private,
		x25519Public: x25519PublicKey(x25519Private),
		ed25519Seed,
		ed25519Public: ed25519PublicKey(ed25519Seed),
	}
}

/** The account that writes this device's entries, and the seed of its identity key. */
export function authorOf(keys: KeysFile): {
	readonly accountId: string
	readonly signingSeed: Uint8Array
} {
	return { accountId: keys.accountId, signingSeed: fromHex(keys.ed25519Seed) }
}

/** This account's public keys as the log and a join request name them, in lowercase hex. */
export function publicKeysHexOf(keys: KeysFile): {
	readonly x25519: string
	readonly ed25519: string
} {
	const identity = identityOf(keys)
	return { x25519: toHex(identity.x25519Public), ed25519: toHex(identity.ed25519Public) }
}

/** A sharing record of one space, unless it is absent or a tombstone. */
export function liveRecord(
	db: Session["db"],
	spaceId: string,
	type: string,
	id: string,
): StoredRecord | undefined {
	const found = readRecords(db, spaceId).find((record) => record.type === type && record.id === id)
	return found === undefined || isGone(found) ? undefined : found
}

/** One local write to a record of a space: a field and its value. The next push sends it (ADR 0010, decision 6). */
export type Edit = {
	readonly type: string
	readonly id: string
	readonly field: string
	readonly value: JsonValue
}

/**
 * Writes sharing records into one space's engine, then saves it. Nothing reaches the relay here: the records are dirty,
 * and the next push sends them. The space's ledger rows are not touched, because a sync.* record never maps to one.
 */
export async function editSpace(
	session: Session,
	spaceId: string,
	edits: readonly Edit[],
): Promise<AppError | undefined> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const f = newFeed(loaded.state, depsOf(session))
	for (const edit of edits) {
		await feed(f, {
			client: "edit",
			type: edit.type,
			id: edit.id,
			field: edit.field,
			value: edit.value,
			atMs: session.now(),
		})
	}
	return saveEngine(session.db, f.state, loaded, {})
}

/** Marks a sharing record as gone: its `deleted` field is set, and the next push sends the tombstone (ADR 0010, decision 6). */
export function tombstone(type: string, id: string): Edit {
	return { type, id, field: "deleted", value: true }
}
