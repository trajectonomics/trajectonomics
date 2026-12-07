import { describe, expect, test } from "bun:test"
import { formatClock, type RecordState } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { satangOf, unbalancedTransaction } from "./checks-ledger"
import { tickChecks } from "./checks-tick"
import { BASE_MS } from "./constants"
import { editLocal } from "./device-edit"
import { logStateOf } from "./device-log"
import { keyOf } from "./device-types"
import { aSim, logOf, recordOf } from "./fixture"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

const CLOCK = formatClock({ ms: BASE_MS + 60_000, counter: 0, device: "0123456789abcdef" })

/** Gives every device its genesis log, so each one is a member that replays. */
function withLogs(sim: Sim): void {
	for (const device of sim.devices) {
		for (const space of device.spaces.values()) space.log.push(...logOf(sim, space.index))
	}
}

function failuresOf(sim: Sim): string[] {
	return sim.failures.map((failure) => failure.kind)
}

describe("the per-tick checks", () => {
	test("a device that applied a change from an author who does not write is reported", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = sim.devices[0]
		const space = device?.spaces.get(0)
		if (device === undefined || space === undefined) throw new Error("no device")
		logStateOf(sim, space)
		space.authorOf.set(keyOf("note", "n-1"), {
			author: "acc-42",
			headN: 0,
			appliedN: 0,
			writer: false,
		})
		tickChecks(sim)
		expect(failuresOf(sim)).toEqual(["unauthorized-apply"])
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
		const space = sim.devices[0]?.spaces.get(0)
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
		const device = sim.devices[1]
		const space = device?.spaces.get(0)
		if (device === undefined || space === undefined) throw new Error("no device")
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
		const device = sim.devices[0]
		const space = device?.spaces.get(0)
		if (space === undefined) throw new Error("no space")
		space.records.set(keyOf("note", "n-1"), recordOf("note", "n-1", { body: ["older", CLOCK] }))
		finalChecks(sim)
		expect(failuresOf(sim)).toContain("lost-edit")
	})

	test("a hold that was detected but never reported is flagged", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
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
