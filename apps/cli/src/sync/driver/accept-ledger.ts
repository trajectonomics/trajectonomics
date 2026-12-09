import { type AppError, isAppError } from "../../errors"
import { pullCycle } from "./cycle"
import { moveLedger } from "./ledger-move"
import { pushLeaf } from "./push"
import type { Session } from "./session"
import { editSpace } from "./shared"

/** The member roles that may write a space's records (ADR 0004, decision 2). */
const WRITING_ROLES: readonly string[] = ["owner", "admin", "writer"]

/** Whether a join moves the ledger: a household that this account may write to (ADR 0010, decision 7). */
export function movesLedger(kind: "household" | "summary", role: string): boolean {
	return kind === "household" && WRITING_ROLES.includes(role)
}

/**
 * Moves this device's ledger into a household it joins (ADR 0010, decision 7): the household's records take the ledger's
 * rows, so the first pull applies them all, and the personal space's `sync.ledger` pointer names it last.
 */
export async function joinLedger(
	session: Session,
	personal: string,
	spaceId: string,
	genesis: string,
): Promise<AppError | undefined> {
	moveLedger(session.db, personal, spaceId, { copy: false })
	const reapplied = await pullCycle(session, { skipLocalEdits: true, reapplyAll: true })
	if (isAppError(reapplied)) return reapplied
	const pointer = await editSpace(session, personal, [
		{ type: "sync.ledger", id: "ledger", field: "space_id", value: spaceId },
		{ type: "sync.ledger", id: "ledger", field: "genesis", value: genesis },
	])
	if (pointer !== undefined) return pointer
	const pushed = await pushLeaf(session)
	return isAppError(pushed) ? pushed : undefined
}
