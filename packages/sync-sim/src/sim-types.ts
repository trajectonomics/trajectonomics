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
 * acknowledged, and every writer's local edit from the moment it is made. A local edit (made
 * before any push) is tagged with the device that made it and `local: true`, so eviction can
 * withdraw exactly that device's unacknowledged edits; relay-acknowledged entries carry no tag.
 */
export type Acked = {
	readonly space: number
	readonly state: RecordState
	readonly device?: number
	readonly local?: boolean
}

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
	/** The newest key generation of each account, by account index: raised by the executor from a `key-change` event. */
	readonly keyGenerations: number[]
	/** Appends refused `409 not-head`, whose events were dropped. */
	membersLost: number
	/** Copies a device has dropped on learning its account is no longer a member of the space. */
	evictions: number
	/** Changes the relay accepted with a numeric cause (re-signs), counted at acceptance. */
	resigned: number
	/** Held changes an approve refused because their author no longer writes at the device's head. */
	approveRefused: number
	/** Drops one device's copy of a space, and withdraws its local-edit oracle entries there. */
	evicted(device: SimDevice, space: number): void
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
