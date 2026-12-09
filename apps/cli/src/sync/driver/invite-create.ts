import {
	entryHash,
	formatInviteLink,
	type InviteRole,
	inviteIdOf,
	makeInviteSecret,
	toBase64url,
	toHex,
} from "@trajectonomics/sync-core"
import { type AppError, isAppError } from "../../errors"
import { relayError } from "../relay/failure"
import { scopeOf } from "./invite-scope"
import { pushLeaf } from "./push"
import type { Session } from "./session"
import { editSpace } from "./shared"

/** An invite lives seven days at most (ADR 0004, decision 5; ADR 0010, decision 4). */
export const INVITE_LIFE_MS: number = 7 * 24 * 60 * 60 * 1000

/** What `sync invite` asks for: the space, and the role and history the invite grants when named. */
export type InviteInput = {
	readonly spaceId: string
	readonly role?: InviteRole
	readonly history?: "all" | "from-now"
}

/** The invite `sync invite` made: the link to share, and the invite's id, role, history and expiry. */
export type InviteMade = {
	readonly link: string
	readonly inviteId: string
	readonly role: InviteRole
	readonly history: "all" | "from-now"
	readonly expiresAt: number
}

/**
 * Makes an invite to a space this account owns or administers (ADR 0004, decision 5; ADR 0010, decision 4). The invite's
 * record goes into the personal space before the relay hears of it, so any of this account's devices can finish it. The
 * link names the space, its genesis hash, this account and the relay, and carries the secret in its fragment.
 */
export async function inviteTo(
	session: Session,
	input: InviteInput,
): Promise<InviteMade | AppError> {
	const scope = await scopeOf(session, input)
	if (isAppError(scope)) return scope
	const secret = makeInviteSecret(session.random)
	const inviteId = toHex(inviteIdOf(secret))
	const expiresAt = session.now() + INVITE_LIFE_MS
	const recorded = await editSpace(session, scope.personal, [
		{ type: "sync.invite", id: inviteId, field: "space_id", value: input.spaceId },
		{ type: "sync.invite", id: inviteId, field: "secret", value: toBase64url(secret) },
		{ type: "sync.invite", id: inviteId, field: "role", value: scope.role },
		{ type: "sync.invite", id: inviteId, field: "history", value: scope.history },
		{ type: "sync.invite", id: inviteId, field: "expires_at", value: expiresAt },
	])
	if (isAppError(recorded)) return recorded
	const registered = await session.relay.createInvite(input.spaceId, {
		invite_id: inviteId,
		role: scope.role,
		expires_at: expiresAt,
	})
	if (!registered.ok) return relayError(registered)
	const link = formatInviteLink({
		spaceId: input.spaceId,
		genesisHash: entryHash(scope.genesis),
		inviter: session.keys.accountId,
		secret,
		relay: session.keys.relay,
	})
	const pushed = await pushLeaf(session)
	if (isAppError(pushed)) return pushed
	return { link, inviteId, role: scope.role, history: scope.history, expiresAt }
}
