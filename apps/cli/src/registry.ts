import { feedbackErrorCodes } from "./feedback/error-codes"
import { PROGRAM_NAME } from "./program-name"
import { syncErrorCodes } from "./sync/error-codes"

/** The coarse class of a finished run. Closed: nothing outside this union can be constructed. */
export type ExitCode = 0 | 1 | 2 | 3 | 4 | 5

/**
 * The single source of truth for failures. The envelope's `exitCode`, `run()`'s return value,
 * `traj schema` and the tests all read this table. A code carries exactly one class; a case that
 * seems to need two classes is two codes. CLI codes are snake_case, core codes verbatim.
 */
const table = {
	internal: { exit: 1, message: "Unexpected internal error." },
	invalid_input: { exit: 2, message: "The input is invalid." },
	unknown_command: { exit: 2, message: "Unknown command." },
	unknown_flag: { exit: 2, message: "Unknown flag." },
	unknown_format: { exit: 2, message: "Unknown output format." },
	not_found: { exit: 4, message: "The requested resource was not found." },
	ledger_missing: { exit: 4, message: "The data directory holds no ledger." },
	default_home_refused: {
		exit: 3,
		message: "A development build does not open the default data directory.",
	},
	account_name_taken: { exit: 5, message: "An account with this name already exists." },
	scenario_name_taken: { exit: 5, message: "A scenario with this name already exists." },
	scenario_is_main: { exit: 5, message: "The scenario is the main plan." },
	scenario_changed: { exit: 5, message: "The scenario changed since it was read." },
	unsupported_currency: { exit: 3, message: "The currency is not supported in v1." },
	account_archived: { exit: 3, message: "The account is archived and accepts no postings." },
	same_account: {
		exit: 3,
		message: "A transfer needs two different accounts: from and to name the same one.",
	},
	liability_opening_positive: {
		exit: 3,
		message: "A liability's opening balance is negative: enter the debt as a negative amount.",
	},
	valuation_account_invalid: {
		exit: 3,
		message:
			"Only an asset or a liability can be valued: it has a value that moves without a transaction.",
	},
	valuation_value_negative: {
		exit: 3,
		message: "A liability's value is what it still owes, stated as a positive amount.",
	},
	valuation_against_invalid: {
		exit: 3,
		message:
			"A valuation is posted against an income or equity account in the valued account's currency.",
	},
	external_ref_conflict: {
		exit: 5,
		message: "A transaction with this external reference already exists with other content.",
	},
	database_busy: { exit: 5, message: "The database is busy; another writer holds it." },
	database_corrupt: { exit: 1, message: "The database is not a SQLite database." },
	database_too_new: {
		exit: 5,
		message: `The database was written by a newer ${PROGRAM_NAME}.` as string,
	},
	disk_full: { exit: 1, message: "The disk is full." },
	not_a_directory: { exit: 1, message: "A path is not a directory." },
	permission_denied: { exit: 1, message: "Permission is denied for a file." },
	migration_failed: { exit: 1, message: "The database could not be migrated." },
	output_exists: { exit: 5, message: "The output path already exists." },
	export_failed: { exit: 1, message: "The export could not be written." },
	backup_unreadable: { exit: 1, message: "The backup could not be read." },
	backup_stale: { exit: 3, message: "The backup does not match the data in the ledger." },
	restore_target_not_empty: { exit: 5, message: "The database already holds data." },
	projection_refused: {
		exit: 3,
		message:
			"The projection engine refused its input; details names each problem by code, and VALUE_OVERFLOW means a figure grew past the largest amount the engine can hold.",
	},
	SINGLE_POSTING: { exit: 3, message: "A transaction needs at least two postings." },
	INVALID_AMOUNT: { exit: 3, message: "The amount is not a safe integer of minor units." },
	ZERO_AMOUNT_POSTING: { exit: 3, message: "A posting amount cannot be zero." },
	UNKNOWN_ACCOUNT: { exit: 3, message: "The account does not exist." },
	NON_LEAF_ACCOUNT: { exit: 3, message: "Only a leaf account can take postings." },
	CURRENCY_MISMATCH: { exit: 3, message: "The currency does not match the account's." },
	UNBALANCED_TRANSACTION: { exit: 3, message: "The postings do not sum to zero." },
	INVALID_DATE: { exit: 3, message: "The date is not a real YYYY-MM-DD calendar date." },
	INVALID_CURRENCY: { exit: 3, message: "The currency is not an ISO 4217 code." },
	INVALID_DIMENSION: { exit: 3, message: "A dimension key or value is empty." },
	INVALID_ACCOUNT_HIERARCHY: { exit: 3, message: "The account hierarchy is invalid." },
	NEGATIVE_AMOUNT: { exit: 3, message: "The amount must not be negative." },
	DUPLICATE_TRANSACTION_ID: { exit: 3, message: "The transaction id is already used." },
	REVERSAL_BEFORE_ORIGINAL: {
		exit: 3,
		message: "A reversal cannot be dated before the transaction it reverses.",
	},
	NON_EQUITY_CONTRA: { exit: 3, message: "An opening balance contra must be an equity account." },
	INVALID_PERIOD: { exit: 3, message: "The period's start is after its end." },
	AMOUNT_OVERFLOW: { exit: 3, message: "The total exceeds the safe integer range." },
} as const

/** Every registered failure name, never reused: the base table and each module's own codes. */
export type ErrorCode =
	| keyof typeof table
	| keyof typeof feedbackErrorCodes
	| keyof typeof syncErrorCodes

export const registry: Record<ErrorCode, { exit: ExitCode; message: string }> = {
	...table,
	...feedbackErrorCodes,
	...syncErrorCodes,
}
