import type { ScenarioRow, TxRow } from "../store"
import type { Fields } from "./format"

/** The bookkeeping columns every versioned row carries (ADR-0017). */
export const SYNC = { version: "int", createdAt: "time", updatedAt: "time" } as const

/** A Scenario record's fields, which each layout below narrows to the columns it had. */
export type ScenarioFields = Fields<ScenarioRow>

/** A transaction's columns before the tombstone (schema versions 2 to 6). */
export const TX_V6: Omit<Fields<TxRow>, "deletedAt"> = {
	id: "text",
	entityId: "text",
	date: "text",
	memo: "text?",
	linkedTo: "text?",
	externalRef: "text?",
	...SYNC,
	correctionKind: "correction",
}

/** A transaction's columns with the tombstone after the correction kind (schema version 7). */
export const TX_V7: Fields<TxRow> = { ...TX_V6, deletedAt: "time?" }

/** A Scenario's columns before the household (schema version 2). */
export const SCENARIO_V2: Omit<
	ScenarioFields,
	"household" | "tax" | "notes" | "main" | "unstated"
> = {
	id: "text",
	entityId: "text",
	name: "text",
	document: "document",
	contentHash: "text",
	forkedFrom: "text?",
	...SYNC,
	deletedAt: "time?",
}

/** A Scenario's columns with the household and before the tax profile (schema version 3). */
export const SCENARIO_V3: Omit<ScenarioFields, "tax" | "notes" | "main" | "unstated"> = {
	...SCENARIO_V2,
	household: "household?",
}

/** A Scenario's columns with the tax profile beside the household (schema version 4). */
export const SCENARIO_V4: Omit<ScenarioFields, "notes" | "main" | "unstated"> = {
	...SCENARIO_V3,
	tax: "tax?",
}

/** A Scenario's columns with the notes and the main-plan flag after the tax profile (schema version 5). */
export const SCENARIO_V5: Omit<ScenarioFields, "unstated"> = {
	...SCENARIO_V4,
	notes: "notes?",
	main: "flag",
}

/** A Scenario's columns with the paths `traj` wrote after the main-plan flag (schema version 6). */
export const SCENARIO_V6: ScenarioFields = { ...SCENARIO_V5, unstated: "unstated?" }
