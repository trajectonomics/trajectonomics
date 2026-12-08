import type { JsonObject, JsonValue } from "@trajectonomics/sync-core"
import type { AccountRow, EntityRow, PostingRow, ScenarioRow, TxRow } from "../../store/rows"

// The four record types a ledger row maps to (cli ADR-0095 §4). Any other type is never written.
export const ENTITY = "ledger.entity"
export const ACCOUNT = "ledger.account"
export const TRANSACTION = "ledger.transaction"
export const SCENARIO = "openretire.scenario"

export type SyncType = typeof ENTITY | typeof ACCOUNT | typeof TRANSACTION | typeof SCENARIO

export function isSyncType(type: string): type is SyncType {
	return type === ENTITY || type === ACCOUNT || type === TRANSACTION || type === SCENARIO
}

/** The key a record is found by: its type and its id, as text that cannot collide. */
export function keyOf(type: string, id: string): string {
	return JSON.stringify([type, id])
}

/** One row's mapped values, and the time its last change was made, in ms (ADR-0095 §5). */
export type LocalRecord = { type: SyncType; id: string; values: JsonObject; updatedAtMs: number }

/** One transaction's row and its postings in ordinal order. */
export type TxParts = { tx: TxRow; postings: PostingRow[] }

/** The row each record type becomes: a transaction is its row and its postings. */
export type RowFor = {
	[ENTITY]: EntityRow
	[ACCOUNT]: AccountRow
	[TRANSACTION]: TxParts
	[SCENARIO]: ScenarioRow
}

/** A leg's fields as the record states them, with its money still as decimal text. */
export type LegFields = {
	account: string
	amount: string
	currency: string
	dimensions: Readonly<Record<string, string>> | null
}

export function isObject(value: JsonValue | undefined): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}
