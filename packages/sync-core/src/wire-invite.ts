import { fail, isFailure, recordWith, type WireResult } from "./wire-fields"
import {
	accountField,
	hexField,
	INVITE_LIMITS,
	type InviteRole,
	positiveField,
	roleField,
} from "./wire-invite-fields"
import { JOIN_REQUEST_KEYS, type PendingRequest, requestOf } from "./wire-join"

/** A `POST /v1/spaces/{id}/invites` body (ADR 0010, decision 4). */
export type InviteCreate = {
	readonly invite_id: string
	readonly role: InviteRole
	readonly expires_at: number
}

/** One open invite of a space, as `GET /v1/spaces/{id}/invites` lists it (ADR 0010, decision 4). */
export type InviteListing = {
	readonly invite_id: string
	readonly role: InviteRole
	readonly expires_at: number
	readonly created_by: string
	readonly request: PendingRequest | null
}

/** Checks a `POST …/invites` body: exactly `invite_id`, `role` and `expires_at` (ADR 0010, decision 4). */
export function validateInviteCreate(body: unknown): WireResult<InviteCreate> {
	const record = recordWith(body, ["invite_id", "role", "expires_at"], [], "invite")
	if (isFailure(record)) return record
	const inviteId = hexField(record["invite_id"], 16, "invite_id")
	if (isFailure(inviteId)) return inviteId
	const role = roleField(record["role"])
	if (isFailure(role)) return role
	const expiresAt = positiveField(record["expires_at"], "expires_at")
	if (isFailure(expiresAt)) return expiresAt
	return { ok: true, value: { invite_id: inviteId, role, expires_at: expiresAt } }
}

/**
 * Checks a `GET …/invites` body (ADR 0010, decision 4): at most 20 invites, each with its id, role,
 * expiry, creator and either no request or a join request with its `received_at`. It never throws, so
 * a client can run it on a hostile relay's reply.
 */
export function validateInvitesResponse(
	body: unknown,
): WireResult<{ readonly invites: readonly InviteListing[] }> {
	const record = recordWith(body, ["invites"], [], "invites")
	if (isFailure(record)) return record
	const list = record["invites"]
	if (!Array.isArray(list)) return fail("bad-field", "invites")
	if (list.length > INVITE_LIMITS.invitesPerSpace) return fail("too-many-invites", "invites")
	const invites: InviteListing[] = []
	for (const item of list) {
		const listing = listingOf(item)
		if (!listing.ok) return listing
		invites.push(listing.value)
	}
	return { ok: true, value: { invites } }
}

/** Checks a `GET …/invites/{invite_id}/join` body: exactly `{status: "pending"}` (ADR 0010, decision 4). */
export function validateJoinStatus(body: unknown): WireResult<{ readonly status: "pending" }> {
	const record = recordWith(body, ["status"], [], "status")
	if (isFailure(record)) return record
	return record["status"] === "pending"
		? { ok: true, value: { status: "pending" } }
		: fail("bad-field", "status")
}

function listingOf(item: unknown): WireResult<InviteListing> {
	const fields = ["invite_id", "role", "expires_at", "created_by", "request"]
	const record = recordWith(item, fields, [], "invite")
	if (isFailure(record)) return record
	const inviteId = hexField(record["invite_id"], 16, "invite_id")
	if (isFailure(inviteId)) return inviteId
	const role = roleField(record["role"])
	if (isFailure(role)) return role
	const expiresAt = positiveField(record["expires_at"], "expires_at")
	if (isFailure(expiresAt)) return expiresAt
	const createdBy = accountField(record["created_by"], "created_by")
	if (isFailure(createdBy)) return createdBy
	const request = requestSlot(record["request"])
	if (!request.ok) return request
	const value = {
		invite_id: inviteId,
		role,
		expires_at: expiresAt,
		created_by: createdBy,
		request: request.value,
	}
	return { ok: true, value }
}

/** A listed request is `null`, or a join request with a positive `received_at`. */
function requestSlot(value: unknown): WireResult<PendingRequest | null> {
	if (value === null) return { ok: true, value: null }
	const record = recordWith(value, [...JOIN_REQUEST_KEYS, "received_at"], [], "request")
	if (isFailure(record)) return record
	const request = requestOf(record)
	if (!request.ok) return request
	const receivedAt = positiveField(record["received_at"], "received_at")
	if (isFailure(receivedAt)) return receivedAt
	return { ok: true, value: { ...request.value, received_at: receivedAt } }
}
