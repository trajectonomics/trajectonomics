import type { Authored } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { setLogEnvelopes } from "../store/joins"
import { addResignOwed, dropResignOwed } from "../store/resign-owed"
import { pullCycle } from "./cycle"
import { isRelayRefusal } from "./fail"
import type { Loaded } from "./load"
import { envelopesText } from "./persist"
import type { Session } from "./session"
import { wireOf } from "./wire"

/** A membership entry this device wrote and posted: its number, epoch, and whom its re-sign is owed for. */
export type AppendedEntry = {
	readonly n: number
	readonly epoch: number
	readonly startsEpoch: boolean
	readonly targets: readonly string[]
}

/** A drafted entry ready to post: the space it was drafted against, and the signed entry with its envelopes. */
export type Drafted = {
	readonly loaded: Loaded
	readonly authored: Extract<Authored, { ok: true }>
	readonly targets: readonly string[]
}

type Posted = AppendedEntry | "retry" | AppError

/**
 * Posts a drafted entry (cli ADR-0095 §10): records any re-sign it owes before the post, posts it, then pulls
 * and keeps its envelopes with its log row. A refused post drops the duty again; a `409 not-head` asks for one
 * retry when `mayRetry` holds.
 */
export async function postEntry(
	session: Session,
	spaceId: string,
	drafted: Drafted,
	mayRetry: boolean,
): Promise<Posted> {
	const { entry, envelopes } = drafted.authored
	if (drafted.targets.length > 0) {
		addResignOwed(session.db, spaceId, { n: entry.n, cutoff: drafted.loaded.state.highestSeq })
	}
	const reply = await session.relay.appendLog(spaceId, entry, envelopes)
	if (!reply.ok) return postRefused(session, spaceId, drafted, reply, mayRetry)
	const synced = await pullCycle(session)
	if (isAppError(synced)) return synced
	if (envelopes.length > 0) {
		setLogEnvelopes(session.db, spaceId, entry.n, envelopesText(envelopes.map(wireOf)))
	}
	return {
		n: entry.n,
		epoch: entry.epoch,
		startsEpoch: entry.key_commit !== undefined,
		targets: drafted.targets,
	}
}

function postRefused(
	session: Session,
	spaceId: string,
	drafted: Drafted,
	reply: Extract<Awaited<ReturnType<Session["relay"]["appendLog"]>>, { readonly ok: false }>,
	mayRetry: boolean,
): Posted {
	if (drafted.targets.length > 0) dropResignOwed(session.db, spaceId, drafted.authored.entry.n)
	if (!isRelayRefusal(reply, 409, "not-head")) return relayError(reply)
	return mayRetry ? "retry" : fail("sync_busy")
}
