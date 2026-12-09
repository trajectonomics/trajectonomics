import {
	applyEntry,
	checkDeletionNotice,
	entryHash,
	type LogEntry,
	memberOf,
	toHex,
} from "@trajectonomics/sync-core"
import type { McpIdentity } from "../core/config"
import { openFor } from "./reader-envelopes"
import type { LogEnvelope, RelayClient } from "./relay-calls"
import type { SpaceState } from "./store"
import { deletedSpace, withProblem } from "./store"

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
		const beforeN = current.log?.n ?? -1
		const page = await deps.client.readLog(current.spaceId, beforeN)
		const next = await applyPage(deps, current, page)
		if (next === undefined) return current
		current = next
		if (page.notice !== undefined) return afterNotice(current, page.notice)
		const end = pageEnd(current, beforeN, page.more, page.entries.length)
		if (end !== undefined) return end
	}
}

/** The page that ends the loop, or `undefined` to read the next: last page, empty page, or a page that made no progress. */
function pageEnd(
	current: SpaceState,
	beforeN: number,
	more: boolean,
	entries: number,
): SpaceState | undefined {
	if (!more || entries === 0) return current
	if ((current.log?.n ?? -1) <= beforeN) return withProblem(current, "log:stalled")
	return undefined
}

/** A deletion notice wipes the space only when it verifies against the applied log; any other notice is a recorded refusal. */
function afterNotice(state: SpaceState, notice: unknown): SpaceState {
	if (state.log === null) return withProblem(state, "deletion:log-invalid")
	const check = checkDeletionNotice(notice, state.entries, {
		spaceId: state.spaceId,
		remembered: { n: state.log.n, head: state.log.head },
	})
	return check.ok ? deletedSpace(state) : withProblem(state, `deletion:${check.problem}`)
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
		entries: [...state.entries, entry],
		heads: [...state.heads, toHex(entryHash(entry))],
		epochKeys,
		wasMember: state.wasMember || member !== undefined,
	}
}
