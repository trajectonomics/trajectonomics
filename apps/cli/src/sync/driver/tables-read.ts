import type { Database } from "bun:sqlite"
import type { LogEntry, LogState } from "@trajectonomics/sync-core"
import type { Candidate, EngineSnapshot, QuarantinedChange } from "../engine"
import type { WaitingJson } from "../engine/snapshot-waiting"
import type { DeviceMeta, SpaceState } from "../store/tables"
import {
	type PendingChange,
	type PendingKind,
	readLog,
	readPending,
	readSeqs,
} from "../store/tables-queue"
import { readRecords, type StoredRecord } from "../store/tables-records"

/** The engine's snapshot read from the tables, the records as stored for diffing, and how many log rows exist. */
export type Stored = {
	readonly snapshot: EngineSnapshot
	readonly records: readonly StoredRecord[]
	readonly logCount: number
}

/**
 * The snapshot a space's `sync_state` row and its tables describe (ADR-0095 §3): the device's fields from
 * `sync_device`, and the space's own from its row and its per-space tables.
 */
export function readStored(db: Database, device: DeviceMeta, space: SpaceState): Stored {
	const spaceId = space.spaceId
	const meta = space.meta
	const records = readRecords(db, spaceId)
	const logs = readLog(db, spaceId)
	const pending = readPending(db, spaceId)
	return {
		records,
		logCount: logs.length,
		snapshot: {
			me: device.me,
			spaceId,
			deviceId: device.deviceId,
			entries: logs.map((log) => JSON.parse(log.entry) as LogEntry),
			logState: meta.logState as unknown as LogState,
			remembered: { n: meta.log.n, head: meta.log.head },
			knownHeads: meta.knownHeads,
			records: records.map(({ type, id, fields }) => ({ type, id, fields })),
			clock: device.clock,
			highestSeq: meta.highestSeq,
			firstPull: meta.firstPull,
			deleted: meta.deleted === true,
			bundleVersion: device.bundleVersion,
			held: pendingOf<Candidate>(pending, "held"),
			quarantined: pendingOf<QuarantinedChange>(pending, "quarantined"),
			waiting: pendingOf<WaitingJson>(pending, "waiting"),
			sync: meta.sync as unknown as Candidate[],
			relaySeqs: Object.fromEntries(readSeqs(db, spaceId)),
			origins: meta.origins ?? {},
			dirty: records.filter((record) => record.dirty).map(({ type, id }) => ({ type, id })),
			batch: null,
			cleanSincePush: meta.cleanSincePush,
			lastAppliedSeq: meta.lastAppliedSeq,
			generation: meta.generation,
			restore: meta.restore,
		},
	}
}

function pendingOf<T>(pending: readonly PendingChange[], kind: PendingKind): T[] {
	return pending
		.filter((change) => change.kind === kind)
		.map((change) => JSON.parse(change.body) as T)
}
