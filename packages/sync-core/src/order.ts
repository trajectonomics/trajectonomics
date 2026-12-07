import { utf8 } from "./bytes"

/**
 * Orders two strings by their UTF-8 bytes, which is how Rust's `str` compares. JavaScript's `<`
 * compares UTF-16 code units, and the two disagree once a string leaves the Basic Multilingual
 * Plane ("Ａ" U+FF21 against "😀" U+1F600), so every order two clients must agree on uses this
 * (ADR 0006, decision 5).
 */
export function compareUtf8(left: string, right: string): number {
	const a = utf8(left)
	const b = utf8(right)
	const length = Math.min(a.length, b.length)
	for (let i = 0; i < length; i++) {
		const difference = (a[i] as number) - (b[i] as number)
		if (difference !== 0) return difference < 0 ? -1 : 1
	}
	return a.length === b.length ? 0 : a.length < b.length ? -1 : 1
}
