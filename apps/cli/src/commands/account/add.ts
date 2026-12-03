import { z } from "zod"
import { ADD_ERROR_CODES } from "../../account/add/codes"
import {
	accountAddDocument,
	accountAddTemplate,
	TEMPLATE_DESCRIPTION,
} from "../../account/add/document"
import { addMany, missingFlag, templateRefusal } from "../../account/add/run"
import { accountsResult } from "../../account/add/schema"
import { accountType, checkName, taken } from "../../account/add/validate"
import { view, writtenAccount } from "../../account/view"
import type { Leaf } from "../../command"
import { defineCommand, ok } from "../../command"
import { isAppError } from "../../errors"
import { PROGRAM_NAME } from "../../program-name"
import { resolveParent } from "../../store/parent"
import { withStore } from "../../with-store"

const flagResult = z.strictObject({
	dryRun: z.boolean().describe("True when the write was rolled back."),
	account: writtenAccount,
})

export const add: Leaf = defineCommand({
	name: "add",
	summary: "Create an account in the chart",
	description:
		"Two forms. NAME --type --currency creates one account. --file reads a JSON document of accounts, each with an optional first value, and writes every account and value in one transaction, or none. --template prints a document to start from. A value follows `account value`: it is what the account is worth on --date, a debt is stated as the amount still owed, and the difference is posted against the named equity or income account.",
	positionals: ["name"],
	input: z.strictObject({
		name: z
			.string()
			.min(1)
			.optional()
			.describe("The account's name; exact, case-sensitive and not shaped like a UUID."),
		type: accountType.optional().describe("The kind of account."),
		currency: z.string().optional().describe("ISO 4217 currency; v1 supports THB only."),
		parent: z.string().optional().describe("The parent account's name or id."),
		file: z
			.string()
			.min(1)
			.optional()
			.describe(
				`A JSON document of accounts, or - for stdin; its schema is \`${PROGRAM_NAME} schema account add\`, and --template prints one.`,
			),
		template: z.boolean().optional().describe(TEMPLATE_DESCRIPTION),
		dryRun: z.boolean().optional().describe("Report the row and roll the write back."),
	}),
	document: {
		flag: "file",
		schema: accountAddDocument,
		allowed: ["dryRun"],
		hint: `Run "${PROGRAM_NAME} account add --template" to print a document, or "${PROGRAM_NAME} account add <name> --type <type> --currency <currency>" to create one account.`,
	},
	output: z.union([z.string(), flagResult, accountsResult]),
	examples: [
		{
			command: `${PROGRAM_NAME} account add Cash --type asset --currency THB`,
			description: "Create a top-level cash account.",
		},
		{
			command: `${PROGRAM_NAME} account add Savings --type asset --currency THB --parent Bank`,
			description: "Nest it under a parent account.",
		},
		{
			command: `${PROGRAM_NAME} account add --file accounts.json --dry-run`,
			description: "Preview a document of accounts and first values without writing anything.",
		},
		{
			command: `${PROGRAM_NAME} account add --template`,
			description: "Print a document of accounts to start from.",
		},
	],
	errorCodes: ADD_ERROR_CODES,
	run: (input, document, ctx) => {
		if (input.template === true) return templateRefusal(input) ?? ok(accountAddTemplate)
		if (input.file !== undefined) return addMany(ctx, input.file, document, input.dryRun === true)
		const wrong = missingFlag(input)
		if (wrong !== undefined) return wrong
		const name = input.name!
		const badName = checkName(name)
		if (badName !== undefined) return badName
		return withStore(ctx, (store) => {
			const parent = resolveParent(input.parent, (ref) => store.getAccount(ref))
			if (isAppError(parent)) return parent
			const dryRun = input.dryRun === true
			const outcome = store.createAccount(
				{
					name,
					type: input.type!,
					currency: input.currency!,
					...(parent === undefined ? {} : { parentId: parent }),
				},
				{ dryRun },
			)
			if (isAppError(outcome)) return outcome
			if (outcome.status === "name_taken") return taken(outcome.account)
			const account = view(outcome.account)
			return ok({ dryRun, account: { ...account, id: dryRun ? null : account.id } })
		})
	},
})
