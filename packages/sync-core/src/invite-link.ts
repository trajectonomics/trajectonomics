import { fromBase64url, toBase64url } from "./base64url"
import { expectLength } from "./bytes"
import { SyncError } from "./errors"
import { hexOfLength } from "./log-entry"
import { isRelayOrigin } from "./relay-origin"
import { isAccountId } from "./wire-fields"

/** The relay a link implies when it names none, and the only relay a link may not write out (ADR 0010, decision 2). */
export const DEFAULT_RELAY = "https://sync.trajectonomics.com"

const JOIN_PAGE = "https://trajectonomics.com/join"
const LINK_KEYS = ["s", "g", "a", "k", "r"]

/** An invite link as a device reads it: the space, its genesis hash, the inviter, the secret and the relay, if the link names one. */
export type InviteLink = {
	readonly spaceId: string
	readonly genesisHash: Uint8Array
	readonly inviter: string
	readonly secret: Uint8Array
	readonly relay?: string
}

/**
 * Writes an invite link (ADR 0010, decision 2): `s`, `g`, `a` and `k` in that order, then `r` only when
 * the relay is not the default. The inputs must be exactly what `parseInviteLink` accepts, or it throws
 * `invalid-input`, so a link never goes out that a device would refuse.
 */
export function formatInviteLink(input: {
	readonly spaceId: string
	readonly genesisHash: Uint8Array
	readonly inviter: string
	readonly secret: Uint8Array
	readonly relay?: string
}): string {
	if (hexOfLength(input.spaceId, 16) === undefined) {
		refuse("a space id is 32 lowercase hex characters")
	}
	expectLength("genesis hash", input.genesisHash, 32)
	expectLength("invite secret", input.secret, 32)
	if (!isAccountId(input.inviter)) refuse("an inviter is an account id")
	const relay = input.relay === DEFAULT_RELAY ? undefined : input.relay
	if (relay !== undefined && !isRelayOrigin(relay)) refuse("a relay is a canonical origin")
	const parts = [
		`s=${input.spaceId}`,
		`g=${toBase64url(input.genesisHash)}`,
		`a=${encodeURIComponent(input.inviter)}`,
		`k=${toBase64url(input.secret)}`,
	]
	if (relay !== undefined) parts.push(`r=${encodeURIComponent(relay)}`)
	return `${JOIN_PAGE}#${parts.join("&")}`
}

/**
 * Reads an invite link, or only its fragment (ADR 0010, decision 2). Anything before the `#` is
 * ignored. Each of `s`, `g`, `a` and `k` must appear once, `r` at most once, and no other key may
 * appear, in any order. `a` and `r` are percent-decoded once. Every other refusal throws
 * `invalid-input`, so a hostile link is one more rejection.
 */
export function parseInviteLink(text: string): InviteLink {
	if (typeof text !== "string") refuse("a link is text")
	const hash = text.indexOf("#")
	const fragment = hash < 0 ? text : text.slice(hash + 1)
	if (fragment.includes("#")) refuse("a link has one fragment")
	const fields = fieldsOf(fragment)
	const spaceId = required(fields, "s")
	if (hexOfLength(spaceId, 16) === undefined) refuse("s is 32 lowercase hex characters")
	const genesisHash = keyOf(required(fields, "g"), "g")
	const inviter = decodeOnce(required(fields, "a"), "a")
	if (!isAccountId(inviter)) refuse("a is an account id")
	const secret = keyOf(required(fields, "k"), "k")
	const named = fields.get("r")
	if (named === undefined) return { spaceId, genesisHash, inviter, secret }
	const relay = decodeOnce(named, "r")
	if (relay === DEFAULT_RELAY || !isRelayOrigin(relay)) {
		refuse("r is a canonical relay origin other than the default")
	}
	return { spaceId, genesisHash, inviter, secret, relay }
}

function refuse(message: string): never {
	throw new SyncError("invalid-input", message)
}

/** The fields of a fragment, each key once and only a known key, or a refusal. */
function fieldsOf(fragment: string): Map<string, string> {
	const fields = new Map<string, string>()
	for (const part of fragment.split("&")) {
		const equals = part.indexOf("=")
		const key = equals < 0 ? part : part.slice(0, equals)
		if (equals < 0 || !LINK_KEYS.includes(key) || fields.has(key)) {
			refuse("a link holds s, g, a and k once each, r at most once, and no other key")
		}
		fields.set(key, part.slice(equals + 1))
	}
	return fields
}

function required(fields: ReadonlyMap<string, string>, key: string): string {
	const value = fields.get(key)
	if (value === undefined) refuse(`a link is missing ${key}`)
	return value
}

/** The bytes of a base64url key of exactly 32 bytes, in its one canonical spelling. */
function keyOf(text: string, key: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined || bytes.length !== 32) refuse(`${key} is 32 bytes of base64url`)
	return bytes
}

/**
 * Decodes `a` or `r` once, and requires the one spelling `encodeURIComponent` gives, so a link has one
 * form. Text that holds a lone surrogate can't be encoded, and is refused like a bad escape.
 */
function decodeOnce(text: string, key: string): string {
	let decoded: string
	let encoded: string
	try {
		decoded = decodeURIComponent(text)
		encoded = encodeURIComponent(decoded)
	} catch {
		return refuse(`${key} has a malformed percent escape or a lone surrogate`)
	}
	if (encoded !== text) refuse(`${key} is not encoded as encodeURIComponent encodes it`)
	return decoded
}
