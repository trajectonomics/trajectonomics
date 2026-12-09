import { applyEntry, entryHash, type LogEntry, memberOf, toHex } from "@trajectonomics/sync-core"
import type { McpIdentity } from "../core/config"
import { openFor } from "./reader-envelopes"
import type { LogEnvelope, RelayClient } from "./relay-calls"
import type { SpaceState } from "./store"
import { wiped, withProblem } from "./store"

/** The reader's inputs besides the store: the relay wire and its own identity. */
export type ReaderDeps = {
	readonly client: RelayClient
	readonly accountId: string
	readonly identity: McpIdentity
}

/** Advances the cached log to the relay's head, opening this server's envelopes on the way. */
export async function syncLog(deps: ReaderDeps, state: SpaceState): Promise<SpaceState> {
	let current = state
	for (;;) {
		const page = await deps.client.readLog(current.spaceId, current.log?.n ?? -1)
		const next = await applyPage(deps, current, page)
		if (next === undefined) return current
		current = next
		if (page.notice) return wiped(current, "deleted")
		if (!page.more || page.entries.length === 0) return current
	}
}

async function applyPage(
	deps: ReaderDeps,
	state: SpaceState,
	page: { readonly entries: readonly LogEntry[]; readonly envelopes: readonly LogEnvelope[] },
): Promise<SpaceState | undefined> {
	let current = state
	for (const entry of page.entries) {
		const next = await applyEntryOf(deps, current, entry, page.envelopes)
		if (next === undefined) return undefined
		current = next
	}
	return current
}

/** One entry applied, its envelopes opened, or `undefined` when the entry breaks the log. */
async function applyEntryOf(
	deps: ReaderDeps,
	state: SpaceState,
	entry: LogEntry,
	envelopes: readonly LogEnvelope[],
): Promise<SpaceState | undefined> {
	const step = applyEntry(state.log ?? undefined, entry, state.spaceId)
	if (!step.ok) return withProblem(state, `log:${step.problem}`)
	const epochKeys = await openFor(deps, state, entry, envelopes)
	if (typeof epochKeys === "string") return withProblem(state, epochKeys)
	const member = memberOf(step.state, deps.accountId)
	return {
		...state,
		log: step.state,
		heads: [...state.heads, toHex(entryHash(entry))],
		epochKeys,
		wasMember: state.wasMember || member !== undefined,
	}
}
