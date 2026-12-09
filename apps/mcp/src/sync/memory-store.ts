import type { McpStore, SpaceState } from "./store"

/** The in-memory store the tests drive, and the shape both real adapters match. */
export class MemoryStore implements McpStore {
	readonly #grants = new Map<string, Set<string>>()
	readonly #spaces = new Map<string, SpaceState>()

	constructor(envGrants: ReadonlyMap<string, readonly string[]>) {
		for (const [accountId, spaces] of envGrants) this.#grants.set(accountId, new Set(spaces))
	}

	grantsOf(accountId: string): Promise<readonly string[]> {
		return Promise.resolve([...(this.#grants.get(accountId) ?? [])].sort())
	}

	addGrant(accountId: string, spaceId: string): Promise<void> {
		const spaces = this.#grants.get(accountId) ?? new Set<string>()
		spaces.add(spaceId)
		this.#grants.set(accountId, spaces)
		return Promise.resolve()
	}

	loadSpace(accountId: string, spaceId: string): Promise<SpaceState | undefined> {
		return Promise.resolve(this.#spaces.get(keyOf(accountId, spaceId)))
	}

	saveSpace(accountId: string, spaceId: string, state: SpaceState): Promise<void> {
		this.#spaces.set(keyOf(accountId, spaceId), state)
		return Promise.resolve()
	}
}

const keyOf = (accountId: string, spaceId: string): string => JSON.stringify([accountId, spaceId])
