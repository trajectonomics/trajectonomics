import { decryptRecord, type FieldValue, stateHash, toHex } from "@trajectonomics/sync-core"
import { unbalancedTransaction } from "./checks-ledger"
import { checkOracle, type View } from "./checks-oracle"
import { logStateOf } from "./device-log"
import type { Device, DeviceSpace } from "./device-types"
import { roleIn, writes } from "./roles"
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
	}
	for (const device of sim.devices) checkHolds(sim, device)
	return { hashes, convergent, excluded }
}

/** The relay's rows, decrypted by the checker, then every convergent member device (ADR 0008). */
function viewsOf(sim: Sim, space: number): View[] {
	const relay = sim.relay.spaces[space]
	const ring = sim.world.keyring
	const rows = [...(relay?.rows.values() ?? [])].map((row) => {
		const plain = decryptRecord({
			spaceKey: ring.spaceKey(space, row.epoch),
			indexKey: ring.indexKey(space),
			spaceId: ring.spaceId(space),
			epoch: row.epoch,
			blindId: row.blind,
			ciphertext: row.ciphertext,
		})
		return {
			type: plain.type,
			id: plain.id,
			fields: plain.fields as unknown as Record<string, FieldValue>,
		}
	})
	const devices = sim.devices
		.filter((device) => device.spaces.has(space) && isMember(sim, device, space))
		.filter((device) => !device.spaces.get(space)?.evicted)
		.filter((device) => canConverge(sim, device, space))
		.map(
			(device): View => ({
				label: `device ${device.index}`,
				records: [...(device.spaces.get(space)?.records.values() ?? [])],
			}),
		)
	return [{ label: "relay", records: rows }, ...devices]
}

function isMember(sim: Sim, device: Device, space: number): boolean {
	const state = logStateOf(sim, device.spaces.get(space) as DeviceSpace)
	return state !== undefined && roleIn(state, accountOf(sim, device).id) !== undefined
}

/** A device that cannot write and still holds unpushed edits never converges, and is excluded (ADR 0008). */
function canConverge(sim: Sim, device: Device, space: number): boolean {
	const state = logStateOf(sim, device.spaces.get(space) as DeviceSpace)
	const role = state === undefined ? undefined : roleIn(state, accountOf(sim, device).id)
	return writes(role) || (device.spaces.get(space)?.dirty.size ?? 0) === 0
}

function countExcluded(sim: Sim, space: number): number {
	return sim.devices.filter(
		(device) =>
			device.spaces.has(space) &&
			isMember(sim, device, space) &&
			!device.spaces.get(space)?.evicted &&
			!canConverge(sim, device, space),
	).length
}

/** A device applied nothing from a held author without an approval, and every hold it detected has a report (ADR 0002). */
function checkHolds(sim: Sim, device: Device): void {
	const reports = [...device.spaces.values()].reduce((sum, space) => sum + space.reports.length, 0)
	if (device.silentApplies > 0 || reports !== device.holdsDetected) {
		addFailure(
			sim,
			"hold-not-reported",
			`device ${device.index}: ${reports} reports for ${device.holdsDetected} holds`,
		)
	}
}
