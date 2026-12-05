import { existsSync } from "node:fs"
import type { Env } from "./command"
import { defaultHomeRefusal } from "./data-directory"
import { type AppError, fail, isAppError } from "./errors"
import { PROGRAM_NAME } from "./program-name"
import { ledgerPaths } from "./store/ledger-file"

/**
 * A failure that cannot involve a ledger: its own hint is the whole answer. Naming `traj init`
 * on an unknown flag or an internal error would be noise, not a way out.
 */
const LEDGER_FREE_CODES = new Set([
	"internal",
	"unknown_command",
	"unknown_flag",
	"unknown_format",
	"default_home_refused",
])

/** Root commands whose job never opens an existing ledger. */
const LEDGER_FREE_COMMANDS = new Set([
	"help",
	"version",
	"schema",
	"telemetry",
	"init",
	"restore",
	"feedback",
])

/** The sentence added when the data directory holds no ledger, or `undefined` when it does. */
function noLedgerSentence(env: Env): string | undefined {
	// A development build with no TRAJ_HOME already refuses in its own words; leave that alone.
	if (isAppError(defaultHomeRefusal(env))) return undefined
	const paths = ledgerPaths(env)
	// The same check `openStore` makes before it raises `ledger_missing`. Never open or create one.
	return existsSync(paths.database)
		? undefined
		: `No ledger yet at ${paths.directory}: run ${PROGRAM_NAME} init first.`
}

/**
 * Names `traj init` on a command's failure when no ledger exists yet. Flag validation can fail
 * before a command opens the store, so the `ledger_missing` hint alone never reaches a newcomer:
 * a bare `traj balance` says which flag is missing, and now also where to start. Extends the
 * existing `hint` text, so the JSON envelope keeps exactly the fields it always had.
 */
export function withInitHint(error: AppError, env: Env, command?: string): AppError {
	if (LEDGER_FREE_CODES.has(error.body.code)) return error
	// An incomplete command line never reached a leaf, so no ledger was needed of it.
	if (command === undefined || command === "") return error
	const root = command.split(" ")[0] ?? ""
	if (LEDGER_FREE_COMMANDS.has(root)) return error
	const existing = error.body.hint
	if (existing?.includes(`${PROGRAM_NAME} init`) === true) return error
	const added = noLedgerSentence(env)
	if (added === undefined) return error
	return fail(error.body.code, {
		message: error.body.message,
		...(error.body.path === undefined ? {} : { path: error.body.path }),
		hint: existing === undefined ? added : `${existing} ${added}`,
		...(error.body.details === undefined ? {} : { details: error.body.details }),
		cause: error.cause,
	})
}
