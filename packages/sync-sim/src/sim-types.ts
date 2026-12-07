import type { Random, RecordState } from "@trajectonomics/sync-core"
import type { Device } from "./device"
import type { Account } from "./identities"
import type { AccountKeys } from "./keys"
import type { Memo } from "./memo"
import type { Network } from "./network"
import type { Relay } from "./relay"
import type { Bug, Failure } from "./types"
import type { World } from "./world"

/** One acknowledged version of a record: the oracle's ground truth (ADR 0008). */
export type Acked = { readonly space: number; readonly state: RecordState }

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
	readonly devices: Device[]
	readonly acked: Acked[]
	readonly failures: Failure[]
	readonly counts: Record<string, number>
	/** Counts of what a run did: membership ops, restores, cause checks. Each key is named where it is counted. */
	readonly tally: Record<string, number>
	/** The newest key generation each account has been given (ADR 0003): generation 0 at the start. */
	readonly generations: number[]
	realTies: number
	clones: number
	texts: number
	tick: number
	/** How many writes a run has sent: a pull that answers clean at an earlier epoch has missed one. */
	epoch: number
}

/** Records a failure once per kind: the first detail found for it, in detection order. */
export function addFailure(sim: Sim, kind: string, detail: string): void {
	if (!sim.failures.some((failure) => failure.kind === kind)) sim.failures.push({ kind, detail })
}

/** The account a device signs for. A device always has one, since the world draws it from the accounts. */
export function accountOf(sim: Sim, device: Device): Account {
	return sim.world.accounts[device.account] as Account
}

/** The keys an account signs with at its newest generation, as a run has issued them. */
export function currentKeys(sim: Sim, account: number): AccountKeys {
	return sim.world.keyring.account(account, sim.generations[account] ?? 0)
}

/** Counts one thing a run did. */
export function tallyOf(sim: Sim, name: string): void {
	sim.tally[name] = (sim.tally[name] ?? 0) + 1
}
