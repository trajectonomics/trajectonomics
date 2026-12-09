import type { LogEntry, LogState, RecordState } from "@trajectonomics/sync-core"

/** One epoch's keys as hex text, as the cached state keeps them. They open only records of that epoch. */
export type EpochKeysHex = { readonly spaceKey: string; readonly indexKey: string }

/**
 * Everything the reader remembers of one space, as one serializable value: the replayed log state,
 * the heads it has seen, each epoch's keys it opened, the merged records, and the last refusals.
 * The decrypted records are a cache of what the person granted this server to read.
 */
export type SpaceState = {
	readonly spaceId: string
	readonly log: LogState | null
	/** Every membership entry applied so far, in order: the evidence a deletion notice is checked against. */
	readonly entries: readonly LogEntry[]
	readonly heads: readonly string[]
	readonly epochKeys: Readonly<Record<string, EpochKeysHex>>
	readonly cursor: number
	readonly records: readonly RecordState[]
	/** True once the log no longer lists this server: its cache was wiped, and tools refuse from then on. */
	readonly revoked: boolean
	/** True when this server was a member and is no longer, which is how a removal differs from a wait. */
	readonly wasMember: boolean
	/** Terminal: the owner deleted the space and the notice verified. Never un-revokes, never pulls again. */
	readonly deleted: boolean
	readonly problems: readonly string[]
	readonly syncedAt: number
}

/** A fresh space state, before the first log page. */
export function freshSpace(spaceId: string): SpaceState {
	return {
		spaceId,
		log: null,
		entries: [],
		heads: [],
		epochKeys: {},
		cursor: 0,
		records: [],
		revoked: false,
		wasMember: false,
		deleted: false,
		problems: [],
		syncedAt: 0,
	}
}

/** The parts of a store both adapters share: who may read which space, and each space's cached state. */
export type McpStore = {
	/** The spaces an account may ask about: the provisioning grants joined with the setup grants. */
	grantsOf(accountId: string): Promise<readonly string[]>
	/** Records a setup grant, from the invite setup endpoint, so later calls find it. */
	addGrant(accountId: string, spaceId: string): Promise<void>
	loadSpace(accountId: string, spaceId: string): Promise<SpaceState | undefined>
	saveSpace(accountId: string, spaceId: string, state: SpaceState): Promise<void>
}

/** The cached state with its records and keys wiped: this server was removed from the space. */
export function wiped(state: SpaceState, problem: string): SpaceState {
	return {
		...state,
		records: [],
		epochKeys: {},
		revoked: true,
		problems: [...state.problems, problem].slice(-20),
	}
}

/** The wiped state, terminally: the owner deleted the space. Distinct from a removal, which a rejoin can undo. */
export function deletedSpace(state: SpaceState): SpaceState {
	return {
		...state,
		records: [],
		epochKeys: {},
		revoked: true,
		deleted: true,
		problems: [...state.problems, "deleted"].slice(-20),
	}
}

export function withProblem(state: SpaceState, problem: string): SpaceState {
	return { ...state, problems: [...state.problems, problem].slice(-20) }
}

/** A failure's stable code, from a sync-core refusal or `invalid-input` for anything else. */
export function codeOf(error: unknown): string {
	return error instanceof Error && "code" in error
		? String((error as { code: unknown }).code)
		: "invalid-input"
}
