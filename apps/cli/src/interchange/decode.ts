import { type AppError, isAppError } from "../errors"
import { holdsTaxLevy } from "../scenario/tax/holds"
import { ACCOUNT_TYPES, contentHash, isAccountType, type RestoreRows } from "../store"
import { DECODERS } from "./fields"
import { FIELDS, type Layout, RECORD_ORDER, type RecordRows, type RecordType } from "./format"
import { exactKeys, invalid } from "./invalid"

export type Decoded = { [T in RecordType]: { type: T; row: RecordRows[T] } }[RecordType]

function recordType(record: Record<string, unknown>, path: string): RecordType | AppError {
	const type = record["record"]
	if (RECORD_ORDER.includes(type as RecordType)) return type as RecordType
	return invalid(`${path}.record`, `must be one of ${RECORD_ORDER.join(", ")}`)
}

/**
 * Checks each field against the layout's declared kind and builds the store row from it. A
 * Scenario record of a layout without the household or tax column restores with it null.
 */
export function decodeRecord(
	record: Record<string, unknown>,
	path: string,
	layout: Layout = FIELDS,
): Decoded | AppError {
	const type = recordType(record, path)
	if (isAppError(type)) return type
	const fields = Object.entries(layout[type])
	const wrongKeys = exactKeys(record, ["record", ...fields.map(([key]) => key)], path)
	if (wrongKeys) return wrongKeys
	const row: Record<string, unknown> = {}
	for (const [key, kind] of fields) {
		const value = DECODERS[kind](record[key], `${path}.${key}`, record)
		if (isAppError(value)) return value
		row[key] = value
	}
	if (type === "scenario") {
		const refused = scenarioSiblings(row, path)
		if (refused !== null) return refused
	}
	// A layout before schema 7 has no tombstone, so its transactions restore live (cli ADR-0095 §7).
	if (type === "tx" && !("deletedAt" in row)) row["deletedAt"] = null
	return { type, row } as Decoded
}

/**
 * Fills the household, tax and notes a layout without the column leaves out with null, and the main plan with false, and refuses a tax
 * profile beside a document that holds no Levy: a profile describes a Levy, so it cannot be kept
 * without one (cli ADR-0066).
 */
function scenarioSiblings(row: Record<string, unknown>, path: string): AppError | null {
	if (!("household" in row)) row["household"] = null
	if (!("tax" in row)) row["tax"] = null
	if (!("notes" in row)) row["notes"] = null
	if (!("main" in row)) row["main"] = false
	if (!("unstated" in row)) row["unstated"] = null
	if (row["main"] === true && row["deletedAt"] !== null) {
		return invalid(`${path}.main`, "must be false: a deleted scenario is not the main plan")
	}
	if (row["tax"] === null) return null
	let document: unknown
	try {
		document = JSON.parse(String(row["document"]))
	} catch {
		return null
	}
	if (holdsTaxLevy(document)) return null
	return invalid(`${path}.tax`, "must be null: the scenario's document holds no tax Levy")
}

/** The personal entity owns every record, and no name is empty. */
function identityProblem(decoded: Decoded, entityId: string, path: string): AppError | null {
	const { type, row } = decoded
	if (type === "entity" && row.id !== entityId) {
		return invalid(`${path}.id`, `must be the personal entity ${entityId}`)
	}
	if ("entityId" in row && row.entityId !== entityId) {
		return invalid(`${path}.entityId`, `must be the personal entity ${entityId}`)
	}
	if ("name" in row && row.name === "") return invalid(`${path}.name`, "must not be empty")
	return null
}

/** A linked row must say what it is; otherwise a reversal could be read as a replacement. */
function correctionKindProblem(decoded: Decoded, path: string): AppError | null {
	if (decoded.type !== "tx") return null
	const { linkedTo, correctionKind } = decoded.row
	if ((linkedTo === null) === (correctionKind === null)) return null
	const reason = "must be set exactly when linkedTo is, and null otherwise"
	return invalid(`${path}.correctionKind`, reason)
}

/**
 * Cross-field rules: the personal entity, a name that is not empty, a known account type, a
 * correction's kind, and a hash that matches the document.
 */
export function checkRecord(decoded: Decoded, entityId: string, path: string): AppError | null {
	const { type, row } = decoded
	const identity = identityProblem(decoded, entityId, path)
	if (identity) return identity
	if (type === "account" && !isAccountType(row.type)) {
		return invalid(`${path}.type`, `must be one of ${ACCOUNT_TYPES.join(", ")}`)
	}
	const kind = correctionKindProblem(decoded, path)
	if (kind) return kind
	if (type === "scenario" && row.contentHash !== contentHash(row.document)) {
		const details = { expected: contentHash(row.document), actual: row.contentHash }
		return invalid(`${path}.contentHash`, "does not match the canonical document", details)
	}
	return null
}

/** A record's identity within its type, and the field that holds it. */
export function identityOf(decoded: Decoded): { key: string; field: string } {
	if (decoded.type === "posting") {
		return { key: `posting\u0000${decoded.row.txId}\u0000${decoded.row.ordinal}`, field: "ordinal" }
	}
	return { key: `${decoded.type}\u0000${decoded.row.id}`, field: "id" }
}

/** The dump's row set, still being filled; each array is mutable while the file is read. */
export function emptyRows(): RestoreRows {
	return { entity: [], account: [], tx: [], posting: [], scenario: [] }
}

export function addRow(rows: RestoreRows, decoded: Decoded): void {
	;(rows[decoded.type] as RecordRows[RecordType][]).push(decoded.row)
}
