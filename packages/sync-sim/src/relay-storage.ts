import type { SpaceMeta, SpaceStore, Storage, StoredChange } from "@trajectonomics/relay/core"
import type { Envelope, LogEntry, LogState } from "@trajectonomics/sync-core"

/**
 * What the storage wrapper reports to, and where it withholds a change: the oracle's hook (every
 * acknowledged change, before its answer leaves, ADR 0008), the marker scan, and the `drop-ack` bug.
 */
export type Watch = {
	/** Each space's hex id, by its index in the world. */
	readonly hexes: readonly string[]
	readonly marker: string
	readonly leaks: string[]
	/** The changes the wrapper has been given across the run, acknowledged or not. */
	readonly counts: { accepted: number }
	/** The change whose count is this one is acknowledged and then left out of storage (`drop-ack`). */
	readonly dropAt: number | undefined
	readonly onAccept: (space: number, change: StoredChange) => void
	/**
	 * Called for every entry appended after setup, once the relay holds it: the sim counts appended
	 * entries by kind and joins the devices of an added account. `undefined` while setup runs.
	 */
	onAppend?: (space: number, entry: LogEntry) => void
}

/**
 * The relay's storage, as the core sees it: the in-memory store, with each space wrapped. Every
 * change is acknowledged to the oracle before it is stored, every byte the relay keeps is scanned for
 * the run's marker, and a space's `seq` never falls below the last one it acknowledged, so a `seq` is
 * never handed out twice, even when the bug drops the change that held it.
 */
export function wrapStorage(inner: Storage, watch: Watch): Storage {
	const floors = new Map<string, number>()
	return {
		space: (spaceId) => wrapSpace(inner.space(spaceId), spaceId, watch, floors),
		account: (accountId) => inner.account(accountId),
		spaceIds: () => inner.spaceIds(),
		accountIds: () => inner.accountIds(),
	}
}

function wrapSpace(
	store: SpaceStore,
	hex: string,
	watch: Watch,
	floors: Map<string, number>,
): SpaceStore {
	const index = watch.hexes.indexOf(hex)
	return {
		...store,
		meta: () => raised(store.meta(), floors.get(hex) ?? 0),
		create(meta: SpaceMeta, genesis: LogEntry, envelopes: readonly Envelope[]) {
			scanEntry(watch, index, genesis, envelopes)
			store.create(meta, genesis, envelopes)
		},
		appendLog(entry: LogEntry, envelopes: readonly Envelope[], state: LogState) {
			scanEntry(watch, index, entry, envelopes)
			store.appendLog(entry, envelopes, state)
			watch.onAppend?.(index, entry)
		},
		writeChanges(changes, now) {
			const kept: StoredChange[] = []
			for (const change of changes) {
				floors.set(hex, Math.max(floors.get(hex) ?? 0, change.seq))
				watch.counts.accepted += 1
				watch.onAccept(index, change)
				scanChange(watch, index, change)
				if (watch.counts.accepted !== watch.dropAt) kept.push(change)
			}
			if (kept.length > 0) store.writeChanges(kept, now)
		},
	}
}

/** The meta with its `seq` raised to the floor: the last `seq` acknowledged, which the store may not have kept. */
function raised(meta: SpaceMeta | undefined, floor: number): SpaceMeta | undefined {
	return meta === undefined ? undefined : { ...meta, seq: Math.max(meta.seq, floor) }
}

/** Records a leak when a stored change's blind id, ciphertext or signature holds the marker's text. */
function scanChange(watch: Watch, index: number, change: StoredChange): void {
	const texts = [change.blind_id, textOf(change.ciphertext), textOf(change.signature)]
	if (texts.some((text) => text.includes(watch.marker))) {
		watch.leaks.push(`space ${index} seq ${change.seq}`)
	}
}

/** Records a leak when a log entry's JSON or an envelope's sealed bytes hold the marker's text. */
function scanEntry(
	watch: Watch,
	index: number,
	entry: LogEntry,
	envelopes: readonly Envelope[],
): void {
	const texts = [JSON.stringify(entry), ...envelopes.map((envelope) => textOf(envelope.sealed))]
	if (texts.some((text) => text.includes(watch.marker))) {
		watch.leaks.push(`space ${index} log`)
	}
}

/** Bytes read as one character each, so a marker written in ASCII is found in them. */
function textOf(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")
}
