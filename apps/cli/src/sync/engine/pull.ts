import { toHex, validatePullResponse } from "@trajectonomics/sync-core"
import { type Checked, checkChange } from "./check"
import { finishSync } from "./settle"
import type { Working } from "./state"
import type { Deps, Verdict } from "./types"

/**
 * A pull page. Its refusals get their verdicts now, and its candidates wait for the page that ends
 * the sync (`more: false`), which settles them. A page never releases a quarantined change itself.
 * Every change the page carries sets its blind id's base for the next push, refused ones included.
 */
export function pullPage(d: Working, ctx: Deps, response: unknown): Verdict[] {
	const page = validatePullResponse(response)
	if (!page.ok) return [{ verdict: "refused", problem: page.code }]
	const { changes, cursor, more } = page.value
	const first = changes[0]
	if (cursor < d.highestSeq || (first !== undefined && first.seq <= d.highestSeq)) {
		return [{ verdict: "warned", problem: "rolled-back" }]
	}
	for (const change of changes) d.relaySeqs.set(toHex(change.blind_id), change.seq)
	const refusals = changes.flatMap((change) => admit(d, checkChange(d, ctx, change)))
	d.highestSeq = cursor
	if (more) return refusals
	return [...refusals, ...finishSync(d, ctx)].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/** Books one checked change: its key for a restore, its quarantine, wait or candidate, and a refusal's verdict. */
function admit(d: Working, item: Checked): Verdict[] {
	if (item.key !== undefined) d.restore?.add(item.key)
	if (item.quarantine !== undefined) d.quarantined.push(item.quarantine)
	if (item.waiting !== undefined) d.waiting.push(item.waiting)
	if (item.candidate !== undefined) d.sync.push(item.candidate)
	if (item.refused === undefined) return []
	return [{ verdict: "refused", seq: item.seq, problem: item.refused }]
}
