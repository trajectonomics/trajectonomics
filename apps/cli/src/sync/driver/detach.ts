import { memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import type { EngineState } from "../engine"
import { listSpaces, readDevice } from "../store/tables"
import { readRecords } from "../store/tables-records"
import { demotedLedgerHome } from "./housekeep-demoted"
import { dropSpaceRows, moveLedgerHome } from "./ledger-home"
import { isGone, shareValues } from "./record-values"
import type { DepartedSpace, Session } from "./session"
import { type Edit, editSpace, liveRecord, tombstone } from "./shared"
import { namedSpaceIds, personalSpaceOf } from "./spaces"

/** Why a space was departed: the log removed or left this account, or another device detached it (cli ADR-0095 §11). */
export type DepartReason = DepartedSpace["reason"]

/**
 * Whether a space is departed after its log step (cli ADR-0095 §11): not the personal space, this account is no
 * longer a member, and some entry removed it or was its own leave. The reason is the last such entry's kind. A bare
 * relay refusal never departs a space.
 */
export function departureOf(session: Session, state: EngineState): DepartReason | undefined {
	if (state.spaceId === personalSpaceOf(session.db)) return undefined
	if (memberOf(state.logState, session.keys.accountId) !== undefined) return undefined
	return lastDeparture(state, session.keys.accountId)
}

function lastDeparture(state: EngineState, me: string): DepartReason | undefined {
	let reason: DepartReason | undefined
	for (const entry of state.entries) {
		if (entry.kind === "remove" && entry.body["account_id"] === me) reason = "removed"
		if (entry.kind === "leave" && entry.author === me) reason = "left"
	}
	return reason
}

/**
 * Detaches a departed space (cli ADR-0095 §11), three steps that each check their own end state, so a crash at any
 * step is redone by the next cycle: tombstone this account's joined, ledger pointer and invites for the space in its
 * personal space, move the ledger home if the space held it, then drop the space's rows.
 */
export async function detachSpace(
	session: Session,
	spaceId: string,
	_reason: DepartReason,
): Promise<AppError | undefined> {
	const personal = personalSpaceOf(session.db)
	if (personal === null) return fail("sync_not_set_up")
	const edits = detachEdits(session.db, personal, spaceId)
	if (edits.length > 0) {
		const written = await editSpace(session, personal, edits)
		if (isAppError(written)) return written
	}
	if (readDevice(session.db)?.ledgerSpace === spaceId) moveLedgerHome(session.db, spaceId, personal)
	dropSpaceRows(session.db, spaceId)
	return undefined
}

function detachEdits(db: Session["db"], personal: string, spaceId: string): Edit[] {
	const edits: Edit[] = []
	if (liveRecord(db, personal, "sync.joined", spaceId) !== undefined) {
		edits.push(tombstone("sync.joined", spaceId))
	}
	const pointer = liveRecord(db, personal, "sync.ledger", "ledger")
	if (pointer !== undefined && shareValues(pointer)?.["space_id"] === spaceId) {
		edits.push(tombstone("sync.ledger", "ledger"))
	}
	for (const record of readRecords(db, personal)) {
		if (
			record.type === "sync.invite" &&
			!isGone(record) &&
			shareValues(record)?.["space_id"] === spaceId
		) {
			edits.push(tombstone("sync.invite", record.id))
		}
	}
	return edits
}

/**
 * Housekeeping at the start and end of every pull cycle (cli ADR-0095 §11 and §11a): a ledger whose space is no
 * longer named moves home; a ledger holder demoted to a role that cannot write (a reader, or emergency) takes its
 * ledger home too, keeping the space joined; and every other unnamed space's rows are dropped. A dropped space is
 * reported as departed from another device when it held the ledger or a live `sync.joined` existed for it before
 * this cycle (`joinedBefore`); an unnamed space that was never named goes silently.
 */
export async function housekeep(
	session: Session,
	joinedBefore: ReadonlySet<string>,
): Promise<DepartedSpace[] | AppError> {
	const db = session.db
	const personal = personalSpaceOf(db)
	const device = readDevice(db)
	if (personal === null || device === null) return []
	const heldLedger = device.ledgerSpace
	const named = new Set(namedSpaceIds(db))
	if (heldLedger !== personal && !named.has(heldLedger)) moveLedgerHome(db, heldLedger, personal)
	const demoted = await demotedLedgerHome(session, personal)
	if (isAppError(demoted)) return demoted
	return dropUnnamed(session, personal, named, heldLedger, joinedBefore)
}

function dropUnnamed(
	session: Session,
	personal: string,
	named: ReadonlySet<string>,
	heldLedger: string,
	joinedBefore: ReadonlySet<string>,
): DepartedSpace[] {
	const departed: DepartedSpace[] = []
	for (const spaceId of listSpaces(session.db)) {
		if (spaceId === personal || spaceId === readDevice(session.db)?.ledgerSpace) continue
		if (named.has(spaceId)) continue
		const report = spaceId === heldLedger || joinedBefore.has(spaceId)
		dropSpaceRows(session.db, spaceId)
		if (report) departed.push({ spaceId, reason: "other-device" })
	}
	return departed
}
