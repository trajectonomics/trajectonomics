import { validateInviteCreate } from "@trajectonomics/sync-core"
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

const DAY_MS = 86_400_000

/** An invite lives seven days at most, whatever expiry its creator asks for (root ADR 0010, decision 4). */
export const INVITE_MAX_MS = 7 * DAY_MS

/** A space holds at most this many open invites (root ADR 0010, decision 4). */
export const MAX_OPEN_INVITES = 20

/** `POST /v1/spaces/{id}/invites`: registers an invite. Only the owner may grant `admin`. */
export function createInvite(view: SpaceView, request: CoreRequest, deps: Deps): Outcome {
	const parsed = validateInviteCreate(request.body)
	if (!parsed.ok) return outcomeOf(badRequest(parsed))
	const { invite_id: inviteId, role, expires_at: asked } = parsed.value
	if (role === "admin" && view.role !== "owner") return outcomeOf(refuse(403, "forbidden"))
	if (asked <= deps.now) return outcomeOf(badRequest({ code: "expired", field: "expires_at" }))
	const { store } = view
	if (store.invite(inviteId) !== undefined) return outcomeOf(refuse(409, "invite-exists"))
	if (store.invites(deps.now).length >= MAX_OPEN_INVITES) {
		return outcomeOf(refuse(409, "too-many-invites"))
	}
	const expiresAt = Math.min(asked, deps.now + INVITE_MAX_MS)
	store.putInvite({
		invite_id: inviteId,
		role,
		expires_at: expiresAt,
		created_by: deps.caller,
		request: null,
	})
	return outcomeOf(reply(200, { invite_id: inviteId, expires_at: expiresAt }))
}

/** `GET /v1/spaces/{id}/invites`: the unexpired invites, each with the join request waiting on it, if any. */
export function listInvites(view: SpaceView, _request: CoreRequest, deps: Deps): Outcome {
	return outcomeOf(reply(200, { invites: view.store.invites(deps.now) }))
}

/** `DELETE /v1/spaces/{id}/invites/{invite_id}`: declines or cancels an invite, with its join request. */
export function deleteInvite(
	view: SpaceView,
	_request: CoreRequest,
	_deps: Deps,
	inviteId: string,
): Outcome {
	if (view.store.invite(inviteId) === undefined) return outcomeOf(refuse(404, "not-found"))
	view.store.deleteInvite(inviteId)
	return outcomeOf(reply(200, { deleted: true }))
}
