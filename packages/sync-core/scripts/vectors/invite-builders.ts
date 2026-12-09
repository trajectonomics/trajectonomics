import {
	concat,
	fromBase64url,
	fromHex,
	hkdf,
	hmac,
	inviteIdOf,
	type JsonObject,
	joinBinding,
	LABELS,
	makeJoinRequest,
	SUITE_1,
	seal,
	toBase64url,
	utf8,
} from "../../src/index"
import { INVITEE } from "./invite-fixtures"
import { publicKeysOf } from "./log-people"

/** A join request as the invitee's device would send it, with the nonce the card is sealed under. */
export function requestOf(input: {
	readonly secret: string
	readonly spaceId: string
	readonly accountId?: string
	readonly name: string
	readonly nonce: string
	readonly keyOf?: string
}): JsonObject {
	const keys = publicKeysOf(input.keyOf ?? "bo")
	return makeJoinRequest({
		secret: fromHex(input.secret),
		spaceId: input.spaceId,
		accountId: input.accountId ?? INVITEE,
		publicKeys: keys,
		name: input.name,
		random: () => fromHex(input.nonce),
	}) as unknown as JsonObject
}

/**
 * Seals a card and computes a MAC by hand, so a case can carry a card whose plaintext the core
 * would never write, under the same key, MAC and AAD construction as ADR 0010, decision 3.
 */
export function craft(input: {
	readonly secret: string
	readonly spaceId: string
	readonly accountId: string
	readonly keyOf?: string
	readonly plaintext: Uint8Array
	readonly nonce: string
}): { readonly mac: string; readonly card: string } {
	const keys = publicKeysOf(input.keyOf ?? "bo")
	const inviteId = inviteIdOf(fromHex(input.secret))
	const binding = joinBinding({
		spaceId: input.spaceId,
		inviteId,
		accountId: input.accountId,
		publicKeys: keys,
	})
	const secret = fromHex(input.secret)
	const macKey = hkdf({
		ikm: secret,
		salt: new Uint8Array(0),
		info: utf8(LABELS.inviteMac),
		length: 32,
	})
	const cardKey = hkdf({
		ikm: secret,
		salt: new Uint8Array(0),
		info: utf8(LABELS.inviteCard),
		length: 32,
	})
	const card = seal({
		key: cardKey,
		plaintext: input.plaintext,
		aad: concat(Uint8Array.of(SUITE_1), utf8(LABELS.inviteCard), binding),
		random: () => fromHex(input.nonce),
	})
	return { mac: toBase64url(hmac(macKey, binding)), card: toBase64url(card) }
}

/** The join request the invitee sends, with its MAC and card, only the keys and the account changed. */
export function requestWith(base: JsonObject, changes: JsonObject): JsonObject {
	return { ...base, ...changes }
}

/** A card with a flipped byte inside its ciphertext: the framing stays valid and the AEAD does not. */
export function tampered(card: string): string {
	const bytes = fromBase64url(card)
	if (bytes === undefined) throw new Error("the card is canonical base64url")
	const last = bytes.length - 1
	bytes[last] = (bytes[last] ?? 0) ^ 1
	return toBase64url(bytes)
}

/** The canonical base64url of `bytes` with its last character replaced by `B`, which sets a padding bit. */
export function nonCanonical(text: string): string {
	return `${text.slice(0, -1)}B`
}
