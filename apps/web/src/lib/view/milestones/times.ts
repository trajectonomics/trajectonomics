/**
 * A multiple's times as the form's text, and back, by string operations only: the digits without the point are `num`, and
 * `den` is 1, 10 or 100 by the number of decimal places (sim ADR 0012). No money and no multiple is worked out here.
 */

/** How many decimal places a `den` states, or null for one the form cannot show. */
export function placesOf(den: number): number | null {
	if (den === 1) return 0
	if (den === 10) return 1
	if (den === 100) return 2
	return null
}

/** The text of a stored `num / den`: `25` and 1 is "25", 275 and 10 is "27.5", 25 and 100 is "0.25". A den the form cannot show stays a ratio. */
export function timesText(num: number, den: number): string {
	const places = placesOf(den)
	if (places === null) return `${num}/${den}`
	if (places === 0) return String(num)
	const digits = String(num).padStart(places + 1, "0")
	return `${digits.slice(0, -places)}.${digits.slice(-places)}`
}

/** The outcome of reading times: the `num` and `den` it states, or null when the text is not digits with at most two places. */
export interface Times {
	readonly num: number
	readonly den: number
}

/**
 * The `num` and `den` of typed times, or null for text that is not digits with at most two decimal places. "25" is 25/1,
 * "27.5" is 275/10 and "0.25" is 25/100.
 */
export function timesOf(text: string): Times | null {
	const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim())
	if (match === null) return null
	const whole = match[1] ?? ""
	const fraction = match[2] ?? ""
	return {
		num: Number(whole + fraction),
		den: 10 ** fraction.length,
	}
}
