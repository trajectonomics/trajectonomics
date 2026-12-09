import type { SpaceStore, Storage, StoredChange } from "@trajectonomics/relay/core"
import { createMemoryStorage } from "@trajectonomics/relay/memory"
import type { LogEntry, Random } from "@trajectonomics/sync-core"
import { SALT } from "./constants"
import { randomFrom, stream } from "./random"
import { handleRelay } from "./relay-answer"
import { setUpSpaces } from "./relay-setup"
import { type Watch, wrapStorage } from "./relay-storage"
import type { Bug } from "./types"
import type { World } from "./world"

/** A request as a device sends it: its id, the account it signs as (the platform token's stand-in, ADR 0002), and the call. */
export type Request = {
	readonly id: string
	readonly author: string
	readonly method: string
	readonly path: string
	readonly query: Readonly<Record<string, string>>
	readonly body: unknown
}

/** The relay's answer as a device gets it: the request's id, the status and body, and the space's generation, or `null`. */
export type Reply = {
	readonly id: string
	readonly status: number
	readonly body: unknown
	readonly generation: string | null
}

/** One run's relay: the protocol core over the storage wrapper, and the counts and leaks the checks read. */
export type Relay = {
	readonly storage: Storage
	/** Each space's hex id, by its index in the world. */
	readonly hexes: readonly string[]
	/** Each space's `Sync-Generation` at creation, by index. */
	readonly generations: string[]
	/** Each place the relay was given, or kept, bytes that hold the run's marker (ADR 0008). */
	readonly leaks: string[]
	readonly counts: { accepted: number; conflicts: number }
	/** The ids of the pushes the relay answered 200, so a crash can prefer one whose answer is in flight. */
	readonly written: Set<string>
	readonly random: Random
}

/**
 * A relay over the core and an in-memory store. Every space of the world is created through the
 * core before the first tick, so the devices start from the relay's own answers (ADR 0004).
 */
export function createRelay(input: {
	readonly seed: number
	readonly world: World
	readonly marker: string
	readonly bug?: Bug
	readonly onAccept: (space: number, change: StoredChange) => void
	/** Called for every entry appended after setup (counts and joins); setup itself is not reported. */
	readonly onAppend?: (space: number, entry: LogEntry) => void
}): Relay {
	const hexes = input.world.spaces.map((space) => space.spaceId)
	const leaks: string[] = []
	const counts = { accepted: 0, conflicts: 0 }
	const watch: Watch = {
		hexes,
		marker: input.marker,
		leaks,
		counts,
		dropAt: input.bug === "drop-ack" ? 3 : undefined,
		onAccept: input.onAccept,
	}
	const relay: Relay = {
		storage: wrapStorage(createMemoryStorage(), watch),
		hexes,
		generations: [],
		leaks,
		counts,
		written: new Set(),
		random: randomFrom(stream(input.seed, SALT.relay)),
	}
	relay.generations.push(...setUpSpaces((request) => handleRelay(relay, request, 0), input.world))
	if (input.onAppend !== undefined) watch.onAppend = input.onAppend
	return relay
}

/** The store of one space, by its index in the world. */
export function storeOf(relay: Relay, index: number): SpaceStore {
	const hex = relay.hexes[index]
	if (hex === undefined) throw new Error(`the world has no space ${index}`)
	return relay.storage.space(hex)
}
