import type { JsonValue, RecordState } from "@trajectonomics/sync-core"
import { PERSONAL_ENTITY_ID } from "../../store/ids"
import { isTxCorrection, type PostingRow, type TxRow } from "../../store/rows"
import { minorOf } from "./amount"
import { isObject, type LegFields, type TxParts } from "./mapping-types"
import { bookkeepingOf, fieldValue, flagStamp, optionalText, requiredText } from "./record-fields"
import { malformed } from "./refusal"

function dimensionsOf(value: JsonValue | undefined): Readonly<Record<string, string>> | null {
	if (value === undefined || value === null) return null
	if (!isObject(value)) return malformed()
	const entries = Object.entries(value)
	if (entries.some(([, text]) => typeof text !== "string")) return malformed()
	if (entries.length === 0) return null
	return Object.fromEntries(entries) as Record<string, string>
}

function legFieldsOf(value: JsonValue): LegFields {
	if (!isObject(value)) return malformed()
	const { account, amount, currency } = value
	if (typeof account !== "string" || typeof amount !== "string" || typeof currency !== "string") {
		return malformed()
	}
	return { account, amount, currency, dimensions: dimensionsOf(value["openretire.dimensions"]) }
}

/** The legs in their order. A key on a leg that traj does not map is the record's own, not read here. */
function legsOf(record: RecordState): LegFields[] {
	const legs = fieldValue(record, "legs")
	if (!Array.isArray(legs)) return malformed()
	return legs.map(legFieldsOf)
}

function correctionOf(record: RecordState): TxRow["correctionKind"] {
	const kind = optionalText(record, "openretire.correction_kind")
	if (kind === null) return null
	return isTxCorrection(kind) ? kind : malformed()
}

/** A transaction record as its row and its postings, the postings numbered by their leg's index. */
export function txPartsOf(record: RecordState): TxParts {
	const stamps = bookkeepingOf(record)
	const tx: TxRow = {
		id: record.id,
		entityId: optionalText(record, "entity") ?? PERSONAL_ENTITY_ID,
		date: requiredText(record, "date"),
		memo: optionalText(record, "memo"),
		linkedTo: optionalText(record, "openretire.linked_to"),
		externalRef: optionalText(record, "external_ref"),
		version: stamps.version,
		createdAt: stamps.createdAt,
		updatedAt: stamps.updatedAt,
		correctionKind: correctionOf(record),
		deletedAt: flagStamp(record, "deleted", "openretire.deleted_at"),
	}
	const postings = legsOf(record).map(
		(leg, ordinal): PostingRow => ({
			txId: record.id,
			ordinal,
			accountId: leg.account,
			amount: minorOf(leg.amount, leg.currency),
			currency: leg.currency,
			dimensions: leg.dimensions,
		}),
	)
	return { tx, postings }
}
