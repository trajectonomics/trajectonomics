import { fromBase64url } from "./base64url"
import type { PublicKeys } from "./log-state"
import { SUITE_1 } from "./suite"
import { base64urlChars, bytesOf } from "./wire-bytes"
import { fail, isFailure, type Parsed, recordWith, type WireResult } from "./wire-fields"
import { accountField, hexField, INVITE_LIMITS } from "./wire-invite-fields"
import { WIRE_LIMITS } from "./wire-limits"

/** A join request: the invitee's account, public keys, MAC and sealed card (ADR 0010, decision 3). */
export type JoinRequest = {
	readonly account_id: string
	readonly public_keys: PublicKeys
	readonly mac: string
	readonly card: string
}

/** A join request as the inviter's device reads it, with the time the relay received it. */
export type PendingRequest = JoinRequest & { readonly received_at: number }

/** The four fields of a join request, which a listing repeats with `received_at`. */
export const JOIN_REQUEST_KEYS = ["account_id", "public_keys", "mac", "card"] as const

/** The card's byte bounds as base64url text lengths, checked before a card is decoded. */
const CARD_MIN_CHARS = base64urlChars(WIRE_LIMITS.ciphertextMinBytes)
const CARD_MAX_CHARS = base64urlChars(INVITE_LIMITS.cardBytes)

/** Checks a join request: exactly `account_id`, `public_keys`, `mac` and `card`, each in its wire form (ADR 0010, decision 3). */
export function validateJoinRequest(body: unknown): WireResult<JoinRequest> {
	const record = recordWith(body, JOIN_REQUEST_KEYS, [], "request")
	if (isFailure(record)) return record
	return requestOf(record)
}

/** The four fields of a join request, each checked; extra fields are the caller's to refuse. */
export function requestOf(record: Record<string, unknown>): WireResult<JoinRequest> {
	const accountId = accountField(record["account_id"], "account_id")
	if (isFailure(accountId)) return accountId
	const keys = publicKeysField(record["public_keys"])
	if (isFailure(keys)) return keys
	const mac = fixedBase64urlField(record["mac"], 32, "mac")
	if (isFailure(mac)) return mac
	const card = cardField(record["card"])
	if (isFailure(card)) return card
	return { ok: true, value: { account_id: accountId, public_keys: keys, mac, card } }
}

function publicKeysField(value: unknown): Parsed<PublicKeys> {
	const record = recordWith(value, ["x25519", "ed25519"], [], "public_keys")
	if (isFailure(record)) return record
	const x25519 = hexField(record["x25519"], 32, "x25519")
	if (isFailure(x25519)) return x25519
	const ed25519 = hexField(record["ed25519"], 32, "ed25519")
	if (isFailure(ed25519)) return ed25519
	return { x25519, ed25519 }
}

/** The sealed card: unpadded base64url of 41 to 384 bytes whose first byte is the suite byte (ADR 0010, decision 3). */
function cardField(value: unknown): Parsed<string> {
	if (typeof value !== "string") return fail("bad-field", "card")
	if (value.length < CARD_MIN_CHARS || value.length > CARD_MAX_CHARS) {
		return fail("bad-length", "card")
	}
	const bytes = fromBase64url(value)
	if (bytes === undefined) return fail("bad-encoding", "card")
	return bytes[0] === SUITE_1 ? value : fail("bad-field", "card")
}

/** A base64url field of exactly `bytes` bytes, kept as its text once its length and encoding are checked. */
function fixedBase64urlField(value: unknown, bytes: number, field: string): Parsed<string> {
	const decoded = bytesOf(value, bytes, field)
	return isFailure(decoded) ? decoded : (value as string)
}
