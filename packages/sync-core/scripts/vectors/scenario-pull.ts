import { type PulledChange, validatePullResponse } from "../../src/index"
import { checkOne, MAX_WAITING, waits } from "./scenario-check"
import { settleSync } from "./scenario-settle"
import type { Checked, Device } from "./scenario-state"
import { supersede } from "./scenario-supersede"
import type { Verdict } from "./scenario-types"

/**
 * A pull page. After the rollback check, a page whose cursor is not the seq of its last change (or, when
 * the page is empty, the device's highest seq) is refused as `bad-cursor` and changes nothing: no seq, no
 * cursor, no booking. Its refusals get their verdicts now, a clock too far ahead is quarantined, a refusal that
 * may clear is kept waiting, and its candidates wait in the device's sync. The page that ends the sync
 * (`more: false`) holds whole authors over every candidate of the sync, then settles each candidate in
 * seq order, so a split mass change is held as one. A page never releases a quarantined change. Every
 * change the page carries supersedes each waiting or quarantined change with the same blind id and a
 * lower seq, refused or not, before the new change is booked (and gives no verdict for doing so).
 */
export function pull(device: Device, response: unknown): Verdict[] {
	const page = validatePullResponse(response)
	if (!page.ok) return [{ verdict: "refused", problem: page.code }]
	const { changes, cursor, more } = page.value
	if (rolledBack(device, changes, cursor)) {
		return [{ verdict: "warned", problem: "rolled-back" }]
	}
	if (badCursor(device, changes, cursor)) {
		return [{ verdict: "refused", problem: "bad-cursor" }]
	}
	// The checks read nothing that booking changes (records move only at settle, after the page), so
	// they run first; booking then runs in page order, supersede before each change's own booking.
	const checked = changes.map((change) => ({ change, item: checkOne(device, change) }))
	const refusals: Verdict[] = []
	for (const { change, item } of checked) {
		supersede(device, change)
		refusals.push(...refusalOf(device, change, item))
		if ("candidate" in item) device.sync.push(item.candidate)
	}
	device.highestSeq = cursor
	if (more) return refusals
	return [...refusals, ...settleSync(device)].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/** True when the page rolls the device back: its cursor is behind the highest seq seen, or its first change is not past it. */
function rolledBack(device: Device, changes: readonly PulledChange[], cursor: number): boolean {
	const first = changes[0]
	return cursor < device.highestSeq || (first !== undefined && first.seq <= device.highestSeq)
}

/** True when the cursor is not the seq of the page's last change, or, when the page is empty, not the device's highest seq. */
function badCursor(device: Device, changes: readonly PulledChange[], cursor: number): boolean {
	const last = changes.at(-1)
	return last !== undefined ? cursor !== last.seq : cursor !== device.highestSeq
}

/** The verdict of a refused change, and what its refusal keeps: a quarantine, or a wait for a later check. */
function refusalOf(device: Device, change: PulledChange, item: Checked): Verdict[] {
	if (!("refused" in item)) return []
	if (item.quarantine !== undefined) device.quarantined.push(item.quarantine)
	const waitsNow = waits(device, change, item.refused) && device.waiting.length < MAX_WAITING
	if (waitsNow) device.waiting.push({ seq: change.seq, change })
	return [{ verdict: "refused", seq: item.seq, problem: item.refused }]
}
