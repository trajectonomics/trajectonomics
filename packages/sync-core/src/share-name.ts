const EDGE_SPACE = /^\s|\s$/u
const FORBIDDEN_CHARACTER = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/u

/**
 * The name rule of ADR 0010, decision 3: NFC, no white space at either edge, no character of the
 * categories `Cc`, `Cf` (which holds the bidirectional overrides and zero-width joiners), `Cs`, `Co`,
 * `Zl` or `Zp`, and 1 to 64 code points.
 */
export function isShareName(text: unknown): text is string {
	if (typeof text !== "string") return false
	if (text !== text.normalize("NFC") || EDGE_SPACE.test(text)) return false
	if (FORBIDDEN_CHARACTER.test(text)) return false
	const length = [...text].length
	return length >= 1 && length <= 64
}

/** NFC, then with the white space at both ends removed: what a caller stores before it checks the name. */
export function normalizeShareName(text: string): string {
	return text.normalize("NFC").trim()
}
