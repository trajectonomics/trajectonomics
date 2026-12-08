import {
	canonicalize,
	decryptRecord,
	type encryptRecord,
	fromHex,
	type JsonObject,
	type JsonValue,
	type Random,
	type RecordState,
	signChange,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { fieldsText } from "./keys"
import type { WireChange } from "./output"
import type { Keys, Signer, Working } from "./state"
import type { BatchItem, RecordKey } from "./types"

/** The encryption a push uses. A test passes its own to check that a bad one is caught. */
export type Encrypt = typeof encryptRecord

/** One dirty record, encrypted: the key it came from, its blind id, its ciphertext and its record. */
export type Sealed = {
	readonly key: RecordKey
	readonly blind: Uint8Array
	readonly ciphertext: Uint8Array
	readonly record: RecordState
}

/** The encryption inputs one push shares: the encryption, the epoch's keys and the device id. */
export type SealCtx = { readonly encrypt: Encrypt; readonly keys: Keys; readonly deviceId: string }

/** Decrypts a sealed record and compares it, canonically, with the record it came from. Any failure is a mismatch. */
export function selfChecks(d: Working, keys: Keys, item: Sealed): boolean {
	try {
		const plain = decryptRecord({
			spaceKey: keys.spaceKey,
			indexKey: keys.indexKey,
			spaceId: fromHex(d.spaceId),
			epoch: d.logState.epoch,
			blindId: item.blind,
			ciphertext: item.ciphertext,
		})
		const sent = recordJson(item.record.type, item.record.id, item.record.fields)
		return canonicalize(recordJson(plain.type, plain.id, plain.fields)) === canonicalize(sent)
	} catch {
		return false
	}
}

/** The wire form of one sealed record, signed by the device's identity at the current log head. */
export function wireOf(d: Working, signer: Signer, item: Sealed): WireChange {
	const epoch = d.logState.epoch
	const logHead = fromHex(d.logState.head)
	const signature = signChange({
		ed25519Seed: signer.ed25519Seed,
		spaceId: fromHex(d.spaceId),
		author: signer.accountId,
		epoch,
		logHead,
		blindId: item.blind,
		ciphertext: item.ciphertext,
		cause: undefined,
	})
	return {
		blind_id: toBase64url(item.blind),
		base_seq: d.relaySeqs.get(toHex(item.blind)) ?? 0,
		epoch,
		log_head: toBase64url(logHead),
		ciphertext: toBase64url(item.ciphertext),
		signature: toBase64url(signature),
	}
}

/** Encrypts one dirty record under the current epoch. */
export function sealOne(
	d: Working,
	ctx: { readonly random: Random },
	sc: SealCtx,
	key: RecordKey,
	record: RecordState,
): Sealed {
	const sealed = sc.encrypt({
		spaceKey: sc.keys.spaceKey,
		indexKey: sc.keys.indexKey,
		spaceId: fromHex(d.spaceId),
		epoch: d.logState.epoch,
		type: key.type,
		id: key.id,
		fields: record.fields as unknown as JsonObject,
		device: sc.deviceId,
		random: ctx.random,
	})
	return { key, blind: sealed.blindId, ciphertext: sealed.ciphertext, record }
}

/** What the relay keeps for a batch: the record's key, its blind id, and its fields as they were pushed. */
export function batchItemOf(item: Sealed): BatchItem {
	return { key: item.key, blind: toHex(item.blind), pushed: fieldsText(item.record) }
}

function recordJson(type: string, id: string, fields: unknown): JsonValue {
	return { type, id, fields: fields as JsonObject }
}
