import {
	bundleMessage,
	ed25519PublicKey,
	type KeyBundle,
	signKeyBundle,
	toHex,
	verifyKeyBundle,
} from "../../src/index"
import { asJson, bytesOf, type Handler, num, str } from "./helpers"

/** The rotation bundle op: a bundle signed with its `previousEncryptedIdentity` when the case names one (ADR 0012, decision 5). */
export const ROTATION_OPS: Record<string, Handler> = {
	"bundle-signed-previous": (inputs) => {
		const ed25519Seed = bytesOf(inputs, "ed25519Seed")
		const ed25519Public = ed25519PublicKey(ed25519Seed)
		const accountId = str(inputs, "accountId")
		const previous = inputs["previousEncryptedIdentity"]
		const body: KeyBundle = {
			version: num(inputs, "version"),
			suite: 1,
			accountId,
			publicKeys: { x25519: str(inputs, "x25519"), ed25519: toHex(ed25519Public) },
			encryptedIdentity: str(inputs, "encryptedIdentity"),
			wraps: [],
			...(typeof previous === "string" ? { previousEncryptedIdentity: previous } : {}),
		}
		const signed = signKeyBundle({ bundle: body, ed25519Seed })
		return {
			signed: asJson(signed),
			signedMessageHex: toHex(bundleMessage(body)),
			verifies: verifyKeyBundle(signed, {
				trustedSigningKey: ed25519Public,
				accountId,
				lastSeenVersion: 1,
			}),
		}
	},
}
