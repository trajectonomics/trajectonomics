import {
	bundleMessage,
	type KeyBundle,
	makeIdentity,
	openIdentity,
	type SignedKeyBundle,
	ed25519PublicKey,
	safetyCode,
	sealIdentity,
	signKeyBundle,
	toHex,
	unwrapArkWithEmergencyKit,
	unwrapArkWithPassword,
	unwrapArkWithRecoveryKey,
	verifyKeyBundle,
	wrapArkWithEmergencyKit,
	wrapArkWithPassword,
	wrapArkWithRecoveryKey,
} from "../../src/index"
import { asJson, bytesOf, type Handler, num, str, streamOf } from "./helpers"

/** The signed key bundle, and its signature check. */
export const BUNDLE_OPS: Record<string, Handler> = {
	bundle: async (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const accountId = str(inputs, "accountId")
		const ark = bytesOf(inputs, "ark")
		const password = str(inputs, "password")
		const identity = makeIdentity(stream.random)
		const encryptedIdentity = sealIdentity({ ark, identity, random: stream.random })
		const passwordWrap = await wrapArkWithPassword({
			ark,
			password,
			accountId,
			random: stream.random,
		})
		const recovery = wrapArkWithRecoveryKey({
			ark,
			recoveryKey: bytesOf(inputs, "recoveryKey"),
			random: stream.random,
		})
		const emergency = wrapArkWithEmergencyKit({
			ark,
			kitKey: bytesOf(inputs, "kitKey"),
			kitId: str(inputs, "kitId"),
			random: stream.random,
		})
		stream.assertUsed()
		const body: KeyBundle = {
			version: num(inputs, "version"),
			suite: 1,
			accountId,
			publicKeys: { x25519: toHex(identity.x25519Public), ed25519: toHex(identity.ed25519Public) },
			encryptedIdentity,
			wraps: [passwordWrap, recovery, emergency],
		}
		const signed = signKeyBundle({ bundle: body, ed25519Seed: identity.ed25519Seed })
		return {
			signed: asJson(signed),
			signedMessageHex: toHex(bundleMessage(body)),
			verifies: verifyKeyBundle(signed, {
				trustedSigningKey: identity.ed25519Public,
				accountId,
				lastSeenVersion: 1,
			}),
			safetyCode: safetyCode({ x25519: identity.x25519Public, ed25519: identity.ed25519Public }),
			openedIdentityX25519Hex: toHex(openIdentity({ ark, encryptedIdentity }).x25519Private),
			unwrapped: {
				password: toHex(await unwrapArkWithPassword({ wrap: passwordWrap, password, accountId })),
				recovery: toHex(
					unwrapArkWithRecoveryKey({ wrap: recovery, recoveryKey: bytesOf(inputs, "recoveryKey") }),
				),
				emergency: toHex(
					unwrapArkWithEmergencyKit({ wrap: emergency, kitKey: bytesOf(inputs, "kitKey") }),
				),
			},
		}
	},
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
	"bundle-verify": (inputs) => ({
		verifies: verifyKeyBundle(inputs["signed"] as SignedKeyBundle, {
			trustedSigningKey: bytesOf(inputs, "trustedSigningKey"),
			accountId: str(inputs, "accountId"),
			lastSeenVersion: num(inputs, "lastSeenVersion"),
		}),
	}),
}
