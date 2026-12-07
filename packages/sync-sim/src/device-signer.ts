import type { LogState } from "@trajectonomics/sync-core"
import type { Device } from "./device-types"
import { accountOf, type Sim } from "./sim-types"

/** The key a device signs with: the account's generation that its own log lists for it (ADR 0003). */
export type Signer = {
	readonly generation: number
	readonly seed: Uint8Array
	readonly publicKey: Uint8Array
}

/**
 * The signing key of a device at a log state, or `undefined` when its account is not a member there.
 * A device whose log is behind a key-change still signs with the old key, and the relay refuses it.
 */
export function signerOf(sim: Sim, device: Device, state: LogState): Signer | undefined {
	const account = accountOf(sim, device)
	const member = state.members.find((candidate) => candidate.account_id === account.id)
	if (member === undefined) return undefined
	const generation = sim.world.keyring.generationOf(
		account.index,
		member.public_keys.ed25519,
		sim.generations[account.index] ?? 0,
	)
	if (generation === undefined) return undefined
	const keys = sim.world.keyring.account(account.index, generation)
	return { generation, seed: keys.seed, publicKey: keys.publicKey }
}
