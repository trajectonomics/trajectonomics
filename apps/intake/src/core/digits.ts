/**
 * The digit guard of ADR 0001, decision 7: refuses any run of five digits or more after the
 * masker's kept amounts, times and dates are taken out.
 */

const EXEMPT = [
	/^\d{1,3}(,\d{3}){0,2}(\.\d{2})?$/,
	/^\d{1,7}\.\d{2}$/,
	/^\d{1,2}:\d{2}(:\d{2})?$/,
	/^\d{1,2}\/\d{1,2}\/\d{2,4}$/,
	/^\d{4}-\d{2}-\d{2}$/,
]

const TOKEN = /[^ \t]+/gu
const RUN = /[\p{Nd}xX*•\p{L}]+(?:(?:[-./()+\u00A0 ])[\p{Nd}xX*•\p{L}]+)*/gu
const DIGIT = /\p{Nd}/gu

/** True when a token, once its outer non-digits are stripped, is an amount, time or date. */
function isExempt(token: string): boolean {
	const core = token.replace(/^\D+/u, "").replace(/\D+$/u, "")
	if (core === "") return false
	// A bare digit run is never exempt: an exempt 3-digit token would break a phone number's
	// space-joined run into safe pieces, so the amount patterns count only with their punctuation.
	if (/^\d+$/u.test(core)) return false
	return EXEMPT.some((pattern) => pattern.test(core))
}

/** The line with every exempt token replaced by a line break, so it never joins a neighbour. */
function withoutExemptTokens(line: string): string {
	let out = ""
	let last = 0
	for (const match of line.matchAll(TOKEN)) {
		const index = match.index ?? 0
		const token = match[0] ?? ""
		out += line.slice(last, index)
		out += isExempt(token) ? "\n" : token
		last = index + token.length
	}
	return out + line.slice(last)
}

function digitCount(run: string): number {
	return (run.match(DIGIT) ?? []).length
}

/** The first run of five digits or more, or null when the text is safe to store. */
export function unmaskedRun(text: string): string | null {
	for (const line of text.split("\n")) {
		for (const match of withoutExemptTokens(line).matchAll(RUN)) {
			const run = match[0] ?? ""
			if (digitCount(run) >= 5) return run
		}
	}
	return null
}
