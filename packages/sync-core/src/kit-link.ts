import { fromBase64url, toBase64url } from "./base64url"
import { expectLength } from "./bytes"
import { SyncError } from "./errors"
import { DEFAULT_RELAY } from "./invite-link"
import { hexOfLength } from "./log-entry"
import { isRelayOrigin } from "./relay-origin"
import { isAccountId } from "./wire-fields"

const KIT_PREFIX = "trajectonomics-kit:v1?"
const KIT_KEYS = ["a", "i", "k", "r"]

/** A printed kit's link as a device reads it: the owner, the kit id, the kit key and the relay, if the link names one (ADR 0012, decision 3). */
export type KitLink = {
	readonly owner: string
	readonly kitId: string
	readonly kitKey: Uint8Array
	readonly relay?: string
}

/**
 * Writes a kit link: `a`, `i` and `k` in that order, then `r` only when the relay is not the default.
 * The inputs must be exactly what `parseKitLink` accepts, or it throws `invalid-input`.
 */
export function formatKitLink(input: {
	readonly owner: string
	readonly kitId: string
	readonly kitKey: Uint8Array
	readonly relay?: string
}): string {
	if (!isAccountId(input.owner)) refuse("an owner is an account id")
	if (hexOfLength(input.kitId, 16) === undefined) refuse("a kit id is 32 lowercase hex characters")
	expectLength("kit key", input.kitKey, 32)
	const relay = input.relay === DEFAULT_RELAY ? undefined : input.relay
	if (relay !== undefined && !isRelayOrigin(relay)) refuse("a relay is a canonical origin")
	const parts = [
		`a=${encodeURIComponent(input.owner)}`,
		`i=${input.kitId}`,
		`k=${toBase64url(input.kitKey)}`,
	]
	if (relay !== undefined) parts.push(`r=${encodeURIComponent(relay)}`)
	return `${KIT_PREFIX}${parts.join("&")}`
}

/**
 * Reads a kit link (ADR 0012, decision 3). The text must start with the kit prefix. `a`, `i` and `k`
 * must appear once, `r` at most once, and no other key may appear, in any order. `a` and `r` are
 * percent-decoded once and must use the one spelling `encodeURIComponent` gives. Every refusal throws
 * `invalid-input`, so a hostile link is one more rejection.
 */
export function parseKitLink(text: string): KitLink {
	if (typeof text !== "string" || !text.startsWith(KIT_PREFIX))
		refuse("a kit link starts with the kit prefix")
	const fields = fieldsOf(text.slice(KIT_PREFIX.length))
	const owner = decodeOnce(required(fields, "a"), "a")
	if (!isAccountId(owner)) refuse("a is an account id")
	const kitId = required(fields, "i")
	if (hexOfLength(kitId, 16) === undefined) refuse("i is 32 lowercase hex characters")
	const kitKey = keyOf(required(fields, "k"))
	const named = fields.get("r")
	if (named === undefined) return { owner, kitId, kitKey }
	const relay = decodeOnce(named, "r")
	if (relay === DEFAULT_RELAY || !isRelayOrigin(relay)) {
		refuse("r is a canonical relay origin other than the default")
	}
	return { owner, kitId, kitKey, relay }
}

function refuse(message: string): never {
	throw new SyncError("invalid-input", message)
}

function fieldsOf(query: string): Map<string, string> {
	const fields = new Map<string, string>()
	for (const part of query.split("&")) {
		const equals = part.indexOf("=")
		const key = equals < 0 ? part : part.slice(0, equals)
		if (equals < 0 || !KIT_KEYS.includes(key) || fields.has(key)) {
			refuse("a kit link holds a, i and k once each, r at most once, and no other key")
		}
		fields.set(key, part.slice(equals + 1))
	}
	return fields
}

function required(fields: ReadonlyMap<string, string>, key: string): string {
	const value = fields.get(key)
	if (value === undefined) refuse(`a kit link is missing ${key}`)
	return value
}

function keyOf(text: string): Uint8Array {
	const bytes = fromBase64url(text)
	if (bytes === undefined || bytes.length !== 32) refuse("k is 32 bytes of base64url")
	return bytes
}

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
