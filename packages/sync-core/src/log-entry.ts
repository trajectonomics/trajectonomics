import { concat, fromHex, toHex, utf8 } from "./bytes"
import { sign, verify } from "./ed25519"
import { canonicalize, type JsonObject } from "./jcs"
import { LABELS } from "./labels"
import type { Kind } from "./log-rules"
import { sha256 } from "./suite"

const HEX = /^[0-9a-f]*$/

/** A membership entry before its signature (ADR 0004, decision 2). Every byte is lowercase hex. */
export type UnsignedEntry = {
	readonly space_id: string
	readonly n: number
	readonly prev_hash: string
	readonly author: string
	readonly kind: Kind
	readonly body: JsonObject
	readonly epoch: number
	readonly key_commit?: string
	readonly envelopes_hash?: string
}

export type LogEntry = UnsignedEntry & { readonly signature: string }

/** The `prev_hash` of genesis: 32 zero bytes. */
export const GENESIS_PREV_HASH: string = "00".repeat(32)

/** The entry's fields without its signature. Optional fields appear only when set, so no undefined reaches JCS. */
export function unsignedOf(entry: UnsignedEntry): UnsignedEntry {
	return {
		space_id: entry.space_id,
		n: entry.n,
		prev_hash: entry.prev_hash,
		author: entry.author,
		kind: entry.kind,
		body: entry.body,
		epoch: entry.epoch,
		...(entry.key_commit === undefined ? {} : { key_commit: entry.key_commit }),
		...(entry.envelopes_hash === undefined ? {} : { envelopes_hash: entry.envelopes_hash }),
	}
}

/** The bytes a membership signature covers: the log label, then the JCS of the entry without its signature. */
export function entryMessage(entry: UnsignedEntry): Uint8Array {
	return concat(utf8(LABELS.log), utf8(canonicalize(unsignedOf(entry) as JsonObject)))
}

/** Signs an entry with its author's Ed25519 identity seed. */
export function signEntry(input: {
	readonly entry: UnsignedEntry
	readonly ed25519Seed: Uint8Array
}): LogEntry {
	const signature = sign({ seed: input.ed25519Seed, message: entryMessage(input.entry) })
	return { ...unsignedOf(input.entry), signature: toHex(signature) }
}

/** Strict Ed25519 verification of an entry under a public key. Malformed input gives `false`, never a throw. */
export function verifyEntry(input: {
	readonly entry: LogEntry
	readonly publicKey: Uint8Array
}): boolean {
	const signature = hexOfLength(input.entry.signature, 64)
	if (signature === undefined) return false
	try {
		return verify({
			publicKey: input.publicKey,
			message: entryMessage(input.entry),
			signature,
		})
	} catch {
		return false
	}
}

/** The entry's hash, which the next entry names as its `prev_hash`: SHA-256(JCS bytes ‖ signature bytes). */
export function entryHash(entry: LogEntry): Uint8Array {
	const jcs = canonicalize(unsignedOf(entry) as JsonObject)
	return sha256(concat(utf8(jcs), fromHex(entry.signature)))
}

/** The bytes of a lowercase hex string of exactly `length` bytes, or `undefined` for anything else. */
export function hexOfLength(value: unknown, length: number): Uint8Array | undefined {
	if (typeof value !== "string" || value.length !== length * 2 || !HEX.test(value)) {
		return undefined
	}
	return fromHex(value)
}
