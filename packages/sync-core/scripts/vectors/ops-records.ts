import {
	canonicalize,
	changeMessage,
	decryptRecord,
	ed25519PublicKey,
	encryptRecord,
	type JsonObject,
	open,
	recordAad,
	recordKey,
	signChange,
	toHex,
	utf8,
	verifyChange,
} from "../../src/index"
import { asJson, bytesOf, type Handler, num, str, streamOf } from "./helpers"

/** Record encryption, decryption, the change signature, and a bare AEAD open. */
export const RECORD_OPS: Record<string, Handler> = {
	record: (inputs) => {
		const stream = streamOf(str(inputs, "random"))
		const spaceId = bytesOf(inputs, "spaceId")
		const spaceKey = bytesOf(inputs, "spaceKey")
		const indexKey = bytesOf(inputs, "indexKey")
		const epoch = num(inputs, "epoch")
		const type = str(inputs, "type")
		const id = str(inputs, "id")
		const fields = inputs["fields"] as JsonObject
		const device = str(inputs, "device")
		const seed = bytesOf(inputs, "authorSeed")
		const author = str(inputs, "author")
		const logHead = bytesOf(inputs, "logHead")
		const record = encryptRecord({
			spaceKey,
			indexKey,
			spaceId,
			epoch,
			type,
			id,
			fields,
			device,
			random: stream.random,
		})
		stream.assertUsed()
		const change = {
			spaceId,
			author,
			epoch,
			logHead,
			blindId: record.blindId,
			ciphertext: record.ciphertext,
			cause: undefined,
		}
		const signature = signChange({ ed25519Seed: seed, ...change })
		const publicKey = ed25519PublicKey(seed)
		return {
			recordKeyHex: toHex(recordKey(spaceKey)),
			blindIdHex: toHex(record.blindId),
			plaintextHex: toHex(utf8(canonicalize({ v: 1, type, id, fields, device }))),
			aadHex: toHex(recordAad(spaceId, epoch, record.blindId)),
			ciphertextHex: toHex(record.ciphertext),
			changeMessageHex: toHex(changeMessage(change)),
			publicKeyHex: toHex(publicKey),
			signatureHex: toHex(signature),
			verifies: verifyChange({ publicKey, signature, ...change }),
			decrypted: asJson(
				decryptRecord({
					spaceKey,
					indexKey,
					spaceId,
					epoch,
					blindId: record.blindId,
					ciphertext: record.ciphertext,
				}),
			),
		}
	},
	"record-decrypt": (inputs) => ({
		record: asJson(
			decryptRecord({
				spaceKey: bytesOf(inputs, "spaceKey"),
				indexKey: bytesOf(inputs, "indexKey"),
				spaceId: bytesOf(inputs, "spaceId"),
				epoch: num(inputs, "epoch"),
				blindId: bytesOf(inputs, "blindId"),
				ciphertext: bytesOf(inputs, "ciphertext"),
			}),
		),
	}),
	"aead-open": (inputs) => ({
		plaintextHex: toHex(
			open({
				key: bytesOf(inputs, "key"),
				sealed: bytesOf(inputs, "sealedHex"),
				aad: bytesOf(inputs, "aadHex"),
			}),
		),
	}),
}
