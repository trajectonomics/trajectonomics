import type { Fields, Layout, RecordRows, RecordType } from "./format"
import {
	SCENARIO_V2,
	SCENARIO_V3,
	SCENARIO_V4,
	SCENARIO_V5,
	SCENARIO_V6,
	SYNC,
	TX_V6,
	TX_V7,
} from "./layout-parts"

/**
 * The writer's declared key order for each record, after its leading `"record"` key. The reader
 * accepts exactly these keys in exactly this order.
 */
export const FIELDS: { readonly [T in RecordType]: Fields<RecordRows[T]> } = {
	entity: { id: "text", name: "text", ...SYNC, deletedAt: "time?" },
	account: {
		id: "text",
		entityId: "text",
		name: "text",
		type: "text",
		currency: "text",
		parentId: "text?",
		archivedAt: "time?",
		...SYNC,
		deletedAt: "time?",
	},
	tx: TX_V7,
	posting: {
		txId: "text",
		ordinal: "int",
		accountId: "text",
		amount: "amount",
		currency: "text",
		dimensions: "dimensions",
	},
	scenario: SCENARIO_V6,
}

/**
 * The record layouts this build reads, by the schema version a header states. Schema 2 predates
 * the household column and schema 3 the tax column, so their Scenario records have none and restore
 * with it null, and schema 4 the notes and the main plan, so its records restore with no notes and
 * no main plan (cli ADR-0048, ADR-0066, ADR-0071). Schema 7 adds a transaction's tombstone, so a
 * record of an older layout restores live (cli ADR-0095 §7).
 * Schema 8 adds only the sync tables, which an export never carries, so its records have schema 7's layout.
 * Schema 9 adds only the `sync_join` table, which an export never carries, so its records have that layout too.
 * Any other version is refused: a restore never guesses a layout. No export ever carried schema
 * version 1: opening a ledger migrates it to head first, so there is no layout 1.
 */
export const READABLE_LAYOUTS: Readonly<Record<number, Layout>> = {
	2: { ...FIELDS, tx: TX_V6, scenario: SCENARIO_V2 },
	3: { ...FIELDS, tx: TX_V6, scenario: SCENARIO_V3 },
	4: { ...FIELDS, tx: TX_V6, scenario: SCENARIO_V4 },
	5: { ...FIELDS, tx: TX_V6, scenario: SCENARIO_V5 },
	6: { ...FIELDS, tx: TX_V6 },
	7: FIELDS,
	8: FIELDS,
	9: FIELDS,
}
