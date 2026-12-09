import { type AppError, fail, isAppError } from "../../errors"
import { deleteJoin, type JoinRow } from "../store/joins"
import { readSpace, writeSpace } from "../store/tables"
import { ledgerIsEmpty } from "../store/tables-queue"
import type { Accepted } from "./accept"
import { joinLedger, movesLedger } from "./accept-ledger"
import { pushLeaf } from "./push"
import type { Session } from "./session"
import { editSpace, liveRecord } from "./shared"
import { ledgerSpaceOf, personalSpaceOf } from "./spaces"

/**
 * The writes that confirm a join, in order: the ledger's checks first, then the ledger move, `sync.joined`, and the
 * cleanup last (ADR 0010, decision 7). Each step checks its own end state, so a retry after a failure at any step
 * completes the rest. A household writer's join moves the ledger, and only into an empty one.
 */
export async function finishJoin(
	session: Session,
	join: JoinRow,
	space: { readonly kind: "household" | "summary"; readonly name: string; readonly role: string },
): Promise<Accepted | AppError> {
	const personal = personalSpaceOf(session.db)
	if (personal === null) return fail("sync_not_set_up")
	const writes = movesLedger(space.kind, space.role)
	const ledger = ledgerSpaceOf(session.db)
	if (writes && ledger !== null && ledger !== personal && ledger !== join.spaceId) {
		return fail("sync_already_in_household")
	}
	if (writes && ledger !== join.spaceId && !ledgerIsEmpty(session.db)) {
		return fail("sync_join_needs_empty_ledger")
	}
	if (writes) {
		const moved = await joinLedger(session, personal, join.spaceId, join.genesis)
		if (moved !== undefined) return moved
	}
	const recorded = await recordJoin(session, personal, join, space.kind)
	if (recorded !== undefined) return recorded
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	deleteJoin(session.db, join.spaceId)
	return {
		spaceId: join.spaceId,
		kind: space.kind,
		name: space.name,
		role: space.role,
		ledger: ledgerSpaceOf(session.db) === join.spaceId,
	}
}

/**
 * Writes `sync.joined` in the personal space unless it is already there, and the space's kind as the record gives
 * it (ADR 0010, decision 6).
 */
async function recordJoin(
	session: Session,
	personal: string,
	join: JoinRow,
	kind: "household" | "summary",
): Promise<AppError | undefined> {
	const row = readSpace(session.db, join.spaceId)
	if (row !== null && row.kind !== kind) writeSpace(session.db, { ...row, kind })
	if (liveRecord(session.db, personal, "sync.joined", join.spaceId) !== undefined) return undefined
	return editSpace(session, personal, [
		{ type: "sync.joined", id: join.spaceId, field: "genesis", value: join.genesis },
		{ type: "sync.joined", id: join.spaceId, field: "inviter", value: join.inviter },
		{ type: "sync.joined", id: join.spaceId, field: "kind", value: kind },
	])
}
