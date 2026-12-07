import type { Storage } from "../core/ports"
import { accountStore } from "./account"
import { spaceStore } from "./space"
import { emptyState, type MemoryState } from "./state"

export type MemorySnapshot = MemoryState

/** The storage port over plain maps, with a snapshot the tests restore to rehearse a backup (relay ADR 0001, decision 3). */
export type MemoryStorage = Storage & {
	snapshot(): MemorySnapshot
	restoreSnapshot(snapshot: MemorySnapshot): void
}

export function createMemoryStorage(): MemoryStorage {
	let state = emptyState()
	const read = (): MemoryState => state
	return {
		space: (spaceId) => spaceStore(read, spaceId),
		account: (accountId) => accountStore(read, accountId),
		spaceIds: () =>
			[...state.spaces.entries()]
				.filter(([, data]) => data.meta !== undefined || data.tombstone !== undefined)
				.map(([id]) => id)
				.sort(),
		accountIds: () =>
			[...state.accounts.entries()]
				.filter(([, data]) => data.record !== undefined || data.spaces.size > 0)
				.map(([id]) => id)
				.sort(),
		snapshot: () => structuredClone(state),
		restoreSnapshot(snapshot) {
			state = structuredClone(snapshot)
		},
	}
}
