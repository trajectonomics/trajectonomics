/**
 * The `save-setup` answers: the six setup steps in one body, strict, so the page and the server agree on every field
 * (design C and E). `setup-document.ts` and `setup-household.ts` build the plan and its household from it, and the page
 * maps a refusal back to its row through the ids here. Pure.
 */
import { z } from "zod"
import { dateString } from "../contract"
import { contentHash, householdHash, planName } from "./fields"
import {
	age,
	setupAccountOwner,
	setupCost,
	setupIncome,
	setupPerson,
	setupPot,
} from "./setup-fields"
import { checkSetup } from "./setup-rules"
import { checkTax } from "./setup-tax-rules"
import { taxFlags } from "./tax-flags"
import { taxLabels } from "./tax-labels"

/** One Return's claims: the profile's flags without the filing status, as the decimal strings the page holds. */
const taxClaims = taxFlags.omit({ filingStatus: true })

/** The tax section (design H §4): the filing choice, one label per income Flow, and one claim set per Return. */
const taxSection = z.strictObject({
	filing: z.enum(["separate", "joint"]),
	labels: taxLabels,
	returns: z.array(z.strictObject({ person: z.string().min(1), claims: taxClaims })),
})

/** The body, before the rules its shape cannot state. */
const setupShape = z.strictObject({
	kind: z.literal("save-setup"),
	plan: planName,
	asOf: dateString,
	expect: z.strictObject({
		contentHash: contentHash.nullable(),
		householdHash: householdHash.nullable(),
	}),
	married: z.literal(true).optional(),
	tax: taxSection.nullable(),
	people: z.array(setupPerson).min(1).max(20),
	pot: z.array(setupPot).max(2).optional(),
	incomes: z.array(setupIncome).max(200),
	costs: z.array(setupCost).max(200),
	accountOwners: z.array(setupAccountOwner).max(200),
	stopAge: age.nullable(),
})

/** The body as the rules read it. */
export type SetupBody = z.output<typeof setupShape>

/** The tax section as the builders read it. */
export type SetupTax = z.output<typeof taxSection>

/** One save's answers. Strict: an unknown field is refused. */
export const setupEditSchema = setupShape.superRefine((body, ctx) => {
	checkTax(body, ctx)
	checkSetup(body, ctx)
})

/** The body as the builders read it. */
export type SetupEdit = z.output<typeof setupEditSchema>
