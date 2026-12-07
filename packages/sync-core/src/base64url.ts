const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

/** Unpadded base64url (RFC 4648 §5), the encoding of every binary field on the wire (ADR 0002, decision 5). */
export function toBase64url(bytes: Uint8Array): string {
	let out = ""
	for (let i = 0; i < bytes.length; i += 3) {
		const chunk = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
		const count = Math.min(3, bytes.length - i)
		for (let j = 0; j <= count; j++) out += ALPHABET.charAt((chunk >> (18 - 6 * j)) & 63)
	}
	return out
}

/**
 * The bytes of an unpadded base64url string, or `undefined` unless the text is exactly the
 * canonical encoding of those bytes. The canonical check refuses non-zero padding bits, so each
 * byte string has one spelling.
 */
export function fromBase64url(text: string): Uint8Array | undefined {
	let acc = 0
	let bits = 0
	const out: number[] = []
	for (const char of text) {
		const value = ALPHABET.indexOf(char)
		if (value < 0) return undefined
		acc = ((acc << 6) | value) & 0xffffff
		bits += 6
		if (bits >= 8) {
			bits -= 8
			out.push((acc >> bits) & 0xff)
		}
	}
	const bytes = Uint8Array.from(out)
	return toBase64url(bytes) === text ? bytes : undefined
}
