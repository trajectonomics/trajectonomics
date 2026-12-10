import { tick } from "../../src/clock"
import { checkDeletionNotice, type DeletionNotice } from "../../src/deletion"
import { replayLog } from "../../src/index"
import { type RecordState, setField } from "../../src/merge"
import { approve } from "./scenario-approve"
import { endStateOf } from "./scenario-end-state"
import { pull } from "./scenario-pull"
import { recheck } from "./scenario-recheck"
import { clockStep, generationStep } from "./scenario-session"
import { startDevice } from "./scenario-start"
import { type Device, headOf, keyOf } from "./scenario-state"
import { bundleStep, envelope, joinRequestStep } from "./scenario-trust"
import type { Outcome, Scenario, Step, Verdict } from "./scenario-types"

/** Runs a scenario's steps on a device. Pure and deterministic. It throws only on a broken start fixture: a hostile step gets a verdict, never a throw. */
export async function runScenario(scenario: Scenario): Promise<Outcome> {
	const device = startDevice(scenario.start)
	const steps: Verdict[][] = []
	for (const step of scenario.steps) steps.push(await runStep(device, step))
	return { steps, state: endStateOf(device) }
}

async function runStep(device: Device, step: Step): Promise<Verdict[]> {
	if (device.deleted) return deletedStep(device, step)
	if ("client" in step) return clientStep(device, step)
	switch (step.relay) {
		case "pull":
			return pull(device, step.response)
		case "log":
			return adoptLog(device, step.entries)
		case "deletion":
			return [deletion(device, step.notice)]
		case "envelope":
			return envelope(device, step.epoch, step.envelope)
		case "bundle":
			return bundleStep(device, step.bundle)
		case "join-request":
			return joinRequestStep(device, step.secret, step.request)
		case "unavailable":
			return [{ verdict: "warned", problem: "unavailable" }]
		case "space-deleted":
			return [{ verdict: "warned", problem: "space-deleted" }]
		case "generation":
			return generationStep(device, step.generation)
	}
}

/**
 * After the owner's notice, every relay input is warned `space-deleted` and changes nothing, a local
 * edit is refused, and a recheck gives no verdict. A `time` step is the runner's environment.
 */
function deletedStep(device: Device, step: Step): Verdict[] {
	if (!("client" in step)) return [{ verdict: "warned", problem: "space-deleted" }]
	if (step.client === "time") return clockStep(device, step.nowMs)
	if (step.client === "edit") return [{ verdict: "refused", problem: "space-deleted" }]
	return []
}

function clientStep(device: Device, step: Extract<Step, { readonly client: string }>): Verdict[] {
	switch (step.client) {
		case "edit":
			return [edit(device, step)]
		case "recheck":
			return recheck(device)
		case "approve":
			return approve(device)
		case "time":
			return clockStep(device, step.nowMs)
	}
}

/** A membership log: adopted when it replays and holds the head the device remembers, else refused or warned. */
function adoptLog(device: Device, entries: unknown): Verdict[] {
	if (!Array.isArray(entries)) return [{ verdict: "refused", problem: "bad-shape" }]
	const result = replayLog(entries, {
		spaceId: device.start.spaceId,
		remembered: device.remembered,
	})
	if (result.ok) {
		device.logState = result.state
		device.remembered = { n: result.state.n, head: result.state.head }
		device.knownHeads = entries.map(headOf)
		device.entries = [...entries]
		return [{ verdict: "applied" }]
	}
	if (result.problem === "forked") return [{ verdict: "warned", problem: "forked" }]
	return [{ verdict: "refused", problem: result.problem }]
}

/** A deletion notice: the owner's, over the current log head, clears the space's records and every open change; anything else is refused. */
function deletion(device: Device, notice: DeletionNotice): Verdict {
	const result = checkDeletionNotice(notice, device.entries, {
		spaceId: device.start.spaceId,
		remembered: device.remembered,
	})
	if (!result.ok) return { verdict: "refused", problem: result.problem }
	device.records.clear()
	device.origins.clear()
	device.held.length = 0
	device.sync.length = 0
	device.quarantined.length = 0
	device.waiting.length = 0
	device.deleted = true
	return { verdict: "applied" }
}

/** A local edit: the clock ticks past the device's, and the field takes the value at the new clock. */
function edit(device: Device, step: Extract<Step, { readonly client: "edit" }>): Verdict {
	device.clock = tick(device.clock, device.nowMs)
	const key = keyOf(step.type, step.id)
	const local: RecordState = device.records.get(key) ?? { type: step.type, id: step.id, fields: {} }
	device.records.set(key, setField(local, step.field, step.value, device.clock))
	device.origins.set(key, { author: device.start.me, headN: device.logState.n })
	return { verdict: "applied" }
}
