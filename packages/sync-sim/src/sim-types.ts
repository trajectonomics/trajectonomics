import type { Random, RecordState } from "@trajectonomics/sync-core"
import type { Account } from "./identities"
import type { Memo } from "./memo"
import type { Network } from "./network"
import type { Relay } from "./relay"
import type { SimDevice } from "./seam"
import type { Bug, Failure } from "./types"
import type { World } from "./world"

/**
 * One version of a record the oracle expects to survive (ADR 0008): every version the relay
 * acknowledged, and every writer's local edit from the moment it is made.
 */
export type Acked = { readonly space: number; readonly state: RecordState }

/** One record at `toTick`, as the checker computes it from the relay's store, with that record's floor. */
export type ExpectedVersion = { readonly state: RecordState; readonly floor: string }

/** A restore a device took, recorded at its event with the expected versions, until a report matches it. */
export type RestoreEntry = {
	readonly device: number
	readonly space: number
	readonly toTick: number
	readonly atTick: number
	readonly expected: readonly ExpectedVersion[]
	matched: boolean
}

/** Everything one run holds. Devices and the relay reach the world, the network and the stream of nonces through it. */
export type Sim = {
	readonly seed: number
	readonly bug: Bug | undefined
	readonly marker: string
	readonly world: World
	readonly memo: Memo
	readonly net: Network
	readonly nonce: Random
	readonly relay: Relay
	readonly devices: SimDevice[]
	readonly acked: Acked[]
	readonly restores: RestoreEntry[]
	restoresMatched: number
	readonly failures: Failure[]
	readonly counts: Record<string, number>
	/** Membership entries of each kind appended after setup, counted by the relay's append hook. */
	readonly appended: Record<string, number>
	/** Appends refused `409 not-head`, whose events were dropped. */
	membersLost: number
	realTies: number
	clones: number
	texts: number
	tick: number
	/** How many pushes a run has sent: a pull that answers clean at an earlier epoch has missed one. */
	epoch: number
}

/** Records a failure once per kind: the first detail found for it, in detection order. */
export function addFailure(sim: Sim, kind: string, detail: string): void {
	if (!sim.failures.some((failure) => failure.kind === kind)) sim.failures.push({ kind, detail })
}

/** The account a device signs for. A device always has one, since the world draws it from the accounts. */
export function accountOf(sim: Sim, device: { readonly account: number }): Account {
	return sim.world.accounts[device.account] as Account
}
