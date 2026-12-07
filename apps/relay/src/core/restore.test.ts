import { describe, expect, test } from "bun:test"
import { markRestored } from "./restore"
import {
	type Built,
	bundleOf,
	changeOf,
	counterRandom,
	headBytes,
	makeRelay,
	openTeam,
	pull,
	push,
	SPACE_ID,
	spaceCall,
} from "./test-support"

const headOf = (team: Built[]): Uint8Array => headBytes(team.at(-1) as Built)

describe("a restored relay (relay ADR 0001, decision 13)", () => {
	test("after a restore every space and account has a new generation, and no key bundle is served", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		expect(relay.send("acc-ana", "PUT", "/v1/me/keys", bundleOf("ana", 1)).status).toBe(200)
		const before = spaceCall(relay, "cy", "GET", "log").headers["Sync-Generation"]
		const snapshot = relay.storage.snapshot()
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		relay.storage.restoreSnapshot(snapshot)
		markRestored(relay.storage, counterRandom("restore"))
		expect(pull(relay, "cy", 0).headers["Sync-Generation"]).not.toBe(before)
		expect(relay.send("acc-ana", "GET", "/v1/me").body).toMatchObject({
			keys: null,
			keys_held: true,
			generation: expect.stringMatching(/^[0-9a-f]{32}$/) as never,
		})
	})

	test("a device's bundle of the same version clears the hold, and a higher version is accepted", () => {
		const relay = makeRelay()
		openTeam(relay)
		relay.send("acc-ana", "PUT", "/v1/me/keys", bundleOf("ana", 1))
		markRestored(relay.storage, counterRandom("restore"))
		expect(relay.send("acc-ana", "PUT", "/v1/me/keys", bundleOf("ana", 1)).status).toBe(200)
		expect(relay.send("acc-ana", "GET", "/v1/me").body).toMatchObject({ keys_held: false })
		markRestored(relay.storage, counterRandom("restore"))
		expect(relay.send("acc-ana", "PUT", "/v1/me/keys", bundleOf("ana", 2)).status).toBe(200)
	})

	test("a device re-pushes with base_seq from a fresh pull, and the restored log takes it", () => {
		const relay = makeRelay()
		const team = openTeam(relay)
		const snapshot = relay.storage.snapshot()
		push(relay, "ben", [
			changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
		])
		relay.storage.restoreSnapshot(snapshot)
		markRestored(relay.storage, counterRandom("restore"))
		const fresh = pull(relay, "ben", 0).body as { cursor: number }
		expect(fresh.cursor).toBe(0)
		expect(
			push(relay, "ben", [
				changeOf({ by: "ben", record: "r1", baseSeq: 0, epoch: 1, logHead: headOf(team) }),
			]).status,
		).toBe(200)
		expect(relay.storage.space(SPACE_ID).meta()?.seq).toBe(1)
	})
})
