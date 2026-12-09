import { fromBase64url } from "./base64url"
import type { JsonObject, JsonValue } from "./jcs"
import { isKnownCurrency, parseAmount } from "./ledger"
import type { Problem } from "./ledger-problem"
import { hexOfLength } from "./log-entry"

/** A `bad-field` problem naming a record field, or `id` for the record's id. */
export function badField(key: string): Problem {
	return { code: "bad-field", field: key }
}

/** The problems for keys the type does not name, and for named keys it requires and lacks. */
export function keysProblems(
	values: JsonObject,
	required: readonly string[],
	optional: readonly string[] = [],
): Problem[] {
	const missing = required.filter((key) => !Object.hasOwn(values, key))
	const unknown = Object.keys(values).filter(
		(key) => !required.includes(key) && !optional.includes(key),
	)
	return [...missing, ...unknown].map(badField)
}

/** Adds a problem when the field is present and fails its check. A missing field is `keysProblems`'s. */
export function field(
	values: JsonObject,
	key: string,
	ok: (value: JsonValue) => boolean,
	problems: Problem[],
): void {
	const value = Object.hasOwn(values, key) ? values[key] : undefined
	if (value !== undefined && !ok(value)) problems.push(badField(key))
}

/** The currency as a known code, or `undefined` with a problem added. A missing currency is `keysProblems`'s. */
export function currencyProblems(values: JsonObject, problems: Problem[]): string | undefined {
	if (!Object.hasOwn(values, "currency")) return undefined
	const currency = values["currency"]
	if (typeof currency !== "string") {
		problems.push(badField("currency"))
		return undefined
	}
	if (!isKnownCurrency(currency)) {
		problems.push({ code: "unknown-currency", field: "currency" })
		return undefined
	}
	return currency
}

/** An amount field, which must parse in the currency at its minor units (ADR 0006). */
export function amountField(
	values: JsonObject,
	key: string,
	currency: string,
	problems: Problem[],
): void {
	const present = Object.hasOwn(values, key)
	if (present && amountOf(values[key], currency) === undefined) {
		problems.push({ code: "bad-amount", field: key })
	}
}

/** An amount as minor units: a string that parses in a known currency, or `undefined`. */
export function amountOf(value: JsonValue | undefined, currency: string): bigint | undefined {
	if (typeof value !== "string" || !isKnownCurrency(currency)) return undefined
	return parseAmount(value, currency) ?? undefined
}

/** A calendar day as `YYYY-MM-DD`, which must name a real date (ADR 0010, decision 6). */
export function isDay(value: JsonValue): boolean {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const year = Number(value.slice(0, 4))
	const month = Number(value.slice(5, 7))
	const day = Number(value.slice(8, 10))
	return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month)
}

/** A calendar month as `YYYY-MM`. */
export function isMonth(value: unknown): boolean {
	return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

/** A non-negative decimal with at most two fraction digits, such as `6` or `3.5` (ADR 0010, decision 6). */
export function isMonthsText(value: JsonValue): boolean {
	return typeof value === "string" && /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(value)
}

/** Lowercase hex of exactly `bytes` bytes. */
export function isHex(value: unknown, bytes: number): boolean {
	return hexOfLength(value, bytes) !== undefined
}

/** Canonical unpadded base64url of exactly `bytes` bytes. */
export function isBase64url(value: unknown, bytes: number): boolean {
	return secretBytesOf(value, bytes) !== undefined
}

/** A positive safe integer, such as a count of milliseconds. */
export function isPositiveInteger(value: JsonValue): boolean {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

/** The bytes of a canonical base64url string of exactly `bytes` bytes (32 by default), or `undefined`. */
export function secretBytesOf(value: unknown, bytes = 32): Uint8Array | undefined {
	if (typeof value !== "string") return undefined
	const decoded = fromBase64url(value)
	return decoded !== undefined && decoded.length === bytes ? decoded : undefined
}

function daysIn(year: number, month: number): number {
	if (month === 2) {
		const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
		return leap ? 29 : 28
	}
	return [4, 6, 9, 11].includes(month) ? 30 : 31
}
