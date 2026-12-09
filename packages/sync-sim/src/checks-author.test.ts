import { describe, expect, test } from "bun:test"
import { formatClock } from "@trajectonomics/sync-core"
import { tickChecks } from "./checks-tick"
import { BASE_MS } from "./constants"
import { applyOne } from "./device-admit"
import { memberOf } from "./device-member"
import { keyOf } from "./device-types"
import type { EventOf } from "./events"
import { aSim, grantEpochs, logOf, modelOf, recordOf } from "./fixture"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld, startingRole } from "./world"

const CLOCK = formatClock({ ms: BASE_MS + 60_000, counter: 0, device: "0123456789abcdef" })

/** Gives every device its genesis log, so each one is a member that replays. */
function withLogs(sim: Sim): void {
	for (const device of sim.devices) {
		for (const space of modelOf(sim, device.index).spaces.values()) {
			space.log.push(...logOf(sim, space.index))
			grantEpochs(sim, space)
		}
	}
}

function failuresOf(sim: Sim): string[] {
	return sim.failures.map((failure) => failure.kind)
}

/** A seed whose space 0 has account 1 writing, as a remove of it needs. */
function seedWithWriter(): number {
	return (
		[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((candidate) => {
			const world = buildWorld(candidate)
			const space = world.spaces[0]
			return (
				world.accounts.length >= 2 &&
				space !== undefined &&
				(startingRole(space, 1) === "writer" || startingRole(space, 1) === "admin")
			)
		}) ?? 1
	)
}

/** Removes account 1 from space 0 through the owner's append, and returns the owner's space. */
function removedWriter(sim: Sim) {
	withLogs(sim)
	const owner = modelOf(sim, 0)
	const space = owner.spaces.get(0)
	if (space === undefined) throw new Error("no space")
	const genesis = space.log.length
	const remove: EventOf<"member"> = {
		tick: 0,
		kind: "member",
		device: 0,
		space: 0,
		op: "remove",
		target: 1,
	} as EventOf<"member">
	startTick(sim)
	expect(memberOf(sim, owner, remove)).toBe(true)
	for (let step = 0; step < 120 && space.log.length <= genesis; step++) startTick(sim)
	return { owner, space }
}

describe("the per-tick writer check at the applied head", () => {
	test("an author judged at the applied head: removed before the apply is reported, while writing is not", () => {
		const sim = aSim(seedWithWriter())
		const { space } = removedWriter(sim)
		const key = keyOf("note", "n-1")
		space.authorOf.set(key, { author: "acc-1", headN: space.log.length - 1 })
		tickChecks(sim)
		expect(failuresOf(sim)).toContain("unauthorized-apply")
		sim.failures.length = 0
		const addedAt = space.log.findIndex(
			(entry) => entry.kind === "add" && entry.body["account_id"] === "acc-1",
		)
		expect(addedAt).toBeGreaterThanOrEqual(0)
		space.authorOf.set(key, { author: "acc-1", headN: addedAt })
		tickChecks(sim)
		expect(failuresOf(sim)).not.toContain("unauthorized-apply")
	})

	test("applyOne records the applied head, so applying a removed author's change is reported", () => {
		const sim = aSim(seedWithWriter())
		const { owner, space } = removedWriter(sim)
		const addedAt = space.log.findIndex(
			(entry) => entry.kind === "add" && entry.body["account_id"] === "acc-1",
		)
		expect(addedAt).toBeGreaterThanOrEqual(0)
		const key = keyOf("note", "n-1")
		// Signed at `addedAt`, when acc-1 wrote; applied now, after the removal.
		applyOne(owner, space, {
			key,
			seq: 9,
			author: "acc-1",
			headN: addedAt,
			incoming: recordOf("note", "n-1", { body: ["late", CLOCK] }),
		})
		expect(space.authorOf.get(key)?.headN).toBe(space.log.length - 1)
		tickChecks(sim)
		expect(failuresOf(sim)).toContain("unauthorized-apply")
	})
})
