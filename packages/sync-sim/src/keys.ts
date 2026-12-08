import { SALT } from "./constants"
import { bytesFrom, mix, seeded } from "./random"

/**
 * A run's space ids and keys. Each is a pure function of the seed, the space and the epoch, so a
 * device that holds an epoch can rebuild its key and the commitment check can prove it is the right one.
 */
export type Keyring = {
	readonly spaceId: (space: number) => Uint8Array
	readonly indexKey: (space: number) => Uint8Array
	readonly spaceKey: (space: number, epoch: number) => Uint8Array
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
	return {
		spaceId: (space) => derive(SALT.space, [space], 16),
		indexKey: (space) => derive(SALT.index, [space], 32),
		spaceKey: (space, epoch) => derive(SALT.spaceKey, [space, epoch], 32),
	}
}
