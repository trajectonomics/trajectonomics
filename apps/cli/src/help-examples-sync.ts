import type { Setup, SetupStep } from "./help-examples-setup"
import { PROGRAM_NAME } from "./program-name"

/**
 * The sync password every sync example and setup step reads from stdin. It passes `checkPassword` (ADR-0095 §2) and
 * guards nothing: it is printed here on purpose.
 */
export const SYNC_PASSWORD = "marble quilt fennel orbit sawdust"

/** A setup step's variable with this value names a data directory the runner makes for the leaf and removes after it. */
export const SCRATCH_HOME = "<scratch>"

/** A ledger with sync set up on the leaf's fresh relay: the starting point of a leaf that acts on a synced device. */
const SYNCED: Setup = {
	ledger: "empty",
	relay: "fresh",
	steps: [{ argv: ["sync", "init"], stdin: SYNC_PASSWORD }],
}

/** `sync join` needs a space another device made: a second device with its own ledger, synced on the same relay. */
const SECOND_DEVICE: readonly SetupStep[] = [
	{ argv: ["init"], env: { TRAJ_HOME: SCRATCH_HOME } },
	{ argv: ["sync", "init"], stdin: SYNC_PASSWORD, env: { TRAJ_HOME: SCRATCH_HOME } },
]

/** Steps that set up sync, then make a summary space this device owns, so a listing has a space to show. */
const SYNCED_PLAN: readonly SetupStep[] = [
	{ argv: ["sync", "init"], stdin: SYNC_PASSWORD },
	{
		argv: ["sync", "space", "create", "--kind", "summary", "--name", "Plan", "--my-name", "Alice"],
	},
]

/** Setup by sync leaf path. `sync init` gets an empty ledger and its own relay, so each example starts from a new account. */
export const SYNC_SETUPS: Record<string, Setup> = {
	"sync init": { ledger: "empty", relay: "fresh" },
	"sync join": { ledger: "empty", relay: "fresh", steps: SECOND_DEVICE },
	"sync approve": SYNCED,
	"sync pull": SYNCED,
	"sync push": SYNCED,
	"sync status": SYNCED,
	"sync spaces": { ledger: "empty", relay: "fresh", steps: SYNCED_PLAN },
	"sync space create": SYNCED,
	"sync space summaries": SYNCED,
	"sync shared": SYNCED,
	"sync requests": SYNCED,
	"sync invite": SYNCED,
	"sync members": SYNCED,
	"sync remove": SYNCED,
	"sync accept": SYNCED,
	"sync admit": SYNCED,
	"sync decline": SYNCED,
	"sync join-space": SYNCED,
	"sync leave": SYNCED,
	"sync set-role": SYNCED,
}

/** Standard input for each sync example that reads a secret, by its exact command (ADR-0095 §1). */
export const SYNC_STDIN: Record<string, string> = {
	[`${PROGRAM_NAME} sync init`]: SYNC_PASSWORD,
	[`${PROGRAM_NAME} sync init --json`]: SYNC_PASSWORD,
	[`${PROGRAM_NAME} sync join`]: SYNC_PASSWORD,
	[`${PROGRAM_NAME} sync join-space --my-name Bob`]: "not an invite link\n",
}

/** The exit code each sync example documents where it refuses, by exact command. */
export const SYNC_EXIT: Record<string, number> = {
	[`${PROGRAM_NAME} sync invite --space 0123456789abcdef0123456789abcdef`]: 2,
	[`${PROGRAM_NAME} sync members --space 0123456789abcdef0123456789abcdef`]: 2,
	[`${PROGRAM_NAME} sync remove --space 0123456789abcdef0123456789abcdef --member acct-1 --json`]: 2,
	[`${PROGRAM_NAME} sync accept 0123456789abcdef0123456789abcdef --code 000000`]: 2,
	[`${PROGRAM_NAME} sync admit 0123456789abcdef0123456789abcdef --code 000000`]: 2,
	[`${PROGRAM_NAME} sync decline 0123456789abcdef0123456789abcdef`]: 2,
	[`${PROGRAM_NAME} sync join-space --my-name Bob`]: 2,
	[`${PROGRAM_NAME} sync leave --space 0123456789abcdef0123456789abcdef --json`]: 2,
	[`${PROGRAM_NAME} sync set-role --space 0123456789abcdef0123456789abcdef --member acct-1 --role reader --json`]: 2,
	[`${PROGRAM_NAME} sync space summaries --space 0123456789abcdef0123456789abcdef --none --json`]: 2,
}
