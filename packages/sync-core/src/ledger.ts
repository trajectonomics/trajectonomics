import { SyncError } from "./errors"

/** Minor units after the point for each currency this ledger knows (cli ADR 0009 is decimal strings). */
export const MINOR_DIGITS: Readonly<Record<string, number>> = Object.freeze({
	THB: 2,
	USD: 2,
	EUR: 2,
	GBP: 2,
	SGD: 2,
	JPY: 0,
	KRW: 0,
})

/** The five account types of ADR 0006 and cli ADR 0017. */
export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const

/** A ledger account's type (ADR 0006, decision 2; cli ADR 0017). */
export type AccountType = (typeof ACCOUNT_TYPES)[number]

/** The account facts a transaction's legs need: its type, and its kind when it has one. */
export type AccountInfo = { readonly type: AccountType; readonly kind?: string }

/** Accounts by id. A leg whose account is absent here is on an unknown account. */
export type AccountIndex = Readonly<Record<string, AccountInfo>>

/** One posting of a transaction. Debit is positive, and `amount` is a decimal string. */
export type Leg = { readonly account: string; readonly amount: string; readonly currency: string }

/** The deduction account kinds a salary transaction may carry (ADR 0006, decision 4). */
export const DEDUCTION_KINDS: readonly string[] = [
	"tax-withheld",
	"social-security",
	"provident-fund",
	"other-deduction",
]

/** True for a currency code with a minor-unit count in `MINOR_DIGITS`. */
export function isKnownCurrency(currency: string): boolean {
	return Object.hasOwn(MINOR_DIGITS, currency)
}

/** The minor-unit count of a currency. Throws `unknown-currency` for a code it does not know. */
export function minorDigits(currency: string): number {
	if (!isKnownCurrency(currency)) {
		throw new SyncError("unknown-currency", "the currency has no minor-unit count")
	}
	return MINOR_DIGITS[currency] ?? 0
}

/**
 * An amount as BigInt minor units, or `null` when the text is not a well-formed amount for the
 * currency: the wrong number of digits after the point, a leading zero, or a negative zero
 * (`-0.00`). A zero amount is well formed and returns `0n`.
 */
export function parseAmount(amount: string, currency: string): bigint | null {
	const digits = minorDigits(currency)
	const fraction = digits === 0 ? "" : `\\.[0-9]{${digits}}`
	if (!new RegExp(`^-?(0|[1-9][0-9]*)${fraction}$`).test(amount)) return null
	const negative = amount.startsWith("-")
	const [whole = "", part = ""] = (negative ? amount.slice(1) : amount).split(".")
	const minor = BigInt(`${whole}${part}`)
	if (negative && minor === 0n) return null
	return negative ? -minor : minor
}
