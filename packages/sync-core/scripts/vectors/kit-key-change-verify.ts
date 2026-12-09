import {
	HOLDER,
	NEW_PUBLIC,
	NEW_SEED,
	NEW_X25519,
	OTHER_KIT_ID,
	SPACE_ID,
	UNRELATED_KEY,
} from "./kit-fixtures"
import { casesOf, runCase } from "./ops"

/** The key-change request verify rows: a valid request, and each field it signs over changed (ADR 0012, decision 5). */
export async function keyChangeVerifyCases() {
	const requestSignature = String(
		(
			await runCase("key-change-request-sign", {
				ed25519Seed: NEW_SEED,
				spaceId: SPACE_ID,
				accountId: HOLDER,
				x25519: NEW_X25519,
				ed25519: NEW_PUBLIC,
			})
		)["signature"],
	)
	const request = {
		spaceId: SPACE_ID,
		accountId: HOLDER,
		x25519: NEW_X25519,
		ed25519: NEW_PUBLIC,
		signature: requestSignature,
	}
	return casesOf([
		[
			"key-change-request: a valid request verifies",
			"key-change-request-verify",
			request,
			"The signature checks under the request's own Ed25519 key.",
		],
		[
			"key-change-request: a different account is refused",
			"key-change-request-verify",
			{ ...request, accountId: "acc-cy" },
			"The account id is signed over.",
		],
		[
			"key-change-request: a different space is refused",
			"key-change-request-verify",
			{ ...request, spaceId: OTHER_KIT_ID },
			"The space id is signed over.",
		],
		[
			"key-change-request: a different X25519 key is refused",
			"key-change-request-verify",
			{ ...request, x25519: UNRELATED_KEY },
			"The X25519 key is signed over, so a swapped encryption key is refused.",
		],
		[
			"key-change-request: a request whose key is not the seed's is refused",
			"key-change-request-sign",
			{
				ed25519Seed: NEW_SEED,
				spaceId: SPACE_ID,
				accountId: HOLDER,
				x25519: NEW_X25519,
				ed25519: UNRELATED_KEY,
			},
			"The Ed25519 key in the request must be the seed's public key.",
		],
		[
			"key-change-request: a space id that is not lowercase hex is refused",
			"key-change-request-message",
			{
				spaceId: SPACE_ID.toUpperCase(),
				accountId: HOLDER,
				x25519: NEW_X25519,
				ed25519: NEW_PUBLIC,
			},
			"The space id is 32 lowercase hex characters.",
		],
		[
			"key-change-request: a malformed space id does not verify",
			"key-change-request-verify",
			{ ...request, spaceId: SPACE_ID.toUpperCase() },
			"A request whose space id is malformed is one more rejection.",
		],
	])
}
