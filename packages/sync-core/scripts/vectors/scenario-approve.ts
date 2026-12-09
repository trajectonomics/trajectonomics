import { applyRecord, writesNow } from "./scenario-settle"
import type { Device } from "./scenario-state"
import type { Verdict } from "./scenario-types"

/**
 * The person's approval of the held changes. Each held change is taken in seq order against the log the
 * device holds now (rule 1, now also at approve): one whose author still writes is applied, and any other
 * is refused as `not-a-writer` and leaves the hold unapplied. Either way the hold ends empty.
 */
export function approve(device: Device): Verdict[] {
	const list = [...device.held].sort((a, b) => a.seq - b.seq)
	device.held.length = 0
	return list.map((candidate): Verdict => {
		if (!writesNow(device, candidate.author)) {
			return { verdict: "refused", seq: candidate.seq, problem: "not-a-writer" }
		}
		applyRecord(device, candidate)
		return { verdict: "applied", seq: candidate.seq }
	})
}
