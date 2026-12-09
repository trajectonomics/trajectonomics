import { stateHash, toHex } from "@trajectonomics/sync-core"
import { unbalancedTransaction } from "./checks-ledger"
import { checkOracle, type View } from "./checks-oracle"
import { checkRestoresMissed } from "./checks-restore-match"
import { checkWaitingLeft } from "./checks-waiting"
import { storeOf } from "./relay"
import { decodeChange } from "./relay-decode"
import { roleIn, writes } from "./roles"
import type { SimDevice, SpaceCopy } from "./seam"
import { accountOf, addFailure, type Sim } from "./sim-types"

export type FinalReport = {
	readonly hashes: readonly string[]
	readonly convergent: number
	readonly excluded: number
}

/**
 * The checks once a run has settled (ADR 0008). Every space's copies must hash alike. The oracle's
 * expected winner of each field, the merge of every acknowledged version, must be in each copy at its
 * clock or later. Every hold must be reported. Every ledger transaction must balance.
 */
export function finalChecks(sim: Sim): FinalReport {
	let convergent = 0
	let excluded = 0
	const hashes: string[] = []
	for (const spec of sim.world.spaces) {
		const views = viewsOf(sim, spec.index)
		convergent += views.length - 1
		excluded += countExcluded(sim, spec.index)
		const space = views.map((view) => toHex(stateHash(view.records)))
		hashes.push(`space ${spec.index}: ${space.map((hash) => hash.slice(0, 12)).join(" ")}`)
		if (new Set(space).size > 1) {
			const labels = views.map(
				(view, index) => `${view.label}=${(space[index] ?? "").slice(0, 12)}`,
			)
			addFailure(sim, "divergence", `space ${spec.index}: ${labels.join(" ")}`)
		}
		checkOracle(sim, spec.index, views)
		for (const view of views) {
			const problem = unbalancedTransaction(view.records)
			if (problem !== undefined)
				addFailure(sim, "ledger-unbalanced", `space ${spec.index} ${view.label}: ${problem}`)
		}
		checkMembershipCopies(sim, spec.index)
		checkWaitingLeft(sim, spec.index)
	}
	for (const device of sim.devices) device.checkHolds(sim)
	checkRestoresMissed(sim)
	return { hashes, convergent, excluded }
}

/**
 * Once settled, a device holds a copy of a space exactly when its account is a member at the
 * relay's head: a member with no copy was never joined (`not-joined`), and a copy held by a
 * non-member was never evicted (`not-evicted`).
 */
function checkMembershipCopies(sim: Sim, space: number): void {
	const head = storeOf(sim.relay, space).meta()?.state
	if (head === undefined) return
	for (const device of sim.devices) {
		const member = roleIn(head, accountOf(sim, device).id) !== undefined
		if (member && !device.has(space)) {
			addFailure(sim, "not-joined", `device ${device.index} space ${space}`)
		} else if (!member && device.has(space)) {
			addFailure(sim, "not-evicted", `device ${device.index} space ${space}`)
		}
	}
}

/** The relay's current rows, decrypted by the checker, then every convergent member device (ADR 0008). */
function viewsOf(sim: Sim, space: number): View[] {
	const rows = storeOf(sim.relay, space)
		.changesAfter(0, Number.MAX_SAFE_INTEGER)
		.map((change) => decodeChange(sim.world, space, change))
	const devices = sim.devices.flatMap((device): View[] => {
		if (!device.has(space)) return []
		const copy = device.view(sim, space)
		if (!isMember(sim, device, copy) || !canConverge(sim, device, copy)) return []
		return [{ label: `device ${device.index}`, records: copy.records }]
	})
	return [{ label: "relay", records: rows }, ...devices]
}

function countExcluded(sim: Sim, space: number): number {
	return sim.devices.filter((device) => {
		if (!device.has(space)) return false
		const copy = device.view(sim, space)
		return isMember(sim, device, copy) && !canConverge(sim, device, copy)
	}).length
}

/** Whether the device's account is a member of the space at the head its replayed log reached. */
function isMember(sim: Sim, device: SimDevice, copy: SpaceCopy): boolean {
	return copy.state !== undefined && roleIn(copy.state, accountOf(sim, device).id) !== undefined
}

/** A device that cannot write and still holds unpushed edits never converges, and is excluded (ADR 0008). */
function canConverge(sim: Sim, device: SimDevice, copy: SpaceCopy): boolean {
	const role = copy.state === undefined ? undefined : roleIn(copy.state, accountOf(sim, device).id)
	return writes(role) || copy.dirty === 0
}
