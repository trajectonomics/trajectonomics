import type { Context, Result } from "../../command"
import { ok } from "../../command"
import { checkedDate } from "../../date"
import { type AppError, fail, isAppError } from "../../errors"
import { withStore } from "../../with-store"
import type { AccountAddDocument } from "./document"
import { type PlanValue, planOf } from "./plan"
import type { AccountsResult } from "./schema"
import { at, rowPath } from "./shared"
import { checkName } from "./validate"
import { viewAccounts } from "./view"

/** The date and against a document needs only when a row states a value; no clock is read. */
function checkedContext(document: AccountAddDocument): AppError | undefined {
	if (!document.accounts.some((row) => row.value !== undefined)) return undefined
	if (document.date === undefined) {
		return fail("invalid_input", {
			path: "document.date",
			message: "date: state the date the values are for, as YYYY-MM-DD; traj reads no clock",
		})
	}
	if (document.against === undefined) {
		return fail("invalid_input", {
			path: "document.against",
			message: "against: name the income or equity account that takes each difference",
		})
	}
	const date = checkedDate(document.date, "document.date")
	return isAppError(date) ? date : undefined
}

/** `traj account add --file`: every account and first value in one all-or-nothing write. */
export function addMany(
	ctx: Context,
	file: string,
	document: AccountAddDocument,
	dryRun: boolean,
): Result<AccountsResult> | AppError {
	const wrong = checkedContext(document)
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
		["name", "name the account to create, as an exact, case-sensitive word"],
		["type", "state its type, one of asset, liability, equity, income or expense"],
		["currency", "state its ISO 4217 currency, such as THB"],
	] as const
	for (const [field, sentence] of required) {
		if (input[field] !== undefined) continue
		return fail("invalid_input", { path: field, message: `${field}: ${sentence}` })
	}
	return undefined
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
