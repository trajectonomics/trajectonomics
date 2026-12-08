import { clockCases } from "./cases-clock"
import { mergeFieldCases } from "./cases-merge-fields"
import { mergeRecordCases } from "./cases-merge-records"
import { mergeTieCases } from "./cases-merge-ties"
import { setFieldCases } from "./cases-set-field"
import { stateHashCases } from "./cases-state-hash"
import type { VectorFile } from "./helpers"

/** The merge and clock vectors: concurrent edits, ties, field checks, `setField`, and the clock rules. */
export async function mergeFile(): Promise<VectorFile> {
	return {
		note: "The state hash (ADR 0008, decision 6): the SHA-256 of the canonical JSON of the records that are not sync.*. The hybrid logical clock (12 hex digits of milliseconds, 4 of a counter, 16 of a device id) and the field-by-field merge (ADR 0006, decision 5). A merge keeps each field's newer clock. Equal clocks with different values keep the greater canonical JSON and list the field in conflicts. A field that is not a valid [value, clock] pair is refused. A clock more than 24 hours ahead of the device is refused, and a refused clock moves nothing.",
		cases: [
			...(await mergeRecordCases()),
			...(await mergeTieCases()),
			...(await mergeFieldCases()),
			...(await setFieldCases()),
			...(await stateHashCases()),
			...(await clockCases()),
		],
	}
}
