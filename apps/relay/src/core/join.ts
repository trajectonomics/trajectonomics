import {
	type JoinRequest,
	type PendingRequest,
	validateJoinRequest,
} from "@trajectonomics/sync-core"
import type { SpaceView } from "./gate"
import {
	badRequest,
	type CoreRequest,
	type Deps,
	type Outcome,
	outcomeOf,
	refuse,
	reply,
} from "./request"

/**
 * `POST …/invites/{invite_id}/join` (root ADR 0010, decision 4): stores the caller's join request. A second request
 * on the invite is `409 invite-used`, except the same caller sending the same body again, which is answered as the
 * first was.
 */
export function requestJoin(
	view: SpaceView,
	request: CoreRequest,
	deps: Deps,
	inviteId: string,
): Outcome {
	const parsed = validateJoinRequest(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const join = parsed.value
	if (join.account_id !== deps.caller) return outcomeOf(refuse(403, "forbidden"))
	if (view.role !== undefined) return outcomeOf(refuse(409, "already-member"))
	const invite = view.store.invite(inviteId)
	if (invite === undefined) return outcomeOf(refuse(404, "not-found"))
	if (invite.request !== null) {
		return outcomeOf(sameRequest(invite.request, join) ? pending() : refuse(409, "invite-used"))
	}
	view.store.setJoinRequest(inviteId, { ...join, received_at: deps.now })
	return outcomeOf(pending())
}

/** `GET …/invites/{invite_id}/join`: `pending` for the caller whose request is stored, and `404` for anyone else. */
export function joinStatus(
	view: SpaceView,
	_request: CoreRequest,
	deps: Deps,
	inviteId: string,
): Outcome {
	const held = view.store.invite(inviteId)?.request
	return outcomeOf(held?.account_id === deps.caller ? pending() : refuse(404, "not-found"))
}

/**
 * `DELETE …/invites/{invite_id}/join`: drops a waiting request and keeps the invite, so another can be sent. A device
 * does this for a request whose MAC or card fails, so a junk request can't use up the invite (root ADR 0010, decision 4).
 */
export function clearJoin(
	view: SpaceView,
	_request: CoreRequest,
	deps: Deps,
	inviteId: string,
): Outcome {
	const invite = view.store.invite(inviteId)
	if (invite === undefined || invite.expires_at <= deps.now || invite.request === null) {
		return outcomeOf(refuse(404, "not-found"))
	}
	view.store.clearJoinRequest(inviteId)
	return outcomeOf(reply(200, { deleted: true }))
}

const pending = () => reply(200, { status: "pending" })

/** The same caller's same body: the same account, keys, MAC and card, each a canonical string on the wire. */
function sameRequest(held: PendingRequest, join: JoinRequest): boolean {
	return (
		held.account_id === join.account_id &&
		held.public_keys.x25519 === join.public_keys.x25519 &&
		held.public_keys.ed25519 === join.public_keys.ed25519 &&
		held.mac === join.mac &&
		held.card === join.card
	)
}
