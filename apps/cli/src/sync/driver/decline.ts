import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { readSpace } from "../store/tables"
import { isStatus } from "./fail"
import { pushLeaf } from "./push"
import { fieldOf } from "./record-values"
import type { Session } from "./session"
import { editSpace, liveRecord, tombstone } from "./shared"
import { personalSpaceOf } from "./spaces"

/** What `sync decline` removed: the invite and its space. */
export type Declined = {
	readonly spaceId: string
	readonly inviteId: string
	readonly declined: true
}

/**
 * Declines a join request (ADR 0010, decision 4): the relay forgets the invite, and this device tombstones its record, so no
 * other device of the account finishes it. A relay `404` means it was already gone, which is the same outcome.
 */
export async function declineRequest(
	session: Session,
	input: { readonly inviteId: string },
): Promise<Declined | AppError> {
	const personal = personalSpaceOf(session.db)
	if (personal === null) return fail("sync_not_set_up")
	const record = liveRecord(session.db, personal, "sync.invite", input.inviteId)
	const spaceId = fieldOf(record, "space_id")
	if (typeof spaceId !== "string") return fail("sync_request_unknown")
	// A space its owner deleted is gone at the relay, so there is no invite to withdraw there; the local record is
	// still tombstoned below, so no other device of the account finishes it.
	if (readSpace(session.db, spaceId)?.meta.deleted !== true) {
		const withdrawn = await session.relay.deleteInvite(spaceId, input.inviteId)
		if (!withdrawn.ok && !isStatus(withdrawn, 404)) return relayError(withdrawn)
	}
	const forgotten = await editSpace(session, personal, [tombstone("sync.invite", input.inviteId)])
	if (isAppError(forgotten)) return forgotten
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	return { spaceId, inviteId: input.inviteId, declined: true }
}
