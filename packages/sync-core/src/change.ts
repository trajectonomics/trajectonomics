import { concat, expectLength, lengthPrefixed, u32be, utf8 } from "./bytes"
import { sign, verify } from "./ed25519"
import { LABELS } from "./labels"
import { BLIND_ID_BYTES, SPACE_ID_BYTES } from "./record"
import { sha256 } from "./suite"

/** The length of a log head: the SHA-256 of a membership log entry. */
export const LOG_HEAD_BYTES = 32

/**
 * The bytes a change signature covers: change label ‖ space id ‖ u16-prefixed author ‖ epoch ‖ log
 * head ‖ blind id ‖ SHA-256(ciphertext) ‖ cause (ADR 0003, decisions 3 and 4). A cause is one tag
 * byte: `0x00` for no cause, `0x01` then `u32be(n)` for a log entry number `n`, `0x02` for
 * `"restore"`. A number outside 0..0xFFFFFFFF throws `invalid-input`. `cause` is a required key,
 * so a verifier must say which cause it checks and can't skip one by leaving it out.
 */
export function changeMessage(input: {
	readonly spaceId: Uint8Array
	readonly author: string
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly blindId: Uint8Array
	readonly ciphertext: Uint8Array
	readonly cause: number | "restore" | undefined
}): Uint8Array {
	expectLength("space id", input.spaceId, SPACE_ID_BYTES)
	expectLength("log head", input.logHead, LOG_HEAD_BYTES)
	expectLength("blind id", input.blindId, BLIND_ID_BYTES)
	return concat(
		utf8(LABELS.change),
		input.spaceId,
		lengthPrefixed(input.author),
		u32be(input.epoch),
		input.logHead,
		input.blindId,
		sha256(input.ciphertext),
		causeBytes(input.cause),
	)
}

function causeBytes(cause: number | "restore" | undefined): Uint8Array {
	if (cause === undefined) return Uint8Array.of(0x00)
	if (cause === "restore") return Uint8Array.of(0x02)
	return concat(Uint8Array.of(0x01), u32be(cause))
}

/** Signs a change with the author's Ed25519 identity seed. */
export function signChange(input: {
	readonly ed25519Seed: Uint8Array
	readonly spaceId: Uint8Array
	readonly author: string
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly blindId: Uint8Array
	readonly ciphertext: Uint8Array
	readonly cause: number | "restore" | undefined
}): Uint8Array {
	return sign({ seed: input.ed25519Seed, message: changeMessage(input) })
}

/** Verifies a change signature with strict Ed25519. */
export function verifyChange(input: {
	readonly publicKey: Uint8Array
	readonly signature: Uint8Array
	readonly spaceId: Uint8Array
	readonly author: string
	readonly epoch: number
	readonly logHead: Uint8Array
	readonly blindId: Uint8Array
	readonly ciphertext: Uint8Array
	readonly cause: number | "restore" | undefined
}): boolean {
	return verify({
		publicKey: input.publicKey,
		signature: input.signature,
		message: changeMessage(input),
	})
}
