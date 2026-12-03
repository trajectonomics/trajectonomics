/**
 * The digit guard of ADR 0001, decision 7. A line is read as whitespace-separated tokens; amounts,
 * times and dates are exempt; the other tokens that hold a decimal digit form runs with their
 * numeric neighbours, and a run of five digits or more is refused. The phone's masker reads text the
 * same way and leaves at most four digits in a run, so the guard accepts exactly what it produces.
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

const TOKEN = /\S+/gu
const DIGIT = /\p{Nd}/gu
/** The most digits a run may keep. */
const RUN_LIMIT = 4

/**
 * True when a token, once its leading and trailing non-digits are stripped, is an amount, time or
 * date. Digits alone are never exempt: a bare `234` would split `081 234 5678` into safe pieces.
 */
export function isExempt(token: string): boolean {
	const core = token.replace(/^[^0-9]+/u, "").replace(/[^0-9]+$/u, "")
	if (core === "" || /^[0-9]+$/u.test(core)) return false
	return EXEMPT.some((pattern) => pattern.test(core))
}

function digitCount(token: string): number {
	return (token.match(DIGIT) ?? []).length
}

/** The numeric runs of one line: each run is its tokens and their digit count. */
function runsOf(line: string): { tokens: string[]; digits: number }[] {
	const runs: { tokens: string[]; digits: number }[] = []
	let current: { tokens: string[]; digits: number } = { tokens: [], digits: 0 }
	for (const match of line.matchAll(TOKEN)) {
		const token = match[0] ?? ""
		const count = digitCount(token)
		if (count === 0 || isExempt(token)) {
			if (current.tokens.length > 0) runs.push(current)
			current = { tokens: [], digits: 0 }
			continue
		}
		current.tokens.push(token)
		current.digits += count
	}
	if (current.tokens.length > 0) runs.push(current)
	return runs
}

/** The first run of five digits or more, joined by single spaces, or null when the text is safe. */
export function unmaskedRun(text: string): string | null {
	for (const line of text.split("\n")) {
		const run = runsOf(line).find((candidate) => candidate.digits > RUN_LIMIT)
		if (run !== undefined) return run.tokens.join(" ")
	}
	return null
}
