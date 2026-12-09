import type { InviteListing, PendingRequest } from "@trajectonomics/sync-core"
import type { Hex, SpaceStore } from "../core/ports"
import type { SpaceData } from "./state"

/** The invite methods of a space's store (relay ADR 0001, decision 3; root ADR 0010, decision 4). */
export type InviteMethods = Pick<
	SpaceStore,
	| "invites"
	| "invite"
	| "putInvite"
	| "deleteInvite"
	| "setJoinRequest"
	| "clearJoinRequest"
	| "dropInvitesOf"
	| "dropExpiredInvites"
>

/** `find` reads a space's rows, and `ensure` creates them for a write, as the space store does. */
export function inviteStore(
	find: () => SpaceData | undefined,
	ensure: () => SpaceData,
): InviteMethods {
	const update = (inviteId: Hex, change: (invite: InviteListing) => InviteListing): void => {
		const data = find()
		const invite = data?.invites.get(inviteId)
		if (data !== undefined && invite !== undefined) data.invites.set(inviteId, change(invite))
	}
	const dropWhere = (drop: (invite: InviteListing) => boolean): void => {
		const data = find()
		if (data === undefined) return
		for (const [inviteId, invite] of data.invites) {
			if (drop(invite)) data.invites.delete(inviteId)
		}
	}
	return {
		invites: (now) =>
			[...(find()?.invites.values() ?? [])]
				.filter((invite) => invite.expires_at > now)
				.sort((a, b) => (a.invite_id < b.invite_id ? -1 : 1)),
		invite: (inviteId) => find()?.invites.get(inviteId),
		putInvite(invite) {
			ensure().invites.set(invite.invite_id, invite)
		},
		deleteInvite(inviteId) {
			find()?.invites.delete(inviteId)
		},
		setJoinRequest: (inviteId, request: PendingRequest) =>
			update(inviteId, (invite) => ({ ...invite, request })),
		clearJoinRequest: (inviteId) => update(inviteId, (invite) => ({ ...invite, request: null })),
		dropInvitesOf: (accountId) => dropWhere((invite) => invite.request?.account_id === accountId),
		dropExpiredInvites: (now) => dropWhere((invite) => invite.expires_at <= now),
	}
}
