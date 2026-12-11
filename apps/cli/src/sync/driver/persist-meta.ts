import type { Database } from "bun:sqlite"
import { compareClocks, compareUtf8, type JsonObject } from "@trajectonomics/sync-core"
import type { EngineState } from "../engine"
import { type DeviceMeta, readDevice, type SpaceMeta } from "../store/tables"

/**
 * The space's own fields after a write. `comparison` is the write's device comparison, or undefined to keep the stored one;
 * `gone` and `deletedTold` are kept from the stored row (a deletion notice is written by its own step, and only a
 * reporting pull or push marks a deletion told).
 */
export function spaceMetaOf(
	state: EngineState,
	previous: SpaceMeta | null,
	comparison: JsonObject | null | undefined,
	rev: number,
): SpaceMeta {
	return {
		rev,
		generation: state.generation,
		highestSeq: state.highestSeq,
		log: { n: state.remembered.n, head: state.remembered.head },
		firstPull: state.firstPull,
		deleted: state.deleted,
		deletedTold: previous?.deletedTold ?? false,
		lastAppliedSeq: state.lastAppliedSeq,
		cleanSincePush: state.cleanSincePush,
		comparison: comparison === undefined ? (previous?.comparison ?? null) : comparison,
		gone: previous?.gone ?? null,
		knownHeads: [...state.knownHeads],
		logState: state.logState as unknown as JsonObject,
		sync: state.sync as unknown as JsonObject[],
		restore: state.restore === undefined ? null : [...state.restore].sort(compareUtf8),
		origins: Object.fromEntries(state.origins),
		resign: previous?.resign ?? [],
	}
}

/**
 * The device's fields after a write (cli ADR-0095 §3). Every space's engine holds its own copy of them from when it was
 * loaded, and one commit may write several spaces, so the device keeps the greatest clock and the newest bundle version any
 * of them holds: both only move forward, so the order the spaces are written in does not matter. The ledger's space is the
 * first one a device writes, and it keeps that space after.
 */
export function deviceMetaOf(db: Database, state: EngineState): DeviceMeta {
	const stored = readDevice(db)
	return {
		clock:
			stored === null || compareClocks(stored.clock, state.clock) < 0 ? state.clock : stored.clock,
		me: state.me,
		deviceId: state.deviceId ?? null,
		bundleVersion: newerVersion(
			stored?.bundleVersion ?? null,
			state.bundle?.lastSeenVersion ?? null,
		),
		ledgerSpace: stored?.ledgerSpace ?? state.spaceId,
	}
}

/** The newer of two bundle versions, where null means none is known. */
function newerVersion(a: number | null, b: number | null): number | null {
	if (a === null) return b
	if (b === null) return a
	return Math.max(a, b)
}
