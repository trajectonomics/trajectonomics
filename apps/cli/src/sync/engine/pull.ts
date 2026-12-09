import { toHex, validatePullResponse } from "@trajectonomics/sync-core"
import { type Checked, checkChange, MAX_WAITING } from "./check"
import { finishSync } from "./settle"
import type { Working } from "./state"
import type { Deps, Verdict } from "./types"

/**
 * A pull page. After the rollback check, a page whose cursor is not the seq of its last change (or, when
 * the page is empty, the device's highest seq) is refused as `bad-cursor` and changes nothing: no seq, no
 * cursor, no booking. Its refusals get their verdicts now, and its candidates wait for the page that ends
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
	const last = changes.at(-1)
	if (last !== undefined ? cursor !== last.seq : cursor !== d.highestSeq) {
		return [{ verdict: "refused", problem: "bad-cursor" }]
	}
	for (const change of changes) d.relaySeqs.set(toHex(change.blind_id), change.seq)
	const refusals = changes.flatMap((change) => {
		supersede(d, toHex(change.blind_id), change.seq)
		return admit(d, checkChange(d, ctx, change))
	})
	d.highestSeq = cursor
	if (more) return refusals
	return [...refusals, ...finishSync(d, ctx)].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

/**
 * A newer change for a blind id replaces the older one at the relay, which keeps only the latest, so
 * an older waiting or quarantined copy of it can never be released and is dropped.
 */
function supersede(d: Working, blind: string, seq: number): void {
	d.waiting = d.waiting.filter((item) => item.blind !== blind || item.seq >= seq)
	d.quarantined = d.quarantined.filter((item) => item.blind !== blind || item.seq >= seq)
}

/** Books one checked change: its key for a restore, its quarantine, wait or candidate, and a refusal's verdict. */
function admit(d: Working, item: Checked): Verdict[] {
	if (item.key !== undefined) d.restore?.add(item.key)
	if (item.quarantine !== undefined) d.quarantined.push(item.quarantine)
	if (item.waiting !== undefined && d.waiting.length < MAX_WAITING) d.waiting.push(item.waiting)
	if (item.candidate !== undefined) d.sync.push(item.candidate)
	if (item.refused === undefined) return []
	return [{ verdict: "refused", seq: item.seq, problem: item.refused }]
}
