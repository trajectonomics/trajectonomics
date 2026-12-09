import type { Definition } from "./scenario-definition"
import { exemptionScenarios } from "./scenarios-step3-firstpull"
import { heldScenarios } from "./scenarios-step3-held"
import { recheckScenarios } from "./scenarios-step3-recheck"
import { supersedeScenarios } from "./scenarios-step3-supersede"
import { waitingSupersedeScenarios } from "./scenarios-step3-supersede-waiting"

/**
 * The hostile-relay rows of step 3 (#1554): supersede on a pull, and what a recheck verdicts and keeps.
 * The push-side state a new generation drops has no scenario steps, so the engines' own tests pin it
 * (see `packages/sync-core/README.md`, "Engine rules no scenario pins").
 */
export async function stepThreeScenarios(): Promise<Definition[]> {
	return [
		...supersedeScenarios(),
		...waitingSupersedeScenarios(),
		...heldScenarios(),
		...(await recheckScenarios()),
		...exemptionScenarios(),
	]
}
