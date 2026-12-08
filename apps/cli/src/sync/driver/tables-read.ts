import type { Database } from "bun:sqlite"
import type { LogEntry, LogState } from "@trajectonomics/sync-core"
import type { Candidate, EngineSnapshot, QuarantinedChange } from "../engine"
import type { WaitingJson } from "../engine/snapshot"
import { readRecords, type StoredRecord, type SyncState } from "../store/tables"
import {
	type PendingChange,
	type PendingKind,
	readLog,
	readPending,
	readSeqs,
} from "../store/tables-queue"

/** The engine's snapshot read from the tables, the records as stored for diffing, and how many log rows exist. */
export type Stored = {
	readonly snapshot: EngineSnapshot
	readonly records: readonly StoredRecord[]
	readonly logCount: number
}

/** The snapshot a `sync_state` row and its tables describe (ADR-0095 §3). */
export function readStored(db: Database, row: SyncState): Stored {
	const records = readRecords(db)
	const logs = readLog(db)
	const pending = readPending(db)
	const meta = row.meta
	return {
		records,
		logCount: logs.length,
		snapshot: {
			me: meta.me,
			spaceId: row.spaceId,
			deviceId: meta.deviceId,
			entries: logs.map((log) => JSON.parse(log.entry) as LogEntry),
			logState: meta.logState as unknown as LogState,
			remembered: { n: meta.log.n, head: meta.log.head },
			knownHeads: meta.knownHeads,
			records: records.map(({ type, id, fields }) => ({ type, id, fields })),
			clock: meta.clock,
			highestSeq: meta.highestSeq,
			firstPull: meta.firstPull,
			bundleVersion: meta.bundleVersion,
			held: pendingOf<Candidate>(pending, "held"),
			quarantined: pendingOf<QuarantinedChange>(pending, "quarantined"),
			waiting: pendingOf<WaitingJson>(pending, "waiting"),
			sync: meta.sync as unknown as Candidate[],
			relaySeqs: Object.fromEntries(readSeqs(db)),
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
