import {
	deriveKitAuthKey,
	formatKitLink,
	type JsonObject,
	keyChangeRequestMessage,
	kitChallengeMessage,
	parseKitLink,
	signKeyChangeRequest,
	signKitChallenge,
	toHex,
	verifyKeyChangeRequest,
	verifyKitChallenge,
} from "../../src/index"
import { bytesOf, type Handler, type Inputs, str } from "./helpers"

/** The challenge fields a kit challenge signs, read from the case's inputs (ADR 0012, decision 4). */
function challengeOf(inputs: Inputs) {
	return {
		owner: str(inputs, "owner"),
		kitId: str(inputs, "kitId"),
		holder: str(inputs, "holder"),
		challengeId: str(inputs, "challengeId"),
		nonce: bytesOf(inputs, "nonce"),
	}
}

/** The public keys of a key-change request, read from hex inputs (ADR 0012, decision 5). */
function publicKeysOf(inputs: Inputs) {
	return {
		x25519: bytesOf(inputs, "x25519"),
		ed25519: bytesOf(inputs, "ed25519"),
	}
}

/** The kit sign-in key, its challenge, its link and the non-owned key-change request (ADR 0012, decisions 3 to 5). */
export const KIT_OPS: Record<string, Handler> = {
	"kit-auth-derive": (inputs) => {
		const key = deriveKitAuthKey(bytesOf(inputs, "kitKey"))
		return { seed: toHex(key.seed), publicKey: toHex(key.publicKey) }
	},
	"kit-challenge-message": (inputs) => ({
		message: toHex(kitChallengeMessage(challengeOf(inputs))),
	}),
	"kit-challenge-sign": (inputs) => ({
		signature: toHex(
			signKitChallenge({ kitKey: bytesOf(inputs, "kitKey"), ...challengeOf(inputs) }),
		),
	}),
	"kit-challenge-verify": (inputs) => ({
		verifies: verifyKitChallenge({
			publicKey: bytesOf(inputs, "publicKey"),
			signature: bytesOf(inputs, "signature"),
			...challengeOf(inputs),
		}),
	}),
	"kit-link-format": (inputs) => {
		const relay = inputs["relay"]
		return {
			link: formatKitLink({
				owner: str(inputs, "owner"),
				kitId: str(inputs, "kitId"),
				kitKey: bytesOf(inputs, "kitKey"),
				...(typeof relay === "string" ? { relay } : {}),
			}),
		}
	},
	"kit-link-parse": (inputs) => {
		const link = parseKitLink(str(inputs, "link"))
		return {
			owner: link.owner,
			kitId: link.kitId,
			kitKey: toHex(link.kitKey),
			...(link.relay === undefined ? {} : { relay: link.relay }),
		} satisfies JsonObject
	},
	"key-change-request-message": (inputs) => ({
		message: toHex(
			keyChangeRequestMessage({
				spaceId: str(inputs, "spaceId"),
				accountId: str(inputs, "accountId"),
				publicKeys: publicKeysOf(inputs),
			}),
		),
	}),
	"key-change-request-sign": (inputs) => ({
		signature: toHex(
			signKeyChangeRequest({
				ed25519Seed: bytesOf(inputs, "ed25519Seed"),
				spaceId: str(inputs, "spaceId"),
				accountId: str(inputs, "accountId"),
				publicKeys: publicKeysOf(inputs),
			}),
		),
	}),
	"key-change-request-verify": (inputs) => ({
		verifies: verifyKeyChangeRequest({
			spaceId: str(inputs, "spaceId"),
			accountId: str(inputs, "accountId"),
			publicKeys: publicKeysOf(inputs),
			signature: bytesOf(inputs, "signature"),
		}),
	}),
}
