import { describe, expect, test } from "bun:test"
import { type FieldValue, formatClock } from "@trajectonomics/sync-core"
import { TICK_MS } from "./constants"
import { editLocal } from "./device-edit"
import { restoreOf, takeRestoredReports } from "./device-restore"
import { finishRestore, toMsOf } from "./device-restore-restamp"
import { selectKeptRows } from "./device-restore-select"
import type { HistoryRow } from "./device-restore-types"
import type { DeviceSpace } from "./device-types"
import { aSim, logOf, modelOf, signedChange } from "./fixture"
import { keyOf } from "./record-key"
import { startTick } from "./sim-tick"

const at = (ms: number) => formatClock({ ms, counter: 0, device: "0011223344556677" })

function row(blind: string, receivedAt: number, seq = 1): HistoryRow {
	return {
		blind_id: blind,
		epoch: 1,
		ciphertext: "",
		received_at: receivedAt,
		replaced_at: receivedAt + TICK_MS,
		seq,
	}
}

/** A device's copy of space 0, with the genesis log it would have pulled. */
function ready(sim: ReturnType<typeof aSim>, index: number): DeviceSpace {
	const space = modelOf(sim, index).spaces.get(0)
	if (space === undefined) throw new Error(`device ${index} is not in space 0`)
	space.log.push(...logOf(sim, 0))
	return space
}

/** A history row carrying `record`, received at `receivedAt` with the relay's blind id and ciphertext. */
function historyRowOf(
	sim: ReturnType<typeof aSim>,
	record: {
		readonly type: string
		readonly id: string
		readonly fields: Record<string, FieldValue>
	},
	receivedAt: number,
	seq: number,
): HistoryRow {
	const change = signedChange(sim, 0, 0, record)
	return {
		blind_id: change.wire["blind_id"] as string,
		epoch: 1,
		ciphertext: change.wire["ciphertext"] as string,
		received_at: receivedAt,
		replaced_at: receivedAt + TICK_MS,
		seq,
	}
}

describe("the device's selection of the version at a tick", () => {
	test("a row received exactly at the tick is kept, one received after it is not", () => {
		const toMs = toMsOf(5)
		const kept = selectKeptRows([row("a", toMs), row("b", toMs + 1)], toMs)
		expect(kept.map((item) => item.blind_id)).toEqual(["a"])
	})

	test("a blind id with two kept rows takes the later one", () => {
		const toMs = toMsOf(5)
		const kept = selectKeptRows([row("a", toMs - 2, 1), row("a", toMs - 1, 2)], toMs)
		expect(kept).toHaveLength(1)
		expect(kept[0]?.seq).toBe(2)
	})
})

describe("the re-stamp of an owner restore", () => {
	test("values come from the version at the tick with fresh clocks, deleted becomes false, other fields stay", () => {
		const sim = aSim(1)
		const device = modelOf(sim, 0)
		const space = ready(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [
			["body", "new"],
			["extra", "keep"],
			["deleted", true],
		])
		editLocal(device, space, sim.tick, "sync.device", device.id, [["point", 3]])
		const key = keyOf("note", "n-1")
		const before = space.records.get(key)
		const syncKey = keyOf("sync.device", device.id)
		const syncBefore = space.records.get(syncKey)
		const versionClock = at(toMsOf(1))
		sim.tick = 4
		space.restore = {
			toTick: 5,
			phase: "restamp",
			rows: [
				historyRowOf(
					sim,
					{ type: "note", id: "n-1", fields: { body: ["old", versionClock] } },
					toMsOf(5),
					7,
				),
				historyRowOf(
					sim,
					{ type: "sync.device", id: device.id, fields: { point: [9, versionClock] } },
					toMsOf(5),
					8,
				),
			],
			cursor: 0,
			pulled: new Map(),
		}
		finishRestore(sim, device, space, space.restore)
		const after = space.records.get(key)
		expect(after?.fields["body"]?.[0]).toBe("old")
		expect(
			after && before && (after.fields["body"]?.[1] ?? "") > (before.fields["body"]?.[1] ?? ""),
		).toBe(true)
		expect(after?.fields["body"]?.[1]).not.toBe(versionClock)
		expect(after?.fields["deleted"]?.[0]).toBe(false)
		expect(
			after &&
				before &&
				(after.fields["deleted"]?.[1] ?? "") > (before.fields["deleted"]?.[1] ?? ""),
		).toBe(true)
		expect(after?.fields["extra"]).toEqual(before?.fields["extra"])
		expect(space.dirty.get(key)).toBe(true)
		expect(space.restore).toBeUndefined()
		expect(space.records.get(syncKey)).toEqual(syncBefore)
		expect(space.dirty.get(syncKey)).not.toBe(true)
		const reports = takeRestoredReports(device)
		expect(reports).toHaveLength(1)
		expect(reports[0]?.records.map((record) => record.id)).toEqual(["n-1"])
		expect(reports[0]?.records[0]?.fields["body"]?.[0]).toBe("old")
		expect(takeRestoredReports(device)).toEqual([])
	})

	test("a version whose record is deleted at the tick re-stamps deleted true", () => {
		const sim = aSim(1)
		const device = modelOf(sim, 0)
		const space = ready(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-1", [["body", "live"]])
		const clock = at(toMsOf(1))
		sim.tick = 4
		space.restore = {
			toTick: 5,
			phase: "restamp",
			rows: [
				historyRowOf(
					sim,
					{ type: "note", id: "n-1", fields: { body: ["gone", clock], deleted: [true, clock] } },
					toMsOf(5),
					3,
				),
			],
			cursor: 0,
			pulled: new Map(),
		}
		finishRestore(sim, device, space, space.restore)
		const after = space.records.get(keyOf("note", "n-1"))
		expect(after?.fields["deleted"]?.[0]).toBe(true)
		expect((after?.fields["deleted"]?.[1] ?? "") > clock).toBe(true)
	})

	test("a record with no history row takes its pulled current version", () => {
		const sim = aSim(1)
		const device = modelOf(sim, 0)
		const space = ready(sim, 0)
		startTick(sim)
		editLocal(device, space, sim.tick, "note", "n-2", [["body", "local"]])
		sim.tick = 4
		space.restore = {
			toTick: 5,
			phase: "restamp",
			rows: [],
			cursor: 0,
			pulled: new Map([
				["blind-n2", { type: "note", id: "n-2", fields: { body: ["pulled", at(toMsOf(1))] } }],
			]),
		}
		finishRestore(sim, device, space, space.restore)
		expect(space.records.get(keyOf("note", "n-2"))?.fields["body"]?.[0]).toBe("pulled")
	})
})

describe("taking a restore", () => {
	test("a device that already owes one, or holds no copy, does not take another", () => {
		const sim = aSim(1)
		const device = modelOf(sim, 0)
		expect(restoreOf(sim, device, 0, 3)).toBe(true)
		expect(device.outstanding?.op).toBe("history")
		expect(restoreOf(sim, device, 0, 2)).toBe(false)
		expect(restoreOf(sim, device, 99, 2)).toBe(false)
	})
})
