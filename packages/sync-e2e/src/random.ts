import { WORDS } from "./words"

/** `bytes` random bytes as lowercase hex: 64 characters for 32 bytes. */
export function randomHex(bytes: number): string {
	return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("hex")
}

/** A whole number from `min` to `max`, both included. */
export function randomInt(min: number, max: number): number {
	const [value = 0] = crypto.getRandomValues(new Uint32Array(1))
	return min + (value % (max - min + 1))
}

/** One item of a list, chosen at random. */
export function pick<T>(items: readonly T[]): T {
	if (items.length === 0) throw new RangeError("pick needs a non-empty list")
	const item = items[randomInt(0, items.length - 1)]
	if (item === undefined) throw new RangeError("pick chose outside the list")
	return item
}

/** A tag of uppercase letters and digits, without look-alike characters, so it never reads as a word. */
export function randomTag(length: number): string {
	const alphabet = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
	const bytes = crypto.getRandomValues(new Uint8Array(length))
	return Array.from(bytes, (byte) => alphabet.charAt(byte % alphabet.length)).join("")
}

/**
 * A sync password: `words` random words joined by hyphens, then four random digits. Six words from
 * this list clear OpenJot's rule (12 code points at least and a zxcvbn score of 4).
 */
export function randomPassphrase(words: number): string {
	const chosen = Array.from({ length: words }, () => pick(WORDS))
	return `${chosen.join("-")}-${randomInt(1000, 9999)}`
}
