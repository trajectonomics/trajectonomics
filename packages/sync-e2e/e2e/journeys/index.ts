import { clonedInstall } from "./cloned-install"
import { deleteAgainstAnEdit } from "./delete-against-an-edit"
import { existingDataJoinsAndResumes } from "./existing-data-joins-and-resumes"
import type { Journey } from "./journey"
import { lostPasswordRecoveryKey } from "./lost-password-recovery-key"
import { massDeleteHeldThenApproved } from "./mass-delete-held-then-approved"
import { massDeleteHeldThenDenied } from "./mass-delete-held-then-denied"
import { offlineEditsConverge } from "./offline-edits-converge"
import { oneSpaceRestore } from "./one-space-restore"
import { recoveryKeyAndSecondPhone } from "./recovery-key-and-second-phone"
import { relayRestore } from "./relay-restore"

/**
 * Every journey, which each relay kind runs. Each journey gets a fresh world of its own. A journey without
 * `relays` runs on every kind; `one-space-restore` names `durable`, because the self-hosted relay restores
 * only whole databases.
 *
 * `recurring-rent-posted-once` (in this folder) is left out until #1544: the rent is posted once, but the two phones keep
 * different `updated_at` values, which the oracle rightly reports.
 */
export const journeys: readonly Journey[] = [
	recoveryKeyAndSecondPhone,
	offlineEditsConverge,
	deleteAgainstAnEdit,
	lostPasswordRecoveryKey,
	massDeleteHeldThenApproved,
	massDeleteHeldThenDenied,
	existingDataJoinsAndResumes,
	clonedInstall,
	relayRestore,
	oneSpaceRestore,
]
