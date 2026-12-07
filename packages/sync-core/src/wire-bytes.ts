import { fromBase64url } from "./base64url"
import { fail, type Parsed } from "./wire-fields"
import { WIRE_LIMITS } from "./wire-limits"

/** The characters of an unpadded base64url text of `bytes` bytes, which is ceil(4 × bytes / 3). */
export const base64urlChars = (bytes: number): number => Math.ceil((bytes * 4) / 3)

const CIPHERTEXT_MIN_CHARS = base64urlChars(WIRE_LIMITS.ciphertextMinBytes)
const CIPHERTEXT_MAX_CHARS = base64urlChars(WIRE_LIMITS.ciphertextBytes)

/** Decodes exactly `length` bytes. The text's length is checked before it is decoded, so a huge field costs nothing. */
export function bytesOf(value: unknown, length: number, field: string): Parsed<Uint8Array> {
	if (typeof value !== "string") return fail("bad-field", field)
	if (value.length !== base64urlChars(length)) return fail("bad-length", field)
	const bytes = fromBase64url(value)
	return bytes === undefined ? fail("bad-encoding", field) : bytes
}

/** Decodes a ciphertext of 41 to 65536 bytes, checking its text's length before it is decoded. */
export function ciphertextOf(value: unknown, field: string): Parsed<Uint8Array> {
	if (typeof value !== "string") return fail("bad-field", field)
	if (value.length > CIPHERTEXT_MAX_CHARS) return fail("ciphertext-too-large", field)
	if (value.length < CIPHERTEXT_MIN_CHARS) return fail("ciphertext-too-short", field)
	const bytes = fromBase64url(value)
	return bytes === undefined ? fail("bad-encoding", field) : bytes
}
