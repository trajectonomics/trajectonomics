import { z } from "zod"
import type { Pot } from "./model"

/**
 * The optional `pot` of a version 3 household (cli ADR-0089): one monthly amount per adult, kept
 * for presentation only. The shape is checked here; `v3-rules.ts` checks the adult, the repeat and
 * the amount's value.
 */
export const pot: z.ZodType<Pot[]> = z
	.array(
		z.strictObject({
			person: z
				.string()
				.min(1)
				.describe(
					"The id of the holder or the partner the amount belongs to; a dependent has none.",
				),
			amount: z
				.string()
				.describe(
					"The monthly amount as a decimal string of the plan's currency, zero or more, such as 15000.00.",
				),
			frequency: z.literal("monthly").describe("How often the amount is paid: only monthly."),
		}),
	)
	.describe(
		"One entry per adult, each stating what they put into the household's one pot each month. The plan counts the household as one pot, so no engine reads it (cli ADR-0089).",
	)
