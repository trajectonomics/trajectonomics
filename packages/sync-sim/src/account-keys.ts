import {
	currentKeyOf,
	ed25519PublicKey,
	type LogEntry,
	type LogState,
	toHex,
	x25519PublicKey,
} from "@trajectonomics/sync-core"
import type { Account } from "./identities"
import { derivedAccountKeys } from "./keys"
import type { Sim } from "./sim-types"

/** One generation of an account's identity keys: seeds, the Ed25519 public key and the wire keys. */
export type AccountKeys = {
	readonly generation: number
	readonly ed25519: Uint8Array
	readonly ed25519Public: Uint8Array
	readonly publicKeys: { readonly x25519: string; readonly ed25519: string }
}

/**
 * The keys of one generation of an account. Generation 0 is its setup keys (`identities.ts`);
 * generation at least 1 is derived from the run seed (`keys.ts`). Every device of the account
 * derives the same generations, so each holds all of them.
 */
export function keysAtGeneration(seed: number, account: Account, generation: number): AccountKeys {
	if (generation === 0) {
		return {
			generation,
			ed25519: account.ed25519,
			ed25519Public: account.ed25519Public,
			publicKeys: account.publicKeys,
		}
	}
	const seeds = derivedAccountKeys(seed, account.index, generation)
	const ed25519Public = ed25519PublicKey(seeds.ed25519)
	return {
		generation,
		ed25519: seeds.ed25519,
		ed25519Public,
		publicKeys: { x25519: toHex(x25519PublicKey(seeds.x25519)), ed25519: toHex(ed25519Public) },
	}
}

/**
 * The signing keys for a log head: the generation whose Ed25519 public key the head lists for the
 * account, searched from 0 to the newest generation the sim has raised. `undefined` when the head
 * lists no member for the account, or a key no generation up to the newest produces.
 */
export function signingKeysOf(
	sim: Sim,
	account: Account,
	state: LogState,
): AccountKeys | undefined {
	const listed = currentKeyOf(state, account.id)
	if (listed === undefined) return undefined
	const listedHex = toHex(listed)
	const newest = sim.keyGenerations[account.index] ?? 0
	for (let generation = 0; generation <= newest; generation++) {
		const keys = keysAtGeneration(sim.seed, account, generation)
		if (keys.publicKeys.ed25519 === listedHex) return keys
	}
	return undefined
}

/**
 * Raises the target's newest generation to the generation a `key-change` entry carries, matched
 * against the keys derived from the seed. Called when a device reads the entry (its own append's
 * answer, or a log read) and not before the append is attempted, so a refused draft or a lost
 * head race (409) leaves no phantom generation, while an append the relay accepted whose answer
 * was lost still raises it here, before any device signs under the listed key. Monotone.
 */
export function raiseGeneration(sim: Sim, entry: LogEntry): void {
	if (entry.kind !== "key-change") return
	const accountId = entry.body["account_id"]
	const target = sim.world.accounts.find((account) => account.id === accountId)
	const keys = entry.body["public_keys"] as
		| { readonly x25519?: string; readonly ed25519?: string }
		| undefined
	if (target === undefined || keys?.ed25519 === undefined) return
	// Sim-built entries always match at their generation, which tick counts keep far below this
	// bound; past it the raise is a no-op and sealing later fails loudly for want of the key.
	for (let generation = 0; generation <= 512; generation++) {
		const derived = keysAtGeneration(sim.seed, target, generation)
		if (derived.publicKeys.ed25519 === keys.ed25519 && derived.publicKeys.x25519 === keys.x25519) {
			sim.keyGenerations[target.index] = Math.max(sim.keyGenerations[target.index] ?? 0, generation)
			return
		}
	}
}
