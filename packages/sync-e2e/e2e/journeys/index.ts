import { clonedInstall } from "./cloned-install"
import { deleteAgainstAnEdit } from "./delete-against-an-edit"
import { existingDataJoinsAndResumes } from "./existing-data-joins-and-resumes"
import type { Journey } from "./journey"
import { lostPasswordRecoveryKey } from "./lost-password-recovery-key"
import { massDeleteHeldThenApproved } from "./mass-delete-held-then-approved"
import { massDeleteHeldThenDenied } from "./mass-delete-held-then-denied"
import { offlineEditsConverge } from "./offline-edits-converge"
import { oneSpaceRestore } from "./one-space-restore"
import { openjotEditShowsInOpenretireBalance } from "./openjot-edit-shows-in-openretire-balance"
import { openjotSplitBalancesInTrialBalance } from "./openjot-split-balances-in-trial-balance"
import { recoveryKeyAndSecondPhone } from "./recovery-key-and-second-phone"
import { relayRestore } from "./relay-restore"

/**
 * Every journey, which each relay kind runs. Each journey gets a fresh world of its own. A journey without
 * `relays` runs on every kind; `one-space-restore` names `durable`, because the self-hosted relay restores
 * only whole databases.
 *
 * `recurring-rent-posted-once` (in this folder) is left out until #1544: the rent is posted once, but the two phones keep
 * different `updated_at` values, which the oracle rightly reports.
 *
 * `openjot-default-books-join-openretire` (in this folder) is left out until #1558: a phone with OpenJot's
 * default categories, both named "Other", joins from OpenRetire, but `sync join` holds `cat_other_spend` for
 * review with `account_name_taken`, because CLI account names are unique across types. `openjotAndCli` renames
 * `cat_other_in` to "Other income" by default, as a workaround, so the journeys above run around it.
 *
 * The three offline both-apps journeys (in this folder) are left out pending two findings from PR 6:
 * `offline-edits-in-both-apps-converge` asserts `sync status` lists `rec_conv` as unpushed after its failed
 * offline push, but the CLI records local edits only at a successful cycle commit, so the dirty-based status
 * cannot list the edit yet; and `settleCli` asserts the phone holds nothing in review, but the phone flags the
 * CLI's genesis `ledger.entity` `00000000-0000-7000-8000-000000000001` as `unmapped` in `sync_review`. With
 * those two assertions bypassed experimentally, all three converge on sqlite (different fields both survive;
 * the later same-field edit wins either way).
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
	openjotEditShowsInOpenretireBalance,
	openjotSplitBalancesInTrialBalance,
]
