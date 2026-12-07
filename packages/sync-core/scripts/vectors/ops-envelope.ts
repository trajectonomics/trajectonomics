import { ed25519 } from "@noble/curves/ed25519.js"
import {
	envelopeInfo,
	hpkeOpen,
	keyCommit,
	openEnvelope,
	sealEnvelope,
	toHex,
	verify,
	x25519PublicKey,
} from "../../src/index"
import { bytesOf, type Handler, num, str, streamOf } from "./helpers"

/** Noble's cofactored (ZIP-215) mode, for the vectors that show the two modes disagree. */
function zip215Accepts(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
	try {
		return ed25519.verify(signature, message, publicKey, { zip215: true })
	} catch {
		return false
	}
}

/** Envelopes, HPKE open, and the two Ed25519 modes. */
export const ENVELOPE_OPS: Record<string, Handler> = {
	envelope: async (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const recipientPrivate = bytesOf(inputs, "recipientPrivate")
		const recipientId = str(inputs, "recipientId")
		const spaceId = bytesOf(inputs, "spaceId")
		const epoch = num(inputs, "epoch")
		const spaceKey = bytesOf(inputs, "spaceKey")
		const indexKey = bytesOf(inputs, "indexKey")
		const envelope = await sealEnvelope({
			recipientPublicKey: x25519PublicKey(recipientPrivate),
			recipientId,
			spaceId,
			epoch,
			spaceKey,
			indexKey,
			random: stream.random,
		})
		stream.assertUsed()
		const commit = keyCommit({ spaceId, epoch, spaceKey, indexKey })
		const opened = await openEnvelope({
			recipientPrivateKey: recipientPrivate,
			recipientId,
			spaceId,
			epoch,
			envelope,
			expectedCommit: commit,
		})
		return {
			recipientPublicHex: toHex(x25519PublicKey(recipientPrivate)),
			infoHex: toHex(envelopeInfo({ spaceId, epoch, recipientId })),
			keyCommitHex: toHex(commit),
			envelopeHex: toHex(envelope),
			openedSpaceKeyHex: toHex(opened.spaceKey),
			openedIndexKeyHex: toHex(opened.indexKey),
		}
	},
	"envelope-open": async (inputs) => {
		const opened = await openEnvelope({
			recipientPrivateKey: bytesOf(inputs, "recipientPrivate"),
			recipientId: str(inputs, "recipientId"),
			spaceId: bytesOf(inputs, "spaceId"),
			epoch: num(inputs, "epoch"),
			envelope: bytesOf(inputs, "envelopeHex"),
			expectedCommit: bytesOf(inputs, "expectedCommit"),
		})
		return { openedSpaceKeyHex: toHex(opened.spaceKey), openedIndexKeyHex: toHex(opened.indexKey) }
	},
	"hpke-open": async (inputs) => ({
		plaintextHex: toHex(
			await hpkeOpen({
				recipientPrivateKey: bytesOf(inputs, "recipientPrivate"),
				info: bytesOf(inputs, "info"),
				sealed: bytesOf(inputs, "sealedHex"),
			}),
		),
	}),
	signature: (inputs) => {
		const publicKey = bytesOf(inputs, "publicKey")
		const message = bytesOf(inputs, "message")
		const signature = bytesOf(inputs, "signature")
		return {
			strict: verify({ publicKey, message, signature }),
			zip215: zip215Accepts(publicKey, message, signature),
		}
	},
}
