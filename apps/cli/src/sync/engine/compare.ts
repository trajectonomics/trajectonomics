import {
	compareUtf8,
	type JsonValue,
	type RecordState,
	stateHash,
	toHex,
} from "@trajectonomics/sync-core"
import { writeField } from "./edit"
import { keyOf } from "./keys"
import type { Output } from "./output"
import type { Working } from "./state"
import type { Deps } from "./types"

type Comparison = NonNullable<Output["comparison"]>

/**
 * The device comparison (ADR-0095 §9). Only a clean device compares: it records its point and state
 * hash when the point or the generation moved, then counts the peers at the same generation and point that agree.
 */
export function compare(d: Working, ctx: Deps): Partial<Output> {
	const deviceId = d.deviceId
	if (deviceId === undefined || !isClean(d)) return {}
	const point = d.lastAppliedSeq
	const hash = toHex(stateHash([...d.records.values()]))
	const own = d.records.get(keyOf("sync.device", deviceId))
	if (fieldOf(own, "point") !== point || fieldOf(own, "generation") !== d.generation) {
		writeField(d, ctx.nowMs, "sync.device", deviceId, "point", point)
		writeField(d, ctx.nowMs, "sync.device", deviceId, "state_hash", hash)
		writeField(d, ctx.nowMs, "sync.device", deviceId, "generation", d.generation)
	}
	return { comparison: compareWith(d, deviceId, point, hash) }
}

const isClean = (d: Working): boolean =>
	d.cleanSincePush &&
	d.dirty.size === 0 &&
	d.held.length === 0 &&
	d.waiting.length === 0 &&
	d.quarantined.length === 0

function compareWith(d: Working, deviceId: string, point: number, hash: string): Comparison {
	const peers = [...d.records.values()].filter((record) => isPeer(d, record, deviceId, point))
	return {
		agree: peers.filter((record) => fieldOf(record, "state_hash") === hash).length,
		disagree: peers
			.filter((record) => fieldOf(record, "state_hash") !== hash)
			.map((record) => record.id)
			.sort(compareUtf8),
	}
}

function isPeer(d: Working, record: RecordState, deviceId: string, point: number): boolean {
	return (
		record.type === "sync.device" &&
		record.id !== deviceId &&
		fieldOf(record, "generation") === d.generation &&
		fieldOf(record, "point") === point
	)
}

function fieldOf(record: RecordState | undefined, field: string): JsonValue | undefined {
	return record?.fields[field]?.[0]
}
