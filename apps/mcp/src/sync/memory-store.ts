import type { McpStore, SpaceState } from "./store"
import {
	freshIssued,
	type IssuedToken,
	isActiveAt,
	type TokenEvent,
	type TokenIndex,
} from "./token-index"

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

/** The in-memory token index the tests drive: rows and events as plain arrays. */
export class MemoryTokenIndex implements TokenIndex {
	readonly #tokens: IssuedToken[] = []
	readonly #events = new Map<string, TokenEvent[]>()

	registerIssued(input: {
		readonly accountId: string
		readonly tokenHash: string
		readonly issuedAt: number
		readonly expiresAt: number
	}): Promise<void> {
		this.#revokeActive(input.accountId, input.issuedAt)
		this.#tokens.push(freshIssued(input))
		this.#addEvent(input.accountId, "issued", input.issuedAt)
		return Promise.resolve()
	}

	revokeIssued(accountId: string, at: number): Promise<boolean> {
		return Promise.resolve(this.#revokeActive(accountId, at))
	}

	activeByHash(tokenHash: string, now: number): Promise<IssuedToken | undefined> {
		return Promise.resolve(
			this.#tokens.find((row) => row.tokenHash === tokenHash && isActiveAt(row, now)),
		)
	}

	touchHash(tokenHash: string, at: number): Promise<void> {
		const index = this.#tokens.findIndex((row) => row.tokenHash === tokenHash)
		const row = index >= 0 ? this.#tokens[index] : undefined
		if (row !== undefined) this.#tokens[index] = { ...row, lastUsedAt: at }
		return Promise.resolve()
	}

	issuedOf(accountId: string): Promise<readonly IssuedToken[]> {
		return Promise.resolve(this.#tokens.filter((row) => row.accountId === accountId).reverse())
	}

	eventsOf(accountId: string): Promise<readonly TokenEvent[]> {
		return Promise.resolve([...(this.#events.get(accountId) ?? [])])
	}

	#revokeActive(accountId: string, at: number): boolean {
		let revoked = false
		for (let i = 0; i < this.#tokens.length; i++) {
			const row = this.#tokens[i] as IssuedToken
			if (row.accountId === accountId && isActiveAt(row, at)) {
				this.#tokens[i] = { ...row, revokedAt: at }
				revoked = true
			}
		}
		if (revoked) this.#addEvent(accountId, "revoked", at)
		return revoked
	}

	#addEvent(accountId: string, kind: TokenEvent["kind"], at: number): void {
		const events = this.#events.get(accountId) ?? []
		events.push({ kind, at })
		this.#events.set(accountId, events)
	}
}
