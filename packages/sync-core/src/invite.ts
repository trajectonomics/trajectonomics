import { fromBase64url, toBase64url } from "./base64url"
import { safetyCode } from "./bundle"
import { equalBytes, fromHex, type Random, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { cardAad, cardKeyOf, inviteIdOf, joinBinding, macOf } from "./invite-binding"
import { nameInCard } from "./invite-card"
import { canonicalize } from "./jcs"
import { hexOfLength } from "./log-entry"
import type { PublicKeys } from "./log-state"
import { isShareName } from "./share-name"
import { seal } from "./suite"
import { isAccountId } from "./wire-fields"
import { type JoinRequest, validateJoinRequest } from "./wire-join"

/** The outcome of checking a join request: the verified invitee, or the first thing wrong with it. */
export type JoinCheck =
	| {
			readonly ok: true
			readonly accountId: string
			readonly publicKeys: PublicKeys
			readonly name: string
			readonly safetyCode: string
	  }
	| { readonly ok: false; readonly problem: "bad-shape" | "bad-mac" | "bad-card" }

/**
 * The join request an invitee sends (ADR 0010, decision 3): the MAC over the binding, and the card
 * with the name sealed under the secret. Its keys are lowercase hex, its space id 32 hex characters,
 * and its name must pass `isShareName`, or it throws `invalid-input`.
 */
export function makeJoinRequest(input: {
	readonly secret: Uint8Array
	readonly spaceId: string
	readonly accountId: string
	readonly publicKeys: PublicKeys
	readonly name: string
	readonly random: Random
}): JoinRequest {
	if (hexOfLength(input.spaceId, 16) === undefined)
		refuse("a space id is 32 lowercase hex characters")
	if (!isAccountId(input.accountId)) refuse("an account id is a non-empty string the log can hold")
	requireKey(input.publicKeys.x25519, "X25519 public key")
	requireKey(input.publicKeys.ed25519, "Ed25519 public key")
	if (!isShareName(input.name))
		refuse("a name is 1 to 64 code points of NFC text, with no edge space or forbidden character")
	const binding = joinBinding({
		spaceId: input.spaceId,
		inviteId: inviteIdOf(input.secret),
		accountId: input.accountId,
		publicKeys: input.publicKeys,
	})
	const card = seal({
		key: cardKeyOf(input.secret),
		plaintext: utf8(canonicalize({ name: input.name, v: 1 })),
		aad: cardAad(binding),
		random: input.random,
	})
	return {
		account_id: input.accountId,
		public_keys: { x25519: input.publicKeys.x25519, ed25519: input.publicKeys.ed25519 },
		mac: toBase64url(macOf(input.secret, binding)),
		card: toBase64url(card),
	}
}

/**
 * Checks a join request as the inviter's device does (ADR 0010, decision 3), in this order: its shape,
 * its MAC (in constant time), then its card. The invite id comes from the secret, never from the
 * relay. It never throws on a hostile request, and it returns the name and the safety code to show.
 */
export function checkJoinRequest(input: {
	readonly secret: Uint8Array
	readonly spaceId: string
	readonly request: unknown
}): JoinCheck {
	const shape = validateJoinRequest(input.request)
	if (!shape.ok || !callerInputsOk(input)) return { ok: false, problem: "bad-shape" }
	const request = shape.value
	const binding = joinBinding({
		spaceId: input.spaceId,
		inviteId: inviteIdOf(input.secret),
		accountId: request.account_id,
		publicKeys: request.public_keys,
	})
	const mac = fromBase64url(request.mac) ?? new Uint8Array(0)
	if (!equalBytes(macOf(input.secret, binding), mac)) return { ok: false, problem: "bad-mac" }
	const sealed = fromBase64url(request.card) ?? new Uint8Array(0)
	const name = nameInCard(input.secret, binding, sealed)
	if (name === undefined) return { ok: false, problem: "bad-card" }
	const { x25519, ed25519 } = request.public_keys
	return {
		ok: true,
		accountId: request.account_id,
		publicKeys: { x25519, ed25519 },
		name,
		safetyCode: safetyCode({ x25519: fromHex(x25519), ed25519: fromHex(ed25519) }),
	}
}

function refuse(message: string): never {
	throw new SyncError("invalid-input", message)
}

function requireKey(hex: string, name: string): void {
	if (hexOfLength(hex, 32) === undefined) refuse(`${name} is 32 bytes of lowercase hex`)
}

/** The caller's own inputs: a space id of 32 lowercase hex characters and a 32-byte secret, so a bad one is a problem, not a throw. */
function callerInputsOk(input: { readonly secret: Uint8Array; readonly spaceId: string }): boolean {
	return hexOfLength(input.spaceId, 16) !== undefined && input.secret.length === 32
}
