import type {
	InviteListing,
	InviteRole,
	JoinRequest,
	PendingRequest,
} from "@trajectonomics/sync-core"
import type { Hex, SpaceStore } from "../core/ports"
import type { SqlDb } from "./db"

/** An invite as the `invites` table holds it: its join request as JSON, with the requester and the time beside it. */
type InviteRow = {
	readonly invite_id: string
	readonly role: string
	readonly expires_at: number
	readonly created_by: string
	readonly request: string | null
	readonly received_at: number | null
}

type InviteMethods = Pick<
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

const COLUMNS = "invite_id, role, expires_at, created_by, request, received_at"

/** One space's invites over the `invites` table (relay ADR 0001, decision 3; root ADR 0010, decision 4). */
export function inviteStore(db: SqlDb, spaceId: Hex): InviteMethods {
	const setRequest = (inviteId: Hex, request: PendingRequest | null): void => {
		db.run(
			"UPDATE invites SET request = ?, request_account = ?, received_at = ? WHERE space_id = ? AND invite_id = ?",
			[...requestColumns(request), spaceId, inviteId],
		)
	}
	return {
		invites: (now) =>
			db
				.all<InviteRow>(
					`SELECT ${COLUMNS} FROM invites WHERE space_id = ? AND expires_at > ? ORDER BY invite_id`,
					[spaceId, now],
				)
				.map(inviteOf),
		invite(inviteId) {
			const row = db.get<InviteRow>(
				`SELECT ${COLUMNS} FROM invites WHERE space_id = ? AND invite_id = ?`,
				[spaceId, inviteId],
			)
			return row === undefined ? undefined : inviteOf(row)
		},
		putInvite(invite) {
			db.run(
				"INSERT INTO invites (space_id, invite_id, role, expires_at, created_by, request, request_account, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
				[
					spaceId,
					invite.invite_id,
					invite.role,
					invite.expires_at,
					invite.created_by,
					...requestColumns(invite.request),
				],
			)
		},
		deleteInvite(inviteId) {
			db.run("DELETE FROM invites WHERE space_id = ? AND invite_id = ?", [spaceId, inviteId])
		},
		setJoinRequest: (inviteId, request) => setRequest(inviteId, request),
		clearJoinRequest: (inviteId) => setRequest(inviteId, null),
		dropInvitesOf(accountId) {
			db.run("DELETE FROM invites WHERE space_id = ? AND request_account = ?", [spaceId, accountId])
		},
		dropExpiredInvites(now) {
			db.run("DELETE FROM invites WHERE space_id = ? AND expires_at <= ?", [spaceId, now])
		},
	}
}

/** The `request`, `request_account` and `received_at` columns of a request, or three NULLs for none. */
function requestColumns(
	request: PendingRequest | null,
): [string | null, string | null, number | null] {
	if (request === null) return [null, null, null]
	const { received_at: receivedAt, ...joinRequest } = request
	return [JSON.stringify(joinRequest), request.account_id, receivedAt]
}

function inviteOf(row: InviteRow): InviteListing {
	return {
		invite_id: row.invite_id,
		role: row.role as InviteRole,
		expires_at: row.expires_at,
		created_by: row.created_by,
		request: requestOf(row),
	}
}

function requestOf(row: InviteRow): PendingRequest | null {
	if (row.request === null || row.received_at === null) return null
	return { ...(JSON.parse(row.request) as JoinRequest), received_at: row.received_at }
}
