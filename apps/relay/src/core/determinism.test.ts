import { expect, test } from "bun:test"
import {
	type Built,
	changeOf,
	headBytes,
	makeRelay,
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
