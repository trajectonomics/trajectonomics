import { describe, expect, test } from "bun:test"
import { buildMilestone } from "./build"
import { emptyCriterion, emptyDraft, type MilestoneDraft } from "./draft"
import { CONTEXT } from "./plans.test-support"

/** A draft with one condition of a kind, and a name. */
function one(
	kind: string,
	fields: Partial<ReturnType<typeof emptyCriterion>> = {},
): MilestoneDraft {
	return { ...emptyDraft(), name: "Ready", criteria: [{ ...emptyCriterion(), kind, ...fields }] }
}

describe("the problems the form shows", () => {
	test("a new Milestone with no name and an unchosen condition sends nothing", () => {
		expect(buildMilestone(emptyDraft(), CONTEXT)).toEqual({
			ok: false,
			problems: {
				name: "Enter a name for the Milestone.",
				"criteria.0.kind": "Choose what the condition waits for.",
			},
		})
	})

	test("each kind's unchosen fields are problems at their own field", () => {
		const found = (draft: MilestoneDraft) => {
			const result = buildMilestone(draft, CONTEXT)
			return result.ok ? [] : Object.keys(result.problems)
		}
		expect(found(one("date"))).toEqual(["criteria.0.date"])
		expect(found(one("age"))).toEqual(["criteria.0.person", "criteria.0.age"])
		expect(found(one("after"))).toEqual([
			"criteria.0.milestone",
			"criteria.0.direction",
			"criteria.0.months",
		])
		expect(found(one("amount"))).toEqual([
			"criteria.0.figure",
			"criteria.0.comparison",
			"criteria.0.terms",
			"criteria.0.amount",
		])
		expect(found(one("multiple"))).toEqual([
			"criteria.0.figure",
			"criteria.0.comparison",
			"criteria.0.terms",
			"criteria.0.times",
			"criteria.0.base",
		])
	})

	test("the Accounts checklist needs an Account, for the figure and for the other figure", () => {
		const draft = one("multiple", {
			figure: "accounts",
			comparison: "atLeast",
			base: "accounts",
			times: "1",
			terms: "real",
		})
		expect(buildMilestone(draft, CONTEXT)).toMatchObject({
			ok: false,
			problems: {
				"criteria.0.accounts": "Choose at least one Account.",
				"criteria.0.baseAccounts": "Choose at least one Account for the other figure.",
			},
		})
	})

	test("times of zero or too large for openretire is a problem at that condition's times", () => {
		const multiple = (times: string) =>
			one("multiple", {
				figure: "netWorth",
				comparison: "atLeast",
				base: "allAssets",
				times,
				terms: "real",
			})
		expect(buildMilestone(multiple("0"), CONTEXT)).toEqual({
			ok: false,
			problems: { "criteria.0.times": "Enter times greater than zero." },
		})
		expect(buildMilestone(multiple("99999999999999999"), CONTEXT)).toEqual({
			ok: false,
			problems: { "criteria.0.times": "Enter a smaller number of times." },
		})
	})
})
