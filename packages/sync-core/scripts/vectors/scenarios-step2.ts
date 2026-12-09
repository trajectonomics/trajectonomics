import type { Definition } from "./scenario-definition"
import { afterDeletionScenarios } from "./scenarios-step2-deletion"
import { lateEnvelopeScenarios } from "./scenarios-step2-envelope"
import { holdPageScenarios } from "./scenarios-step2-hold"
import { pageScenarios } from "./scenarios-step2-pages"
import { releaseScenarios } from "./scenarios-step2-release"
import { restoreScenarios } from "./scenarios-step2-restore"

/**
 * The six hostile-relay rows of step 2 (#1428), one file each by theme: a recheck releases a quarantined
 * clock, an envelope arrives late, a relay restored from a backup, the pages that roll back or jump, and the
 * hold over a split mass change.
 */
export async function stepTwoScenarios(): Promise<Definition[]> {
	return [
		...releaseScenarios(),
		...(await lateEnvelopeScenarios()),
		...restoreScenarios(),
		...pageScenarios(),
		...holdPageScenarios(),
		...(await afterDeletionScenarios()),
	]
}
