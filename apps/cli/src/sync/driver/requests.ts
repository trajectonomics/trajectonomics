import type { InviteRole } from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { readSpace } from "../store/tables"
import { type Checked, checkListed, spaceNameOf } from "./invite-records"
import type { Session } from "./session"

/** One join request `sync requests` lists: pending for this account to decide, or cleared or refused with its reason (ADR 0010, decision 3). */
export type RequestRow =
	| {
			readonly status: "pending"
			readonly inviteId: string
			readonly spaceId: string
			readonly spaceName: string | null
			readonly role: InviteRole
			readonly history: "all" | "from-now"
			readonly accountId: string
			readonly name: string
			readonly safetyCode: string
	  }
	| {
			readonly status: "cleared" | "refused"
			readonly inviteId: string
			readonly spaceId: string
			readonly reason: string
	  }

/**
 * The join requests waiting on this account's spaces (ADR 0010, decision 4): every space the account owns or administers
 * lists its invites, and each invite with a request is checked against this device's own record.
 */
export async function listRequests(
	session: Session,
): Promise<{ readonly requests: readonly RequestRow[] } | AppError> {
	const me = await session.relay.me()
	if (!me.ok) return relayError(me)
	const rows: RequestRow[] = []
	for (const space of me.body.spaces) {
		if (space.role !== "owner" && space.role !== "admin") continue
		// A space its owner deleted makes no relay call from this command either.
		if (readSpace(session.db, space.space_id)?.meta.deleted === true) continue
		const found = await requestsIn(session, space.space_id)
		if (isAppError(found)) return found
		rows.push(...found)
	}
	return { requests: rows }
}

/** The requests waiting on one space's invites, each checked against this device's record (ADR 0010, decision 3). */
async function requestsIn(session: Session, spaceId: string): Promise<RequestRow[] | AppError> {
	const listed = await session.relay.listInvites(spaceId)
	if (!listed.ok) return relayError(listed)
	const rows: RequestRow[] = []
	for (const listing of listed.body.invites) {
		if (listing.request === null) continue
		const checked = await checkListed(session, spaceId, listing)
		if (isAppError(checked)) return checked
		rows.push(rowOf(session, spaceId, listing.invite_id, checked))
	}
	return rows
}

function rowOf(session: Session, spaceId: string, inviteId: string, checked: Checked): RequestRow {
	if (checked.kind !== "ready")
		return { status: checked.kind, inviteId, spaceId, reason: checked.reason }
	return {
		status: "pending",
		inviteId,
		spaceId,
		spaceName: spaceNameOf(session, spaceId),
		role: checked.invite.role,
		history: checked.invite.history,
		accountId: checked.verified.accountId,
		name: checked.verified.name,
		safetyCode: checked.verified.safetyCode,
	}
}
