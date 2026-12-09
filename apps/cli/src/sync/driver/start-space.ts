import { replayLog } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readSpace, type SpaceKind } from "../store/tables"
import type { WireEnvelope } from "../wire-schemas"
import { startJoined } from "./join-start"
import { readWholeLog, type WholeLog } from "./log-read"
import { saveEngine } from "./save"
import type { Session } from "./session"
import { namedSpaceIds, personalSpaceOf } from "./spaces"
import { expectationOf, joinedKindOf, meOf, trustedAs } from "./trust"

/**
 * The kind a space this device only asked to join holds until the space's own `sync.space` record says (ADR-0010, decision 6).
 * A device's `accept` writes the real kind, and nothing reads the provisional one before then.
 */
export const PROVISIONAL_KIND: SpaceKind = "household"

/**
 * Starts a space's sync state from its whole log (ADR-0095 §2, ADR-0010 decision 7): the log must replay, the envelopes
 * addressed to this account open, and the state is saved under the space's kind. `logEnvelopes` keeps the wire envelopes
 * of entries this device wrote, so a relay restore can append them again.
 */
export async function startSpace(
	session: Session,
	spaceId: string,
	kind: SpaceKind,
	whole: WholeLog,
	logEnvelopes?: ReadonlyMap<number, readonly WireEnvelope[]>,
): Promise<AppError | undefined> {
	if (!replayLog(whole.entries, { spaceId }).ok) return fail("sync_space_untrusted")
	const start = await startJoined(session, spaceId, whole, session.keys.bundle.version)
	if (isAppError(start)) return start
	return saveEngine(
		session.db,
		start.state,
		{ stored: new Map(), logCount: 0, rev: 0 },
		{ accepted: start.accepted, kind, ...(logEnvelopes === undefined ? {} : { logEnvelopes }) },
	)
}

/**
 * Starts every named space this device does not hold yet (ADR-0010, decision 6). A space whose log the relay withholds
 * (`404`: this account is not a member yet) waits; a space whose log is not the one the device expects is skipped, not
 * the whole run. Nothing is written for a skipped space.
 */
export async function startPendingSpaces(session: Session): Promise<AppError | undefined> {
	const db = session.db
	const personal = personalSpaceOf(db)
	if (personal === null) return undefined
	for (const spaceId of namedSpaceIds(db)) {
		if (spaceId === personal || readSpace(db, spaceId) !== null) continue
		const started = await startPending(session, spaceId)
		if (isAppError(started)) return started
	}
	return undefined
}

async function startPending(session: Session, spaceId: string): Promise<AppError | undefined> {
	const expect = expectationOf(session.db, spaceId)
	if (expect === undefined) return undefined
	const whole = await readWholeLog(session.relay, spaceId)
	if (isAppError(whole)) return isNotMember(whole) ? undefined : whole
	if (!replayLog(whole.entries, { spaceId }).ok) return undefined
	if (!trustedAs(whole.entries, meOf(session.keys), expect)) return undefined
	const kind = joinedKindOf(session.db, spaceId) ?? PROVISIONAL_KIND
	return startSpace(session, spaceId, kind, whole)
}

/** A relay that answers `404` for a space: this account has no place in it yet. */
export function isNotMember(error: AppError): boolean {
	const details = error.body.details
	return (
		error.body.code === "sync_relay_refused" &&
		typeof details === "object" &&
		details !== null &&
		"status" in details &&
		details.status === 404
	)
}
