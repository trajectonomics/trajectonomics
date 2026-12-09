import {
	type InviteCreate,
	type InviteListing,
	type JoinRequest,
	validateInviteCreate,
	validateInvitesResponse,
	validateJoinRequest,
	validateJoinStatus,
} from "@trajectonomics/sync-core"
import { z } from "zod"
import { call, decoderOf, spacePath } from "./call"
import { decodedOf, refusedBeforeSend } from "./reply"
import type { RelayReply, Transport } from "./transport"

/** `POST …/invites`: the invite id the relay registered and the expiry it kept (ADR 0010, decision 4). */
export type CreatedInvite = { readonly invite_id: string; readonly expires_at: number }

/** The body a `DELETE` answers with when it removed something. */
export type Deleted = { readonly deleted: true }

const createdInviteSchema: z.ZodType<CreatedInvite> = z.strictObject({
	invite_id: z.string().regex(/^[0-9a-f]{32}$/),
	expires_at: z.number().int().positive(),
})

const deletedSchema: z.ZodType<Deleted> = z.strictObject({ deleted: z.literal(true) })

/** `POST /v1/spaces/{id}/invites`: registers an invite. The body is validated before it is sent. */
export async function createInvite(
	transport: Transport,
	spaceId: string,
	body: InviteCreate,
): Promise<RelayReply<CreatedInvite>> {
	const checked = validateInviteCreate(body)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(
		transport,
		"POST",
		`${spacePath(spaceId)}/invites`,
		checked.value,
		decoderOf(createdInviteSchema),
	)
}

/** `GET /v1/spaces/{id}/invites`: the open invites of a space, each with its join request when one waits. */
export async function listInvites(
	transport: Transport,
	spaceId: string,
): Promise<RelayReply<{ readonly invites: readonly InviteListing[] }>> {
	return call(transport, "GET", `${spacePath(spaceId)}/invites`, undefined, (json) =>
		decodedOf(validateInvitesResponse(json)),
	)
}

/** `DELETE /v1/spaces/{id}/invites/{invite_id}`: declines or cancels an invite, with its request. */
export async function deleteInvite(
	transport: Transport,
	spaceId: string,
	inviteId: string,
): Promise<RelayReply<Deleted>> {
	return call(
		transport,
		"DELETE",
		`${spacePath(spaceId)}/invites/${inviteId}`,
		undefined,
		decoderOf(deletedSchema),
	)
}

/** `POST …/invites/{invite_id}/join`: the invitee's join request. Validated before it is sent. */
export async function joinInvite(
	transport: Transport,
	spaceId: string,
	inviteId: string,
	request: JoinRequest,
): Promise<RelayReply<{ readonly status: "pending" }>> {
	const checked = validateJoinRequest(request)
	if (!checked.ok) return refusedBeforeSend(checked)
	return call(
		transport,
		"POST",
		`${spacePath(spaceId)}/invites/${inviteId}/join`,
		checked.value,
		(json) => decodedOf(validateJoinStatus(json)),
	)
}

/** `GET …/invites/{invite_id}/join`: whether the caller's own request still waits. */
export async function joinStatus(
	transport: Transport,
	spaceId: string,
	inviteId: string,
): Promise<RelayReply<{ readonly status: "pending" }>> {
	return call(
		transport,
		"GET",
		`${spacePath(spaceId)}/invites/${inviteId}/join`,
		undefined,
		(json) => decodedOf(validateJoinStatus(json)),
	)
}

/** `DELETE …/invites/{invite_id}/join`: clears a pending request and keeps the invite (ADR 0010, decision 4). */
export async function deleteJoin(
	transport: Transport,
	spaceId: string,
	inviteId: string,
): Promise<RelayReply<Deleted>> {
	return call(
		transport,
		"DELETE",
		`${spacePath(spaceId)}/invites/${inviteId}/join`,
		undefined,
		decoderOf(deletedSchema),
	)
}
