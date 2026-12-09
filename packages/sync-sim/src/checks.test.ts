import { describe, expect, test } from "bun:test"
import { formatClock, type RecordState } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { satangOf, unbalancedTransaction } from "./checks-ledger"
import { tickChecks } from "./checks-tick"
import { BASE_MS } from "./constants"
import { editLocal } from "./device-edit"
import { logStateOf } from "./device-log"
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

describe("the per-tick checks", () => {
	test("a device that applied a change from an author who does not write is reported", () => {
		const sim = aSim(1)
		withLogs(sim)
		const space = modelOf(sim, 0).spaces.get(0)
		if (space === undefined) throw new Error("no space")
		logStateOf(sim, space)
		space.authorOf.set(keyOf("note", "n-1"), { author: "acc-42", headN: 0 })
		tickChecks(sim)
		expect(failuresOf(sim)).toEqual(["unauthorized-apply"])
	})

	test("an author judged at the applied head: removed before the apply is reported, while writing is not", () => {
		const seed =
			[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((candidate) => {
				const world = buildWorld(candidate)
				const space = world.spaces[0]
				return (
					world.accounts.length >= 2 &&
					space !== undefined &&
					(startingRole(space, 1) === "writer" || startingRole(space, 1) === "admin")
				)
			}) ?? 1
		const sim = aSim(seed)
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

	test("a marker the relay stores is reported", () => {
		const sim = aSim(1)
		sim.relay.leaks.push("space 0 seq 1")
		tickChecks(sim)
		expect(failuresOf(sim)).toEqual(["marker-at-relay"])
	})

	test("a log that stops replaying is reported", () => {
		const sim = aSim(1)
		withLogs(sim)
		const space = modelOf(sim, 0).spaces.get(0)
		if (space === undefined) throw new Error("no space")
		const broken = logOf(sim, 0)
		const genesis = broken[0]
		if (genesis === undefined) throw new Error("the genesis entry is missing")
		broken[0] = { ...genesis, signature: "00".repeat(64) }
		space.log.splice(0, space.log.length, ...broken)
		space.replayed = undefined
		tickChecks(sim)
		expect(failuresOf(sim)).toEqual(["log-does-not-replay"])
	})
})

describe("the checks once settled", () => {
	test("two copies of one space that hold different records diverge", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = modelOf(sim, 1)
		const space = device.spaces.get(0)
		if (space === undefined) throw new Error("no space")
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "only here"]])
		finalChecks(sim)
		expect(failuresOf(sim)).toContain("divergence")
	})

	test("an acknowledged version that no copy holds is a lost edit", () => {
		const sim = aSim(1)
		withLogs(sim)
		sim.acked.push({ space: 0, state: recordOf("note", "n-9", { body: ["gone", CLOCK] }) })
		finalChecks(sim)
		expect(failuresOf(sim)).toContain("lost-edit")
	})

	test("a copy that holds an older clock than an acknowledged version is a lost edit", () => {
		const sim = aSim(1)
		withLogs(sim)
		const newer = formatClock({ ms: BASE_MS + 90_000, counter: 0, device: "0123456789abcdef" })
		sim.acked.push({ space: 0, state: recordOf("note", "n-1", { body: ["newer", newer] }) })
		const space = modelOf(sim, 0).spaces.get(0)
		if (space === undefined) throw new Error("no space")
		space.records.set(keyOf("note", "n-1"), recordOf("note", "n-1", { body: ["older", CLOCK] }))
		finalChecks(sim)
		expect(failuresOf(sim)).toContain("lost-edit")
	})

	test("a hold that was detected but never reported is flagged", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = modelOf(sim, 0)
		device.holdsDetected = 1
		finalChecks(sim)
		expect(failuresOf(sim)).toContain("hold-not-reported")
	})
})

describe("the ledger check", () => {
	const transaction = (
		legs: readonly (readonly [string, string])[],
		deleted = false,
	): RecordState => ({
		type: "ledger.transaction",
		id: "t-1",
		fields: {
			legs: [legs.map(([amount]) => ({ account: "cash", amount, currency: "THB" })), CLOCK],
			...(deleted ? { deleted: [true, CLOCK] } : {}),
		},
	})

	test("legs that sum to zero per currency balance, and legs that do not are reported", () => {
		expect(
			unbalancedTransaction([
				transaction([
					["-12.50", ""],
					["12.50", ""],
				]),
			]),
		).toBeUndefined()
		expect(
			unbalancedTransaction([
				transaction([
					["-12.50", ""],
					["12.49", ""],
				]),
			]),
		).toContain("out of balance")
	})

	test("a deleted transaction and one with no legs are not checked", () => {
		expect(
			unbalancedTransaction([
				transaction(
					[
						["-1.00", ""],
						["2.00", ""],
					],
					true,
				),
			]),
		).toBeUndefined()
		const noLegs: RecordState = {
			type: "ledger.transaction",
			id: "t-2",
			fields: { memo: ["x", CLOCK] },
		}
		expect(unbalancedTransaction([noLegs])).toBeUndefined()
	})

	test("amounts are read as whole satang without rounding", () => {
		expect(satangOf("-12.50")).toBe(-1250n)
		expect(satangOf("7")).toBe(700n)
		expect(satangOf("0.05")).toBe(5n)
	})
})
