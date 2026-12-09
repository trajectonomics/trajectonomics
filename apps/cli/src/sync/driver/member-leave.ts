import { memberOf } from "@trajectonomics/sync-core"
import { type AppError, fail, isAppError } from "../../errors"
import { readDevice, readSpace, syncEnabled } from "../store/tables"
import { detachSpace } from "./detach"
import { loadSpace } from "./load"
import { appendEntry } from "./member-entry"
import { pushLeaf } from "./push"
import { depsOf, type Session } from "./session"

/** What `sync leave` did: the space, its kind, the leave entry's number, and whether the ledger moved home. */
export type Left = {
	readonly spaceId: string
	readonly kind: "household" | "summary"
	readonly n: number
	readonly ledgerMoved: boolean
}

/**
 * Leaves a space (cli ADR-0095 §11): refuses in order not-set-up, no such space, the personal space, no such member
 * (this account), and the owner; then pushes this account's last edits while it still can, posts its `leave`, detaches
 * the space so the ledger goes home, and pushes again to send the personal space's tombstones and moved rows. An
 * account removed meanwhile (`unknown-author` on the retry, or its space already detached by a pull) continues to the
 * detach, which is idempotent.
 */
export async function leaveSpace(session: Session, spaceId: string): Promise<Left | AppError> {
	const checked = await preflight(session, spaceId)
	if (isAppError(checked)) return checked
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const appended = await appendEntry(session, spaceId, "leave", {})
	if (isAppError(appended) && !removedMeanwhile(session, spaceId, appended)) return appended
	const detached = await detachSpace(session, spaceId, "left")
	if (isAppError(detached)) return detached
	const again = await pushLeaf(session)
	if (isAppError(again)) return again
	return {
		spaceId,
		kind: checked.kind,
		n: isAppError(appended) ? checked.n : appended.n,
		ledgerMoved: checked.ledgerMoved,
	}
}

type Checked = {
	readonly kind: "household" | "summary"
	readonly ledgerMoved: boolean
	/** The space's log head before leaving, used when the leave entry itself was never posted. */
	readonly n: number
}

async function preflight(session: Session, spaceId: string): Promise<Checked | AppError> {
	if (!syncEnabled(session.db)) return fail("sync_not_set_up")
	const row = readSpace(session.db, spaceId)
	if (row === null) return fail("sync_no_such_space")
	if (row.kind === "personal") return fail("sync_personal_space")
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	const member = memberOf(loaded.state.logState, session.keys.accountId)
	if (member === undefined) return fail("sync_no_such_member")
	if (member.role === "owner") return fail("sync_owner_cannot_leave")
	return {
		kind: row.kind === "summary" ? "summary" : "household",
		ledgerMoved: readDevice(session.db)?.ledgerSpace === spaceId,
		n: loaded.state.logState.n,
	}
}

/**
 * Whether an append failure says this account was already removed, so the detach still runs (cli ADR-0095 §11):
 * `sync_no_such_member` from the retry's draft, or `sync_not_set_up` only when the pull inside the append already
 * detached the space (its row is gone while sync stays on). Any other `sync_not_set_up` leaves the space as it is.
 */
export function removedMeanwhile(session: Session, spaceId: string, error: AppError): boolean {
	if (error.body.code === "sync_no_such_member") return true
	return (
		error.body.code === "sync_not_set_up" &&
		syncEnabled(session.db) &&
		readSpace(session.db, spaceId) === null
	)
}
