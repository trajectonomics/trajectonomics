import {
	ed25519PublicKey,
	type PublicKeys,
	toHex,
	x25519PublicKey,
} from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import { bytesFrom, mix, seeded } from "./random"

/** An account's identity keys at one generation: the Ed25519 seed signs, and the public keys go in the log (ADR 0003). */
export type AccountKeys = {
	readonly seed: Uint8Array
	readonly publicKey: Uint8Array
	readonly publicKeys: PublicKeys
}

/**
 * A run's space ids, epoch keys and account keys. Each is a pure function of the seed and its own
 * indices, so a device that holds an epoch can rebuild its key and the commitment check can prove it.
 */
export type Keyring = {
	readonly spaceId: (space: number) => Uint8Array
	readonly indexKey: (space: number) => Uint8Array
	readonly spaceKey: (space: number, epoch: number) => Uint8Array
	readonly account: (index: number, generation: number) => AccountKeys
	/** The generation (from 0 to `newest`) whose Ed25519 public key is `ed25519Hex`, if any. */
	readonly generationOf: (index: number, ed25519Hex: string, newest: number) => number | undefined
}

export function keyringOf(seed: number): Keyring {
	const cache = new Map<string, Uint8Array>()
	const derive = (salt: number, parts: readonly number[], length: number): Uint8Array => {
		const name = `${salt}:${parts.join(":")}`
		const known = cache.get(name)
		if (known !== undefined) return known
		const bytes = bytesFrom(seeded(mix(seed, salt, ...parts)), length)
		cache.set(name, bytes)
		return bytes
	}
	const accounts = new Map<string, AccountKeys>()
	const account = (index: number, generation: number): AccountKeys => {
		const name = `${index}:${generation}`
		const known = accounts.get(name)
		if (known !== undefined) return known
		const bytes = derive(SALT.identity, [index, generation], 64)
		const signing = bytes.slice(0, 32)
		const publicKey = ed25519PublicKey(signing)
		const keys = {
			seed: signing,
			publicKey,
			publicKeys: {
				x25519: toHex(x25519PublicKey(bytes.slice(32))),
				ed25519: toHex(publicKey),
			},
		}
		accounts.set(name, keys)
		return keys
	}
	return {
		spaceId: (space) => derive(SALT.space, [space], 16),
		indexKey: (space) => derive(SALT.index, [space], 32),
		spaceKey: (space, epoch) => derive(SALT.spaceKey, [space, epoch], 32),
		account,
		generationOf: (index, ed25519Hex, newest) => {
			for (let generation = 0; generation <= newest; generation++) {
				if (account(index, generation).publicKeys.ed25519 === ed25519Hex) return generation
			}
			return undefined
		},
	}
}
