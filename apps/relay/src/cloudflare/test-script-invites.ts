import type { Storage } from "../core/index"
import { person, SPACE_ID } from "../core/test-people"

const INVITE = "d4".repeat(16)
const EXPIRING_INVITE = "e5".repeat(16)
const ANA = person("ana").id
const BEN = person("ben").id
const KEYS = { x25519: "11".repeat(32), ed25519: "22".repeat(32) }

/** A join request by BEN, as a store keeps it: the four wire fields, and when the relay received it. */
const requestAt = (receivedAt: number) => ({
	account_id: BEN,
	public_keys: KEYS,
	mac: "m".repeat(43),
	card: "c".repeat(60),
	received_at: receivedAt,
})

/**
 * The invite steps of the differential script: a request stored and read, an expired invite dropped, a request
 * cleared and sent again, and the requester's invites dropped. `note` records each read in the transcript.
 */
export function runInviteSteps(
	storage: Storage,
	note: (label: string, value: unknown) => void,
): void {
	const space = storage.space(SPACE_ID)
	space.putInvite({
		invite_id: INVITE,
		role: "writer",
		expires_at: 5000,
		created_by: ANA,
		request: null,
	})
	space.putInvite({
		invite_id: EXPIRING_INVITE,
		role: "reader",
		expires_at: 100,
		created_by: ANA,
		request: null,
	})
	space.setJoinRequest(INVITE, requestAt(250))
	note("invites after a request", space.invites(0))
	note("invite with a request", space.invite(INVITE))
	space.dropExpiredInvites(200)
	note("invites after dropExpiredInvites", space.invites(0))
	space.clearJoinRequest(INVITE)
	note("invite after clearJoinRequest", space.invite(INVITE))
	space.setJoinRequest(INVITE, requestAt(300))
	space.dropInvitesOf(BEN)
	note("invites after dropInvitesOf", space.invites(0))
}
