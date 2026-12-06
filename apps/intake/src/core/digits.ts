/**
 * The guard of ADR 0001, decision 7. The text is read as whitespace-separated tokens (a line break
 * is whitespace too). Amounts, times and dates are exempt. Every other token that holds a decimal
 * digit is numeric: it must hold no letter, and numeric tokens form a run that may keep four digits
 * at most. A separator token (no digit, no letter, not a masked word) sits inside a run without
 * ending it, so `081 - 234 - 5678` is one run. The phone's masker reads text the same way, masks
 * every letter in a numeric token and leaves at most four digits in a run, so the guard accepts
 * exactly what it produces.
 */

// An amount never starts with a zero followed by a digit; a Thai phone number always does, so
// `081,234,567` and `0812345.67` are not amounts.
const EXEMPT = [
	/^(?!0\d)\d{1,3}(,\d{3}){1,2}(\.\d{2})?$/,
	/^(?!0\d)\d{1,7}\.\d{2}$/,
	/^\d{1,2}:\d{2}(:\d{2})?$/,
	/^\d{1,2}\/\d{1,2}\/\d{2,4}$/,
	/^\d{4}-\d{2}-\d{2}$/,
]

/** The only things an exempt token may carry around its number: a currency mark and punctuation. */
const LEADING = /^(?:THB|฿|[("'[])+/iu
const TRAILING = /(?:บาท|THB|฿|[)"'\],.;:])+$/iu

const TOKEN = /\S+/gu
const DIGIT = /\p{Nd}/gu
const LETTER = /\p{L}/u
/** A word the masker replaced. It ends a run, as the word it replaced did. */
const MASKED_WORD = /^•+$/u
/** The most digits a run may keep. */
const RUN_LIMIT = 4

/**
 * True when a token, once a leading or trailing currency mark and punctuation are stripped, is an
 * amount, time or date. Digits alone are never exempt: a bare `234` would split `081 234 5678` into
 * safe pieces. A letter anywhere else (`SOMCHAI14:22`) makes the token not exempt.
 */
export function isExempt(token: string): boolean {
	const core = token.replace(LEADING, "").replace(TRAILING, "")
	if (core === "" || /^[0-9]+$/u.test(core)) return false
	return EXEMPT.some((pattern) => pattern.test(core))
}

function digitCount(token: string): number {
	return (token.match(DIGIT) ?? []).length
}

/**
 * A token's part in a run: it ends one, it sits inside one without adding digits (a separator such
 * as `-`, `/`, `|` or an invisible character), it may not be stored at all, or it adds its digits.
 */
function kindOf(token: string): "ends" | "separates" | "mixed" | number {
	const count = digitCount(token)
	if (count === 0) return LETTER.test(token) || MASKED_WORD.test(token) ? "ends" : "separates"
	if (isExempt(token)) return "ends"
	return LETTER.test(token) ? "mixed" : count
}

type Run = { tokens: string[]; digits: number }

/** Reads one more token: the run it leaves open, or the text to refuse. */
function step(run: Run, token: string): Run | string {
	const kind = kindOf(token)
	if (kind === "mixed") return token
	if (kind === "separates") return run
	if (kind === "ends")
		return run.digits > RUN_LIMIT ? run.tokens.join(" ") : { tokens: [], digits: 0 }
	run.tokens.push(token)
	run.digits += kind
	return run
}

/**
 * The first part of the text that may not be stored, or null when it is safe: a numeric token that
 * still holds a letter (`Somchai1234`, `xxx-x-x1234-x`), or a run of five digits or more, joined
 * across spaces, line breaks and separators (`081 234 5678`, `1234\n5678`, `081 - 234 - 5678`).
 */
export function unmaskedRun(text: string): string | null {
	let run: Run = { tokens: [], digits: 0 }
	for (const match of text.matchAll(TOKEN)) {
		const next = step(run, match[0] ?? "")
		if (typeof next === "string") return next
		run = next
	}
	return run.digits > RUN_LIMIT ? run.tokens.join(" ") : null
}
