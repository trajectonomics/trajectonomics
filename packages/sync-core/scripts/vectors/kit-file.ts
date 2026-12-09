import type { VectorFile } from "./helpers"
import { CHALLENGE, KIT_KEY, NEW_PUBLIC, NONCE, OTHER_KIT_ID, OTHER_NONCE } from "./kit-fixtures"
import { keyChangeCases } from "./kit-key-change-cases"
import { keyChangeVerifyCases } from "./kit-key-change-verify"
import { kitLinkCases } from "./kit-link-cases"
import { casesOf, runCase } from "./ops"

/** The kit sign-in key, the signed challenge, the printed link and the non-owned key-change request (ADR 0012, decisions 3 to 5). */
export async function kitFile(): Promise<VectorFile> {
	const derived = await runCase("kit-auth-derive", { kitKey: KIT_KEY })
	const signature = String(
		(await runCase("kit-challenge-sign", { kitKey: KIT_KEY, ...CHALLENGE }))["signature"],
	)
	const verify = { publicKey: String(derived["publicKey"]), signature, ...CHALLENGE }
	const authCases = await casesOf([
		[
			"kit-auth: the sign-in seed and public key",
			"kit-auth-derive",
			{ kitKey: KIT_KEY },
			"ADR 0012, decision 3: seed = HKDF-SHA256(kit key, empty salt, kit auth label).",
		],
		[
			"kit-challenge: the signed message layout",
			"kit-challenge-message",
			CHALLENGE,
			"The kit auth label, then owner, kit id, holder and challenge id each u16be-prefixed, then the 32-byte nonce.",
		],
		[
			"kit-challenge: a signature over the challenge",
			"kit-challenge-sign",
			{ kitKey: KIT_KEY, ...CHALLENGE },
			"A 64-byte strict Ed25519 signature from the kit's sign-in seed.",
		],
		[
			"kit-challenge: a valid signature verifies",
			"kit-challenge-verify",
			verify,
			"The signature checks under the derived public key.",
		],
		[
			"kit-challenge: a different owner is refused",
			"kit-challenge-verify",
			{ ...verify, owner: "acc-cy" },
			"The owner is signed over.",
		],
		[
			"kit-challenge: a different holder is refused",
			"kit-challenge-verify",
			{ ...verify, holder: "acc-cy" },
			"The holder is signed over.",
		],
		[
			"kit-challenge: a different nonce is refused",
			"kit-challenge-verify",
			{ ...verify, nonce: OTHER_NONCE },
			"The nonce is signed over.",
		],
		[
			"kit-challenge: a different kit id is refused",
			"kit-challenge-verify",
			{ ...verify, kitId: OTHER_KIT_ID },
			"The kit id is signed over.",
		],
		[
			"kit-challenge: a tampered signature is refused",
			"kit-challenge-verify",
			{ ...verify, signature: flipLastByte(signature) },
			"One flipped byte in S fails strict verification.",
		],
		[
			"kit-challenge: another kit's key is refused",
			"kit-challenge-verify",
			{ ...verify, publicKey: NEW_PUBLIC },
			"A signature made from one kit key does not verify under another's public key.",
		],
		[
			"kit-challenge: a nonce of the wrong length is refused",
			"kit-challenge-verify",
			{ ...verify, nonce: NONCE.slice(0, -2) },
			"A challenge nonce is 32 bytes, so a shorter one signs nothing and verifies as false.",
		],
	])
	return {
		note: "Emergency kit wire rules (ADR 0012, decisions 3 to 5): the kit sign-in key, the signed challenge, the kit link, and the non-owned space key-change request. A bad link or signature gives its code; a valid one gives true.",
		cases: [
			...authCases,
			...(await kitLinkCases()),
			...(await keyChangeCases()),
			...(await keyChangeVerifyCases()),
		],
	}
}

/** The signature with its last byte changed, so it is well-formed hex of the same length but not the same signature. */
function flipLastByte(hex: string): string {
	const last = hex.slice(-2) === "00" ? "01" : "00"
	return `${hex.slice(0, -2)}${last}`
}
