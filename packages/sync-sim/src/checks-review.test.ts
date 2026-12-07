import { describe, expect, test } from "bun:test"
import { type FieldValue, formatClock, replayLog } from "@trajectonomics/sync-core"
import { finalChecks } from "./checks-final"
import { BASE_MS } from "./constants"
import { applyOne, countSilent } from "./device-admit"
import { processPage } from "./device-apply"
import { editLocal } from "./device-edit"
import { logStateOf } from "./device-log"
import type { DeviceSpace } from "./device-types"
import { executeEvent } from "./execute"
import { aSim, keyOf, logOf, recordOf, signedChange } from "./fixture"
import { newMemo, replayMemo } from "./memo"
import { startTick } from "./sim-tick"
import type { Sim } from "./sim-types"
import { buildWorld } from "./world"

/** Every device gets its genesis log, so each one is a member that replays. */
function withLogs(sim: Sim): void {
	for (const device of sim.devices) {
		for (const space of device.spaces.values()) space.log.push(...logOf(sim, space.index))
	}
}

function spaceOf(sim: Sim, device: number): DeviceSpace {
	const space = sim.devices[device]?.spaces.get(0)
	if (space === undefined) throw new Error(`device ${device} is not in space 0`)
	return space
}

const AT = formatClock({ ms: BASE_MS + 60_000, counter: 0, device: "0011223344556677" })

const kindsOf = (sim: Sim): string[] => sim.failures.map((failure) => failure.kind)

describe("the checks catch what the review planted", () => {
	test("a writer's edit that every copy lost before any push is a lost edit", () => {
		const sim = aSim(1)
		withLogs(sim)
		startTick(sim)
		executeEvent(sim, {
			tick: sim.tick,
			kind: "edit",
			device: 0,
			space: 0,
			type: "note",
			id: "n-1",
			edit: { op: "set", field: "body", value: "kept?" },
		})
		expect(sim.acked.length).toBe(1)
		spaceOf(sim, 0).records.delete(keyOf("note", "n-1"))
		finalChecks(sim)
		expect(kindsOf(sim)).toContain("lost-edit")
	})

	test("a held change that reached the record anyway is counted as a silent apply", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = spaceOf(sim, 0)
		const key = keyOf("note", "n-1")
		const held = {
			key,
			seq: 1,
			author: "acc-1",
			headN: 0,
			incoming: recordOf("note", "n-1", { body: ["held", AT] }),
		}
		const page = () => ({
			before: new Map([[key, space.records.get(key)]]),
			touched: new Set<string>(),
		})
		const first = page()
		countSilent(device, space, [held], first)
		expect(device.silentApplies).toBe(0)
		applyOne(device, space, held)
		countSilent(device, space, [held], first)
		expect(device.silentApplies).toBe(1)
		const second = page()
		space.records.set(key, recordOf("note", "n-1", { body: ["merged around applyOne", AT] }))
		countSilent(device, space, [{ ...held }], second)
		expect(device.silentApplies).toBe(2)
		second.touched.add(key)
		countSilent(device, space, [{ ...held }], second)
		expect(device.silentApplies).toBe(2)
		finalChecks(sim)
		expect(kindsOf(sim)).toContain("hold-not-reported")
	})

	test("a pulled version that changes nothing here is never held", () => {
		const sim = aSim(1)
		withLogs(sim)
		const device = sim.devices[0]
		if (device === undefined) throw new Error("no device")
		const space = spaceOf(sim, 0)
		startTick(sim)
		for (let index = 1; index <= 5; index++) {
			editLocal(device, space, sim.tick, "note", `n-${index}`, [["body", "same"]])
		}
		const state = logStateOf(sim, space)
		if (state === undefined) throw new Error("the log should replay")
		const echoes = [1, 2, 3, 4].map((index) => {
			const record = space.records.get(keyOf("note", `n-${index}`))
			if (record === undefined) throw new Error("no record")
			const fields = record.fields as Record<string, FieldValue>
			const change = signedChange(sim, 0, 0, recordOf("note", `n-${index}`, fields))
			return { ...change.parsed, seq: 10 + index }
		})
		processPage(sim, device, space, state, echoes, false, sim.tick)
		expect(space.held.length).toBe(0)
		expect(device.holdsDetected).toBe(0)
	})
})

describe("the replay memo", () => {
	test("a log whose earlier entry is broken is a new key, so it fails as the replay does", () => {
		const seed = [...Array(40).keys()].find(
			(s) => (buildWorld(s + 1).spaces[0]?.log.length ?? 0) >= 2,
		)
		if (seed === undefined) throw new Error("no seed with a two-entry log")
		const sim = aSim(seed + 1)
		const log = logOf(sim, 0)
		const spaceId = log[0]?.space_id ?? ""
		const memo = newMemo()
		expect(replayMemo(memo, log, spaceId).ok).toBe(true)
		const genesis = log[0]
		if (genesis === undefined) throw new Error("no genesis")
		const broken = [{ ...genesis, signature: "00".repeat(64) }, ...log.slice(1)]
		expect(replayLog(broken, { spaceId }).ok).toBe(false)
		expect(replayMemo(memo, broken, spaceId).ok).toBe(false)
	})
})
