import { type AppError, fail, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { setLogEnvelopes } from "../store/joins"
import { readRecords } from "../store/tables-records"
import { appendAdd } from "./admit-append"
import { pullCycle } from "./cycle"
import { isStatus } from "./fail"
import type { InviteRecord, Verified } from "./invite-records"
import { envelopesText } from "./persist"
import { pushLeaf } from "./push"
import { isGone } from "./record-values"
import type { Session } from "./session"
import { type Edit, editSpace, tombstone } from "./shared"
import { personalSpaceOf } from "./spaces"
import { wireOf } from "./wire"

/** What `sync admit` added: the space, the invitee, the card name, the role and history the record gave, and the entry's number. */
export type Admitted = {
	readonly spaceId: string
	readonly inviteId: string
	readonly accountId: string
	readonly name: string
	readonly role: InviteRecord["role"]
	readonly history: InviteRecord["history"]
	readonly n: number
}

/**
 * Writes the `add`, then the invitee's card into the space, then retires the invite everywhere (ADR 0010, decision 6). The
 * add's envelopes are kept with its log row, so a relay restore can append it again (ADR 0095 §3).
 */
export async function admitted(
	session: Session,
	invite: InviteRecord,
	verified: Verified,
): Promise<Admitted | AppError> {
	const appended = await appendAdd(session, invite, verified, false)
	if (isAppError(appended)) return appended
	const synced = await pullCycle(session)
	if (isAppError(synced)) return synced
	setLogEnvelopes(
		session.db,
		invite.spaceId,
		appended.n,
		envelopesText(appended.envelopes.map(wireOf)),
	)
	const carded = await editSpace(session, invite.spaceId, [
		...refreshedEdits(session, invite),
		{ type: "sync.card", id: verified.accountId, field: "name", value: verified.name },
	])
	if (carded !== undefined) return carded
	const retired = await retire(session, invite)
	if (retired !== undefined) return retired
	return {
		spaceId: invite.spaceId,
		inviteId: invite.inviteId,
		accountId: verified.accountId,
		name: verified.name,
		role: invite.role,
		history: invite.history,
		n: appended.n,
	}
}

/**
 * The writes that re-encrypt the space's older records under the new epoch (ADR 0004, decision 4), for a `from-now`
 * invite: its `sync.space` record and every `sync.card` this device holds, rewritten with the same values and a fresh
 * clock tick on every field, so they go out in the same push as the new member's card, sealed under the new epoch the
 * member holds. An `all` invite already holds the keys of every epoch, so nothing is rewritten.
 */
function refreshedEdits(session: Session, invite: InviteRecord): readonly Edit[] {
	if (invite.history !== "from-now") return []
	return readRecords(session.db, invite.spaceId)
		.filter((record) => !isGone(record))
		.filter(
			(record) =>
				(record.type === "sync.space" && record.id === "space") || record.type === "sync.card",
		)
		.flatMap((record) =>
			Object.keys(record.fields).map((field) => ({
				type: record.type,
				id: record.id,
				field,
				value: record.fields[field]?.[0] as Edit["value"],
			})),
		)
}

/**
 * Pushes the card, withdraws the invite from the relay (a `404` means it is already gone), and tombstones this device's
 * record, so no other device of the account finishes the same invite.
 */
async function retire(session: Session, invite: InviteRecord): Promise<AppError | undefined> {
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	const withdrawn = await session.relay.deleteInvite(invite.spaceId, invite.inviteId)
	if (!withdrawn.ok && !isStatus(withdrawn, 404)) return relayError(withdrawn)
	const personal = personalSpaceOf(session.db)
	if (personal === null) return fail("sync_not_set_up")
	const forgotten = await editSpace(session, personal, [tombstone("sync.invite", invite.inviteId)])
	if (forgotten !== undefined) return forgotten
	const finished = await pushLeaf(session)
	return isAppError(finished) ? finished : undefined
}
