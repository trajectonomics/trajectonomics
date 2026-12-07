import { entryHash, type LogEntry, toHex } from "@trajectonomics/sync-core"

const entryHashes = new WeakMap<LogEntry, string>()

/** Every entry's hash, in order. Entries are never changed in place, so each one's hash is kept. */
export function logKey(log: readonly LogEntry[]): string {
	return log
		.map((entry) => {
			const known = entryHashes.get(entry)
			if (known !== undefined) return known
			const hash = toHex(entryHash(entry))
			entryHashes.set(entry, hash)
			return hash
		})
		.join(",")
}
