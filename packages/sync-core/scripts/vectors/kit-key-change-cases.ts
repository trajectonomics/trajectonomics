import { HOLDER, NEW_PUBLIC, NEW_SEED, NEW_X25519, SPACE_ID } from "./kit-fixtures"
import { casesOf } from "./ops"

/** The key-change request rows: the signed message, and the signing of a request whose key is not the seed's (ADR 0012, decision 5). */
export async function keyChangeCases() {
	return casesOf([
		[
			"key-change-request: the signed message layout",
			"key-change-request-message",
			{ spaceId: SPACE_ID, accountId: HOLDER, x25519: NEW_X25519, ed25519: NEW_PUBLIC },
			"The label, the 16-byte space id, the u16be-prefixed account id, then the new X25519 and Ed25519 keys.",
		],
		[
			"key-change-request: a request signed with the new key",
			"key-change-request-sign",
			{
				ed25519Seed: NEW_SEED,
				spaceId: SPACE_ID,
				accountId: HOLDER,
				x25519: NEW_X25519,
				ed25519: NEW_PUBLIC,
			},
			"Signed by the member's new Ed25519 seed.",
		],
	])
}
