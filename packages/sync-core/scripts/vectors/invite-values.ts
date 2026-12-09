import { type JsonObject, utf8 } from "../../src/index"
import type { Inputs } from "./helpers"
import { craft, requestOf, requestWith } from "./invite-builders"
import { INVITEE, NONCE, OTHER_NONCE, SECRET, SPACE } from "./invite-fixtures"
import { accountOf } from "./log-people"

export const valid = requestOf({ secret: SECRET, spaceId: SPACE, name: "สมชาย", nonce: NONCE })
export const base = (changes: JsonObject) => requestWith(valid, changes)
export const cardOther = requestOf({
	secret: SECRET,
	spaceId: SPACE,
	accountId: accountOf("cy"),
	keyOf: "cy",
	name: "Other",
	nonce: OTHER_NONCE,
})
export const validCard = valid["card"] as string
export const validMac = valid["mac"] as string
export const otherCard = cardOther["card"] as string
export const checkInputs = (
	request: JsonObject,
	secret: string = SECRET,
	spaceId: string = SPACE,
): Inputs => ({
	secret,
	spaceId,
	request,
})

/** A card of the same request, with its plaintext replaced: the MAC is the request's own, so the card is the only thing wrong. */
export const cardWith = (plaintext: string | Uint8Array): JsonObject =>
	requestWith(valid, {
		card: craft({
			secret: SECRET,
			spaceId: SPACE,
			accountId: INVITEE,
			keyOf: "bo",
			plaintext: typeof plaintext === "string" ? utf8(plaintext) : plaintext,
			nonce: NONCE,
		}).card,
	})
