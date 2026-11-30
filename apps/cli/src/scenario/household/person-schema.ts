import { DISPLAY_LABEL_MAX, DISPLAY_LABEL_RULE, isDisplayLabel } from "@trajectonomics/core/sim"
import { z } from "zod"
import type { Person } from "./model"
import { gender, work } from "./person-fields"

/** A person as a household document states them (cli ADR-0048). The shape only; `rules.ts` holds the rest. */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const MONTH_HINT = "A month is YYYY-MM: a four-digit year, a dash, then a month from 01 to 12."

/** A YYYY-MM month, whose refusal names the rule at its own path (cli ADR-0048). */
function month(what: string): z.ZodString {
	return z
		.string()
		.refine((text) => MONTH.test(text), {
			error: `${what} must be a month, as YYYY-MM`,
			params: { hint: MONTH_HINT },
		})
		.meta({ pattern: MONTH.source })
}

const personId = z
	.string()
	.min(1)
	.describe("The name this household gives the person, unique within it.")
const born = month("The birth month").describe(
	"The month the person was born, as YYYY-MM. Age N falls on the last day of that month in year born + N.",
)
const lifeExpectancy = z
	.number()
	.int()
	.min(0)
	.describe(
		"The age at which the person's life ends, as a whole number. Required: there is no default.",
	)

const displayLabel = z
	.string()
	.min(1)
	.max(DISPLAY_LABEL_MAX)
	.refine((text) => isDisplayLabel(text), { message: DISPLAY_LABEL_RULE })
	.optional()
	.describe(
		`What a page reads in place of the person's id, such as a name in Thai, written as ${DISPLAY_LABEL_RULE}. It is no key: the id still names the person, and the label may repeat or change (sim ADR 0032, cli ADR 0080).`,
	)
const holder = z.strictObject({
	id: personId,
	displayLabel,
	role: z.literal("holder").describe("The account holder: exactly one per household."),
	born,
	lifeExpectancy,
	gender,
	work,
})
const partner = z.strictObject({
	id: personId,
	displayLabel,
	role: z.literal("partner").describe("A partner: at most one per household."),
	born,
	lifeExpectancy,
	gender,
	work,
	joins: month("The join month")
		.optional()
		.describe(
			"The month the partner joins the plan, as YYYY-MM. Omit it when they are in the plan from the start.",
		),
})
const dependent = z.strictObject({
	id: personId,
	displayLabel,
	role: z.literal("dependent").describe("A dependent: any number per household."),
	relation: z
		.enum(["child", "parent", "other"])
		.describe("How the dependent relates to the holder."),
	born,
	lifeExpectancy,
	gender,
	work,
})

export const person: z.ZodType<Person> = z.discriminatedUnion("role", [holder, partner, dependent])
