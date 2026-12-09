import { utf8ToBytes } from "@noble/hashes/utils.js"
import { SyncError } from "./errors"

/**
 * Supplies `length` random bytes. Every module that needs randomness takes one of these from its
 * caller, so the core never reads a clock or an entropy source (ADR 0003, decision 10).
 */
export type Random = (length: number) => Uint8Array

/** Encodes text as UTF-8 bytes. A value that is not text is refused, never coerced. */
export function utf8(text: string): Uint8Array {
	return utf8ToBytes(textOf(text))
}

function textOf(value: string): string {
	if (typeof value !== "string") throw new SyncError("invalid-input", "expected a string")
	return value
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

/** True unless the text has a lone surrogate, which has no UTF-8 encoding and would collapse to U+FFFD. */
export function isWellFormed(text: string): boolean {
	return !LONE_SURROGATE.test(text)
}

/**
 * A variable-length string inside a concatenation: its UTF-8 byte length as a u16 big-endian,
 * then the bytes (ADR 0003, decision 3). Labels and fixed-length ids take no prefix.
 */
export function lengthPrefixed(value: string): Uint8Array {
	const text = textOf(value)
	if (!isWellFormed(text)) {
		throw new SyncError("invalid-input", "a string has a lone surrogate, which has no UTF-8 form")
	}
	const bytes = utf8(text)
	if (bytes.length > 0xffff) {
		throw new SyncError("invalid-input", "a string is longer than 65535 bytes")
	}
	return concat(Uint8Array.of(bytes.length >> 8, bytes.length & 0xff), bytes)
}

/**
 * Concatenates byte strings. This is the one place the spec's `‖` operator is written, so every
 * AAD, signed message and key input is built the same way.
 */
export function concat(...parts: readonly Uint8Array[]): Uint8Array {
	let length = 0
	for (const part of parts) length += part.length
	const out = new Uint8Array(length)
	let offset = 0
	for (const part of parts) {
		out.set(part, offset)
		offset += part.length
	}
	return out
}

/** A safe, non-negative integer encoded as four big-endian bytes (`u32BE`). */
export function u32be(value: number): Uint8Array {
	if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
		throw new SyncError("invalid-input", `expected a u32 integer, got ${String(value)}`)
	}
	const out = new Uint8Array(4)
	new DataView(out.buffer).setUint32(0, value, false)
	return out
}

/** Draws `length` bytes from the caller's random source and checks it returned that many. */
export function drawBytes(random: Random, length: number): Uint8Array {
	const bytes = random(length)
	if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
		throw new SyncError("random-length", `random source must return ${length} bytes`)
	}
	return bytes
}

/** Lowercase hexadecimal of a byte string. */
export function toHex(bytes: Uint8Array): string {
	let out = ""
	for (const byte of bytes) out += byte.toString(16).padStart(2, "0")
	return out
}

/** Parses lowercase or uppercase hexadecimal of even length. */
export function fromHex(hex: string): Uint8Array {
	if (typeof hex !== "string" || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
		throw new SyncError("invalid-input", "expected an even-length hexadecimal string")
	}
	const out = new Uint8Array(hex.length / 2)
	for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
	return out
}

/**
 * Parses lowercase hexadecimal of even length, for hex a relay or another device sent (ADR 0010, decision 4).
 * An uppercase digit is `bad-character`. Odd length and a non-hex character keep `fromHex`'s `invalid-input`.
 */
export function fromLowerHex(hex: string): Uint8Array {
	const bytes = fromHex(hex)
	if (/[A-F]/.test(hex)) {
		throw new SyncError("bad-character", "expected lowercase hexadecimal")
	}
	return bytes
}

/** Compares two byte strings in full. */
export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false
	let diff = 0
	for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
	return diff === 0
}

/** Throws `invalid-input` unless `bytes` is exactly `length` bytes long. */
export function expectLength(name: string, bytes: Uint8Array, length: number): Uint8Array {
	if (bytes.length !== length) {
		throw new SyncError("invalid-input", `${name} must be ${length} bytes, got ${bytes.length}`)
	}
	return bytes
}
