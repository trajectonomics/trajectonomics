import { concat, equalBytes, expectLength } from "./bytes"
import { SyncError } from "./errors"
import { sha256 } from "./suite"

/** Crockford base32: no I, L, O or U. Decoding also accepts the aliases O→0 and I/L→1. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

const KEY_BYTES = 32
const CHECK_BYTES = 3
const CHARACTERS = 56
const GROUP = 4

/**
 * The 280 bits of a recovery key are the 256-bit key followed by a 24-bit check: the first three
 * bytes of SHA-256(key). A typo fails the check before it is ever tried as a key.
 */
export function recoveryCheck(key: Uint8Array): Uint8Array {
	return sha256(key).subarray(0, CHECK_BYTES)
}

/**
 * Writes a 32-byte key as 56 Crockford base32 characters in 14 groups of four, separated by `-`
 * (ADR 0003, decision 6).
 */
export function encodeRecoveryKey(key: Uint8Array): string {
	expectLength("recovery key", key, KEY_BYTES)
	const bits = concat(key, recoveryCheck(key))
	let text = ""
	for (let index = 0; index < CHARACTERS; index++) {
		text += ALPHABET[readFiveBits(bits, index * 5)] ?? ""
		if ((index + 1) % GROUP === 0 && index + 1 < CHARACTERS) text += "-"
	}
	return text
}

/**
 * Reads a recovery key a person typed. Spaces and `-` are ignored, lowercase is accepted, and the
 * Crockford aliases are mapped. Throws `bad-length` or `bad-character` for input that can't be a
 * key, and `bad-check` when the 24-bit check fails.
 */
export function decodeRecoveryKey(text: string): Uint8Array {
	const cleaned = text.replace(/[\s-]/g, "").toUpperCase()
	if (cleaned.length !== CHARACTERS) {
		throw new SyncError("bad-length", `a recovery key has ${CHARACTERS} characters`)
	}
	const bits = new Uint8Array(KEY_BYTES + CHECK_BYTES)
	for (let index = 0; index < CHARACTERS; index++) {
		const value = ALPHABET.indexOf(canonicalCharacter(cleaned.charAt(index)))
		if (value < 0) throw new SyncError("bad-character", "a recovery key has an invalid character")
		writeFiveBits(bits, index * 5, value)
	}
	const key = bits.slice(0, KEY_BYTES)
	const check = bits.slice(KEY_BYTES)
	if (!equalBytes(check, recoveryCheck(key))) {
		throw new SyncError("bad-check", "the recovery key does not match its check")
	}
	return key
}

function canonicalCharacter(character: string): string {
	if (character === "O") return "0"
	if (character === "I" || character === "L") return "1"
	return character
}

function readFiveBits(bytes: Uint8Array, offset: number): number {
	let value = 0
	for (let bit = 0; bit < 5; bit++) {
		const position = offset + bit
		const byte = bytes[position >> 3] ?? 0
		value = (value << 1) | ((byte >> (7 - (position & 7))) & 1)
	}
	return value
}

function writeFiveBits(bytes: Uint8Array, offset: number, value: number): void {
	for (let bit = 0; bit < 5; bit++) {
		const position = offset + bit
		const set = (value >> (4 - bit)) & 1
		const index = position >> 3
		const shift = 7 - (position & 7)
		const current = bytes[index] ?? 0
		bytes[index] = (current & ~(1 << shift)) | (set << shift)
	}
}
