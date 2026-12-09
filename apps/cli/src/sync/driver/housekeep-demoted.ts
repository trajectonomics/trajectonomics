import { canWrite, type LogState, memberOf } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { readDevice, readSpace } from "../store/tables"
import { moveLedgerHome } from "./ledger-home"
import { shareValues } from "./record-values"
import type { Session } from "./session"
import { editSpace, liveRecord, tombstone } from "./shared"

/**
 * A demoted ledger holder goes home (cli ADR-0095 §11a, reversible): when the ledger's space is not personal and
 * its stored log state gives this account a role that cannot write, the personal space's `sync.ledger` pointer is
 * tombstoned (when live and naming that space) and the ledger moves home. The space stays joined, with its rows,
 * so the person still reads it as a reader; a later promotion does not move the ledger back.
 */
export async function demotedLedgerHome(
	session: Session,
	personal: string,
): Promise<AppError | undefined> {
	const db = session.db
	const ledger = readDevice(db)?.ledgerSpace
	if (ledger === undefined || ledger === personal) return undefined
	const row = readSpace(db, ledger)
	if (row === null) return undefined
	const logState = row.meta.logState as unknown as LogState
	if (!Array.isArray(logState.members)) return undefined
	const role = memberOf(logState, session.keys.accountId)?.role
	if (role === undefined || canWrite(role)) return undefined
	const pointer = liveRecord(db, personal, "sync.ledger", "ledger")
	if (pointer !== undefined && shareValues(pointer)?.["space_id"] === ledger) {
		const written = await editSpace(session, personal, [tombstone("sync.ledger", "ledger")])
		if (isAppError(written)) return written
	}
	moveLedgerHome(db, ledger, personal)
	return undefined
}
