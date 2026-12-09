import { expect, test } from "bun:test"
import {
	type Built,
	changeOf,
	clearRequest,
	createInvite,
	headBytes,
	joinAs,
	joinStatus,
	listInvites,
	makeRelay,
	NOW,
	openTeam,
	pull,
	push,
	spaceCall,
} from "./test-support"

/** One run of a fixed sequence of calls, in order, against one relay. */
function run() {
	const relay = makeRelay()
	const team = openTeam(relay)
	const head = headBytes(team.at(-1) as Built)
	return [
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: head }),
		]),
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 9, epoch: 1, logHead: head }),
		]),
		pull(relay, "cy", 0),
		spaceCall(relay, "ana", "POST", "history", { since: 0, cursor: 0 }),
		spaceCall(relay, "cy", "GET", "log"),
	]
}

test("the same requests over the same deps give deep-equal outcomes", () => {
	expect(run()).toEqual(run())
})

/** One run of an invite flow: an invite, two requests, a clear, a status read and the owner's list. */
function runInvites() {
	const relay = makeRelay()
	openTeam(relay)
	const inviteId = "d4".repeat(16)
	return [
		createInvite(relay, "ana", {
			invite_id: inviteId,
			role: "writer",
			expires_at: NOW + 86_400_000,
		}),
		joinAs(relay, "ed", inviteId),
		joinAs(relay, "fay", inviteId),
		joinStatus(relay, "ed", inviteId),
		clearRequest(relay, "ana", inviteId),
		joinAs(relay, "fay", inviteId),
		listInvites(relay, "ana"),
	]
}

test("the same invite flow over the same deps gives deep-equal outcomes", () => {
	expect(runInvites()).toEqual(runInvites())
})
