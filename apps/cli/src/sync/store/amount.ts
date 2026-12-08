import { MINOR_DIGITS } from "@trajectonomics/sync-core"
import { malformed } from "./refusal"

function digitsOfCurrency(currency: string): number | undefined {
	return Object.hasOwn(MINOR_DIGITS, currency) ? MINOR_DIGITS[currency] : undefined
}

/**
 * Minor units as the decimal text a leg carries: the currency's own minor digits, debit positive
 * (cli ADR-0095 §4; root ADR 0006, decision 3). `12000` THB is `"120.00"`.
 */
export function amountText(minor: number, currency: string): string {
	const digits = digitsOfCurrency(currency)
	if (digits === undefined) throw new RangeError(`${currency} has no minor-unit count`)
	const text = Math.abs(minor)
		.toString()
		.padStart(digits + 1, "0")
	const sign = minor < 0 ? "-" : ""
	if (digits === 0) return `${sign}${text}`
	return `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`
}

/**
 * The minor units a leg's decimal text holds. Text that is not an amount of this currency (the
 * wrong number of decimal places, a leading zero, a negative zero, or past the safe range) makes
 * the record malformed; nothing is rounded.
 */
export function minorOf(text: string, currency: string): number {
	const digits = digitsOfCurrency(currency)
	if (digits === undefined) return malformed()
	const shape =
		digits === 0 ? /^-?(0|[1-9][0-9]*)$/ : new RegExp(`^-?(0|[1-9][0-9]*)\\.[0-9]{${digits}}$`)
	if (!shape.test(text) || /^-0(\.0+)?$/.test(text)) return malformed()
	const minor = BigInt(text.replace(".", ""))
	const limit = BigInt(Number.MAX_SAFE_INTEGER)
	if (minor > limit || minor < -limit) return malformed()
	return Number(minor)
}
