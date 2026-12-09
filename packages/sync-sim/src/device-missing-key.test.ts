import { describe, expect, test } from "bun:test"
import { type FieldValue, formatClock } from "@trajectonomics/sync-core"
import { BASE_MS, TICK_MS } from "./constants"
import { processPage } from "./device-apply"
import { editLocal } from "./device-edit"
import { logStateOf } from "./device-log"
import { startPush } from "./device-push"
import { takeRestoredReports } from "./device-restore"
import { finishRestore, toMsOf } from "./device-restore-restamp"
import type { HistoryRow } from "./device-restore-types"
import type { Device, DeviceSpace } from "./device-types"
import { aSim, logOf, modelOf, signedChange } from "./fixture"
import { keyOf } from "./record-key"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"

const AT = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })

/** A copy with the genesis log but no held epochs: the broken state the `missing-key` gate reports. */
function unkeyed(sim: Sim, index: number): { device: Device; space: DeviceSpace } {
	const device = modelOf(sim, index)
	const space = device.spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	return { device, space }
}

/** A history row at epoch 1 carrying a note body, received at tick 5. */
function historyRowOf(sim: Sim, body: string): HistoryRow {
	const fields: Record<string, FieldValue> = { body: [body, AT(BASE_MS + 60_000)] }
	const change = signedChange(sim, 0, 0, { type: "note", id: "n-1", fields })
	return {
		blind_id: change.wire["blind_id"] as string,
		epoch: 1,
		ciphertext: change.wire["ciphertext"] as string,
		received_at: toMsOf(5),
		replaced_at: toMsOf(5) + TICK_MS,
		seq: 1,
	}
}

describe("the missing-key gate", () => {
	test("a pulled change at an unheld epoch is missing-key and is not applied", () => {
		const sim = aSim(3)
		const { device, space } = unkeyed(sim, 0)
		startTick(sim)
		const change = signedChange(sim, 0, 0, {
			type: "note",
			id: "n-9",
			fields: { body: ["hello", AT(BASE_MS + 60_000)] },
		})
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		processPage(sim, device, space, state, [{ ...change.parsed, seq: 1 }], false, sim.tick)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(space.records.has(keyOf("note", "n-9"))).toBe(false)
		expect(space.waiting.size).toBe(1)
	})

	test("a dirty record at an unheld epoch is missing-key and no push is sent", () => {
		const sim = aSim(3)
		sim.net.faults = false
		const { device, space } = unkeyed(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "hello"]])
		startPush(sim, device, space, sim.tick)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(device.outstanding).toBeUndefined()
		expect(space.dirty.size).toBe(1)
	})

	test("a restore history row at an unheld epoch is missing-key and is not re-stamped", () => {
		const sim = aSim(3)
		const { device, space } = unkeyed(sim, 0)
		sim.tick = 4
		space.restore = { toTick: 5, phase: "restamp", rows: [historyRowOf(sim, "old")], cursor: 0 }
		finishRestore(sim, device, space, space.restore)
		expect(sim.failures.map((failure) => failure.kind)).toEqual(["missing-key"])
		expect(space.records.has(keyOf("note", "n-1"))).toBe(false)
		expect(takeRestoredReports(device)[0]?.records).toEqual([])
	})
})
