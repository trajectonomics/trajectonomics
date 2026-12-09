import {
	checkJoinRequest,
	fromBase64url,
	INVITE_ROLES,
	type InviteListing,
	type InviteRole,
	type JoinCheck,
} from "@trajectonomics/sync-core"
import type { AppError } from "../../errors"
import { relayError } from "../relay/failure"
import { fieldOf } from "./record-values"
import type { Session } from "./session"
import { liveRecord } from "./shared"
import { personalSpaceOf } from "./spaces"

/** An invite this device made, as its record says it is (ADR 0010, decision 6): its space, secret, role, history and expiry. */
export type InviteRecord = {
	readonly inviteId: string
	readonly spaceId: string
	readonly secret: Uint8Array
	readonly role: InviteRole
	readonly history: "all" | "from-now"
	readonly expiresAt: number
}

/** A join request this device checked: the verified invitee, with its name and safety code (ADR 0010, decision 3). */
export type Verified = Extract<JoinCheck, { readonly ok: true }>

/** What checking a listed request gave: a request that passes, one kept back with its reason, or one cleared from the relay. */
export type Checked =
	| { readonly kind: "ready"; readonly invite: InviteRecord; readonly verified: Verified }
	| { readonly kind: "refused"; readonly reason: string }
	| { readonly kind: "cleared"; readonly reason: string }

/** The local record of an invite this device made: a record, `gone` when it expired, `malformed` when it is not one, or undefined. */
export function inviteRecordOf(
	session: Session,
	inviteId: string,
): InviteRecord | "gone" | "malformed" | undefined {
	const personal = personalSpaceOf(session.db)
	const record =
		personal === null ? undefined : liveRecord(session.db, personal, "sync.invite", inviteId)
	if (record === undefined) return undefined
	const spaceId = fieldOf(record, "space_id")
	const role = fieldOf(record, "role")
	const history = fieldOf(record, "history")
	const expiresAt = fieldOf(record, "expires_at")
	const secret = fromBase64url(String(fieldOf(record, "secret")))
	if (typeof spaceId !== "string" || secret === undefined || typeof expiresAt !== "number")
		return "malformed"
	if (
		!INVITE_ROLES.some((known) => known === role) ||
		(history !== "all" && history !== "from-now")
	) {
		return "malformed"
	}
	if (expiresAt <= session.now()) return "gone"
	return { inviteId, spaceId, secret, role: role as InviteRole, history, expiresAt }
}

/**
 * Checks one listed join request against this device's own invite (ADR 0010, decision 3): the record must still be live,
 * and the request's MAC and card must check. A request that fails is cleared at once, so a junk request cannot use up the
 * invite. The role and history come from the record, never from the relay.
 */
export async function checkListed(
	session: Session,
	spaceId: string,
	listing: InviteListing,
): Promise<Checked | AppError> {
	const record = inviteRecordOf(session, listing.invite_id)
	if (record === undefined) return { kind: "refused", reason: "no-local-invite" }
	if (record === "malformed") return { kind: "refused", reason: "malformed-invite" }
	if (record === "gone") return { kind: "refused", reason: "expired" }
	if (record.spaceId !== spaceId) return { kind: "refused", reason: "space-mismatch" }
	const request = listing.request
	if (request === null) return { kind: "refused", reason: "no-request" }
	const check = checkJoinRequest({
		secret: record.secret,
		spaceId,
		request: {
			account_id: request.account_id,
			public_keys: request.public_keys,
			mac: request.mac,
			card: request.card,
		},
	})
	if (!check.ok) {
		const cleared = await session.relay.deleteJoin(spaceId, listing.invite_id)
		if (!cleared.ok) return relayError(cleared)
		return { kind: "cleared", reason: check.problem }
	}
	return { kind: "ready", invite: record, verified: check }
}

/** The space's name, from its `sync.space` record, when this device can read it (ADR 0010, decision 6). */
export function spaceNameOf(session: Session, spaceId: string): string | null {
	const name = fieldOf(liveRecord(session.db, spaceId, "sync.space", "space"), "name")
	return typeof name === "string" ? name : null
}
