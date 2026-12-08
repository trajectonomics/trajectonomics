import {
	encryptRecord,
	fromHex,
	type JsonObject,
	type RecordState,
	signChange,
	toBase64url,
} from "@trajectonomics/sync-core"
import type { EngineStart } from "./input"
import type { WireChange } from "./output"
import { ANA, ANA_DEVICE, anaSeed, counterRandom } from "./support"

// Test helpers that build a change the way a relay delivers it: encrypted under the start's epoch
// keys and signed as Ana at the log head the test names.

/** A pulled change as the relay sends it: binary fields in unpadded base64url, with its seq and author. */
export type PullWire = {
	readonly seq: number
	readonly blind_id: string
	readonly epoch: number
	readonly author: string
	readonly log_head: string
	readonly ciphertext: string
	readonly signature: string
}

/** The first epoch's keys a start holds, as bytes. */
export function keysOf(start: EngineStart): { spaceKey: Uint8Array; indexKey: Uint8Array } {
	const key = start.keys[0]
	if (key === undefined) throw new Error("the start holds no key")
	return { spaceKey: fromHex(key.spaceKey), indexKey: fromHex(key.indexKey) }
}

/** A record encrypted under the start's keys and signed as Ana, at the head and epoch (1 unless named) the test names. */
export function signedChange(input: {
	readonly seq: number
	readonly record: RecordState
	readonly start: EngineStart
	readonly logHead: string
	readonly epoch?: number
}): PullWire {
	const epoch = input.epoch ?? 1
	const spaceId = fromHex(input.start.spaceId)
	const sealed = encryptRecord({
		...keysOf(input.start),
		spaceId,
		epoch,
		type: input.record.type,
		id: input.record.id,
		fields: input.record.fields as unknown as JsonObject,
		device: ANA_DEVICE,
		random: counterRandom,
	})
	const logHead = fromHex(input.logHead)
	const signature = signChange({
		ed25519Seed: anaSeed(),
		spaceId,
		author: ANA,
		epoch,
		logHead,
		blindId: sealed.blindId,
		ciphertext: sealed.ciphertext,
		cause: undefined,
	})
	return {
		seq: input.seq,
		blind_id: toBase64url(sealed.blindId),
		epoch,
		author: ANA,
		log_head: toBase64url(logHead),
		ciphertext: toBase64url(sealed.ciphertext),
		signature: toBase64url(signature),
	}
}

/** A change this device pushed, as it comes back in a pull at `seq`. */
export function pullOf(wire: WireChange, seq: number): PullWire {
	return {
		seq,
		blind_id: wire.blind_id,
		epoch: wire.epoch,
		author: ANA,
		log_head: wire.log_head,
		ciphertext: wire.ciphertext,
		signature: wire.signature,
	}
}
