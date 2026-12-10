import { isDeepStrictEqual } from "node:util"
import { expandInputs } from "../../src/vector-inputs"
import { LOG_DEFS } from "./log-defs"
import type { Definition } from "./scenario-definition"
import { runScenario } from "./scenario-device"
import type { Outcome, Scenario } from "./scenario-types"
import { bindingScenarios } from "./scenarios-binding"
import { bundleScenarios } from "./scenarios-bundles"
import { changeScenarios } from "./scenarios-changes"
import { clockScenarios } from "./scenarios-clock"
import { deletionScenarios } from "./scenarios-deletion"
import { echoScenarios } from "./scenarios-echo"
import { envelopeScenarios } from "./scenarios-envelope"
import { firstPullScenarios } from "./scenarios-first-pull"
import { logScenarios } from "./scenarios-log"
import { memberScenarios } from "./scenarios-members"
import { outsiderScenarios } from "./scenarios-outsiders"
import { relayScenarios } from "./scenarios-relay"
import { rollbackScenarios } from "./scenarios-rollback"
import { splitScenarios } from "./scenarios-split"
import { stepTwoScenarios } from "./scenarios-step2"
import { stepThreeScenarios } from "./scenarios-step3"
import { approveScenarios } from "./scenarios-step3-approve"
import { demotedAdminScenarios } from "./scenarios-step3-demoted"
import { generationScenarios } from "./scenarios-step3-generation"
import { inviteScenarios } from "./scenarios-step4-invite"
import { UNTESTED, UNTESTED_NOTE } from "./scenarios-untested"
import { writerScenarios } from "./scenarios-writers"

async function definitions(): Promise<Definition[]> {
	return [
		...bundleScenarios(),
		...relayScenarios(),
		...rollbackScenarios(),
		...logScenarios(),
		...memberScenarios(),
		...(await envelopeScenarios()),
		...changeScenarios(),
		...deletionScenarios(),
		...bindingScenarios(),
		...outsiderScenarios(),
		...writerScenarios(),
		...splitScenarios(),
		...firstPullScenarios(),
		...echoScenarios(),
		...clockScenarios(),
		...(await stepTwoScenarios()),
		...generationScenarios(),
		...(await stepThreeScenarios()),
		...approveScenarios(),
		...demotedAdminScenarios(),
		...inviteScenarios(),
	]
}

/**
 * The scenario files and the untested list. Each definition runs through the reference device first,
 * and the generator refuses to write a file unless the device's verdicts are the ones written by hand.
 */
export async function scenarioFiles(): Promise<Record<string, object>> {
	const defs = await definitions()
	const ids = defs.map((def) => def.id)
	const duplicate = ids.find((id, index) => ids.indexOf(id) !== index)
	if (duplicate !== undefined) throw new Error(`scenario id ${duplicate} is defined more than once`)
	const files: Record<string, object> = {}
	for (const def of defs) {
		const result = await runScenario(
			expandInputs({ start: def.start, steps: def.steps }, LOG_DEFS) as Scenario,
		)
		const problem = problemOf(def, result)
		if (problem !== undefined) throw new Error(problem)
		files[`scenarios/${def.id}.json`] = {
			id: def.id,
			threat: def.threat,
			description: def.description,
			start: def.start,
			steps: def.steps,
			expect: { steps: result.steps, state: result.state },
		}
	}
	files["scenarios/untested.json"] = { note: UNTESTED_NOTE, untested: UNTESTED }
	return files
}

/** What is wrong with a device's run of a definition: other verdicts, records that should be gone or kept, or a kept record that changed. */
function problemOf(def: Definition, result: Outcome): string | undefined {
	if (!isDeepStrictEqual(result.steps, def.verdicts)) {
		return `${def.id}: the device's verdicts ${JSON.stringify(result.steps)} are not the hand-written ${JSON.stringify(def.verdicts)}`
	}
	if (def.clears === true && result.state.records.length > 0) {
		return `${def.id}: the device still holds ${result.state.records.length} records after the owner's deletion`
	}
	const unkept = (def.keeps ?? []).find((keep) => {
		const end = result.state.records.find((record) => record.id === keep)
		const start = def.start.records.find((record) => record.id === keep)
		return end === undefined || !isDeepStrictEqual(end, start)
	})
	return unkept === undefined
		? undefined
		: `${def.id}: record ${unkept} is not kept at its start version`
}
