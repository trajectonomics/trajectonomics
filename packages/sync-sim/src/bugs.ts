import {
	type MergeResult,
	mergeRecords,
	parseClock,
	type RecordState,
} from "@trajectonomics/sync-core"

/**
 * The `tie` planted bug (ADR 0008): one device breaks merge ties the wrong way. When two clocks share
 * their milliseconds and counter and differ only by device id, the merge keeps the lower clock's value,
 * where the correct merge keeps the greater one. The other devices are untouched, so the bug shows as a
 * divergence.
 */
export function tieBrokenMerge(a: RecordState, b: RecordState): MergeResult {
	const merged = mergeRecords(a, b)
	const fields: Record<string, RecordState["fields"][string]> = { ...merged.state.fields }
	for (const name of Object.keys(fields)) {
		const left = a.fields[name]
		const right = b.fields[name]
		if (left === undefined || right === undefined || !sameTick(left[1], right[1])) continue
		fields[name] = left[1] < right[1] ? left : right
	}
	return { state: { type: a.type, id: a.id, fields }, conflicts: merged.conflicts }
}

function sameTick(left: string, right: string): boolean {
	if (left === right) return false
	const [x, y] = [parseClock(left), parseClock(right)]
	return x.ms === y.ms && x.counter === y.counter
}
