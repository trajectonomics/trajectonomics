import {
	authorEntry,
	checkDraft,
	type JsonObject,
	type Kind,
	type LogState,
	resignTargets,
} from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { pullCycle } from "./cycle"
import { loadSpace } from "./load"
import { type AppendedEntry, type Drafted, postEntry } from "./member-entry-post"
import { depsOf, type Session } from "./session"
import { authorOf } from "./shared"

export type { AppendedEntry }

/** A draft's or authored entry's refusal, as the failure a membership leaf raises (cli ADR-0095 §10). */
export function entryRefusal(problem: string, kind: Kind): AppError {
	if (problem === "forbidden") return fail("sync_not_allowed")
	if (problem === "bad-target" || problem === "unknown-author") return fail("sync_no_such_member")
	if (problem === "missing-epoch-key") return fail("sync_missing_epoch_key")
	return fail("sync_entry_refused", {
		message: `The space's membership log refused the ${kind}: ${problem}.`,
	})
}

/**
 * Writes one membership entry of a space and posts it (cli ADR-0095 §10): pulls, drafts it against the replayed
 * state, authors and posts it. When the entry owes a re-sign, that duty is written before the post and dropped
 * again if the post fails. A `409 not-head` means another admin wrote first, so the log is pulled and the entry
 * drafted and posted once more; a second `409` is `sync_busy`, with nothing owed.
 */
export async function appendEntry(
	session: Session,
	spaceId: string,
	kind: Kind,
	body: JsonObject,
): Promise<AppendedEntry | AppError> {
	const appended = await appendLoop(session, spaceId, kind, body, () => true)
	return appended === "skipped" ? fail("sync_busy") : appended
}

/**
 * Writes a membership entry only while `wanted` holds of the replayed log state (cli ADR-0095 §11): the automatic
 * `rotate` duty checks on every attempt, so a `409` whose winner already rotated writes nothing on the retry.
 */
export async function appendEntryIf(
	session: Session,
	spaceId: string,
	kind: Kind,
	body: JsonObject,
	wanted: (state: LogState) => boolean,
): Promise<AppendedEntry | "skipped" | AppError> {
	return appendLoop(session, spaceId, kind, body, wanted)
}

async function appendLoop(
	session: Session,
	spaceId: string,
	kind: Kind,
	body: JsonObject,
	wanted: (state: LogState) => boolean,
): Promise<AppendedEntry | "skipped" | AppError> {
	for (let attempt = 0; attempt < 2; attempt++) {
		const drafted = await draftEntry(session, spaceId, kind, body, wanted)
		if (drafted === "skipped" || isAppError(drafted)) return drafted
		const posted = await postEntry(session, spaceId, drafted, attempt === 0)
		if (posted !== "retry") return posted
	}
	return fail("sync_busy")
}

async function draftEntry(
	session: Session,
	spaceId: string,
	kind: Kind,
	body: JsonObject,
	wanted: (state: LogState) => boolean,
): Promise<Drafted | "skipped" | AppError> {
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return fail("sync_space_deleted")
	const state = loaded.state.logState
	if (!wanted(state)) return "skipped"
	const draft = checkDraft(state, { author: session.keys.accountId, kind, body })
	if (!draft.ok) return entryRefusal(draft.problem, kind)
	const authored = await authorEntry({
		state,
		author: authorOf(session.keys),
		kind,
		body,
		epochKeys: loaded.state.keys,
		random: session.random,
	})
	if (!authored.ok) return entryRefusal(authored.problem, kind)
	return { loaded, authored, targets: resignTargets(state, authored.entry) }
}
