import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { type Admitted, admitted } from "./admit-write"
import { pullCycle } from "./cycle"
import { checkListed, type InviteRecord, inviteRecordOf, type Verified } from "./invite-records"
import { managerOf } from "./invite-scope"
import { loadSpace } from "./load"
import { codeMatches } from "./safety-code"
import { depsOf, type Session } from "./session"

export type { Admitted } from "./admit-write"

/**
 * Admits a join request this device's invite received (ADR 0004, decision 5; ADR 0010, decisions 3 and 6). The request is
 * checked again from the relay's listing, and its safety code must match the code the person reads from the invitee's
 * device. Nothing is written unless the code matches.
 */
export async function admitRequest(
	session: Session,
	input: { readonly inviteId: string; readonly code: string },
): Promise<Admitted | AppError> {
	const invite = inviteRecordOf(session, input.inviteId)
	if (invite === undefined || invite === "malformed") return fail("sync_request_unknown")
	if (invite === "gone") return fail("sync_invite_expired")
	const storedDeleted = await deletedRefusal(session, invite.spaceId)
	if (storedDeleted !== undefined) return storedDeleted
	const pulled = await pullCycle(session)
	if (isAppError(pulled)) return pulled
	const manager = await managerRefusal(session, invite)
	if (manager !== undefined) return manager
	const verified = await listedRequest(session, invite)
	if (isAppError(verified)) return verified
	if (!codeMatches(input.code, verified.safetyCode)) return fail("sync_code_mismatch")
	return admitted(session, invite, verified)
}

/**
 * The refusal for a space this device already holds as deleted by its owner, checked before the pull so a deleted
 * space makes no relay call at all from `admit`. A space this device does not hold yet loads as an error here and
 * is left to the pull, which starts it when the space is named, exactly as before.
 */
async function deletedRefusal(session: Session, spaceId: string): Promise<AppError | undefined> {
	const loaded = await loadSpace(session.db, spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return undefined
	return loaded.state.deleted ? fail("sync_space_deleted") : undefined
}

/** Owners and admins manage an invite, and only an owner grants the `admin` role (ADR 0004, decision 2). */
async function managerRefusal(
	session: Session,
	invite: InviteRecord,
): Promise<AppError | undefined> {
	const loaded = await loadSpace(session.db, invite.spaceId, session.keys, depsOf(session))
	if (isAppError(loaded)) return loaded
	if (loaded.state.deleted) return fail("sync_space_deleted")
	if (!managerOf(loaded.state.logState, session.keys.accountId)) return fail("sync_not_allowed")
	const owner = loaded.state.logState.owner === session.keys.accountId
	return invite.role === "admin" && !owner ? fail("sync_not_allowed") : undefined
}

/** The invite's request as the relay lists it now, checked against this device's own record (ADR 0010, decision 3). */
async function listedRequest(session: Session, invite: InviteRecord): Promise<Verified | AppError> {
	const listed = await session.relay.listInvites(invite.spaceId)
	if (!listed.ok) return relayError(listed)
	const listing = listed.body.invites.find((item) => item.invite_id === invite.inviteId)
	if (listing === undefined || listing.request === null) return fail("sync_request_unknown")
	const checked = await checkListed(session, invite.spaceId, listing)
	if (isAppError(checked)) return checked
	if (checked.kind === "cleared") return fail("sync_request_invalid")
	if (checked.kind === "refused") return fail("sync_request_unknown")
	return checked.verified
}
