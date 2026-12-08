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

/** Setup by sync leaf path. `sync init` gets an empty ledger and its own relay, so each example starts from a new account. */
export const SYNC_SETUPS: Record<string, Setup> = {
	"sync init": { ledger: "empty", relay: "fresh" },
	"sync join": { ledger: "empty", relay: "fresh", steps: SECOND_DEVICE },
	"sync approve": SYNCED,
	"sync pull": SYNCED,
	"sync push": SYNCED,
	"sync status": SYNCED,
}

/** Standard input for each sync example that reads a secret, by its exact command (ADR-0095 §1). */
export const SYNC_STDIN: Record<string, string> = {
	[`${PROGRAM_NAME} sync init`]: SYNC_PASSWORD,
	[`${PROGRAM_NAME} sync init --json`]: SYNC_PASSWORD,
	[`${PROGRAM_NAME} sync join`]: SYNC_PASSWORD,
}
