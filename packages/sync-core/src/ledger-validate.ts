import type { JsonObject, JsonValue } from "./jcs"
import type { AccountIndex } from "./ledger"
import { checkLegs } from "./ledger-legs"
import { type FieldType, fits, type Problem, type Validation, verdict } from "./ledger-problem"

const TRANSACTION_FIELD_TYPES: Readonly<Record<string, FieldType>> = {
	entity: "string",
	memo: "string",
	payee: "string",
	external_ref: "string",
	shape: "string",
	tags: "string-list",
	deleted: "boolean",
}

/**
 * Checks one transaction's plain values (ADR 0006, decision 3). With `accounts`, a leg on an
 * account that is not listed is reported too. Unknown fields and `<app>.<field>` fields are not
 * checked. Pass `undefined` to skip the account check.
 */
export function validateTransaction(values: JsonObject, accounts?: AccountIndex): Validation {
	const problems: Problem[] = []
	if (!isCalendarDate(values["date"])) problems.push({ code: "bad-date", field: "date" })
	const time = values["time"]
	if (time !== undefined && time !== null && !isTimeOfDay(time)) {
		problems.push({ code: "bad-time", field: "time" })
	}
	checkFieldTypes(values, TRANSACTION_FIELD_TYPES, problems)
	checkLegs(values["legs"], accounts, problems)
	return verdict(problems)
}

/**
 * Checks a type table against the values that are present. An absent value passes, and so does
 * `null`, which clears an optional field (ADR 0006, decision 3), except on a boolean such as
 * `deleted` or `archived`, which is always true or false. A required field is checked by its caller.
 */
export function checkFieldTypes(
	values: JsonObject,
	types: Readonly<Record<string, FieldType>>,
	problems: Problem[],
): void {
	for (const [name, type] of Object.entries(types)) {
		const value = values[name]
		const cleared = value === null && type !== "boolean"
		if (value !== undefined && !cleared && !fits(value, type)) {
			problems.push({ code: "bad-field", field: name })
		}
	}
}

function isCalendarDate(value: JsonValue | undefined): boolean {
	const match = typeof value === "string" ? /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value) : null
	if (match === null) return false
	const year = Number(match[1])
	const month = Number(match[2])
	const day = Number(match[3])
	return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
}

function daysInMonth(year: number, month: number): number {
	if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
	return [4, 6, 9, 11].includes(month) ? 30 : 31
}

function isTimeOfDay(value: JsonValue): boolean {
	return typeof value === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)
}
