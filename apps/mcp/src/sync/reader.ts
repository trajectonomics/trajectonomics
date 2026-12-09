import { memberOf } from "@trajectonomics/sync-core"
import { applyPulled } from "./reader-apply"
import { type ReaderDeps, syncLog } from "./reader-log"
import { freshSpace, type McpStore, type SpaceState, wiped, withProblem } from "./store"

export type { ReaderDeps } from "./reader-log"

/** How many changes one pull page asks for. The relay caps its own pages; this stays under every cap. */
const PULL_LIMIT = 200

/**
 * Brings one granted space up to date and stores it: the log first, so membership and epoch keys are
 * current, then every pull page after the cursor. A removal wipes the cache; a rejoin starts the
 * cursor over, because the epochs it missed were never its to read. A verified deletion notice wipes
 * terminally, in the same sync, before any pull is attempted.
 */
export async function syncSpace(
	deps: ReaderDeps,
	store: McpStore,
	personAccountId: string,
	spaceId: string,
	now: number,
): Promise<SpaceState> {
	let state = (await store.loadSpace(personAccountId, spaceId)) ?? freshSpace(spaceId)
	state = await syncLog(deps, state)
	state = afterLog(deps, state)
	if (!state.revoked) state = await pullAll(deps, state)
	const done = { ...state, syncedAt: now }
	await store.saveSpace(personAccountId, spaceId, done)
	return done
}

/** The removal and rejoin transitions the log leaves behind. A deleted space is terminal: it never rejoins. */
function afterLog(deps: ReaderDeps, state: SpaceState): SpaceState {
	if (state.deleted || state.log === null) return state
	const member = memberOf(state.log, deps.accountId)
	if (member === undefined) return state.wasMember ? wiped(state, "revoked") : state
	if (!state.revoked) return state
	return { ...state, revoked: false, cursor: 0 }
}

/** Every pull page after the cursor, each change applied in seq order. A page that does not advance the cursor stops the loop. */
async function pullAll(deps: ReaderDeps, state: SpaceState): Promise<SpaceState> {
	let current = state
	for (;;) {
		const before = current.cursor
		const page = await deps.client.pull(current.spaceId, current.cursor, PULL_LIMIT)
		if (page.cursor < current.cursor) return withProblem(current, "rolled-back")
		for (const change of page.changes) current = applyPulled(current, change)
		current = { ...current, cursor: page.cursor }
		if (!page.more) return current
		if (page.cursor <= before) return withProblem(current, "pull:stalled")
	}
}
