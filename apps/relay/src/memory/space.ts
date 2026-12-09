import type { Envelope, LogEntry, LogState } from "@trajectonomics/sync-core"
import type { Hex, SpaceStore, StoredChange, Tombstone } from "../core/ports"
import { inviteStore } from "./invites"
import { pruneData, writeData } from "./space-rows"
import { addEntry, emptySpace, type MemoryState, type SpaceData } from "./state"

/** A space's store over the memory state, read through `read` so a restored snapshot is seen at once. */
export function spaceStore(read: () => MemoryState, spaceId: Hex): SpaceStore {
	const find = (): SpaceData | undefined => read().spaces.get(spaceId)
	const ensure = (): SpaceData => {
		const existing = find()
		if (existing !== undefined) return existing
		const created = emptySpace()
		read().spaces.set(spaceId, created)
		return created
	}
	return {
		meta: () => find()?.meta,
		tombstone: () => find()?.tombstone,
		create(meta, genesis: LogEntry, envelopes: readonly Envelope[]) {
			const data = ensure()
			data.meta = meta
			addEntry(data, genesis, envelopes)
		},
		logEntries: (afterN, limit) => (find()?.log ?? []).filter((e) => e.n > afterN).slice(0, limit),
		headN: (head) => find()?.heads.get(head),
		envelopesOf: (recipient, fromN, toN) =>
			(find()?.envelopes ?? []).filter(
				(e) => e.recipient === recipient && e.n >= fromN && e.n <= toN,
			),
		appendLog(entry, envelopes, state: LogState) {
			const data = ensure()
			addEntry(data, entry, envelopes)
			if (data.meta !== undefined) data.meta = { ...data.meta, state }
		},
		dropEnvelopes(recipient) {
			const data = find()
			if (data !== undefined)
				data.envelopes = data.envelopes.filter((e) => e.recipient !== recipient)
		},
		current: (blindId) => find()?.current.get(blindId),
		changesAfter: (cursor, limit) =>
			[...(find()?.current.values() ?? [])]
				.filter((c: StoredChange) => c.seq > cursor)
				.sort((a, b) => a.seq - b.seq)
				.slice(0, limit),
		writeChanges(changes, now) {
			writeData(ensure(), changes, now)
		},
		history: (since, cursor, limit) =>
			(find()?.history ?? [])
				.filter((h) => h.replaced_at > since && h.history_id > cursor)
				.slice(0, limit),
		rateBuckets(author, fromMinute) {
			const buckets = find()?.rate.get(author) ?? new Map<number, number>()
			return [...buckets.entries()]
				.filter(([minute]) => minute >= fromMinute)
				.sort(([a], [b]) => a - b)
				.map(([minute, count]) => ({ minute, count }))
		},
		addRate(author, minute, count) {
			const data = ensure()
			const buckets = data.rate.get(author) ?? new Map<number, number>()
			data.rate.set(author, buckets)
			buckets.set(minute, (buckets.get(minute) ?? 0) + count)
		},
		setGeneration(generation) {
			const data = find()
			if (data?.meta !== undefined) data.meta = { ...data.meta, generation }
		},
		deleteSpace(tombstone: Tombstone) {
			const data = ensure()
			data.tombstone = tombstone
			data.current.clear()
			data.history = []
			data.envelopes = []
			data.rate.clear()
			data.invites.clear()
			if (data.meta !== undefined) data.meta = { ...data.meta, bytes: 0 }
		},
		dropLog() {
			const data = find()
			if (data === undefined) return
			data.log = []
			data.heads.clear()
			if (data.tombstone?.kind === "deleted") data.tombstone = { ...data.tombstone, notice: null }
		},
		prune(input) {
			const data = find()
			if (data !== undefined) pruneData(data, input)
		},
		...inviteStore(find, ensure),
	}
}
