/**
 * What a refused Have & owe save shows: an `add-accounts` path names the new row it refused, a `save-setup` path names
 * the Account it owns, and a refusal no drawn row names sits above Next. Pure.
 */
import type { ErrorBody } from "../../contract"
import type { SetupBody } from "../../edit/setup-edit"
import type { SetupRefusal } from "../../edit/setup-refusal"
import type { HaveAnswers, HaveRow } from "./have"
import { prependsOpening, rowsToSend } from "./have-body"
import { ADDED_ROW, refusalWords } from "./refusal"
import { START_WORDS as W } from "./words"

const ROW = /^(?:document\.)?accounts\.(\d+)(?:\.|$)/
const FIELD = /\.(name|value)$/

/** The field an added row's path names, or null. */
function fieldOf(path: string | undefined): "name" | "value" | null {
	const found = path === undefined ? null : FIELD.exec(path)
	return found === null ? null : (found[1] as "name" | "value")
}

/**
 * The new row an `add-accounts` path names. The document prepends its Opening balances row exactly when a sent row
 * states a value, so the offset is read from the same condition the body uses.
 */
export function addedRowOf(path: string | undefined, rows: readonly HaveRow[]): HaveRow | null {
	const found = path === undefined ? null : ROW.exec(path)
	if (found === null) return null
	const base = prependsOpening(rows) ? ADDED_ROW : 0
	const index = Number(found[1]) - base
	return index < 0 ? null : (rowsToSend(rows)[index] ?? null)
}

/** The refusal of an `add-accounts`: the CLI's words, on the row and field its path names or above the primary. */
export function haveAddRefusal(
	failure: ErrorBody | null,
	fallback: string | null,
	rows: readonly HaveRow[],
): SetupRefusal {
	const marked = failure?.code === "database_busy" ? null : addedRowOf(failure?.path, rows)
	return {
		row: marked?.key ?? null,
		field: marked === null ? null : fieldOf(failure?.path),
		...refusalWords(failure, fallback),
	}
}

/** The first rule a locally checked `save-setup` body breaks, with the Account its path names. */
export function haveProblemOf(
	error: { readonly issues: readonly { path: readonly PropertyKey[]; message: string }[] },
	body: SetupBody,
): SetupRefusal {
	const issue = error.issues[0]
	const path = issue?.path ?? []
	const row =
		path[0] === "accountOwners" ? (body.accountOwners[Number(path[1])]?.account ?? null) : null
	return { row, field: null, message: issue?.message ?? W.nothingSaved, hint: null, fromCli: false }
}

/** The rows the form draws: a listed Account's id, or a new row's key. */
function drawnRows(answers: HaveAnswers): ReadonlySet<string> {
	return new Set([...answers.listed.map((row) => row.id), ...answers.rows.map((row) => row.key)])
}

/** A refusal the page draws on no row, which it shows above Next. */
export function refusalAboveOf(
	refusal: SetupRefusal | null,
	answers: HaveAnswers,
): SetupRefusal | null {
	if (refusal === null) return null
	return refusal.row !== null && drawnRows(answers).has(refusal.row) ? null : refusal
}
