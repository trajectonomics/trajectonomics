import {
	decryptRecord,
	encryptRecord,
	fromHex,
	type JsonObject,
	type LogState,
	type RecordState,
} from "@trajectonomics/sync-core"
import { keysFor } from "./device-epoch"
import type { Device, DeviceSpace, Sealed } from "./device-types"
import type { Signer } from "./device-signer"
import { signMemo } from "./memo"
import { accountOf, type Sim } from "./sim-types"
import { b64 } from "./wire"

/** One record of a push or a re-sign, with the state, content and cause it is sealed from. */
export type Change = {
	readonly device: Device
	readonly space: DeviceSpace
	readonly state: LogState
	readonly signer: Signer
	readonly key: string
	readonly record: RecordState
	readonly content: string
	readonly cause: number | "restore" | undefined
	readonly baseSeq: number
	/** Whether the sealed form may be reused by the next push of the same content (a normal push only). */
	readonly cached: boolean
}

/**
 * The wire form of one change, or `undefined` when the device holds no key for its epoch. A record whose
 * content, epoch, log head, signer and cause are unchanged since its last push reuses its sealed form:
 * the signature does not cover `base_seq`, so the bytes stand.
 */
export function encodeChange(sim: Sim, change: Change): Record<string, unknown> | undefined {
	const { space, state, key, signer, cause } = change
	const known = change.cached ? space.sealed.get(key) : undefined
	const reusable =
		known !== undefined &&
		known.content === change.content &&
		known.epoch === state.epoch &&
		known.logHead === state.head &&
		known.signer === signer.generation &&
		known.cause === cause
	const sealed = reusable ? known : sealRecord(sim, change)
	if (sealed === undefined) return undefined
	if (change.cached) space.sealed.set(key, sealed)
	return {
		blind_id: sealed.wire.blind_id,
		base_seq: change.baseSeq,
		epoch: state.epoch,
		log_head: sealed.wire.log_head,
		ciphertext: sealed.wire.ciphertext,
		signature: sealed.wire.signature,
		...(cause === undefined ? {} : { cause }),
	}
}

/** Encrypts a record, checks the ciphertext decrypts (ADR 0008, decision 6), and signs the change. */
function sealRecord(sim: Sim, change: Change): Sealed | undefined {
	const { device, space, state, signer, record, cause } = change
	const keys = keysFor(sim, device, space, state.epoch)
	if (keys === undefined) return undefined
	const encrypted = encryptRecord({
		spaceKey: keys.spaceKey,
		indexKey: keys.indexKey,
		spaceId: keys.spaceId,
		epoch: state.epoch,
		type: record.type,
		id: record.id,
		fields: record.fields as unknown as JsonObject,
		device: device.id,
		random: sim.nonce,
	})
	decryptRecord({
		...keys,
		epoch: state.epoch,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
	})
	const logHead = fromHex(state.head)
	const signature = signMemo(sim.memo, signer.seed, signer.publicKey, {
		spaceId: keys.spaceId,
		author: accountOf(sim, device).id,
		epoch: state.epoch,
		logHead,
		blindId: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		cause,
	})
	return {
		content: change.content,
		epoch: state.epoch,
		logHead: state.head,
		signer: signer.generation,
		cause,
		blind: encrypted.blindId,
		ciphertext: encrypted.ciphertext,
		signature,
		wire: {
			blind_id: b64(encrypted.blindId),
			log_head: b64(logHead),
			ciphertext: b64(encrypted.ciphertext),
			signature: b64(signature),
		},
	}
}
