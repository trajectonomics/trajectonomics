import { describe, expect, it } from "bun:test"
import { type ScenarioMilestone, scenarioMilestone } from "./scenario-milestone"

/*
 * The Milestone in the decimal form `openretire scenario apply --decimal` reads: one Criterion of each kind, the metric in
 * each of its three forms, and the keys a kind does not own refused (sim ADR 0012, cli ADR 0064).
 */

const MILESTONE = {
	id: "retire",
	displayLabel: "Retire",
	combine: "any",
	criteria: [
		{ id: "age", kind: "date", on: "2045-01-01" },
		{ id: "after", kind: "milestone", milestone: "stop-work", months: -6 },
		{
			id: "wealth",
			kind: "metric",
			metric: { accounts: ["cash", "home"] },
			op: "atLeast",
			amount: "10000000.00",
			terms: "real",
		},
		{
			id: "multiple",
			kind: "multiple",
			metric: { expenses: "trailing12Months" },
			op: "atMost",
			base: "accessibleNetWorth",
			num: 25,
			den: 1,
			terms: "nominal",
		},
	],
} satisfies ScenarioMilestone

describe("the Milestone contract", () => {
	it("decodes a Criterion of each kind and keeps every key as the CLI wrote it", () => {
		expect(scenarioMilestone.parse(MILESTONE) as unknown).toEqual(MILESTONE)
	})

	it("decodes the five named metrics, an accounts sum and a spending window", () => {
		for (const metric of [
			"netWorth",
			"accessibleNetWorth",
			"allAssets",
			"unlockedAssets",
			"liabilities",
			{ accounts: ["cash"] },
			{ expenses: "next12Months" },
		]) {
			const criterion = {
				id: "one",
				kind: "metric",
				metric,
				op: "atLeast",
				amount: "1.00",
				terms: "real",
			}
			expect(scenarioMilestone.safeParse({ ...MILESTONE, criteria: [criterion] }).success).toBe(
				true,
			)
		}
	})

	it("refuses a key another kind owns, a missing key, and an unknown word", () => {
		const { displayLabel: _label, ...withoutLabel } = MILESTONE
		expect(scenarioMilestone.safeParse(withoutLabel).success).toBe(true)
		expect(scenarioMilestone.safeParse({ ...MILESTONE, combine: "some" }).success).toBe(false)
		expect(scenarioMilestone.safeParse({ ...MILESTONE, criteria: [] }).success).toBe(false)
		const date = MILESTONE.criteria[0] as Record<string, unknown>
		expect(
			scenarioMilestone.safeParse({ ...MILESTONE, criteria: [{ ...date, months: 1 }] }).success,
		).toBe(false)
		expect(
			scenarioMilestone.safeParse({
				...MILESTONE,
				criteria: [{ ...date, metric: { accounts: ["cash"], expenses: "next12Months" } }],
			}).success,
		).toBe(false)
	})
})
