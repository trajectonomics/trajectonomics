import { type AppError, fail, isAppError } from "../../errors"
import { readJoin } from "../store/joins"
import { readSpace } from "../store/tables"
import { finishJoin } from "./accept-finish"
import { epochSpanOf, missingKeyRefusal } from "./accept-keys"
import { joinLog, logRefusal } from "./accept-log"
import { pullCycle } from "./cycle"
import { startJoined } from "./join-start"
import { loadSpace } from "./load"
import type { WholeLog } from "./log-read"
import { fieldOf } from "./record-values"
import { depsOf, type Session } from "./session"
import { liveRecord } from "./shared"
import { PROVISIONAL_KIND, startSpace } from "./start-space"

/** What `sync accept` confirmed: the space, its kind and name, this account's role, and whether the ledger moved into it. */
export type Accepted = {
	readonly spaceId: string
	readonly kind: "household" | "summary"
	readonly name: string
	readonly role: string
	readonly ledger: boolean
}

/** The space's kind and name, read from its `sync.space` record, which only a pull of the space can give (ADR 0010, decision 6). */
type Facts = { readonly kind: "household" | "summary"; readonly name: string }

/**
 * Confirms a space this device was admitted to (ADR 0010, decisions 2 and 7). The space's log must start at the link's
 * genesis, name this account in an `add` the inviter wrote, and the inviter's safety code must be the one the person read
 * out. Only then is the space started, its name and kind read, and `sync.joined` written. A household writer's ledger moves
 * into it, so the ledger must be empty first.
 */
export async function acceptSpace(
	session: Session,
	input: { readonly spaceId: string; readonly code: string },
): Promise<Accepted | AppError> {
	const join = readJoin(session.db, input.spaceId)
	if (join === null) return fail("sync_join_unknown")
	if (readSpace(session.db, input.spaceId)?.meta.deleted === true) return fail("sync_space_deleted")
	const whole = await joinLog(session, input.spaceId)
	if (isAppError(whole)) return whole
	const refused = logRefusal(session, join, whole, input.code)
	if (refused !== undefined) return refused
	const keyRefused = await keyRefusal(session, input.spaceId, whole)
	if (keyRefused !== undefined) return keyRefused
	const started = await startIfNeeded(session, input.spaceId, whole)
	if (started !== undefined) return started
	const synced = await pullCycle(session)
	if (isAppError(synced)) return synced
	const facts = spaceFacts(session, input.spaceId)
	if (isAppError(facts)) return facts
	const role = await roleOf(session, input.spaceId)
	if (isAppError(role)) return role
	return finishJoin(session, join, { ...facts, role })
}

/** Starts the space when this device holds no sync state for it yet, or undefined when it already does. */
async function startIfNeeded(
	session: Session,
	spaceId: string,
	whole: WholeLog,
): Promise<AppError | undefined> {
	if (readSpace(session.db, spaceId) !== null) return undefined
	return startSpace(session, spaceId, PROVISIONAL_KIND, whole)
}

/**
 * Whether this device holds the keys its `add` gives it, every epoch from the first to the head's (ADR 0010, decision
 * 2), checked before anything is written.
 */
async function keyRefusal(
	session: Session,
	spaceId: string,
	whole: WholeLog,
): Promise<AppError | undefined> {
	const span = epochSpanOf(whole.entries, session.keys.accountId, spaceId)
	if (span === undefined) return fail("sync_space_untrusted")
	const held = await heldKeys(session, spaceId, whole)
	if (isAppError(held)) return held
	return missingKeyRefusal(span, held)
}

/**
 * The epochs this device holds keys for, its envelopes opened in memory when the space is not started yet, so the
 * check runs before anything is written (ADR 0010, decision 2).
 */
async function heldKeys(
	session: Session,
	spaceId: string,
	whole: WholeLog,
): Promise<ReadonlySet<number> | AppError> {
	if (readSpace(session.db, spaceId) === null) {
		const opened = await startJoined(session, spaceId, whole, session.keys.bundle.version)
		return isAppError(opened) ? opened : new Set(opened.state.keys.keys())
	}
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	return isAppError(loaded) ? loaded : new Set(loaded.state.keys.keys())
}

/** The space's kind and name, from its `sync.space` record, or `sync_space_unreadable` while this account cannot read them. */
function spaceFacts(session: Session, spaceId: string): Facts | AppError {
	const named = liveRecord(session.db, spaceId, "sync.space", "space")
	const kind = fieldOf(named, "kind")
	const name = fieldOf(named, "name")
	if ((kind !== "household" && kind !== "summary") || typeof name !== "string") {
		return fail("sync_space_unreadable")
	}
	return { kind, name }
}

/** This account's role in the space, from its own replay of the log (ADR 0004, decision 2). */
async function roleOf(session: Session, spaceId: string): Promise<string | AppError> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const role = loaded.state.logState.members.find(
		(member) => member.account_id === session.keys.accountId,
	)?.role
	return role ?? fail("sync_not_admitted")
}
