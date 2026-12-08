import type { AccountRow, EntityRow, PostingRow, ScenarioRow, TxRow } from "../store"

export { FIELDS, READABLE_LAYOUTS } from "./layouts"

/** Bumped when an existing field changes meaning; adding a field keeps it (ADR-0017). */
export const FORMAT_VERSION = 1

/**
 * How a field is written and read back. `time` is `YYYY-MM-DDTHH:MM:SS.sssZ`; `amount` is an
 * ADR-0009 decimal string in the record's `currency`; `dimensions` is an object of strings or
 * `null`, never `{}`; `document` is a JSON object written as its RFC 8785 canonical text;
 * `correction` is `reversal`, `replacement` or `null`; `household?` is a household document, which
 * is `null` when none is set (cli ADR-0048); `tax?` is a tax profile, which is `null` when none is
 * stored (cli ADR-0066); `notes?` is a plan's notes, which is `null` when it has none, and `flag` is
 * a JSON boolean (cli ADR-0071).
 */
export type FieldKind =
	| "text"
	| "text?"
	| "time"
	| "time?"
	| "int"
	| "amount"
	| "dimensions"
	| "document"
	| "household?"
	| "tax?"
	| "notes?"
	| "unstated?"
	| "flag"
	| "correction"

export type Fields<Row> = { readonly [K in keyof Row]-?: FieldKind }

/** The fields a record type declares, by name, in the writer's order. */
export type Layout = Readonly<Record<RecordType, Readonly<Record<string, FieldKind>>>>

/** One record type per table, keyed like the store's rows. */
export type RecordRows = {
	entity: EntityRow
	account: AccountRow
	tx: TxRow
	posting: PostingRow
	scenario: ScenarioRow
}
export type RecordType = keyof RecordRows

/** The fixed order record types appear in after the header. */
export const RECORD_ORDER: readonly RecordType[] = [
	"entity",
	"account",
	"tx",
	"posting",
	"scenario",
]
