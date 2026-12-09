import { type AppError, isAppError } from "../../errors"
import { pullCycle } from "./cycle"
import { moveLedger } from "./ledger-move"
import { pushLeaf } from "./push"
import { fieldOf } from "./record-values"
import type { Session } from "./session"
import { editSpace, liveRecord } from "./shared"
import { ledgerSpaceOf } from "./spaces"

/** The member roles that may write a space's records (ADR 0004, decision 2). */
const WRITING_ROLES: readonly string[] = ["owner", "admin", "writer"]

/** Whether a join moves the ledger: a household that this account may write to (ADR 0010, decision 7). */
export function movesLedger(kind: "household" | "summary", role: string): boolean {
	return kind === "household" && WRITING_ROLES.includes(role)
}

/**
 * Moves this device's ledger into a household it joins (ADR 0010, decision 7), one resumable step at a time: the
 * ledger moves only while it is not already this space, the household's records are pulled, and the personal space's
 * `sync.ledger` pointer is written only while it does not already name this space and its genesis. A retry after a
 * failure at any step completes the rest.
 */
export async function joinLedger(
	session: Session,
	personal: string,
	spaceId: string,
	genesis: string,
): Promise<AppError | undefined> {
	if (ledgerSpaceOf(session.db) !== spaceId) {
		moveLedger(session.db, personal, spaceId, { copy: false })
	}
	const reapplied = await pullCycle(session, { skipLocalEdits: true, reapplyAll: true })
	if (isAppError(reapplied)) return reapplied
	if (!pointerNames(session, personal, spaceId, genesis)) {
		const pointer = await editSpace(session, personal, [
			{ type: "sync.ledger", id: "ledger", field: "space_id", value: spaceId },
			{ type: "sync.ledger", id: "ledger", field: "genesis", value: genesis },
		])
		if (pointer !== undefined) return pointer
	}
	const pushed = await pushLeaf(session)
	return isAppError(pushed) ? pushed : undefined
}

/** Whether the personal space's `sync.ledger` pointer already names this space and its genesis. */
function pointerNames(
	session: Session,
	personal: string,
	spaceId: string,
	genesis: string,
): boolean {
	const pointer = liveRecord(session.db, personal, "sync.ledger", "ledger")
	return fieldOf(pointer, "space_id") === spaceId && fieldOf(pointer, "genesis") === genesis
}
