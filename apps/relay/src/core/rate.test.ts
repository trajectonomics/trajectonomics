import { describe, expect, test } from "bun:test"
import {
	add,
	append,
	type Built,
	buildLog,
	changeOf,
	headBytes,
	makeRelay,
	openTeam,
	push,
} from "./test-support"

const headOf = (log: Built[]): Uint8Array => headBytes(log.at(-1) as Built)

const one = (by: string, record: string, logHead: Uint8Array, baseSeq = 0) =>
	changeOf({ by, record, baseSeq, epoch: 1, logHead })

describe("the hourly limit on an author's non-exempt changes", () => {
	test("five changes pass, the sixth is 429 with a retry time, and an hour later it passes", () => {
		const relay = makeRelay({ config: { rateLimitPerHour: 5 } })
		const team = openTeam(relay)
		for (let i = 1; i <= 5; i += 1) {
			expect(push(relay, "ben", [one("ben", `r${i}`, headOf(team))]).status).toBe(200)
		}
		expect(push(relay, "ben", [one("ben", "r6", headOf(team))])).toMatchObject({
			status: 429,
			body: { error: "rate-limited", retry_after: 3600 },
		})
		relay.clock.now += 3_600_000
		expect(push(relay, "ben", [one("ben", "r6", headOf(team))]).status).toBe(200)
	})

	test("a batch counts all its changes: three, then three more is refused, and two more fit", () => {
		const relay = makeRelay({ config: { rateLimitPerHour: 5 } })
		const team = openTeam(relay)
		const batch = (names: string[]) => names.map((name) => one("ben", name, headOf(team)))
		expect(push(relay, "ben", batch(["a", "b", "c"])).status).toBe(200)
		expect(push(relay, "ben", batch(["d", "e", "f"])).status).toBe(429)
		expect(push(relay, "ben", batch(["d", "e"])).status).toBe(200)
	})

	test("the limit is per author, and an exempt change (a restore) does not count", () => {
		const relay = makeRelay({ config: { rateLimitPerHour: 5 } })
		const team = openTeam(relay)
		for (let i = 1; i <= 5; i += 1) {
			expect(push(relay, "ana", [one("ana", `r${i}`, headOf(team))]).status).toBe(200)
		}
		expect(push(relay, "ana", [one("ana", "r6", headOf(team))]).status).toBe(429)
		expect(push(relay, "ben", [one("ben", "r6", headOf(team))]).status).toBe(200)
		const restored = changeOf({
			by: "ana",
			record: "r1",
			baseSeq: 1,
			epoch: 1,
			logHead: headOf(team),
			cause: "restore",
		})
		expect(push(relay, "ana", [restored]).status).toBe(200)
	})

	test("a change may name any head in the log, not only the current one", () => {
		const relay = makeRelay({ config: { rateLimitPerHour: 1 } })
		const team = openTeam(relay)
		const more = buildLog([add("ana", "dee", "writer")], team)
		append(relay, "ana", more.at(-1) as Built)
		expect(push(relay, "ben", [one("ben", "r1", headOf(more))]).status).toBe(200)
	})
})
