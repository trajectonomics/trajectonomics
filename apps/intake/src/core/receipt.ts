/** The receipt formats and the one input that is hashed, per ADR 0001, decisions 3 and 4. */

/** A receipt id: 16 random bytes, base64url, 22 characters. */
export const RECEIPT_ID_BYTES = 16
/** A receipt secret: 32 random bytes, base64url, 43 characters. */
export const RECEIPT_SECRET_BYTES = 32

export const RECEIPT_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/
export const RECEIPT_SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

/** Base64url without padding, from raw bytes. */
export function base64url(bytes: Uint8Array): string {
	let out = ""
	for (let index = 0; index < bytes.length; index += 3) {
		const first = bytes[index] ?? 0
		const second = bytes[index + 1]
		const third = bytes[index + 2]
		out += ALPHABET[first >> 2]
		out += ALPHABET[((first & 3) << 4) | ((second ?? 0) >> 4)]
		if (second !== undefined) out += ALPHABET[((second & 15) << 2) | ((third ?? 0) >> 6)]
		if (third !== undefined) out += ALPHABET[third & 63]
	}
	return out
}

/** The public receipt id, from 16 random bytes. */
export function receiptId(bytes: Uint8Array): string {
	return base64url(bytes)
}

/** The receipt secret, from 32 random bytes. */
export function receiptSecret(bytes: Uint8Array): string {
	return base64url(bytes)
}

/** The only input whose SHA-256 is stored: the secret string, never the id or the row. */
export function receiptHashInput(secret: string): string {
	return secret
}

/** Lowercase hex, from raw bytes. */
export function toHex(bytes: Uint8Array): string {
	let out = ""
	for (const byte of bytes) out += byte.toString(16).padStart(2, "0")
	return out
}
