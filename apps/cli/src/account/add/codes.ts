import type { ErrorCode } from "../../errors"
import { LEDGER_READ_CODES } from "../../store"

/** The codes `account add` raises across its flag and document forms. */
export const ADD_ERROR_CODES: readonly ErrorCode[] = [
	"AMOUNT_OVERFLOW",
	"INVALID_ACCOUNT_HIERARCHY",
	"INVALID_AMOUNT",
	"INVALID_CURRENCY",
	"INVALID_DATE",
	"NON_LEAF_ACCOUNT",
	"UNKNOWN_ACCOUNT",
	"account_archived",
	"account_name_taken",
	"database_busy",
	"invalid_input",
	"not_found",
	"unsupported_currency",
	"valuation_account_invalid",
	"valuation_against_invalid",
	"valuation_value_negative",
	...LEDGER_READ_CODES,
] as const
