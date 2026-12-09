import type { Definition } from "./scenario-definition"
import { causeScenarios } from "./scenarios-step2-cause"
import { afterDeletionScenarios } from "./scenarios-step2-deletion"
import { lateEnvelopeScenarios } from "./scenarios-step2-envelope"
import { holdPageScenarios } from "./scenarios-step2-hold"
import { noopOriginScenarios } from "./scenarios-step2-noop-origin"
import { pageScenarios } from "./scenarios-step2-pages"
import { releaseScenarios } from "./scenarios-step2-release"
import { resignScenarios } from "./scenarios-step2-resign"
import { restoreScenarios } from "./scenarios-step2-restore"
import { settleScenarios } from "./scenarios-step2-settle"

/**
 * The hostile-relay rows of step 2 (#1428), one file each by theme: a recheck releases a quarantined
 * clock, an envelope arrives late, a relay restored from a backup, the pages that roll back or jump, the
 * hold over a split mass change, and the settle that re-checks each author and honours only a genuine cause.
 */
export async function stepTwoScenarios(): Promise<Definition[]> {
	return [
		...releaseScenarios(),
		...(await lateEnvelopeScenarios()),
		...restoreScenarios(),
		...pageScenarios(),
		...holdPageScenarios(),
		...settleScenarios(),
		...causeScenarios(),
		...resignScenarios(),
		...noopOriginScenarios(),
		...(await afterDeletionScenarios()),
	]
}
