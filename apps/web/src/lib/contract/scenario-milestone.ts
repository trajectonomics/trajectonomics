import { z } from "zod"
import { dateString } from "./date"
import { money } from "./money"

/**
 * One Criterion of a Milestone in the decimal form `traj scenario apply --decimal` reads: `kind` decides the other keys,
 * a key another kind uses is refused, and every amount is the CLI's decimal string (cli ADR 0064). The five named
 * metrics are the closed vocabulary the Metric checklist branches on; an `accounts` sum and a spending window are the
 * two object forms.
 */
const namedMetric = z.enum([
	"netWorth",
	"accessibleNetWorth",
	"allAssets",
	"unlockedAssets",
	"liabilities",
])
export const scenarioMetric = z.union([
	namedMetric,
	z.strictObject({ accounts: z.array(z.string().min(1)) }),
	z.strictObject({ expenses: z.enum(["next12Months", "trailing12Months"]) }),
])
export type ScenarioMetric = z.infer<typeof scenarioMetric>

/** Whether a Criterion compares a figure: `atLeast` holds at or above, `atMost` at or below (sim ADR 0012). */
const comparison = z.enum(["atLeast", "atMost"])

/** Whether money is compared as stated or deflated to the plan's start: each year's money, or today's. */
const terms = z.enum(["nominal", "real"])

const dateCriterion = z.strictObject({
	id: z.string().min(1),
	kind: z.literal("date"),
	// It holds from this date onward, in the Gregorian calendar the CLI prints.
	on: dateString,
})

const milestoneCriterion = z.strictObject({
	id: z.string().min(1),
	kind: z.literal("milestone"),
	// The id of the Milestone whose fire date this counts from.
	milestone: z.string().min(1),
	// Whole calendar months after it fired; negative counts before it.
	months: z.number().int(),
})

const metricCriterion = z.strictObject({
	id: z.string().min(1),
	kind: z.literal("metric"),
	metric: scenarioMetric,
	op: comparison,
	amount: money,
	terms,
})

const multipleCriterion = z.strictObject({
	id: z.string().min(1),
	kind: z.literal("multiple"),
	metric: scenarioMetric,
	op: comparison,
	// The figure multiplied by `num / den` before the comparison.
	base: scenarioMetric,
	num: z.number().int().min(1),
	den: z.number().int().min(1),
	terms,
})

/** One Criterion of a Milestone, discriminated by its `kind` (sim ADR 0012). */
export const scenarioCriterion = z.discriminatedUnion("kind", [
	dateCriterion,
	milestoneCriterion,
	metricCriterion,
	multipleCriterion,
])
export type ScenarioCriterion = z.infer<typeof scenarioCriterion>

/**
 * One Milestone as `traj scenario apply --decimal` reads it: the id a Flow's `startAt` or `endAt` names, the name a
 * person reads, `combine`, and one or more Criteria. The document's own `milestones` stay `unknown[]` entries, so an
 * entry the form does not edit serializes exactly as it was read.
 */
export const scenarioMilestone = z.strictObject({
	id: z.string().min(1),
	// What a person reads in place of the id (sim ADR 0032): 1 to 80 code points with no surrounding whitespace.
	displayLabel: z.string().min(1).max(80).optional(),
	combine: z.enum(["all", "any"]),
	criteria: z.array(scenarioCriterion).min(1),
})
export type ScenarioMilestone = z.infer<typeof scenarioMilestone>
