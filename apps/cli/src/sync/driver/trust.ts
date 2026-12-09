import type { Database } from "bun:sqlite"
import {
	entryHash,
	equalBytes,
	fromBase64url,
	type JsonValue,
	type LogEntry,
} from "@trajectonomics/sync-core"
import type { KeysFile } from "../keys/keys-file"
import { readJoin } from "../store/joins"
import type { StoredRecord } from "../store/tables-records"
import { fieldOf } from "./record-values"
import { liveRecord, publicKeysHexOf } from "./shared"
import { personalSpaceOf } from "./spaces"

/** The account this device is, and its public keys as a log names them. */
export type Me = { readonly accountId: string; readonly x25519: string; readonly ed25519: string }

/** What a device knows of a space before it holds it: its genesis hash and the account that invited it (ADR-0010, decision 2). */
export type Expectation = { readonly genesis: Uint8Array; readonly inviter: string }

/** This device's own account, as a log's keys name it. */
export function meOf(keys: KeysFile): Me {
	return { accountId: keys.accountId, ...publicKeysHexOf(keys) }
}

/** The `sync.joined` record of a space the personal space holds, unless it is absent or a tombstone. */
export function joinedRecord(db: Database, spaceId: string): StoredRecord | undefined {
	const personal = personalSpaceOf(db)
	return personal === null ? undefined : liveRecord(db, personal, "sync.joined", spaceId)
}

/**
 * What the device expects a space to be: the genesis and inviter its `sync.joined` record names once confirmed, or the ones
 * its join request kept from the link (ADR-0010, decision 2). Undefined when it neither confirmed nor asked.
 */
export function expectationOf(db: Database, spaceId: string): Expectation | undefined {
	const joined = joinedRecord(db, spaceId)
	if (joined !== undefined) return expectationFields(joined)
	const join = readJoin(db, spaceId)
	if (join === null) return undefined
	const genesis = fromBase64url(join.genesis)
	return genesis === undefined ? undefined : { genesis, inviter: join.inviter }
}

function expectationFields(record: StoredRecord): Expectation | undefined {
	const genesis = fromBase64url(String(fieldOf(record, "genesis")))
	const inviter = fieldOf(record, "inviter")
	return genesis === undefined || typeof inviter !== "string" ? undefined : { genesis, inviter }
}

/**
 * Whether a log is the space an invite named (ADR-0010, decision 2): its first entry hashes to the expected genesis, and
 * either this account founded it, when the inviter is this account, or the inviter's `add` names this account and its keys.
 */
export function trustedAs(entries: readonly LogEntry[], me: Me, expect: Expectation): boolean {
	const first = entries[0]
	if (first === undefined || first.kind !== "genesis") return false
	if (!equalBytes(entryHash(first), expect.genesis)) return false
	if (expect.inviter === me.accountId) return first.author === me.accountId
	return addedBy(entries, me, expect.inviter)
}

/** Whether the latest `add` that names this account was written by `inviter`, with this account's keys (ADR 0004, decision 2). */
export function addedBy(entries: readonly LogEntry[], me: Me, inviter: string): boolean {
	const add = entries.findLast(
		(entry) => entry.kind === "add" && entry.body["account_id"] === me.accountId,
	)
	return add !== undefined && add.author === inviter && keysNamed(add.body["public_keys"], me)
}

/** Whether any `add` names this account at all: the inviter has admitted it (ADR 0004, decision 2). */
export function isAdmitted(entries: readonly LogEntry[], me: Me): boolean {
	return entries.some((entry) => entry.kind === "add" && entry.body["account_id"] === me.accountId)
}

function keysNamed(value: JsonValue | undefined, me: Me): boolean {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return false
	return value["x25519"] === me.x25519 && value["ed25519"] === me.ed25519
}

/** The kind a join confirmed in its `sync.joined` record, or undefined while none is confirmed (ADR 0010, decision 6). */
export function joinedKindOf(db: Database, spaceId: string): "household" | "summary" | undefined {
	const kind = fieldOf(joinedRecord(db, spaceId), "kind")
	return kind === "household" || kind === "summary" ? kind : undefined
}
