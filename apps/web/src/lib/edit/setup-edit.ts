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
	people: z.array(setupPerson).min(1).max(20),
	pot: z.array(setupPot).max(2).optional(),
	incomes: z.array(setupIncome).max(200),
	costs: z.array(setupCost).max(200),
	accountOwners: z.array(setupAccountOwner).max(200),
	stopAge: age.nullable(),
})

/** The body as the rules read it. */
export type SetupBody = z.output<typeof setupShape>

/** One save's answers. Strict: an unknown field is refused. */
export const setupEditSchema = setupShape.superRefine(checkSetup)

/** The body as the builders read it. */
export type SetupEdit = z.output<typeof setupEditSchema>
