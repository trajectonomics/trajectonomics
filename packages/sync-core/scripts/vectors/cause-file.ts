import { causeBadValueCases } from "./cause-cases-bad-values"
import { causeInvalidCases } from "./cause-cases-invalid"
import { causeMoreCases } from "./cause-cases-more"
import { causeReplayCases } from "./cause-cases-replay"
import { causeValidCases } from "./cause-cases-valid"
import type { VectorFile } from "./helpers"

/** The cause file: the kinds of log entry a re-sign may name, restores, and the refusals. */
export async function causeFile(): Promise<VectorFile> {
	return {
		note: "checkCause (ADR 0002, decision 4). A numeric cause must follow previousHeadN, and newHeadN, the head the pushed change is signed at, must be at or after it, so a re-sign cannot be replayed from before its entry. Then it must be a remove, a writing-removing set-role or a rotate by an owner or admin at the head (a rotate concerns each member who left since the last epoch), or a key-change of the pusher's own keys by a writer at the head. restore needs an owner or admin at the head. The cause log is named cause; cause-14 is its first 14 entries, where al is still an admin.",
		cases: [
			...(await causeValidCases()),
			...(await causeInvalidCases()),
			...(await causeBadValueCases()),
			...(await causeMoreCases()),
			...(await causeReplayCases()),
		],
	}
}
