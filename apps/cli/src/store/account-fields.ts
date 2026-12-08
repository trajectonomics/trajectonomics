import type { AccountType } from "@trajectonomics/core/ledger"
import { type AppError, fail } from "../errors"
import { supportedCurrency } from "./money"

// Keyed by the core's type, so a type the core adds fails typecheck until it is listed here.
const TYPES: Record<AccountType, null> = {
	asset: null,
	liability: null,
	equity: null,
	income: null,
	expense: null,
}

/**
 * Every account type, in a fixed order. The core types `type` but does not check it at runtime,
 * so the store and the importer do. The schema's CHECK constraint is the database's own copy.
 */
export const ACCOUNT_TYPES = Object.keys(TYPES) as readonly AccountType[]

export function isAccountType(value: unknown): value is AccountType {
	return typeof value === "string" && Object.hasOwn(TYPES, value)
}

/**
 * The checks an account's own fields pass before any row is written: a name, a known type, a
 * supported currency. A local create and a synced account run them alike (cli ADR-0095 §6).
 */
export function accountFieldRefusal(input: {
	name: string
	type: unknown
	currency: string
}): AppError | undefined {
	if (input.name === "") return fail("invalid_input", { path: "name", message: "name is empty" })
	if (!isAccountType(input.type)) {
		const message = `type: must be one of ${ACCOUNT_TYPES.join(", ")}`
		return fail("invalid_input", { path: "type", message })
	}
	return supportedCurrency(input.currency) ?? undefined
}
