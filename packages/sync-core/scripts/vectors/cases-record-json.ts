import type { VectorCase } from "./helpers"
import { arrayText } from "./nested"
import { casesOf } from "./ops"
import { recordDecryptInputs } from "./record-sealed"

/**
 * The record plaintexts the reading rule accepts (ADR 0011, decisions 1 and 2): a field value that nests
 * 61 levels, and a member named `$serde_json::private::RawValue`. Each is sealed as a record and read back.
 */
export async function jsonRecordCases(): Promise<VectorCase[]> {
	return casesOf([
		[
			"a field value nested 61 levels is read, the document reaching level 64",
			"record-decrypt",
			recordDecryptInputs(
				`{"device":"device-1","fields":{"deep":[${arrayText(61)},1]},"id":"acct-cash","type":"account","v":1}`,
				"61 levels",
			),
		],
		[
			"a field value holding the member $serde_json::private::RawValue is read",
			"record-decrypt",
			recordDecryptInputs(
				'{"device":"device-1","fields":{"note":[{"$serde_json::private::RawValue":"x"},1]},"id":"acct-cash","type":"account","v":1}',
				"raw value key",
			),
		],
	])
}

/**
 * The record plaintexts the reading rule or the canonical check refuses (ADR 0011, decision 3). Each is
 * sealed with its own plaintext and the record's real key, AAD and blind id, so only the plaintext differs.
 */
export async function jsonRecordNegatives(): Promise<VectorCase[]> {
	return casesOf([
		[
			"a record plaintext with a repeated member name is refused",
			"record-decrypt",
			recordDecryptInputs(
				'{"device":"device-1","device":"device-1","fields":{},"id":"acct-cash","type":"account","v":1}',
				"repeated name",
			),
		],
		[
			"a record plaintext with -0 in a field value is refused",
			"record-decrypt",
			recordDecryptInputs(
				'{"device":"device-1","fields":{"balance":[-0,1]},"id":"acct-cash","type":"account","v":1}',
				"negative zero",
			),
		],
		[
			"a record plaintext whose field value nests 62 levels is refused",
			"record-decrypt",
			recordDecryptInputs(
				`{"device":"device-1","fields":{"deep":[${arrayText(62)},1]},"id":"acct-cash","type":"account","v":1}`,
				"62 levels",
			),
		],
	])
}
