import { at, LAPTOP, PHONE } from "./merge-fixtures"
import { casesOf } from "./ops"

/** The state hash (ADR 0008, decision 6): order, sync.* records, duplicates and bad fields. */
export async function stateHashCases() {
	const note = { type: "note", id: "n-1", fields: { body: ["hello", at(5, 0, PHONE)] } }
	const txn = {
		type: "ledger.transaction",
		id: "t-1",
		fields: {
			memo: ["lunch", at(4, 0, PHONE)],
			deleted: [true, at(9, 0, LAPTOP)],
		},
	}
	const device = {
		type: "sync.device",
		id: "0123456789abcdef",
		fields: { point: [3, at(6, 0, PHONE)] },
	}
	return casesOf([
		["the empty state hashes to the SHA-256 of []", "state-hash", { records: [] }],
		["one record", "state-hash", { records: [note] }],
		["two records given out of order hash as they sort", "state-hash", { records: [txn, note] }],
		[
			"a sync.device record does not change the hash",
			"state-hash",
			{ records: [note, device] },
			"Same hash as the one-record case: the sync.device record is dropped before hashing.",
		],
		["a deleted record is hashed with its deleted field", "state-hash", { records: [txn] }],
		[
			"two records with one type and id are refused",
			"state-hash",
			{ records: [note, { ...note, fields: { body: ["other", at(6, 0, PHONE)] } }] },
		],
		[
			"a field that is not a pair is refused",
			"state-hash",
			{ records: [{ type: "note", id: "n-2", fields: { body: "no clock" } }] },
		],
	])
}
