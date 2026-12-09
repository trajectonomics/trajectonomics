import { z } from "zod"
import type { PlanView, SharedRow } from "../driver/shared-list"
import type { SpaceSummariesResult } from "../driver/space-summaries"
import { idSchema } from "./sharing"

/** `sync space summaries`: the summaries now on, in `SUMMARY_TYPES` order, and the tombstones written. */
export const spaceSummariesOutput: z.ZodType<SpaceSummariesResult> = z.strictObject({
	spaceId: idSchema,
	summaries: z
		.array(z.enum(["openjot.month-summary", "openretire.plan-summary"]))
		.describe("The summary types now switched on, in SUMMARY_TYPES order."),
	deleted: z
		.number()
		.int()
		.describe(
			"How many of the space's summary records this run tombstoned, for types switched off.",
		),
})

const planSchema: z.ZodType<PlanView> = z.strictObject({
	as_of: z.string().describe("The date the net worth is stated at, as YYYY-MM-DD."),
	currency: z.string().describe("The net worth's currency."),
	net_worth: z.string().describe("The net worth, as an amount in its currency."),
	stop_work: z
		.string()
		.optional()
		.describe("The plan's stop-work date, when the record carries one."),
	safety_net_months: z
		.string()
		.optional()
		.describe("The plan's safety-net months, when the record carries one."),
})

const monthSchema = z.strictObject({
	month: z.string().describe("The month, as YYYY-MM."),
	currency: z.string().describe("The month's currency."),
	income: z.string().describe("The month's income, as an amount in its currency."),
	spending: z.string().describe("The month's spending, as an amount in its currency."),
	categories: z
		.array(z.tuple([z.string(), z.string()]))
		.describe("The month's largest categories, largest first, as [name, amount] pairs."),
})

/** `sync shared`: every summary space shared with this account, and what each holds. */
export const sharedOutput: z.ZodType<{ readonly shared: readonly SharedRow[] }> = z.strictObject({
	shared: z.array(
		z.strictObject({
			spaceId: idSchema,
			name: z.string().nullable().describe("The space's name, or null when it has none readable."),
			owner: z.strictObject({
				accountId: z.string(),
				name: z
					.string()
					.nullable()
					.describe("The owner's name, or null when their card gives none."),
			}),
			role: z.string().describe("This account's role in the space."),
			plan: planSchema
				.nullable()
				.describe("The space's plan summary, or null when it holds none valid."),
			months: z.array(monthSchema).describe("The space's month summaries, newest first."),
			invalid: z
				.number()
				.int()
				.describe("How many of the space's summary records failed validation and were not shown."),
		}),
	),
})
