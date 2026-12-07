import { holdAuthorsCases } from "./cases-hold-authors"
import { holdExemptionsCases } from "./cases-hold-exemptions"
import { holdThresholdsCases } from "./cases-hold-thresholds"
import type { VectorFile } from "./helpers"

/** The mass-change hold (ADR 0002, decision 4): the thresholds, what counts, and what is exempt. */
export async function holdFile(): Promise<VectorFile> {
	return {
		note: 'The mass-change hold (ADR 0002, decision 4). Each input is a pull\'s held record count, whether it is a first pull, and runs of identical changes (author, kind, count, and an optional cause). An author is held when its deletes and changes, without a numeric or "restore" cause, are more than 500 or more than 20% of the held records. Creates never count.',
		cases: [
			...(await holdThresholdsCases()),
			...(await holdExemptionsCases()),
			...(await holdAuthorsCases()),
		],
	}
}
