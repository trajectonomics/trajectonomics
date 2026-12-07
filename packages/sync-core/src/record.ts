import { concat, equalBytes, expectLength, isWellFormed, type Random, u32be, utf8 } from "./bytes"
import { SyncError } from "./errors"
import { canonicalize, type JsonObject } from "./jcs"
import { LABELS } from "./labels"
import { parseRecord, type RecordPlaintext } from "./record-plaintext"
import { hkdf, hmac, open, SUITE_1, seal } from "./suite"

export const SPACE_ID_BYTES = 16
export const BLIND_ID_BYTES = 16
const KEY_BYTES = 32

/** The record key of an epoch: HKDF(space key, info = record label). */
export function recordKey(spaceKey: Uint8Array): Uint8Array {
	expectLength("space key", spaceKey, KEY_BYTES)
	return hkdf({
		ikm: spaceKey,
		salt: new Uint8Array(0),
		info: utf8(LABELS.record),
		length: KEY_BYTES,
	})
}

/**
 * The blind id of a record: the first 16 bytes of HMAC-SHA256(index key, type ‖ 0x00 ‖ id). The
 * type can't contain the 0x00 separator, or two different records could share one blind id.
 */
export function blindId(indexKey: Uint8Array, type: string, id: string): Uint8Array {
	expectLength("index key", indexKey, KEY_BYTES)
	if (type.includes("\u0000")) {
		throw new SyncError("invalid-input", "a record type can't contain a NUL byte")
	}
	if (!isWellFormed(type) || !isWellFormed(id)) {
		throw new SyncError("invalid-input", "a record type and id must be well-formed Unicode")
	}
	return hmac(indexKey, concat(utf8(type), Uint8Array.of(0), utf8(id))).slice(0, BLIND_ID_BYTES)
}

/** The AAD of a record: suite ‖ space id ‖ epoch (u32 big-endian) ‖ blind id. */
export function recordAad(spaceId: Uint8Array, epoch: number, blind: Uint8Array): Uint8Array {
	expectLength("space id", spaceId, SPACE_ID_BYTES)
	expectLength("blind id", blind, BLIND_ID_BYTES)
	return concat(Uint8Array.of(SUITE_1), spaceId, u32be(epoch), blind)
}

/**
 * Encrypts a record. The plaintext is the JCS of `{v, type, id, fields, device}`, and the result
 * is the blind id plus the stored ciphertext `suite ‖ nonce ‖ AEAD output`.
 */
export function encryptRecord(input: {
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly type: string
	readonly id: string
	readonly fields: JsonObject
	readonly device: string
	readonly random: Random
}): { readonly blindId: Uint8Array; readonly ciphertext: Uint8Array } {
	const blind = blindId(input.indexKey, input.type, input.id)
	const plaintext: RecordPlaintext = {
		v: 1,
		type: input.type,
		id: input.id,
		fields: input.fields,
		device: input.device,
	}
	const ciphertext = seal({
		key: recordKey(input.spaceKey),
		plaintext: utf8(canonicalize(plaintext)),
		aad: recordAad(input.spaceId, input.epoch, blind),
		random: input.random,
	})
	return { blindId: blind, ciphertext }
}

/**
 * Decrypts a record. It throws `authentication-failed` when the space, epoch, blind id or
 * ciphertext has been changed, and `blind-id-mismatch` when the plaintext's type and id don't
 * reproduce the blind id the record was stored under.
 */
export function decryptRecord(input: {
	readonly spaceKey: Uint8Array
	readonly indexKey: Uint8Array
	readonly spaceId: Uint8Array
	readonly epoch: number
	readonly blindId: Uint8Array
	readonly ciphertext: Uint8Array
}): RecordPlaintext {
	expectLength("blind id", input.blindId, BLIND_ID_BYTES)
	const plaintext = open({
		key: recordKey(input.spaceKey),
		sealed: input.ciphertext,
		aad: recordAad(input.spaceId, input.epoch, input.blindId),
	})
	const record = parseRecord(plaintext)
	if (!equalBytes(blindId(input.indexKey, record.type, record.id), input.blindId)) {
		throw new SyncError("blind-id-mismatch", "the record's type and id do not match its blind id")
	}
	return record
}
