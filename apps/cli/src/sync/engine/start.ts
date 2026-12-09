import { fromHex, type RecordState, replayLog } from "@trajectonomics/sync-core"
import type { EngineStart } from "./input"
import { headOf, keyOf } from "./keys"
import type { EngineState, Keys, Signer } from "./state"
import type { KeyHex, RecordKey, RecordOrigin } from "./types"

/**
 * The engine a start describes. It throws only on a broken start: a log that does not replay, or a
 * key or seed that is not hex. Everything a relay or a person sends later gets a verdict instead.
 */
export function startEngine(start: EngineStart): EngineState {
	const replay = replayLog(start.log, { spaceId: start.spaceId })
	if (!replay.ok) throw new Error(`engine start log does not replay: ${replay.problem}`)
	return {
		me: start.me,
		x25519: fromHex(start.x25519),
		spaceId: start.spaceId,
		deviceId: start.deviceId,
		signer: signerOf(start.signer),
		logState: replay.state,
		entries: [...start.log],
		remembered: { n: replay.state.n, head: replay.state.head },
		knownHeads: start.log.map(headOf),
		keys: new Map(start.keys.map(keysEntry)),
		records: new Map(start.records.map(recordEntry)),
		origins: originsOf(start.origins),
		clock: start.clock,
		highestSeq: start.highestSeq,
		firstPull: start.firstPull,
		deleted: start.deleted ?? false,
		bundle:
			start.bundle === null
				? undefined
				: {
						accountId: start.bundle.accountId,
						trustedSigningKey: fromHex(start.bundle.trustedSigningKey),
						lastSeenVersion: start.bundle.lastSeenVersion,
					},
		held: [...(start.held ?? [])],
		quarantined: [...(start.quarantined ?? [])],
		waiting: [],
		sync: [],
		relaySeqs: new Map(Object.entries(start.relaySeqs ?? {})),
		dirty: new Map((start.dirty ?? []).map(dirtyEntry)),
		batch: undefined,
		cleanSincePush: start.cleanSincePush ?? false,
		lastAppliedSeq: start.lastAppliedSeq ?? 0,
		generation: start.generation ?? null,
		restore: undefined,
	}
}

/** The origins a start or a snapshot holds, as a map under each record's key. Absent means none. */
export function originsOf(
	origins: Readonly<Record<string, RecordOrigin>> | undefined,
): Map<string, RecordOrigin> {
	return new Map(Object.entries(origins ?? {}))
}

/** The signer a start or a snapshot's secrets name, with its seed as bytes. */
export function signerOf(signer: EngineStart["signer"]): Signer | undefined {
	if (signer === undefined) return undefined
	return { accountId: signer.accountId, ed25519Seed: fromHex(signer.ed25519Seed) }
}

/** One epoch's keys as a map entry, with the keys as bytes. */
export function keysEntry(key: KeyHex): [number, Keys] {
	return [key.epoch, { spaceKey: fromHex(key.spaceKey), indexKey: fromHex(key.indexKey) }]
}

/** A record as a map entry, under its key. */
export function recordEntry(record: RecordState): [string, RecordState] {
	return [keyOf(record.type, record.id), record]
}

/** A dirty record's key as a map entry. */
export function dirtyEntry(ref: RecordKey): [string, RecordKey] {
	return [keyOf(ref.type, ref.id), { type: ref.type, id: ref.id }]
}
