import { MINOR_DIGITS } from "@trajectonomics/sync-core"

/** The largest minor-unit magnitude the shared ledger accepts, as in sync-core's `parseAmount`. */
const MAX_MINOR = BigInt(Number.MAX_SAFE_INTEGER)

/**
 * An amount as decimal text to minor-unit bigint, or `null` when the text or currency is not one the
 * shared ledger accepts. The rule is sync-core's `parseAmount`, restated over the same digit table
 * because the parser itself is not exported to apps.
 */
export function toMinor(amount: string, currency: string): bigint | null {
	const digits = MINOR_DIGITS[currency]
	if (digits === undefined) return null
	const fraction = digits === 0 ? "" : `\\.[0-9]{${digits}}`
	if (!new RegExp(`^-?(0|[1-9][0-9]*)${fraction}$`).test(amount)) return null
	const negative = amount.startsWith("-")
	const [whole = "", part = ""] = (negative ? amount.slice(1) : amount).split(".")
	const minor = BigInt(`${whole}${part}`)
	if ((negative && minor === 0n) || minor > MAX_MINOR) return null
	return negative ? -minor : minor
}

/** Minor units back to decimal text with the currency's digits: `480000n` THB is `"4800.00"`, JPY has no point. */
export function toDecimal(minor: bigint, currency: string): string {
	const digits = MINOR_DIGITS[currency] ?? 0
	const sign = minor < 0n ? "-" : ""
	const text = (minor < 0n ? -minor : minor).toString()
	if (digits === 0) return `${sign}${text}`
	const padded = text.padStart(digits + 1, "0")
	return `${sign}${padded.slice(0, -digits)}.${padded.slice(-digits)}`
}
