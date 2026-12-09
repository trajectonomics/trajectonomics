import {
	authorEntry,
	checkDraft,
	type JsonObject,
	type Kind,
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
	for (let attempt = 0; attempt < 2; attempt++) {
		const drafted = await draftEntry(session, spaceId, kind, body)
		if (isAppError(drafted)) return drafted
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
): Promise<Drafted | AppError> {
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const state = loaded.state.logState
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
