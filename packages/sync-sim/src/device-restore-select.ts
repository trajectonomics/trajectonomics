import type { HistoryRow } from "./device-restore-types"

/**
 * The version at `toMs` of each blind id among the history rows a device kept: of the rows received
 * at or before `toMs`, the one with the greatest `received_at` (the greatest `seq` when two share
 * that time). The relay already answered only rows replaced after `toMs`, so a kept row is the one
 * that stood at `toMs` unless a later kept row of the same blind id replaced it by then.
 */
export function selectKeptRows(rows: readonly HistoryRow[], toMs: number): readonly HistoryRow[] {
	const best = new Map<string, HistoryRow>()
	for (const row of rows) {
		if (row.received_at > toMs) continue
		const known = best.get(row.blind_id)
		if (
			known === undefined ||
			row.received_at > known.received_at ||
			(row.received_at === known.received_at && row.seq > known.seq)
		) {
			best.set(row.blind_id, row)
		}
	}
	return [...best.values()]
}
