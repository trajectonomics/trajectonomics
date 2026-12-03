import type { Context, Result } from "../../command"
import { ok } from "../../command"
import { checkedDate } from "../../date"
import { type AppError, fail, isAppError } from "../../errors"
import type { Row } from "../../invalid"
import { PROGRAM_NAME } from "../../program-name"
import { SENTENCES } from "../../sentences"
import { at } from "../../store/account-batch"
import { withStore } from "../../with-store"
import type { AccountAddDocument } from "./document"
import { type PlanValue, planOf } from "./plan"
import type { AccountsResult } from "./schema"
import { rowPath } from "./shared"
import { checkName, repeatedName } from "./validate"
import { viewAccounts } from "./view"

/** The date and against a document needs only when a row states a value; no clock is read. */
function checkedContext(document: AccountAddDocument): AppError | undefined {
	const stated =
		document.date === undefined ? undefined : checkedDate(document.date, "document.date")
	if (isAppError(stated)) return stated
	if (!document.accounts.some((row) => row.value !== undefined)) return undefined
	if (document.date === undefined) {
		return fail("invalid_input", {
			path: "document.date",
			message: `date: state the date the values are for, as YYYY-MM-DD; ${PROGRAM_NAME} reads no clock`,
		})
	}
	if (document.against === undefined) {
		return fail("invalid_input", {
			path: "document.against",
			message: "against: name the income or equity account that takes each difference",
		})
	}
	return undefined
}

/** `traj account add --file`: every account and first value in one all-or-nothing write. */
export function addMany(
	ctx: Context,
	file: string,
	document: AccountAddDocument,
	dryRun: boolean,
): Result<AccountsResult> | AppError {
	const wrong = checkedContext(document) ?? repeatedName(document)
	if (wrong !== undefined) return wrong
	for (const [index, row] of document.accounts.entries()) {
		const bad = checkName(row.name)
		if (bad !== undefined) return at(bad, rowPath(index, "name"))
	}
	return withStore(ctx, (store) => {
		const inputs = document.accounts.map((row) => ({
			name: row.name,
			type: row.type,
			currency: row.currency,
			...(row.parent === undefined ? {} : { parent: row.parent }),
		}))
		const outcome = store.createAccountsWithValues<PlanValue>(inputs, rowPath, planOf(document), {
			dryRun,
		})
		return isAppError(outcome) ? outcome : ok(viewAccounts(outcome, document, file, dryRun))
	})
}

/** The flag form needs all three; neither `--file` nor `--template` takes them. */
export function missingFlag(input: {
	name?: string | undefined
	type?: string | undefined
	currency?: string | undefined
}): AppError | undefined {
	const required = [
		{ field: "name", sentence: SENTENCES.requiredArgument },
		{ field: "type", sentence: SENTENCES.requiredFlag },
		{ field: "currency", sentence: SENTENCES.requiredFlag },
	] as const
	const rows: Row[] = []
	for (const { field, sentence } of required) {
		if (input[field] !== undefined) continue
		rows.push({ path: field, message: sentence })
	}
	const first = rows[0]
	return first === undefined ? undefined : fail("invalid_input", { ...first, details: rows })
}

type TemplateFlags = {
	name?: string | undefined
	type?: string | undefined
	currency?: string | undefined
	parent?: string | undefined
	file?: string | undefined
	dryRun?: boolean | undefined
}

/** `--template` prints a document and writes nothing, so it takes none of the other flags. */
export function templateRefusal(input: TemplateFlags): AppError | undefined {
	for (const field of ["name", "type", "currency", "parent", "file"] as const) {
		if (input[field] === undefined) continue
		const flag = field === "file" ? "--file" : field
		return fail("invalid_input", { path: field, message: `${field}: --template takes no ${flag}` })
	}
	if (input.dryRun === true) {
		return fail("invalid_input", {
			path: "dryRun",
			message: "dryRun: --template takes no --dry-run",
		})
	}
	return undefined
}
