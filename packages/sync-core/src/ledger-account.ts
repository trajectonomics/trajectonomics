import type { JsonObject } from "./jcs"
import { ACCOUNT_TYPES, isKnownCurrency } from "./ledger"
import { type FieldType, type Problem, type Validation, verdict } from "./ledger-problem"
import { checkFieldTypes } from "./ledger-validate"

const ACCOUNT_FIELD_TYPES: Readonly<Record<string, FieldType>> = {
	names: "string-map",
	kind: "string",
	parent: "string",
	archived: "boolean",
	entity: "string",
	display: "object",
	merged_into: "string",
}

/**
 * Checks one account's plain values (ADR 0006, decision 2). `name`, `type` and `currency` are
 * required. An unknown currency is reported as `unknown-currency`. Other fields are type-checked
 * when present, and `<app>.<field>` fields are not checked.
 */
export function validateAccount(values: JsonObject): Validation {
	const problems: Problem[] = []
	if (typeof values["name"] !== "string") problems.push({ code: "bad-field", field: "name" })
	checkType(values["type"], problems)
	checkCurrency(values["currency"], problems)
	checkFieldTypes(values, ACCOUNT_FIELD_TYPES, problems)
	return verdict(problems)
}

function checkType(type: unknown, problems: Problem[]): void {
	const known = typeof type === "string" && (ACCOUNT_TYPES as readonly string[]).includes(type)
	if (!known) problems.push({ code: "bad-field", field: "type" })
}

function checkCurrency(currency: unknown, problems: Problem[]): void {
	if (typeof currency !== "string") {
		problems.push({ code: "bad-field", field: "currency" })
	} else if (!isKnownCurrency(currency)) {
		problems.push({ code: "unknown-currency", field: "currency" })
	}
}
