import {
	entryHash,
	keyCommit,
	type LogEntry,
	type LogState,
	toHex,
} from "@trajectonomics/sync-core"
import type { DeviceSpace } from "./device"
import { replayMemo } from "./memo"
import { addFailure, type Sim } from "./sim-types"
import { hexOf } from "./wire"

/** The space and epoch keys a device holds for an epoch (ADR 0003). */
export function keysFor(
	sim: Sim,
	space: number,
	epoch: number,
): { readonly spaceId: Uint8Array; readonly indexKey: Uint8Array; readonly spaceKey: Uint8Array } {
	const ring = sim.world.keyring
	return {
		spaceId: ring.spaceId(space),
		indexKey: ring.indexKey(space),
		spaceKey: ring.spaceKey(space, epoch),
	}
}

/**
 * The state a device's log replays to, or `undefined` when it has no log yet or the log does not
 * replay (which is recorded). A replay that passes becomes the device's remembered head, so a later log
 * that rewinds or forks it fails (ADR 0004, decision 3). The result is cached until the log grows.
 */
export function logStateOf(sim: Sim, space: DeviceSpace): LogState | undefined {
	if (space.log.length === 0) return undefined
	if (space.replayed?.length === space.log.length) return space.replayed.state
	const result = replayMemo(sim.memo, space.log, space.spaceId)
	if (!result.ok) {
		addFailure(
			sim,
			"log-does-not-replay",
			`space ${space.index} entry ${result.at}: ${result.problem}`,
		)
		return undefined
	}
	if (!remembersHead(space)) {
		addFailure(
			sim,
			"log-does-not-replay",
			`space ${space.index}: the log forks the remembered head`,
		)
		return undefined
	}
	if (!keysMatch(sim, space.index, result.state)) return undefined
	space.remembered = { n: result.state.n, head: result.state.head }
	space.replayed = { length: space.log.length, state: result.state }
	return result.state
}

/** The log must still hold the head the device remembers, at the number it remembers (ADR 0004, decision 3). */
function remembersHead(space: DeviceSpace): boolean {
	const remembered = space.remembered
	if (remembered === undefined) return true
	const entry = space.log[remembered.n]
	return entry !== undefined && toHex(entryHash(entry)) === remembered.head
}

/** Each epoch's key must match the commitment the log signs for it (ADR 0004). */
function keysMatch(sim: Sim, space: number, state: LogState): boolean {
	for (const commitment of state.commitments) {
		const keys = keysFor(sim, space, commitment.epoch)
		const commit = toHex(keyCommit({ ...keys, epoch: commitment.epoch }))
		if (commit !== commitment.key_commit) {
			addFailure(sim, "bad-key-commit", `space ${space} epoch ${commitment.epoch}`)
			return false
		}
	}
	return true
}

/** The entry number whose hash is `head`, or -1 when the log holds no such entry. Hashes are kept as the log grows. */
export function headNOf(space: DeviceSpace, head: Uint8Array): number {
	while (space.heads.length < space.log.length) {
		const entry = space.log[space.heads.length] as LogEntry
		space.heads.push(toHex(entryHash(entry)))
	}
	return space.heads.indexOf(hexOf(head))
}
