import { add, appendBody, type Built, buildLog, genesis } from "./test-log"
import { person, SPACE_ID } from "./test-people"
import type { Relay, Reply } from "./test-relay"

/** Creates the space for `owner` from its genesis, and checks the answer was 201. */
export function createSpace(relay: Relay, owner = "ana"): Built[] {
	const log = buildLog([genesis(owner)])
	const created = relay.send(person(owner).id, "POST", "/v1/spaces", appendBody(log[0] as Built))
	if (created.status !== 201) throw new Error(`create answered ${created.status}`)
	return log
}

/** The space's owner, two members (a writer and a reader) added, ready for changes. Returns the whole log. */
export function openTeam(relay: Relay): Built[] {
	const log = createSpace(relay)
	const full = buildLog([add("ana", "ben", "writer"), add("ana", "cy", "reader")], log)
	for (const built of full.slice(log.length)) {
		if (append(relay, "ana", built).status !== 200) throw new Error("append refused")
	}
	return full
}

/** Appends one built entry as `caller`. */
export function append(relay: Relay, caller: string, built: Built): Reply {
	return relay.send(person(caller).id, "POST", `/v1/spaces/${SPACE_ID}/log`, appendBody(built))
}

/** Pushes changes as `caller`. */
export function push(relay: Relay, caller: string, changes: readonly unknown[]): Reply {
	return relay.send(person(caller).id, "POST", `/v1/spaces/${SPACE_ID}/push`, { changes })
}

/** Pulls from `cursor` as `caller`, a page of `limit` changes. */
export function pull(relay: Relay, caller: string, cursor = 0, limit = 1000): Reply {
	return relay.send(person(caller).id, "POST", `/v1/spaces/${SPACE_ID}/pull`, { cursor, limit })
}

/** Any call on the space, as `caller`. */
export function spaceCall(
	relay: Relay,
	caller: string,
	method: string,
	op: string,
	body?: unknown,
): Reply {
	return relay.send(person(caller).id, method, `/v1/spaces/${SPACE_ID}/${op}`, body)
}
