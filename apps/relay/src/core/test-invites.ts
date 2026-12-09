import { type JoinRequest, toBase64url } from "@trajectonomics/sync-core"
import { add, type Built, buildLog, type Step } from "./test-log"
import { fixed, person, SPACE_ID } from "./test-people"
import { makeRelay, type Relay, type Reply } from "./test-relay"
import { append, createSpace, spaceCall } from "./test-space"

/**
 * A join request as a device sends it for `name`: its account and keys, a 32-byte MAC, and a sealed card whose first
 * byte is the suite byte. The relay checks only the shape; the device checks the MAC and the card.
 */
export function joinBody(name: string): JoinRequest {
	const { id, keys } = person(name)
	return {
		account_id: id,
		public_keys: keys,
		mac: toBase64url(fixed(`mac ${name}`, 32)),
		card: toBase64url(new Uint8Array([1, ...fixed(`card ${name}`, 60)])),
	}
}

/** The path of a call on one invite of the test space, with an optional tail such as `/join`. */
export const invitePath = (inviteId: string, tail = ""): string =>
	`/v1/spaces/${SPACE_ID}/invites/${inviteId}${tail}`

/** `name`'s join request on an invite, sent as `name` (its own body unless another is given). */
export function joinAs(
	relay: Relay,
	name: string,
	inviteId: string,
	body: unknown = joinBody(name),
): Reply {
	return relay.send(person(name).id, "POST", invitePath(inviteId, "/join"), body)
}

/** A space whose owner (`ana`) has made the members in `steps`, each in its own entry. Returns the relay and the whole log. */
export function spaceWith(...steps: Step[]): { relay: Relay; log: Built[] } {
	const relay = makeRelay()
	const created = createSpace(relay)
	const log = buildLog(steps, created)
	for (const built of log.slice(created.length)) {
		if (append(relay, "ana", built).status !== 200) throw new Error("append refused")
	}
	return { relay, log }
}

/** The team the invite tests use: `ben` an admin, `cy` a writer and `dee` a reader; `ed` and `fay` are strangers. */
export const team = (): Step[] => [
	add("ana", "ben", "admin"),
	add("ana", "cy", "writer"),
	add("ana", "dee", "reader"),
]

/** The invite id of the `n`th invite a test makes: 32 lowercase hex characters, distinct for each `n`. */
export const idOf = (n: number): string => n.toString(16).padStart(32, "0")

export const last = (log: readonly Built[]): Built => log.at(-1) as Built

/** `POST …/invites` as `caller`. */
export const createInvite = (relay: Relay, caller: string, body: unknown): Reply =>
	spaceCall(relay, caller, "POST", "invites", body)

/** `GET …/invites` as `caller`. */
export const listInvites = (relay: Relay, caller: string): Reply =>
	spaceCall(relay, caller, "GET", "invites")

/** `DELETE …/invites/{invite_id}` as `caller`. */
export const cancelInvite = (relay: Relay, caller: string, inviteId: string): Reply =>
	spaceCall(relay, caller, "DELETE", `invites/${inviteId}`)

/** `DELETE …/invites/{invite_id}/join` as `caller`: the owner or an admin clears a waiting request. */
export const clearRequest = (relay: Relay, caller: string, inviteId: string): Reply =>
	spaceCall(relay, caller, "DELETE", `invites/${inviteId}/join`)

/** `GET …/invites/{invite_id}/join` as `caller`: the requester's status. */
export const joinStatus = (relay: Relay, caller: string, inviteId: string): Reply =>
	relay.send(person(caller).id, "GET", invitePath(inviteId, "/join"))
