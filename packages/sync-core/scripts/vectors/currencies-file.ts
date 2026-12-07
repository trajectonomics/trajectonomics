import { MINOR_DIGITS } from "../../src/index"

/**
 * The `currencies.json` table: each active ISO 4217 code with a minor-unit count, and that count
 * (ADR 0006, decision 3). The Rust client reads this same table, so both sides refuse the same codes.
 */
export function currenciesFile(): object {
	const minorDigits = Object.fromEntries(
		Object.entries(MINOR_DIGITS).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
	)
	return {
		note: "Each active ISO 4217 currency code with a minor-unit count, and that count (ADR 0006, decision 3). Codes with N.A. (no minor unit: the SDR, the precious metals, the bond units, XXX and XTS) are not listed, so a leg in them is unknown-currency. Generated from src/currencies.ts.",
		minorDigits,
	}
}
